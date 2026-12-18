<script lang="ts">
  import { untrack } from 'svelte';

  import type { CheckState } from '../../../shared/tracker-state';
  import { watchNeeds } from '../lib/check-needs.svelte';
  import { statusOf, type CheckStatus } from '../lib/checks';
  import { itemIcon } from '../lib/inventory-tiles';
  import { getRoute } from '../lib/route.svelte';
  import BookmarkIcon from './BookmarkIcon.svelte';
  import ItemIcon from './ItemIcon.svelte';
  import NeededItems from './NeededItems.svelte';

  let {
    checks,
    lit = null
  }: {
    checks: ReadonlyArray<CheckState>;
    /** A check to light up and scroll to, after clicking an inventory tile found there. */
    lit?: { id: number } | null;
  } = $props();

  /**
   * Scrolls a lit-up row into view, re-running whenever the same check is clicked again.
   *
   * @param row - The row.
   */
  const reveal = (row: HTMLElement) => {
    void lit;
    row.scrollIntoView({ block: 'nearest' });
  };

  const route = getRoute();

  /** The checks left, a card per state, in the order they're worth looking at. */
  const sections: ReadonlyArray<{ status: Exclude<CheckStatus, 'done'>; title: string }> = [
    { status: 'available', title: 'Available now' },
    { status: 'blocked', title: 'Out of logic' },
    { status: 'unknown', title: 'Unknown' }
  ];

  const byStatus = $derived(Map.groupBy(checks, statusOf));
  const done = $derived(byStatus.get('done') ?? []);

  const needs = watchNeeds(() => (byStatus.get('blocked') ?? []).map((check) => check.id));

  let open = $state(false);
  const zone = $derived(checks[0]?.zone);

  // Starts collapsed in each zone, unless every check there is done.
  $effect(() => {
    void zone;
    open = untrack(() => done.length > 0 && done.length === checks.length);
  });

  // Opens when an inventory tile points at a done check here, so it can scroll into view.
  $effect(() => {
    const id = lit?.id;
    if (id !== undefined && untrack(() => done.some((check) => check.id === id))) open = true;
  });
</script>

