import { useCallback, useEffect, useState } from 'react';
import type { Project } from '../../shared/ipc';
import { TopBar } from './components/TopBar';
import { BriefScreen } from './screens/BriefScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StudioScreen } from './screens/StudioScreen';
import { Tutorial } from './tutorial/Tutorial';

const TUTORIAL_SEEN = 'tutorial-seen';

type Screen =
  | { name: 'projects' | 'settings' }
  | { name: 'brief'; project: Project | null }
  | { name: 'studio'; project: Project };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'projects' });
  const [docked, setDocked] = useState(false);
  const [tutorial, setTutorial] = useState(() => localStorage.getItem(TUTORIAL_SEEN) === null);

  const mode = docked && !tutorial ? 'docked' : 'wide';
  useEffect(() => void window.api.setWindowMode(mode), [mode]);

  const openProject = useCallback((project: Project) => setScreen({ name: 'studio', project }), []);
  const showProjects = () => setScreen({ name: 'projects' });

  const closeTutorial = () => {
    localStorage.setItem(TUTORIAL_SEEN, '1');
    setTutorial(false);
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
          {screen.name === 'projects' && (
            <ProjectsScreen
              onOpen={openProject}
              onNew={() => setScreen({ name: 'brief', project: null })}
            />
          )}
          {screen.name === 'settings' && <SettingsScreen />}
          {screen.name === 'brief' && (
            <BriefScreen
              project={screen.project}
              onSaved={openProject}
              onCancel={() => (screen.project ? openProject(screen.project) : showProjects())}
            />
          )}
          {screen.name === 'studio' && (
            <StudioScreen
              key={screen.project.id}
              project={screen.project}
              onChange={openProject}
              onDock={setDocked}
              onEditBrief={() => setScreen({ name: 'brief', project: screen.project })}
            />
          )}
        </main>
      </div>
      {tutorial && <Tutorial onClose={closeTutorial} />}
    </>
  );
}
