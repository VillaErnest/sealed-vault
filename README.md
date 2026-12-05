# sealed-vault

Keep secrets (site logins, session cookies, API keys) in a synced backend that only ever sees ciphertext.
A passphrase derives the key on each device; every value is sealed before it leaves the device.

Extracted from Novel Reader, a personal reader app, where it runs on an iPhone and a desktop sharing one backend.

## What it gives you

- `newKdfParams()` and `deriveVaultKey(passphrase, params)`: scrypt (N 2^17 by default, r 8, p 1) over the
  NFKC-normalised passphrase, 32-byte key. The params (with a random salt) are stored next to the vault and are
  not secret.
- `seal(key, value, associated)` and `open(key, box, associated)`: XChaCha20-Poly1305 with a random 24-byte
  nonce. `associated` binds a box to its row (for example `myapp:credential:github`), so a box copied into another
  row fails to open.
- `sealCheck(key, label)` and `keyMatchesCheck(key, box, label)`: a sealed known value stored once per vault, so a
  wrong passphrase is caught before anything is written with the wrong key.
- `KeyCache`: remembers the derived key in the device keychain for a set number of days, drops it when it expires
  or is unreadable, and reports when there is no keychain (the app then just asks for the passphrase again).
- `VaultState` (`NotSetUp`, `Locked`, `Unlocked`) and `IsVaultOpen`.
- Keychain adapters: `sealed-vault/expo` wraps `expo-secure-store`, and
  `sealed-vault/electron` wraps Electron `safeStorage` over a file you supply. Both take the module as
  an argument, so the package depends on neither.
- `examples/owner-only-rls.sql`: Supabase tables for the KDF params, the check box and sealed records, with
  owner-only row level security.

## Flow

1. Set up: `params = newKdfParams()`, `key = await deriveVaultKey(passphrase, params)`, store `params` and
   `sealCheck(key, label)` in `vault_meta`.
2. Unlock on any device: read `vault_meta`, derive the key, `keyMatchesCheck` or report a wrong passphrase, then
   `KeyCache.remember(key)`.
3. Next launch: `KeyCache.recall()`, confirm it with `keyMatchesCheck`, otherwise ask again.
4. Write: `seal(key, value, associatedFor(row))`. Read: `open(key, box, associatedFor(row))`.
5. Lock: forget the key in memory and call `KeyCache.forget()`.

## Threat model

Protects against:

- The backend operator, a leaked database dump or a misconfigured policy: rows hold sealed boxes, the KDF params and
  the check box. Without the passphrase they reveal nothing but row counts, names you chose to leave in clear
  (`platform`, `kind`) and timestamps.
- Rows swapped or copied between records: the associated data no longer matches and `open` throws.
- Someone with a stolen database trying passphrases: each guess costs one scrypt run at the stored params. A short
  passphrase is still guessable; the cost only slows it.

Does not protect against:

- A compromised device while the vault is unlocked: the key is in memory and, if cached, in the keychain.
- A weak passphrase. There is no recovery: losing the passphrase loses the vault.
- Metadata: which records exist, their names if stored in clear, and when they change.
- Rollback: the backend can serve an older box for a row, which still opens. Add a version to the sealed value if
  that matters to you.
- Changing the passphrase re-seals nothing on its own: derive the new key and re-seal every record.

## Install

Not on npm. Install a tagged release from GitHub, for example with pnpm:

```sh
pnpm add https://github.com/VillaErnest/sealed-vault/releases/download/v0.1.0/sealed-vault-0.1.0.tgz
```

Each release attaches the packed package (compiled JavaScript and type declarations) built by CI from that tag.

## Licence

MIT, see `LICENSE`.
