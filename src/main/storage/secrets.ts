import { safeStorage } from 'electron';
import { NotImplementedError } from '../errors';

/**
 * The only place allowed to handle secrets. Unused for now.
 * TODO(session: Seedance): store safeStorage-encrypted values under userData.
 */
export interface SecretStore {
  isAvailable(): boolean;
  set(name: string, value: string): Promise<void>;
  get(name: string): Promise<string | null>;
}

export const secrets: SecretStore = {
  isAvailable() {
    if (!safeStorage.isEncryptionAvailable()) return false;
    // Without a system keyring, Linux falls back to a hardcoded key: treat that as unavailable.
    return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
  },
  async set() {
    throw new NotImplementedError('saving a secret');
  },
  async get() {
    throw new NotImplementedError('reading a secret');
  },
};
