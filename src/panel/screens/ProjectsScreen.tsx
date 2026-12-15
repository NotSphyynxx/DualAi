import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../core/types';

import { projects as store } from '../services';

type State = { status: 'loading' | 'error' } | { status: 'ready'; projects: Project[] };

interface Props {
  onOpen: (project: Project) => void;
  onNew: () => void;
}

function ProjectRow(props: { project: Project; onOpen: () => void; onDeleted: () => void }) {
  const { project, onOpen, onDeleted } = props;
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'confirm' | 'deleting' | 'error'>('idle');

  if (status === 'idle') {
    return (
      <li>
        <button type="button" className="project" onClick={onOpen}>
          {project.name}
        </button>
        <button
          type="button"
          className="quiet"
          aria-label={`${t('projects.delete')} ${project.name}`}
          onClick={() => setStatus('confirm')}
        >
          {t('projects.delete')}
        </button>
      </li>
    );
  }
  return (
    <li className="confirm">
      <p role={status === 'error' ? 'alert' : undefined}>
        {status === 'error'
          ? t('projects.deleteError')
          : t('projects.deleteConfirm', { name: project.name })}
      </p>
      <button type="button" className="quiet" autoFocus onClick={() => setStatus('idle')}>
        {t('projects.deleteNo')}
      </button>
      <button
        type="button"
        className="danger"
        disabled={status === 'deleting'}
        onClick={() => {
          setStatus('deleting');
          store.remove(project.id).then(onDeleted, (error: unknown) => {
            console.error(error);
            setStatus('error');
          });
        }}
      >
        {t('projects.deleteYes')}
      </button>
    </li>
  );
}

export function ProjectsScreen({ onOpen, onNew }: Props) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    store.list().then(
      (projects) => setState({ status: 'ready', projects }),
      () => setState({ status: 'error' }),
    );
  }, []);

  const isEmpty = state.status === 'ready' && state.projects.length === 0;
  return (
    <>
      <h1>{t('projects.title')}</h1>
      {state.status === 'loading' && <p>{t('projects.loading')}</p>}
      {state.status === 'error' && <p role="alert">{t('projects.error')}</p>}
      {isEmpty && (
        <div className="empty">
          <p>{t('projects.empty')}</p>
          <p className="hint">{t('projects.emptyHint')}</p>
        </div>
      )}
      <button type="button" className={isEmpty ? 'primary glow' : 'primary'} onClick={onNew}>
        {t('projects.new')}
      </button>
      {state.status === 'ready' && (
        <ul className="project-list">
          {state.projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              onOpen={() => onOpen(project)}
              onDeleted={() =>
                setState({
                  status: 'ready',
                  projects: state.projects.filter(({ id }) => id !== project.id),
                })
              }
            />
          ))}
        </ul>
      )}
    </>
  );
}
