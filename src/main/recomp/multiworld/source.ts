import {
  Client,
  type ConnectionOptions,
  itemsHandlingFlags,
  LoginError,
  SocketError
} from 'archipelago.js';
import { Context, Effect, FiberHandle, Layer, Queue, Schema, SubscriptionRef } from 'effect';

import type { ItemInfo } from '../../../shared/tracker-state';
import { describeDefect } from '../../describe-defect';
import type { ReceivedItem, Source, SourceState } from '../../source';
import type { RecompSeed } from '../game';
import { itemNameOf } from '../item-names';
import { locations as apLocations } from '../logic/generated/locations';
import { LogicSettings } from '../logic/settings';

/** The game's name in Archipelago, matching the apworld's `MMRWorld.game`. */
export const recompGameName = "Majora's Mask Recompiled";

const disconnectedMessage =
  'Lost connection to the Archipelago server. The room may have hibernated.';

const apLocationOrder = new Map<string, number>(
  apLocations.map(({ name }, index) => [name, index])
);

/** Connection failure with a message ready to show in the status banner. */
class MultiworldConnectError extends Schema.TaggedError<MultiworldConnectError>()(
  'MultiworldConnectError',
  { message: Schema.String }
) {}

/** The subset of `archipelago.js`'s `Item` read by the multiworld source. */
export type ArchipelagoItem = {
  readonly name: string;
  readonly game: string;
  readonly locationId: number;
  readonly sender: { readonly slot: number; readonly alias: string };
  readonly receiver: { readonly slot: number; readonly alias: string };
};

/** The subset of `archipelago.js`'s `Client` used by the multiworld source, for testing. */
export type ArchipelagoClient = {
  readonly game: string;
  readonly login: (
    url: string,
    name: string,
    game?: string,
    options?: ConnectionOptions
  ) => Promise<Record<string, unknown>>;
  readonly scout: (locations: number[], createHint?: 0 | 1 | 2) => Promise<ArchipelagoItem[]>;
  readonly room: {
    readonly seedName: string;
    readonly allLocations: number[];
    readonly checkedLocations: number[];
    readonly on: (event: 'locationsChecked', listener: (locations: number[]) => void) => unknown;
  };
  readonly items: {
    readonly received: ArchipelagoItem[];
    readonly on: (
      event: 'itemsReceived',
      listener: (items: ArchipelagoItem[], startingIndex: number) => void
    ) => unknown;
  };
  readonly players: {
    readonly self: { readonly slot: number };
  };
  readonly package: {
    readonly lookupLocationName: (game: string, id: number, fallback?: true) => string;
  };
  readonly socket: {
    readonly connected: boolean;
    readonly disconnect: () => void;
    readonly on: (event: 'disconnected', listener: () => void) => unknown;
  };
};

/** Options for connecting to an Archipelago multiworld room. */
export type MultiworldSourceOptions = {
  readonly address: string;
  readonly slot: string;
  readonly password: string;
  /** Optional client factory for unit tests. Defaults to `archipelago.js`'s `Client`. */
  readonly createClient?: () => ArchipelagoClient;
};

type ClientEvent =
  | { readonly kind: 'locationsChecked'; readonly locations: ReadonlyArray<number> }
  | { readonly kind: 'itemsReceived' }
  | { readonly kind: 'scouted'; readonly items: ReadonlyArray<readonly [number, ItemInfo]> }
  | { readonly kind: 'disconnected' };

/**
 * Turns a failed `client.login` error into a clear message for the player.
 *
 * @param error - What `client.login` rejected with.
 * @param address - The server address the player entered.
 * @param slot - The slot name the player entered.
 * @returns The message the status banner shows.
 */
const loginErrorMessage = (error: unknown, address: string, slot: string) => {
  if (error instanceof LoginError) {
    if (error.errors.includes('InvalidPassword')) return 'Wrong room password.';
    if (error.errors.includes('InvalidSlot')) return `Slot "${slot}" wasn't found in this room.`;
    if (error.errors.includes('InvalidGame')) {
      return "This slot isn't playing Majora's Mask: Recompiled.";
    }
    if (error.errors.includes('IncompatibleVersion')) {
      return 'The server requires a different Archipelago version.';
    }

    return 'The server refused the connection.';
  }

  if (error instanceof TypeError) {
    return 'Invalid server address. Use host:port (for example archipelago.gg:38281).';
  }

  if (error instanceof SocketError) {
    return `Couldn't reach ${address}. Check the server address and that the room is running.`;
  }

  return error instanceof Error && error.message
    ? error.message
    : "Couldn't connect to the Archipelago server.";
};

/**
 * Attributes a received item to a starting/server item, a local check, or another player.
 *
 * @param item - The received item.
 * @param selfSlot - This player's slot number.
 * @returns Where the item came from.
 */
const receivedSource = (item: ArchipelagoItem, selfSlot: number): ReceivedItem['source'] => {
  if (item.sender.slot === 0 || item.locationId <= 0) return 'starting';
  if (item.sender.slot === selfSlot) return { locationId: item.locationId };

  return { player: item.sender.alias };
};

