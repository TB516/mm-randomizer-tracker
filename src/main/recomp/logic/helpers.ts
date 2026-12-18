import type { ItemName } from './generated/items';
import type { LocationName } from './generated/locations';
import type { RegionName } from './generated/regions';
import type { LogicSettings } from './settings';

/**
 * What the rules read, in place of Archipelago's `CollectionState`: `state.has`, `state.can_reach`
 * for regions and locations, the settings, and the helpers at the top of the apworld's
 * `NormalRules.py`, each under its name in camel case. Converted rules read the same as the
 * original, without the `state` and `player` arguments every call passes along.
 */
export type LogicState = {
  readonly settings: LogicSettings;
  readonly has: (item: ItemName, count?: number) => boolean;
  readonly canReach: (region: RegionName) => boolean;
  readonly canReachLocation: (location: LocationName) => boolean;

  readonly canPlaySong: (song: ItemName) => boolean;
  readonly canGetMagicBeans: () => boolean;
  readonly hasBombchus: () => boolean;
  readonly hasExplosives: () => boolean;
  readonly hasHardProjectiles: () => boolean;
  readonly hasProjectiles: () => boolean;
  readonly canSmackHard: () => boolean;
  readonly canSmack: () => boolean;
  readonly canReachStonetower: () => boolean;
  readonly canClearWoodfall: () => boolean;
  readonly canClearSnowhead: () => boolean;
  readonly canClearGreatbay: () => boolean;
  readonly canClearStonetower: () => boolean;
  readonly hasPaper: () => boolean;
  readonly canGetCowMilk: () => boolean;
  readonly hasBottle: (needCount?: number) => boolean;
  readonly canPlantBeans: () => boolean;
  readonly canUsePowderKeg: () => boolean;
  readonly canUseMagicArrow: (item: ItemName) => boolean;
  readonly canUseFireArrows: () => boolean;
  readonly canUseIceArrows: () => boolean;
  readonly canUseLightArrows: () => boolean;
  readonly hasGildedSword: () => boolean;
  readonly hasMirrorShield: () => boolean;
  readonly canUseLens: () => boolean;
  readonly canBringToPlayer: () => boolean;
  readonly canReachScarecrow: () => boolean;
  readonly canReachSeahorse: () => boolean;
  readonly canAffordPrice: (price: number) => boolean;
  readonly canPurchase: (priceIndex: number) => boolean;
  readonly hasEnoughRemains: (needCount: number) => boolean;
};

/** A rule for an exit or a location, as `scripts/convert-ap-logic.mts` writes it. */
export type Rule = (state: LogicState) => boolean;

/**
 * The wallet a price needs: `can_afford_price` and `can_purchase` in `NormalRules.py`.
 *
 * @param has - Reads the items found.
 * @param price - The price in rupees.
 * @returns Whether a wallet that holds it has been found.
 */
const canAfford = (has: LogicState['has'], price: number) => {
  if (price > 200) return has('Progressive Wallet', 2);
  if (price > 99) return has('Progressive Wallet');

  return true;
};

/**
 * Builds what the rules read. Ported by hand from the apworld's `NormalRules.py` (0.9.5a), so
 * check its helpers again when the apworld updates.
 *
 * @param settings - The seed's settings.
 * @param count - How many of an item have been found.
 * @param canReach - Whether the search has reached a region yet.
 * @param canReachLocation - Whether the search has found a location in logic yet.
 * @returns The state rules read.
 */
