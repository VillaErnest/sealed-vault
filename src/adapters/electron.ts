import type { SecretStore } from "../keyCache.ts";

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): { toString(encoding: "base64"): string };
  decryptString(value: Uint8Array): string;
}

export interface TextFileLike {
  read(): string | null;
  write(text: string): void;
}

export function electronSecretStore(safeStorage: SafeStorageLike, file: TextFileLike): SecretStore {
  const read = (): Record<string, string> => JSON.parse(file.read() ?? "{}") as Record<string, string>;
  return {
    async get(key) {
      const stored = read()[key];
      if (!stored || !safeStorage.isEncryptionAvailable()) return null;
      return safeStorage.decryptString(Uint8Array.from(atob(stored), (c) => c.charCodeAt(0)));
    },
    async set(key, value) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error("this system has no keychain to protect secrets");
      file.write(JSON.stringify({ ...read(), [key]: safeStorage.encryptString(value).toString("base64") }));
    },
    async delete(key) {
      const values = read();
      delete values[key];
      file.write(JSON.stringify(values));
    },
  };
}
