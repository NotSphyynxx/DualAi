import { z } from 'zod';
import { IPC, PANE_LAYOUTS, type IpcChannel } from '../shared/ipc';

/** Payload schema for every channel. The `satisfies` makes a missing one a type error. */
export const ipcPayloads = {
  [IPC.getLayout]: z.undefined(),
  [IPC.setLayout]: z.enum(PANE_LAYOUTS),
  [IPC.listProjects]: z.undefined(),
} satisfies Record<IpcChannel, z.ZodType>;

export type IpcPayload<C extends IpcChannel> = z.infer<(typeof ipcPayloads)[C]>;
