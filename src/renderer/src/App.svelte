<script lang="ts">
  import type { TrackerState } from '../../shared/tracker-state';
  import type { ZoneId } from '../../shared/zones';
  import Inventory from './components/Inventory.svelte';
  import Landing from './components/Landing.svelte';
  import MapView from './components/MapView.svelte';
  import RoutePanel from './components/RoutePanel.svelte';
  import StatusBanner from './components/StatusBanner.svelte';
  import TopBar from './components/TopBar.svelte';
  import ZoneChecks from './components/ZoneChecks.svelte';
  import { groupByZone } from './lib/checks';
  import { FoundItems, setFoundItems } from './lib/found-items';
  import { Route, setRoute } from './lib/route.svelte';
  import { sessionKey } from './lib/sessions';

  /** The open session's state, or null with none open. Undefined until the first state arrives. */
  let tracker = $state<TrackerState | null>();
  /** The zone whose checks show beside the map. With none, the route shows instead. */
  let selected = $state<ZoneId | null>(null);
  /** A check lit up in the selected zone, after clicking an inventory tile found there. */
  let lit = $state<number | null>(null);
  /** Whether the landing screen is open over a running session, to switch to another. */
  let switching = $state(false);
  const openSwitcher = () => {
    switching = true;
  };

  $effect(() =>
    window.api.watchTracker((next) => {
      tracker = next;
    })
  );

  const route = setRoute(new Route(() => tracker?.checks ?? []));
  setFoundItems(
    new FoundItems(
      () => tracker?.foundAt ?? {},
      () => tracker?.checks ?? [],
      (check) => {
        selected = check.zone;
        lit = check.id;
      }
    )
  );

  // Lighting up a check lasts until another zone is picked.
  $effect(() => {
    if (selected !== tracker?.checks[lit ?? -1]?.zone) lit = null;
  });
  // Routes are per seed, not per session, since a new seed can replace the old one at its path.
  // MM3D's path is where v1.0.0 saved its route.
  const seedId = $derived(tracker?.seedId ?? null);
  // Another session or seed starts with no zone picked.
  const activeSessionKey = $derived(tracker ? sessionKey(tracker.session) : null);
  $effect(() => {
    void activeSessionKey;
    void seedId;
    selected = null;
    lit = null;
  });
  const mm3dPath = $derived(tracker?.session.kind === 'mm3d' ? tracker.session.path : undefined);
  $effect(() => route.open(seedId, mm3dPath));

  const groups = $derived(groupByZone(tracker?.checks ?? []));
  const selectedGroup = $derived(groups.find((group) => group.zone.id === selected));
  const neighbors = $derived(
    groups.filter(
      (group) => group.zone.region === selectedGroup?.zone.region && group.zone.id !== selected
    )
  );
</script>

{#if tracker === null || (tracker && switching)}
  <!-- With a session open, it keeps running behind the landing screen until another is chosen. -->
  <Landing
    active={tracker?.session ?? null}
    activeErrored={tracker?.status.status === 'error'}
    onback={tracker ? () => (switching = false) : null}
    onopened={() => (switching = false)}
  />
{:else}
  <div class="app">
    <TopBar state={tracker} onswitch={openSwitcher} />

    <div class="body">
      <main>
        <!-- The status floats over the map instead of pushing it down. -->
        <MapView {groups} inventory={tracker?.inventory ?? null} bind:selected>
          {#snippet notice()}
            {#if tracker !== undefined}<StatusBanner state={tracker} onswitch={openSwitcher} />{/if}
          {/snippet}
        </MapView>
        <div class="panel">
          <Inventory
            inventory={tracker?.inventory ?? null}
            bottleContents={tracker?.bottleContents ?? []}
          />
        </div>
      </main>

      <aside class="panel">
        {#if selectedGroup}
          <ZoneChecks
            group={selectedGroup}
            {neighbors}
            inventory={tracker?.inventory ?? null}
            {lit}
            onselect={(zone) => (selected = zone)}
            onclose={() => (selected = null)}
          />
        {:else if groups.length > 0}
          <RoutePanel onselect={(zone) => (selected = zone)} />
        {:else}
          <p class="empty">Each area's checks show here once a seed is loaded.</p>
        {/if}
      </aside>
    </div>
  </div>
{/if}

<style>
  .app {
    /* How wide the map's column is for the window's height: the map's shape, plus the inventory
       under it, which grows with the column. */
    --map-width: 121vh;
    height: 100vh;
    display: grid;
    grid-template-rows: 56px 1fr;
  }

  /* The map and the inventory under it, then the selected zone's checks at full height. The map's
     column is about as wide as the map is at the window's height, and the checks column takes the
     rest, so the map keeps its shape with no empty bands beside it. */
  .body {
    display: grid;
    grid-template-columns: 1fr clamp(300px, 100vw - 48px - var(--map-width), 50vw);
    gap: 16px;
    padding: 0 16px 16px;
    min-height: 0;
  }

  main {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-height: 0;
  }

  .panel {
    border-radius: 14px;
    background: var(--surface);
    padding: 14px 18px 16px;
  }

  .empty {
    align-self: center;
    padding: 24px;
    color: var(--dim);
    text-align: center;
  }

  aside.panel {
    display: grid;
    min-height: 0;
    padding: 0;
    container: checks / inline-size;
  }
</style>
