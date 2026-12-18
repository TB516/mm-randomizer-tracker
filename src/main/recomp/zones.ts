import type { ZoneId } from '../../shared/zones';
import type { Location } from './logic/engine';
import type { LocationName } from './logic/generated/locations';
import type { RegionName } from './logic/generated/regions';
import type { Rule } from './logic/helpers';

/** Zones where Tingle sells maps. */
type TingleZone =
  | 'northClockTown'
  | 'roadToSouthernSwamp'
  | 'twinIslands'
  | 'milkRoad'
  | 'greatBayCoast'
  | 'ikanaCanyon';

/** Every Tingle map purchase location in the apworld. */
type TingleMapLocation = Extract<LocationName, `Tingle ${string}`>;

/**
 * Where an apworld location is placed on the map: one zone for most checks, or both zones where
 * Tingle sells a map (primary first, `countedElsewhere` second), with each Tingle spot's own rule.
 */
export type ZonePlacement = {
  readonly zone: ZoneId;
  readonly countedElsewhere: boolean;
  /** Per-spot logic for locations placed in multiple zones; undefined uses the apworld rule. */
  readonly rule?: Rule;
};

/**
 * Each Tingle map appears in both zones where Tingle sells it: the first copy is counted toward
 * the overall total and the second has `countedElsewhere: true`, matching MM3D.
 */
const tingleMapZones: Record<TingleMapLocation, readonly [TingleZone, TingleZone]> = {
  'Tingle Clock Town Map Purchase': ['northClockTown', 'ikanaCanyon'],
  'Tingle Woodfall Map Purchase': ['northClockTown', 'roadToSouthernSwamp'],
  'Tingle Snowhead Map Purchase': ['roadToSouthernSwamp', 'twinIslands'],
  'Tingle Romani Ranch Map Purchase': ['twinIslands', 'milkRoad'],
  'Tingle Great Bay Map Purchase': ['milkRoad', 'greatBayCoast'],
  'Tingle Stone Tower Map Purchase': ['greatBayCoast', 'ikanaCanyon']
};

const tingleMapZonesByName: ReadonlyMap<string, readonly [TingleZone, TingleZone]> = new Map(
  Object.entries(tingleMapZones)
);

/**
 * Per-spot logic for each of Tingle's six spots, matching the two branches of each Tingle map's
 * rule in `logic/generated/locations.ts`.
 */
const tingleSpotRules: Record<TingleZone, Rule> = {
  northClockTown: (state) => state.hasProjectiles() && state.canReach('Clock Town'),
  roadToSouthernSwamp: (state) => state.hasProjectiles() && state.canReach('Southern Swamp'),
  twinIslands: (state) => state.hasProjectiles() && state.canReach('Twin Islands'),
  milkRoad: (state) => state.hasProjectiles() && state.canReach('Milk Road'),
  greatBayCoast: (state) => state.hasProjectiles() && state.canReach('Great Bay'),
  ikanaCanyon: (state) =>
    state.hasProjectiles() &&
    state.canReach('Ikana Canyon') &&
    state.canUseIceArrows() &&
    state.has('Hookshot')
};

/**
 * Locations whose name says their zone better than their region does, checked before the region.
 * The `Clock Town` region holds all of the town's checks, and the `Southern Swamp` region holds
 * the road to it. No prefix starts another, so the order doesn't matter.
 */
