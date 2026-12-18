import { Effect, Option, Schema, Stream } from 'effect';
import { Zip } from 'effect/encoding';

import { readSeedFile } from '../../seed-file';
import { LogicSettings } from '../logic/settings';

/** The zip has no Archipelago multidata, so it isn't a solo seed. */
export class SoloMultidataNotFound extends Schema.TaggedError<SoloMultidataNotFound>()(
  'SoloMultidataNotFound',
  {}
) {}

/** The multidata isn't the JSON a solo seed from a supported MMRecompRando version writes. */
export class InvalidSoloMultidata extends Schema.TaggedError<InvalidSoloMultidata>()(
  'InvalidSoloMultidata',
  { cause: Schema.Defect() }
) {}

/** The game's name in Archipelago, which keys its data package. */
const gameName = "Majora's Mask Recompiled";

/** Names to Archipelago IDs. */
const NameToId = Schema.Record(Schema.String, Schema.Number);

/**
 * The parts of the multidata the tracker reads. Solo seeds always put the player in slot `1`
 * (APCpp's `AP_OFFLINE_SLOT`), and location IDs are object keys, so strings.
 */
const Multidata = Schema.fromJsonString(
  Schema.Struct({
    seed_name: Schema.String,
    locations: Schema.Struct({
      // Each location's item ID, the player it's for, and Archipelago's item flags.
      '1': Schema.Record(Schema.String, Schema.Tuple([Schema.Number, Schema.Number, Schema.Number]))
    }),
    precollected_items: Schema.Struct({ '1': Schema.Array(Schema.Number) }),
    slot_data: Schema.Struct({ '1': LogicSettings }),
    datapackage: Schema.Struct({
      [gameName]: Schema.Struct({ item_name_to_id: NameToId, location_name_to_id: NameToId })
    })
  })
);

/** A location in the seed. */
export type SoloLocation = {
  /** Archipelago's ID for the location, which the save's checked locations use. */
  readonly id: number;
  readonly name: string;
  /** The item placed here. The page only gets it once the location is checked. */
  readonly item: string;
};

/** What the tracker needs from a solo seed. Holds every item's location, so stays in main. */
export type SoloSeed = {
  /** Archipelago's name for the generated seed. */
  readonly id: string;
  readonly locations: ReadonlyArray<SoloLocation>;
  readonly startingItems: ReadonlyArray<string>;
  /** The settings logic reads, from the slot data. */
  readonly settings: LogicSettings;
};

/**
 * Reads the multidata out of a solo seed's zip. Minipelago writes it as JSON in place of
 * Archipelago's compressed pickle, behind the same one-byte format marker.
 *
 * @param zip - The zip's contents.
 * @returns The multidata's JSON text, without the marker.
 */
export const readMultidataText = Effect.fnUntraced(function* (zip: Uint8Array) {
  const text = yield* Stream.make(zip).pipe(
    Stream.pipeThroughChannel(Zip.decode()),
    Stream.filter((entry) => entry.header.path.endsWith('.archipelago')),
    // The body has to be read before the stream moves past its entry.
    Stream.mapEffect((entry) => Stream.mkString(Stream.decodeText(entry.body))),
    Stream.runHead
  );
  if (Option.isNone(text)) return yield* new SoloMultidataNotFound();

  return text.value.slice(1);
});

/**
 * Inverts a data package table, so IDs can be looked up by number.
 *
 * @param nameToId - Names to IDs, from the data package.
 * @returns Names by ID.
 */
const namesById = (nameToId: Readonly<Record<string, number>>) =>
  new Map(Object.entries(nameToId).map(([name, id]) => [id, name]));

/**
 * Loads a solo seed: the `AP_<seed>_solo.zip` MMRecompRando writes when it generates one.
 *
 * @param path - Path to the seed's zip.
 * @returns Every location in the seed with its item, and the starting items, by name.
 */
export const loadSoloSeed = Effect.fn('loadSoloSeed')(function* (path: string) {
  const zip = yield* readSeedFile(path);

  const multidata = yield* readMultidataText(zip).pipe(
    Effect.flatMap(Schema.decodeEffect(Multidata)),
    Effect.mapError((error) =>
      error._tag === 'SchemaError' ? new InvalidSoloMultidata({ cause: error }) : error
    )
  );

  const names = multidata.datapackage[gameName];
  const itemNames = namesById(names.item_name_to_id);
  const locationNames = namesById(names.location_name_to_id);

  /**
   * Names an item. The data package comes with the seed, so it names every item in it.
   *
   * @param id - The item's ID.
   * @returns Its name.
   */
  const itemName = Effect.fnUntraced(function* (id: number) {
    const name = itemNames.get(id);
    if (name === undefined) {
      return yield* new InvalidSoloMultidata({ cause: new Error(`No name for item ${id}`) });
    }

    return name;
  });

  const locations: SoloLocation[] = [];
  for (const [key, [itemId]] of Object.entries(multidata.locations['1'])) {
    const id = Number(key);
    const name = locationNames.get(id);
    if (name === undefined) {
      return yield* new InvalidSoloMultidata({ cause: new Error(`No name for location ${key}`) });
    }

    locations.push({ id, name, item: yield* itemName(itemId) });
  }

  const startingItems = yield* Effect.forEach(multidata.precollected_items['1'], itemName);

  return {
    id: multidata.seed_name,
    locations,
    startingItems,
    settings: multidata.slot_data['1']
  } satisfies SoloSeed;
});
