import { existsSync, readdirSync, readFileSync } from 'node:fs';

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem';
import { Effect, Schema } from 'effect';
import { describe, expect, it } from 'vitest';

import { loadSoloSeed, readMultidataText } from '../solo/solo-seed';
import { findLocationsInLogic, victoryLocation } from './engine';

/**
 * Test seeds, one folder each under `fixtures/recomp/`: the seed's `AP_<seed>_solo.zip`, generated
 * with Minipelago's `MMGenerate.py` (`default` from the in-game solo settings, `max-sanity` with every
 * shuffle on, swordless, shieldless and 7 starting hearts as pieces). `RECOMP_SEED` adds the path to one more, to replay a
 * seed that can't be checked in.
 */
const fixturesFolder = new URL('../../../../fixtures/recomp/', import.meta.url);
const seedPaths = [
  ...(existsSync(fixturesFolder) ? readdirSync(fixturesFolder) : []).flatMap((name) => {
    const folder = new URL(`${name}/`, fixturesFolder);
    return readdirSync(folder)
      .filter((file) => file.endsWith('_solo.zip'))
      .map((file) => new URL(file, folder).pathname);
  }),
  ...(process.env['RECOMP_SEED'] ? [process.env['RECOMP_SEED']] : [])
];

/** The playthrough in the multidata: each sphere's location IDs, by player. */
const Spheres = Schema.fromJsonString(
  Schema.Struct({ spheres: Schema.Array(Schema.Struct({ '1': Schema.Array(Schema.Number) })) })
);

describe('recomp logic', () => {
  // A missing fixture folder would otherwise skip the replay without anyone noticing.
  it('has seeds to replay', () => {
    expect(seedPaths.length).toBeGreaterThan(0);
  });

  it.each(seedPaths)(
    "reaches each of the playthrough's spheres in %s with only the items from earlier ones, and no more",
    async (path) => {
      const seed = await loadSoloSeed(path).pipe(
        Effect.provide(NodeFileSystem.layer),
        Effect.runPromise
      );
      const { spheres } = await readMultidataText(readFileSync(path)).pipe(
        Effect.flatMap(Schema.decodeEffect(Spheres)),
        Effect.runPromise
      );
      expect(spheres.length).toBeGreaterThan(0);

      const locationsById = new Map(seed.locations.map((location) => [location.id, location]));
      const logicSeed = {
        settings: seed.settings,
        locations: new Set(seed.locations.map((location) => location.name))
      };

      const found = [...seed.startingItems];
      // The spheres hold every location, so logic should reach exactly the ones up to this sphere.
      const reached = new Set<string>();
      for (const [sphere, ids] of spheres.entries()) {
        const locations = ids['1'].flatMap((id) => locationsById.get(id) ?? []);
        expect(locations.length, `sphere ${sphere + 1}`).toBe(ids['1'].length);

        const inLogic = findLocationsInLogic(logicSeed, found);
        expect(
          locations.filter(({ name }) => !inLogic.has(name)).map(({ name }) => name),
          `sphere ${sphere + 1}`
        ).toEqual([]);

        for (const { name } of locations) reached.add(name);
        expect(
          seed.locations.filter(({ name }) => inLogic.has(name) && !reached.has(name)),
          `too early at sphere ${sphere + 1}`
        ).toEqual([]);

        found.push(...locations.map((location) => location.item));
      }

      expect(findLocationsInLogic(logicSeed, found).has(victoryLocation)).toBe(true);
    }
  );
});
