import * as assistants from '../browser/assistants';
import { fetchClip, watchClips } from '../browser/downloads';
import { Autopilot, type Pending } from '../core/Autopilot';
import { StudioService } from '../core/StudioService';
import { ProjectStore } from '../core/storage/ProjectStore';
import { SettingsStore } from '../core/storage/SettingsStore';
import { openDatabase } from '../core/storage/database';
import { audioSeconds, smallPhoto } from '../core/video/files';
import { probe, renderVideo } from '../core/video/render';
import { contactSheet } from '../core/video/sheet';

const PENDING = 'pending';

export const settings = new SettingsStore(localStorage);
export const projects = new ProjectStore(openDatabase());
export const studio = new StudioService(
  projects,
  { probe, renderVideo, contactSheet, audioSeconds, smallPhoto },
  () => settings.getTemplates(),
);
export const autopilot = new Autopilot(projects, studio, {
  ...assistants,
  fetchClip,
  watchClips,
  loadPending: async () =>
    ((await chrome.storage.session.get(PENDING))[PENDING] as Pending | undefined) ?? null,
  savePending: (pending) => chrome.storage.session.set({ [PENDING]: pending }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});
