import { WebContentsView, session, type BrowserWindow, type Session } from 'electron';
import { PROVIDER_IDS, type PaneLayout, type ProviderId } from '../../shared/ipc';
import { guardPane, hardenSession } from '../guards';
import { SECURE_WEB_PREFERENCES, toChromeUserAgent } from '../security';
import type { PaneConfig } from './config';
import { computePaneBounds } from './layout';

/**
 * Owns the Claude and Gemini views. Both load once at startup; changing the layout only
 * touches bounds and visibility, so pages are never reloaded.
 */
export class PaneManager {
  private readonly views: Record<ProviderId, WebContentsView>;
  private layout: PaneLayout;

  constructor(
    private readonly window: BrowserWindow,
    configs: Record<ProviderId, PaneConfig>,
    private readonly onSession: (session: Session) => void,
    initialLayout: PaneLayout = 'split',
  ) {
    this.layout = initialLayout;
    this.views = {
      claude: this.createView(configs.claude),
      gemini: this.createView(configs.gemini),
    };
    this.applyLayout();
    window.on('resize', () => this.applyLayout());
  }

  getLayout(): PaneLayout {
    return this.layout;
  }

  setLayout(layout: PaneLayout): PaneLayout {
    this.layout = layout;
    this.applyLayout();
    return layout;
  }

  private createView({ partition, url }: PaneConfig): WebContentsView {
    const paneSession = session.fromPartition(partition);
    paneSession.setUserAgent(toChromeUserAgent(paneSession.getUserAgent()));
    hardenSession(paneSession);
    this.onSession(paneSession);

    // SECURITY: never add a preload here. Panes show third-party sites and must not reach IPC.
    const view = new WebContentsView({
      webPreferences: {
        ...SECURE_WEB_PREFERENCES,
        session: paneSession,
        // A hidden pane must keep working, e.g. while Gemini generates a clip.
        backgroundThrottling: false,
      },
    });
    guardPane(view.webContents, url);
    this.window.contentView.addChildView(view);
    view.webContents.loadURL(url).catch((error: unknown) => {
      // Also rejects when a page redirects during load, so this is not always a failure.
      console.warn(`Pane load interrupted for ${url}:`, error);
    });
    return view;
  }

  private applyLayout(): void {
    const [width = 0, height = 0] = this.window.getContentSize();
    const bounds = computePaneBounds(this.layout, { width, height });
    for (const id of PROVIDER_IDS) {
      const target = bounds[id];
      if (target) this.views[id].setBounds(target);
      this.views[id].setVisible(target !== null);
    }
  }
}
