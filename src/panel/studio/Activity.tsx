import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { AutopilotState } from '../../core/Autopilot';
import type { Job } from '../../core/jobs';
import type { AssistantId, Project } from '../../core/types';
import { DropZone } from '../components/DropZone';
import { autopilot, studio } from '../services';

export const useAutopilot = (): AutopilotState =>
  useSyncExternalStore(autopilot.subscribe, autopilot.getState);

const assistantOf = (job: Job): AssistantId => (job.kind === 'film' ? 'gemini' : 'claude');

function useJobName(project: Project): (job: Job) => string {
  const { t } = useTranslation();
  return (job) => {
    if (job.kind === 'claude') return t(`jobs.${job.job}`);
    if (job.kind === 'render') return t('jobs.render');
    const shots = project.plan?.shots ?? [];
    const number = shots.findIndex(({ id }) => id === job.shotId) + 1;
    return t('jobs.film', { number, total: shots.length });
  };
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return <time>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</time>;
}

/** A way out when a site changed or refuses: do this one step by hand, and the rest goes on. */
function ByHand({ project, job }: { project: Project; job: Job }) {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState('');
  const [failed, setFailed] = useState(false);
  const go = (work: Promise<unknown>) => {
    setFailed(false);
    work.then(
      () => autopilot.start(project.id),
      (error: unknown) => {
        console.error(error);
        setFailed(true);
      },
    );
  };
  if (job.kind === 'render') return null;
  return (
    <details>
      <summary>{t('studio.byHand')}</summary>
      {job.kind === 'film' ? (
        <DropZone
          accept="video"
          onFile={(file) =>
            go(studio.addClip(project.id, job.shotId, { name: file.name, blob: file }))
          }
        >
          {t('studio.dropClip')}
        </DropZone>
      ) : (
        <>
          <textarea
            rows={4}
            aria-label={t('studio.pasteAnswer')}
            placeholder={t('studio.pasteAnswer')}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
          <button
            type="button"
            className="secondary"
            disabled={!answer.trim()}
            onClick={() => go(studio.submitAnswer(project.id, job.job, answer))}
          >
            {t('studio.submit')}
          </button>
        </>
      )}
      {failed && <p role="alert">{t('studio.unusable')}</p>}
    </details>
  );
}

/** What is happening now, and the buttons to pause or go on. */
export function Activity({ project, next }: { project: Project; next: Job }) {
  const { t } = useTranslation();
  const state = useAutopilot();
  const jobName = useJobName(project);
  const isHere = state.status !== 'idle' && state.projectId === project.id;

  if (isHere && state.status === 'working') {
    const { job, phase, since, done } = state;
    const needsUser = phase === 'signin' || phase === 'byHand';
    return (
      <section className={needsUser ? 'activity glow' : 'activity'}>
        <p role="status">
          {!needsUser && <span className="spinner" aria-hidden="true" />}
          <b>{jobName(job)}</b> <Elapsed key={since} since={since} />
        </p>
        {needsUser && (
          <p role="alert">
            {t(`studio.phase.${phase}`, { assistant: t(`assistants.${assistantOf(job)}`) })}
          </p>
        )}
        {job.kind === 'render' ? (
          <progress max={1} value={done} aria-label={t('jobs.render')} />
        ) : (
          <p className="hint">{t('studio.keepOpen')}</p>
        )}
        <button type="button" className="quiet" onClick={() => autopilot.stop()}>
          {t('studio.pause')}
        </button>
      </section>
    );
  }
  const stopped = isHere && state.status === 'stopped' ? state : null;
  return (
    <section className="activity">
      {stopped ? (
        <p role="alert">
          {t(`studio.problems.${stopped.problem}`, {
            assistant: t(`assistants.${assistantOf(stopped.job)}`),
          })}
        </p>
      ) : (
        <p>{t('studio.nextJob', { job: jobName(next) })}</p>
      )}
      {stopped?.problem === 'noVideo' && stopped.detail && (
        <blockquote dir="auto">{stopped.detail}</blockquote>
      )}
      <button
        type="button"
        className="primary glow"
        onClick={() => void autopilot.start(project.id)}
      >
        {t(stopped ? 'studio.retry' : 'studio.resume')}
      </button>
      <ByHand project={project} job={stopped?.job ?? next} />
    </section>
  );
}
