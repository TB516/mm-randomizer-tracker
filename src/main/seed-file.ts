import { Effect, FileSystem, Schema } from 'effect';

/** The seed file couldn't be read, for example because it doesn't exist. */
export class SeedFileUnreadable extends Schema.TaggedError<SeedFileUnreadable>()(
  'SeedFileUnreadable',
  { path: Schema.String, cause: Schema.Defect() }
) {}

/**
 * Reads a seed file, whichever game it's for.
 *
 * @param path - Path to the seed file.
 * @returns Its contents.
 */
export const readSeedFile = Effect.fn('readSeedFile')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem;

  return yield* fs
    .readFile(path)
    .pipe(Effect.mapError((cause) => new SeedFileUnreadable({ path, cause })));
});