export const createLogicState = (
  settings: LogicSettings,
  count: (item: ItemName) => number,
  canReach: (region: RegionName) => boolean,
  canReachLocation: (location: LocationName) => boolean
): LogicState => {
  const has = (item: ItemName, needed = 1) => count(item) >= needed;

  const canPlaySong = (song: ItemName) => has(song) && has('Ocarina of Time');
  const canUseMagicArrow = (item: ItemName) =>
    has(item) && has('Progressive Bow') && has('Progressive Magic');
  const canUseLightArrows = () => canUseMagicArrow('Light Arrow');
  const canUseIceArrows = () => canUseMagicArrow('Ice Arrow');
  const canUseLens = () => has('Lens of Truth') && has('Progressive Magic');
  const canUsePowderKeg = () => has('Powder Keg') && has('Goron Mask');
  const hasBombchus = () => has('Progressive Bombchu Bag');
  const hasExplosives = () => has('Progressive Bomb Bag') || hasBombchus() || has('Blast Mask');
  const hasHardProjectiles = () => has('Progressive Bow') || has('Zora Mask') || has('Hookshot');
  const canSmackHard = () =>
    has('Progressive Sword') ||
    has("Fierce Deity's Mask") ||
    has('Great Fairy Sword') ||
    has('Goron Mask') ||
    has('Zora Mask');

  // Two empty bottles at most count, plus each bottle found full.
  const hasBottle = (needCount = 1) => {
    let bottles = Math.min(count('Bottle'), 2);
    if (has('Bottle of Milk')) bottles += 1;
    if (has('Bottle of Chateau Romani')) bottles += 1;
    if (has('Bottle of Red Potion')) bottles += 1;

    return bottles >= needCount;
  };

  const canGetMagicBeans = () => has('Magic Bean') && has('Deku Mask') && canReach('Deku Palace');
  const canPlantBeans = () => canGetMagicBeans() && (hasBottle() || canPlaySong('Song of Storms'));

  const canGetCowMilk = () =>
    hasBottle() &&
    canPlaySong("Epona's Song") &&
    (hasExplosives() ||
      canUsePowderKeg() ||
      has('Hookshot') ||
      (has('Gibdo Mask') &&
        hasBottle() &&
        canPlantBeans() &&
        canReachLocation('Twin Islands Hot Water Grotto Chest')) ||
      (canUseLightArrows() &&
        (canReachLocation('Twin Islands Hot Water Grotto Chest') ||
          (has('Goron Mask') && canUseLens()) ||
          canReachLocation('Ikana Well Invisible Chest'))));

  return {
    settings,
    has,
    canReach,
    canReachLocation,
    canPlaySong,
    canGetMagicBeans,
    hasBombchus,
    hasExplosives,
    hasHardProjectiles,
    hasProjectiles: () => (has('Deku Mask') && has('Progressive Magic')) || hasHardProjectiles(),
    canSmackHard,
    canSmack: () => canSmackHard() || has('Deku Mask'),
    canReachStonetower: () =>
      canUseIceArrows() &&
      canPlaySong('Elegy of Emptiness') &&
      has('Goron Mask') &&
      has('Zora Mask'),
    canClearWoodfall: () => canReachLocation("Woodfall Temple Odolwa's Remains"),
    canClearSnowhead: () => canReachLocation("Snowhead Temple Goht's Remains"),
    canClearGreatbay: () => canReachLocation("Great Bay Temple Gyorg's Remains"),
    canClearStonetower: () => canReachLocation("Stone Tower Temple Inverted Twinmold's Remains"),
    hasPaper: () =>
      has('Land Title Deed') ||
      has('Swamp Title Deed') ||
      has('Mountain Title Deed') ||
      has('Ocean Title Deed') ||
      has('Letter to Kafei') ||
      has('Priority Mail'),
    canGetCowMilk,
    hasBottle,
    canPlantBeans,
    canUsePowderKeg,
    canUseMagicArrow,
    canUseFireArrows: () => canUseMagicArrow('Fire Arrow'),
    canUseIceArrows,
    canUseLightArrows,
    hasGildedSword: () => has('Progressive Sword', 3),
    hasMirrorShield: () => has('Progressive Shield', 2),
    canUseLens,
    canBringToPlayer: () => has('Hookshot') || has('Zora Mask'),
    canReachScarecrow: () => canReach('Astral Observatory') || canReach('Trading Post'),
    canReachSeahorse: () =>
      canReach("Fisherman's House") &&
      has('Zora Mask') &&
      has('Pictograph Box') &&
      (has('Hookshot') || has('Goron Mask')),
    canAffordPrice: (price) => canAfford(has, price),
    // Shop slots are only locations with Shopsanity, which is when the slot data has prices.
    canPurchase: (priceIndex) => canAfford(has, settings.shopPrices[priceIndex] ?? 0),
    hasEnoughRemains: (needCount) => {
      const remains = [
        "Odolwa's Remains",
        "Goht's Remains",
        "Gyorg's Remains",
        "Twinmold's Remains"
      ] satisfies ReadonlyArray<ItemName>;
      return remains.filter((item) => has(item)).length >= needCount;
    }
  };
};
