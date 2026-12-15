import { fitEdit, type Edit } from './edit';
import type { ClaudeJob } from './jobs';
import { fillTemplate, parseSkillOutput, renderPrompt } from './skills/Skill';
import { adPlanSkill } from './skills/adPlan';
import { clipReviewSkill, repromptSkill } from './skills/clipReview';
import { checkSkill, editPlanSkill, reviseSkill } from './skills/editPlan';
import type { ProjectStore } from './storage/ProjectStore';
import { mediaTypeOf, type FileKind } from './storage/mediaTypes';
import type { Templates } from './templates';
import type { AssistantId, MediaItem, MediaKind, MediaRole, Note, Project } from './types';
import type { RenderFiles } from './video/render';

export interface NamedFile {
  name: string;
  blob: Blob;
}

/** A message for an assistant. */
export interface Message {
  text: string;
  files: NamedFile[];
}

export interface VideoTools {
  probe(clip: Blob): Promise<number>;
  audioSeconds(sound: Blob): Promise<number>;
  contactSheet(video: Blob, count: number, columns: number): Promise<Blob>;
  smallPhoto(photo: Blob): Promise<Blob>;
  renderVideo(edit: Edit, files: RenderFiles, onProgress: (done: number) => void): Promise<Blob>;
}

/** The assistant answered, but not with something the app can use. */
export class AnswerError extends Error {}

/** The type of file each role accepts, and how it is stored. */
const ROLES: Record<MediaRole, { accepts: FileKind; kind: MediaKind }> = {
  photo: { accepts: 'image', kind: 'image' },
  clip: { accepts: 'video', kind: 'video' },
  music: { accepts: 'audio', kind: 'music' },
  voice: { accepts: 'audio', kind: 'voice' },
};

const without = (media: readonly MediaItem[], kind: MediaKind) =>
  media.filter((item) => item.kind !== kind);

const noted = (project: Project, from: AssistantId, text: string): Note[] =>
  text ? [...project.notes, { from, text }].slice(-40) : project.notes;

/** Everything made from the clips has to be made again when one changes. */
const CLIP_CHANGED = { edit: null, checked: false } satisfies Partial<Project>;

/** The work on one ad: messages for the AIs, what their answers change, and the render. */
export class StudioService {
  constructor(
    private readonly store: ProjectStore,
    private readonly tools: VideoTools,
    private readonly getTemplates: () => Templates,
  ) {}

  async addMedia(projectId: string, file: NamedFile, role: MediaRole): Promise<Project> {
    const { item, blob } = await this.read(file, role);
    return this.store.update(
      projectId,
      ({ media, sound }) => ({
        // There is one music and one voice.
        media: [...(role === 'photo' ? media : without(media, item.kind)), item],
        ...((role === 'music' || role === 'voice') && { sound: { ...sound, [role]: item.id } }),
      }),
      { id: item.id, blob },
    );
  }

  /** Removes a photo, the music or the voice. Clips go through clearClip. */
  removeMedia(projectId: string, mediaId: string): Promise<Project> {
    return this.store.update(projectId, ({ media, sound: { music, voice } }) => ({
      media: media.filter(({ id }) => id !== mediaId),
      sound: { music: music === mediaId ? null : music, voice: voice === mediaId ? null : voice },
    }));
  }

  async addClip(projectId: string, shotId: string, file: NamedFile): Promise<Project> {
    const { item, blob } = await this.read(file, 'clip');
    await this.tools.probe(blob);
    return this.store.update(
      projectId,
      ({ media, clips }) => ({
        ...CLIP_CHANGED,
        media: [...without(media, 'final').filter(({ id }) => id !== clips[shotId]), item],
        clips: { ...clips, [shotId]: item.id },
      }),
      { id: item.id, blob },
    );
  }

  /** Sends a shot back to Gemini. */
  clearClip(projectId: string, shotId: string): Promise<Project> {
    return this.store.update(projectId, (project) =>
      this.refilm(project, new Map([[shotId, null]])),
    );
  }

  /** Forgets everything made so far, and keeps the brief, the photos and the sound. */
  restart(projectId: string): Promise<Project> {
    return this.store.update(projectId, ({ media }) => ({
      ...CLIP_CHANGED,
      media: media.filter(({ kind }) => kind !== 'video' && kind !== 'final'),
      plan: null,
      clips: {},
      reviewed: false,
      request: '',
      notes: [],
      chats: {},
    }));
  }

  askChange(projectId: string, request: string): Promise<Project> {
    return this.store.update(projectId, () => ({ request: request.trim().slice(0, 2000) }));
  }