<div class="cards">
  {#each sections as { status, title } (status)}
    {@const list = byStatus.get(status) ?? []}
    {#if list.length > 0}
      <section class="card" aria-label={title}>
        <h3 class="head">
          <i class="dot {status}" aria-hidden="true"></i>
          {title}
          <span class="count">{list.length}</span>
        </h3>
        <ul>
          {#each list as check (check.id)}
            {@const shown = status === 'blocked' ? needs.current[check.id] : undefined}
            {@const number = route.numberOf(check.id)}
            <!-- A check left can be clicked anywhere on its row to bookmark it. The bookmark button
                 is the keyboard's way, and its clicks reach the row too. -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
            <li
              class={status}
              class:lit={check.id === lit?.id}
              onclick={() => route.toggle(check.id)}
              {@attach check.id === lit?.id ? reveal : undefined}
            >
              <span class="name">{check.name}</span>
              {#if shown}<NeededItems needs={shown} chip />{/if}

              <!-- Bookmarked checks show their place in the route, and the rest show the bookmark on
                   hover. -->
              <button
                class="mark"
                class:on={number}
                title={number ? 'Remove from route' : 'Add to route'}
                aria-label={number ? `Stop ${number} on the route. Remove it` : 'Add to route'}
              >
                <BookmarkIcon filled={Boolean(number)} />{number}
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/each}

  {#if done.length > 0}
    <section class="card done" aria-label="Completed">
      <h3>
        <button class="head" aria-expanded={open} onclick={() => (open = !open)}>
          <svg class="tick" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
          </svg>
          Completed
          <span class="count">{done.length}</span>
          <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg
          >
        </button>
      </h3>
      {#if open}
        <ul>
          {#each done as check (check.id)}
            <li
              class:lit={check.id === lit?.id}
              {@attach check.id === lit?.id ? reveal : undefined}
            >
              <span class="name">{check.name}</span>

              <!-- What it gave: an icon beside who it's for, or a name stacked over them. -->
              {#if check.item}
                {@const icon = check.item.key !== null && itemIcon(check.item.key)}
                <span class="got" class:stacked={!icon}>
                  <ItemIcon key={check.item.key} name={check.item.name} />
                  {#if check.item.forPlayer}
                    <span class="for-player">for {check.item.forPlayer}</span>
                  {/if}
                </span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

<style>
  .cards {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  /* Each state in a sunken card of its own. */
  .card {
    border: 1px solid rgba(94, 88, 158, 0.34);
    border-radius: 10px;
    background: var(--well);
    overflow: hidden;
  }

  /* Faded back, as what's done matters least. */
  .card.done {
    background: rgba(24, 23, 47, 0.62);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 8px 11px;
    border: 0;
    background: none;
    color: var(--ink);
    font: 600 12px/1.2 var(--font-body);
    text-align: left;
  }

  button.head:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  button.head:focus-visible {
    outline-offset: -2px;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--available);
  }

  .dot.blocked {
    background: var(--blocked);
  }

  /* Hollow, so it doesn't read as done or as either logic state. */
  .dot.unknown {
    background: none;
    box-shadow: inset 0 0 0 2px var(--unknown);
  }

  .count {
    padding: 1px 6px;
    border-radius: 99px;
    background: var(--surface);
    color: var(--dim);
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  svg {
    flex: none;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .tick {
    width: 11px;
    height: 11px;
    stroke: var(--done);
    stroke-width: 2.4;
  }

  .chevron {
    margin-left: auto;
    width: 14px;
    height: 14px;
    stroke: var(--dim);
    stroke-width: 2;
    transition: transform 140ms ease;
  }

  [aria-expanded='false'] .chevron {
    transform: rotate(-90deg);
  }

  ul {
    list-style: none;
    padding: 0;
    border-top: 1px solid rgba(52, 49, 95, 0.5);
  }

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 34px;
    padding: 6px 11px;
    font-size: 13px;
  }

  /* Blocked rows wrap cleanly on narrow panels instead of crushing long check names. */
  li.blocked {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  li + li {
    border-top: 1px solid rgba(52, 49, 95, 0.32);
  }

  .card:not(.done) li {
    cursor: pointer;
  }

  .card:not(.done) li:hover {
    background: var(--row-hover);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: break-word;
  }

  li.blocked .name {
    flex: 1 1 120px;
  }

  .done .name {
    color: var(--done);
  }

  .mark {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 26px;
    height: 20px;
    padding: 0 4px;
    border: 0;
    border-radius: 99px;
    background: none;
    color: var(--dim);
    opacity: 0;
  }

  li:hover .mark,
  .mark:focus-visible {
    opacity: 1;
  }

  /* Out-of-logic rows collapse the idle bookmark visually while keeping it keyboard-focusable,
     so their needs chip sits flush on the right. */
  .blocked .mark:not(.on) {
    width: 0;
    min-width: 0;
    margin-left: -8px;
    padding: 0;
    overflow: hidden;
  }

  .blocked:hover .mark:not(.on),
  .blocked:focus-within .mark:not(.on) {
    width: auto;
    min-width: 26px;
    margin-left: 0;
    padding: 0 4px;
    overflow: visible;
  }

  /* The whole row is the button, so hovering it lights the bookmark as if hovering that. */
  li:hover .mark {
    background: var(--surface-raised);
    color: var(--ink);
  }

  /* A moon badge with the check's place in the route. */
  .mark.on {
    padding: 0 7px 0 5px;
    background: rgba(244, 195, 90, 0.14);
    color: var(--moon);
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    opacity: 1;
  }

  li:hover .mark.on {
    background: rgba(244, 195, 90, 0.24);
    color: var(--moon);
  }

  .mark.on :global(svg) {
    width: 11px;
    height: 11px;
  }

  /* The check an inventory tile was found at, as the route lights up its next stop. */
  .lit,
  .card li.lit:hover {
    background: linear-gradient(90deg, rgba(244, 195, 90, 0.13), rgba(244, 195, 90, 0.02));
    box-shadow: inset 2px 0 0 var(--moon);
  }

  .done .lit .name {
    color: var(--ink);
  }

  /* An icon with who it's for beside it, kept to the right of the name. */
  .got {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 55%;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
    line-height: 1.25;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .got > :global(img) {
    flex: none;
  }

  /* A name without an icon stacks over who it's for, so long ones never run into each other. */
  .got.stacked {
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
  }

  .got.stacked > :global(span:first-child) {
    font-size: 11.5px;
  }

  .for-player {
    min-width: 0;
    color: var(--dim);
    font-size: 11px;
  }
</style>