/**
 * Converts `archipelago.js`'s received items into the tracker's `ReceivedItem` list, attributing
 * starting/server items, local checks, and items sent by other players.
 *
 * @param client - The connected client.
 * @returns The received items in server order.
 */
const readReceived = (client: ArchipelagoClient): ReadonlyArray<ReceivedItem> => {
  const selfSlot = client.players.self.slot;
  return client.items.received.map((item) => ({
    name: item.name,
    source: receivedSource(item, selfSlot)
  }));
};

/**
 * Turns a scouted checked-location item into `ItemInfo`. Items for other games have `key: null`
 * (never matched against Majora's Mask's item table), and items for another player carry
 * `forPlayer`.
 *
 * @param item - The scouted item from `LocationInfo`.
 * @param selfSlot - This player's slot number.
 * @returns The item as the page shows it.
 */
const toScoutedItem = (item: ArchipelagoItem, selfSlot: number): ItemInfo => ({
  key: item.game === recompGameName ? itemNameOf(item.name) : null,
  name: item.name,
  ...(item.receiver.slot === selfSlot ? {} : { forPlayer: item.receiver.alias })
});

/**
 * Builds a deterministic `RecompSeed` from the room's location list and decoded slot data, sorted
 * in apworld order so check IDs stay stable across reconnects.
 *
 * @param client - The connected client.
 * @param settings - Decoded `LogicSettings` from `slot_data`.
 * @returns The seed for `RecompGame`.
 */
const buildSeed = (client: ArchipelagoClient, settings: LogicSettings): RecompSeed => {
  const uniqueIds = [...new Set(client.room.allLocations)];
  const locations = uniqueIds
    .map((id) => ({
      id,
      name: client.package.lookupLocationName(recompGameName, id, true),
      item: null
    }))
    .toSorted((a, b) => {
      const orderA = apLocationOrder.get(a.name) ?? Number.MAX_SAFE_INTEGER;
      const orderB = apLocationOrder.get(b.name) ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB || a.id - b.id;
    });

  return {
    id: `${client.room.seedName}:${client.players.self.slot}`,
    locations,
    startingItems: [],
    settings
  };
};

/**
 * Recomp multiworld's source: connects to an Archipelago server with the `Tracker` tag and full
 * item handling, streams checked locations and received items, scouts only already-checked
 * locations, and keeps the last tracker state visible if the connection drops.
 */
export class RecompMultiworldSource extends Context.Service<
  RecompMultiworldSource,
  Source<RecompSeed>
