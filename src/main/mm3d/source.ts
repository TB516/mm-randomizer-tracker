import { Context, Effect, Layer, Stream } from 'effect';

import type { Progress, Source, SourceState } from '../source';
import { GameConnection, type GameSnapshot, type GameStatus } from './game/connection';
import { CurrentSeed, type SeedStatus } from './seed/current-seed';
import type { Mm3dSeed } from './seed/load-seed';

/**
 * Turns a read of the game into progress.
 *
 * @param snapshot - The latest read.
 * @returns The checked table indexes, and the save's inventory.
 */
const toProgress = (snapshot: GameSnapshot): Progress => {
  const checked = new Set<number>();
  snapshot.collected.forEach((flag, index) => {
    if (flag === 1) checked.add(index);
  });

  return { checked, held: snapshot.inventory };
};

/**
 * Joins the seed and the game into one state. Seed problems come first, since tracking a game is
 * no use without a seed.
 *
 * @param seed - The current seed status.
 * @param game - The current game status.
 * @returns The source's state.
 */
const toSourceState = (seed: SeedStatus, game: GameStatus): SourceState<Mm3dSeed> => {
  if (seed.status !== 'loaded') return { status: seed, seed: null, progress: null };
  if (game.status !== 'tracking') return { status: game, seed: seed.seed, progress: null };

  return { status: { status: 'tracking' }, seed: seed.seed, progress: toProgress(game.snapshot) };
};

/** MM3D's source: the seed's `code.ips`, and the game read through Azahar. */
export class Mm3dSource extends Context.Service<Mm3dSource, Source<Mm3dSeed>>()(
  'mm3d-randomizer-tracker/main/mm3d/Mm3dSource'
) {
  /**
   * MM3D source live layer. Loads the seed and starts reaching the game in the background.
   *
   * @param path - Path to the seed's `code.ips`.
   */
  static readonly layer = (path: string) =>
    Layer.effect(
      Mm3dSource,
      Effect.gen(function* () {
        const seed = yield* CurrentSeed;
        const game = yield* GameConnection;

        return Mm3dSource.of({
          changes: Stream.zipLatest(seed.changes, game.changes).pipe(
            Stream.map(([seedStatus, gameStatus]) => toSourceState(seedStatus, gameStatus))
          ),
          restart: game.restart
        });
      })
    ).pipe(Layer.provide(Layer.mergeAll(CurrentSeed.layer(path), GameConnection.layer)));
}
