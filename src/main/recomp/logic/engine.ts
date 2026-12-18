import { type LocationName, locations } from './generated/locations';
import { type RegionName, regions } from './generated/regions';
import { createLogicState, type LogicState, type Rule } from './helpers';
import type { LogicSettings } from './settings';

/** A region from the apworld's logic, as `scripts/convert-ap-logic.mts` writes it. */
export type Region = {
  readonly name: RegionName;
  readonly exits: ReadonlyArray<{ readonly to: RegionName; readonly rule: Rule }>;
};

/** A location from the apworld's logic, as `scripts/convert-ap-logic.mts` writes it. */
export type Location = {
  readonly name: LocationName;
  readonly region: RegionName;
  /** Its Archipelago ID, or null for the `Victory` event. */
  readonly id: number | null;
  readonly rule: Rule;
};

/** What logic needs from a seed. */
export type LogicSeed = {
  readonly settings: LogicSettings;
  /** The names of the seed's locations. Its settings decide which of the apworld's it has. */
  readonly locations: ReadonlySet<string>;
};

/**
 * The event that holds `Victory`, the completion condition `set_rules` sets. It has no ID, so it's
 * never in a seed's locations, but it's always in logic once Majora can be beaten.
 */
export const victoryLocation = 'Defeat Majora' satisfies LocationName;

/** The two rewards `set_rules` leaves without a rule when Skullsanity leaves the houses out. */
const spiderHouseRewards = new Set<LocationName>([
  'Swamp Spider House Reward',
  'Ocean Spider House Reward'
]);

const regionsByName = new Map(regions.map((region) => [region.name, region]));

/** The fixed-point result of sweeping a seed's logic: reached locations and the final state. */
export type LogicResult = {
  readonly inLogic: ReadonlySet<string>;
  readonly state: LogicState;
};

/**
 * Sweeps a seed's logic the way Archipelago does: from `Menu`, follow exits whose rules pass, and
 * find locations whose region is reached and whose rule passes, until nothing new opens up. Rules
 * can ask whether a region or location is reached, so each pass goes over everything again. Logic
 * only follows the rules, so it's the same for both logic difficulties.
 *
 * @param seed - What logic needs from the seed.
 * @param items - Every item to count as found, by name: the starting items, the items at checked
 *   locations, and any to see what they would open. Names logic doesn't use are ignored.
 * @returns The reached location names (including the seed's victory) and the converged state.
 */
export const evaluateLogic = (seed: LogicSeed, items: Iterable<string>): LogicResult => {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);

  const reached = new Set<RegionName>(['Menu']);
  const inLogic = new Set<string>();
  const state = createLogicState(
    seed.settings,
    (item) => counts.get(item) ?? 0,
    (region) => reached.has(region),
    (location) => inLogic.has(location)
  );

  const ignoreSpiderHouseRewards = seed.settings.skullsanity === 2;
  const candidates = locations.filter(
    ({ name }) => name === victoryLocation || seed.locations.has(name)
  );

  /**
   * Takes every exit out of a reached region whose rule passes.
   *
   * @returns Whether a new region was reached.
   */
  const followExits = () => {
    let opened = false;

    // The set grows while it's walked, so newly reached regions get visited in this same pass.
    for (const name of reached) {
      for (const { to, rule } of regionsByName.get(name)?.exits ?? []) {
        if (reached.has(to) || !rule(state)) continue;
        reached.add(to);
        opened = true;
      }
    }

    return opened;
  };

  /**
   * Finds every location in a reached region whose rule passes.
   *
   * @returns Whether a new location came into logic.
   */
  const findLocations = () => {
    let found = false;

    for (const { name, region, rule } of candidates) {
      if (inLogic.has(name) || !reached.has(region)) continue;
      if (!(ignoreSpiderHouseRewards && spiderHouseRewards.has(name)) && !rule(state)) continue;

      inLogic.add(name);
      found = true;
    }

    return found;
  };

  let changed = true;
  while (changed) {
    const opened = followExits();
    changed = findLocations() || opened;
  }

  return { inLogic, state };
};

/**
 * Finds every location in logic for a seed with the given items.
 *
 * @param seed - What logic needs from the seed.
 * @param items - Every item to count as found, by name.
 * @returns The names of every location in logic, including the seed's victory.
 */
export const findLocationsInLogic = (seed: LogicSeed, items: Iterable<string>) =>
  evaluateLogic(seed, items).inLogic;
