import { createContext } from 'svelte';

import type { CheckState, ItemSources, SourceId } from '../../../shared/tracker-state';

/** Where something in the inventory was found. */
export type FoundAt = {
  /** The checks that gave it, in the seed's order. */
  readonly checks: ReadonlyArray<CheckState>;
  readonly starting: boolean;
  /** Other players who sent it in a multiworld. */
  readonly players: ReadonlyArray<string>;
};

/**
 * Where the inventory's found items came from, and a way to open where one was found. Shared with
 * the inventory's tiles, wherever they are, through context.
 */
export class FoundItems {
  readonly #sources: () => ItemSources;
  readonly #checks: () => ReadonlyArray<CheckState>;

  /** Opens a check's zone with the check lit up. */
  readonly show: (check: CheckState) => void;

  /**
   * @param sources - Where the found parts of the inventory came from, from the tracker's state.
   * @param checks - The seed's checks, from the tracker's state.
   * @param show - Opens a check's zone with the check lit up.
   */
  constructor(
    sources: () => ItemSources,
    checks: () => ReadonlyArray<CheckState>,
    show: (check: CheckState) => void
  ) {
    this.#sources = sources;
    this.#checks = checks;
    this.show = show;
  }

  /**
   * Finds where something in the inventory was found.
   *
   * @param id - What the tile shows.
   * @returns The checks that gave it, whether it's a starting item, and any other players who sent
   *   it. None of those for something only held, like a bomb bag bought in its usual shop.
   */
  where(id: SourceId): FoundAt {
    const sources = this.#sources()[id] ?? [];
    const checks = this.#checks();
    const foundChecks: CheckState[] = [];
    const players: string[] = [];
    let starting = false;

    for (const source of sources) {
      if (source === 'starting') {
        starting = true;
      } else if (typeof source === 'number') {
        const check = checks[source];
        if (check) foundChecks.push(check);
      } else {
        players.push(source.player);
      }
    }

    return { checks: foundChecks, starting, players };
  }
}

export const [getFoundItems, setFoundItems] = createContext<FoundItems>();
