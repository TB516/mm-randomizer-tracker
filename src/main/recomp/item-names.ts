import { getItemNames } from '../../shared/generated/get-items';
import { type ItemName, type Temple, templeItemSuffixes, temples } from '../../shared/items';
import { type ItemName as ApItemName, items } from './logic/generated/items';

/** Every apworld item ID is this plus a code. */
const idBase = 0x3469420000000;

/**
 * Items whose code doesn't say what they are: the progressive items, which use their first level's
 * get-item ID, and the IDs the decompilation's table leaves empty.
 */
const namesByItem: Partial<Record<ApItemName, ItemName>> = {
  'Progressive Sword': 'ITEM_PROGRESSIVE_SWORD',
  'Progressive Shield': 'ITEM_PROGRESSIVE_SHIELD',
  'Progressive Bow': 'ITEM_PROGRESSIVE_BOW',
  'Progressive Bomb Bag': 'ITEM_PROGRESSIVE_BOMB_BAG',
  'Progressive Wallet': 'ITEM_PROGRESSIVE_WALLET',
  'Progressive Bombchu Bag': 'ITEM_PROGRESSIVE_BOMBCHU_BAG',
  'Swamp Skulltula Token': 'ITEM_SKULL_TOKEN_SWAMP',
  'Ocean Skulltula Token': 'ITEM_SKULL_TOKEN_OCEAN'
};

/** `0x04____` codes: songs, by the game's item ID. */
const songs: Readonly<Record<number, ItemName>> = {
  0x61: 'ITEM_SONG_SONATA',
  0x62: 'ITEM_SONG_LULLABY',
  0x63: 'ITEM_SONG_NOVA',
  0x64: 'ITEM_SONG_ELEGY',
  0x65: 'ITEM_SONG_OATH',
  0x67: 'ITEM_SONG_TIME',
  0x68: 'ITEM_SONG_HEALING',
  0x69: 'ITEM_SONG_EPONA',
  0x6a: 'ITEM_SONG_SOARING',
  0x6b: 'ITEM_SONG_STORMS'
};

/** A temple's own item's name before the temple's suffix, like `ITEM_KEY_SMALL`. */
type TemplePart =
  | 'ITEM_KEY_SMALL'
  | 'ITEM_KEY_BOSS'
  | 'ITEM_DUNGEON_MAP'
  | 'ITEM_COMPASS'
  | 'ITEM_STRAY_FAIRIES';

/** `0x09TT__` codes: a temple's own item, by the game's item ID. */
const templeParts: Readonly<Record<number, TemplePart>> = {
  0x74: 'ITEM_KEY_BOSS',
  0x75: 'ITEM_COMPASS',
  0x76: 'ITEM_DUNGEON_MAP',
  0x78: 'ITEM_KEY_SMALL'
};

/** `0x02____` codes: randomizer-only items. */
const randomizerItems: Readonly<Record<number, ItemName>> = {
  0x00: 'ITEM_PROGRESSIVE_MAGIC',
  0x01: 'ITEM_SPIN_ATTACK',
  0x03: 'ITEM_DOUBLE_DEFENSE'
};

/**
 * Finds a temple's item name.
 *
 * @param temple - The temple's number, Woodfall 0 to Stone Tower 3.
 * @param name - The item's name before the temple's suffix.
 * @returns Its name, or null for a number that isn't a temple.
 */
const templeItem = (temple: number, name: TemplePart): ItemName | null => {
  const found: Temple | undefined = temples[temple];
  if (!found) return null;

  return `${name}_${templeItemSuffixes[found]}`;
};

/**
 * Decodes an apworld item's code (its ID less the base) into the game's name for it, as
 * `recomp-research.md` describes.
 *
 * @param code - The item's code.
 * @returns Its name, or null for a code that names nothing.
 */
const nameFromCode = (code: number): ItemName | null => {
  const prefix = Math.floor(code / 0x10000);

  switch (prefix) {
    case 0x00:
      return getItemNames[code] ?? null;
    case 0x01:
      // Clock Town's stray fairy is `0x7f`, after the four temples'.
      if (code === 0x1007f) return 'ITEM_STRAY_FAIRIES_CLOCK_TOWN';
      return templeItem(code & 0xffff, 'ITEM_STRAY_FAIRIES');
    case 0x02:
      return randomizerItems[code & 0xffff] ?? null;
    case 0x04:
      return songs[code & 0xffff] ?? null;
    case 0x09: {
      const part = templeParts[code & 0xff];
      return part ? templeItem((code >> 8) & 0xff, part) : null;
    }
    default:
      return null;
  }
};

const namesByApItem = new Map<string, ItemName | null>(
  items.map(({ name, id }) => [
    name,
    namesByItem[name] ?? (id === null ? null : nameFromCode(id - idBase))
  ])
);

/**
 * Finds the game's name for an apworld item.
 *
 * @param name - The item's name in the apworld, such as `Hookshot`.
 * @returns Its name, such as `ITEM_HOOKSHOT`, or null for an item with none, like `Victory` or an
 *   item from a newer apworld.
 */
export const itemNameOf = (name: string): ItemName | null => namesByApItem.get(name) ?? null;
