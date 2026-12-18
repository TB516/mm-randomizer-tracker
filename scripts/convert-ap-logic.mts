/**
 * Converts the MMRecompRando apworld's logic into TypeScript for the tracker.
 *
 * Usage: `node scripts/convert-ap-logic.mts <zip> <version>`. The zip is the release's
 * `mm_recomp.apworld`, or the `minipelago.zip` solo mode keeps in its save folder, which holds the
 * same files under `worlds/mm_recomp/`. The version, like `0.9.5a`, only goes in the files' header.
 *
 * Writes `src/main/recomp/logic/generated/`: the regions with their exits, the locations with their
 * regions, and the items with their IDs, each exit and location with its rule. Rerun it when the
 * apworld updates.
 */
import { NodeRuntime, NodeServices } from '@effect/platform-node';
import { Console, Effect, FileSystem, Path, Schema, Stream } from 'effect';
import { Argument, Command } from 'effect/cli';
import { Zip } from 'effect/encoding';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { Language, type Node, Parser } from 'web-tree-sitter';

/** The apworld has something the converter doesn't know how to read. */
class UnrecognizedSource extends Schema.TaggedError<UnrecognizedSource>()('UnrecognizedSource', {
  message: Schema.String
}) {}

/**
 * Builds the error for a node the converter doesn't expect.
 *
 * @param what - What the converter was reading.
 * @param node - The node, if there was one.
 * @returns The error.
 */
const unexpected = (what: string, node: Node | null | undefined) =>
  new UnrecognizedSource({
    message: `Unexpected ${what}: ${node ? `${node.type} at line ${node.startPosition.row + 1}: ${node.text.slice(0, 120)}` : 'nothing'}`
  });

const outputDirectory = '../src/main/recomp/logic/generated';

/**
 * The helper functions at the top of `NormalRules.py`, all hand-ported to `helpers.ts` under the
 * same names in camel case. A helper that isn't listed stops the converter, so it gets ported.
 */
const helpers = new Set([
  'can_play_song',
  'can_get_magic_beans',
  'has_bombchus',
  'has_explosives',
  'has_hard_projectiles',
  'has_projectiles',
  'can_smack_hard',
  'can_smack',
  'can_reach_stonetower',
  'can_clear_woodfall',
  'can_clear_snowhead',
  'can_clear_greatbay',
  'can_clear_stonetower',
  'has_paper',
  'can_get_cow_milk',
  'has_bottle',
  'can_plant_beans',
  'can_use_powder_keg',
  'can_use_magic_arrow',
  'can_use_fire_arrows',
  'can_use_ice_arrows',
  'can_use_light_arrows',
  'has_gilded_sword',
  'has_mirror_shield',
  'can_use_lens',
  'can_bring_to_player',
  'can_reach_scarecrow',
  'can_reach_seahorse',
  'can_afford_price',
  'can_purchase',
  'has_enough_remains'
]);

/** Options the rules read, as `options.<name>.value`, all in `settings.ts` in camel case. */
const settings = new Set([
  'moon_remains_required',
  'majora_remains_required',
  'required_skull_tokens',
  'required_stray_fairies',
  'remains_allow_boss_warps'
]);

/** Arguments every rule passes along to `state.has` and the helpers, which the port leaves out. */
const passedAlong = new Set(['state', 'player', 'prices']);

/**
 * Names `state.has` reads that are no item, so Archipelago never finds them and the check is always
 * false. Each is written as \`false\` and folded into the expression around it, so the rule reads
 * as Archipelago sees it. Any other name that isn't an item stops the converter.
 */
const missingItems = new Set(["Great Fairy's Mask"]);

/** The one location without an ID: the locked event the completion condition reads. */
const victory = { location: 'Defeat Majora', item: 'Victory' };

type Rule = string | null;
type Item = { readonly name: string; readonly id: string | null; readonly count: number };
type Region = {
  readonly name: string;
  readonly exits: ReadonlyArray<{ readonly to: string; rule: Rule }>;
};
type Location = { readonly name: string; readonly region: string; readonly id: string | null };
type Names = {
  readonly items: ReadonlySet<string>;
  readonly regions: ReadonlySet<string>;
  readonly locations: ReadonlySet<string>;
  readonly constants: ReadonlyMap<string, string>;
};

// ---- Reading the syntax tree ----

/**
 * A node's named children, without comments.
 *
 * @param node - The node.
 * @returns Its children.
 */
