import { useCallback, useEffect, useState } from 'react';
import type { PaneLayout, Project } from '../../shared/ipc';
import { TopBar } from './components/TopBar';
import { BriefScreen } from './screens/BriefScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { StudioScreen } from './screens/StudioScreen';
import { Tutorial } from './tutorial/Tutorial';

const TUTORIAL_SEEN = 'tutorial-seen';

type Screen = { name: 'projects' | 'brief' } | { name: 'studio'; project: Project };

export function App() {
  const [layout, setLayoutState] = useState<PaneLayout | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'projects' });
  const [tutorial, setTutorial] = useState(() => localStorage.getItem(TUTORIAL_SEEN) === null);

  const setLayout = useCallback((next: PaneLayout) => {
    void window.api.setLayout(next).then(setLayoutState);
  }, []);

  useEffect(() => {
    void window.api.getLayout().then(setLayoutState);
  }, []);

  // The panes are native views drawn above the UI, so they must make room for the tutorial.
  useEffect(() => {
    if (tutorial) setLayout('hidden');
  }, [tutorial, setLayout]);

  const openProject = useCallback((project: Project) => setScreen({ name: 'studio', project }), []);
  const showProjects = useCallback(() => setScreen({ name: 'projects' }), []);

  const closeTutorial = () => {
    localStorage.setItem(TUTORIAL_SEEN, '1');
    setTutorial(false);
    setLayout('split');
  };

  return (
    <>
      <div inert={tutorial}>
        <TopBar layout={layout} onLayout={setLayout} onHelp={() => setTutorial(true)} />
        <main className="panel" data-full={layout === 'hidden'}>
          {screen.name === 'projects' && (
            <ProjectsScreen onOpen={openProject} onNew={() => setScreen({ name: 'brief' })} />
          )}
          {screen.name === 'brief' && (
            <BriefScreen onCreated={openProject} onCancel={showProjects} />
          )}
          {screen.name === 'studio' && (
            <StudioScreen
              project={screen.project}
              onChange={openProject}
              onLayout={setLayout}
              onBack={showProjects}
            />
          )}
        </main>
      </div>
      {tutorial && <Tutorial onClose={closeTutorial} />}
    </>
  );
}
