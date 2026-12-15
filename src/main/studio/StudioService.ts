import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  ClaudeStep,
  Cut,
  MediaItem,
  MediaKind,
  MediaRole,
  Project,
  Shot,
  SubmitResult,
} from '../../shared/ipc';
import type { Templates } from '../../shared/templates';
import { fillTemplate, parseSkillOutput, renderPrompt } from '../skills/Skill';
import { adPlanSkill } from '../skills/adPlan';
import { editPlanSkill } from '../skills/editPlan';
import type { ProjectStore } from '../storage/ProjectStore';
import { mediaTypeOf } from '../storage/mediaTypes';
import { buildRenderArgs, fitCut, type Clip } from './render';

interface VideoTools {
  probe(file: string): Promise<Clip>;
  ffmpeg(args: readonly string[]): Promise<void>;
}

/** The type of file each role accepts, and how it is stored. */
const ROLES: Record<MediaRole, { accepts: 'image' | 'video' | 'audio'; kind: MediaKind }> = {
  photo: { accepts: 'image', kind: 'image' },
  still: { accepts: 'image', kind: 'still' },
  clip: { accepts: 'video', kind: 'video' },
  music: { accepts: 'audio', kind: 'music' },
  voice: { accepts: 'audio', kind: 'voice' },
};

function nextShot(project: Project): Shot | undefined {
  return project.plan?.shots.find((shot) => !project.clips[shot.id]);
}

/** The ad workflow: brief -> Claude's plan -> Gemini's clips -> Claude's edit -> final video. */
export class StudioService {
  constructor(
    private readonly store: ProjectStore,
    private readonly tools: VideoTools,
    private readonly getTemplates: () => Promise<Templates>,
  ) {}

  async addMedia(input: {
    projectId: string;
    name: string;
    bytes: Uint8Array;
    role: MediaRole;
    shotId: string | null;
  }): Promise<Project> {
    const { projectId, role, shotId } = input;
    const type = mediaTypeOf(input.name);
    const { accepts, kind } = ROLES[role];
    if (type?.kind !== accepts) throw new Error(`Unsupported ${role}: ${input.name}`);
    const media = this.newMedia(kind, input.name, type.extension);
    await writeFile(path.join(this.store.folder(projectId), media.file), input.bytes);

    let replaced: MediaItem[] = [];
    const project = await this.store.update(projectId, (current) => {
      // There is one music, one voice, and one still per shot.
      replaced = current.media.filter(
        (item) =>
          item.kind === kind &&
          (role === 'music' || role === 'voice' || (role === 'still' && item.name === media.name)),
      );
      return {
        media: [...current.media.filter((item) => !replaced.includes(item)), media],
        ...(role === 'clip' &&
          shotId && { clips: { ...current.clips, [shotId]: media.id }, edit: null }),
        ...((role === 'music' || role === 'voice') && {
          sound: { ...current.sound, [role]: media.id },
        }),
      };
    });
    await this.deleteFiles(projectId, replaced);
    return project;
  }

  async removeMedia(projectId: string, mediaId: string): Promise<Project> {
    let removed: MediaItem[] = [];
    const project = await this.store.update(projectId, (current) => {
      removed = current.media.filter(({ id }) => id === mediaId);
      const isClip = Object.values(current.clips).includes(mediaId);
      const { music, voice } = current.sound;
      return {
        media: current.media.filter(({ id }) => id !== mediaId),
        sound: {
          music: music === mediaId ? null : music,
          voice: voice === mediaId ? null : voice,
        },
        ...(isClip && {
          clips: Object.fromEntries(
            Object.entries(current.clips).filter(([, id]) => id !== mediaId),
          ),
          edit: null,
        }),
      };
    });
    await this.deleteFiles(projectId, removed);
    return project;
  }

  /** Copies a downloaded video into the project, for the first shot without a clip. */
  async importVideo(projectId: string, file: string): Promise<Project> {
    const name = path.basename(file);
    const type = mediaTypeOf(name);
    if (type?.kind !== 'video') throw new Error(`Not a video: ${name}`);
    const media = this.newMedia('video', name, type.extension);
    await copyFile(file, path.join(this.store.folder(projectId), media.file));
    return this.store.update(projectId, (project) => {
      const shot = nextShot(project);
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
    const templates = await this.getTemplates();
    const brief = { product: project.name, description: project.description };
    if (step === 'plan') return renderPrompt(adPlanSkill, templates.plan, brief);

    if (!project.plan) throw new Error('The edit prompt needs a plan');
    const clips = await Promise.all(
      project.plan.shots.map(async (shot, index) => {
        const { durationSeconds } = await this.clipOf(project, shot.id);
        return `- Shot ${index + 1} (${durationSeconds.toFixed(1)} s): ${shot.description}`;
      }),
    );
    return renderPrompt(editPlanSkill, templates.edit, {
      ...brief,
      hook: project.plan.hook,
      script: project.plan.script,
      clips: clips.join('\n'),
    });
  }

  async getClipPrompt(projectId: string, shotId: string): Promise<string> {
    const project = await this.store.get(projectId);
    const shot = project.plan?.shots.find(({ id }) => id === shotId);
    if (!shot) throw new Error(`Unknown shot ${shotId}`);
    return fillTemplate((await this.getTemplates()).clip, {
      prompt: shot.geminiPrompt,
      product: project.name,
      description: project.description,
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
        change = { edit: await this.fitToClips(current, edit) };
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
      const { music, voice } = project.sound;
      const soundtrack = {
        musicPath: music && this.resolve(project, music),
        voicePath: voice && this.resolve(project, voice),
      };
      await this.tools.ffmpeg(buildRenderArgs(segments, soundtrack, output));
      const media = this.newMedia('final', `${project.name}.mp4`, '.mp4');
      await rename(output, path.join(folder, media.file));
      return await this.store.update(projectId, ({ media: all }) => ({ media: [...all, media] }));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  /** Stores the real cut times, so the UI knows how long the video will be. */
  private fitToClips(project: Project, cuts: readonly Cut[]): Promise<Cut[]> {
    return Promise.all(
      cuts.map(async (cut) => {
        const { durationSeconds } = await this.clipOf(project, cut.shotId);
        const { start, duration } = fitCut(cut, durationSeconds);
        return { ...cut, start, end: start + duration };
      }),
    );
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

  private async deleteFiles(projectId: string, media: readonly MediaItem[]): Promise<void> {
    const folder = this.store.folder(projectId);
    await Promise.all(media.map(({ file }) => rm(path.join(folder, file), { force: true })));
  }

  private newMedia(kind: MediaKind, name: string, extension: string): MediaItem {
    const id = randomUUID();
    return { id, kind, name, file: `${id}${extension}` };
  }
}
