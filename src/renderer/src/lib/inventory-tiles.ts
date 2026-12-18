import type { DungeonPart, Inventory } from '../../../shared/inventory';
import {
  type BossRemains,
  type InventoryItem,
  type ItemName,
  type Shield,
  type Song,
  type Sword,
  type Temple,
  templeItemSuffixes,
  temples
} from '../../../shared/items';
import type { SourceId } from '../../../shared/tracker-state';

/** Icon URLs keyed by file name, such as `deku-mask`. */
export const icons = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../assets/items/*.png', { eager: true, import: 'default' })
  ).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.png'.length), url])
);

/** One square in the inventory panel. */
export type Tile = {
  readonly icon: string;
  readonly name: string;
  readonly has: boolean;
  /** A small number in the corner, such as how many arrows the quiver holds. */
  readonly badge?: string;
  /** A CSS filter that recolors the icon, such as a temple's stray fairy color. */
  readonly tint?: string;
  /** What the tile shows, to look up where it was found. None for tiles only the save fills. */
  readonly sourceId?: SourceId;
};

/** Ammo each upgrade level holds, from the in-game shops and upgrades. Level 0 is none. */
const quiverSizes = [0, 30, 40, 50];
const bombBagSizes = [0, 20, 30, 40];
const walletSizes = [99, 200, 500];
const walletNames = ["Child's Wallet", "Adult's Wallet", "Giant's Wallet"];

/** A tile's item, icon file, and name, followed by what in the inventory means you have it. */
type TileOf<Held> = readonly [item: ItemName, icon: string, name: string, held: Held];

/** Item-screen tiles in the panel's order. */
const itemTiles: ReadonlyArray<TileOf<InventoryItem>> = [
  ['ITEM_ARROW_FIRE', 'fire-arrow', 'Fire Arrow', 'FireArrow'],
  ['ITEM_ARROW_ICE', 'ice-arrow', 'Ice Arrow', 'IceArrow'],
  ['ITEM_ARROW_LIGHT', 'light-arrow', 'Light Arrow', 'LightArrow'],
  ['ITEM_BOMBCHUS_1', 'bombchu', 'Bombchu', 'Bombchu'],
  ['ITEM_DEKU_STICK', 'deku-stick', 'Deku Stick', 'DekuStick'],
  ['ITEM_DEKU_NUT', 'deku-nuts', 'Deku Nuts', 'DekuNuts'],
  ['ITEM_POWDER_KEG', 'powder-keg', 'Powder Keg', 'PowderKeg'],
  ['ITEM_PICTOGRAPH_BOX', 'pictograph-box', 'Pictograph Box', 'PictographBox'],
  ['ITEM_LENS_OF_TRUTH', 'lens-of-truth', 'Lens of Truth', 'LensOfTruth'],
  ['ITEM_HOOKSHOT', 'hookshot', 'Hookshot', 'Hookshot'],
  ['ITEM_SWORD_GREAT_FAIRY', 'great-fairy-sword', "Great Fairy's Sword", 'GreatFairySword']
];

/** Item-screen tiles that show more than having an item, like the quiver's size. */
const bowTile = ['ITEM_BOW', 'bow', "Hero's Bow"] as const;
const bombTile = ['ITEM_BOMB', 'bomb', 'Bombs'] as const;
const bottleTile = ['ITEM_BOTTLE', 'bottle', 'Bottles'] as const;
const magicBeanTile = ['ITEM_MAGIC_BEANS', 'magic-bean', 'Magic Beans'] as const;
const notebookTile = ['ITEM_BOMBERS_NOTEBOOK', 'bombers-notebook', "Bombers' Notebook"] as const;
const ocarinaTile = ['ITEM_OCARINA_OF_TIME', 'ocarina', 'Ocarina of Time'] as const;

