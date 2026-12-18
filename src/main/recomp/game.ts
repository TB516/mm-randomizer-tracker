import { Context, Layer } from 'effect';

import type { NeededItem } from '../../shared/tracker-state';
import type { FoundItem } from '../found-items';
import type { Game, GameCheck } from '../game';
import type { Progress } from '../source';
import { itemNameOf } from './item-names';
import { findChecksNeeds } from './logic/check-needs';
import { evaluateLogic, type LogicSeed } from './logic/engine';
import { type ItemName as ApItemName, items as apItems } from './logic/generated/items';
import { locations as apLocations } from './logic/generated/locations';
import type { Rule } from './logic/helpers';
import type { LogicSettings } from './logic/settings';
import { displayNameOf, placeInZones, type ZonePlacement } from './zones';

/** What the recomp game needs from a seed, whichever source read it. */
export type RecompSeed = {
  /** Tells seeds apart: the Archipelago seed name, and the slot in multiworld. */
  readonly id: string;
  readonly locations: ReadonlyArray<{
    /** Archipelago's ID for the location, which checked locations use. */
    readonly id: number;
    readonly name: string;
    /** The item placed here in a solo seed, or null in multiworld where unchecked items are hidden. */
    readonly item: string | null;
  }>;
  /** The starting items in a solo seed, by their names in the apworld. Empty in multiworld. */
  readonly startingItems: ReadonlyArray<string>;
  readonly settings: LogicSettings;
};

/**
 * Extra copies `__init__.py` always adds or locks in addition to `Items.py`'s `num_exist`
 * (`swordless`, `shieldless`, and `shuffle_spiderhouse_reward` each place or add +1 copy), so the
 * pool totals are 3 Progressive Swords, 2 Progressive Shields, and 2 Progressive Wallets.
 */
const extraPoolCounts: Partial<Record<ApItemName, number>> = {
  'Progressive Sword': 1,
  'Progressive Shield': 1,
  'Progressive Wallet': 1
};

/** Fixed total count of every item in a 0.9.5a seed, used by multiworld `findNeeds`. */
const multiworldPoolTotals: ReadonlyMap<string, number> = new Map(
  apItems
    .filter(({ count }) => count > 0)
    .map(({ name, count }) => [name, count + (extraPoolCounts[name] ?? 0)])
);

const locationsByName = new Map<string, (typeof apLocations)[number]>(
  apLocations.map((location) => [location.name, location])
);

/** A location from a newer apworld than the logic was converted from shows in Other. */
const unknownPlacement: ReadonlyArray<ZonePlacement> = [{ zone: 'other', countedElsewhere: false }];

/** One expanded check entry, linking a displayed check back to its apworld location and rule. */
type PreparedCheck = {
  readonly locationId: number;
  readonly locationName: string;
  readonly rule?: Rule;
  readonly check: GameCheck;
};

/** What's worked out once per seed: expanded checks, primary check index by location ID, and logic input. */
type Prepared = {
  readonly entries: ReadonlyArray<PreparedCheck>;
  readonly checks: ReadonlyArray<GameCheck>;
  readonly indexById: ReadonlyMap<number, number>;
  readonly logic: LogicSeed;
};

const prepared = new WeakMap<RecompSeed, Prepared>();

/**
 * Works out a seed's checks and logic once, since the tracker asks on every change. Tingle maps
 * expand to two check entries (one per zone where Tingle sells the map), while `indexById` maps
 * each Archipelago location ID to its primary check index.
 *
 * @param seed - The seed.
 * @returns Its expanded checks, primary index by location ID, and what logic needs from it.
 */
const prepare = (seed: RecompSeed) => {
  const known = prepared.get(seed);
  if (known) return known;

  const entries: Array<PreparedCheck> = [];
  const indexById = new Map<number, number>();

  for (const { id, name, item } of seed.locations) {
    const location = locationsByName.get(name);
    const placements = location ? placeInZones(location) : unknownPlacement;
    const checkItem = item === null ? null : { key: itemNameOf(item), name: item };

    indexById.set(id, entries.length);

    for (const { zone, countedElsewhere, rule } of placements) {
      entries.push({
        locationId: id,
        locationName: name,
        ...(rule ? { rule } : {}),
        check: { name: displayNameOf(name, zone), zone, countedElsewhere, item: checkItem }
      });
    }
  }

  const checks = entries.map((entry) => entry.check);
  const logic = {
    settings: seed.settings,
    locations: new Set(seed.locations.map(({ name }) => name))
  };

  const result = { entries, checks, indexById, logic };
  prepared.set(seed, result);
  return result;
};

