import { describe, expect, it } from 'vitest';

import type { ZoneId } from '../../shared/zones';
import { evaluateLogic } from './logic/engine';
import type { LocationName } from './logic/generated/locations';
import { locations } from './logic/generated/locations';
import type { LogicSettings } from './logic/settings';
import { displayNameOf, placeInZones } from './zones';

const placementsOf = (name: LocationName) => {
  const location = locations.find((location) => location.name === name);
  if (!location) throw new Error(`No location ${name}`);

  return placeInZones(location);
};

describe('placeInZones', () => {
  it('sorts every apworld location into a zone', () => {
    const unsorted = locations.filter((location) =>
      placeInZones(location).some(({ zone }) => zone === 'other')
    );
    expect(unsorted.map((location) => location.name)).toEqual([]);
  });

  it.each<[LocationName, ZoneId]>([
    ["Link's Inventory (Kokiri Sword)", 'southClockTown'],
    ['Stone Tower Great Fairy Reward', 'ikanaCanyon'],
    ['Stone Tower Inverted Left Chest', 'stoneTower']
  ])('places %s in %s', (name, zone) => {
    expect(placementsOf(name)).toEqual([{ zone, countedElsewhere: false }]);
  });

  it('matches each Tingle map apworld rule as the union of its two per-spot rules', () => {
    const tingleLocations = locations.filter((location) => location.name.startsWith('Tingle '));
    const settings: LogicSettings = {
      moonRemainsRequired: 4,
      majoraRemainsRequired: 4,
      requiredSkullTokens: 30,
      requiredStrayFairies: 15,
      remainsAllowBossWarps: false,
      shopPrices: [],
      skullsanity: 1
    };
    const seed = { settings, locations: new Set(tingleLocations.map(({ name }) => name)) };
    const itemSets: ReadonlyArray<ReadonlyArray<string>> = [
      [],
      ['Deku Mask', 'Progressive Magic'],
      ['Progressive Bow'],
      ['Progressive Bow', 'Ocarina of Time', "Epona's Song"],
      ['Progressive Bow', 'Ocarina of Time', "Epona's Song", 'Garo Mask', 'Hookshot'],
      [
        'Progressive Bow',
        'Progressive Magic',
        'Ice Arrow',
        'Ocarina of Time',
        "Epona's Song",
        'Garo Mask',
        'Hookshot'
      ],
      ['Progressive Bow', 'Ocarina of Time', 'Sonata of Awakening', 'Deku Mask']
    ];

    for (const items of itemSets) {
      const { inLogic, state } = evaluateLogic(seed, items);
      for (const location of tingleLocations) {
        const anySpotPasses = placeInZones(location).some(({ rule }) => Boolean(rule?.(state)));
        expect(anySpotPasses, `${location.name} with [${items.join(', ')}]`).toBe(
          inLogic.has(location.name)
        );
      }
    }
  });

  it('folds the inverted temple into Stone Tower Temple and keeps Inverted in its names', () => {
    const inverted = locations.filter(
      (location) => location.region === 'Stone Tower Temple (Inverted)'
    );
    expect(inverted.length).toBeGreaterThan(0);
    expect(new Set(inverted.flatMap(placeInZones).map(({ zone }) => zone))).toEqual(
      new Set(['stoneTowerTemple'])
    );
    for (const location of inverted) {
      expect(displayNameOf(location.name, 'stoneTowerTemple')).toMatch(/^Inverted /);
    }
  });
});

describe('displayNameOf', () => {
  it('gives every apworld location a non-empty, unique display name within its zone', () => {
    expect(locations).toHaveLength(420);

    const seenByZone = new Map<ZoneId, Set<string>>();
    for (const location of locations) {
      for (const { zone } of placeInZones(location)) {
        const display = displayNameOf(location.name, zone);
        expect(display.trim(), `${location.name} in ${zone}`).toBe(display);
        expect(display.length, `${location.name} in ${zone}`).toBeGreaterThan(0);

        const seen = seenByZone.get(zone) ?? new Set<string>();
        expect(seen.has(display), `duplicate "${display}" in ${zone}`).toBe(false);
        seen.add(display);
        seenByZone.set(zone, seen);
      }
    }
  });
});
