import type { SecretStore } from "../keyCache.ts";

export interface ExpoSecureStoreModule {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export function expoSecretStore(secureStore: ExpoSecureStoreModule): SecretStore {
  return {
    get: (key) => secureStore.getItemAsync(key),
    set: (key, value) => secureStore.setItemAsync(key, value),
    delete: (key) => secureStore.deleteItemAsync(key),
  };
}
