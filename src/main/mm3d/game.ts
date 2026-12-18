import { Context, Layer } from 'effect';

import type { ItemName } from '../../shared/items';
import type { Game } from '../game';
import { findChecksNeeds } from './logic/check-needs';
import { findItemKey, findLocationsInLogic } from './logic/engine';
import { itemNameOf } from './logic/item-names';
import type { Mm3dSeed } from './seed/load-seed';

/**
 * Finds the game's name for an item by its name in the seed.
 *
 * @param seedName - The item's name in the seed, such as "Hookshot".
 * @returns Its name, such as `ITEM_HOOKSHOT`, or null for an item with none.
 */
const findItemName = (seedName: string) => {
  const key = findItemKey(seedName);
  return key && itemNameOf(key);
};

/**
 * Finds which checks are collected, and the table indexes logic counts as collected.
 *
 * @param seed - The seed.
 * @param checked - The table indexes the game marks collected.
 * @returns Whether each check is collected, and the table indexes of every collected copy.
 */
const findCollected = (seed: Mm3dSeed, checked: ReadonlySet<number>) => {
  // The game marks every copy of a shared item together, but any one is enough.
  const collected = seed.checks.map((check) => check.indexes.some((index) => checked.has(index)));
  const indexes = seed.checks.flatMap((check, at) => (collected[at] ? check.indexes : []));

  return { collected, indexes };
};

const startingHeartItems = new Set<ItemName>(['ITEM_HEART_CONTAINER', 'ITEM_HEART_PIECE_2']);

/** MM3D's game: the generator's logic, and its seed's checks sorted into zones. */
export class Mm3dGame extends Context.Service<Mm3dGame, Game<Mm3dSeed>>()(
  'mm3d-randomizer-tracker/main/mm3d/Mm3dGame'
) {
  /** MM3D game live layer. */
  static readonly layer = Layer.succeed(
    Mm3dGame,
    Mm3dGame.of({
      checks: (seed) =>
        seed.checks.map((check) => ({
          name: check.name,
          zone: check.zone,
          countedElsewhere: check.countedElsewhere,
          item: { key: findItemName(check.item), name: check.item }
        })),

      // The save holds the starting hearts, which logic counts its own way below three hearts.
      startingItems: (seed) =>
        seed.logic.startingItems.flatMap((key) => {
          const name = itemNameOf(key);
          return name && !startingHeartItems.has(name) ? [name] : [];
        }),

      // The save reports the hearts the player starts with.
      baseHearts: 0,

      collected: (seed, checked) => findCollected(seed, checked).collected,

      inLogic: (seed, progress) => {
        const locationsInLogic = findLocationsInLogic(
          seed.logic,
          findCollected(seed, progress.checked).indexes
        );

        // A check made of several copies is in logic when any of them is.
        return seed.checks.map((check) =>
          check.locations.some((location) => locationsInLogic.has(location))
        );
      },

      findNeeds: (seed, progress, ids) => {
        const { collected, indexes } = findCollected(seed, progress.checked);
        const queries = ids.flatMap((id) => {
          const check = seed.checks[id];
          return check && !collected[id] ? [{ id, locations: check.locations }] : [];
        });

        return findChecksNeeds(seed.logic, indexes, queries);
      }
    })
  );
}