const namePrefixes: ReadonlyArray<{ readonly prefix: string; readonly zone: ZoneId }> = [
  // The Clock Tower's checks and the starting items are in South Clock Town, as in MM3D.
  { prefix: "Link's Inventory", zone: 'southClockTown' },
  { prefix: 'Clock Tower Happy Mask Salesman', zone: 'southClockTown' },
  { prefix: 'Before Clock Town', zone: 'southClockTown' },
  { prefix: 'Top of Clock Tower', zone: 'southClockTown' },
  { prefix: 'South Clock Town', zone: 'southClockTown' },
  { prefix: 'Clock Town Postbox', zone: 'southClockTown' },

  { prefix: 'North Clock Town', zone: 'northClockTown' },
  { prefix: 'Keaton Quiz', zone: 'northClockTown' },
  // The Bombers' game starts by the tree in North Clock Town.
  { prefix: 'Clock Town Hide-and-Seek', zone: 'northClockTown' },

  { prefix: 'East Clock Town', zone: 'eastClockTown' },
  { prefix: "Bomber's Hideout", zone: 'eastClockTown' },
  { prefix: 'Milk Bar', zone: 'eastClockTown' },

  { prefix: 'West Clock Town', zone: 'westClockTown' },
  { prefix: 'Clock Town Trading Post', zone: 'westClockTown' },
  { prefix: 'Clock Town Bomb Shop', zone: 'westClockTown' },
  { prefix: 'Curiosity Shop', zone: 'westClockTown' },

  { prefix: 'Laundry Pool', zone: 'laundryPool' },
  { prefix: 'Stock Pot Inn', zone: 'stockPotInn' },
  { prefix: 'Oath to Order', zone: 'moon' },

  { prefix: 'Road to Swamp', zone: 'roadToSouthernSwamp' },
  { prefix: 'Swamp Shooting Gallery', zone: 'roadToSouthernSwamp' },
  // The butler's race starts in the Deku Shrine, which the `Southern Swamp (Deku Palace)` region
  // holds.
  { prefix: 'Deku Palace', zone: 'dekuPalace' },
  // The apworld files Snowhead's Great Fairy under `Snowhead Temple`, though the fountain sits in
  // Snowhead outside the temple.
  { prefix: 'Snowhead Great Fairy', zone: 'snowhead' }
];

/**
 * Each logic region's zone, for locations no name prefix sorts. Regions with no locations are here
 * too, so a new apworld version that adds one fails the type check.
 */
const regionZones: Record<RegionName, ZoneId> = {
  // `Clock Town` is left to the name prefixes, so a new town check shows in Other rather than in
  // the wrong part of town.
  Menu: 'other',
  'Clock Town': 'other',
  'The Moon': 'moon',
  'Trading Post': 'westClockTown',
  "Bomber's Hideout": 'eastClockTown',
  'Astral Observatory': 'eastClockTown',
  'Astral Observatory (Outside)': 'eastClockTown',
  'Termina Field': 'terminaField',
  'Southern Swamp': 'southernSwamp',
  'Southern Swamp (Deku Palace)': 'southernSwamp',
  'Swamp Spider House': 'swampSpiderHouse',
  'Deku Palace': 'dekuPalace',
  Woodfall: 'woodfall',
  'Woodfall Temple': 'woodfallTemple',
  'Milk Road': 'milkRoad',
  'Gorman Brothers Track': 'milkRoad',
  'Romani Ranch': 'romaniRanch',
  'Path to Mountain Village': 'mountainVillage',
  'Mountain Village': 'mountainVillage',
  'Twin Islands': 'twinIslands',
  'Goron Village': 'goronVillage',
  'Goron Shrine': 'goronVillage',
  'Path to Snowhead': 'roadToSnowhead',
  Snowhead: 'snowhead',
  'Snowhead Temple': 'snowheadTemple',
  'Great Bay': 'greatBayCoast',
  'Ocean Spider House': 'oceanSpiderHouse',
  "Fisherman's House": 'greatBayCoast',
  "Pirates' Fortress": 'piratesFortress',
  "Pirates' Fortress Sewers": 'piratesFortress',
  "Pirates' Fortress (Interior)": 'piratesFortress',
  'Pinnacle Rock': 'pinnacleRock',
  'Zora Cape': 'zoraCape',
  'Zora Hall': 'zoraHall',
  'Great Bay Temple': 'greatBayTemple',
  'Road to Ikana': 'roadToIkana',
  'Ikana Graveyard': 'ikanaGraveyard',
  'Ikana Canyon': 'ikanaCanyon',
  'Secret Shrine': 'secretShrine',
  'Beneath the Well': 'beneathTheWell',
  'Ikana Castle': 'ikanaCastle',
  'Inside Ikana Castle': 'ikanaCastle',
  'Stone Tower': 'stoneTower',
  'Stone Tower Temple': 'stoneTowerTemple',
  'Stone Tower (Inverted)': 'stoneTower',
  'Stone Tower Temple (Inverted)': 'stoneTowerTemple'
};

/** Display names for apworld locations whose raw name is clearer with extra context. */
const displayNames: ReadonlyMap<string, string> = new Map<LocationName, string>([
  ['Great Bay Healing Zora', 'Healing Zora (Mikau)'],
  ['Laundry Pool Musician', 'Musician (Guru-Guru)'],
  ['Road to Ikana Invisible Soldier', 'Invisible Soldier (Shiro)'],
  ['East Clock Town Mayors Wife', "Mayor's Office Madame Aroma"],
  ["Bomber's Hideout Astral Observatory", "Astral Observatory (Moon's Tear)"],
  ['Deku Palace HP', 'Garden HP'],
  // The apworld misspells this one.
  ['Ocean Spider House Libary Painting #1 Token', 'Library Painting #1 Token']
]);