/** Trade items in the order of their quest chains: deeds, then the Kafei and Anju quest. */
const tradeTiles: ReadonlyArray<TileOf<InventoryItem>> = [
  ['ITEM_MOONS_TEAR', 'moon-tear', "Moon's Tear", 'MoonTear'],
  ['ITEM_DEED_LAND', 'land-title-deed', 'Town Title Deed', 'LandTitleDeed'],
  ['ITEM_DEED_SWAMP', 'swamp-title-deed', 'Swamp Title Deed', 'SwampTitleDeed'],
  ['ITEM_DEED_MOUNTAIN', 'mountain-title-deed', 'Mountain Title Deed', 'MountainTitleDeed'],
  ['ITEM_DEED_OCEAN', 'ocean-title-deed', 'Ocean Title Deed', 'OceanTitleDeed'],
  ['ITEM_ROOM_KEY', 'room-key', 'Room Key', 'RoomKey'],
  ['ITEM_LETTER_TO_KAFEI', 'letter-to-kafei', 'Letter to Kafei', 'LetterToKafei'],
  ['ITEM_PENDANT_OF_MEMORIES', 'pendant-of-memories', 'Pendant of Memories', 'PendantOfMemories'],
  ['ITEM_LETTER_MAMA', 'letter-to-mama', 'Special Delivery to Mama', 'LetterToMama']
];

/** What a check can give in a bottle, or to put in one. */
const bottleContentTiles: ReadonlyArray<TileOf<InventoryItem>> = [
  ['ITEM_MILK', 'milk', 'Milk', 'Milk'],
  ['ITEM_POTION_RED', 'red-potion', 'Red Potion', 'RedPotion'],
  ['ITEM_GOLD_DUST', 'gold-dust', 'Gold Dust', 'GoldDust'],
  ['ITEM_CHATEAU', 'chateau-romani', 'Chateau Romani', 'ChateauRomani'],
  // There's no Mystery Milk icon, so it borrows the milk's.
  ['ITEM_MYSTERY_MILK', 'milk', 'Mystery Milk', 'MysteryMilk'],
  ['ITEM_DEKU_PRINCESS', 'deku-princess', 'Deku Princess', 'DekuPrincess'],
  ['ITEM_ZORA_EGG', 'zora-egg', 'Zora Egg', 'ZoraEgg'],
  ['ITEM_SEAHORSE', 'seahorse', 'Seahorse', 'SeaHorse']
];

/** Masks in the game's mask-screen order. */
const maskTiles: ReadonlyArray<TileOf<InventoryItem>> = [
  ['ITEM_MASK_POSTMAN', 'postman-hat', "Postman's Hat", 'PostmanHat'],
  ['ITEM_MASK_ALL_NIGHT', 'all-night-mask', 'All-Night Mask', 'AllNightMask'],
  ['ITEM_MASK_BLAST', 'blast-mask', 'Blast Mask', 'BlastMask'],
  ['ITEM_MASK_STONE', 'stone-mask', 'Stone Mask', 'StoneMask'],
  ['ITEM_MASK_GREAT_FAIRY', 'great-fairy-mask', 'Great Fairy Mask', 'GreatFairyMask'],
  ['ITEM_MASK_DEKU', 'deku-mask', 'Deku Mask', 'DekuMask'],
  ['ITEM_MASK_KEATON', 'keaton-mask', 'Keaton Mask', 'KeatonMask'],
  ['ITEM_MASK_BREMEN', 'bremen-mask', 'Bremen Mask', 'BremenMask'],
  ['ITEM_MASK_BUNNY', 'bunny-hood', 'Bunny Hood', 'BunnyHood'],
  ['ITEM_MASK_DON_GERO', 'don-gero-mask', "Don Gero's Mask", 'DonGeroMask'],
  ['ITEM_MASK_SCENTS', 'mask-of-scents', 'Mask of Scents', 'MaskOfScents'],
  ['ITEM_MASK_GORON', 'goron-mask', 'Goron Mask', 'GoronMask'],
  ['ITEM_MASK_ROMANI', 'romani-mask', "Romani's Mask", 'RomaniMask'],
  ['ITEM_MASK_CIRCUS_LEADER', 'circus-leader-mask', "Troupe Leader's Mask", 'CircusLeaderMask'],
  ['ITEM_MASK_KAFEIS_MASK', 'kafei-mask', "Kafei's Mask", 'KafeiMask'],
  ['ITEM_MASK_COUPLE', 'couple-mask', "Couple's Mask", 'CoupleMask'],
  ['ITEM_MASK_TRUTH', 'mask-of-truth', 'Mask of Truth', 'MaskOfTruth'],
  ['ITEM_MASK_ZORA', 'zora-mask', 'Zora Mask', 'ZoraMask'],
  ['ITEM_MASK_KAMARO', 'kamaro-mask', "Kamaro's Mask", 'KamaroMask'],
  ['ITEM_MASK_GIBDO', 'gibdo-mask', 'Gibdo Mask', 'GibdoMask'],
  ['ITEM_MASK_GARO', 'garo-mask', "Garo's Mask", 'GaroMask'],
  ['ITEM_MASK_CAPTAIN', 'captain-hat', "Captain's Hat", 'CaptainHat'],
  ['ITEM_MASK_GIANT', 'giant-mask', "Giant's Mask", 'GiantMask'],
  ['ITEM_MASK_FIERCE_DEITY', 'fierce-deity-mask', "Fierce Deity's Mask", 'FierceDeityMask']
];

