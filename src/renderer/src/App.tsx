import { TopBar } from './components/TopBar';
import { ProjectsScreen } from './screens/ProjectsScreen';

export function App() {
  return (
    <>
      <TopBar />
      {/* The AI panes are native views drawn above this screen; "Masquer" reveals it. */}
      <ProjectsScreen />
    </>
  );
}