const childrenOf = (node: Node | null | undefined) =>
  node?.namedChildren.filter((child) => child.type !== 'comment') ?? [];

const toCamelCase = (name: string) =>
  name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

/**
 * Reads a Python string literal. The apworld's names have no escapes or prefixes.
 *
 * @param node - The literal.
 * @returns Its text.
 */
const readString = Effect.fnUntraced(function* (node: Node | null | undefined) {
  const parts = node?.namedChildren.map((child) => child.type) ?? [];
  const plain =
    parts.length === 3 &&
    parts[1] === 'string_content' &&
    ['"', "'"].includes(node?.namedChildren[0]?.text ?? '');
  if (node?.type !== 'string' || !plain) return yield* unexpected('string', node);

  return node.namedChildren[1]?.text ?? '';
});

/**
 * Finds a top-level `name = ...` or `name: Type = ...` assignment.
 *
 * @param root - The file's syntax tree.
 * @param name - The variable's name.
 * @returns The assigned value.
 */
const findAssignment = Effect.fnUntraced(function* (root: Node, name: string) {
  const assignment = childrenOf(root)
    .flatMap((statement) =>
      statement.type === 'expression_statement' ? childrenOf(statement) : []
    )
    .find((node) => node.type === 'assignment' && node.childForFieldName('left')?.text === name);
  const value = assignment?.childForFieldName('right');
  if (!value) return yield* unexpected(`assignment to ${name}`, null);

  return value;
});

/**
 * Reads a dictionary of string keys, like the apworld's data tables.
 *
 * @param node - The dictionary.
 * @returns Each key with its value's node.
 */
const readDictionary = Effect.fnUntraced(function* (node: Node | null | undefined) {
  if (node?.type !== 'dictionary') return yield* unexpected('dictionary', node);

  const entries: Array<readonly [string, Node]> = [];
  for (const pair of childrenOf(node)) {
    const value = pair.childForFieldName('value');
    if (pair.type !== 'pair' || !value) return yield* unexpected('dictionary entry', pair);

    entries.push([yield* readString(pair.childForFieldName('key')), value]);
  }

  return entries;
});

/**
 * Reads a data table entry, like `MMRItemData(code=..., type=...)`.
 *
 * @param node - The call.
 * @param type - The class it should construct.
 * @returns Its positional arguments, and its keyword arguments by name.
 */
const readDataCall = Effect.fnUntraced(function* (node: Node, type: string) {
  if (node.type !== 'call' || node.childForFieldName('function')?.text !== type) {
    return yield* unexpected(type, node);
  }

  const positional: Node[] = [];
  const keywords = new Map<string, Node>();
  for (const arg of childrenOf(node.childForFieldName('arguments'))) {
    const value = arg.childForFieldName('value');
    if (arg.type !== 'keyword_argument') positional.push(arg);
    else if (value) keywords.set(arg.childForFieldName('name')?.text ?? '', value);
  }

  return { positional, keywords };
});

/**
 * Reads an optional integer argument, kept as written (`0x3469420000037`).
 *
 * @param node - The argument, if given.
 * @returns Its text, or null when it isn't given.
 */
const readId = Effect.fnUntraced(function* (node: Node | undefined) {
  if (!node) return null;
  if (node.type !== 'integer') return yield* unexpected('ID', node);

  return node.text;
});

/**
 * Reads the shop IDs from `Constants.py`, which `can_purchase` takes.
 *
 * @param root - `Constants.py`'s syntax tree.
 * @returns Each constant's integer by its name.
 */
const readConstants = (root: Node) => {
  const constants = new Map<string, string>();
  for (const statement of childrenOf(root)) {
    const [assignment] = childrenOf(statement);
    const name = assignment?.childForFieldName('left');
    const value = assignment?.childForFieldName('right');
    if (
      assignment?.type === 'assignment' &&
      name?.type === 'identifier' &&
      value?.type === 'integer'
    ) {
      constants.set(name.text, value.text);
    }
  }

  return constants;
};

/**
 * Reads an item's `num_exist` count from `Items.py`, defaulting to 1 when omitted (as
 * `MMRItemData` does) and 0 for event items without an ID.
 *
 * @param node - The `num_exist` argument, if given.
 * @param hasId - Whether the item has an Archipelago ID.
 * @returns How many copies `Items.py` defines.
 */
const readCount = Effect.fnUntraced(function* (node: Node | undefined, hasId: boolean) {
  if (!hasId) return 0;
  if (!node) return 1;
  if (node.type !== 'integer') return yield* unexpected('num_exist', node);

  return Number(node.text);
});

