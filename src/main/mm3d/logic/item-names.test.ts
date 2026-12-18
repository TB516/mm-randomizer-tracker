import { describe, expect, it } from 'vitest';

import { itemIcon } from '../../../renderer/src/lib/inventory-tiles';
import type { ItemName } from '../../../shared/items';
import { hasFindRule } from '../../found-items';
import { itemKeys } from './generated/items';
import { itemNameOf } from './item-names';

/** MM3D items with no name in the game: placeholders and items the tracker never shows. */
const unnamed = new Set(['NONE', 'SOLD_OUT', 'HINT', 'MAJORAS_MASK', 'FISHING_PASS']);

/** Items with no icon that the inventory doesn't show, so checks show the randomizer's name. */
const shownByName = new Set<ItemName>([
  'ITEM_FISH',
  'ITEM_BUG',
  'ITEM_BIG_POE',
  'ITEM_SPRING_WATER',
  'ITEM_HOT_SPRING_WATER',
  'ITEM_MUSHROOM'
]);

describe('item names', () => {
  it('names every MM3D item', () => {
    expect(new Set(itemKeys.filter((key) => itemNameOf(key) === null))).toEqual(unnamed);
  });

  it('covers every MM3D item with a rule or a tile', () => {
    const uncovered = itemKeys.flatMap((key) => {
      const name = itemNameOf(key);
      if (!name || hasFindRule(name) || itemIcon(name) || shownByName.has(name)) return [];

      return [`${key}: ${name}`];
    });

    expect(uncovered).toEqual([]);
  });
});
