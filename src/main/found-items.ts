import type { DungeonItems, DungeonPart, Inventory, Upgrade } from '../shared/inventory';
import {
  type BossRemains,
  type InventoryItem,
  type ItemName,
  type Song,
  shields,
  swords,
  type Temple,
  type TempleItemName,
  templeItemSuffixes,
  temples
} from '../shared/items';
import type { ItemSource, ItemSources, SourceId } from '../shared/tracker-state';

/** What finding an item adds to the inventory. */
type Find =
  | { readonly kind: 'item' | 'mask' | 'trade'; readonly item: InventoryItem }
  | { readonly kind: 'song'; readonly song: Song }
  /** A half of the Goron Lullaby: the intro first, then the full song. */
  | { readonly kind: 'lullaby' }
  | { readonly kind: 'lullabyIntro' }
  | { readonly kind: 'remains'; readonly remains: BossRemains }
  | { readonly kind: 'notebook' }
  /** A new bottle, holding `Bottle` for an empty one. */
  | { readonly kind: 'bottle'; readonly item: InventoryItem }
  /** What goes in a bottle already held. */
  | { readonly kind: 'bottleContents'; readonly item: InventoryItem }
  /** An upgrade to a level, or a progressive one to the level after the last found. */
  | { readonly kind: 'upgrade'; readonly upgrade: Upgrade; readonly level: number | 'next' }
  | { readonly kind: 'dungeon'; readonly temple: Temple; readonly part: DungeonPart }
  | { readonly kind: 'strayFairy'; readonly temple: Temple }
  | { readonly kind: 'heartContainer' | 'heartPiece' | 'doubleDefense' }
  | { readonly kind: 'token'; readonly area: 'swamp' | 'ocean' };

const item = (inventoryItem: InventoryItem): Find => ({ kind: 'item', item: inventoryItem });
const mask = (inventoryItem: InventoryItem): Find => ({ kind: 'mask', item: inventoryItem });
const trade = (inventoryItem: InventoryItem): Find => ({ kind: 'trade', item: inventoryItem });
const song = (name: Song): Find => ({ kind: 'song', song: name });
const bottle = (inventoryItem: InventoryItem): Find => ({ kind: 'bottle', item: inventoryItem });
const contents = (inventoryItem: InventoryItem): Find => ({
  kind: 'bottleContents',
  item: inventoryItem
});
const remains = (name: BossRemains): Find => ({ kind: 'remains', remains: name });
const upgrade = (name: Upgrade, level: number | 'next'): Find => ({
  kind: 'upgrade',
  upgrade: name,
  level
});

/** Every mask, which the mask screen shows. */
const masks: Record<Extract<ItemName, `ITEM_MASK_${string}`>, Find> = {
  ITEM_MASK_POSTMAN: mask('PostmanHat'),
  ITEM_MASK_ALL_NIGHT: mask('AllNightMask'),
  ITEM_MASK_BLAST: mask('BlastMask'),
  ITEM_MASK_STONE: mask('StoneMask'),
  ITEM_MASK_GREAT_FAIRY: mask('GreatFairyMask'),
  ITEM_MASK_DEKU: mask('DekuMask'),
  ITEM_MASK_KEATON: mask('KeatonMask'),
  ITEM_MASK_BREMEN: mask('BremenMask'),
  ITEM_MASK_BUNNY: mask('BunnyHood'),
  ITEM_MASK_DON_GERO: mask('DonGeroMask'),
  ITEM_MASK_SCENTS: mask('MaskOfScents'),
  ITEM_MASK_GORON: mask('GoronMask'),
  ITEM_MASK_ROMANI: mask('RomaniMask'),
  ITEM_MASK_CIRCUS_LEADER: mask('CircusLeaderMask'),
  ITEM_MASK_KAFEIS_MASK: mask('KafeiMask'),
  ITEM_MASK_COUPLE: mask('CoupleMask'),
  ITEM_MASK_TRUTH: mask('MaskOfTruth'),
  ITEM_MASK_ZORA: mask('ZoraMask'),
  ITEM_MASK_KAMARO: mask('KamaroMask'),
  ITEM_MASK_GIBDO: mask('GibdoMask'),
  ITEM_MASK_GARO: mask('GaroMask'),
  ITEM_MASK_CAPTAIN: mask('CaptainHat'),
  ITEM_MASK_GIANT: mask('GiantMask'),
  ITEM_MASK_FIERCE_DEITY: mask('FierceDeityMask')
};

