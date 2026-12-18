import { describe, expect, it } from 'vitest';

import { findChecksNeeds } from './check-needs';
import type { LogicSeed } from './engine';
import { locations } from './generated/locations';

const seed: LogicSeed = {
  settings: {
    moonRemainsRequired: 4,
    majoraRemainsRequired: 4,
    requiredSkullTokens: 5,
    requiredStrayFairies: 15,
    remainsAllowBossWarps: false,
    shopPrices: [],
    skullsanity: 1
  },
  locations: new Set(locations.map((location) => location.name))
};

const needsOf = (
  location: string,
  found: ReadonlyArray<string>,
  missing: Readonly<Record<string, number>>
) => findChecksNeeds(seed, found, new Map(Object.entries(missing)), [{ id: 1, location }]).get(1);

describe('recomp check needs', () => {
  it('leaves out checks already in logic', () => {
    expect(needsOf('North Clock Town Tree HP', [], { 'Keaton Mask': 1 })).toBeUndefined();
  });

  it('lists each item still out there that unlocks a check alone', () => {
    expect(needsOf('Keaton Quiz', [], { 'Keaton Mask': 1, 'Blue Rupee': 3 })).toEqual({
      kind: 'anyOf',
      items: [{ name: 'Keaton Mask', count: 1 }]
    });

    // With the Deku Mask, a bottle, a bow, or the Pictograph Box each open the way to Woodfall.
    const needs = needsOf('Woodfall Entrance Chest', ['Deku Mask'], {
      Bottle: 1,
      'Progressive Bow': 1,
      'Pictograph Box': 1,
      'Keaton Mask': 1
    });
    expect(needs?.kind).toBe('anyOf');
    expect(needs?.kind === 'anyOf' && needs.items.map((item) => item.name).sort()).toEqual([
      'Bottle',
      'Pictograph Box',
      'Progressive Bow'
    ]);
  });

  it('finds the items a check needs together, and the fewest of each', () => {
    const needs = needsOf('Woodfall Entrance Chest', [], {
      'Deku Mask': 1,
      Bottle: 2,
      'Blue Rupee': 5,
      'Keaton Mask': 1
    });

    expect(needs?.kind).toBe('allOf');
    expect(
      needs?.kind === 'allOf' && [...needs.items].sort((a, b) => a.name.localeCompare(b.name))
    ).toEqual([
      { name: 'Bottle', count: 1 },
      { name: 'Deku Mask', count: 1 }
    ]);
  });

  it('cuts counted items down to the number the rule asks for', () => {
    expect(
      needsOf('Swamp Spider House Reward', ['Deku Mask', 'Bottle'], { 'Swamp Skulltula Token': 10 })
    ).toEqual({ kind: 'allOf', items: [{ name: 'Swamp Skulltula Token', count: 5 }] });

    // Tokens already found count toward the rule.
    expect(
      needsOf('Swamp Spider House Reward', ['Deku Mask', 'Bottle', 'Swamp Skulltula Token'], {
        'Swamp Skulltula Token': 10
      })
    ).toEqual({ kind: 'allOf', items: [{ name: 'Swamp Skulltula Token', count: 4 }] });
  });

  it('marks a check no item still out there can reach as unreachable', () => {
    expect(needsOf('Keaton Quiz', [], { 'Blue Rupee': 3 })).toEqual({ kind: 'unreachable' });
  });
});
