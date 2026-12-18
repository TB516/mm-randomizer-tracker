import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Effect, Stream } from 'effect';
import { Zip } from 'effect/encoding';
import { afterEach, describe, expect, it } from 'vitest';

import type { SourceState } from '../../source';
import type { SoloSeed } from './solo-seed';
import { RecompSoloSource } from './source';

/** A solo seed's multidata with one location, as minipelago writes it. */
const multidata = {
  seed_name: 'test',
  locations: { '1': { '100': [200, 1, 0] } },
  precollected_items: { '1': [] },
  slot_data: {
    '1': {
      moon_remains_required: 4,
      majora_remains_required: 4,
      required_skull_tokens: 30,
      required_stray_fairies: 15,
      remains_allow_boss_warps: 0,
      shop_prices_ints: [],
      skullsanity: 1
    }
  },
  datapackage: {
    "Majora's Mask Recompiled": {
      item_name_to_id: { Hookshot: 200 },
      location_name_to_id: { 'North Clock Town Tree HP': 100 }
    }
  }
};

let folder: string | undefined;
afterEach(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
});

/**
 * Writes a solo seed's zip into a new temporary folder.
 *
 * @returns Paths to the zip and to the save next to it.
 */
const writeSeed = async () => {
  folder = mkdtempSync(join(tmpdir(), 'recomp-solo-'));
  const chunks = await Stream.make(
    Zip.file('AP_test.archipelago', `\u0003${JSON.stringify(multidata)}`)
  ).pipe(Stream.pipeThroughChannel(Zip.encode()), Stream.runCollect, Effect.runPromise);

  const seedPath = join(folder, 'AP_test_solo.zip');
  writeFileSync(seedPath, Buffer.concat(chunks));
  return { seedPath, savePath: join(folder, 'AP_test_solo.save.json') };
};

describe('recomp solo source', () => {
  it('waits for the session, rides out a half-written save, then tracks', async () => {
    const { seedPath, savePath } = await writeSeed();

    const seen = await Effect.gen(function* () {
      const source = yield* RecompSoloSource;
      const seen: Array<SourceState<SoloSeed>> = [];
      yield* source.changes.pipe(
        Stream.runForEach((state) => Effect.sync(() => seen.push(state))),
        Effect.forkScoped
      );

      /**
       * Waits for the source to report a status.
       *
       * @param status - The status to wait for.
       */
      const waitFor = (status: string) =>
        Stream.filter(source.changes, (state) => state.status.status === status).pipe(
          Stream.runHead,
          Effect.timeout('3 seconds')
        );

      // No save yet, then a save that's still `null`.
      yield* waitFor('waitingForSession');
      writeFileSync(savePath, 'null');
      yield* Effect.sleep('700 millis');

      // Caught half written, which the next read should get past.
      writeFileSync(savePath, '{"checked_locations": [10');
      yield* Effect.sleep('700 millis');

      writeFileSync(savePath, '{"checked_locations": [100], "store": {}}');
      yield* waitFor('tracking');

      // Caught half written again while tracking: keeps tracking with no flicker.
      writeFileSync(savePath, '{"checked_locations": [100');
      yield* Effect.sleep('700 millis');

      return seen;
    }).pipe(Effect.provide(RecompSoloSource.layer(seedPath)), Effect.scoped, Effect.runPromise);

    expect(seen.map((state) => state.status.status)).toEqual([
      'loading',
      'waitingForSession',
      'tracking'
    ]);
    const tracking = seen.at(-1);
    expect(tracking?.seed?.locations).toEqual([
      { id: 100, name: 'North Clock Town Tree HP', item: 'Hookshot' }
    ]);
    expect(tracking?.progress).toEqual({ checked: new Set([100]), held: null });
  });

  it("reports a file that isn't a seed", async () => {
    const { seedPath } = await writeSeed();
    writeFileSync(seedPath, 'not a zip');

    const state = await Effect.gen(function* () {
      const source = yield* RecompSoloSource;
      return yield* Stream.filter(source.changes, (each) => each.status.status !== 'loading').pipe(
        Stream.runHead,
        Effect.timeout('3 seconds')
      );
    }).pipe(Effect.provide(RecompSoloSource.layer(seedPath)), Effect.scoped, Effect.runPromise);

    expect(state._tag === 'Some' && state.value.status.status).toBe('error');
  });
});