/** Songs in the order the game teaches most of them. */
const songTiles: ReadonlyArray<TileOf<Song>> = [
  ['ITEM_SONG_TIME', 'song-of-time', 'Song of Time', 'SongOfTime'],
  ['ITEM_SONG_HEALING', 'song-of-healing', 'Song of Healing', 'SongOfHealing'],
  ['ITEM_SONG_EPONA', 'eponas-song', "Epona's Song", 'EponasSong'],
  ['ITEM_SONG_SOARING', 'song-of-soaring', 'Song of Soaring', 'SongOfSoaring'],
  ['ITEM_SONG_STORMS', 'song-of-storms', 'Song of Storms', 'SongOfStorms'],
  ['ITEM_SONG_SONATA', 'sonata-of-awakening', 'Sonata of Awakening', 'SonataOfAwakening'],
  ['ITEM_SONG_LULLABY', 'goron-lullaby', 'Goron Lullaby', 'GoronLullaby'],
  ['ITEM_SONG_NOVA', 'new-wave-bossa-nova', 'New Wave Bossa Nova', 'NewWaveBossaNova'],
  ['ITEM_SONG_ELEGY', 'elegy-of-emptiness', 'Elegy of Emptiness', 'ElegyOfEmptiness'],
  ['ITEM_SONG_OATH', 'oath-to-order', 'Oath to Order', 'OathToOrder']
];

const remainsTiles: ReadonlyArray<TileOf<BossRemains>> = [
  ['ITEM_REMAINS_ODOLWA', 'odolwa', "Odolwa's Remains", 'Odolwa'],
  ['ITEM_REMAINS_GOHT', 'goht', "Goht's Remains", 'Goht'],
  ['ITEM_REMAINS_GYORG', 'gyorg', "Gyorg's Remains", 'Gyorg'],
  ['ITEM_REMAINS_TWINMOLD', 'twinmold', "Twinmold's Remains", 'Twinmold']
];

const swordTiles: Readonly<Record<Sword, readonly [ItemName, string, string]>> = {
  KokiriSword: ['ITEM_SWORD_KOKIRI', 'kokiri-sword', 'Kokiri Sword'],
  RazorSword: ['ITEM_SWORD_RAZOR', 'razor-sword', 'Razor Sword'],
  GildedSword: ['ITEM_SWORD_GILDED', 'gilded-sword', 'Gilded Sword']
};

const shieldTiles: Readonly<Record<Shield, readonly [ItemName, string, string]>> = {
  HeroShield: ['ITEM_SHIELD_HERO', 'hero-shield', "Hero's Shield"],
  MirrorShield: ['ITEM_SHIELD_MIRROR', 'mirror-shield', 'Mirror Shield']
};

/** Each temple's key and dungeon item tiles, before the temple's suffix in their item names. */
const dungeonPartTiles = [
  ['ITEM_KEY_SMALL', 'small-key', 'Small Keys', 'smallKey'],
  ['ITEM_KEY_BOSS', 'boss-key', 'Boss Key', 'bossKey'],
  ['ITEM_DUNGEON_MAP', 'dungeon-map', 'Map', 'map'],
  ['ITEM_COMPASS', 'compass', 'Compass', 'compass']
] as const;

/** Icons in the counters, by the item each counts. */
const counterTiles = {
  heart: ['ITEM_HEART_CONTAINER', 'heart-container'],
  heartPiece: ['ITEM_HEART_PIECE_2', 'piece-of-heart'],
  swampToken: ['ITEM_SKULL_TOKEN_SWAMP', 'skulltula-token'],
  oceanToken: ['ITEM_SKULL_TOKEN_OCEAN', 'skulltula-token'],
  adultWallet: ['ITEM_WALLET_ADULT', 'wallet-adult'],
  giantWallet: ['ITEM_WALLET_GIANT', 'wallet-giant']
} as const satisfies Record<string, readonly [ItemName, string]>;

