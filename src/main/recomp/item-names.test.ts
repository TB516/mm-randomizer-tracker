import { describe, expect, it } from 'vitest';

import { itemIcon } from '../../renderer/src/lib/inventory-tiles';
import { hasFindRule } from '../found-items';
import { itemNameOf } from './item-names';
import { items } from './logic/generated/items';

describe('recomp item names', () => {
  it('covers every apworld item with a code with a rule or a tile', () => {
    const uncovered = items.flatMap(({ name, id }) => {
      if (id === null) return [];

      const itemName = itemNameOf(name);
      if (itemName && (hasFindRule(itemName) || itemIcon(itemName))) return [];

      return [`${name}: ${itemName}`];
    });

    expect(uncovered).toEqual([]);
  });

  it.each([
    ['Hookshot', 'ITEM_HOOKSHOT'],
    ['Progressive Sword', 'ITEM_PROGRESSIVE_SWORD'],
    ['Song of Storms', 'ITEM_SONG_STORMS'],
    ['Small Key (Great Bay)', 'ITEM_KEY_SMALL_GREAT_BAY'],
    ['Stray Fairy (Clock Town)', 'ITEM_STRAY_FAIRIES_CLOCK_TOWN'],
    ['Great Spin Attack', 'ITEM_SPIN_ATTACK']
  ])('names %s %s', (name, itemName) => {
    expect(itemNameOf(name)).toBe(itemName);
  });
});
