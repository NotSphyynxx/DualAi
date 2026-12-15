import type { Project } from './types';

/** What Claude can be asked to do for a project. */
export const CLAUDE_JOBS = ['plan', 'review', 'edit', 'check', 'revise'] as const;
export type ClaudeJob = (typeof CLAUDE_JOBS)[number];

export type Job =
  { kind: 'claude'; job: ClaudeJob } | { kind: 'film'; shotId: string } | { kind: 'render' };

/**
 * What to do next, from the project alone: the work can stop anywhere and go on later. Claude reviews
 * the clips once and checks the video once, so it always ends.
 */
export function nextJob(project: Project): Job | null {
  const { plan, clips, edit } = project;
  if (!plan) return { kind: 'claude', job: 'plan' };
  const unfilmed = plan.shots.find(({ id }) => !clips[id]);
  if (unfilmed) return { kind: 'film', shotId: unfilmed.id };
  if (!project.reviewed) return { kind: 'claude', job: 'review' };
  if (!edit) return { kind: 'claude', job: 'edit' };
  if (project.request) return { kind: 'claude', job: 'revise' };
  if (!project.media.some(({ kind }) => kind === 'final')) return { kind: 'render' };
  return project.checked ? null : { kind: 'claude', job: 'check' };
}