/** Every song, and the Lullaby's intro. */
const songs: Record<Extract<ItemName, `ITEM_SONG_${string}`>, Find> = {
  ITEM_SONG_TIME: song('SongOfTime'),
  ITEM_SONG_HEALING: song('SongOfHealing'),
  ITEM_SONG_EPONA: song('EponasSong'),
  ITEM_SONG_SOARING: song('SongOfSoaring'),
  ITEM_SONG_STORMS: song('SongOfStorms'),
  ITEM_SONG_SONATA: song('SonataOfAwakening'),
  ITEM_SONG_LULLABY: song('GoronLullaby'),
  ITEM_SONG_LULLABY_INTRO: { kind: 'lullabyIntro' },
  ITEM_SONG_NOVA: song('NewWaveBossaNova'),
  ITEM_SONG_ELEGY: song('ElegyOfEmptiness'),
  ITEM_SONG_OATH: song('OathToOrder')
};

/** Each dungeon part's name before its temple suffix, like `ITEM_KEY_SMALL_WOODFALL`. */
const dungeonParts = [
  ['smallKey', 'ITEM_KEY_SMALL'],
  ['bossKey', 'ITEM_KEY_BOSS'],
  ['map', 'ITEM_DUNGEON_MAP'],
  ['compass', 'ITEM_COMPASS']
] as const satisfies ReadonlyArray<readonly [DungeonPart, string]>;

/** Each temple's keys, dungeon items, and stray fairies. */
const templeFinds: Partial<Record<TempleItemName, Find>> = {};
for (const temple of temples) {
  const suffix = templeItemSuffixes[temple];
  for (const [part, name] of dungeonParts) {
    templeFinds[`${name}_${suffix}`] = { kind: 'dungeon', temple, part };
  }
  templeFinds[`ITEM_STRAY_FAIRIES_${suffix}`] = { kind: 'strayFairy', temple };
}

/**
 * What each item adds, for the items the inventory shows. Refills like `ITEM_BOMBS_5` aren't here:
 * getting one without the item doesn't give it. Clock Town's stray fairy isn't either, since the
 * inventory has nowhere to show it.
 */
