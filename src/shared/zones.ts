import type { Temple } from './items';

/** The big areas of Termina, in the order the list view shows them. */
export const regions = [
  'Clock Town',
  'Termina Field',
  'Southern Swamp',
  'Snowhead',
  'Great Bay',
  'Ikana',
  'The Moon',
  'Other'
] as const;

export type Region = (typeof regions)[number];

/**
 * The places checks belong to, in the order they're listed within their region. Each game sorts
 * its checks into these: MM3D in `mm3d/seed/place-in-zone.ts`, recomp in `recomp/zones.ts`.
 */
export const zones = [
  { id: 'southClockTown', name: 'South Clock Town', region: 'Clock Town' },
  { id: 'northClockTown', name: 'North Clock Town', region: 'Clock Town' },
  { id: 'eastClockTown', name: 'East Clock Town', region: 'Clock Town' },
  { id: 'westClockTown', name: 'West Clock Town', region: 'Clock Town' },
  { id: 'laundryPool', name: 'Laundry Pool', region: 'Clock Town' },
  { id: 'stockPotInn', name: 'Stock Pot Inn', region: 'Clock Town' },

  { id: 'terminaField', name: 'Termina Field', region: 'Termina Field' },
  { id: 'milkRoad', name: 'Milk Road', region: 'Termina Field' },
  { id: 'romaniRanch', name: 'Romani Ranch', region: 'Termina Field' },

  { id: 'roadToSouthernSwamp', name: 'Road to Southern Swamp', region: 'Southern Swamp' },
  { id: 'southernSwamp', name: 'Southern Swamp', region: 'Southern Swamp' },
  { id: 'swampSpiderHouse', name: 'Swamp Spider House', region: 'Southern Swamp' },
  { id: 'dekuPalace', name: 'Deku Palace', region: 'Southern Swamp' },
  { id: 'woodfall', name: 'Woodfall', region: 'Southern Swamp' },
  { id: 'woodfallTemple', name: 'Woodfall Temple', region: 'Southern Swamp', temple: 'Woodfall' },

  { id: 'mountainVillage', name: 'Mountain Village', region: 'Snowhead' },
  { id: 'twinIslands', name: 'Twin Islands', region: 'Snowhead' },
  { id: 'goronVillage', name: 'Goron Village', region: 'Snowhead' },
  { id: 'roadToSnowhead', name: 'Road to Snowhead', region: 'Snowhead' },
  { id: 'snowhead', name: 'Snowhead', region: 'Snowhead' },
  { id: 'snowheadTemple', name: 'Snowhead Temple', region: 'Snowhead', temple: 'Snowhead' },

  { id: 'greatBayCoast', name: 'Great Bay Coast', region: 'Great Bay' },
  { id: 'oceanSpiderHouse', name: 'Ocean Spider House', region: 'Great Bay' },
  { id: 'pinnacleRock', name: 'Pinnacle Rock', region: 'Great Bay' },
  { id: 'piratesFortress', name: "Pirates' Fortress", region: 'Great Bay' },
  { id: 'zoraCape', name: 'Zora Cape', region: 'Great Bay' },
  { id: 'zoraHall', name: 'Zora Hall', region: 'Great Bay' },
  { id: 'greatBayTemple', name: 'Great Bay Temple', region: 'Great Bay', temple: 'GreatBay' },

  { id: 'roadToIkana', name: 'Road to Ikana', region: 'Ikana' },
  { id: 'ikanaGraveyard', name: 'Ikana Graveyard', region: 'Ikana' },
  { id: 'ikanaCanyon', name: 'Ikana Canyon', region: 'Ikana' },
  { id: 'beneathTheWell', name: 'Beneath the Well', region: 'Ikana' },
  { id: 'ikanaCastle', name: 'Ikana Castle', region: 'Ikana' },
  { id: 'secretShrine', name: 'Secret Shrine', region: 'Ikana' },
  { id: 'stoneTower', name: 'Stone Tower', region: 'Ikana' },
  { id: 'stoneTowerTemple', name: 'Stone Tower Temple', region: 'Ikana', temple: 'StoneTower' },

  { id: 'moon', name: 'The Moon', region: 'The Moon' },

  // Any check neither game's placement can sort, such as one added by a newer randomizer version.
  { id: 'other', name: 'Other', region: 'Other' }
] as const satisfies ReadonlyArray<{
  readonly id: string;
  readonly name: string;
  readonly region: Region;
  /** Which temple's keys, fairies, and dungeon items the zone shows. */
  readonly temple?: Temple;
}>;

export type Zone = (typeof zones)[number];
export type ZoneId = Zone['id'];
