import { Effect, Option, Stream, SubscriptionRef } from 'effect';
import { describe, expect, it } from 'vitest';

import type { ItemInfo } from '../../shared/tracker-state';
import type { Progress, Source, SourceState } from '../source';
import { makeTracker, type Tracker } from '../tracker';
import { RecompGame, type RecompSeed } from './game';

const seed: RecompSeed = {
  id: 'test',
  locations: [
    { id: 101, name: "Link's Inventory (Kokiri Sword)", item: 'Progressive Sword' },
    { id: 102, name: "Link's Inventory (Heart Item #1)", item: 'Heart Container' },
    { id: 103, name: "Link's Inventory (Heart Item #2)", item: 'Heart Container' },
    { id: 104, name: 'North Clock Town Tree HP', item: 'Hookshot' },
    { id: 105, name: 'Keaton Quiz', item: 'Blue Rupee' },
    { id: 106, name: 'Clock Town Postbox', item: 'Keaton Mask' }
  ],
  startingItems: ['Song of Healing'],
  settings: {
    moonRemainsRequired: 4,
    majoraRemainsRequired: 4,
    requiredSkullTokens: 30,
    requiredStrayFairies: 15,
    remainsAllowBossWarps: false,
    shopPrices: [],
    skullsanity: 1
  }
};

const withSeed = <A>(
  customSeed: RecompSeed,
  checked: ReadonlyArray<number>,
  query: (tracker: Tracker['Service']) => Effect.Effect<A>
) => {
  const state: SourceState<RecompSeed> = {
    status: { status: 'tracking' },
    seed: customSeed,
    progress: { checked: new Set(checked), held: null }
  };
  const source: Source<RecompSeed> = { changes: Stream.make(state), restart: Effect.void };

  return Effect.gen(function* () {
    const tracker = yield* makeTracker(
      { kind: 'recomp-solo', path: 'seed.zip' },
      source,
      yield* RecompGame
    );
    return yield* query(tracker);
  }).pipe(Effect.provide(RecompGame.layer), Effect.scoped, Effect.runPromise);
};

/**
 * Builds a tracker over a source that reports one state, and runs a query against it.
 *
 * @param checked - The checked locations' IDs.
 * @param query - What to ask the tracker.
 * @returns The query's answer.
 */
const withTracker = <A>(
  checked: ReadonlyArray<number>,
  query: (tracker: Tracker['Service']) => Effect.Effect<A>
) => withSeed(seed, checked, query);

const firstState = (tracker: Tracker['Service']) =>
  Stream.runHead(tracker.changes).pipe(Effect.map(Option.getOrNull));