/**
 * Reads `item_data_table` from `Items.py`.
 *
 * @param root - `Items.py`'s syntax tree.
 * @returns Every item with its ID (or null for the `Victory` event) and `num_exist` count.
 */
const readItems = Effect.fnUntraced(function* (root: Node) {
  const entries = yield* readDictionary(yield* findAssignment(root, 'item_data_table'));

  return yield* Effect.forEach(entries, ([name, value]) =>
    Effect.gen(function* () {
      const { keywords } = yield* readDataCall(value, 'MMRItemData');
      const id = yield* readId(keywords.get('code'));
      const item: Item = {
        name,
        id,
        count: yield* readCount(keywords.get('num_exist'), id !== null)
      };
      return item;
    })
  );
});

/**
 * Reads `region_data_table` from `Regions.py`.
 *
 * @param root - `Regions.py`'s syntax tree.
 * @returns Every region with the regions its exits lead to.
 */
const readRegions = Effect.fnUntraced(function* (root: Node) {
  const entries = yield* readDictionary(yield* findAssignment(root, 'region_data_table'));

  return yield* Effect.forEach(entries, ([name, value]) =>
    Effect.gen(function* () {
      const { positional, keywords } = yield* readDataCall(value, 'MMRRegionData');
      const [list, ...rest] = positional;
      if (list?.type !== 'list' || rest.length > 0 || keywords.size > 0) {
        return yield* unexpected('region data', value);
      }

      const exits = yield* Effect.forEach(childrenOf(list), readString);
      return { name, exits };
    })
  );
});

/**
 * Reads `location_data_table` from `Locations.py`.
 *
 * @param root - `Locations.py`'s syntax tree.
 * @returns Every location with its region and ID.
 */
const readLocations = Effect.fnUntraced(function* (root: Node) {
  const entries = yield* readDictionary(yield* findAssignment(root, 'location_data_table'));

  return yield* Effect.forEach(entries, ([name, value]) =>
    Effect.gen(function* () {
      const { positional, keywords } = yield* readDataCall(value, 'MMRLocationData');
      const unknown = [...keywords.keys()].find(
        (key) => !['region', 'address', 'can_create', 'locked_item'].includes(key)
      );
      if (positional.length > 0 || unknown) return yield* unexpected('location data', value);

      // The tracker hand-ports the one locked event. Anything else locked is new.
      const lockedItem = keywords.get('locked_item');
      if (lockedItem) {
        const item = yield* readString(lockedItem);
        if (name !== victory.location || item !== victory.item) {
          return yield* unexpected('locked item', lockedItem);
        }
      }

      const location: Location = {
        name,
        region: yield* readString(keywords.get('region')),
        id: yield* readId(keywords.get('address'))
      };
      return location;
    })
  );
});

// ---- Converting rules ----

/**
 * Turns a helper's or `state.has`'s argument into TypeScript.
 *
 * @param node - The argument.
 * @param names - Everything a rule can name.
 * @returns The argument in TypeScript, or null for one the port leaves out.
 */
const convertArgument = Effect.fnUntraced(function* (node: Node, names: Names) {
  switch (node.type) {
    case 'integer':
      return node.text;

    case 'string': {
      // Helpers only take items by name, like can_play_song("Epona's Song", ...).
      const item = yield* readString(node);
      if (!names.items.has(item)) return yield* unexpected('item', node);
      return JSON.stringify(item);
    }

    case 'identifier': {
      if (passedAlong.has(node.text)) return null;

      const constant = names.constants.get(node.text);
      if (constant === undefined) return yield* unexpected('name in a rule', node);
      return `${constant} /* ${node.text} */`;
    }

    case 'attribute': {
      // options.<name>.value
      const option = node.childForFieldName('object');
      const name = option?.childForFieldName('attribute')?.text ?? '';
      const isOption =
        option?.childForFieldName('object')?.text === 'options' &&
        node.childForFieldName('attribute')?.text === 'value';
      if (!isOption || !settings.has(name)) return yield* unexpected('option', node);
      return `state.settings.${toCamelCase(name)}`;
    }

    default:
      return yield* unexpected('argument', node);
  }
});

/**
 * Turns a call in a rule into TypeScript: `state.has`, `state.can_reach`, or a helper.
 *
 * @param node - The call.
 * @param names - Everything a rule can name.
 * @returns The call in TypeScript.
 */