const finds: Partial<Record<ItemName, Find>> = {
  ...masks,
  ...songs,
  ...templeFinds,

  ITEM_ARROW_FIRE: item('FireArrow'),
  ITEM_ARROW_ICE: item('IceArrow'),
  ITEM_ARROW_LIGHT: item('LightArrow'),
  ITEM_DEKU_STICK: item('DekuStick'),
  ITEM_POWDER_KEG: item('PowderKeg'),
  ITEM_PICTOGRAPH_BOX: item('PictographBox'),
  ITEM_LENS_OF_TRUTH: item('LensOfTruth'),
  ITEM_HOOKSHOT: item('Hookshot'),
  ITEM_SWORD_GREAT_FAIRY: item('GreatFairySword'),
  ITEM_MAGIC_BEANS: item('MagicBean'),
  ITEM_OCARINA_OF_TIME: item('Ocarina'),
  ITEM_PROGRESSIVE_BOMBCHU_BAG: item('Bombchu'),

  ITEM_MOONS_TEAR: trade('MoonTear'),
  ITEM_DEED_LAND: trade('LandTitleDeed'),
  ITEM_DEED_SWAMP: trade('SwampTitleDeed'),
  ITEM_DEED_MOUNTAIN: trade('MountainTitleDeed'),
  ITEM_DEED_OCEAN: trade('OceanTitleDeed'),
  ITEM_ROOM_KEY: trade('RoomKey'),
  ITEM_LETTER_TO_KAFEI: trade('LetterToKafei'),
  ITEM_PENDANT_OF_MEMORIES: trade('PendantOfMemories'),
  ITEM_LETTER_MAMA: trade('LetterToMama'),

  ITEM_PROGRESSIVE_LULLABY: { kind: 'lullaby' },
  ITEM_REMAINS_ODOLWA: remains('Odolwa'),
  ITEM_REMAINS_GOHT: remains('Goht'),
  ITEM_REMAINS_GYORG: remains('Gyorg'),
  ITEM_REMAINS_TWINMOLD: remains('Twinmold'),
  ITEM_BOMBERS_NOTEBOOK: { kind: 'notebook' },

  // Only items that grant a new bottle (other bottled items share IDs with refills).
  ITEM_BOTTLE: bottle('Bottle'),
  ITEM_MILK_BOTTLE: bottle('Milk'),
  // The game's own name for the get-item ID of a bottle of red potion.
  ITEM_LONGSHOT: bottle('RedPotion'),
  ITEM_GOLD_DUST: bottle('GoldDust'),
  ITEM_CHATEAU: bottle('ChateauRomani'),
  ITEM_MYSTERY_MILK: bottle('MysteryMilk'),
  ITEM_MILK: contents('Milk'),
  ITEM_DEKU_PRINCESS: contents('DekuPrincess'),
  ITEM_ZORA_EGG: contents('ZoraEgg'),
  ITEM_SEAHORSE: contents('SeaHorse'),

  ITEM_SWORD_KOKIRI: upgrade('sword', 1),
  ITEM_SWORD_RAZOR: upgrade('sword', 2),
  ITEM_SWORD_GILDED: upgrade('sword', 3),
  ITEM_PROGRESSIVE_SWORD: upgrade('sword', 'next'),
  ITEM_SHIELD_HERO: upgrade('shield', 1),
  ITEM_SHIELD_MIRROR: upgrade('shield', 2),
  ITEM_PROGRESSIVE_SHIELD: upgrade('shield', 'next'),
  ITEM_BOW: upgrade('quiver', 1),
  ITEM_QUIVER_40: upgrade('quiver', 2),
  ITEM_QUIVER_50: upgrade('quiver', 3),
  ITEM_PROGRESSIVE_BOW: upgrade('quiver', 'next'),
  ITEM_BOMB_BAG_20: upgrade('bombBag', 1),
  ITEM_BOMB_BAG_30: upgrade('bombBag', 2),
  ITEM_BOMB_BAG_40: upgrade('bombBag', 3),
  ITEM_PROGRESSIVE_BOMB_BAG: upgrade('bombBag', 'next'),
  ITEM_WALLET_ADULT: upgrade('wallet', 1),
  ITEM_WALLET_GIANT: upgrade('wallet', 2),
  ITEM_PROGRESSIVE_WALLET: upgrade('wallet', 'next'),
  ITEM_MAGIC_METER: upgrade('magic', 1),
  ITEM_MAGIC_METER_DOUBLE: upgrade('magic', 2),
  ITEM_PROGRESSIVE_MAGIC: upgrade('magic', 'next'),

  ITEM_HEART_CONTAINER: { kind: 'heartContainer' },
  ITEM_HEART_PIECE_2: { kind: 'heartPiece' },
  ITEM_DOUBLE_DEFENSE: { kind: 'doubleDefense' },
  ITEM_SKULL_TOKEN_SWAMP: { kind: 'token', area: 'swamp' },
  ITEM_SKULL_TOKEN_OCEAN: { kind: 'token', area: 'ocean' }
};

/**
 * Whether the inventory shows anything for an item.
 *
 * @param name - The item's name.
 * @returns Whether a rule says what it adds.
 */
export const hasFindRule = (name: ItemName) => finds[name] !== undefined;

const emptyDungeon: DungeonItems = {
  smallKeys: 0,
  bossKey: false,
  map: false,
  compass: false,
  strayFairies: 0
};

