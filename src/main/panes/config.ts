import { app } from 'electron';
import type { ProviderId } from '../../shared/ipc';

export interface PaneConfig {
  partition: string;
  url: string;
}

/** e2e tests point the panes at local pages. Ignored in the packaged app. */
function testUrl(name: string): string | undefined {
  return app.isPackaged ? undefined : process.env[name];
}

export function getPaneConfigs(): Record<ProviderId, PaneConfig> {
  return {
    claude: {
      partition: 'persist:claude',
      url: testUrl('DUAL_AI_CLAUDE_URL') ?? 'https://claude.ai/',
    },
    gemini: {
      partition: 'persist:gemini',
      url: testUrl('DUAL_AI_GEMINI_URL') ?? 'https://gemini.google.com/app',
    },
  };
}
