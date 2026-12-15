import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Project } from '../../../shared/ipc';

type State = { status: 'loading' | 'error' } | { status: 'ready'; projects: Project[] };

export function ProjectsScreen() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    window.api.listProjects().then(
      (projects) => setState({ status: 'ready', projects }),
      () => setState({ status: 'error' }),
    );
  }, []);

  return (
    <main className="projects">
      <h1>{t('projects.title')}</h1>
      {state.status === 'loading' && <p>{t('projects.loading')}</p>}
      {state.status === 'error' && <p role="alert">{t('projects.error')}</p>}
      {state.status === 'ready' && state.projects.length === 0 && (
        <div className="empty">
          <p>{t('projects.empty')}</p>
          <p className="hint">{t('projects.emptyHint')}</p>
        </div>
      )}
      {/* TODO(session: video pipeline): create and open projects. */}
      {state.status === 'ready' && state.projects.length > 0 && (
        <ul>
          {state.projects.map((project) => (
            <li key={project.id}>{project.name}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
