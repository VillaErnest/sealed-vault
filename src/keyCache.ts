import { fromBase64, toBase64 } from "./crypto.ts";

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

function parseCached(raw: string): { key: Uint8Array; expires: number } | null {
  try {
    const parsed = JSON.parse(raw) as { key?: unknown; expires?: unknown };
    if (typeof parsed.key !== "string" || typeof parsed.expires !== "number") return null;

    return { key: fromBase64(parsed.key), expires: parsed.expires };
  } catch {
    return null;
  }
}

export interface KeyCacheOptions {
  name: string;
  days: number;
  now?: () => number;
}

export class KeyCache {
  private readonly now: () => number;

  constructor(
    private readonly secrets: SecretStore | null,
    private readonly options: KeyCacheOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  get available(): boolean {
    return this.secrets !== null;
  }

  async remember(key: Uint8Array): Promise<boolean> {
    if (!this.secrets) return false;
    try {
      await this.secrets.set(this.options.name, JSON.stringify({ key: toBase64(key), expires: this.now() + this.options.days * 86400000 }));
      return true;
    } catch {
      return false;
    }
  }

  async recall(): Promise<Uint8Array | null> {
    const raw = await this.secrets?.get(this.options.name).catch(() => null);
    if (!raw) return null;
    const parsed = parseCached(raw);
    if (parsed && parsed.expires >= this.now()) return parsed.key;
    await this.forget();
    return null;
  }

  async forget(): Promise<void> {
    await this.secrets?.delete(this.options.name).catch(() => undefined);
  }
}
