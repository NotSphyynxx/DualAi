import { fillTemplate, parseSkillOutput, renderPrompt } from './skills/Skill';
import { adPlanSkill } from './skills/adPlan';
import { editPlanSkill } from './skills/editPlan';
import type { ProjectStore } from './storage/ProjectStore';
import { mediaTypeOf, type FileKind } from './storage/mediaTypes';
import type { Templates } from './templates';
import type {
  ClaudeStep,
  Cut,
  MediaItem,
  MediaKind,
  MediaRole,
  Project,
  SubmitResult,
} from './types';
import type { Segment } from './video/render';
import { fitCut } from './video/timeline';

interface VideoTools {
  probe(clip: Blob): Promise<number>;
  renderVideo(
    segments: readonly Segment[],
    sound: { music: Blob | null; voice: Blob | null },
    onProgress: (done: number) => void,
  ): Promise<Blob>;
}

/** The type of file each role accepts, and how it is stored. */
const ROLES: Record<MediaRole, { accepts: FileKind; kind: MediaKind }> = {
  photo: { accepts: 'image', kind: 'image' },
  clip: { accepts: 'video', kind: 'video' },
  music: { accepts: 'audio', kind: 'music' },
  voice: { accepts: 'audio', kind: 'voice' },
};

const withoutShot = (clips: Project['clips'], shotId: string): Project['clips'] =>
  Object.fromEntries(Object.entries(clips).filter(([id]) => id !== shotId));

/** The ad workflow: brief -> Claude's plan -> Gemini's clips -> Claude's edit -> final video. */
export class StudioService {
  constructor(
    private readonly store: ProjectStore,
    private readonly tools: VideoTools,
    private readonly getTemplates: () => Templates,
  ) {}

  /** shotId: the shot a clip belongs to. Not used for other roles. */
  async addMedia(
    projectId: string,
    file: { name: string; blob: Blob },
    role: MediaRole,
    shotId?: string,
  ): Promise<Project> {
    const found = mediaTypeOf(file.name);
    const { accepts, kind } = ROLES[role];
    if (found?.kind !== accepts) throw new Error(`Unsupported ${role}: ${file.name}`);
    // Copied into memory now: a file picked from the disk can disappear later.
    const blob = new Blob([await file.blob.arrayBuffer()], { type: found.type });
    if (role === 'clip') await this.tools.probe(blob);
    const item: MediaItem = { id: crypto.randomUUID(), kind, name: file.name };

    return this.store.update(
      projectId,
      (current) => {
        const isReplaced = (old: MediaItem): boolean => {
          if (role === 'clip') return old.id === current.clips[shotId ?? ''];
          // There is one music and one voice.
          return role !== 'photo' && old.kind === kind;
        };
        return {
          media: [...current.media.filter((old) => !isReplaced(old)), item],
          ...(role === 'clip' &&
            shotId && { clips: { ...current.clips, [shotId]: item.id }, edit: null }),
          ...((role === 'music' || role === 'voice') && {
            sound: { ...current.sound, [role]: item.id },
          }),
        };
      },
      { id: item.id, blob },
    );
  }

  /** Adds a clip to the first shot that has none. */
  async addClipToNextShot(projectId: string, file: { name: string; blob: Blob }): Promise<Project> {
    const { plan, clips } = await this.store.get(projectId);
    const shot = plan?.shots.find(({ id }) => !clips[id]);
    if (!shot) throw new Error('Every shot already has a clip');
    return this.addMedia(projectId, file, 'clip', shot.id);
  }

  /** Removes a photo, the music or the voice. Clips go through clearClip. */
  removeMedia(projectId: string, mediaId: string): Promise<Project> {
    return this.store.update(projectId, ({ media, sound: { music, voice } }) => ({
      media: media.filter(({ id }) => id !== mediaId),
      sound: { music: music === mediaId ? null : music, voice: voice === mediaId ? null : voice },
    }));
  }