/**
 * Redundant leading zone prefixes stripped from apworld check names for display, since the zone
 * panel and route already show the zone heading. Checked per zone so shared prefixes like
 * `Stone Tower ` never strip names placed in another zone (e.g. `Stone Tower Great Fairy Reward`
 * in Ikana Canyon).
 */
const displayPrefixes: Record<ZoneId, ReadonlyArray<string>> = {
  southClockTown: ['South Clock Town ', 'Clock Town '],
  northClockTown: ['North Clock Town ', 'Clock Town '],
  eastClockTown: ['East Clock Town '],
  westClockTown: ['West Clock Town ', 'Clock Town '],
  laundryPool: ['Laundry Pool '],
  stockPotInn: ['Stock Pot Inn '],
  terminaField: ['Termina '],
  milkRoad: ['Milk Road '],
  romaniRanch: ['Romani Ranch '],
  roadToSouthernSwamp: ['Road to Swamp '],
  southernSwamp: ['Southern Swamp '],
  swampSpiderHouse: ['Swamp Spider House '],
  dekuPalace: ['Deku Palace '],
  woodfall: ['Woodfall '],
  woodfallTemple: ['Woodfall Temple '],
  mountainVillage: ['Mountain Village '],
  twinIslands: ['Twin Islands '],
  goronVillage: ['Goron Village '],
  roadToSnowhead: ['Path to Snowhead '],
  snowhead: ['Snowhead '],
  snowheadTemple: ['Snowhead Temple '],
  greatBayCoast: ['Great Bay '],
  oceanSpiderHouse: ['Ocean Spider House '],
  pinnacleRock: ['Pinnacle Rock '],
  piratesFortress: ["Pirates' Fortress "],
  zoraCape: ['Zora Cape '],
  zoraHall: ['Zora Hall '],
  greatBayTemple: ['Great Bay Temple '],
  roadToIkana: ['Road to Ikana '],
  ikanaGraveyard: ['Ikana Graveyard ', 'Graveyard '],
  ikanaCanyon: ['Ikana Canyon '],
  beneathTheWell: ['Ikana Well '],
  ikanaCastle: ['Ikana Castle '],
  secretShrine: ['Secret Shrine '],
  stoneTower: ['Stone Tower '],
  stoneTowerTemple: ['Stone Tower Temple '],
  moon: ['Moon '],
  other: []
};

/**
 * Formats an apworld location name for display inside its zone: applies any clarified label first,
 * otherwise strips a redundant leading zone prefix while keeping the full name if stripping would
 * leave it empty.
 *
 * @param name - The raw location name from the apworld.
 * @param zone - The zone the check is shown in.
 * @returns The display name for the check list and route.
 */
export const displayNameOf = (name: string, zone: ZoneId): string => {
  const custom = displayNames.get(name);
  if (custom) return custom;

  const prefix = displayPrefixes[zone].find((each) => name.startsWith(each));
  if (!prefix) return name;

  return name.slice(prefix.length).trim() || name;
};

/**
 * Sorts an apworld location into its zone(s): Tingle maps go in both zones where Tingle sells
 * them (primary first, `countedElsewhere` second) with per-spot rules; other locations go into one
 * zone by name prefix where one matches, otherwise by logic region.
 *
 * @param location - A location from the generated logic.
 * @returns One placement for regular checks, or two for Tingle maps.
 */
export const placeInZones = (
  location: Pick<Location, 'name' | 'region'>
): readonly [ZonePlacement, ...ZonePlacement[]] => {
  const tingleZones = tingleMapZonesByName.get(location.name);
  if (tingleZones) {
    return [
      { zone: tingleZones[0], countedElsewhere: false, rule: tingleSpotRules[tingleZones[0]] },
      { zone: tingleZones[1], countedElsewhere: true, rule: tingleSpotRules[tingleZones[1]] }
    ];
  }

  const zone =
    namePrefixes.find(({ prefix }) => location.name.startsWith(prefix))?.zone ??
    regionZones[location.region];
  return [{ zone, countedElsewhere: false }];
};
