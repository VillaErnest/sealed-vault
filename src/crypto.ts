import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { randomBytes } from "@noble/ciphers/webcrypto";
import { scryptAsync } from "@noble/hashes/scrypt";

export interface KdfParams {
  algorithm: "scrypt";
  N: number;
  r: number;
  p: number;
  salt: string;
}

export interface SealedBox {
  v: 1;
  nonce: string;
  ciphertext: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function newKdfParams(N = 2 ** 17): KdfParams {
  return { algorithm: "scrypt", N, r: 8, p: 1, salt: toBase64(randomBytes(16)) };
}

export async function deriveVaultKey(passphrase: string, params: KdfParams): Promise<Uint8Array> {
  return scryptAsync(encoder.encode(passphrase.normalize("NFKC")), fromBase64(params.salt), { N: params.N, r: params.r, p: params.p, dkLen: 32 });
}

export function seal(key: Uint8Array, value: unknown, associated: string): SealedBox {
  const nonce = randomBytes(24);
  const cipher = xchacha20poly1305(key, nonce, encoder.encode(associated));
  return { v: 1, nonce: toBase64(nonce), ciphertext: toBase64(cipher.encrypt(encoder.encode(JSON.stringify(value)))) };
}

export function open<T>(key: Uint8Array, box: SealedBox, associated: string): T {
  const cipher = xchacha20poly1305(key, fromBase64(box.nonce), encoder.encode(associated));
  return JSON.parse(decoder.decode(cipher.decrypt(fromBase64(box.ciphertext)))) as T;
}