describe('recomp game', () => {
  it('builds the inventory from found items, starting from one heart', async () => {
    const state = await withTracker([101, 102, 103], firstState);

    expect(state?.inventory).toMatchObject({
      sword: 'KokiriSword',
      maxHearts: 3,
      songs: ['SongOfHealing']
    });
    expect(state?.inventory?.items).not.toContain('Hookshot');
  });

  it('sorts checks into zones, hides unchecked items, and names check needs', async () => {
    const result = await withTracker([101], (tracker) =>
      Effect.all({
        state: firstState(tracker),
        needs: tracker.findNeeds([4])
      })
    );
    const checks = result.state?.checks ?? [];

    expect(checks.map(({ zone }) => zone)).toEqual([
      'southClockTown',
      'southClockTown',
      'southClockTown',
      'northClockTown',
      'northClockTown',
      'southClockTown'
    ]);
    expect(checks[0]?.item).toEqual({ key: 'ITEM_PROGRESSIVE_SWORD', name: 'Progressive Sword' });
    expect(checks[3]).toMatchObject({ collected: false, inLogic: true, item: null });
    expect(result.needs[4]).toEqual({
      kind: 'anyOf',
      items: [{ key: 'ITEM_MASK_KEATON', name: 'Keaton Mask', count: 1 }]
    });
  });

  it('tracks multiworld received items, scouted checks, Tingle copies, and pool-based needs', async () => {
    const multiworldSeed: RecompSeed = {
      id: 'test',
      locations: [
        { id: 101, name: 'Tingle Clock Town Map Purchase', item: null },
        { id: 104, name: 'North Clock Town Tree HP', item: null },
        { id: 105, name: 'Keaton Quiz', item: null },
        { id: 106, name: 'West Clock Town Bank 1000 Rupees', item: null }
      ],
      startingItems: [],
      settings: seed.settings
    };

    const scouted = new Map<number, ItemInfo>([
      [101, { key: null, name: 'Morph Ball', forPlayer: 'Samus' }]
    ]);

    const initialProgress: Progress = {
      checked: new Set([101]),
      held: null,
      received: [
        { name: 'Song of Time', source: 'starting' },
        { name: 'Hookshot', source: { player: 'Alice' } },
        { name: 'Progressive Sword', source: { locationId: 101 } },
        // Receiving 1 wallet leaves 1 left in the 2-wallet pool (verifies the +1 __init__.py copy).
        { name: 'Progressive Wallet', source: { player: 'Alice' } }
      ],
      scouted
    };

    const result = await Effect.gen(function* () {
      const stateRef = yield* SubscriptionRef.make<SourceState<RecompSeed>>({
        status: { status: 'tracking' },
        seed: multiworldSeed,
        progress: initialProgress
      });
      const source: Source<RecompSeed> = {
        changes: SubscriptionRef.changes(stateRef),
        restart: Effect.void
      };
      const tracker = yield* makeTracker(
        { kind: 'recomp-multiworld', address: 'archipelago.gg:38281', slot: 'Link' },
        source,
        yield* RecompGame
      );

      const first = yield* firstState(tracker);
      const needsBefore = yield* tracker.findNeeds([3, 4]);

      // Receiving Keaton Mask from another player unlocks Keaton Quiz without any new local check.
      yield* SubscriptionRef.set(stateRef, {
        status: { status: 'tracking' },
        seed: multiworldSeed,
        progress: {
          ...initialProgress,
          received: [
            ...(initialProgress.received ?? []),
            { name: 'Keaton Mask', source: { player: 'Bob' } }
          ]
        }
      });

      const after = yield* firstState(tracker);
      const needsAfter = yield* tracker.findNeeds([3]);
      return { first, needsBefore, after, needsAfter };
    }).pipe(Effect.provide(RecompGame.layer), Effect.scoped, Effect.runPromise);

    // Checks 0/1 are the two Tingle Clock Town Map copies; check 2 is Tree HP; check 3 is Keaton
    // Quiz; check 4 is Bank 1000 Rupees.
    expect(result.first?.inventory).toMatchObject({
      sword: 'KokiriSword',
      wallet: 1,
      items: ['Hookshot'],
      songs: ['SongOfTime']
    });
    expect(result.first?.foundAt.Hookshot).toEqual([{ player: 'Alice' }]);
    expect(result.first?.foundAt.sword).toEqual([0]);
    expect(result.first?.foundAt.SongOfTime).toEqual(['starting']);
    expect(result.first?.checks[0]).toMatchObject({
      zone: 'northClockTown',
      countedElsewhere: false,
      collected: true,
      item: { key: null, name: 'Morph Ball', forPlayer: 'Samus' }
    });
    expect(result.first?.checks[1]).toMatchObject({
      zone: 'ikanaCanyon',
      countedElsewhere: true,
      collected: true,
      item: { key: null, name: 'Morph Ball', forPlayer: 'Samus' }
    });
    expect(result.first?.checks[2]?.item).toBeNull();
    expect(result.first?.checks[3]?.inLogic).toBe(false);

    expect(result.needsBefore[3]).toEqual({
      kind: 'anyOf',
      items: [{ key: 'ITEM_MASK_KEATON', name: 'Keaton Mask', count: 1 }]
    });
    expect(result.needsBefore[4]).toEqual({
      kind: 'anyOf',
      items: [{ key: 'ITEM_PROGRESSIVE_WALLET', name: 'Progressive Wallet', count: 1 }]
    });
    expect(result.after?.checks[3]?.inLogic).toBe(true);
    expect(result.needsAfter[3]).toBeUndefined();
  });

  it('evaluates per-spot logic and needs for each Tingle map copy', async () => {
    const tingleSeed: RecompSeed = {
      id: 'test',
      locations: [
        { id: 202, name: 'Tingle Stone Tower Map Purchase', item: 'Blue Rupee' },
        { id: 204, name: 'Clock Town Postbox', item: 'Garo Mask' },
        { id: 205, name: 'Keaton Quiz', item: 'Hookshot' },
        { id: 206, name: 'South Clock Town Straw Roof Chest', item: 'Ice Arrow' },
        { id: 207, name: 'East Clock Town Chest', item: 'Progressive Magic' }
      ],
      startingItems: ['Progressive Bow', 'Ocarina of Time', "Epona's Song"],
      settings: seed.settings
    };

    const result = await withSeed(tingleSeed, [], (tracker) =>
      Effect.all({
        state: firstState(tracker),
        needs: tracker.findNeeds([0, 1])
      })
    );

    // Check 0/1: Stone Tower Map in Great Bay Coast (in logic) and Ikana Canyon (blocked).
    expect(result.state?.checks[0]).toMatchObject({
      name: 'Tingle Stone Tower Map Purchase',
      zone: 'greatBayCoast',
      countedElsewhere: false,
      inLogic: true
    });
    expect(result.state?.checks[1]).toMatchObject({
      name: 'Tingle Stone Tower Map Purchase',
      zone: 'ikanaCanyon',
      countedElsewhere: true,
      inLogic: false
    });
    expect(result.needs[0]).toBeUndefined();
    expect(result.needs[1]).toEqual({
      kind: 'allOf',
      items: expect.arrayContaining([
        { key: 'ITEM_MASK_GARO', name: 'Garo Mask', count: 1 },
        { key: 'ITEM_HOOKSHOT', name: 'Hookshot', count: 1 },
        { key: 'ITEM_ARROW_ICE', name: 'Ice Arrow', count: 1 },
        { key: 'ITEM_PROGRESSIVE_MAGIC', name: 'Progressive Magic', count: 1 }
      ])
    });
  });

  it('marks both Tingle copies collected and counts the item once in solo inventory and logic', async () => {
    const tingleSoloSeed: RecompSeed = {
      id: 'test',
      locations: [
        { id: 301, name: 'Tingle Clock Town Map Purchase', item: 'Progressive Wallet' },
        { id: 302, name: 'Tingle Woodfall Map Purchase', item: 'Heart Container' },
        // Needs 1 wallet (proves the Tingle wallet counts) and 2 wallets (proves it counts once).
        { id: 303, name: 'West Clock Town Bank 500 Rupees', item: 'Blue Rupee' },
        { id: 304, name: 'West Clock Town Bank 1000 Rupees', item: 'Blue Rupee' }
      ],
      startingItems: ['Hookshot'],
      settings: seed.settings
    };

    // Unchecked: only 1 Progressive Wallet exists in the seed (on a Tingle map), so Bank 1000 is
    // unreachable (proves findMissing doesn't double-count the two Tingle copies).
    const before = await withSeed(tingleSoloSeed, [], (tracker) => tracker.findNeeds([5]));
    expect(before[5]).toEqual({ kind: 'unreachable' });

    const state = await withSeed(tingleSoloSeed, [301, 302], firstState);

    // 2 copies per Tingle map + 2 regular checks = 6 checks total.
    expect(state?.checks).toHaveLength(6);
    expect(state?.checks[0]).toMatchObject({
      zone: 'northClockTown',
      countedElsewhere: false,
      collected: true,
      item: { key: 'ITEM_PROGRESSIVE_WALLET', name: 'Progressive Wallet' }
    });
    expect(state?.checks[1]).toMatchObject({
      zone: 'ikanaCanyon',
      countedElsewhere: true,
      collected: true,
      item: { key: 'ITEM_PROGRESSIVE_WALLET', name: 'Progressive Wallet' }
    });
    expect(state?.checks[2]).toMatchObject({
      zone: 'northClockTown',
      countedElsewhere: false,
      collected: true,
      item: { key: 'ITEM_HEART_CONTAINER', name: 'Heart Container' }
    });
    expect(state?.checks[3]).toMatchObject({
      zone: 'roadToSouthernSwamp',
      countedElsewhere: true,
      collected: true,
      item: { key: 'ITEM_HEART_CONTAINER', name: 'Heart Container' }
    });

    // Each Tingle item counts once: 1 base heart + 1 heart container = 2, and 1 wallet (Adult's).
    expect(state?.inventory).toMatchObject({ maxHearts: 2, wallet: 1 });
    expect(state?.foundAt.wallet).toEqual([0]);
    expect(state?.checks[4]?.inLogic).toBe(true);
    expect(state?.checks[5]?.inLogic).toBe(false);
  });
});