  clearClip(projectId: string, shotId: string): Promise<Project> {
    return this.store.update(projectId, ({ media, clips }) => ({
      media: media.filter(({ id }) => id !== clips[shotId]),
      clips: withoutShot(clips, shotId),
      edit: null,
    }));
  }

  async getPrompt(project: Project, step: ClaudeStep): Promise<string> {
    const templates = this.getTemplates();
    const brief = { product: project.name, description: project.description };
    if (step === 'plan') return renderPrompt(adPlanSkill, templates.plan, brief);

    if (!project.plan) throw new Error('The edit prompt needs a plan');
    const clips = await Promise.all(
      project.plan.shots.map(async (shot, index) => {
        const seconds = await this.tools.probe(await this.clipOf(project, shot.id));
        return `- Shot ${index + 1} (${seconds.toFixed(1)} s): ${shot.description}`;
      }),
    );
    return renderPrompt(editPlanSkill, templates.edit, {
      ...brief,
      hook: project.plan.hook,
      script: project.plan.script,
      clips: clips.join('\n'),
    });
  }

  getClipPrompt(project: Project, shotId: string): string {
    const shot = project.plan?.shots.find(({ id }) => id === shotId);
    if (!shot) throw new Error(`Unknown shot ${shotId}`);
    return fillTemplate(this.getTemplates().clip, {
      prompt: shot.geminiPrompt,
      product: project.name,
      description: project.description,
    });
  }

  /** ok: false means the text isn't a usable answer; anything else throws. */
  async submitAnswer(projectId: string, step: ClaudeStep, answer: string): Promise<SubmitResult> {
    const current = await this.store.get(projectId);
    let change: (project: Project) => Partial<Project>;
    try {
      if (step === 'plan') {
        const plan = parseSkillOutput(adPlanSkill, answer);
        // A new plan has new shots, so the old clips no longer match.
        change = ({ media }) => ({
          plan,
          clips: {},
          edit: null,
          media: media.filter(({ kind }) => kind !== 'video'),
        });
      } else {
        const cuts = parseSkillOutput(editPlanSkill, answer);
        if (cuts.some((cut) => !current.clips[cut.shotId])) throw new Error('Unknown shot');
        const edit = await this.fitToClips(current, cuts);
        change = () => ({ edit });
      }
    } catch (error) {
      console.warn(`Unusable ${step} answer:`, error);
      return { ok: false };
    }
    return { ok: true, project: await this.store.update(projectId, change) };
  }

  async render(projectId: string, onProgress: (done: number) => void): Promise<Project> {
    const project = await this.store.get(projectId);
    if (!project.edit) throw new Error('Nothing to render: no edit plan');
    const segments: Segment[] = [];
    for (const cut of project.edit) {
      segments.push({ cut, clip: await this.clipOf(project, cut.shotId) });
    }
    const { music, voice } = project.sound;
    const sound = {
      music: music ? await this.store.readMedia(music) : null,
      voice: voice ? await this.store.readMedia(voice) : null,
    };
    const blob = await this.tools.renderVideo(segments, sound, onProgress);
    const final: MediaItem = {
      id: crypto.randomUUID(),
      kind: 'final',
      name: `${project.name}.mp4`,
    };
    return this.store.update(
      projectId,
      ({ media }) => ({ media: [...media.filter(({ kind }) => kind !== 'final'), final] }),
      { id: final.id, blob },
    );
  }

  /** Stores the real cut times, so the UI knows how long the video will be. */
  private fitToClips(project: Project, cuts: readonly Cut[]): Promise<Cut[]> {
    return Promise.all(
      cuts.map(async (cut) => {
        const seconds = await this.tools.probe(await this.clipOf(project, cut.shotId));
        const { start, duration } = fitCut(cut, seconds);
        return { ...cut, start, end: start + duration };
      }),
    );
  }

  private clipOf(project: Project, shotId: string): Promise<Blob> {
    const mediaId = project.clips[shotId];
    if (!mediaId) throw new Error(`No clip for ${shotId}`);
    return this.store.readMedia(mediaId);
  }
}
