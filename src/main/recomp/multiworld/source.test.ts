import { type ConnectionOptions, itemsHandlingFlags, LoginError } from 'archipelago.js';
import { Effect, Stream } from 'effect';
import { describe, expect, it } from 'vitest';

import type { SourceState } from '../../source';
import type { RecompSeed } from '../game';
import {
  type ArchipelagoClient,
  type ArchipelagoItem,
  recompGameName,
  RecompMultiworldSource
} from './source';

const validSlotData = {
  moon_remains_required: 4,
  majora_remains_required: 4,
  required_skull_tokens: 30,
  required_stray_fairies: 15,
  remains_allow_boss_warps: 0,
  shop_prices_ints: [],
  skullsanity: 1
};

const locationNames = new Map<number, string>([
  [101, "Link's Inventory (Kokiri Sword)"],
  [104, 'North Clock Town Tree HP'],
  [105, 'Keaton Quiz']
]);

type FakeClientControls = {
  readonly client: ArchipelagoClient;
  readonly loginCalls: Array<{
    readonly url: string;
    readonly name: string;
    readonly game: string | undefined;
    readonly options: ConnectionOptions | undefined;
  }>;
  readonly scoutCalls: Array<ReadonlyArray<number>>;
  readonly disconnectedCalls: () => number;
  readonly emitChecked: (locations: number[]) => void;
  readonly emitReceived: (items: ArchipelagoItem[]) => void;
  readonly emitDisconnected: () => void;
};

/** Builds an in-memory Archipelago client double for exercising `RecompMultiworldSource`. */
const makeFakeClient = (config: {
  readonly game?: string;
  readonly loginError?: Error;
  readonly slotData?: Record<string, unknown>;
  readonly allLocations?: number[];
  readonly initialChecked?: number[];
  readonly initialReceived?: ArchipelagoItem[];
  readonly scoutedByLocation?: ReadonlyMap<number, ArchipelagoItem>;
}): FakeClientControls => {
  const loginCalls: FakeClientControls['loginCalls'] = [];
  const scoutCalls: Array<ReadonlyArray<number>> = [];
  let disconnectCount = 0;
  let connected = false;

  const checkedListeners: Array<(locations: number[]) => void> = [];
  const receivedListeners: Array<(items: ArchipelagoItem[], index: number) => void> = [];
  const disconnectListeners: Array<() => void> = [];

  const checkedLocations = [...(config.initialChecked ?? [])];
  const received = [...(config.initialReceived ?? [])];

  const client: ArchipelagoClient = {
    game: config.game ?? recompGameName,
    login: async (url, name, game, options) => {
      loginCalls.push({ url, name, game, options });
      if (config.loginError) throw config.loginError;
      connected = true;
      return config.slotData ?? validSlotData;
    },
    scout: async (locations) => {
      scoutCalls.push([...locations]);
      return locations.flatMap((id) => {
        const found = config.scoutedByLocation?.get(id);
        return found ? [found] : [];
      });
    },
    room: {
      seedName: 'test',
      allLocations: config.allLocations ?? [105, 104, 101],
      get checkedLocations() {
        return checkedLocations;
      },
      on: (_event, listener) => {
        checkedListeners.push(listener);
      }
    },
    items: {
      get received() {
        return received;
      },
      on: (_event, listener) => {
        receivedListeners.push(listener);
      }
    },
    players: { self: { slot: 1 } },
    package: {
      lookupLocationName: (_game, id) => locationNames.get(id) ?? `Unknown Location ${id}`
    },
    socket: {
      get connected() {
        return connected;
      },
      disconnect: () => {
        disconnectCount += 1;
        if (!connected) return;
        connected = false;
        for (const listener of disconnectListeners) listener();
      },
      on: (_event, listener) => {
        disconnectListeners.push(listener);
      }
    }
  };

  return {
    client,
    loginCalls,
    scoutCalls,
    disconnectedCalls: () => disconnectCount,
    emitChecked: (locations) => {
      checkedLocations.push(...locations);
      for (const listener of checkedListeners) listener(locations);
    },
    emitReceived: (items) => {
      const start = received.length;
      received.push(...items);
      for (const listener of receivedListeners) listener(items, start);
    },
    emitDisconnected: () => {
      connected = false;
      for (const listener of disconnectListeners) listener();
    }
  };
};

const waitFor = (
  changes: Stream.Stream<SourceState<RecompSeed>>,
  predicate: (state: SourceState<RecompSeed>) => boolean
) => Stream.filter(changes, predicate).pipe(Stream.runHead, Effect.timeout('3 seconds'));

