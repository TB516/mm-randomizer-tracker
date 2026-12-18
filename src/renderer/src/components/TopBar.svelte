<script lang="ts">
  import type { TrackerState } from '../../../shared/tracker-state';
  import { sessionKindLabels, sessionLabel, sessionTitle } from '../lib/sessions';

  let {
    state,
    onswitch
  }: {
    state: TrackerState | null | undefined;
    /** Opens the landing screen to switch sessions. */
    onswitch: () => void;
  } = $props();

  // A short name tells sessions apart. The full path or room address shows on hover.
  const session = $derived(state?.session ?? null);
</script>

<header>
  <h1>MM3D Randomizer Tracker</h1>

  <button
    class="seed"
    title={session ? `${sessionTitle(session)}\nClick to switch sessions` : 'Choose a session'}
    onclick={onswitch}
  >
    {#if session?.kind === 'recomp-multiworld'}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm6.93 9h-3.05a15.4 15.4 0 0 0-1.38-5.01A8.03 8.03 0 0 1 18.93 11ZM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96ZM4.26 14a8.1 8.1 0 0 1 0-4h3.38a16.5 16.5 0 0 0-.14 2 16.5 16.5 0 0 0 .14 2Zm.81 2h2.95a15.4 15.4 0 0 0 1.38 5.01A8.03 8.03 0 0 1 5.07 16Zm2.95-8H5.07A8.03 8.03 0 0 1 9.5 2.99 15.4 15.4 0 0 0 8.02 8ZM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96ZM14.34 14H9.66a14.7 14.7 0 0 1-.16-2 14.7 14.7 0 0 1 .16-2h4.68a14.7 14.7 0 0 1 .16 2 14.7 14.7 0 0 1-.16 2Zm.16 7.01A15.4 15.4 0 0 0 15.88 16h3.05a8.03 8.03 0 0 1-4.43 5.01ZM16.36 14a16.5 16.5 0 0 0 .14-2 16.5 16.5 0 0 0-.14-2h3.38a8.1 8.1 0 0 1 0 4Z"
        />
      </svg>
    {:else}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2h8.4A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"
        />
      </svg>
    {/if}
    {#if session}<span class="kind">{sessionKindLabels[session.kind]}</span>{/if}
    <span class="name">{session ? sessionLabel(session) : 'Choose a session'}</span>
  </button>
</header>

<style>
  header {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 0 16px;
  }

  h1 {
    flex: none;
    white-space: nowrap;
    font-size: 16px;
    letter-spacing: 0.01em;
  }

  /* The current seed, shown as a file: clicking it opens the picker. */
  .seed {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 5px 11px 5px 9px;
    border: 0;
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font-size: 13px;
  }

  .seed:hover {
    background: var(--surface-raised);
  }

  .kind {
    flex: none;
    padding: 1px 6px;
    border-radius: 5px;
    background: var(--well);
    color: var(--dim);
    font-size: 11px;
    font-weight: 600;
  }

  .name {
    max-width: 320px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .seed svg {
    flex: none;
    width: 16px;
    height: 16px;
    fill: var(--moon);
  }
</style>
