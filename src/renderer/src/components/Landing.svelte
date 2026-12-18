<script lang="ts">
  import type {
    MultiworldRoom,
    RecentSessions,
    SeedSessionKind,
    SessionChoice,
    SessionKind
  } from '../../../shared/tracker-state';
  import termina from '../assets/termina.png';
  import { icons } from '../lib/inventory-tiles';
  import { sameSession, sessionKey, sessionLabel, sessionTitle } from '../lib/sessions';

  let {
    active,
    activeErrored = false,
    onback,
    onopened
  }: {
    /** The open session, which keeps running until another is chosen. Null with none open. */
    active: SessionChoice | null;
    /** Whether the open session is stuck in an error state, so clicking its recent entry retries it. */
    activeErrored?: boolean;
    /** Goes back to the open session's tracker. Null with none open. */
    onback: (() => void) | null;
    /** Called once a session is opened from here. */
    onopened: () => void;
  } = $props();

  // Raw, since its sessions go back over IPC, which can't clone a state proxy.
  let recent = $state.raw<RecentSessions>({
    mm3d: [],
    'recomp-solo': [],
    'recomp-multiworld': []
  });
  $effect(() =>
    window.api.watchRecentSessions((next) => {
      recent = next;
    })
  );

  /** Inline multiworld connect form state. */
  let connecting = $state(false);
  let submitting = $state(false);
  let address = $state('');
  let slot = $state('');
  let password = $state('');
  let formError = $state<string | null>(null);
  /** The saved room being edited, which the new one replaces once it connects. */
  // Raw, since it goes over IPC, which can't clone a state proxy.
  let editing = $state.raw<MultiworldRoom | null>(null);

  /** One banner per way to track a game. */
  type Banner = {
    readonly id: string;
    readonly kind: SessionKind;
    readonly title: string;
    readonly badge: string;
    readonly art: readonly [string, string];
    /** How to get started, ending with the seed file to pick, if there is one. */
    readonly hint: string;
    readonly file: string | null;
    readonly cta: string;
    readonly emptyRecent: string;
  };

  const banners: ReadonlyArray<Banner> = [
    {
      id: 'mm3d',
      kind: 'mm3d',
      title: "Majora's Mask 3D",
      badge: 'Azahar',
      art: ['ocarina', 'deku-mask'],
      hint: "Turn on Azahar's RPC server, then pick the seed's",
      file: 'code.ips',
      cta: 'Choose code.ips',
      emptyRecent: 'Seeds you open will show here.'
    },
    {
      id: 'solo',
      kind: 'recomp-solo',
      title: "Majora's Mask: Recompiled",
      badge: 'Solo',
      art: ['fierce-deity-mask', 'moon-tear'],
      hint: 'Generate a solo seed in game, then pick its',
      file: 'AP_…_solo.zip',
      cta: 'Choose seed zip',
      emptyRecent: 'Seeds you open will show here.'
    },
    {
      id: 'multi',
      kind: 'recomp-multiworld',
      title: "Majora's Mask: Recompiled",
      badge: 'Multiworld',
      art: ['zora-mask', 'goron-mask'],
      hint: 'Join an Archipelago server with its address and your slot name.',
      file: null,
      cta: 'Connect to server',
      emptyRecent: 'Saved rooms will show here.'
    }
  ];

  /**
   * Opens a seed-file kind's picker, and leaves this screen if a seed was chosen.
   *
   * @param kind - The seed-file session kind.
   */
  const choose = async (kind: SeedSessionKind) => {
    if (await window.api.chooseSeed(kind)) onopened();
  };

  /** Opens the inline multiworld connect form, pre-filling from an active multiworld session. */
  const openConnectForm = () => {
    if (!address && !slot && active?.kind === 'recomp-multiworld') {
      address = active.address;
      slot = active.slot;
    }
    editing = null;
    formError = null;
    connecting = true;
  };

  /**
   * Opens the connect form on a saved room, such as to fix its port after the room restarts.
   *
   * @param room - The saved room.
   */
  const editRoom = (room: MultiworldRoom) => {
    address = room.address;
    slot = room.slot;
    password = '';
    editing = { address: room.address, slot: room.slot };
    formError = null;
    connecting = true;
  };

  /**
   * Removes a recent session, and stops editing it if it's the room being edited.
   *
   * @param session - The session.
   */
  const forget = (session: SessionChoice) => {
    if (editing && sameSession(session, { kind: 'recomp-multiworld', ...editing })) {
      closeConnectForm();
    }
    void window.api.forgetSession(session);
  };

  const closeConnectForm = () => {
    // A room being edited isn't what the form should offer next time.
    if (editing) {
      address = '';
      slot = '';
    }
    password = '';
    connecting = false;
    editing = null;
    formError = null;
  };

  const submitMultiworld = async (event: SubmitEvent) => {
    event.preventDefault();
    if (submitting) return;
    const trimmedAddress = address.trim();
    const trimmedSlot = slot.trim();
    if (!trimmedAddress && !trimmedSlot) {
      formError = 'Enter a server address and slot name.';
      return;
    }
    if (!trimmedAddress) {
      formError = 'Enter a server address.';
      return;
    }
    if (!trimmedSlot) {
      formError = 'Enter your slot name.';
      return;
    }

    formError = null;
    submitting = true;
    try {
      await window.api.connectMultiworld({
        address: trimmedAddress,
        slot: trimmedSlot,
        password,
        ...(editing ? { replaces: editing } : {})
      });
      password = '';
      editing = null;
      connecting = false;
      onopened();
    } finally {
      submitting = false;
    }
  };

  /**
   * Opens a recent session, or goes back to it if it's the one open and healthy.
   *
   * @param session - The recent session.
   */
  const resume = async (session: SessionChoice) => {
    if (activeErrored || !sameSession(session, active)) await window.api.openSession(session);
    onopened();
  };

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || submitting) return;
    if (connecting) {
      closeConnectForm();
      return;
    }
    if (onback) onback();
  };
