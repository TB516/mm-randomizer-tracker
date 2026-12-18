import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem';
import { Context, Effect, FiberHandle, FileSystem, Layer, Schedule, SubscriptionRef } from 'effect';
import type { ZipError } from 'effect/encoding/Zip';

import { describeDefect } from '../../describe-defect';
import type { SeedFileUnreadable } from '../../seed-file';
import type { Source, SourceState } from '../../source';
import { readCheckedLocations, soloSavePath } from './solo-progress';
import {
  type InvalidSoloMultidata,
  loadSoloSeed,
  type SoloMultidataNotFound,
  type SoloSeed
} from './solo-seed';

/** How often the save is read, the same as the Azahar connection reads the game. */
const pollInterval = '500 millis';

/**
 * Explains why a seed didn't load.
 *
 * @param error - Why loading failed.
 * @returns The message the page shows.
 */
const messageFor = (
  error: SeedFileUnreadable | ZipError | SoloMultidataNotFound | InvalidSoloMultidata
) => {
  switch (error._tag) {
    case 'SeedFileUnreadable':
      return "Couldn't read the file.";
    case 'ZipError':
      return "The file isn't a zip. Choose the seed's AP_<seed>_solo.zip.";
    case 'SoloMultidataNotFound':
      return "No seed found in the zip. Is it MMRecompRando's AP_<seed>_solo.zip?";
    case 'InvalidSoloMultidata':
      return "The seed couldn't be read. Is it from MMRecompRando v0.9.5a?";
  }
};

/**
 * Recomp solo's source: the seed's `AP_<seed>_solo.zip`, and the `.save.json` next to it, read
 * twice a second. Polling covers a save that doesn't exist yet, and disks where watching files
 * isn't reliable.
 */
export class RecompSoloSource extends Context.Service<RecompSoloSource, Source<SoloSeed>>()(
  'mm3d-randomizer-tracker/main/recomp/solo/RecompSoloSource'
) {
  /**
   * Recomp solo source live layer. Loads the seed and starts reading its save in the background.
   *
   * @param path - Path to the seed's `AP_<seed>_solo.zip`.
   */
  static readonly layer = (path: string) =>
    Layer.effect(
      RecompSoloSource,
      Effect.gen(function* () {
        const loading: SourceState<SoloSeed> = {
          status: { status: 'loading' },
          seed: null,
          progress: null
        };
        const state = yield* SubscriptionRef.make(loading);
        // Holds the one running `track`, so restarting stops the last.
        const running = yield* FiberHandle.make();
        const savePath = soloSavePath(path);
        const fs = yield* FileSystem.FileSystem;

        /** Loads the seed, then reads its save until the scope closes. */
        const track = Effect.gen(function* () {
          const seed = yield* loadSoloSeed(path);
          // The checked locations last published, so polling only publishes changes. Undefined
          // before the first read, and null while the session hasn't started.
          let published: string | null | undefined;

          // Shown once, as if the save were empty, which it publishes the same way.
          const showSeed = Effect.suspend(() => {
            if (published !== undefined) return Effect.void;

            published = null;
            return SubscriptionRef.set(state, {
              status: { status: 'waitingForSession' },
              seed,
              progress: null
            });
          });

          // A save that's missing or still `null` waits for the session to start.
          const poll = Effect.gen(function* () {
            const checked = yield* readCheckedLocations(savePath).pipe(
              Effect.catchTag('PlatformError', (error) =>
                error.reason._tag === 'NotFound' ? Effect.succeed(null) : Effect.fail(error)
              )
            );
            const key = checked && checked.join(',');
            if (key === published) return;

            published = key;
            const next: SourceState<SoloSeed> = checked
              ? {
                  status: { status: 'tracking' },
                  seed,
                  progress: { checked: new Set(checked), held: null }
                }
              : { status: { status: 'waitingForSession' }, seed, progress: null };
            yield* SubscriptionRef.set(state, next);
          }).pipe(
            // APCpp rewrites the save in place, so a read can catch it half written or briefly
            // locked. The next read gets the whole file, and the page keeps the last one meanwhile.
            // A save that can't be read from the start still shows the seed meanwhile.
            Effect.catchTags({
              InvalidSoloSave: () => showSeed,
              PlatformError: () => showSeed
            })
          );

          yield* poll.pipe(Effect.repeat(Schedule.spaced(pollInterval)));
        }).pipe(
          Effect.catch((error) =>
            SubscriptionRef.set(state, {
              status: { status: 'error', message: messageFor(error) },
              seed: null,
              progress: null
            })
          ),
          Effect.provideService(FileSystem.FileSystem, fs),
          // Anything else is a bug, and would likely hit again. Stop until restarted.
          Effect.catchDefect((defect) =>
            Effect.logError('Recomp solo tracking stopped', defect).pipe(
              Effect.andThen(
                SubscriptionRef.update(state, (current): SourceState<SoloSeed> => ({
                  ...current,
                  status: { status: 'failed', message: describeDefect(defect) },
                  progress: null
                }))
              )
            )
          )
        );

        const restart = SubscriptionRef.set(state, loading).pipe(
          Effect.andThen(FiberHandle.run(running, track)),
          Effect.asVoid
        );

        yield* restart;

        return RecompSoloSource.of({ changes: SubscriptionRef.changes(state), restart });
      })
    ).pipe(Layer.provide(NodeFileSystem.layer));
}
