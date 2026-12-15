import { useCallback, useEffect, useState } from 'react';
import type { Project } from '../core/types';
import { TopBar } from './components/TopBar';
import { BriefScreen } from './screens/BriefScreen';
import { ConnectScreen } from './screens/ConnectScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StudioScreen } from './screens/StudioScreen';
import { autopilot, projects } from './services';
import { Tutorial } from './tutorial/Tutorial';

const TUTORIAL_SEEN = 'tutorial-seen';
/** The user agreed to let the app send messages and read answers in their accounts. */
const AGREED = 'autopilot-agreed';

type Screen =
  | { name: 'projects' | 'settings' }
  | { name: 'brief'; project: Project | null }
  | { name: 'studio'; project: Project };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'projects' });
  const [tutorial, setTutorial] = useState(() => localStorage.getItem(TUTORIAL_SEEN) === null);
  const [agreed, setAgreed] = useState(() => localStorage.getItem(AGREED) !== null);

  const openProject = useCallback((project: Project) => setScreen({ name: 'studio', project }), []);
  const showProjects = () => setScreen({ name: 'projects' });

  // The autopilot changes projects by itself, whatever screen is open.
  useEffect(
    () =>
      autopilot.subscribe(() => {
        const refresh = async () => {
          const all = new Map((await projects.list()).map((project) => [project.id, project]));
          setScreen((current) => {
            const latest = current.name === 'studio' ? all.get(current.project.id) : undefined;
            const isNew =
              current.name === 'studio' && latest?.updatedAt !== current.project.updatedAt;
            return latest && isNew ? { name: 'studio', project: latest } : current;
          });
        };
        refresh().catch(console.error);
      }),
    [],
  );

  const closeTutorial = () => {
    localStorage.setItem(TUTORIAL_SEEN, '1');
    setTutorial(false);
  };
  const agree = () => {
    localStorage.setItem(AGREED, '1');
    setAgreed(true);
  };

  return (
    <>
      <div inert={tutorial}>
        <TopBar
          onHome={showProjects}
          onSettings={() => setScreen({ name: 'settings' })}
          onHelp={() => setTutorial(true)}
        />
        <main className="panel">
          {!agreed && <ConnectScreen onAgree={agree} />}
          {agreed && screen.name === 'projects' && (
            <ProjectsScreen
              onOpen={openProject}
              onNew={() => setScreen({ name: 'brief', project: null })}
            />
          )}
          {agreed && screen.name === 'settings' && <SettingsScreen />}
          {agreed && screen.name === 'brief' && (
            <BriefScreen
              project={screen.project}
              onSaved={(project) => {
                openProject(project);
                if (!screen.project) void autopilot.start(project.id);
              }}
              onCancel={() => (screen.project ? openProject(screen.project) : showProjects())}
            />
          )}
          {agreed && screen.name === 'studio' && (
            <StudioScreen
              key={screen.project.id}
              project={screen.project}
              onChange={openProject}
              onEditBrief={() => setScreen({ name: 'brief', project: screen.project })}
            />
          )}
        </main>
      </div>
      {tutorial && <Tutorial onClose={closeTutorial} />}
    </>
  );
}