</script>

<svelte:window {onkeydown} />

<div class="landing" style:--termina="url({termina})">
  <header>
    <h1>MM3D Randomizer Tracker</h1>
    {#if onback}
      <button class="back" onclick={onback} title="Esc">Back to tracker</button>
    {/if}
  </header>

  <div class="columns">
    {#each banners as banner (banner.id)}
      <section class="column {banner.id}">
        {#if banner.kind === 'recomp-multiworld' && connecting}
          <div class="poster form-poster">
            <div class="art-bg"></div>
            <div class="scrim"></div>
            <div class="top">
              <div class="art">
                {#each banner.art as icon (icon)}<img src={icons[icon]} alt="" />{/each}
              </div>
              <span class="badge">{banner.badge}</span>
            </div>
            <div class="body">
              <h2>{banner.title}</h2>
              <form class="connect-form" onsubmit={submitMultiworld} novalidate>
                <label>
                  <span>Server</span>
                  <input
                    type="text"
                    placeholder="archipelago.gg:38281"
                    autocomplete="off"
                    spellcheck="false"
                    disabled={submitting}
                    bind:value={address}
                    {@attach (input) => input.focus()}
                  />
                </label>
                <div class="form-row">
                  <label>
                    <span>Slot name</span>
                    <input
                      type="text"
                      placeholder="Your slot name"
                      autocomplete="off"
                      spellcheck="false"
                      disabled={submitting}
                      bind:value={slot}
                    />
                  </label>
                  <label>
                    <span>Password</span>
                    <input
                      type="password"
                      placeholder={editing ? 'Keep saved' : 'Optional'}
                      autocomplete="off"
                      disabled={submitting}
                      bind:value={password}
                    />
                  </label>
                </div>
                {#if formError}
                  <p class="form-error" role="alert">{formError}</p>
                {/if}
                <div class="form-actions">
                  <button type="submit" class="connect-submit" disabled={submitting}>
                    {submitting ? 'Connecting…' : 'Connect'}
                  </button>
                  <button
                    type="button"
                    class="connect-cancel"
                    disabled={submitting}
                    onclick={closeConnectForm}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        {:else}
          <button
            class="poster"
            onclick={() =>
              banner.kind === 'recomp-multiworld' ? openConnectForm() : choose(banner.kind)}
          >
            <div class="art-bg"></div>
            <div class="scrim"></div>
            <div class="top">
              <div class="art">
                {#each banner.art as icon (icon)}<img src={icons[icon]} alt="" />{/each}
              </div>
              <span class="badge">{banner.badge}</span>
            </div>
            <div class="body">
              <h2>{banner.title}</h2>
              <p>
                {banner.hint}
                {#if banner.file}<code>{banner.file}</code>.{/if}
              </p>
              <span class="cta">{banner.cta}</span>
            </div>
          </button>
        {/if}

        <div class="recent">
          <h3>Recent</h3>
          <div class="recent-list">
            {#each recent[banner.kind] as session (sessionKey(session))}
              {@const isActive = sameSession(session, active)}
              {@const full = sessionTitle(session)}
              <!-- The whole row opens the session, under its edit and remove buttons, which show on
                   hover beside the chevron without moving it. -->
              <div class="recent-item" class:active={isActive}>
                <button
                  class="recent-open"
                  aria-current={isActive ? 'true' : undefined}
                  aria-label={full}
                  title={isActive ? `${full}\nOpen now` : full}
                  onclick={() => resume(session)}
                ></button>
                <span class="recent-name" aria-hidden="true">{sessionLabel(session)}</span>
                {#if isActive}<span class="dot" aria-hidden="true"></span>{/if}

                <span class="recent-actions">
                  {#if session.kind === 'recomp-multiworld'}
                    <button
                      class="recent-action"
                      title="Edit room"
                      aria-label="Edit {full}"
                      onclick={() => editRoom(session)}
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true"
                        ><path d="M10.5 3 13 5.5 6 12.5 3 13 3.5 10Z" /></svg
                      >
                    </button>
                  {/if}
                  <button
                    class="recent-action"
                    title="Remove from recent"
                    aria-label="Remove {full} from recent"
                    onclick={() => forget(session)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true"
                      ><path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5" /></svg
                    >
                  </button>
                </span>
                <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"
                  ><path d="M6 3.5 10.5 8 6 12.5" /></svg
                >
              </div>
            {:else}
              <p class="recent-empty">{banner.emptyRecent}</p>
            {/each}
          </div>
        </div>
      </section>
    {/each}
  </div>
</div>

<style>
  .landing {
    height: 100vh;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 16px 16px;
    overflow: auto;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    max-width: 1920px;
    height: 56px;
    margin: 0 auto;
  }

  h1 {
    font-size: 16px;
    letter-spacing: 0.01em;
  }

  .back {
    padding: 6px 13px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font-size: 13px;
    font-weight: 600;
  }

  .back:hover {
    border-color: var(--moon);
    background: var(--surface-raised);
  }

  .columns {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(14px, 1.3vw, 20px);
    width: 100%;
    max-width: 1920px;
    max-height: 980px;
    /* Centered on ultra-wide or very tall screens, filling the window at normal desktop sizes. */
    margin: auto;
  }

  @media (max-width: 720px) {
    .columns {
      flex: none;
      max-height: none;
      grid-template-columns: 1fr;
    }
  }

  .column {
    min-height: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--surface);
    overflow: hidden;
  }

  /* A tall banner over Termina's map, which opens the kind's file picker. */
  .poster {
    position: relative;
    flex: 1.05;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 280px;
    padding: clamp(22px, 2vw, 32px);
    border: 0;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
    text-align: left;
    overflow: hidden;
  }

  .poster:disabled {
    cursor: default;
  }

  .art-bg,
  .scrim {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .art-bg {
    background-image: var(--termina);
    background-size: 240% auto;
    opacity: 0.42;
  }

  .mm3d .art-bg {
    background-position: 50% 44%;
    filter: saturate(1.15) sepia(0.24);
  }

  .solo .art-bg {
    background-position: 26% 72%;
    filter: saturate(1.2) hue-rotate(18deg);
  }

  .multi .art-bg {
    background-position: 74% 38%;
    filter: saturate(1.15) hue-rotate(92deg);
  }

  .mm3d .scrim {
    background: linear-gradient(
      180deg,
      rgba(244, 195, 90, 0.14) 0%,
      rgba(34, 28, 60, 0.68) 46%,
      rgba(24, 22, 50, 0.98) 100%
    );
  }

  .solo .scrim {
    background: linear-gradient(
      180deg,
      rgba(126, 114, 232, 0.22) 0%,
      rgba(30, 27, 64, 0.68) 46%,
      rgba(21, 20, 46, 0.98) 100%
    );
  }

  .multi .scrim {
    background: linear-gradient(
      180deg,
      rgba(111, 211, 138, 0.16) 0%,
      rgba(24, 40, 58, 0.7) 46%,
      rgba(21, 20, 46, 0.98) 100%
    );
  }

  .top,
  .body {
    position: relative;
  }

  .top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .art {
    display: flex;
    align-items: flex-end;
  }

  .art img {
    width: clamp(64px, 5vw, 88px);
    height: clamp(64px, 5vw, 88px);
    object-fit: contain;
    filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.55));
  }

  .art img + img {
    width: clamp(38px, 3vw, 54px);
    height: clamp(38px, 3vw, 54px);
    margin: 0 0 -2px -12px;
    opacity: 0.92;
  }

  .badge {
    padding: 4px 11px;
    border: 1px solid rgba(236, 232, 248, 0.18);
    border-radius: 999px;
    background: rgba(21, 20, 44, 0.72);
    font-size: 12.5px;
    font-weight: 600;
  }

  .body {
    margin-top: 24px;
  }

  h2 {
    margin-bottom: 8px;
    font-size: clamp(20px, 1.55vw, 26px);
    letter-spacing: -0.015em;
    line-height: 1.2;
  }

  .body p {
    max-width: 54ch;
    margin-bottom: 20px;
    color: var(--dim);
    font-size: clamp(13.5px, 0.95vw, 15px);
    line-height: 1.5;
  }

  code {
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(21, 20, 44, 0.78);
    color: var(--ink);
    font-size: 0.9em;
    white-space: nowrap;
  }

  .cta {
    display: inline-block;
    padding: 9px 16px;
    border: 1px solid rgba(244, 195, 90, 0.42);
    border-radius: 9px;
    background: rgba(21, 20, 44, 0.72);
    color: var(--moon);
    font-size: 14px;
    font-weight: 600;
    transition:
      background 120ms ease,
      color 120ms ease;
  }

  .poster:not(:disabled):hover .cta,
  .poster:not(:disabled):focus-visible .cta {
    border-color: var(--moon);
    background: var(--moon);
    color: var(--night);
  }

  /* Inline multiworld connect form anchored to the bottom of the poster, matching the other cards. */
  .form-poster {
    overflow-y: auto;
  }

  .form-poster .body {
    margin-top: 12px;
  }

  .connect-form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .form-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .connect-form label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 12px;
    font-weight: 600;
    color: var(--dim);
  }

  .connect-form input {
    width: 100%;
    padding: 7px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: rgba(21, 20, 44, 0.88);
    color: var(--ink);
    font: inherit;
    font-size: 13.5px;
    font-weight: 400;
  }

  .connect-form input::placeholder {
    color: var(--dim);
    opacity: 0.65;
  }

  .connect-form input:focus {
    outline: none;
    border-color: var(--moon);
  }

  .form-error {
    margin: 0;
    color: var(--blocked);
    font-size: 12.5px;
    font-weight: 500;
  }

  .form-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
  }

  .connect-submit {
    padding: 9px 16px;
    border: 1px solid rgba(244, 195, 90, 0.42);
    border-radius: 9px;
    background: rgba(21, 20, 44, 0.72);
    color: var(--moon);
    font-size: 14px;
    font-weight: 600;
    transition:
      background 120ms ease,
      color 120ms ease;
  }

  .connect-submit:hover,
  .connect-submit:focus-visible {
    border-color: var(--moon);
    background: var(--moon);
    color: var(--night);
  }

  .connect-cancel {
    padding: 9px 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: rgba(21, 20, 44, 0.72);
    color: var(--ink);
    font-size: 14px;
    font-weight: 600;
  }

  .connect-cancel:hover {
    border-color: var(--moon);
    background: var(--surface-raised);
  }

  /* Each kind's recent sessions, to open again in one click. */
  .recent {
    flex: 1;
    min-height: 180px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 14px 16px;
    background: var(--well);
  }

  h3 {
    flex: none;
    padding: 2px 10px 4px;
    color: var(--dim);
    font-size: 12.5px;
    font-weight: 600;
  }

  .recent-list {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow-y: auto;
  }

  /* Each row reopens that session, so it looks like a button even without hovering. */
  .recent-item {
    position: relative;
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 0 10px 0 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
  }

  .recent-open {
    position: absolute;
    inset: 0;
    border: 0;
    border-radius: inherit;
    background: none;
  }

  .recent-item:hover,
  .recent-item:focus-within {
    border-color: var(--moon);
    background: var(--surface-raised);
  }

  .recent-item.active {
    border-color: rgba(244, 195, 90, 0.45);
    background: rgba(244, 195, 90, 0.1);
  }

  .recent-item.active:hover {
    border-color: var(--moon);
    background: rgba(244, 195, 90, 0.16);
  }

  .recent-name {
    flex: 1;
    min-width: 0;
    padding: 9px 0;
    pointer-events: none;
    overflow: hidden;
    font-size: 13.5px;
    font-weight: 500;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* Always taking their space, so showing them never moves the name or chevron. */
  .recent-actions {
    position: relative;
    flex: none;
    display: flex;
    gap: 2px;
    opacity: 0;
  }

  .recent-item:hover .recent-actions,
  .recent-item:focus-within .recent-actions {
    opacity: 1;
  }

  .recent-action {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
  }

  .recent-action svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: var(--dim);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .recent-action:hover {
    background: var(--well);
  }

  .recent-action:hover svg {
    stroke: var(--ink);
  }

  .dot {
    flex: none;
    pointer-events: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--moon);
  }

  .chevron {
    flex: none;
    pointer-events: none;
    width: 14px;
    height: 14px;
    fill: none;
    stroke: var(--dim);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .recent-item:hover .chevron,
  .recent-item.active .chevron {
    stroke: var(--moon);
  }

  .recent-empty {
    padding: 8px 10px;
    color: var(--dim);
    font-size: 13.5px;
    opacity: 0.75;
  }
</style>