/**
 * Makes a tile.
 *
 * @param icon - The icon's file name.
 * @param name - What the tile is called when hovered.
 * @param has - Whether the player has it.
 * @param sourceId - What it shows, to look up where it was found, if a check can give it.
 * @param badge - A number for the corner, if any.
 * @returns The tile.
 */
const tile = (
  icon: string,
  name: string,
  has: boolean,
  sourceId?: SourceId,
  badge?: string
): Tile => ({
  icon: icons[icon] ?? '',
  name,
  has,
  ...(sourceId ? { sourceId } : {}),
  ...(badge ? { badge } : {})
});

/** An item's icon, with a CSS filter for icons made by recoloring another. */
export type ItemIcon = { readonly url: string; readonly filter?: string };

/**
 * Icons for items the panel has no tile of their own for, like refills, rupees, and upgrades, which
 * a check can still give. Some recolor another icon: the rarer rupees from the red one, and Double
 * Defense as a heart container in the outline the hearts counter uses.
 */
const otherItemIcons: Partial<Record<ItemName, string | readonly [string, string]>> = {
  ITEM_RUPEE_GREEN: 'green-rupee',
  ITEM_RUPEE_BLUE: 'blue-rupee',
  ITEM_RUPEE_10: 'red-rupee',
  ITEM_RUPEE_RED: 'red-rupee',
  ITEM_RUPEE_PURPLE: ['red-rupee', 'hue-rotate(280deg) saturate(1.2)'],
  ITEM_RUPEE_SILVER: ['red-rupee', 'grayscale(1) brightness(1.5) contrast(1.1)'],
  ITEM_RUPEE_HUGE: [
    'red-rupee',
    'grayscale(1) sepia(1) saturate(5) brightness(1.25) hue-rotate(-8deg)'
  ],
  ITEM_DOUBLE_DEFENSE: [
    'heart-container',
    'drop-shadow(1px 0 0 #fff) drop-shadow(-1px 0 0 #fff) drop-shadow(0 1px 0 #fff) drop-shadow(0 -1px 0 #fff)'
  ],
  ITEM_RECOVERY_HEART: 'recovery-heart',
  ITEM_MAGIC_JAR_SMALL: 'magic-jar',
  ITEM_MAGIC_JAR_BIG: 'large-magic-jar',
  ITEM_MAGIC_METER: 'magic-jar',
  ITEM_MAGIC_METER_DOUBLE: 'large-magic-jar',
  ITEM_PROGRESSIVE_MAGIC: 'magic-jar',
  ITEM_SPIN_ATTACK: 'spin-attack',
  ITEM_ICE_TRAP: 'blue-fire',
  ITEM_BOMBS_5: 'bomb',
  ITEM_BOMBS_10: 'bomb',
  ITEM_BOMBS_20: 'bomb',
  ITEM_BOMBS_30: 'bomb',
  ITEM_BOMB_BAG_20: 'bomb-bag',
  ITEM_BOMB_BAG_30: 'big-bomb-bag',
  ITEM_BOMB_BAG_40: 'biggest-bomb-bag',
  ITEM_PROGRESSIVE_BOMB_BAG: 'bomb-bag',
  ITEM_BOMBCHUS_5: 'bombchu',
  ITEM_BOMBCHUS_10: 'bombchu',
  ITEM_BOMBCHUS_20: 'bombchu',
  ITEM_PROGRESSIVE_BOMBCHU_BAG: 'bombchu',
  ITEM_ARROWS_10: 'arrows',
  ITEM_ARROWS_30: 'arrows',
  ITEM_ARROWS_40: 'arrows',
  ITEM_QUIVER_40: 'big-quiver',
  ITEM_QUIVER_50: 'biggest-quiver',
  ITEM_PROGRESSIVE_BOW: 'bow',
  ITEM_DEKU_NUTS_5: 'deku-nuts',
  ITEM_DEKU_NUTS_10: 'deku-nuts',
  ITEM_PROGRESSIVE_SWORD: 'kokiri-sword',
  ITEM_PROGRESSIVE_SHIELD: 'hero-shield',
  ITEM_PROGRESSIVE_WALLET: 'wallet-adult',
  ITEM_PROGRESSIVE_LULLABY: 'goron-lullaby',
  ITEM_SONG_LULLABY_INTRO: 'goron-lullaby',
  // The game's own name for the get-item ID of a bottle of red potion.
  ITEM_LONGSHOT: 'red-potion',
  ITEM_POTION_GREEN: 'green-potion',
  ITEM_POTION_BLUE: 'blue-potion',
  ITEM_FAIRY: 'fairy',
  ITEM_MILK_BOTTLE: 'milk',
  ITEM_CHATEAU_2: 'chateau-romani',
  ITEM_GOLD_DUST_2: 'gold-dust',
  ITEM_BLUE_FIRE: 'blue-fire',
  ITEM_TINGLE_MAP: 'tingle-map',
  ITEM_SKULL_TOKEN: 'skulltula-token',
  ITEM_KEY_SMALL: 'small-key',
  ITEM_KEY_BOSS: 'boss-key',
  ITEM_DUNGEON_MAP: 'dungeon-map',
  ITEM_COMPASS: 'compass',
  ITEM_STRAY_FAIRIES_CLOCK_TOWN: 'stray-fairy'
};

