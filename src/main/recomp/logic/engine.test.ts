import { describe, expect, it } from 'vitest';

import { findLocationsInLogic, type LogicSeed } from './engine';
import type { ItemName } from './generated/items';
import { locations } from './generated/locations';
import { createLogicState } from './helpers';
import type { LogicSettings } from './settings';

const settings: LogicSettings = {
  moonRemainsRequired: 4,
  majoraRemainsRequired: 4,
  requiredSkullTokens: 30,
  requiredStrayFairies: 15,
  remainsAllowBossWarps: false,
  shopPrices: [],
  skullsanity: 1
};

const seedWith = (changes: Partial<LogicSettings> = {}): LogicSeed => ({
  settings: { ...settings, ...changes },
  locations: new Set(locations.map((location) => location.name))
});

const inLogic = (location: string, items: ReadonlyArray<ItemName>, seed = seedWith()) =>
  findLocationsInLogic(seed, items).has(location);

/**
 * Builds the state rules read from a list of items, with nothing reached.
 *
 * @param items - The items found.
 * @param changes - Settings that differ from the defaults.
 * @returns The state.
 */
const stateWith = (items: ReadonlyArray<ItemName>, changes: Partial<LogicSettings> = {}) =>
  createLogicState(
    { ...settings, ...changes },
    (item) => items.filter((found) => found === item).length,
    () => false,
    () => false
  );

/** What reaching Odolwa needs, apart from the boss key or warp. */
const toOdolwa: ReadonlyArray<ItemName> = [
  'Deku Mask',
  'Bottle',
  'Ocarina of Time',
  'Sonata of Awakening',
  'Progressive Bow'
];

describe('recomp logic engine', () => {
  it('reaches a location only through the exits that lead to its region', () => {
    expect(inLogic('North Clock Town Tree HP', [])).toBe(true);

    // Woodfall is past the swamp's Deku Palace exit, which needs a bottle with the Deku Mask.
    expect(inLogic('Woodfall Entrance Chest', ['Deku Mask'])).toBe(false);
    expect(inLogic('Woodfall Entrance Chest', ['Deku Mask', 'Bottle'])).toBe(true);
  });

  it('only finds locations the seed has', () => {
    const seed = { ...seedWith(), locations: new Set(['North Clock Town Tree HP']) };

    expect(inLogic('Keaton Quiz', ['Keaton Mask'], seed)).toBe(false);
    expect(inLogic('North Clock Town Tree HP', [], seed)).toBe(true);
  });

  it('follows rules that ask whether another location is reached', () => {
    // The boat archery needs Woodfall cleared, which is reaching Odolwa's Remains.
    expect(inLogic('Southern Swamp Boat Archery', toOdolwa)).toBe(false);
    expect(inLogic('Southern Swamp Boat Archery', [...toOdolwa, 'Boss Key (Woodfall)'])).toBe(true);
  });

  it("lets remains open their boss's warp only with the setting", () => {
    const items: ReadonlyArray<ItemName> = [...toOdolwa, "Odolwa's Remains"];

    expect(inLogic("Woodfall Temple Odolwa's Remains", items)).toBe(false);
    expect(
      inLogic("Woodfall Temple Odolwa's Remains", items, seedWith({ remainsAllowBossWarps: true }))
    ).toBe(true);
  });

  it('counts at most two empty bottles, plus each bottle found full', () => {
    expect(stateWith(['Bottle', 'Bottle', 'Bottle']).hasBottle(2)).toBe(true);
    expect(stateWith(['Bottle', 'Bottle', 'Bottle']).hasBottle(3)).toBe(false);
    expect(stateWith(['Bottle', 'Bottle', 'Bottle of Milk']).hasBottle(3)).toBe(true);
  });

  it('counts each boss remains once', () => {
    expect(stateWith(["Odolwa's Remains", "Goht's Remains"]).hasEnoughRemains(2)).toBe(true);
    expect(stateWith(["Odolwa's Remains", "Odolwa's Remains"]).hasEnoughRemains(2)).toBe(false);
  });

  it('needs the wallet that holds a price', () => {
    expect(stateWith([]).canAffordPrice(99)).toBe(true);
    expect(stateWith([]).canAffordPrice(100)).toBe(false);
    expect(stateWith(['Progressive Wallet']).canAffordPrice(200)).toBe(true);
    expect(stateWith(['Progressive Wallet']).canAffordPrice(201)).toBe(false);
    expect(stateWith(['Progressive Wallet', 'Progressive Wallet']).canAffordPrice(500)).toBe(true);

    expect(stateWith([], { shopPrices: [20, 150] }).canPurchase(0)).toBe(true);
    expect(stateWith([], { shopPrices: [20, 150] }).canPurchase(1)).toBe(false);
  });

  it('leaves the Spider House rewards without a rule when Skullsanity leaves the houses out', () => {
    const items: ReadonlyArray<ItemName> = ['Deku Mask', 'Bottle'];

    expect(inLogic('Swamp Spider House Reward', items)).toBe(false);
    expect(inLogic('Swamp Spider House Reward', items, seedWith({ skullsanity: 2 }))).toBe(true);
  });
});
