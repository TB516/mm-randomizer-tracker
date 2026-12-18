import { Context, Effect, FiberHandle, Option, Stream } from 'effect';

import type { CheckNeeds, ChecksNeeds, SessionChoice, TrackerState } from '../shared/tracker-state';
import { addFoundItems, emptyInventory, type FoundItem } from './found-items';
import type { Game, GameCheck } from './game';
import type { Progress, Source, SourceState } from './source';

/**
 * Lists the items found at collected checks and the starting items. Only collected checks count,
 * so this never tells the player anything they haven't picked up.
 *
 * @param checks - The seed's checks.
 * @param collected - Whether each check is collected.
 * @param startingItems - The starting items the game says to add.
 * @returns Each item found, and where.
 */
const findFoundItems = (
  checks: ReadonlyArray<GameCheck>,
  collected: ReadonlyArray<boolean>,
  startingItems: ReadonlyArray<FoundItem['name']>
): ReadonlyArray<FoundItem> => [
  ...startingItems.map((name) => ({ name, source: 'starting' as const })),
  // A shared item counts once, at the check the overall total counts it at.
  ...checks.flatMap((check, at) => {
    const name = check.item?.key;
    return collected[at] && !check.countedElsewhere && name ? [{ name, source: at }] : [];
  })
];

/** Publishes what the page should show for a session. Each session builds its own. */
export class Tracker extends Context.Service<
  Tracker,
  {
    /** The current state, then each change to it. */
    readonly changes: Stream.Stream<TrackerState>;

    /**
     * Works out what checks out of logic need, from the seed and progress as they are now.
     *
     * @param ids - The checks' `id`s from the state.
     * @returns The checks out of logic and not collected, by ID.
     */
    readonly findNeeds: (ids: ReadonlyArray<number>) => Effect.Effect<ChecksNeeds>;

    /** Starts the session's source again, after tracking stopped on an unexpected error. */
    readonly restart: Effect.Effect<void>;
  }
>()('mm3d-randomizer-tracker/main/Tracker') {}

/**
 * Builds a session's tracker from its source and game. A plain function rather than `Effect.fn`,
 * which can't keep the seed's type parameter.
 *
 * @param session - The session, which the page's state names.
 * @param source - Where the seed and progress come from.
 * @param game - The game the seed is for.
 * @returns The tracker. Its background work stops when the scope closes.
 */
export const makeTracker = <Seed extends { readonly id: string }>(
  session: SessionChoice,
  source: Source<Seed>,
  game: Game<Seed>
) =>
  Effect.gen(function* () {
    /**
     * Combines what the source read and what the game works out from it into what the page shows.
     *
     * @param state - The source's state.
     * @returns The page's state.
     */
    const toTrackerState = ({ status, seed, progress }: SourceState<Seed>): TrackerState => {
      const empty = {
        session,
        seedId: seed?.id ?? null,
        status,
        checks: [],
        inventory: null,
        bottleContents: [],
        foundAt: {}
      };
      if (!seed) return empty;

      const checks = game.checks(seed);
      const collected = progress && game.collected(seed, progress.checked);
      // Null until tracking, since nothing is known about what's been found.
      const inLogic = progress && game.inLogic(seed, progress);
      const checkItems = progress && game.checkItems?.(seed, progress);
      // A source with no live inventory builds it from what's been found alone.
      const found =
        progress &&
        collected &&
        (game.foundItems?.(seed, progress) ??
          findFoundItems(checks, collected, game.startingItems(seed)));
      const shown =
        progress && found && addFoundItems(progress.held ?? emptyInventory, found, game.baseHearts);

      return {
        ...empty,
        checks: checks.map((check, at) => ({
          id: at,
          name: check.name,
          zone: check.zone,
          collected: collected?.[at] ?? false,
          inLogic: inLogic?.[at] ?? null,
          countedElsewhere: check.countedElsewhere,
          // Only a collected check says what it gave, so the page never learns an item early.
          item: collected?.[at] ? (checkItems?.[at] ?? check.item) : null
        })),
        inventory: shown?.inventory ?? null,
        bottleContents: shown?.bottleContents ?? [],
        foundAt: shown?.sources ?? {}
      };
    };

    const changes = source.changes.pipe(
      Stream.map(toTrackerState),
      // Polling republishes the source's state every time, so only pass on real changes.
      Stream.changes
    );

    /**
     * Identifies the progress state that affects logic and needs (collected checks and, in
     * multiworld, received items), so needs are kept until it changes.
     *
     * @param seed - The seed.
     * @param progress - The player's progress.
     * @returns A key that changes whenever collected checks or received items do.
     */
    const progressKey = (seed: Seed, progress: Progress) => {
      const checksKey = game
        .collected(seed, progress.checked)
        .map((each) => (each ? '1' : '0'))
        .join('');
      if (!progress.received) return checksKey;

      return `${checksKey}|${progress.received.map((item) => item.name).join('\0')}`;
    };

    // Needs only change when the seed, collected checks, or received items do.
    let cache: {
      readonly seed: Seed | null;
      readonly progress: string;
      readonly needs: Map<number, CheckNeeds>;
    } = { seed: null, progress: '', needs: new Map() };

    const findNeeds = Effect.fn('Tracker.findNeeds')(function* (ids: ReadonlyArray<number>) {
      // The source starts with its current state.
      const current = yield* Stream.runHead(source.changes);
      if (Option.isNone(current)) return {};

      const { seed, progress } = current.value;
      if (!seed || !progress) return {};

      const key = progressKey(seed, progress);
      if (cache.seed !== seed || cache.progress !== key) {
        cache = { seed, progress: key, needs: new Map() };
      }

      const unknown = ids.filter((id) => !cache.needs.has(id));
      if (unknown.length > 0) {
        for (const [id, needs] of game.findNeeds(seed, progress, unknown)) {
          cache.needs.set(id, needs);
        }
      }

      return Object.fromEntries(
        ids.flatMap((id) => {
          const needs = cache.needs.get(id);
          return needs ? [[id, needs] as const] : [];
        })
      );
    });

    /**
     * Works out every zone's needs ahead of time, so opening a zone shows them at once. One zone
     * at a time, with a pause between, so reading the game and answering the page never wait
     * long. Each zone uses the seed and progress as they are by then.
     *
     * @param checks - The seed's checks.
     */
    const findAllNeeds = Effect.fn('Tracker.findAllNeeds')(function* (
      checks: ReadonlyArray<GameCheck>
    ) {
      const idsByZone = Map.groupBy(checks.keys(), (id) => checks[id]?.zone);
      for (const ids of idsByZone.values()) {
        yield* Effect.sleep('1 millis');
        yield* findNeeds(ids);
      }
    });

    // Starts again whenever the seed, collected checks, or received items change, dropping a run
    // that's out of date.
    const findingAllNeeds = yield* FiberHandle.make();
    yield* source.changes.pipe(
      Stream.map(({ seed, progress }) => ({
        seed,
        // Null until tracking, so reaching a new file with nothing collected still counts.
        progress: seed && progress && progressKey(seed, progress)
      })),
      Stream.changesWith((a, b) => a.seed === b.seed && a.progress === b.progress),
      Stream.runForEach(({ seed }) =>
        seed
          ? FiberHandle.run(findingAllNeeds, findAllNeeds(game.checks(seed)))
          : FiberHandle.clear(findingAllNeeds)
      ),
      Effect.forkScoped
    );

    return Tracker.of({ changes, findNeeds, restart: source.restart });
  });
