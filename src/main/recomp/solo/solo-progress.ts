import { Effect, FileSystem, Schema } from 'effect';

/**
 * The save didn't decode. APCpp rewrites it in place on every check, so this is usually a read
 * that caught it half written, and the next read gets the whole file.
 */
export class InvalidSoloSave extends Schema.TaggedError<InvalidSoloSave>()('InvalidSoloSave', {
  cause: Schema.Defect()
}) {}

/** The save's contents: `null` from generation until the session is first loaded in game. */
const SoloSave = Schema.fromJsonString(
  Schema.NullOr(Schema.Struct({ checked_locations: Schema.Array(Schema.Number) }))
);

/**
 * Finds a solo seed's save, which APCpp keeps next to the seed's zip.
 *
 * @param seedPath - Path to the seed's `AP_<seed>_solo.zip`.
 * @returns Path to its `AP_<seed>_solo.save.json`.
 */
export const soloSavePath = (seedPath: string) => seedPath.replace(/\.zip$/i, '.save.json');

/**
 * Reads which locations a solo seed's save has checked.
 *
 * @param savePath - Path to the save, from `soloSavePath`.
 * @returns The checked locations' IDs in the order they were checked, or null when the session
 * hasn't been loaded in game yet.
 */
export const readCheckedLocations = Effect.fn('readCheckedLocations')(function* (savePath: string) {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs.readFileString(savePath);

  const save = yield* Schema.decodeEffect(SoloSave)(text).pipe(
    Effect.mapError((cause) => new InvalidSoloSave({ cause }))
  );

  return save?.checked_locations ?? null;
});
