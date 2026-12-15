import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PANEL_WIDTH, TOP_BAR_HEIGHT } from '../../shared/ipc';
import { App } from './App';
import './i18n';
import './styles.css';

document.documentElement.style.setProperty('--top-bar-height', `${TOP_BAR_HEIGHT}px`);
document.documentElement.style.setProperty('--panel-width', `${PANEL_WIDTH}px`);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