>()('mm3d-randomizer-tracker/main/recomp/multiworld/RecompMultiworldSource') {
  /**
   * Recomp multiworld source live layer. Connects immediately and reconnects on `restart`.
   *
   * @param options - Server address, slot name, optional password, and optional client factory.
   */
  static readonly layer = (options: MultiworldSourceOptions) =>
    Layer.effect(
      RecompMultiworldSource,
      Effect.gen(function* () {
        const { address, slot, password, createClient = () => new Client() } = options;

        const state = yield* SubscriptionRef.make<SourceState<RecompSeed>>({
          status: { status: 'connecting' },
          seed: null,
          progress: null
        });
        // Holds the active connection attempt, so restarting disconnects and replaces it cleanly.
        const running = yield* FiberHandle.make();

        const connect = Effect.scoped(
          Effect.gen(function* () {
            // Preserve the last seed and progress while reconnecting after a drop.
            yield* SubscriptionRef.update(state, (current): SourceState<RecompSeed> => ({
              ...current,
              status: { status: 'connecting' }
            }));

            let closing = false;
            let loginPromise: Promise<unknown> | null = null;
            const client = yield* Effect.acquireRelease(
              Effect.sync(() => createClient()),
              (acquired) =>
                Effect.sync(() => {
                  closing = true;
                  acquired.socket.disconnect();
                  // `socket.disconnect()` is a no-op before `RoomInfo` arrives, so if cleanup runs
                  // mid-handshake, disconnect once the in-flight `login` settles.
                  void loginPromise
                    ?.catch(() => undefined)
                    .finally(() => acquired.socket.disconnect());
                })
            );

            const rawSlotData = yield* Effect.tryPromise({
              try: () => {
                const promise = client.login(address, slot, '', {
                  password,
                  // NoText skips the server's chat and item messages, which the tracker never shows.
                  tags: ['Tracker', 'NoText'],
                  items: itemsHandlingFlags.all,
                  slotData: true
                });
                loginPromise = promise;
                return promise.finally(() => {
                  loginPromise = null;
                });
              },
              catch: (error) =>
                new MultiworldConnectError({ message: loginErrorMessage(error, address, slot) })
            });

            if (client.game !== recompGameName) {
              return yield* new MultiworldConnectError({
                message: `Slot "${slot}" is for ${client.game || 'another game'}, not Majora's Mask: Recompiled.`
              });
            }

            const settings = yield* Schema.decodeUnknownEffect(LogicSettings)(rawSlotData).pipe(
              Effect.mapError(
                () =>
                  new MultiworldConnectError({
                    message:
                      "The room's settings couldn't be read. Is it from MMRecompRando v0.9.5a?"
                  })
              )
            );

            const seed = buildSeed(client, settings);
            const knownIds = new Set(seed.locations.map(({ id }) => id));
            const selfSlot = client.players.self.slot;

            // Subscribe before reading initial state so packets arriving in between aren't missed.
            const events = yield* Queue.unbounded<ClientEvent>();
            client.room.on('locationsChecked', (locations) => {
              Queue.offerUnsafe(events, { kind: 'locationsChecked', locations });
            });
            client.items.on('itemsReceived', () => {
              Queue.offerUnsafe(events, { kind: 'itemsReceived' });
            });
            client.socket.on('disconnected', () => {
              if (!closing) Queue.offerUnsafe(events, { kind: 'disconnected' });
            });

            const checked = new Set(client.room.checkedLocations.filter((id) => knownIds.has(id)));
            let received = readReceived(client);

            // Retain scouted items for locations that are still checked on reconnect, avoiding
            // flicker. Only from the same seed, since a room can restart with a new one.
            const previous = yield* SubscriptionRef.get(state);
            const previousScouted =
              previous.seed?.id === seed.id ? previous.progress?.scouted : undefined;
            const scouted = new Map<number, ItemInfo>(
              previousScouted ? [...previousScouted].filter(([id]) => checked.has(id)) : []
            );
            const scouting = new Set<number>();

            const publish = () =>
              SubscriptionRef.set(state, {
                status: { status: 'tracking' },
                seed,
                progress: {
                  checked: new Set(checked),
                  held: null,
                  received,
                  scouted: new Map(scouted)
                }
              });

            /**
             * Scouts ONLY already-checked locations that haven't been scouted yet, so unchecked
             * locations are never spoiled.
             */
            const scoutChecked = Effect.fnUntraced(function* (ids: Iterable<number>) {
              const pending = [...new Set(ids)].filter(
                (id) => checked.has(id) && !scouted.has(id) && !scouting.has(id)
              );
              if (pending.length === 0) return;

              for (const id of pending) scouting.add(id);

              yield* Effect.tryPromise(() => client.scout(pending, 0)).pipe(
                Effect.tap((items) =>
                  Effect.sync(() => {
                    const entries = items.map(
                      (item) => [item.locationId, toScoutedItem(item, selfSlot)] as const
                    );
                    Queue.offerUnsafe(events, { kind: 'scouted', items: entries });
                  })
                ),
                Effect.catch((error) => Effect.logWarning('LocationScouts failed', error)),
                Effect.ensuring(
                  Effect.sync(() => {
                    for (const id of pending) scouting.delete(id);
                  })
                ),
                Effect.forkScoped
              );
            });

            yield* publish();
            yield* scoutChecked(checked);

            if (!client.socket.connected) {
              Queue.offerUnsafe(events, { kind: 'disconnected' });
            }

            while (true) {
              const event = yield* Queue.take(events);
              if (event.kind === 'disconnected') {
                yield* SubscriptionRef.update(state, (current): SourceState<RecompSeed> => ({
                  ...current,
                  status: { status: 'disconnected', message: disconnectedMessage }
                }));
                return;
              }

              if (event.kind === 'locationsChecked') {
                const newlyChecked = event.locations.filter(
                  (id) => knownIds.has(id) && !checked.has(id)
                );
                if (newlyChecked.length === 0) continue;

                for (const id of newlyChecked) checked.add(id);
                yield* publish();
                yield* scoutChecked(newlyChecked);
                continue;
              }

              if (event.kind === 'itemsReceived') {
                received = readReceived(client);
                yield* publish();
                continue;
              }

              let added = false;
              for (const [id, info] of event.items) {
                if (!checked.has(id)) continue;

                scouted.set(id, info);
                added = true;
              }
              if (added) yield* publish();
            }
          })
        ).pipe(
          Effect.catchTag('MultiworldConnectError', (error) =>
            SubscriptionRef.update(state, (current): SourceState<RecompSeed> =>
              // Keep the last tracker state visible if a reconnect failed; only show `error` when
              // no session data was ever loaded.
              current.seed
                ? { ...current, status: { status: 'disconnected', message: error.message } }
                : {
                    status: { status: 'error', message: error.message },
                    seed: null,
                    progress: null
                  }
            )
          ),
          Effect.catchDefect((defect) =>
            Effect.logError('Recomp multiworld tracking stopped', defect).pipe(
              Effect.andThen(
                SubscriptionRef.update(state, (current): SourceState<RecompSeed> => ({
                  ...current,
                  status: { status: 'failed', message: describeDefect(defect) }
                }))
              )
            )
          )
        );

        const restart = FiberHandle.run(running, connect).pipe(Effect.asVoid);

        yield* restart;

        return RecompMultiworldSource.of({ changes: SubscriptionRef.changes(state), restart });
      })
    );
}