const convertCall = Effect.fnUntraced(function* (node: Node, names: Names) {
  const callee = node.childForFieldName('function');
  const args = childrenOf(node.childForFieldName('arguments'));

  if (callee?.type === 'attribute' && callee.childForFieldName('object')?.text === 'state') {
    const method = callee.childForFieldName('attribute')?.text;

    if (method === 'has') {
      const [item, player, count, ...rest] = args;
      if (!item || player?.text !== 'player' || rest.length > 0) {
        return yield* unexpected('state.has', node);
      }
      if (item.type === 'string' && missingItems.has(yield* readString(item))) return 'false';

      const converted = [yield* convertArgument(item, names)];
      if (count) converted.push(yield* convertArgument(count, names));
      return `state.has(${converted.join(', ')})`;
    }

    if (method === 'can_reach') {
      const [target, kind, player, ...rest] = args;
      const name = yield* readString(target);
      const type = yield* readString(kind);
      if (player?.text !== 'player' || rest.length > 0) {
        return yield* unexpected('state.can_reach', node);
      }
      if (type === 'Region' && names.regions.has(name)) {
        return `state.canReach(${JSON.stringify(name)})`;
      }
      if (type === 'Location' && names.locations.has(name)) {
        return `state.canReachLocation(${JSON.stringify(name)})`;
      }
      return yield* unexpected('state.can_reach target', node);
    }

    return yield* unexpected('state method', node);
  }

  if (callee?.type !== 'identifier' || !helpers.has(callee.text)) {
    return yield* unexpected('function in a rule', node);
  }

  const converted = yield* Effect.forEach(args, (arg) => convertArgument(arg, names));
  const kept = converted.filter((arg) => arg !== null);
  return `state.${toCamelCase(callee.text)}(${kept.join(', ')})`;
});

/**
 * Turns a rule's Python expression into TypeScript.
 *
 * @param node - The expression.
 * @param names - Everything a rule can name.
 * @returns The same expression in TypeScript.
 */
const convertRule: (node: Node | null, names: Names) => Effect.Effect<string, UnrecognizedSource> =
  Effect.fnUntraced(function* (node, names) {
    switch (node?.type) {
      case 'true':
      case 'false':
        return node.type;

      case 'parenthesized_expression': {
        const [inner, ...rest] = childrenOf(node);
        if (!inner || rest.length > 0) return yield* unexpected('parentheses', node);

        const text = yield* convertRule(inner, names);
        return text === 'false' ? text : `(${text})`;
      }

      case 'boolean_operator': {
        const operator = node.childForFieldName('operator')?.text;
        if (operator !== 'and' && operator !== 'or') return yield* unexpected('operator', node);

        // Python's `and` binds tighter than `or`, like `&&` and `||`, but parentheses read better.
        const side = Effect.fnUntraced(function* (child: Node | null) {
          const text = yield* convertRule(child, names);
          const mixed =
            child?.type === 'boolean_operator' &&
            child.childForFieldName('operator')?.text !== operator;
          return mixed ? `(${text})` : text;
        });
        const left = yield* side(node.childForFieldName('left'));
        const right = yield* side(node.childForFieldName('right'));

        // A side that's always false, from a missing item, decides an `and` and drops out of an `or`.
        if (operator === 'and' && (left === 'false' || right === 'false')) return 'false';
        if (operator === 'or' && left === 'false') return right;
        if (operator === 'or' && right === 'false') return left;

        return `${left} ${operator === 'and' ? '&&' : '||'} ${right}`;
      }

      case 'call':
        return yield* convertCall(node, names);

      case 'attribute': {
        // An option read as a flag, like options.remains_allow_boss_warps.value.
        const converted = yield* convertArgument(node, names);
        return converted ?? (yield* unexpected('expression in a rule', node));
      }

      default:
        return yield* unexpected('expression in a rule', node);
    }
  });

/**
 * Reads one of `NormalRules.py`'s rule tables: a function returning a dictionary of lambdas.
 *
 * @param root - `NormalRules.py`'s syntax tree.
 * @param name - The function, `get_region_rules` or `get_location_rules`.
 * @param names - Everything a rule can name.
 * @returns Each key with its rule in TypeScript.
 */
