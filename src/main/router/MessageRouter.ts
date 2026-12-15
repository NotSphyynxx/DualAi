import { z } from 'zod';
import { NotImplementedError } from '../errors';

export const MESSAGE_TARGETS = ['claude', 'gemini', 'seedance', 'local', 'both'] as const;

export const routedMessageSchema = z.strictObject({
  target: z.enum(MESSAGE_TARGETS),
  projectId: z.uuid(),
  text: z.string().trim().min(1).max(50_000),
});
export type RoutedMessage = z.infer<typeof routedMessageSchema>;
export type Destination = Exclude<RoutedMessage['target'], 'both'>;

export interface MessageRouter {
  /** Validates the message and delivers it to its destination(s). */
  route(message: RoutedMessage): Promise<void>;
}

export function resolveDestinations(target: RoutedMessage['target']): Destination[] {
  return target === 'both' ? ['claude', 'gemini'] : [target];
}

// TODO(session: "Ask both"): deliver through the AIProvider of each destination.
// TODO(session: Seedance): deliver 'seedance' through a VideoProvider.
// TODO(session: video pipeline): deliver 'local' to the ffmpeg renderer.
export class StubMessageRouter implements MessageRouter {
  async route(message: RoutedMessage): Promise<void> {
    const { target } = routedMessageSchema.parse(message);
    throw new NotImplementedError(`routing to ${resolveDestinations(target).join(', ')}`);
  }
}
