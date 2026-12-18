<script lang="ts">
  import type { TrackerState } from '../../../shared/tracker-state';

  let {
    state,
    onswitch
  }: {
    /** The open session's state, or null with none open. */
    state: TrackerState | null;
    /** Opens the landing screen to choose another session. */
    onswitch: () => void;
  } = $props();

  const status = $derived(state?.status);
</script>

<!-- One line about whatever is stopping tracking, with the fix when there is one. -->
{#if !status}
  <div class="banner">
    <p>Choose a seed to start tracking.</p>
    <button onclick={onswitch}>Choose seed</button>
  </div>
{:else if status.status === 'loading'}
  <div class="banner"><p>Loading the seed…</p></div>
{:else if status.status === 'connecting'}
  <div class="banner"><p>Connecting to the Archipelago server…</p></div>
{:else if status.status === 'error'}
  <div class="banner problem">
    {#if state?.session.kind === 'recomp-multiworld'}
      <p><b>Couldn't connect.</b> {status.message}</p>
      <div class="actions">
        <button onclick={() => window.api.restartTracking()}>Retry</button>
        <button class="secondary" onclick={onswitch}>Switch session</button>
      </div>
    {:else}
      <p><b>Couldn't load the seed.</b> {status.message}</p>
      <button onclick={onswitch}>Choose another seed</button>
    {/if}
  </div>
{:else if status.status === 'waitingForAzahar'}
  <div class="banner">
    <p><b>Waiting for Azahar.</b> Start Azahar and turn on its RPC server in the settings.</p>
  </div>
{:else if status.status === 'waitingForGame'}
  <div class="banner"><p><b>Waiting for the game.</b> Start Majora's Mask 3D in Azahar.</p></div>
{:else if status.status === 'waitingForFile'}
  <div class="banner"><p><b>Waiting for a save.</b> Load a save file in the game.</p></div>
{:else if status.status === 'waitingForSession'}
  <div class="banner">
    <p>
      <b>Waiting for the session.</b> Start Majora's Mask: Recompiled and load this seed's solo session.
    </p>
  </div>
{:else if status.status === 'disconnected'}
  <div class="banner problem">
    <p><b>Disconnected.</b> {status.message}</p>
    <button onclick={() => window.api.restartTracking()}>Reconnect</button>
  </div>
{:else if status.status === 'failed'}
  <div class="banner problem">
    <p><b>Tracking stopped:</b> {status.message}</p>
    <button onclick={() => window.api.restartTracking()}>Restart tracking</button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    border: 1px solid rgba(244, 195, 90, 0.35);
    border-radius: 10px;
    background: rgba(21, 20, 44, 0.94);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    font-size: 13px;
    line-height: 1.4;
  }

  .problem {
    border-color: rgba(239, 107, 107, 0.5);
  }

  .actions {
    margin-left: auto;
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  button {
    margin-left: auto;
    flex: none;
    padding: 5px 11px;
    border: 0;
    border-radius: 7px;
    background: var(--moon);
    color: var(--night);
    font-weight: 700;
  }

  .actions button {
    margin-left: 0;
  }

  button.secondary {
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--ink);
    font-weight: 600;
  }

  button.secondary:hover {
    border-color: var(--moon);
    background: var(--surface-raised);
  }
</style>
