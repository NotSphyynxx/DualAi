import type { PageState, SendResult } from '../browser/composer';
import { AnswerError, type Message, type StudioService } from './StudioService';
import { nextJob, type Job } from './jobs';
import type { ProjectStore } from './storage/ProjectStore';
import type { AssistantId, Project } from './types';

/** How the autopilot reaches the AIs. Replaced in unit tests. */
export interface Browser {
  showAssistant(id: AssistantId, conversation?: string | null): Promise<number>;
  conversationUrl(tabId: number): Promise<string | null>;
  sendMessage(tabId: number, text: string, files: Message['files']): Promise<SendResult>;
  readAssistant(tabId: number): Promise<PageState | null>;
  fetchClip(address: string): Promise<Blob>;
  watchClips(onClip: (clip: Blob) => void): () => void;
  /** Survives closing the panel, so a message already sent is not sent again. */
  loadPending(): Promise<Pending | null>;
  savePending(pending: Pending | null): Promise<void>;
  sleep(ms: number): Promise<void>;
}

export interface Pending {
  key: string;
  tabId: number;
  sent: string;
  before: PageState;
}

export type Problem = 'noAnswer' | 'badAnswer' | 'noVideo' | 'closed' | 'failed';

export type AutopilotState =
  | { status: 'idle' }
  | {
      status: 'working';
      projectId: string;
      job: Job;
      phase: 'preparing' | 'waiting' | 'signin' | 'byHand';
      since: number;
      /** Render progress, 0 to 1. */
      done: number;
    }
  | { status: 'stopped'; projectId: string; job: Job; problem: Problem; detail: string };

class Stopped extends Error {}
class JobError extends Error {
  constructor(
    readonly problem: Problem,
    detail = '',
  ) {
    super(detail);
  }
}

const POLL = 2000;
const MINUTE = 60_000;
/** An answer that stopped moving for this long is finished. */
const STILL = { claude: 20_000, gemini: 4 * MINUTE } as const;
const LIMIT = { claude: 10 * MINUTE, gemini: 15 * MINUTE } as const;

/**
 * Runs an ad from the brief to the final video: it asks Claude and Gemini in turn, passes each one's
 * work to the other, and renders. It works only in tabs it opened, and stops when a site asks the
 * user for something. It never tries to get around a check or a limit.
 */
