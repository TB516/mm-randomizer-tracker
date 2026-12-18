import type { DungeonPart, Inventory, Upgrade } from './inventory';
import type { BossRemains, InventoryItem, ItemName, Song, Temple } from './items';
import type { ZoneId } from './zones';

/** An item, as the page shows it. */
export type ItemInfo = {
  /**
   * The game's name for the item, such as `ITEM_HOOKSHOT`, which picks its icon. Null for an item
   * the game has no name for (such as an item for another game in a multiworld), which shows by
   * name.
   */
  readonly key: ItemName | null;
  /** The randomizer's own name for the item. */
  readonly name: string;
  /** In a multiworld, the player this item belongs to when it isn't the local player. */
  readonly forPlayer?: string;
};

/** One of the seed's checks. A shared item has one check per zone that gives it. */
export type CheckState = {
  /** Identifies the check to the main process, such as when asking what it needs. */
  readonly id: number;
  /** The check's name without its zone prefix. */
  readonly name: string;
  readonly zone: ZoneId;
  readonly collected: boolean;
  /**
   * Whether logic says the check can be reached with what's been found. Null until the game is
   * read, since nothing is known about what's been found.
   */
  readonly inLogic: boolean | null;
  /** Whether a check in another zone already counts this shared item toward the overall total. */
  readonly countedElsewhere: boolean;
  /** The item the check gave. Null until it's collected, so nothing is spoiled. */
  readonly item: ItemInfo | null;
};

/**
 * Where an item was found: a check's `id`, `'starting'` for a starting item, or another player's
 * name when they sent it in a multiworld.
 */
export type ItemSource = number | 'starting' | { readonly player: string };

/**
 * Something the inventory shows, which can be found: an item, song, or boss remains by name, the
 * Bombers' Notebook, an upgrade, or a temple's dungeon part such as `Woodfall.smallKey`.
 */
export type SourceId =
  | InventoryItem
  | Song
  | BossRemains
  | 'BombersNotebook'
  | Upgrade
  | `${Temple}.${DungeonPart}`;

/** Where each found part of the inventory came from. Parts only held, never found, aren't here. */
export type ItemSources = Readonly<Partial<Record<SourceId, ReadonlyArray<ItemSource>>>>;

/** An item that would help bring a check into logic. */
export type NeededItem = {
  /** The game's name for the item, such as `ITEM_HOOKSHOT`, which picks its icon, or null if none. */
  readonly key: ItemName | null;
  /** The randomizer's own name for the item. */
  readonly name: string;
  /** How many are needed, such as Skulltula tokens. Always 1 for an item that works alone. */
  readonly count: number;
};

/** What a check out of logic needs. Only items the player hasn't found yet are listed. */
export type CheckNeeds =
  /** Each of these brings the check into logic alone. */
  | { readonly kind: 'anyOf'; readonly items: ReadonlyArray<NeededItem> }
  /** No single item does, but these together do. There can be other ways too. */
  | { readonly kind: 'allOf'; readonly items: ReadonlyArray<NeededItem> }
  /** Logic can't reach the check even with every item. */
  | { readonly kind: 'unreachable' };

/** The needs of checks out of logic, by their `id`. */
export type ChecksNeeds = Readonly<Record<number, CheckNeeds>>;

/** The kinds of session the tracker opens from a local seed file. */
export const seedSessionKinds = ['mm3d', 'recomp-solo'] as const;

/** A kind of session opened from a local seed file. */
export type SeedSessionKind = (typeof seedSessionKinds)[number];

/** The kinds of session the tracker can open. */
export const sessionKinds = ['mm3d', 'recomp-solo', 'recomp-multiworld'] as const;

/**
 * A kind of session: MM3D (a `code.ips` and Azahar), a Majora's Mask: Recompiled solo seed (its
 * `AP_<seed>_solo.zip` and the save next to it), or a Majora's Mask: Recompiled multiworld room on
 * an Archipelago server.
 */
