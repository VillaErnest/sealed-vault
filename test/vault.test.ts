import { describe, expect, it } from "vitest";
import { deriveVaultKey, IsVaultOpen, KeyCache, keyMatchesCheck, newKdfParams, open, seal, sealCheck, VaultState, type SecretStore } from "../src/index.ts";
import { electronSecretStore } from "../src/adapters/electron.ts";
import { expoSecretStore } from "../src/adapters/expo.ts";

const label = { value: "example-check", associated: "example:check" };

function memorySecrets(): SecretStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    get: async (k) => values.get(k) ?? null,
    set: async (k, v) => void values.set(k, v),
    delete: async (k) => void values.delete(k),
  };
}

describe("sealed boxes", () => {
  it("opens with the same key and associated data only", async () => {
    const params = newKdfParams(2 ** 10);
    const key = await deriveVaultKey("correct horse", params);
    const box = seal(key, { token: "abc" }, "row:1");
    expect(open(key, box, "row:1")).toEqual({ token: "abc" });
    expect(() => open(key, box, "row:2")).toThrow();
    const other = await deriveVaultKey("wrong horse", params);
    expect(() => open(other, box, "row:1")).toThrow();
  });

  it("derives the same key from NFKC-equal passphrases", async () => {
    const params = newKdfParams(2 ** 10);
    expect(await deriveVaultKey("ｐａｓｓ", params)).toEqual(await deriveVaultKey("pass", params));
  });
});

describe("check value", () => {
  it("accepts the right key and rejects any other", async () => {
    const params = newKdfParams(2 ** 10);
    const key = await deriveVaultKey("one", params);
    const box = sealCheck(key, label);
    expect(keyMatchesCheck(key, box, label)).toBe(true);
    expect(keyMatchesCheck(await deriveVaultKey("two", params), box, label)).toBe(false);
    expect(keyMatchesCheck(key, box, { ...label, value: "other" })).toBe(false);
  });
});

describe("key cache", () => {
  it("remembers a key until it expires, then forgets it", async () => {
    let now = 0;
    const secrets = memorySecrets();
    const cache = new KeyCache(secrets, { name: "k", days: 1, now: () => now });
    const key = new Uint8Array([1, 2, 3]);
    expect(await cache.remember(key)).toBe(true);
    expect(await cache.recall()).toEqual(key);
    now = 86400000 + 1;
    expect(await cache.recall()).toBeNull();
    expect(secrets.values.has("k")).toBe(false);
  });

  it("drops a corrupt entry and works without a keychain", async () => {
    const secrets = memorySecrets();
    secrets.values.set("k", "not json");
    expect(await new KeyCache(secrets, { name: "k", days: 1 }).recall()).toBeNull();
    expect(secrets.values.has("k")).toBe(false);
    const none = new KeyCache(null, { name: "k", days: 1 });
    expect(await none.remember(new Uint8Array([1]))).toBe(false);
    expect(await none.recall()).toBeNull();
  });

  it("drops an entry whose key is not valid base64", async () => {
    const secrets = memorySecrets();
    secrets.values.set("k", JSON.stringify({ key: "%%%", expires: 86400000 }));
    const cache = new KeyCache(secrets, { name: "k", days: 1, now: () => 0 });

    expect(await cache.recall()).toBeNull();
    expect(secrets.values.has("k")).toBe(false);
  });
});

describe("adapters", () => {
  it("expo store passes through to SecureStore", async () => {
    const values = new Map<string, string>();
    const store = expoSecretStore({ getItemAsync: async (k) => values.get(k) ?? null, setItemAsync: async (k, v) => void values.set(k, v), deleteItemAsync: async (k) => void values.delete(k) });
    await store.set("a", "1");
    expect(await store.get("a")).toBe("1");
    await store.delete("a");
    expect(await store.get("a")).toBeNull();
  });

  it("electron store keeps only encrypted values in the file", async () => {
    let text: string | null = null;
    const safeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (v: string) => Buffer.from(`enc:${v}`),
      decryptString: (b: Uint8Array) => Buffer.from(b).toString().slice(4),
    };
    const store = electronSecretStore(safeStorage, { read: () => text, write: (t) => void (text = t) });
    await store.set("a", "secret");
    expect(text).not.toContain("secret");
    expect(await store.get("a")).toBe("secret");
    await store.delete("a");
    expect(await store.get("a")).toBeNull();
  });
});

describe("state", () => {
  it("is open only when unlocked", () => {
    expect(IsVaultOpen(VaultState.Unlocked)).toBe(true);
    expect(IsVaultOpen(VaultState.Locked)).toBe(false);
    expect(IsVaultOpen(VaultState.NotSetUp)).toBe(false);
  });
});
