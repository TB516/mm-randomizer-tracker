import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem';
import * as NodePath from '@effect/platform-node/NodePath';
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef
} from 'effect';
import { app } from 'electron';

import {
  type RecentSessions,
  sameSession,
  type SeedSessionKind,
  type SessionChoice,
  type SessionKind,
  sessionKinds
} from '../shared/tracker-state';

const settingsFileName = 'settings.json';

/** How many recent sessions of each kind the landing screen lists. */
const recentPerKind = 8;

/** A session to open again, as the settings file stores it. Also checks the page's requests. */
export const RememberedSession = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('mm3d'), path: Schema.String }),
  Schema.Struct({ kind: Schema.Literal('recomp-solo'), path: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal('recomp-multiworld'),
    address: Schema.String,
    slot: Schema.String
  })
]) satisfies Schema.Codec<SessionChoice>;

/** The settings file's contents. */
const SettingsData = Schema.Struct({
  /** The last session opened, which opens again on launch. */
  session: Schema.optional(RememberedSession),
  /** Recent sessions of every kind, newest first, up to `recentPerKind` of each. */
  recent: Schema.optional(Schema.Array(RememberedSession)),
  /** v1.0.0's last MM3D seed, read once to carry it over as `session`. */
  seedPath: Schema.optional(Schema.String),
  /** The folder each kind's file picker last chose from. */
  folders: Schema.optional(
    Schema.Struct({
      mm3d: Schema.optional(Schema.String),
      'recomp-solo': Schema.optional(Schema.String)
    })
  )
});

type SettingsData = typeof SettingsData.Type;

const SettingsFile = Schema.fromJsonString(SettingsData, { space: 2 });

/**
 * Puts a session first in the recent list, dropping an older entry for the same file and the
 * oldest of its kind past the limit.
 *
 * @param recent - The recent sessions, newest first.
 * @param session - The session just opened.
 * @returns The new list.
 */
const addRecent = (recent: ReadonlyArray<SessionChoice>, session: SessionChoice) => {
  const counts = new Map<SessionKind, number>();

  return [session, ...recent.filter((each) => !sameSession(each, session))].filter((each) => {
    const count = (counts.get(each.kind) ?? 0) + 1;
    counts.set(each.kind, count);
    return count <= recentPerKind;
  });
};

/**
 * Carries v1.0.0's settings over, where the only setting was the last MM3D seed's path.
 *
 * @param settings - The settings as read.
 * @returns The settings in the current format.
 */
const migrate = ({ seedPath, ...settings }: SettingsData): SettingsData => {
  if (seedPath === undefined || settings.session) return settings;

  const session: SessionChoice = { kind: 'mm3d', path: seedPath };
  return { ...settings, session, recent: addRecent(settings.recent ?? [], session) };
};

/**
 * Splits the recent list by kind.
 *
 * @param recent - The recent sessions, newest first.
 * @returns Each kind's, newest first.
 */
const groupRecent = (recent: ReadonlyArray<SessionChoice>): RecentSessions => ({
  mm3d: recent.filter((each) => each.kind === 'mm3d'),
  'recomp-solo': recent.filter((each) => each.kind === 'recomp-solo'),
  'recomp-multiworld': recent.filter((each) => each.kind === 'recomp-multiworld')
});

/** What the app remembers between launches. */
export class Settings extends Context.Service<
  Settings,
  {
    /** The last session, from an earlier launch, if there is one. */
    readonly session: Effect.Effect<SessionChoice | undefined>;

    /** The recent sessions of each kind, then each change to them. */
    readonly recent: Stream.Stream<RecentSessions>;

    /**
     * Remembers a session to open again on the next launch, and puts it first in its kind's
     * recent sessions.
     *
     * @param session - The session.
     */
    readonly rememberSession: (session: SessionChoice) => Effect.Effect<void>;

    /**
     * Drops a session from the recent sessions, and from opening on the next launch.
     *
     * @param session - The session.
     */
    readonly forgetSession: (session: SessionChoice) => Effect.Effect<void>;

    /**
     * Finds the folder a kind's file picker last chose from.
     *
     * @param kind - The kind of session.
     * @returns The folder, or undefined if its picker hasn't been used.
     */
    readonly folder: (kind: SeedSessionKind) => Effect.Effect<string | undefined>;

    /**
     * Remembers the folder a kind's file picker chose from, to start there next time.
     *
     * @param kind - The kind of session.
     * @param folder - The folder.
     */
    readonly rememberFolder: (kind: SeedSessionKind, folder: string) => Effect.Effect<void>;
  }
>()('mm3d-randomizer-tracker/main/Settings') {
  /**
   * Settings stored in a folder.
   *
   * @param directory - The folder `settings.json` goes in.
   */
  static readonly layerAt = (directory: string) =>
    Layer.effect(
      Settings,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(directory, settingsFileName);

        const initial = yield* fs.readFileString(file).pipe(
          Effect.flatMap(Schema.decodeEffect(SettingsFile)),
          Effect.map(migrate),
          // No file yet is the normal first launch, and an unreadable one counts as no settings.
          Effect.orElseSucceed((): SettingsData => ({}))
        );
        const settings = yield* SubscriptionRef.make(initial);
        // Saves one at a time, so an older save can't finish last and overwrite a newer one.
        const saving = yield* Semaphore.make(1);

        /**
         * Changes the settings and saves them.
         *
         * @param change - Works out the new settings from the current ones.
         */
        const save = Effect.fn('Settings.save')(
          function* (change: (current: SettingsData) => SettingsData) {
            const next = yield* SubscriptionRef.updateAndGet(settings, change);
            const contents = yield* Schema.encodeEffect(SettingsFile)(next);

            yield* fs.makeDirectory(directory, { recursive: true });
            yield* fs.writeFileString(file, contents);
          },
          (effect) => saving.withPermit(effect),
          // Not being able to save only costs choosing the session or folder again next launch.
          Effect.catch((error) => Effect.logError('Could not save settings', error))
        );

        return Settings.of({
          session: SubscriptionRef.get(settings).pipe(Effect.map((current) => current.session)),
          recent: SubscriptionRef.changes(settings).pipe(
            Stream.map((current) => groupRecent(current.recent ?? [])),
            Stream.changesWith((a, b) =>
              sessionKinds.every(
                (kind) =>
                  a[kind].length === b[kind].length &&
                  a[kind].every((each, at) => sameSession(each, b[kind][at]))
              )
            )
          ),
          rememberSession: (session) =>
            save((current) => ({
              ...current,
              session,
              recent: addRecent(current.recent ?? [], session)
            })),
          forgetSession: (session) =>
            save(({ session: last, recent, ...rest }) => ({
              ...rest,
              ...(last && !sameSession(last, session) ? { session: last } : {}),
              recent: (recent ?? []).filter((each) => !sameSession(each, session))
            })),
          folder: (kind) =>
            SubscriptionRef.get(settings).pipe(Effect.map((current) => current.folders?.[kind])),
          rememberFolder: (kind, folder) =>
            save((current) => ({ ...current, folders: { ...current.folders, [kind]: folder } }))
        });
      })
    ).pipe(Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)));

  /** Settings live layer, stored in Electron's per-user app folder. */
  // `~/.config/mm3d-randomizer-tracker` on Linux, or under `$XDG_CONFIG_HOME` when that's set.
  static readonly layer = Layer.suspend(() => Settings.layerAt(app.getPath('userData')));
}
