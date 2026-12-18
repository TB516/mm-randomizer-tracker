import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem';
import * as NodePath from '@effect/platform-node/NodePath';
import { Context, Effect, FileSystem, Layer, Path, Schema, Semaphore } from 'effect';
import { app, safeStorage } from 'electron';

const passwordsFileName = 'multiworld-passwords.json';

/** Encrypted passwords on disk, keyed by room (`[address, slot]`) with base64 ciphertext values. */
const PasswordsFile = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String), {
  space: 2
});

/** Electron's `safeStorage` operations used to encrypt and decrypt saved room passwords. */
export type PasswordEncryption = {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plainText: string) => Uint8Array;
  readonly decrypt: (encrypted: Uint8Array) => string;
};

const electronEncryption: PasswordEncryption = {
  // On Linux without a desktop keyring, Electron falls back to `basic_text` (a hardcoded key)
  // while still reporting `isEncryptionAvailable() === true`; treat that as unavailable so
  // passwords aren't written to disk unencrypted.
  isAvailable: () =>
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
  encrypt: (plainText) => safeStorage.encryptString(plainText),
  decrypt: (encrypted) => safeStorage.decryptString(Buffer.from(encrypted))
};

/**
 * Builds a prototype-safe key identifying a multiworld room by its address and slot.
 *
 * @param address - Server address (`host:port`).
 * @param slot - Player slot name.
 * @returns A unique JSON array string key.
 */
const roomKey = (address: string, slot: string) => JSON.stringify([address, slot]);

/**
 * Stores optional Archipelago room passwords encrypted with Electron's `safeStorage` in a separate
 * file in `userData`, never in `settings.json`. When OS encryption isn't available, passwords stay
 * in memory for the current session only and are never written to disk.
 */
export class MultiworldPasswords extends Context.Service<
  MultiworldPasswords,
  {
    /**
     * Looks up the saved password for a room, if any.
     *
     * @param address - Server address.
     * @param slot - Player slot name.
     * @returns The password, or undefined when none is stored.
     */
    readonly get: (address: string, slot: string) => Effect.Effect<string | undefined>;

    /**
     * Saves a room's password (or removes it when empty).
     *
     * @param address - Server address.
     * @param slot - Player slot name.
     * @param password - The password to store, or empty string to clear it.
     */
    readonly set: (address: string, slot: string, password: string) => Effect.Effect<void>;
  }
>()('mm3d-randomizer-tracker/main/recomp/multiworld/MultiworldPasswords') {
  /**
   * Password store backed by a folder and encryption implementation.
   *
   * @param directory - The folder `multiworld-passwords.json` goes in.
   * @param encryption - Encryption backend (defaults to Electron's `safeStorage`).
   */
  static readonly layerAt = (
    directory: string,
    encryption: PasswordEncryption = electronEncryption
  ) =>
    Layer.effect(
      MultiworldPasswords,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(directory, passwordsFileName);

        const decrypted = new Map<string, string>();
        const encrypted = new Map<string, string>();

        if (encryption.isAvailable()) {
          const stored = yield* fs.readFileString(file).pipe(
            Effect.flatMap(Schema.decodeEffect(PasswordsFile)),
            Effect.orElseSucceed((): Readonly<Record<string, string>> => ({}))
          );

          for (const [key, value] of Object.entries(stored)) {
            const plain = yield* Effect.try(() =>
              encryption.decrypt(Buffer.from(value, 'base64'))
            ).pipe(
              Effect.catch((error) =>
                Effect.logWarning('Could not decrypt saved multiworld password', error).pipe(
                  Effect.as(undefined)
                )
              )
            );
            if (plain === undefined) continue;

            decrypted.set(key, plain);
            encrypted.set(key, value);
          }
        }

        // Writes one at a time, so an older write can't finish last and overwrite a newer one.
        const writing = yield* Semaphore.make(1);
        const persist = Effect.fn('MultiworldPasswords.persist')(
          function* () {
            const contents = yield* Schema.encodeEffect(PasswordsFile)(
              Object.fromEntries(encrypted)
            );
            yield* fs.makeDirectory(directory, { recursive: true });
            yield* fs.writeFileString(file, contents, { mode: 0o600 });
          },
          (effect) => writing.withPermit(effect),
          Effect.catch((error) => Effect.logError('Could not save multiworld passwords', error))
        );

        const get = (address: string, slot: string) =>
          Effect.sync(() => decrypted.get(roomKey(address, slot)));

        const set = Effect.fn('MultiworldPasswords.set')(function* (
          address: string,
          slot: string,
          password: string
        ) {
          const key = roomKey(address, slot);

          if (password === '') {
            decrypted.delete(key);
            if (!encrypted.delete(key) || !encryption.isAvailable()) return;

            yield* persist();
            return;
          }

          decrypted.set(key, password);
          if (!encryption.isAvailable()) return;

          const cipher = yield* Effect.try(() =>
            Buffer.from(encryption.encrypt(password)).toString('base64')
          ).pipe(
            Effect.catch((error) =>
              Effect.logError('Could not encrypt multiworld password', error).pipe(
                Effect.as(undefined)
              )
            )
          );
          if (cipher === undefined) return;

          encrypted.set(key, cipher);
          yield* persist();
        });

        return MultiworldPasswords.of({ get, set });
      })
    ).pipe(Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)));

  /** Live password store in Electron's per-user app folder, encrypted with `safeStorage`. */
  static readonly layer = Layer.suspend(() => MultiworldPasswords.layerAt(app.getPath('userData')));
}
