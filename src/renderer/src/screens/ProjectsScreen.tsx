import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';

type State = { status: 'loading' | 'error' } | { status: 'ready'; projects: Project[] };

interface Props {
  onOpen: (project: Project) => void;
  onNew: () => void;
}

export function ProjectsScreen({ onOpen, onNew }: Props) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    window.api.listProjects().then(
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
            <li key={project.id}>
              <button type="button" onClick={() => onOpen(project)}>
                {project.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
