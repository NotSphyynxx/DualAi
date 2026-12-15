import type { DualAiApi } from '../../shared/ipc';

declare global {
  interface Window {
    readonly api: DualAiApi;
  }
}
