import { createHash } from 'node:crypto';

import { Effect } from 'effect';

import { readSeedFile } from '../../seed-file';
import { createLogicSeed, type LogicSeed } from '../logic/engine';
import { applyIpsPatch } from './ips';
import { readItemOverrides } from './item-overrides';
import { placeChecks, type SeedCheck } from './place-in-zone';
import { readSeedSettings } from './seed-settings';
import { readLocations } from './spoiler-data';

/** What the tracker needs from an MM3D seed. Holds every item's location, so stays in main. */
export type Mm3dSeed = {
  /** A hash of the patch, which tells seeds apart. */
  readonly id: string;
  /** The seed's checks in location-table order, each sorted into its zone. */
  readonly checks: ReadonlyArray<SeedCheck>;
  readonly logic: LogicSeed;
};

/**
 * Loads a seed's checks and what logic needs from its `code.ips` patch.
 *
 * @param path - Path to the seed's `code.ips`.
 * @returns A hash of the patch that tells seeds apart, the seed's checks in location-table order,
 * each sorted into its zone, and what logic needs. Every logic mode uses the same rules: v1.5.1 has no glitched rules, and the no-logic and
 * vanilla modes only skip the rules when placing items, so the rules still say what's reachable.
 */
export const loadSeed = Effect.fn('loadSeed')(function* (path: string) {
  const patch = yield* readSeedFile(path);

  const image = yield* applyIpsPatch(patch);
  const locations = yield* readLocations(image);
  const settings = yield* readSeedSettings(image);

  const logic = createLogicSeed(
    locations,
    readItemOverrides(image),
    settings.logicSettings,
    settings.startingItems
  );

  const id = createHash('sha256').update(patch).digest('hex');
  return { id, checks: placeChecks(locations), logic } satisfies Mm3dSeed;
});
