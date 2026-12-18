import type { ItemName } from '../shared/items';
import type { CheckNeeds, ItemInfo } from '../shared/tracker-state';
import type { ZoneId } from '../shared/zones';
import type { FoundItem } from './found-items';
import type { Progress } from './source';

/** One of the seed's checks, as the game sorts it. */
export type GameCheck = {
  /** The check's name without its zone prefix. */
  readonly name: string;
  readonly zone: ZoneId;
  /** Whether a check in another zone already counts this shared item toward the overall total. */
  readonly countedElsewhere: boolean;
  /** The item placed here, if known from the seed. Only reaches the page once collected. */
  readonly item: ItemInfo | null;
};

/**
 * What a session's game knows: its logic, sorting the seed into checks by zone, and each item's
 * game name. Each implementation is its own service, taking the seed its sources read. A check's
 * ID is its position in `checks`, and `checked` is the source's `Progress.checked`.
 */
export type Game<Seed> = {
  /**
   * Sorts the seed into checks.
   *
   * @param seed - The seed.
   * @returns The checks, in the order their IDs count.
   */
  readonly checks: (seed: Seed) => ReadonlyArray<GameCheck>;

  /**
   * Lists the items the player starts with that the found inventory should add.
   *
   * @param seed - The seed.
   * @returns Their names.
   */
  readonly startingItems: (seed: Seed) => ReadonlyArray<ItemName>;

  /**
   * Whole hearts the player has before any heart item counts: 0 when the source reads the save's
   * hearts, or the hearts a new file starts with when the starting items give the rest.
   */
  readonly baseHearts: number;

  /**
   * Works out which checks are collected.
   *
   * @param seed - The seed.
   * @param checked - The checked locations.
   * @returns Whether each check is collected.
   */
  readonly collected: (seed: Seed, checked: ReadonlySet<number>) => ReadonlyArray<boolean>;

  /**
   * Works out which checks logic can reach with what's been found.
   *
   * @param seed - The seed.
   * @param progress - The player's progress.
   * @returns Whether each check is in logic.
   */
  readonly inLogic: (seed: Seed, progress: Progress) => ReadonlyArray<boolean>;

  /**
   * Works out what checks out of logic need. Slow, so the tracker keeps the answers.
   *
   * @param seed - The seed.
   * @param progress - The player's progress.
   * @param ids - The checks to work out.
   * @returns The checks out of logic and not collected, by ID.
   */
  readonly findNeeds: (
    seed: Seed,
    progress: Progress,
    ids: ReadonlyArray<number>
  ) => ReadonlyMap<number, CheckNeeds>;

  /**
   * Lists the items found so far when the source tracks received items separately from local
   * checks. Return null to derive found items from collected checks and `startingItems`.
   *
   * @param seed - The seed.
   * @param progress - The player's progress.
   * @returns Each item found and where it came from, or null to use the default derivation.
   */
  readonly foundItems?: (seed: Seed, progress: Progress) => ReadonlyArray<FoundItem> | null;

  /**
   * Resolves scouted items for checked locations when the seed doesn't know items upfront.
   *
   * @param seed - The seed.
   * @param progress - The player's progress.
   * @returns Each check's scouted item (or null), or null if the seed already holds items.
   */
  readonly checkItems?: (seed: Seed, progress: Progress) => ReadonlyArray<ItemInfo | null> | null;
};