/** Every item's icon file, from the panel's tiles and then the others. */
const iconFiles: Partial<Record<ItemName, string | readonly [string, string]>> = {
  ...otherItemIcons
};
for (const [item, icon] of [
  ...itemTiles,
  ...tradeTiles,
  ...bottleContentTiles,
  ...maskTiles,
  ...songTiles,
  ...remainsTiles,
  ...Object.values(swordTiles),
  ...Object.values(shieldTiles),
  ...Object.values(counterTiles),
  bowTile,
  bombTile,
  bottleTile,
  magicBeanTile,
  notebookTile,
  ocarinaTile
]) {
  iconFiles[item] = icon;
}
for (const temple of temples) {
  const suffix = templeItemSuffixes[temple];
  for (const [item, icon] of dungeonPartTiles) iconFiles[`${item}_${suffix}`] = icon;
  iconFiles[`ITEM_STRAY_FAIRIES_${suffix}`] = 'stray-fairy';
}

/**
 * Finds an item's icon, from the tile for it.
 *
 * @param item - The item's name, such as `ITEM_HOOKSHOT`.
 * @returns The icon, or undefined for items without one, which show their name.
 */
export const itemIcon = (item: ItemName): ItemIcon | undefined => {
  const file = iconFiles[item];
  if (file === undefined) return undefined;

  const [name, filter] = typeof file === 'string' ? [file] : file;
  const url = icons[name];
  if (!url) return undefined;

  return filter ? { url, filter } : { url };
};

/** Stray fairies in each temple. */
const fairiesPerTemple = 15;

/**
 * Each temple's stray fairy color, as a filter on the pink Woodfall icon. Stone Tower's gets
 * brightened so its yellow doesn't come out brown.
 */
const fairyTints: Record<Temple, string | undefined> = {
  Woodfall: undefined,
  Snowhead: 'hue-rotate(140deg)',
  GreatBay: 'hue-rotate(230deg)',
  StoneTower: 'hue-rotate(75deg) saturate(1.3) brightness(1.15)'
};

/**
 * Lays out a temple's keys, dungeon items, and stray fairies. Without an inventory, everything
 * shows as missing.
 *
 * @param inventory - What the player has, or null before tracking starts.
 * @param temple - Which temple.
 * @returns The key and dungeon item tiles, and the stray fairy tile.
 */
export const dungeonTiles = (inventory: Inventory | null, temple: Temple) => {
  const items = inventory?.dungeons[temple];
  const keys = items?.smallKeys ?? 0;
  const fairies = items?.strayFairies ?? 0;
  const tint = fairyTints[temple];
  const held: Record<DungeonPart, boolean> = {
    smallKey: keys > 0,
    bossKey: items?.bossKey ?? false,
    map: items?.map ?? false,
    compass: items?.compass ?? false
  };

  return {
    items: dungeonPartTiles.map(([, icon, name, part]) =>
      tile(
        icon,
        name,
        held[part],
        `${temple}.${part}`,
        part === 'smallKey' && keys ? String(keys) : undefined
      )
    ),
    fairies: {
      ...tile(
        'stray-fairy',
        'Stray Fairies',
        fairies > 0,
        undefined,
        `${fairies}/${fairiesPerTemple}`
      ),
      ...(tint ? { tint } : {})
    }
  };
};

