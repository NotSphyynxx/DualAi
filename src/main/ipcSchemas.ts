import { z } from 'zod';
import {
  CLAUDE_STEPS,
  IPC,
  MEDIA_ROLES,
  PROVIDER_IDS,
  WINDOW_MODES,
  type IpcChannel,
} from '../shared/ipc';
import { templatesSchema } from './storage/SettingsStore';

const MAX_FILE_BYTES = 500 * 1024 * 1024;
const id = z.uuid();
const shotId = z.string().regex(/^shot-\d{1,2}$/);
const bytes = z
  .instanceof(Uint8Array)
  .refine((value) => value.byteLength > 0 && value.byteLength <= MAX_FILE_BYTES);
const brief = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(5000),
};
const mediaRef = z.strictObject({ projectId: id, mediaId: id });

/** Payload schema for every channel. The `satisfies` makes a missing one a type error. */
export const ipcPayloads = {
  [IPC.setWindowMode]: z.enum(WINDOW_MODES),
  [IPC.openAssistant]: z.strictObject({ provider: z.enum(PROVIDER_IDS), auto: z.boolean() }),
  [IPC.listProjects]: z.undefined(),
  [IPC.createProject]: z.strictObject(brief),
  [IPC.updateBrief]: z.strictObject({ projectId: id, ...brief }),
  [IPC.deleteProject]: id,
  [IPC.addMedia]: z.strictObject({
    projectId: id,
    name: z.string().min(1).max(255),
    bytes,
    role: z.enum(MEDIA_ROLES),
    shotId: shotId.nullable(),
  }),
  [IPC.removeMedia]: mediaRef,
  [IPC.readMedia]: mediaRef,
  [IPC.startDrag]: z.strictObject({ projectId: id, mediaIds: z.array(id).min(1).max(20) }),
  [IPC.showInFolder]: mediaRef,
  [IPC.clearClip]: z.strictObject({ projectId: id, shotId }),
  [IPC.setCapture]: id.nullable(),
  [IPC.getPrompt]: z.strictObject({ projectId: id, step: z.enum(CLAUDE_STEPS) }),
  [IPC.getClipPrompt]: z.strictObject({ projectId: id, shotId }),
  [IPC.submitAnswer]: z.strictObject({
    projectId: id,
    step: z.enum(CLAUDE_STEPS),
    answer: z.string().max(200_000),
  }),
  [IPC.renderVideo]: z.strictObject({ projectId: id, captions: z.array(bytes.nullable()).max(40) }),
  [IPC.getTemplates]: z.undefined(),
  [IPC.saveTemplates]: templatesSchema,
} satisfies Record<IpcChannel, z.ZodType>;

export type IpcPayload<C extends IpcChannel> = z.infer<(typeof ipcPayloads)[C]>;