describe('recomp multiworld source', () => {
  it('connects as Tracker, scouts only checked locations, and tracks received items', async () => {
    const scoutedByLocation = new Map<number, ArchipelagoItem>([
      [
        101,
        {
          name: 'Progressive Sword',
          game: recompGameName,
          locationId: 101,
          sender: { slot: 1, alias: 'Link' },
          receiver: { slot: 1, alias: 'Link' }
        }
      ],
      [
        104,
        {
          name: 'Morph Ball',
          game: 'Super Metroid',
          locationId: 104,
          sender: { slot: 1, alias: 'Link' },
          receiver: { slot: 2, alias: 'Samus' }
        }
      ],
      [
        105,
        {
          name: 'Hookshot',
          game: recompGameName,
          locationId: 105,
          sender: { slot: 1, alias: 'Link' },
          receiver: { slot: 3, alias: 'Tatl' }
        }
      ]
    ]);

    const fake = makeFakeClient({
      initialChecked: [101],
      initialReceived: [
        {
          name: 'Ocarina of Time',
          game: recompGameName,
          locationId: -2,
          sender: { slot: 0, alias: 'Archipelago' },
          receiver: { slot: 1, alias: 'Link' }
        }
      ],
      scoutedByLocation
    });

    const finalState = await Effect.gen(function* () {
      const source = yield* RecompMultiworldSource;

      // Wait for the initial checked location (101) to be scouted.
      yield* waitFor(source.changes, (state) => state.progress?.scouted?.has(101) === true);

      // Only 101 was checked, so unchecked 104 and 105 must never have been scouted.
      expect(fake.scoutCalls).toEqual([[101]]);

      // Checking 104 scouts 104 only; 105 remains unscouted.
      fake.emitChecked([104]);
      yield* waitFor(source.changes, (state) => state.progress?.scouted?.has(104) === true);

      // Receiving an item from another player updates received items.
      fake.emitReceived([
        {
          name: 'Hookshot',
          game: recompGameName,
          locationId: 999,
          sender: { slot: 2, alias: 'Samus' },
          receiver: { slot: 1, alias: 'Link' }
        }
      ]);
      const updated = yield* waitFor(
        source.changes,
        (state) => (state.progress?.received?.length ?? 0) === 2
      );
      return updated._tag === 'Some' ? updated.value : null;
    }).pipe(
      Effect.provide(
        RecompMultiworldSource.layer({
          address: 'archipelago.gg:38281',
          slot: 'Link',
          password: 'pw',
          createClient: () => fake.client
        })
      ),
      Effect.scoped,
      Effect.runPromise
    );

    expect(fake.loginCalls).toEqual([
      {
        url: 'archipelago.gg:38281',
        name: 'Link',
        game: '',
        options: {
          password: 'pw',
          tags: ['Tracker', 'NoText'],
          items: itemsHandlingFlags.all,
          slotData: true
        }
      }
    ]);
    // Never scouted unchecked location 105.
    expect(fake.scoutCalls).toEqual([[101], [104]]);
    expect(finalState?.status).toEqual({ status: 'tracking' });
    expect(finalState?.progress?.scouted?.get(101)).toEqual({
      key: 'ITEM_PROGRESSIVE_SWORD',
      name: 'Progressive Sword'
    });
    // Another game's item gets key: null and forPlayer.
    expect(finalState?.progress?.scouted?.get(104)).toEqual({
      key: null,
      name: 'Morph Ball',
      forPlayer: 'Samus'
    });
    expect(finalState?.progress?.received).toEqual([
      { name: 'Ocarina of Time', source: 'starting' },
      { name: 'Hookshot', source: { player: 'Samus' } }
    ]);
    // Closing the scope disconnected the socket cleanly.
    expect(fake.disconnectedCalls()).toBeGreaterThan(0);
  });

  it('retains the last seed and progress on disconnect and reconnects on restart', async () => {
    const first = makeFakeClient({
      initialChecked: [101],
      initialReceived: [
        {
          name: 'Hookshot',
          game: recompGameName,
          locationId: 500,
          sender: { slot: 2, alias: 'Alice' },
          receiver: { slot: 1, alias: 'Link' }
        }
      ]
    });
    const second = makeFakeClient({
      initialChecked: [101, 104],
      initialReceived: [
        {
          name: 'Hookshot',
          game: recompGameName,
          locationId: 500,
          sender: { slot: 2, alias: 'Alice' },
          receiver: { slot: 1, alias: 'Link' }
        }
      ]
    });
    const clients = [first.client, second.client];
    let index = 0;

    const { disconnectedState, reconnectedState } = await Effect.gen(function* () {
      const source = yield* RecompMultiworldSource;
      yield* waitFor(source.changes, (state) => state.status.status === 'tracking');

      first.emitDisconnected();
      const disconnected = yield* waitFor(
        source.changes,
        (state) => state.status.status === 'disconnected'
      );

      yield* source.restart;
      const reconnected = yield* waitFor(
        source.changes,
        (state) => state.status.status === 'tracking' && state.progress?.checked.has(104) === true
      );

      return {
        disconnectedState: disconnected._tag === 'Some' ? disconnected.value : null,
        reconnectedState: reconnected._tag === 'Some' ? reconnected.value : null
      };
    }).pipe(
      Effect.provide(
        RecompMultiworldSource.layer({
          address: 'archipelago.gg:38281',
          slot: 'Link',
          password: '',
          createClient: () => {
            const next = clients[index++];
            if (!next) throw new Error('unexpected client creation');
            return next;
          }
        })
      ),
      Effect.scoped,
      Effect.runPromise
    );

    expect(disconnectedState?.seed).not.toBeNull();
    expect(disconnectedState?.progress?.checked).toEqual(new Set([101]));
    expect(disconnectedState?.progress?.received).toEqual([
      { name: 'Hookshot', source: { player: 'Alice' } }
    ]);
    expect(reconnectedState?.status).toEqual({ status: 'tracking' });
    expect(reconnectedState?.progress?.checked).toEqual(new Set([101, 104]));
  });

  it('reports an error when initial login fails with a bad password', async () => {
    const fake = makeFakeClient({
      loginError: new LoginError('Connection refused', ['InvalidPassword'])
    });

    const state = await Effect.gen(function* () {
      const source = yield* RecompMultiworldSource;
      const found = yield* waitFor(source.changes, (each) => each.status.status === 'error');
      return found._tag === 'Some' ? found.value : null;
    }).pipe(
      Effect.provide(
        RecompMultiworldSource.layer({
          address: 'archipelago.gg:38281',
          slot: 'Link',
          password: 'wrong',
          createClient: () => fake.client
        })
      ),
      Effect.scoped,
      Effect.runPromise
    );

    expect(state?.status).toEqual({ status: 'error', message: 'Wrong room password.' });
    expect(state?.seed).toBeNull();
  });

  it('reports an error when the slot is for a different game', async () => {
    const fake = makeFakeClient({ game: 'Hollow Knight' });

    const state = await Effect.gen(function* () {
      const source = yield* RecompMultiworldSource;
      const found = yield* waitFor(source.changes, (each) => each.status.status === 'error');
      return found._tag === 'Some' ? found.value : null;
    }).pipe(
      Effect.provide(
        RecompMultiworldSource.layer({
          address: 'archipelago.gg:38281',
          slot: 'Knight',
          password: '',
          createClient: () => fake.client
        })
      ),
      Effect.scoped,
      Effect.runPromise
    );

    expect(state?.status).toEqual({
      status: 'error',
      message: 'Slot "Knight" is for Hollow Knight, not Majora\'s Mask: Recompiled.'
    });
  });

  it('disconnects an in-flight handshake once it settles after the scope closes', async () => {
    let finishLogin!: () => void;
    let connected = false;
    let disconnectsWhileConnected = 0;

    const base = makeFakeClient({});
    const client: ArchipelagoClient = {
      ...base.client,
      login: () =>
        new Promise((resolve) => {
          finishLogin = () => {
            connected = true;
            resolve(validSlotData);
          };
        }),
      socket: {
        get connected() {
          return connected;
        },
        disconnect: () => {
          if (!connected) return;
          connected = false;
          disconnectsWhileConnected += 1;
        },
        on: () => {}
      }
    };

    await Effect.gen(function* () {
      const source = yield* RecompMultiworldSource;
      yield* waitFor(source.changes, (each) => each.status.status === 'connecting');
    }).pipe(
      Effect.provide(
        RecompMultiworldSource.layer({
          address: 'archipelago.gg:38281',
          slot: 'Link',
          password: '',
          createClient: () => client
        })
      ),
      Effect.scoped,
      Effect.runPromise
    );

    // Scope closed mid-handshake; once login resolves, the late disconnect cleans up the socket.
    finishLogin();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(connected).toBe(false);
    expect(disconnectsWhileConnected).toBe(1);
  });
});
