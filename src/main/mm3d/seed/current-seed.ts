import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem';
import { Context, Effect, Layer, Stream, SubscriptionRef } from 'effect';

import { describeDefect } from '../../describe-defect';
import type { SeedFileUnreadable } from '../../seed-file';
import type { InvalidIpsPatch } from './ips';
import { loadSeed, type Mm3dSeed } from './load-seed';
import type { SpoilerDataNotFound } from './spoiler-data';

/** How far loading the session's seed got. */
export type SeedStatus =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'loaded'; readonly seed: Mm3dSeed };

/**
 * Explains why a seed didn't load.
 *
 * @param error - Why loading failed.
 * @returns The message the page shows.
 */
const messageFor = (error: SeedFileUnreadable | InvalidIpsPatch | SpoilerDataNotFound) => {
  switch (error._tag) {
    case 'SeedFileUnreadable':
      return "Couldn't read the file.";
    case 'InvalidIpsPatch':
      return error.message;
    case 'SpoilerDataNotFound':
      return 'No seed data found in the patch. Is it from MM3D Randomizer v1.5.1?';
  }
};

/** The seed an MM3D session follows. Switching seeds opens a new session. */
export class CurrentSeed extends Context.Service<
  CurrentSeed,
  {
    /** The current seed status, then each change to it. */
    readonly changes: Stream.Stream<SeedStatus>;
  }
>()('mm3d-randomizer-tracker/main/mm3d/seed/CurrentSeed') {
  /**
   * Current seed live layer. Starts loading the seed in the background.
   *
   * @param path - Path to the seed's `code.ips`.
   */
  static readonly layer = (path: string) =>
    Layer.effect(
      CurrentSeed,
      Effect.gen(function* () {
        const status = yield* SubscriptionRef.make<SeedStatus>({ status: 'loading' });

        const load = loadSeed(path).pipe(
          Effect.flatMap((seed) => SubscriptionRef.set(status, { status: 'loaded', seed })),
          Effect.catch((error) =>
            SubscriptionRef.set(status, { status: 'error', message: messageFor(error) })
          ),
          // Anything else is a bug. Report it rather than leave the page on "loading".
          Effect.catchDefect((defect) =>
            Effect.logError('Seed loading hit an unexpected error', defect).pipe(
              Effect.andThen(
                SubscriptionRef.set(status, {
                  status: 'error',
                  message: `Unexpected error: ${describeDefect(defect)}`
                })
              )
            )
          )
        );
        yield* Effect.forkScoped(load);

        return CurrentSeed.of({ changes: SubscriptionRef.changes(status) });
      })
    ).pipe(Layer.provide(NodeFileSystem.layer));
}
