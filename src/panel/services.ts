import { StudioService } from '../core/StudioService';
import { ProjectStore } from '../core/storage/ProjectStore';
import { SettingsStore } from '../core/storage/SettingsStore';
import { openDatabase } from '../core/storage/database';
import { probe, renderVideo } from '../core/video/render';

export const settings = new SettingsStore(localStorage);
export const projects = new ProjectStore(openDatabase());
export const studio = new StudioService(projects, { probe, renderVideo }, () =>
  settings.getTemplates(),
);
