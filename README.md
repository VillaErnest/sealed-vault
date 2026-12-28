# sealed-vault

Keep secrets (site logins, session cookies, API keys) in a synced backend that never receives their values in clear.
A passphrase derives the key on each device, and the app seals each value with that key before it leaves the device.

Extracted from Novel Reader, a reader app, where it runs on a phone and a desktop sharing one backend.

## Status

Version 0.1.0, the first release (December 2026). It is a small TypeScript library built on `@noble/ciphers` and
`@noble/hashes`. The two keychain adapters take the platform module as an argument, so the package depends on neither
Expo nor Electron.

## Install

Not on npm. Install a tagged release from GitHub, for example with pnpm:

```sh
pnpm add https://github.com/VillaErnest/sealed-vault/releases/download/v0.1.0/sealed-vault-0.1.0.tgz
```

The release has the packed package attached: compiled JavaScript and type declarations.

## What it gives you

- `newKdfParams()` and `deriveVaultKey(passphrase, params)`: scrypt (N 2^17 by default, r 8, p 1) over the
  NFKC-normalised passphrase, giving a 32-byte key. The params (with a random 16-byte salt) are stored next to the
  vault and are not secret.
- `seal(key, value, associated)` and `open(key, box, associated)`: XChaCha20-Poly1305 with a random 24-byte
  nonce over the JSON text of `value`. `associated` binds a box to its row (for example `myapp:credential:github`), so a
  box copied into another row fails to open. A box is `{ v: 1, nonce, ciphertext }` with both fields in base64.
- `sealCheck(key, label)` and `keyMatchesCheck(key, box, label)`: a sealed known value stored once per vault, so a
  wrong passphrase is caught before anything is written with the wrong key.
- `KeyCache`: remembers the derived key in a `SecretStore` (the device keychain) for a set number of days.
  `remember` returns `false` when no store was supplied or the store refuses the write. `recall` returns `null` and
  deletes the entry when it has expired, is not JSON, does not hold a text `key` and a numeric `expires`, or holds a
  `key` that is not valid base64. It also returns `null` when there is no store or the store cannot be read. On
  `null` the app asks for the passphrase again. `recall` does not check the length of the decoded key: a `key` that
  decodes to some other number of bytes than 32 is returned as it is, and `keyMatchesCheck` returns `false` for it.
  `available` says whether a store was supplied. The base64 check is in the source after 0.1.0; in the 0.1.0 tarball
  `recall` throws on such an entry.
- `VaultState` (`NotSetUp`, `Locked`, `Unlocked`) and `IsVaultOpen`.
- Keychain adapters: `sealed-vault/expo` wraps `expo-secure-store`, calling it with the key and value only, so the
  store's default options apply. `sealed-vault/electron` wraps Electron `safeStorage` over a text file you supply: the
  file holds a JSON object of encrypted values, `set` throws when `isEncryptionAvailable()` is false, and `get` returns
  `null` in that case.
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

`associatedFor` stands for a function of your own that builds the label for a row; the library does not supply one.

## Threat model

Protects against:

- The backend operator, a leaked database dump or a misconfigured policy: rows hold sealed boxes, the KDF params and
  the check box. What stays readable without the passphrase is listed under metadata below.
- Rows swapped or copied between records: the associated data no longer matches and `open` throws.
- Someone with a stolen database trying passphrases: each guess costs one scrypt run at the stored params. A short
  passphrase is still guessable; the cost only slows it.

Does not protect against:

- A compromised device while the vault is unlocked: the key is in memory and, if cached, in the keychain.
- A weak passphrase. There is no recovery: losing the passphrase loses the vault.
- Metadata: how many records exist, their names if stored in clear (`name` in the example schema), when they change,
  and the size of each sealed value. Values are sealed without padding, so the length of a box follows the length of
  the JSON text it holds.
- Rollback: the backend can serve an older box for a row, which still opens. Add a version to the sealed value if
  that matters to you.
- Changing the passphrase re-seals nothing on its own: derive the new key and re-seal every record.

## Development

Needs Node and pnpm (the version is pinned in `package.json`). From a clone of this repo:

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

- `pnpm typecheck` runs `tsc` over `src` and `test` without emitting.
- `pnpm test` runs the Vitest suite in `test/vault.test.ts`. It uses an in-memory secret store and stand-ins for the
  Expo and Electron modules, so it needs no device and no network.
- `pnpm build` compiles `src` to `dist/` with `tsconfig.build.json`. `dist/` is generated and not committed.
- `pnpm pack` produces the release tarball after a build.

`.github/workflows/ci.yml` defines the same steps (install, typecheck, test, build, pack) for pushes to `main` and
pull requests, with a release step for `v*` tags.

## Codebase map

The library is seven files under `src`. A good reading order is the order below.

| File | What it holds |
| --- | --- |
| `src/crypto.ts` | `KdfParams`, `SealedBox`, `newKdfParams`, `deriveVaultKey`, `seal`, `open`, and the base64 helpers `toBase64` and `fromBase64`. |
| `src/check.ts` | `sealCheck` and `keyMatchesCheck`, built on `seal` and `open`. |
| `src/keyCache.ts` | The `SecretStore` interface and `KeyCache` (`remember`, `recall`, `forget`, `available`). |
| `src/state.ts` | The `VaultState` names and `IsVaultOpen`. |
| `src/adapters/expo.ts` | `expoSecretStore`, a `SecretStore` over `expo-secure-store`. Exported as `sealed-vault/expo`. |
| `src/adapters/electron.ts` | `electronSecretStore`, a `SecretStore` over Electron `safeStorage` and a text file. Exported as `sealed-vault/electron`. |
| `src/index.ts` | Re-exports everything except the two adapters. |

Outside `src`: `test/vault.test.ts` covers sealing and opening, NFKC-equal passphrases, the check value, the key
cache (expiry, an entry that is not JSON, a key that is not valid base64, no keychain), both adapters and
`IsVaultOpen`. `examples/owner-only-rls.sql` is the example backend schema.

How an unlock flows: the app reads the stored `KdfParams` and check box, calls `deriveVaultKey`, confirms the key with
`keyMatchesCheck`, then hands it to `KeyCache.remember`, which writes it through a `SecretStore` adapter. After that
the app calls `seal` before each write and `open` after each read.

The library stores nothing itself. Sealed boxes, the KDF params and the check box live in the app's backend, and the
cached key lives in whatever `SecretStore` the app passes in.

## Licence

MIT, see `LICENSE`.