const readRules = Effect.fnUntraced(function* (root: Node, name: string, names: Names) {
  const definition = childrenOf(root).find(
    (node) => node.type === 'function_definition' && node.childForFieldName('name')?.text === name
  );
  const [statement, ...rest] = childrenOf(definition?.childForFieldName('body'));
  if (statement?.type !== 'return_statement' || rest.length > 0) {
    return yield* unexpected(name, definition);
  }

  const entries = yield* readDictionary(childrenOf(statement)[0]);
  const rules = new Map<string, string>();
  for (const [key, lambda] of entries) {
    const parameters = lambda.childForFieldName('parameters');
    if (lambda.type !== 'lambda' || parameters?.text !== 'state') {
      return yield* unexpected('rule', lambda);
    }
    if (rules.has(key)) return yield* unexpected(`second rule for ${key}`, lambda);

    rules.set(key, yield* convertRule(lambda.childForFieldName('body'), names));
  }

  return rules;
});

/**
 * Checks that `NormalRules.py` has no helper the port is missing.
 *
 * @param root - `NormalRules.py`'s syntax tree.
 */
const checkHelpers = Effect.fnUntraced(function* (root: Node) {
  for (const node of childrenOf(root)) {
    const name = node.childForFieldName('name')?.text ?? '';
    if (node.type !== 'function_definition' || name.startsWith('get_')) continue;
    if (!helpers.has(name)) return yield* unexpected('helper, which needs porting', node);
  }
});

// ---- Writing TypeScript ----

const quote = (text: string) => JSON.stringify(text);

const writeRule = (rule: Rule) => {
  if (rule === null) return '() => true';

  return `(${rule.includes('state.') ? 'state' : ''}) => ${rule}`;
};

const writeUnion = (names: Iterable<string>) => [...names].map(quote).join(' | ');

const writeItemsFile = (header: string, items: ReadonlyArray<Item>) => `${header}

/** Every item's name in the apworld. */
export type ItemName = ${writeUnion(items.map((item) => item.name))};

/**
 * Every item with its Archipelago ID and \`Items.py\` \`num_exist\` count, in \`Items.py\`'s order.
 * \`Victory\` is an event, with no ID and count 0.
 */
export const items: ReadonlyArray<{
  readonly name: ItemName;
  readonly id: number | null;
  readonly count: number;
}> = [
${items.map(({ name, id, count }) => `  { name: ${quote(name)}, id: ${id ?? 'null'}, count: ${count} }`).join(',\n')}
];
`;

const writeRegionsFile = (header: string, regions: ReadonlyArray<Region>) => `${header}

import type { Region } from '../engine';

/** Every region's name in the apworld. */
export type RegionName = ${writeUnion(regions.map((region) => region.name))};

/**
 * Every region with its exits, each with the rule to take it. \`Menu\` is where the search starts.
 */
export const regions: ReadonlyArray<Region> = [
${regions
  .map(
    ({ name, exits }) =>
      `  { name: ${quote(name)}, exits: [${exits.map(({ to, rule }) => `{ to: ${quote(to)}, rule: ${writeRule(rule)} }`).join(', ')}] }`
  )
  .join(',\n')}
];
`;

const writeLocationsFile = (
  header: string,
  locations: ReadonlyArray<Location>,
  rules: ReadonlyMap<string, string>
) => `${header}

import type { Location } from '../engine';

/** Every location's name in the apworld. */
export type LocationName = ${writeUnion(locations.map((location) => location.name))};

/**
 * Every location with its region, its Archipelago ID, and the rule to reach it from there. A seed
 * only has some of them, depending on its settings.
 */
export const locations: ReadonlyArray<Location> = [
${locations
  .map(
    ({ name, region, id }) =>
      `  { name: ${quote(name)}, region: ${quote(region)}, id: ${id ?? 'null'}, rule: ${writeRule(rules.get(name) ?? null)} }`
  )
  .join(',\n')}
];
`;

// ---- Running ----