  async claudeMessage(project: Project, job: ClaudeJob): Promise<Message> {
    const templates = this.getTemplates();
    const brief = { product: project.name, description: project.description };
    const { plan, edit } = project;
    if (job === 'plan') {
      return {
        text: renderPrompt(adPlanSkill, templates.plan, brief),
        files: await this.photos(project),
      };
    }
    if (!plan) throw new Error(`Nothing to ${job}: no plan`);

    if (job === 'review') {
      const clips = plan.shots.map(
        (shot, index) => `- Shot ${index + 1}: ${shot.description} | ${shot.geminiPrompt}`,
      );
      return {
        text: renderPrompt(clipReviewSkill, clipReviewSkill.promptTemplate, {
          ...brief,
          clips: clips.join('\n'),
        }),
        files: [...(await this.sheets(project)), ...(await this.photos(project))],
      };
    }
    if (job === 'check') {
      const final = project.media.find(({ kind }) => kind === 'final');
      if (!final) throw new Error('Nothing to check: no video');
      const sheet = await this.tools.contactSheet(await this.store.readMedia(final.id), 12, 4);
      return {
        text: renderPrompt(checkSkill, checkSkill.promptTemplate, {
          ...brief,
          edit: JSON.stringify(edit),
        }),
        files: [{ name: 'video.jpg', blob: sheet }],
      };
    }

    const details = {
      ...brief,
      hook: plan.hook,
      script: plan.script,
      clips: await this.describeClips(project),
      sound: await this.describeSound(project),
    };
    if (job === 'revise') {
      return {
        text: renderPrompt(reviseSkill, reviseSkill.promptTemplate, {
          ...details,
          edit: JSON.stringify(edit),
          request: project.request,
        }),
        files: [],
      };
    }
    return {
      text: renderPrompt(editPlanSkill, templates.edit, details),
      files: await this.sheets(project),
    };
  }

  async clipMessage(project: Project, shotId: string): Promise<Message> {
    const text = fillTemplate(this.getTemplates().clip, {
      prompt: this.shotOf(project, shotId).geminiPrompt,
      product: project.name,
      description: project.description,
    });
    return { text, files: await this.photos(project) };
  }

  repromptMessage(project: Project, shotId: string, reply: string): Message {
    const { geminiPrompt } = this.shotOf(project, shotId);
    const variables = { product: project.name, prompt: geminiPrompt, reply };
    return {
      text: renderPrompt(repromptSkill, repromptSkill.promptTemplate, variables),
      files: [],
    };
  }

  /** Saves Claude's answer. Throws an AnswerError if it can't be used. */
  async submitAnswer(projectId: string, job: ClaudeJob, answer: string): Promise<Project> {
    const project = await this.store.get(projectId);
    const change = await this.understand(project, job, answer);
    return this.store.update(projectId, change);
  }

  /** Saves the new message for Gemini. False when Claude says that no wording can work. */
  async submitReprompt(projectId: string, shotId: string, answer: string): Promise<boolean> {
    const { note, prompt } = await orAnswerError(() => parseSkillOutput(repromptSkill, answer));
    await this.store.update(projectId, (project) => ({
      notes: noted(project, 'claude', note),
      ...(prompt && { plan: this.withPrompts(project, new Map([[shotId, prompt]])) }),
    }));
    return prompt !== null;
  }

  async render(projectId: string, onProgress: (done: number) => void): Promise<Project> {
    const project = await this.store.get(projectId);
    const { edit, plan, sound } = project;
    if (!edit || !plan) throw new Error('Nothing to render: no edit');
    const clips = new Map<number, Blob>();
    for (const [index, shot] of plan.shots.entries()) {
      clips.set(index + 1, await this.clipOf(project, shot.id));
    }
    const files: RenderFiles = {
      clips,
      photos: (await this.photos(project)).map(({ blob }) => blob),
      music: sound.music ? await this.store.readMedia(sound.music) : null,
      voice: sound.voice ? await this.store.readMedia(sound.voice) : null,
    };
    const blob = await this.tools.renderVideo(edit, files, onProgress);
    const item: MediaItem = { id: crypto.randomUUID(), kind: 'final', name: `${project.name}.mp4` };
    return this.store.update(
      projectId,
      ({ media }) => ({ media: [...without(media, 'final'), item] }),
      { id: item.id, blob },
    );
  }

