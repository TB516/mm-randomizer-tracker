import { evaluateLogic, type LogicResult, type LogicSeed } from './engine';
import { items } from './generated/items';
import type { Rule } from './helpers';

/** A check to work out the needs of, by its location and an optional per-spot rule override. */
type NeedsQuery = {
  readonly id: number;
  readonly location: string;
  readonly rule?: Rule;
};

/** Items by their name in the apworld, with how many. */
type ItemCounts = ReadonlyMap<string, number>;

/** An item a check needs, by its name in the apworld. */
export type NeededItem = {
  readonly name: string;
  /** How many are needed, such as Skulltula tokens. Always 1 for an item that works alone. */
  readonly count: number;
};

/** What a check out of logic needs, the same kinds as the page's `CheckNeeds`. */
export type CheckNeeds =
  /** Each of these brings the check into logic alone. */
  | { readonly kind: 'anyOf'; readonly items: ReadonlyArray<NeededItem> }
  /** No single item does, but these together do. There can be other ways too. */
  | { readonly kind: 'allOf'; readonly items: ReadonlyArray<NeededItem> }
  /** Logic can't reach the check even with every item still out there. */
  | { readonly kind: 'unreachable' };

const itemOrder = new Map<string, number>(items.map(({ name }, index) => [name, index]));

/**
 * Lists items in `Items.py`'s order, after any other names.
 *
 * @param counts - How many of each item.
 * @returns The items.
 */
const toNeededItems = (counts: ItemCounts) =>
  [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => (itemOrder.get(a.name) ?? -1) - (itemOrder.get(b.name) ?? -1));

const expand = (counts: ItemCounts) =>
  [...counts].flatMap(([item, count]) => Array.from({ length: count }, () => item));

const isInLogic = (result: LogicResult, check: NeedsQuery) =>
  check.rule ? check.rule(result.state) : result.inLogic.has(check.location);

/**
 * Finds one set of items that reaches a check. Starting from everything, it drops items in halves
 * while the rest still works, so the few items a check needs are found without trying every item
 * alone. Then each item that's kept is cut down to the fewest that still work. No rule gets harder
 * with more items (none has a `not`), so both steps can search by halves.
 *
 * @param seed - What logic needs from the seed.
 * @param found - Every item found so far.
 * @param everything - Every item still out there, which together reach the check.
 * @param check - The check.
 * @returns How many of each item the set has.
 */
const trimNeeded = (
  seed: LogicSeed,
  found: ReadonlyArray<string>,
  everything: ItemCounts,
  check: NeedsQuery
) => {
  const needed = new Map(everything);
  const works = () => isInLogic(evaluateLogic(seed, [...found, ...expand(needed)]), check);

  const dropUnneeded = (group: ReadonlyArray<string>) => {
    for (const item of group) needed.delete(item);
    if (works()) return;

    for (const item of group) needed.set(item, everything.get(item) ?? 0);
    if (group.length === 1) return;

    const half = Math.ceil(group.length / 2);
    dropUnneeded(group.slice(0, half));
    dropUnneeded(group.slice(half));
  };
  dropUnneeded([...everything.keys()]);

  for (const [item, count] of needed) {
    let fewest = 1;
    let most = count;
    while (fewest < most) {
      const middle = Math.floor((fewest + most) / 2);
      needed.set(item, middle);
      if (works()) most = middle;
      else fewest = middle + 1;
    }
    needed.set(item, fewest);
  }

  return needed;
};

/**
 * Works out which items would bring checks into logic. Only items still out there count, so it
 * never suggests an item the player can't get: solo passes the items at the seed's unchecked
 * locations, and multiworld each item's total less what's been received.
 *
 * @param seed - What logic needs from the seed.
 * @param found - Every item found so far, by name: the starting items and the items received.
 * @param missing - How many of each item are still out there, by name.
 * @param checks - The checks to work out.
 * @returns Each check out of logic by its ID: the items that each unlock it alone, or, when no
 *   single item does, one set of items that does it together. Checks in logic are left out.
 */
export const findChecksNeeds = (
  seed: LogicSeed,
  found: ReadonlyArray<string>,
  missing: ItemCounts,
  checks: ReadonlyArray<NeedsQuery>
) => {
  const now = evaluateLogic(seed, found);
  const blocked = checks.filter((check) => !isInLogic(now, check));
  const needs = new Map<number, CheckNeeds>();
  if (blocked.length === 0) return needs;

  const outThere = new Map([...missing].filter(([, count]) => count > 0));

  // One search per item answers every check at once.
  const singles = new Map<number, Map<string, number>>();
  for (const item of outThere.keys()) {
    const result = evaluateLogic(seed, [...found, item]);
    for (const check of blocked) {
      if (!isInLogic(result, check)) continue;
      singles.set(check.id, (singles.get(check.id) ?? new Map()).set(item, 1));
    }
  }

  const withEverything = evaluateLogic(seed, [...found, ...expand(outThere)]);

  for (const check of blocked) {
    const single = singles.get(check.id);
    if (single) {
      needs.set(check.id, { kind: 'anyOf', items: toNeededItems(single) });
      continue;
    }

    if (!isInLogic(withEverything, check)) {
      needs.set(check.id, { kind: 'unreachable' });
      continue;
    }

    needs.set(check.id, {
      kind: 'allOf',
      items: toNeededItems(trimNeeded(seed, found, outThere, check))
    });
  }

  return needs;
};
