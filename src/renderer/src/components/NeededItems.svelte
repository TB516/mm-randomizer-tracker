<script lang="ts">
  import type { CheckNeeds } from '../../../shared/tracker-state';
  import ItemIcon from './ItemIcon.svelte';

  let {
    needs,
    chip = false
  }: {
    needs: CheckNeeds;
    /** Shows the needs in a compact chip of their own, instead of inline after an em dash. */
    chip?: boolean;
  } = $props();

  /** The word between items: "or" for any one of them, and "and" (or "+" in a chip) for all. */
  const joiner = $derived.by(() => {
    if (needs.kind === 'anyOf') return 'or';
    return chip ? '+' : 'and';
  });
</script>

<!-- What a blocked check needs: items joined by "or" or "and" ("+" in a chip). -->
<span
  class="needs"
  class:chip
  title={chip && needs.kind === 'unreachable' ? 'Not in logic with any item' : undefined}
>
  {#if !chip}<span class="dash" aria-hidden="true">—</span>{/if}
  {#if needs.kind === 'unreachable'}
    <span class="word">{chip ? 'Unreachable' : 'not in logic with any item'}</span>
  {:else}
    {#each needs.items as item, at (item.name)}
      {#if at > 0}<span class="word">{joiner}</span>{/if}
      <span class="item">
        <ItemIcon key={item.key} name={item.name} />
        {#if item.count > 1}<span class="count">×{item.count}</span>{/if}
      </span>
    {/each}
  {/if}
</span>

<style>
  .needs {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 5px;
    color: var(--dim);
    font-size: 12px;
  }

  /* A small sunken tag that sits flush on the right of a row. */
  .chip {
    flex: 0 1 auto;
    justify-content: flex-end;
    gap: 2px 4px;
    max-width: 100%;
    margin-left: auto;
    padding: 2px 6px;
    border: 1px solid rgba(52, 49, 95, 0.7);
    border-radius: 6px;
    background: var(--surface);
    font-size: 11px;
    line-height: 1.3;
  }

  .chip .item :global(img) {
    width: 17px;
    height: 17px;
  }

  .chip .item :global(span) {
    font-size: 11px;
  }

  .dash {
    margin-right: 2px;
    font-size: 14px;
  }

  .word {
    padding: 0 1px;
  }

  .item {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--ink);
  }

  .item :global(img) {
    filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6));
  }

  .count {
    color: var(--dim);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
</style>
