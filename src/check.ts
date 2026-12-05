import { open, seal, type SealedBox } from "./crypto.ts";

export interface CheckLabel {
  value: string;
  associated: string;
}

export function sealCheck(key: Uint8Array, label: CheckLabel): SealedBox {
  return seal(key, label.value, label.associated);
}

export function keyMatchesCheck(key: Uint8Array, box: SealedBox, label: CheckLabel): boolean {
  try {
    return open<string>(key, box, label.associated) === label.value;
  } catch {
    return false;
  }
}