const convertApLogic = Command.make(
  'convert-ap-logic',
  {
    zip: Argument.File('zip', { mustExist: true }).pipe(
      Argument.withDescription('mm_recomp.apworld, or minipelago.zip from the solo save folder')
    ),
    version: Argument.String('version').pipe(
      Argument.withDescription('The MMRecompRando release the zip comes from, like 0.9.5a')
    )
  },
  Effect.fn('convertApLogic')(function* ({ zip, version }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    // The apworld's files, by name. An .apworld holds them under mm_recomp/, minipelago under
    // worlds/mm_recomp/.
    const entries = yield* Stream.make(yield* fs.readFile(zip)).pipe(
      Stream.pipeThroughChannel(Zip.decode()),
      Stream.filter((entry) => /(^|\/)mm_recomp\/[^/]+\.py$/.test(entry.header.path)),
      // The body has to be read before the stream moves past its entry.
      Stream.mapEffect((entry) =>
        Stream.mkString(Stream.decodeText(entry.body)).pipe(
          Effect.map((text) => [path.basename(entry.header.path), text] as const)
        )
      ),
      Stream.runCollect
    );
    const sources = new Map(entries);

    yield* Effect.promise(() => Parser.init());
    const grammar = path.join(
      import.meta.dirname,
      '../node_modules/tree-sitter-python/tree-sitter-python.wasm'
    );
    const parser = new Parser().setLanguage(yield* Effect.promise(() => Language.load(grammar)));

    const parse = Effect.fnUntraced(function* (file: string) {
      const source = sources.get(file);
      if (source === undefined) {
        return yield* new UnrecognizedSource({ message: `No mm_recomp/${file} in ${zip}` });
      }

      const tree = parser.parse(source);
      if (!tree || tree.rootNode.hasError) {
        return yield* new UnrecognizedSource({ message: `Couldn't parse ${file}` });
      }
      return tree.rootNode;
    });

    const items = yield* readItems(yield* parse('Items.py'));
    const regionExits = yield* readRegions(yield* parse('Regions.py'));
    const locations = yield* readLocations(yield* parse('Locations.py'));
    const names: Names = {
      items: new Set(items.map((item) => item.name)),
      regions: new Set(regionExits.map((region) => region.name)),
      locations: new Set(locations.map((location) => location.name)),
      constants: readConstants(yield* parse('Constants.py'))
    };

    const rulesFile = yield* parse('NormalRules.py');
    yield* checkHelpers(rulesFile);
    const exitRules = yield* readRules(rulesFile, 'get_region_rules', names);
    const locationRules = yield* readRules(rulesFile, 'get_location_rules', names);

    // Every exit and location a rule is for has to exist, and every name a table uses.
    const exitNames = new Set(
      regionExits.flatMap(({ name, exits }) => exits.map((to) => `${name} -> ${to}`))
    );
    const badExit = [...exitRules.keys()].find((exit) => !exitNames.has(exit));
    const badRegion = [
      ...regionExits.flatMap((region) => region.exits),
      ...locations.map((location) => location.region)
    ].find((region) => !names.regions.has(region));
    if (badExit || badRegion) {
      return yield* new UnrecognizedSource({
        message: `Unknown exit or region: ${badExit ?? badRegion}`
      });
    }

    // set_rules only looks up rules for the locations it created, so a rule for a location that
    // doesn't exist is never used.
    for (const name of [...locationRules.keys()].filter((name) => !names.locations.has(name))) {
      yield* Effect.logWarning(`Dropped the rule for unknown location ${name}`);
    }

    // Like set_rules, a location without a rule is always reachable from its region.
    for (const { name } of locations.filter(({ name }) => !locationRules.has(name))) {
      yield* Effect.logWarning(`No rule for ${name}`);
    }

    const regions: ReadonlyArray<Region> = regionExits.map(({ name, exits }) => ({
      name,
      exits: exits.map((to) => ({ to, rule: exitRules.get(`${name} -> ${to}`) ?? null }))
    }));

    const header = [
      `// Generated by scripts/convert-ap-logic.mts from the MMRecompRando ${version} apworld. Don't`,
      '// edit it; rerun the script.'
    ].join('\n');

    const output = path.join(import.meta.dirname, outputDirectory);
    yield* fs.makeDirectory(output, { recursive: true });
    yield* fs.writeFileString(path.join(output, 'items.ts'), writeItemsFile(header, items));
    yield* fs.writeFileString(path.join(output, 'regions.ts'), writeRegionsFile(header, regions));
    yield* fs.writeFileString(
      path.join(output, 'locations.ts'),
      writeLocationsFile(header, locations, locationRules)
    );

    // The files are written in one long line per entry, so the project's formatter lays them out.
    const formatter = path.join(import.meta.dirname, '../node_modules/.bin/oxfmt');
    const exitCode = yield* spawner.exitCode(ChildProcess.make(formatter, [output]));
    if (exitCode !== 0) {
      return yield* new UnrecognizedSource({ message: `oxfmt failed on the output (${exitCode})` });
    }

    yield* Console.log(
      `Wrote ${regions.length} regions, ${locations.length} locations, and ${items.length} items to ${output}.`
    );
  })
).pipe(Command.withDescription("Converts the MMRecompRando apworld's logic into TypeScript."));

convertApLogic.pipe(
  Command.run({ version: '1.0.0' }),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain
);
