import * as NodeChildProcessSpawner from '@effect/platform-node/NodeChildProcessSpawner';
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem';
import * as NodePath from '@effect/platform-node/NodePath';
import {
  Effect,
  Fiber,
  FileSystem,
  Layer,
  type ManagedRuntime,
  Option,
  Path,
  Schema,
  Stream
} from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron';

import { channels } from '../shared/ipc';
import {
  type MultiworldConnect,
  type SeedSessionKind,
  seedSessionKinds
} from '../shared/tracker-state';
import { Session } from './session';
import { RememberedSession, Settings } from './settings';

/** Each seed-file kind's file picker. */
const seedDialogOptions: Record<SeedSessionKind, OpenDialogOptions> = {
  mm3d: {
    title: 'Choose an MM3D seed',
    properties: ['openFile'],
    filters: [{ name: 'Seed patch (code.ips)', extensions: ['ips'] }]
  },
  'recomp-solo': {
    title: 'Choose a Majora’s Mask: Recompiled solo seed',
    properties: ['openFile'],
    filters: [{ name: 'Solo seed (AP_…_solo.zip)', extensions: ['zip'] }]
  }
};

/**
 * Finds where MMRecompRando keeps solo seeds by default: the save folder in Zelda64Recompiled's
 * app folder, when the game isn't portable and `APP_FOLDER_PATH` doesn't move it.
 *
 * @param path - Joins paths.
 * @returns The folder, or undefined on a platform without one.
 */
const recompSaveFolder = (path: Path.Path) => {
  if (process.platform === 'win32') {
    const localAppData = process.env['LOCALAPPDATA'];
    return localAppData && path.join(localAppData, 'Zelda64Recompiled', 'saves', 'mm_recomp_rando');
  }
  if (process.platform === 'linux') {
    return path.join(
      app.getPath('home'),
      '.config',
      'Zelda64Recompiled',
      'saves',
      'mm_recomp_rando'
    );
  }

  return undefined;
};

/**
 * Picks the folder a kind's file picker starts in: the one it last chose from, or for recomp solo
 * the game's save folder if it exists. Otherwise Electron picks.
 *
 * @param kind - The kind of session.
 * @returns The folder, or undefined to leave it to Electron.
 */
const startFolder = Effect.fn('startFolder')(function* (kind: SeedSessionKind) {
  const settings = yield* Settings;
  const remembered = yield* settings.folder(kind);
  if (remembered !== undefined || kind !== 'recomp-solo') return remembered;

  const fs = yield* FileSystem.FileSystem;
  const folder = recompSaveFolder(yield* Path.Path);
  if (!folder) return undefined;

  const exists = yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false));
  return exists ? folder : undefined;
});

/**
 * Finds where a picked file really is. In the Flatpak the file picker can go through the document
 * portal, which hands over a path to a folder holding only that file. The recomp solo save sits
 * next to its seed, so the tracker needs the real folder. The portal records the real path in an
 * extended attribute, and the sandbox can already read it there.
 *
 * @param picked - The path the file picker returned.
 * @returns The file's real path, or the picked path outside the Flatpak, when the portal handed
 * over the real path, or when the lookup fails.
 */
const hostPath = Effect.fn('hostPath')(function* (picked: string) {
  // Flatpak sets this in every sandboxed app.
  if (!process.env['FLATPAK_ID']) return picked;

  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const real = yield* spawner
    .string(
      ChildProcess.make('getfattr', [
        '--only-values',
        '--name=user.document-portal.host-path',
        picked
      ])
    )
    .pipe(Effect.orElseSucceed(() => ''));

  return real || picked;
});

/**
 * Asks the player for a seed file of one kind and opens a session for it. Does nothing if they
 * cancel.
 *
 * @param window - The window the file picker belongs to, so it stays in front of it.
 * @param kind - The kind of session to open.
 * @returns Whether a session was opened, which it isn't when the picker is cancelled.
 */
const chooseSeed = Effect.fn('chooseSeed')(
  function* (window: BrowserWindow | null, kind: SeedSessionKind) {
    const defaultPath = yield* startFolder(kind);
    const options = {
      ...seedDialogOptions[kind],
      ...(defaultPath === undefined ? {} : { defaultPath })
    };
    const result = yield* Effect.promise(() => {
      if (!window) return dialog.showOpenDialog(options);

      return dialog.showOpenDialog(window, options);
    });

    // A cancelled picker returns no paths.
    const [picked] = result.filePaths;
    if (!picked) return false;

    const path = yield* hostPath(picked);

    const settings = yield* Settings;
    yield* settings.rememberFolder(kind, (yield* Path.Path).dirname(path));

    const session = yield* Session;
    yield* session.open({ kind, path });
    return true;
  },
  Effect.provide(
    NodeChildProcessSpawner.layer.pipe(Layer.provideMerge([NodeFileSystem.layer, NodePath.layer]))
  )
);

