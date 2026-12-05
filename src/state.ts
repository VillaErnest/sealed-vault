export const VaultState = {
  NotSetUp: "NotSetUp",
  Locked: "Locked",
  Unlocked: "Unlocked",
} as const;
export type VaultState = (typeof VaultState)[keyof typeof VaultState];

export function IsVaultOpen(vault: VaultState): boolean {
  return vault === VaultState.Unlocked;
}