/**
 * Lists every item found: in multiworld, everything received from the server; in solo, the
 * starting items and the items at checked locations. The mod never removes items, so that's
 * everything the player has.
 *
 * @param seed - The seed.
 * @param progress - The player's progress.
 * @returns The items, by their names in the apworld.
 */
const findFound = (seed: RecompSeed, progress: Progress) => {
  if (progress.received !== undefined) return progress.received.map((item) => item.name);

  return [
    ...seed.startingItems,
    ...seed.locations.flatMap(({ id, item }) =>
      progress.checked.has(id) && item !== null ? [item] : []
    )
  ];
};

/**
 * Counts items still out there to suggest for blocked checks. Solo reads unchecked locations from
 * the seed; multiworld subtracts received items from the fixed apworld pool totals.
 *
 * @param seed - The seed.
 * @param progress - The player's progress.
 * @returns How many of each item remain out there, by apworld item name.
 */
const findMissing = (seed: RecompSeed, progress: Progress) => {
  if (progress.received !== undefined) {
    const missing = new Map(multiworldPoolTotals);
    // `skullsanity = 2` leaves Spider House tokens out of the pool and drops their rules.
    if (seed.settings.skullsanity === 2) {
      missing.delete('Swamp Skulltula Token');
      missing.delete('Ocean Skulltula Token');
    }

    for (const { name } of progress.received) {
      const left = missing.get(name);
      if (left !== undefined) missing.set(name, Math.max(0, left - 1));
    }

    return missing;
  }

  const missing = new Map<string, number>();
  for (const { id, item } of seed.locations) {
    if (!progress.checked.has(id) && item !== null) {
      missing.set(item, (missing.get(item) ?? 0) + 1);
    }
  }

  return missing;
};

/** Recomp's game: the converted apworld logic, and its seeds' locations sorted into zones. */
export class RecompGame extends Context.Service<RecompGame, Game<RecompSeed>>()(
  'mm3d-randomizer-tracker/main/recomp/RecompGame'
) {
  /** Recomp game live layer. */
  static readonly layer = Layer.succeed(
    RecompGame,
    RecompGame.of({
      checks: (seed) => prepare(seed).checks,

      startingItems: (seed) =>
        seed.startingItems.flatMap((item) => {
          const name = itemNameOf(item);
          return name ? [name] : [];
        }),

      // A new file starts on one heart, and `Link's Inventory (Heart Item #...)` gives the rest.
      baseHearts: 1,

      collected: (seed, checked) =>
        prepare(seed).entries.map(({ locationId }) => checked.has(locationId)),

      inLogic: (seed, progress) => {
        const { entries, logic } = prepare(seed);
        const { inLogic, state } = evaluateLogic(logic, findFound(seed, progress));
        return entries.map(({ locationName, rule }) =>
          rule ? rule(state) : inLogic.has(locationName)
        );
      },

      findNeeds: (seed, progress, ids) => {
        const { entries, logic } = prepare(seed);
        const queries = ids.flatMap((id) => {
          const entry = entries[id];
          return entry && !progress.checked.has(entry.locationId)
            ? [{ id, location: entry.locationName, ...(entry.rule ? { rule: entry.rule } : {}) }]
            : [];
        });

        const toNeededItem = ({ name, count }: { name: string; count: number }): NeededItem => ({
          key: itemNameOf(name),
          name,
          count
        });

        const needs = findChecksNeeds(
          logic,
          findFound(seed, progress),
          findMissing(seed, progress),
          queries
        );
        return new Map(
          [...needs].map(([id, each]) => [
            id,
            each.kind === 'unreachable'
              ? each
              : { kind: each.kind, items: each.items.map(toNeededItem) }
          ])
        );
      },

      foundItems: (seed, progress) => {
        if (progress.received === undefined) return null;

        const { indexById } = prepare(seed);
        return progress.received.flatMap(({ name, source }): ReadonlyArray<FoundItem> => {
          const key = itemNameOf(name);
          if (!key) return [];
          if (source === 'starting' || 'player' in source) return [{ name: key, source }];

          const checkIndex = indexById.get(source.locationId);
          return [{ name: key, source: checkIndex ?? 'starting' }];
        });
      },

      checkItems: (seed, progress) => {
        if (!progress.scouted) return null;

        const { scouted } = progress;
        return prepare(seed).entries.map(({ locationId }) => scouted.get(locationId) ?? null);
      }
    })
  );
}
