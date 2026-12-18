import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Effect } from 'effect';
import { afterEach, describe, expect, it } from 'vitest';

import { MultiworldPasswords, type PasswordEncryption } from './passwords';

let folder: string | undefined;
afterEach(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
});

/** Simple reversible test cipher that guarantees ciphertext differs from plaintext. */
const fakeEncryption = (available: boolean): PasswordEncryption => ({
  isAvailable: () => available,
  encrypt: (plainText) => Buffer.from(plainText, 'utf8').map((byte) => byte ^ 0x5a),
  decrypt: (encrypted) => Buffer.from(encrypted.map((byte) => byte ^ 0x5a)).toString('utf8')
});

const withPasswords = <A>(
  directory: string,
  encryption: PasswordEncryption,
  use: (store: MultiworldPasswords['Service']) => Effect.Effect<A>
) =>
  MultiworldPasswords.use(use).pipe(
    Effect.provide(MultiworldPasswords.layerAt(directory, encryption)),
    Effect.runPromise
  );

describe('multiworld passwords', () => {
  it('persists encrypted passwords in userData keyed by address and slot, never plaintext', async () => {
    folder = mkdtempSync(join(tmpdir(), 'mw-passwords-'));
    const encryption = fakeEncryption(true);

    await withPasswords(folder, encryption, (store) =>
      Effect.all([
        store.set('archipelago.gg:38281', 'Link', 'secret-pass'),
        store.set('archipelago.gg:38281', 'Zelda', 'other-pass')
      ])
    );

    const diskPath = join(folder, 'multiworld-passwords.json');
    const raw = readFileSync(diskPath, 'utf8');
    expect(raw).not.toContain('secret-pass');
    expect(raw).not.toContain('other-pass');

    // A new launch decrypts both entries back.
    const loaded = await withPasswords(folder, encryption, (store) =>
      Effect.all([
        store.get('archipelago.gg:38281', 'Link'),
        store.get('archipelago.gg:38281', 'Zelda'),
        store.get('archipelago.gg:38281', 'Missing')
      ])
    );
    expect(loaded).toEqual(['secret-pass', 'other-pass', undefined]);

    // Clearing a password removes it from memory and disk.
    await withPasswords(folder, encryption, (store) =>
      store.set('archipelago.gg:38281', 'Link', '')
    );
    const afterClear = await withPasswords(folder, encryption, (store) =>
      Effect.all([
        store.get('archipelago.gg:38281', 'Link'),
        store.get('archipelago.gg:38281', 'Zelda')
      ])
    );
    expect(afterClear).toEqual([undefined, 'other-pass']);
  });

  it('keeps passwords in memory only when OS encryption is unavailable', async () => {
    folder = mkdtempSync(join(tmpdir(), 'mw-passwords-'));
    const encryption = fakeEncryption(false);

    const withinSession = await withPasswords(folder, encryption, (store) =>
      store
        .set('archipelago.gg:38281', 'Link', 'session-only')
        .pipe(Effect.andThen(store.get('archipelago.gg:38281', 'Link')))
    );
    expect(withinSession).toBe('session-only');
    expect(existsSync(join(folder, 'multiworld-passwords.json'))).toBe(false);
  });

  it('ignores undecryptable entries on disk instead of failing', async () => {
    folder = mkdtempSync(join(tmpdir(), 'mw-passwords-'));
    writeFileSync(
      join(folder, 'multiworld-passwords.json'),
      JSON.stringify({ '["archipelago.gg:38281","Link"]': 'broken' })
    );

    const throwingDecrypt: PasswordEncryption = {
      isAvailable: () => true,
      encrypt: (plainText) => Buffer.from(plainText, 'utf8'),
      decrypt: () => {
        throw new Error('keychain changed');
      }
    };

    const result = await withPasswords(folder, throwingDecrypt, (store) =>
      store.get('archipelago.gg:38281', 'Link')
    );
    expect(result).toBeUndefined();
  });
});