/**
 * Sends a stream over the port the page sent, starting with its current value. The port closes
 * when the page reloads or closes, and that stops sending.
 *
 * @param runtime - The app's Effect runtime.
 * @param port - The page's end of the channel.
 * @param stream - What to send.
 */
type AppServices = Session | Settings;

const sendOverPort = <A>(
  runtime: ManagedRuntime.ManagedRuntime<AppServices, never>,
  port: Electron.MessagePortMain,
  stream: Stream.Stream<A, never, AppServices>
) => {
  const fiber = runtime.runFork(
    Stream.runForEach(stream, (value) => Effect.sync(() => port.postMessage(value)))
  );

  port.on('close', () => runtime.runFork(Fiber.interrupt(fiber)));
  port.start();
};

const MultiworldRoomRequest = Schema.Struct({ address: Schema.String, slot: Schema.String });

const MultiworldConnectRequest = Schema.Struct({
  ...MultiworldRoomRequest.fields,
  password: Schema.String,
  replaces: Schema.optionalKey(MultiworldRoomRequest)
}) satisfies Schema.Codec<MultiworldConnect>;

const decodeSeedKind = Schema.decodeUnknownOption(Schema.Literals(seedSessionKinds));
const decodeSession = Schema.decodeUnknownOption(RememberedSession);
const decodeMultiworldConnect = Schema.decodeUnknownOption(MultiworldConnectRequest);

/**
 * Opens a multiworld session, keeping any saved room password when the form's password is left
 * blank and saving a newly typed password only once connecting succeeds. After editing a saved
 * room, the new one takes its place once connecting succeeds.
 *
 * @param request - The server address, slot name, optional password, and the room it replaces.
 */
const connectMultiworld = Effect.fn('connectMultiworld')(function* (request: MultiworldConnect) {
  const address = request.address.trim();
  const slot = request.slot.trim();
  if (!address || !slot) return;

  const session = yield* Session;
  yield* session.open(
    { kind: 'recomp-multiworld', address, slot },
    {
      ...(request.password ? { password: request.password } : {}),
      ...(request.replaces ? { replaces: request.replaces } : {})
    }
  );
});

/**
 * Registers the main process's IPC handlers.
 *
 * @param runtime - The app's Effect runtime, which owns the services the handlers use.
 */
export const setupIpc = (runtime: ManagedRuntime.ManagedRuntime<AppServices, never>) => {
  ipcMain.on(channels.watchTracker, (event) => {
    const [port] = event.ports;
    if (!port) return;

    sendOverPort(runtime, port, Stream.unwrap(Session.useSync((session) => session.changes)));
  });

  ipcMain.on(channels.watchRecentSessions, (event) => {
    const [port] = event.ports;
    if (!port) return;

    sendOverPort(runtime, port, Stream.unwrap(Settings.useSync((settings) => settings.recent)));
  });

  // The commands return nothing more than whether they did anything. What they change reaches the
  // page through the states above.
  ipcMain.handle(channels.chooseSeed, (event, kind: unknown) =>
    Option.match(decodeSeedKind(kind), {
      onNone: () => false,
      onSome: (kind) =>
        runtime.runPromise(chooseSeed(BrowserWindow.fromWebContents(event.sender), kind))
    })
  );

  ipcMain.handle(channels.openSession, (_event, choice: unknown) =>
    Option.match(decodeSession(choice), {
      onNone: () => undefined,
      onSome: (choice) => runtime.runPromise(Session.use((session) => session.open(choice)))
    })
  );

  ipcMain.handle(channels.forgetSession, (_event, choice: unknown) =>
    Option.match(decodeSession(choice), {
      onNone: () => undefined,
      onSome: (choice) => runtime.runPromise(Session.use((session) => session.forget(choice)))
    })
  );

  ipcMain.handle(channels.connectMultiworld, (_event, request: unknown) =>
    Option.match(decodeMultiworldConnect(request), {
      onNone: () => undefined,
      onSome: (request) => runtime.runPromise(connectMultiworld(request))
    })
  );

  ipcMain.handle(channels.restartTracking, () =>
    runtime.runPromise(Session.use((session) => session.restart))
  );

  // A question about the current state, not a command, so it answers directly.
  ipcMain.handle(channels.findChecksNeeds, (_event, ids: unknown) =>
    Array.isArray(ids) && ids.every((id) => typeof id === 'number')
      ? runtime.runPromise(Session.use((session) => session.findNeeds(ids)))
      : {}
  );
};