/** An inventory with nothing in it, for a source that can't read what's held. */
export const emptyInventory: Inventory = {
  items: [],
  masks: [],
  bottles: [],
  tradeItems: [],
  songs: [],
  lullabyIntro: false,
  bossRemains: [],
  bombersNotebook: false,
  sword: null,
  shield: null,
  quiver: 0,
  bombBag: 0,
  wallet: 0,
  magic: 0,
  doubleDefense: false,
  maxHearts: 0,
  heartPieces: 0,
  swampTokens: 0,
  oceanTokens: 0,
  dungeons: {
    Woodfall: emptyDungeon,
    Snowhead: emptyDungeon,
    GreatBay: emptyDungeon,
    StoneTower: emptyDungeon
  }
};

/** An item found, and where. */
export type FoundItem = { readonly name: ItemName; readonly source: ItemSource };

/**
 * Works out what the inventory panel shows: everything found, plus everything held now. Found
 * items keep showing after they're traded away or used up, and held ones cover what no check
 * gives, like a bomb bag bought in its usual shop. Counts like hearts and stray fairies show
 * whichever is more.
 *
 * @param held - What the save holds now.
 * @param found - The items found at collected checks and the starting items.
 * @param baseHearts - Whole hearts granted before any heart checks (0 when the save reports
 *   starting hearts, 1 for recomp where hearts past the first are starting checks).
 * @returns The inventory to show, the bottle contents found in the order the checks come, and where
 *   each part of it was found.
 */
