import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  ClaudeStep,
  MediaItem,
  MediaKind,
  Project,
  Shot,
  SubmitResult,
} from '../../shared/ipc';
import { parseSkillOutput, renderPrompt } from '../skills/Skill';
import { adPlanSkill } from '../skills/adPlan';
import { editPlanSkill } from '../skills/editPlan';
import type { ProjectStore } from '../storage/ProjectStore';
import { mediaTypeOf } from '../storage/mediaTypes';
import { buildRenderArgs, type Clip } from './render';

interface VideoTools {
  probe(file: string): Promise<Clip>;
  ffmpeg(args: readonly string[]): Promise<void>;
}

function nextShot(project: Project): Shot | undefined {
  return project.plan?.shots.find((shot) => !project.clips[shot.id]);
}

/** The ad workflow: brief -> Claude's plan -> Gemini's clips -> Claude's edit -> final video. */
export class StudioService {
  constructor(
    private readonly store: ProjectStore,
    private readonly tools: VideoTools,
  ) {}

  async addMedia(input: {
    projectId: string;
    name: string;
    bytes: Uint8Array;
    still: boolean;
    shotId: string | null;
  }): Promise<Project> {
    const type = mediaTypeOf(input.name);
    if (!type) throw new Error(`Unsupported file: ${input.name}`);
    const media = this.newMedia(input.still ? 'still' : type.kind, input.name, type.extension);
    await writeFile(path.join(this.store.folder(input.projectId), media.file), input.bytes);
    return this.store.update(input.projectId, (project) => {
      // A new still replaces the previous one of the same shot.
      const kept = project.media.filter(
        (item) => !(media.kind === 'still' && item.kind === 'still' && item.name === media.name),
      );
      const isClip = media.kind === 'video' && input.shotId !== null;
      return {
        media: [...kept, media],
        ...(isClip && {
          clips: { ...project.clips, [input.shotId as string]: media.id },
          edit: null,
        }),
      };
    });
  }

  /** Takes over a file downloaded in a pane. A video goes to the first shot without a clip. */
  async importDownload(
    projectId: string,
    file: string,
    name: string,
    mimeType: string,
  ): Promise<Project> {
    const type = mediaTypeOf(name, mimeType);
    if (!type) throw new Error(`Unsupported download: ${name}`);
    const media = this.newMedia(type.kind, name, type.extension);
    await rename(file, path.join(this.store.folder(projectId), media.file));
    return this.store.update(projectId, (project) => {
      const shot = media.kind === 'video' ? nextShot(project) : undefined;
      return {
        media: [...project.media, media],
        ...(shot && { clips: { ...project.clips, [shot.id]: media.id }, edit: null }),
      };
    });
  }

  async mediaPath(projectId: string, mediaId: string): Promise<string> {
    return this.resolve(await this.store.get(projectId), mediaId);
  }

  async readMedia(projectId: string, mediaId: string): Promise<Uint8Array> {
    return readFile(await this.mediaPath(projectId, mediaId));
  }

  clearClip(projectId: string, shotId: string): Promise<Project> {
    return this.store.update(projectId, (project) => ({
      clips: Object.fromEntries(Object.entries(project.clips).filter(([id]) => id !== shotId)),
      edit: null,
    }));
  }

  async getPrompt(projectId: string, step: ClaudeStep): Promise<string> {
    const project = await this.store.get(projectId);
    const brief = { product: project.name, description: project.description };
    if (step === 'plan') return renderPrompt(adPlanSkill, brief);

    if (!project.plan) throw new Error('The edit prompt needs a plan');
    const clips = await Promise.all(
      project.plan.shots.map(async (shot, index) => {
        const { durationSeconds } = await this.clipOf(project, shot.id);
        return `- Shot ${index + 1} (${durationSeconds.toFixed(1)} s): ${shot.description}`;
      }),
    );
    return renderPrompt(editPlanSkill, {
      ...brief,
      hook: project.plan.hook,
      script: project.plan.script,
      clips: clips.join('\n'),
    });
  }

  /** ok: false means the pasted text isn't a usable answer; anything else throws. */
  async submitAnswer(projectId: string, step: ClaudeStep, answer: string): Promise<SubmitResult> {
    const current = await this.store.get(projectId);
    let change: Partial<Project>;
    try {
      if (step === 'plan') {
        change = { plan: parseSkillOutput(adPlanSkill, answer), clips: {}, edit: null };
      } else {
        const edit = parseSkillOutput(editPlanSkill, answer);
        if (edit.some((cut) => !current.clips[cut.shotId])) throw new Error('Unknown shot');
        change = { edit };
      }
    } catch (error) {
      console.warn(`Unusable ${step} answer:`, error);
      return { ok: false };
    }
    return { ok: true, project: await this.store.update(projectId, () => change) };
  }

  async render(projectId: string, captions: readonly (Uint8Array | null)[]): Promise<Project> {
    const project = await this.store.get(projectId);
    if (!project.edit) throw new Error('Nothing to render: no edit plan');
    const folder = this.store.folder(projectId);
    const work = await mkdtemp(path.join(folder, 'render-'));
    try {
      const segments = await Promise.all(
        project.edit.map(async (cut, index) => {
          const caption = captions[index];
          const captionPath = caption ? path.join(work, `caption-${index}.png`) : null;
          if (caption && captionPath) await writeFile(captionPath, caption);
          return { cut, captionPath, clip: await this.clipOf(project, cut.shotId) };
        }),
      );
      const output = path.join(work, 'final.mp4');
      await this.tools.ffmpeg(buildRenderArgs(segments, output));
      const media = this.newMedia('final', `${project.name}.mp4`, '.mp4');
      await rename(output, path.join(folder, media.file));
      return await this.store.update(projectId, ({ media: all }) => ({ media: [...all, media] }));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  private clipOf(project: Project, shotId: string): Promise<Clip> {
    const mediaId = project.clips[shotId];
    if (!mediaId) throw new Error(`No clip for ${shotId}`);
    return this.tools.probe(this.resolve(project, mediaId));
  }

  private resolve(project: Project, mediaId: string): string {
    const media = project.media.find((item) => item.id === mediaId);
    if (!media) throw new Error(`Unknown media ${mediaId}`);
    return path.join(this.store.folder(project.id), media.file);
  }

  private newMedia(kind: MediaKind, name: string, extension: string): MediaItem {
    const id = randomUUID();
    return { id, kind, name, file: `${id}${extension}` };
  }
}
