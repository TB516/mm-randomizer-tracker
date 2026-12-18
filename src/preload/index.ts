import { contextBridge, ipcRenderer } from 'electron';

import { channels } from '../shared/ipc';
import type {
  ChecksNeeds,
  MultiworldConnect,
  RecentSessions,
  SeedSessionKind,
  SessionChoice,
  TrackerState
} from '../shared/tracker-state';

/**
 * Watches something the main process sends over a private channel.
 *
 * @param channel - The channel that asks for it.
 * @param onValue - Called with the current value, then with each change to it.
 * @returns A function that stops watching.
 */
const watch = <A>(channel: string, onValue: (value: A) => void): (() => void) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = (message: MessageEvent<A>) => onValue(message.data);
  ipcRenderer.postMessage(channel, null, [port2]);

  return () => port1.close();
};

/** The renderer's whole view of the main process. It never sees Electron or Effect directly. */
const api = {
  /**
   * Watches the open session over a private channel.
   *
   * @param onState - Called with the current state, then with each change to it. Null while no
   *   session is open.
   * @returns A function that stops watching.
   */
  watchTracker: (onState: (state: TrackerState | null) => void) =>
    watch(channels.watchTracker, onState),

  /**
   * Watches the recent sessions of each kind.
   *
   * @param onRecent - Called with the current list, then with each change to it.
   * @returns A function that stops watching.
   */
  watchRecentSessions: (onRecent: (recent: RecentSessions) => void) =>
    watch(channels.watchRecentSessions, onRecent),

  /**
   * Opens a kind's file picker and opens a session for the chosen seed. Does nothing if the picker
   * is cancelled.
   *
   * @param kind - The kind of session.
   * @returns Whether a session was opened.
   */
  chooseSeed: (kind: SeedSessionKind): Promise<boolean> =>
    ipcRenderer.invoke(channels.chooseSeed, kind),

  /**
   * Opens a session directly, such as a recent one.
   *
   * @param choice - The session.
   */
  openSession: (choice: SessionChoice): Promise<void> =>
    ipcRenderer.invoke(channels.openSession, choice),

  /**
   * Drops a session from the recent sessions, along with a multiworld room's saved password.
   *
   * @param choice - The session.
   */
  forgetSession: (choice: SessionChoice): Promise<void> =>
    ipcRenderer.invoke(channels.forgetSession, choice),

  /**
   * Connects to an Archipelago multiworld room, remembering any non-empty password securely.
   *
   * @param options - The server address, slot name, optional password, and the saved room it
   *   replaces after editing.
   */
  connectMultiworld: (options: MultiworldConnect): Promise<void> =>
    ipcRenderer.invoke(channels.connectMultiworld, options),

  /** Drops the connection to the game and starts reaching it again. */
  restartTracking: (): Promise<void> => ipcRenderer.invoke(channels.restartTracking),

  /**
   * Works out which items would bring checks into logic.
   *
   * @param ids - The checks' `id`s from the state.
   * @returns The checks out of logic and not collected, by ID.
   */
  findChecksNeeds: (ids: ReadonlyArray<number>): Promise<ChecksNeeds> =>
    ipcRenderer.invoke(channels.findChecksNeeds, ids)
  // One function per channel, so neither side can gain one the other lacks.
} satisfies Record<keyof typeof channels, unknown>;

export type Api = typeof api;

contextBridge.exposeInMainWorld('api', api);
