import type { Effect, Stream } from 'effect';

import type { Inventory } from '../shared/inventory';
import type { ItemInfo, SourceStatus } from '../shared/tracker-state';

/** An item received from a source that tracks received items separately from local checks. */
export type ReceivedItem = {
  /** The item's name in the game's randomizer (such as the apworld). */
  readonly name: string;
  /**
   * Where the item came from: `'starting'` for a starting or server item, `{ locationId }` for one
   * of the player's own locations, or `{ player }` when another player sent it.
   */
  readonly source: 'starting' | { readonly locationId: number } | { readonly player: string };
};

/** What one read of the player's progress found. */
export type Progress = {
  /** The IDs of the seed's checked locations, as the seed's own format numbers them. */
  readonly checked: ReadonlySet<number>;
  /** What the save holds now, from a source that can read it live, or null from one that can't. */
  readonly held: Inventory | null;
  /**
   * Items received from the server, for a multiworld source where received items arrive separately
   * from local checked locations. Omitted for local sources, which derive items from `checked`.
   */
  readonly received?: ReadonlyArray<ReceivedItem>;
  /**
   * Items revealed by scouting already-checked locations, keyed by location ID. Only populated for
   * locations already in `checked`.
   */
  readonly scouted?: ReadonlyMap<number, ItemInfo>;
};

/** What a source has read so far. */
export type SourceState<Seed> = {
  readonly status: SourceStatus;
  /** The seed, once it's loaded. */
  readonly seed: Seed | null;
  /** The latest read of the player's progress, while tracking or retained across a disconnect. */
  readonly progress: Progress | null;
};

/**
 * Where a session's seed and progress come from. It reports what it read and nothing worked out
 * from it, which is the game's job. Each implementation is its own service, with its seed's type.
 */
export type Source<Seed> = {
  /** The current state, then each change to it. */
  readonly changes: Stream.Stream<SourceState<Seed>>;

  /** Drops what the source is reading from and starts reaching it again from scratch. */
  readonly restart: Effect.Effect<void>;
};