export type SessionKind = (typeof sessionKinds)[number];

/** A session the tracker can open: a seed file, or an Archipelago multiworld room. */
export type SessionChoice =
  | { readonly kind: 'mm3d'; readonly path: string }
  | { readonly kind: 'recomp-solo'; readonly path: string }
  | { readonly kind: 'recomp-multiworld'; readonly address: string; readonly slot: string };

/** A saved Archipelago multiworld room: its server and the player's slot. */
export type MultiworldRoom = { readonly address: string; readonly slot: string };

/** Credentials for connecting to an Archipelago multiworld room. */
export type MultiworldConnect = MultiworldRoom & {
  readonly password: string;
  /** The saved room this one replaces, after editing it. */
  readonly replaces?: MultiworldRoom;
};

/** The sessions opened most recently of each kind, newest first. */
export type RecentSessions = {
  readonly [Kind in SessionKind]: ReadonlyArray<Extract<SessionChoice, { readonly kind: Kind }>>;
};

/**
 * Whether two sessions identify the same seed file or multiworld room.
 *
 * @param a - One session.
 * @param b - The other, or none.
 * @returns Whether they match.
 */
export const sameSession = (a: SessionChoice, b: SessionChoice | null | undefined) => {
  if (!b || a.kind !== b.kind) return false;
  if (a.kind === 'recomp-multiworld' && b.kind === 'recomp-multiworld') {
    return a.address === b.address && a.slot === b.slot;
  }
  if (a.kind !== 'recomp-multiworld' && b.kind !== 'recomp-multiworld') {
    return a.path === b.path;
  }

  return false;
};

/**
 * How far a session's source got in reading the seed and the player's progress. Every source uses
 * these, each only the states that apply to it, and the page words each one.
 */
export type SourceStatus =
  | { readonly status: 'loading' }
  /** Multiworld: connecting to the Archipelago server. */
  | { readonly status: 'connecting' }
  /** The seed didn't load, or the initial multiworld connection failed. */
  | { readonly status: 'error'; readonly message: string }
  /** MM3D: Azahar isn't running, or its RPC server is off. */
  | { readonly status: 'waitingForAzahar' }
  /** MM3D: Azahar is running, but not the game. */
  | { readonly status: 'waitingForGame' }
  /** MM3D: the game is running, but no save file is loaded. */
  | { readonly status: 'waitingForFile' }
  /** Recomp solo: the session hasn't been loaded in game yet, so its save is still empty. */
  | { readonly status: 'waitingForSession' }
  | { readonly status: 'tracking' }
  /** Multiworld: lost the server connection; the last tracker state stays visible. */
  | { readonly status: 'disconnected'; readonly message: string }
  /** Tracking stopped on an unexpected error and stays stopped until it's restarted. */
  | { readonly status: 'failed'; readonly message: string };

/**
 * Everything the page shows about the open session. The main process sends a new one whenever
 * something changes, and null while no session is open.
 */
export type TrackerState = {
  readonly session: SessionChoice;
  /**
   * Tells seeds apart even when a new one replaces the old at the same path or room address. Null
   * until the seed loads.
   */
  readonly seedId: string | null;
  readonly status: SourceStatus;
  /** The seed's checks. Empty until the seed loads, and all uncollected until tracking. */
  readonly checks: ReadonlyArray<CheckState>;
  /**
   * Everything found at collected checks or as a starting item, plus everything held now, so found
   * items stay after they're traded away or used up. Null until tracking.
   */
  readonly inventory: Inventory | null;
  /**
   * What bottles held when checks or starting items gave them, like Gold Dust or the Seahorse, in
   * the order the checks come. Empty until tracking.
   */
  readonly bottleContents: ReadonlyArray<InventoryItem>;
  /** Where the found parts of the inventory came from. Empty until tracking. */
  readonly foundAt: ItemSources;
};