export const addFoundItems = (held: Inventory, found: ReadonlyArray<FoundItem>, baseHearts = 0) => {
  const sources: Partial<Record<SourceId, ItemSource[]>> = {};
  const addSource = (id: SourceId, source: ItemSource) => {
    sources[id] = [...(sources[id] ?? []), source];
  };

  const items = new Set(held.items);
  const masksFound = new Set(held.masks);
  const tradeItems = new Set(held.tradeItems);
  const songsFound = new Set(held.songs);
  const bossRemains = new Set(held.bossRemains);
  // Only what checks gave: what's in the bottles now is the game's to show.
  const bottleContents = new Set<InventoryItem>();
  const bottlesFound: InventoryItem[] = [];
  let { bombersNotebook, lullabyIntro, doubleDefense } = held;
  let lullabyParts = 0;
  let heartContainers = 0;
  let heartPieces = 0;
  const tokens = { swamp: 0, ocean: 0 };

  // Levels held now, then raised by what's found.
  const levels: Record<Upgrade, number> = {
    sword: held.sword ? swords.indexOf(held.sword) + 1 : 0,
    shield: held.shield ? shields.indexOf(held.shield) + 1 : 0,
    quiver: held.quiver,
    bombBag: held.bombBag,
    wallet: held.wallet,
    magic: held.magic
  };
  const progressive: Record<Upgrade, number> = {
    sword: 0,
    shield: 0,
    quiver: 0,
    bombBag: 0,
    wallet: 0,
    magic: 0
  };

  const dungeons: Record<Temple, DungeonItems> = { ...held.dungeons };
  const countPerTemple = (): Record<Temple, number> => ({
    Woodfall: 0,
    Snowhead: 0,
    GreatBay: 0,
    StoneTower: 0
  });
  const smallKeysFound = countPerTemple();
  const strayFairiesFound = countPerTemple();

  for (const { name, source } of found) {
    const find = finds[name];
    if (!find) continue;

    switch (find.kind) {
      case 'item':
        items.add(find.item);
        addSource(find.item, source);
        break;
      case 'mask':
        masksFound.add(find.item);
        addSource(find.item, source);
        break;
      case 'trade':
        tradeItems.add(find.item);
        addSource(find.item, source);
        break;
      case 'song':
        songsFound.add(find.song);
        addSource(find.song, source);
        break;
      case 'lullaby':
        lullabyParts += 1;
        addSource('GoronLullaby', source);
        break;
      case 'lullabyIntro':
        lullabyIntro = true;
        addSource('GoronLullaby', source);
        break;
      case 'remains':
        bossRemains.add(find.remains);
        addSource(find.remains, source);
        break;
      case 'notebook':
        bombersNotebook = true;
        addSource('BombersNotebook', source);
        break;
      case 'bottle':
        bottlesFound.push(find.item);
        if (find.item !== 'Bottle') {
          bottleContents.add(find.item);
          addSource(find.item, source);
        }
        break;
      case 'bottleContents':
        bottleContents.add(find.item);
        addSource(find.item, source);
        break;
      case 'upgrade':
        if (find.level === 'next') progressive[find.upgrade] += 1;
        else levels[find.upgrade] = Math.max(levels[find.upgrade], find.level);
        addSource(find.upgrade, source);
        break;
      case 'dungeon': {
        const dungeon = dungeons[find.temple];
        if (find.part === 'smallKey') smallKeysFound[find.temple] += 1;
        else dungeons[find.temple] = { ...dungeon, [find.part]: true };
        addSource(`${find.temple}.${find.part}`, source);
        break;
      }
      case 'strayFairy':
        strayFairiesFound[find.temple] += 1;
        break;
      case 'heartContainer':
        heartContainers += 1;
        break;
      case 'heartPiece':
        heartPieces += 1;
        break;
      case 'doubleDefense':
        doubleDefense = true;
        break;
      case 'token':
        tokens[find.area] += 1;
        break;
    }
  }

  // The progressive Lullaby gives the intro first, then the full song.
  if (lullabyParts >= 1) lullabyIntro = true;
  if (lullabyParts >= 2) songsFound.add('GoronLullaby');

  // Keys show how many were found, or how many are held if that's more, like keys left in
  // their usual chests on a seed that doesn't shuffle them. Stray fairies the same.
  for (const temple of temples) {
    const dungeon = dungeons[temple];
    dungeons[temple] = {
      ...dungeon,
      smallKeys: Math.max(dungeon.smallKeys, smallKeysFound[temple]),
      strayFairies: Math.max(dungeon.strayFairies, strayFairiesFound[temple])
    };
  }

  // Capped at the top level, since a seed can hold more progressive copies than there are levels.
  const level = (upgrade: Upgrade) =>
    Math.min(Math.max(levels[upgrade], progressive[upgrade]), maxLevels[upgrade]);

  // The bow and bombs show on the item screen once there's a quiver or bomb bag.
  if (level('quiver') > 0) items.add('Arrow');
  if (level('bombBag') > 0) items.add('Bomb');

  // Hearts in quarters, so pieces carry into whole hearts.
  const heartQuarters = Math.max(
    held.maxHearts * 4 + held.heartPieces,
    (baseHearts + heartContainers) * 4 + heartPieces
  );

  const inventory: Inventory = {
    ...held,
    items: [...items],
    masks: [...masksFound],
    // Bottles held, then any more found, like one that's been stolen.
    bottles: [...held.bottles, ...bottlesFound.slice(held.bottles.length)],
    tradeItems: [...tradeItems],
    songs: [...songsFound],
    lullabyIntro,
    bossRemains: [...bossRemains],
    bombersNotebook,
    sword: levelName(swords, level('sword')),
    shield: levelName(shields, level('shield')),
    quiver: level('quiver'),
    bombBag: level('bombBag'),
    wallet: level('wallet'),
    magic: level('magic'),
    doubleDefense,
    maxHearts: Math.floor(heartQuarters / 4),
    heartPieces: heartQuarters % 4,
    swampTokens: Math.max(held.swampTokens, tokens.swamp),
    oceanTokens: Math.max(held.oceanTokens, tokens.ocean),
    dungeons
  };

  const foundAt: ItemSources = sources;
  return { inventory, bottleContents: [...bottleContents], sources: foundAt };
};

/** Each upgrade's top level. */
const maxLevels: Record<Upgrade, number> = {
  sword: swords.length,
  shield: shields.length,
  quiver: 3,
  bombBag: 3,
  wallet: 2,
  magic: 2
};

/**
 * Names an upgrade level.
 *
 * @param names - The upgrades in order.
 * @param level - 0 for none, or N for the Nth.
 * @returns The name, or null for none. Levels past the last name the last.
 */
const levelName = <Name>(names: ReadonlyArray<Name>, level: number) =>
  level === 0 ? null : (names[Math.min(level, names.length) - 1] ?? null);