/**
 * Lays out the inventory panel. Without an inventory, everything shows as missing.
 *
 * @param inventory - What the player has found or holds, or null before tracking starts.
 * @returns The tiles for each section, plus the counters.
 */
export const inventoryTiles = (inventory: Inventory | null) => {
  const items = inventory?.items ?? [];
  const has = (item: InventoryItem) => items.includes(item);

  const sword = inventory?.sword ?? null;
  const shield = inventory?.shield ?? null;
  const bottles = inventory?.bottles.length ?? 0;
  const quiver = quiverSizes[inventory?.quiver ?? 0] ?? 0;
  const bombBag = bombBagSizes[inventory?.bombBag ?? 0] ?? 0;

  // Swords and shields show the one you have, or the first one greyed out.
  const [, swordIcon, swordName] = swordTiles[sword ?? 'KokiriSword'];
  const [, shieldIcon, shieldName] = shieldTiles[shield ?? 'HeroShield'];
  const [, walletIcon] = counterTiles[inventory?.wallet === 2 ? 'giantWallet' : 'adultWallet'];

  return {
    items: [
      tile(swordIcon, swordName, sword !== null, 'sword'),
      tile(shieldIcon, shieldName, shield !== null, 'shield'),
      tile(bowTile[1], bowTile[2], has('Arrow'), 'quiver', quiver ? String(quiver) : undefined),
      tile(bombTile[1], bombTile[2], has('Bomb'), 'bombBag', bombBag ? String(bombBag) : undefined),
      ...itemTiles.map(([, icon, name, item]) => tile(icon, name, has(item), item)),
      tile(
        bottleTile[1],
        bottleTile[2],
        bottles > 0,
        undefined,
        bottles > 1 ? String(bottles) : undefined
      ),
      tile(magicBeanTile[1], magicBeanTile[2], has('MagicBean'), 'MagicBean'),
      tile(notebookTile[1], notebookTile[2], inventory?.bombersNotebook ?? false, 'BombersNotebook')
    ],
    trade: tradeTiles.map(([, icon, name, item]) =>
      tile(icon, name, inventory?.tradeItems.includes(item) ?? false, item)
    ),
    masks: maskTiles.map(([, icon, name, item]) =>
      tile(icon, name, inventory?.masks.includes(item) ?? false, item)
    ),
    songs: songTiles.map(([, icon, name, song]) => {
      const has = inventory?.songs.includes(song) ?? false;
      // The randomizer gives the Lullaby in two halves, and only the full song is playable.
      const introOnly = song === 'GoronLullaby' && !has && (inventory?.lullabyIntro ?? false);

      return introOnly
        ? tile(icon, `${name} (intro only)`, false, song, '1/2')
        : tile(icon, name, has, song);
    }),
    ocarina: tile(ocarinaTile[1], ocarinaTile[2], has('Ocarina'), 'Ocarina'),
    remains: remainsTiles.map(([, icon, name, remains]) =>
      tile(icon, name, inventory?.bossRemains.includes(remains) ?? false, remains)
    ),
    counters: inventory && {
      hearts: inventory.maxHearts,
      doubleDefense: inventory.doubleDefense,
      heartPieces: inventory.heartPieces,
      magic: inventory.magic,
      swampTokens: inventory.swampTokens,
      oceanTokens: inventory.oceanTokens,
      wallet: walletSizes[inventory.wallet] ?? walletSizes[0],
      // There's no icon for the starting wallet, so it shows the next one's, greyed out.
      walletIcon: icons[walletIcon] ?? '',
      walletName: walletNames[inventory.wallet] ?? walletNames[0],
      walletUpgraded: inventory.wallet > 0
    },
    counterIcons: {
      heart: icons[counterTiles.heart[1]] ?? '',
      heartPiece: icons[counterTiles.heartPiece[1]] ?? '',
      token: icons[counterTiles.swampToken[1]] ?? ''
    }
  };
};

/**
 * Lays out the bottle contents found, in the order found.
 *
 * @param contents - What bottles held when checks gave them.
 * @returns A tile for each.
 */
export const bottleContentsTiles = (contents: ReadonlyArray<InventoryItem>) =>
  contents.flatMap((item) => {
    const known = bottleContentTiles.find(([, , , held]) => held === item);
    if (!known) return [];

    const [, icon, name] = known;
    return [tile(icon, name, true, item)];
  });