  private async understand(
    project: Project,
    job: ClaudeJob,
    answer: string,
  ): Promise<(current: Project) => Partial<Project>> {
    switch (job) {
      case 'plan': {
        const plan = await orAnswerError(() => parseSkillOutput(adPlanSkill, answer));
        return () => ({ plan });
      }
      case 'review': {
        const { note, clips } = await orAnswerError(() =>
          parseSkillOutput(clipReviewSkill, answer),
        );
        const refused = new Map(
          clips.filter(({ ok }) => !ok).map((clip) => [`shot-${clip.shot}`, clip.prompt ?? null]),
        );
        return (current) => ({
          ...(refused.size > 0 && this.refilm(current, refused)),
          reviewed: true,
          notes: noted(current, 'claude', note),
        });
      }
      case 'edit':
      case 'revise': {
        const skill = job === 'edit' ? editPlanSkill : reviseSkill;
        const { note, edit } = await orAnswerError(async () => {
          const output = parseSkillOutput(skill, answer);
          return { ...output, edit: await this.fit(project, output.edit) };
        });
        return (current) => ({
          edit,
          request: '',
          // The user decides about a change they asked for; Claude checks its own first edit.
          checked: job === 'revise',
          media: without(current.media, 'final'),
          notes: noted(current, 'claude', note),
        });
      }
      case 'check': {
        const { note, edit } = await orAnswerError(async () => {
          const output = parseSkillOutput(checkSkill, answer);
          const better = output.ok ? null : output.edit;
          return { note: output.note, edit: better ? await this.fit(project, better) : null };
        });
        return (current) => ({
          checked: true,
          ...(edit && { edit, media: without(current.media, 'final') }),
          notes: noted(current, 'claude', note),
        });
      }
    }
  }

  /** Drops clips, with a better message for Gemini when there is one. */
  private refilm(project: Project, shots: ReadonlyMap<string, string | null>): Partial<Project> {
    const dropped = new Set([...shots.keys()].map((id) => project.clips[id]));
    return {
      ...CLIP_CHANGED,
      plan: this.withPrompts(project, shots),
      clips: Object.fromEntries(Object.entries(project.clips).filter(([id]) => !shots.has(id))),
      media: without(project.media, 'final').filter(({ id }) => !dropped.has(id)),
    };
  }

  private withPrompts(
    { plan }: Project,
    prompts: ReadonlyMap<string, string | null>,
  ): Project['plan'] {
    return (
      plan && {
        ...plan,
        shots: plan.shots.map((shot) => ({
          ...shot,
          geminiPrompt: prompts.get(shot.id) ?? shot.geminiPrompt,
        })),
      }
    );
  }

  private async fit(project: Project, edit: Edit): Promise<Edit> {
    const lengths = new Map<number, number>();
    for (const [index, shot] of (project.plan?.shots ?? []).entries()) {
      lengths.set(index + 1, await this.tools.probe(await this.clipOf(project, shot.id)));
    }
    return fitEdit(edit, lengths);
  }

  private async describeClips(project: Project): Promise<string> {
    const lines = (project.plan?.shots ?? []).map(async (shot, index) => {
      const seconds = await this.tools.probe(await this.clipOf(project, shot.id));
      return `- Shot ${index + 1} (${seconds.toFixed(1)} s) : ${shot.description}`;
    });
    return (await Promise.all(lines)).join('\n');
  }

  private async describeSound({ sound }: Project): Promise<string> {
    const parts = ['le son des clips'];
    for (const [id, name] of [
      [sound.music, 'une musique (en boucle)'],
      [sound.voice, 'une voix off, dès le début'],
    ] as const) {
      if (!id) continue;
      const seconds = await this.tools.audioSeconds(await this.store.readMedia(id));
      parts.push(`${name}, ${seconds.toFixed(1)} s`);
    }
    return parts.join(' ; ');
  }

  private async photos({ media }: Project): Promise<NamedFile[]> {
    const photos = media.filter(({ kind }) => kind === 'image');
    return Promise.all(
      photos.map(async ({ id }, index) => ({
        name: `photo-${index + 1}.jpg`,
        blob: await this.tools.smallPhoto(await this.store.readMedia(id)),
      })),
    );
  }

  private async sheets(project: Project): Promise<NamedFile[]> {
    const files: NamedFile[] = [];
    for (const { id } of project.plan?.shots ?? []) {
      const blob = await this.tools.contactSheet(await this.clipOf(project, id), 6, 3);
      files.push({ name: `${id}.jpg`, blob });
    }
    return files;
  }

  private shotOf(project: Project, shotId: string) {
    const shot = project.plan?.shots.find(({ id }) => id === shotId);
    if (!shot) throw new Error(`Unknown shot ${shotId}`);
    return shot;
  }

  private clipOf(project: Project, shotId: string): Promise<Blob> {
    const mediaId = project.clips[shotId];
    if (!mediaId) throw new Error(`No clip for ${shotId}`);
    return this.store.readMedia(mediaId);
  }

  private async read(file: NamedFile, role: MediaRole): Promise<{ item: MediaItem; blob: Blob }> {
    const found = mediaTypeOf(file.name);
    const { accepts, kind } = ROLES[role];
    if (found?.kind !== accepts) throw new Error(`Unsupported ${role}: ${file.name}`);
    // Copied into memory now: a file picked from the disk can disappear later.
    const blob = new Blob([await file.blob.arrayBuffer()], { type: found.type });
    return { item: { id: crypto.randomUUID(), kind, name: file.name }, blob };
  }
}

async function orAnswerError<T>(read: () => T | Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throw new AnswerError(error instanceof Error ? error.message : String(error));
  }
}