export class Autopilot {
  private state: AutopilotState = { status: 'idle' };
  private run: object | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly store: ProjectStore,
    private readonly studio: StudioService,
    private readonly browser: Browser,
    private readonly now: () => number = Date.now,
  ) {}

  getState = (): AutopilotState => this.state;

  /** Called after every change of state or project. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  stop(): void {
    this.run = null;
    this.set({ status: 'idle' });
  }

  /** Goes on from wherever the project is, until the video is ready. */
  async start(projectId: string): Promise<void> {
    const run = {};
    this.run = run;
    /** Shots Gemini already refused once, to ask Claude for help only once each. */
    const refused = new Set<string>();
    let job: Job | null = null;
    try {
      for (;;) {
        const project = await this.store.get(projectId);
        this.check(run);
        job = nextJob(project);
        if (!job) return this.set({ status: 'idle' });
        this.set({
          status: 'working',
          projectId,
          job,
          phase: 'preparing',
          since: this.now(),
          done: 0,
        });
        if (job.kind === 'render') {
          await this.studio.render(projectId, (done) => this.run === run && this.patch({ done }));
        } else if (job.kind === 'film') await this.film(run, project, job.shotId, refused);
        else {
          const { job: name } = job;
          const message = await this.studio.claudeMessage(project, name);
          await this.askClaude(run, project, name, message, (answer) =>
            this.studio.submitAnswer(projectId, name, answer),
          );
        }
      }
    } catch (error) {
      if (error instanceof Stopped || this.run !== run) return;
      console.error('The autopilot stopped:', error);
      this.run = null;
      // Trying again then sends a new message instead of waiting for the same answer.
      if (error instanceof JobError) await this.browser.savePending(null);
      const { problem, message } =
        error instanceof JobError ? error : { problem: 'failed' as const, message: '' };
      if (job) this.set({ status: 'stopped', projectId, job, problem, detail: message });
    }
  }

  /** Sends a message to Claude and passes each new answer to `accept` until one is usable. */
  private async askClaude<T>(
    run: object,
    project: Project,
    key: string,
    message: Message,
    accept: (answer: string) => Promise<T>,
  ): Promise<T> {
    let pending = await this.send(run, project, 'claude', key, message);
    for (let attempt = 1; ; attempt += 1) {
      let reason = '';
      const tried = new Set<string>();
      for await (const { page, finished } of this.follow(run, 'claude', pending)) {
        for (const answer of page.answers.toReversed()) {
          const isNew =
            !tried.has(answer) &&
            !pending.before.answers.includes(answer) &&
            !pending.sent.includes(answer.trim());
          if (!isNew || !answer.includes('}')) continue;
          tried.add(answer);
          try {
            const result = await accept(answer);
            await this.finish(project, 'claude', pending);
            return result;
          } catch (error) {
            if (!(error instanceof AnswerError)) throw error;
            // Often just an answer still being written.
            reason = error.message;
          }
        }
        if (finished) break;
      }
      if (attempt === 2) throw new JobError('badAnswer', reason);
      const text = `My app could not read your answer: ${reason || 'no JSON found'}\nPlease send the complete JSON again, corrected, in one code block.`;
      await this.browser.savePending(null);
      pending = await this.send(run, project, 'claude', key, { text, files: [] }, pending.tabId);
    }
  }

  private async film(
    run: object,
    project: Project,
    shotId: string,
    refused: Set<string>,
  ): Promise<void> {
    const message = await this.studio.clipMessage(project, shotId);
    const pending = await this.send(run, project, 'gemini', shotId, message);
    const downloads: Blob[] = [];
    const unwatch = this.browser.watchClips((clip) => downloads.push(clip));
    let reply = '';
    try {
      for await (const { page } of this.follow(run, 'gemini', pending)) {
        reply = page.answers.findLast((text) => !pending.before.answers.includes(text)) ?? reply;
        const address = page.videos.findLast((video) => !pending.before.videos.includes(video));
        try {
          const blob = downloads.pop() ?? (address && (await this.browser.fetchClip(address)));
          if (!blob) continue;
          await this.studio.addClip(project.id, shotId, { name: `${shotId}.mp4`, blob });
          this.check(run);
          return await this.finish(project, 'gemini', pending);
        } catch (error) {
          this.check(run);
          // The address can appear before the video is ready. A download by the user also works.
          console.warn('Clip not ready:', error);
        }
      }
    } finally {
      unwatch();
    }

    // Gemini answered without a video. Claude reads why and finds another way, once.
    await this.browser.savePending(null);
    if (!reply || refused.has(shotId)) throw new JobError('noVideo', reply.slice(0, 400));
    refused.add(shotId);
    const help = this.studio.repromptMessage(project, shotId, reply.slice(0, 2000));
    const canRetry = await this.askClaude(run, project, `help:${shotId}`, help, (answer) =>
      this.studio.submitReprompt(project.id, shotId, answer),
    );
    if (!canRetry) throw new JobError('noVideo', reply.slice(0, 400));
  }

  /** Sends a message, unless it was already sent before the panel was closed. */
  private async send(
    run: object,
    project: Project,
    assistant: AssistantId,
    job: string,
    { text, files }: Message,
    knownTab?: number,
  ): Promise<Pending> {
    const key = `${project.id}:${job}`;
    const earlier = await this.browser.loadPending();
    if (earlier?.key === key && (await this.browser.readAssistant(earlier.tabId))) {
      await this.browser.showAssistant(assistant);
      this.patch({ phase: 'waiting' });
      return earlier;
    }
    const { chats, clips } = await this.store.get(project.id);
    // A new ad starts new conversations. Later messages go on in the same ones.
    const isFirst = assistant === 'claude' ? job === 'plan' : Object.keys(clips).length === 0;
    const conversation = chats[assistant] ?? (isFirst ? null : undefined);
    const tabId = knownTab ?? (await this.browser.showAssistant(assistant, conversation));
    for (;;) {
      this.check(run);
      const before = await this.browser.readAssistant(tabId);
      const result = before ? await this.browser.sendMessage(tabId, text, files) : 'signin';
      this.check(run);
      if (result !== 'signin' && before) {
        const pending = { key, tabId, sent: text, before };
        await this.browser.savePending(pending);
        this.patch({ phase: result === 'sent' ? 'waiting' : 'byHand' });
        return pending;
      }
      // Goes on by itself once the user has signed in.
      this.patch({ phase: 'signin' });
      await this.pause(run);
    }
  }

  /** The page every two seconds, until the answer stops moving. */
  private async *follow(
    run: object,
    assistant: AssistantId,
    { tabId }: Pending,
  ): AsyncGenerator<{ page: PageState; finished: boolean }> {
    const start = this.now();
    let moved = start;
    let size = -1;
    let missing = 0;
    for (;;) {
      await this.pause(run);
      const page = await this.browser.readAssistant(tabId);
      if (!page) {
        // Navigating, or closed by the user.
        if (++missing > 10) throw new JobError('closed');
        continue;
      }
      missing = 0;
      const time = this.now();
      if (page.size !== size || page.busy) moved = time;
      size = page.size;
      const isByHand = this.state.status === 'working' && this.state.phase === 'byHand';
      const finished = !isByHand && time - moved > STILL[assistant];
      yield { page, finished };
      if (finished) return;
      if (time - start > LIMIT[assistant]) throw new JobError('noAnswer');
    }
  }

  /** The answer is saved: remembers the conversation, so the AI keeps its memory of this project. */
  private async finish(project: Project, assistant: AssistantId, pending: Pending): Promise<void> {
    await this.browser.savePending(null);
    const url = await this.browser.conversationUrl(pending.tabId).catch(() => null);
    if (!url) return;
    await this.store.update(project.id, ({ chats }) => ({ chats: { ...chats, [assistant]: url } }));
  }

  private async pause(run: object): Promise<void> {
    await this.browser.sleep(POLL);
    this.check(run);
  }

  private check(run: object): void {
    if (this.run !== run) throw new Stopped();
  }

  private patch(change: { phase?: 'waiting' | 'signin' | 'byHand'; done?: number }): void {
    if (this.state.status === 'working') this.set({ ...this.state, ...change });
  }

  private set(state: AutopilotState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
