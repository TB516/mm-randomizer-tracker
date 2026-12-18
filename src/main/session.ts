import { Context, Effect, Exit, Layer, Scope, Semaphore, Stream, SubscriptionRef } from 'effect';

import {
  type ChecksNeeds,
  type MultiworldRoom,
  sameSession,
  type SessionChoice,
  type TrackerState
} from '../shared/tracker-state';
import { mm3dSession } from './mm3d/session';
import { MultiworldPasswords } from './recomp/multiworld/passwords';
import { recompMultiworldSession } from './recomp/multiworld/session';
import { recompSoloSession } from './recomp/solo/session';
import { Settings } from './settings';
import { Tracker } from './tracker';

/** The open session: its tracker, and the scope everything it started runs in. */
type OpenSession = { readonly scope: Scope.Closeable; readonly tracker: Tracker['Service'] };

/**
 * Picks a session's layer: its source and game, defined once per kind.
 *
 * @param choice - The session to open.
 * @param password - Saved room password for multiworld sessions, if any.
 * @returns The layer that builds its tracker.
 */
const sessionLayer = (choice: SessionChoice, password = '') => {
  switch (choice.kind) {
    case 'mm3d':
      return mm3dSession(choice);
    case 'recomp-solo':
      return recompSoloSession(choice);
    case 'recomp-multiworld':
      return recompMultiworldSession(choice, password);
  }
};

/** What the connect form adds when opening a multiworld room. */
type MultiworldConnectOptions = {
  readonly password?: string;
  readonly replaces?: MultiworldRoom;
};

/** The session the tracker follows. Only one is open at a time. */
export class Session extends Context.Service<
  Session,
  {
    /** The open session's state, then each change to it. Null while none is open. */
    readonly changes: Stream.Stream<TrackerState | null>;

    /**
     * Closes the open session, opens another, and remembers it for the next launch once its seed
     * loads. A seed that doesn't load is reported through `changes`, not as a failure.
     *
     * @param choice - The session to open.
     * @param connect - For a multiworld room from the connect form: a newly typed password, saved
     *   only once connecting succeeds (a saved one is used when omitted), and the saved room it
     *   replaces after editing, whose password carries over and which is forgotten on success.
     */
    readonly open: (
      choice: SessionChoice,
      connect?: MultiworldConnectOptions
    ) => Effect.Effect<void>;

    /**
     * Forgets a recent session, and a multiworld room's saved password. An open session keeps
     * running.
     *
     * @param choice - The session.
     */
    readonly forget: (choice: SessionChoice) => Effect.Effect<void>;

    /** Starts the open session's source again, after tracking stopped on an unexpected error. */
    readonly restart: Effect.Effect<void>;

    /**
     * Works out what checks out of logic need, in the open session.
     *
     * @param ids - The checks' `id`s from the state.
     * @returns The checks out of logic and not collected, by ID.
     */
    readonly findNeeds: (ids: ReadonlyArray<number>) => Effect.Effect<ChecksNeeds>;
  }
>()('mm3d-randomizer-tracker/main/Session') {
  /**
   * Session live layer. Opens the last session from an earlier launch, if there is one. Takes the
   * settings from the app's layer, which the page's commands share.
   */
  static readonly layer = Layer.effect(
    Session,
    Effect.gen(function* () {
      const settings = yield* Settings;
      const passwords = yield* MultiworldPasswords;
      const current = yield* SubscriptionRef.make<OpenSession | null>(null);
      // Opening one session at a time keeps two from both reaching the same emulator.
      const opening = yield* Semaphore.make(1);

      const forget = Effect.fn('Session.forget')(function* (choice: SessionChoice) {
        yield* settings.forgetSession(choice);
        if (choice.kind === 'recomp-multiworld') {
          yield* passwords.set(choice.address, choice.slot, '');
        }
      });

      const closeCurrent = Effect.gen(function* () {
        const previous = yield* SubscriptionRef.get(current);
        if (previous) yield* Scope.close(previous.scope, Exit.void);
      });

      /**
       * Remembers a session once its seed loads, since only one that loaded is worth coming back
       * to. For a multiworld room, also saves a newly entered or carried-over password and forgets
       * the room it replaces.
       *
       * @param choice - The session.
       * @param tracker - Its tracker.
       * @param connect - The password to save and the room it replaces.
       */
      const rememberOnceLoaded = (
        choice: SessionChoice,
        tracker: Tracker['Service'],
        connect: MultiworldConnectOptions
      ) =>
        tracker.changes.pipe(
          Stream.filter(
            ({ status }) =>
              status.status !== 'loading' &&
              status.status !== 'connecting' &&
              status.status !== 'error' &&
              // A crash before loading is no more worth coming back to than an error.
              status.status !== 'failed'
          ),
          Stream.take(1),
          Stream.runForEach(() =>
            Effect.gen(function* () {
              const { password, replaces } = connect;
              if (choice.kind === 'recomp-multiworld') {
                if (replaces && !sameSession(choice, { kind: choice.kind, ...replaces })) {
                  yield* forget({ kind: choice.kind, ...replaces });
                }
                if (password) yield* passwords.set(choice.address, choice.slot, password);
              }
              yield* settings.rememberSession(choice);
            })
          )
        );

      const open = Effect.fn('Session.open')(
        function* (choice: SessionChoice, connect: MultiworldConnectOptions = {}) {
          // The page keeps the closed session's last state until the new one replaces it, so it
          // never flashes the no-session screen in between.
          yield* closeCurrent;

          // An edited room keeps the old one's password unless a new one was typed.
          const { replaces } = connect;
          const toSave =
            connect.password ||
            (replaces && (yield* passwords.get(replaces.address, replaces.slot)));
          const password =
            choice.kind === 'recomp-multiworld'
              ? toSave || (yield* passwords.get(choice.address, choice.slot)) || ''
              : '';

          const scope = yield* Scope.make();
          yield* Effect.gen(function* () {
            const context = yield* Layer.buildWithScope(sessionLayer(choice, password), scope);
            const tracker = Context.get(context, Tracker);
            yield* Effect.forkIn(
              rememberOnceLoaded(choice, tracker, {
                ...connect,
                ...(toSave ? { password: toSave } : {})
              }),
              scope
            );

            yield* SubscriptionRef.set(current, { scope, tracker });
          }).pipe(
            Effect.onExit((exit) =>
              Exit.isSuccess(exit)
                ? Effect.void
                : Scope.close(scope, exit).pipe(Effect.andThen(SubscriptionRef.set(current, null)))
            )
          );
        },
        (effect) => opening.withPermit(effect)
      );

      yield* Effect.addFinalizer(() => opening.withPermit(closeCurrent));

      const remembered = yield* settings.session;
      if (remembered) yield* open(remembered);

      const restart = Effect.gen(function* () {
        const session = yield* SubscriptionRef.get(current);
        if (session) yield* session.tracker.restart;
      });

      const findNeeds = Effect.fn('Session.findNeeds')(function* (ids: ReadonlyArray<number>) {
        const session = yield* SubscriptionRef.get(current);
        if (!session) return {};

        return yield* session.tracker.findNeeds(ids);
      });

      return Session.of({
        changes: SubscriptionRef.changes(current).pipe(
          Stream.switchMap((session) => (session ? session.tracker.changes : Stream.make(null)))
        ),
        open,
        forget,
        restart,
        findNeeds
      });
    })
  );
}
