import { useTranslation } from 'react-i18next';
import { nextJob } from '../../core/jobs';
import type { Project, Shot } from '../../core/types';
import { autopilot, studio } from '../services';
import { Activity, useAutopilot } from '../studio/Activity';
import { Result } from '../studio/Result';
import { useMediaUrl } from '../studio/media';

function Clip({ mediaId }: { mediaId: string }) {
  const url = useMediaUrl(mediaId);
  return url && <video src={url} controls />;
}

function Shots({ project, isBusy }: { project: Project; isBusy: boolean }) {
  const { t } = useTranslation();
  const shots = project.plan?.shots ?? [];
  const redo = async ({ id }: Shot) => {
    await studio.clearClip(project.id, id);
    await autopilot.start(project.id);
  };
  return (
    <ol className="shots">
      {shots.map((shot, index) => {
        const clip = project.clips[shot.id];
        return (
          <li key={shot.id} data-done={clip !== undefined}>
            {clip ? <Clip key={clip} mediaId={clip} /> : <span className="no-clip" />}
            <div>
              <strong>{t('studio.shot', { number: index + 1 })}</strong>
              <p>{shot.description}</p>
              {clip && (
                <button
                  type="button"
                  className="quiet"
                  disabled={isBusy}
                  onClick={() => void redo(shot).catch(console.error)}
                >
                  {t('studio.redo')}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

interface Props {
  project: Project;
  onChange: (project: Project) => void;
  onEditBrief: () => void;
}

export function StudioScreen({ project, onChange, onEditBrief }: Props) {
  const { t } = useTranslation();
  const state = useAutopilot();
  const isBusy = state.status === 'working';
  const next = nextJob(project);
  const final = project.media.find(({ kind }) => kind === 'final');

  const restart = async () => {
    await studio.restart(project.id);
    await autopilot.start(project.id);
  };

  return (
    <>
      <h1>{project.name}</h1>
      <div className="actions project-actions">
        <button type="button" className="quiet" disabled={isBusy} onClick={onEditBrief}>
          {t('studio.editBrief')}
        </button>
        {project.plan && (
          <button
            type="button"
            className="quiet"
            disabled={isBusy}
            onClick={() => void restart().catch(console.error)}
          >
            {t('studio.restart')}
          </button>
        )}
      </div>
      {next && <Activity project={project} next={next} />}
      {final && !next && (
        <Result key={final.id} project={project} final={final} onChange={onChange} />
      )}
      {project.notes.length > 0 && (
        <section>
          <h2>{t('studio.team')}</h2>
          <ul className="notes">
            {project.notes.map((note, index) => (
              // Notes are only ever added at the end.
              <li key={index}>
                <b>{t(`assistants.${note.from}`)}</b> {note.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      {project.plan && (
        <section>
          <h2>{t('studio.plan')}</h2>
          <blockquote dir="auto">{project.plan.hook}</blockquote>
          <Shots project={project} isBusy={isBusy} />
        </section>
      )}
    </>
  );
}
