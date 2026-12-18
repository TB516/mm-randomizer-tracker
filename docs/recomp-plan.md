# Build plan: Majora's Mask: Recompiled

Adds MMRecompRando to the same app, solo seeds first. Each step ends with a check before the next
starts. Findings behind the plan are in `recomp-research.md`.

Out of scope: exact check positions on area maps (the zone pins and check lists cover it), reading
the PC game's memory, and changes to the mod itself.

## Architecture

One tracker, which only talks to two kinds of Effect service. Which implementations it gets
depends on the session.

- **Source:** where the seed and progress come from. It reports the seed's locations, which are
  checked, and the items found, and nothing worked out from them. Three implementations:
  - Azahar: today's RPC client and memory reading. Also reports the live inventory, which only
    MM3D has.
  - Recomp solo: the seed's zip, and its save read twice a second.
  - Recomp multiworld: an Archipelago server connection.
- **Game:** the logic, sorting locations into zones, and each item's game ID (below). Two
  implementations: MM3D and recomp. Both recomp sources use the same one.
- **Sessions:** three layers, each one source and one game, defined once: MM3D (Azahar + MM3D),
  recomp solo (solo + recomp), and recomp multiworld (server + recomp). Picking a seed or
  connecting to a server builds the matching layer and closes the last one, so Azahar is only
  polled during an MM3D session.
- **Shared item IDs:** Majora's Mask numbers every item the game can give (its get-item IDs),
  and both randomizers already use those numbers. Each game only says which ID each of its items
  is. A small table generated from the N64 decompilation turns the ID into the game's item name,
  hand-written rules say what each adds to the inventory, and the page's tile list gives icons and
  labels. The inventory, icons, and what each check gave look the same in both games (step 3).
- **Shared code:** the page and the state it gets, the zone table, the search for what a check
  needs (taking any game's logic), building the inventory, settings, and IPC.

Folders:

```
src/main/
  tracker, session, source, game, ipc, settings, seed-file, inventory building (found-items)
  mm3d/      source, game, session; azahar/  game/  seed/  logic/
  recomp/    logic/, items, zones             (shared by both recomp sources)
    solo/
    multiworld/
```

## 1. A solo seed to work from

Generate a solo seed on v0.9.5a, and find its `AP_<seed>_solo.zip` and `.save.json` in the save
folder. Done: both match the layout in `recomp-research.md`.

Still to do: once the run is finished, keep both files as a fixture in `fixtures/recomp/<seed>/`.
They hold the whole spoiler, so only finished runs go in, as with MM3D.

## 2. Reading a solo seed and its progress

New area `src/main/recomp/`, in `recomp/solo/` since step 4.

- **Seed** (`solo-seed.ts`): read the zip, skip the multidata's marker byte, and decode the JSON:
  every location with its item, and the starting items, by name from the data package. Effect's
  `effect/encoding/Zip` reads the zip (experimental in Effect 4, which the exact version pin
  covers). Typed errors for a file that isn't a zip and a zip without the multidata. As with MM3D,
  item names stay in the main process until their location is checked. The slot data gets added
  with logic, which is what reads it.
- **Progress** (`solo-progress.ts`): read `checked_locations` from the save next to the seed. A
  read that fails to decode is a half-written file.

Done. Checked once against the test seed: all 358 locations, the 7 checked so far by name, and
the errors for a zip that isn't a seed, a file that isn't a zip, and a missing save.

Picking a seed, polling the save, and the page's status messages wait for step 7, when there's
logic and an inventory to show.

## 3. Shared item IDs

Each game says which get-item ID each of its items is. One generated table turns the ID into the
game's own item name, and hand-written rules and the page's tile list do the rest.

- **Generated, and kept small:** a script reads `sGetItemTable` in the N64 decompilation
  (`zeldaret/mm`, `z_player.c`) and writes get-item ID to item name, like `0x41` to
  `ITEM_HOOKSHOT` (147 entries, nothing else). Each game keeps a short exception list where its
  randomizer reuses empty or repurposed get-item IDs (details in `recomp-research.md`).
- **Names in code:** the decompilation's names as they are (`ITEM_DEED_LAND`), the same ones the
  recomp mod's source uses, so they're searchable in both.
- **Rules in main, by hand:** what an item adds to the inventory where its name doesn't say. Masks
  and songs go by prefix (`ITEM_MASK_*`, `ITEM_SONG_*`). The rest are listed: upgrade levels
  (swords, shields, bomb bags, quivers, wallets, magic), progressive items, boss remains, hearts,
  Skulltula tokens, the notebook, and the randomizer-only items (each temple's keys, map, and
  compass, stray fairies, Double Defense). This replaces `finds` in `found-items.ts`. Recomp has
  no live save, so hearts, tokens, bottles, and stray fairies need rules too, where MM3D reads
  them from the save today.
- **The page, by hand:** `inventory-tiles.ts` already lists each tile's icon, label, and item in
  the panel's order. It keys by item name instead, and a check's icon comes from the tile for its
  item, which replaces the icon list in `item-icons.ts`. A check's text keeps the randomizer's
  own name for the item.
- **MM3D** moves onto it: its generated items already carry their get-item IDs.
- A test checks that every MM3D item resolves to a name the rules or the tiles cover (apworld
  items were verified against v0.9.5a's `Items.py` and join the automated test in step 5).

Done (checks and tests pass; live MM3D play check still open).

## 4. Sources, games, and sessions

Move MM3D onto the architecture with its one session, before recomp is added.

- Define the source and game services, and make today's code their MM3D implementations, moved
  under `mm3d/`. The MM3D source joins today's `CurrentSeed` (the `code.ips`) and
  `GameConnection` (Azahar), and gives one stream of status, seed, and progress.
- The session service, and the MM3D session layer. Opening a session builds its layer in its own
  scope and closes the last one, so Azahar is only polled while an MM3D seed is open. The last
  session is remembered for the next launch, in place of the seed path.
- The tracker builds the page's state from the two services only. Each session builds its own, so
  it never handles having no session.
- **Status:** one status per source in place of today's separate seed and game statuses, as a
  shared list of named states (loading, error, waiting for Azahar, waiting for the game, and so
  on). The page writes each banner's text, as it does now, so banners can carry instructions.
- **Shared code stays shared:** an error or type more than one implementation needs, like an
  unreadable seed file, moves up to shared code, so no implementation imports another's
  internals. The recomp solo reader's use of MM3D's `SeedFileUnreadable` moves this way.

Check: MM3D tracks as before, including closing and reopening Azahar and switching seeds.

Done (checks, tests, and the build pass, and an MM3D session loads a fixture seed and closes
cleanly; the live play check with Azahar is still open). What shifted:

- `Source<Seed>` and `Game<Seed>` (`source.ts`, `game.ts`) are interfaces typed by the seed each
  game reads, and each implementation is its own service (`Mm3dSource`, `Mm3dGame`), since one
  shared service couldn't carry a seed type per game. `makeTracker(session, source, game)` builds
  the tracker from any matching pair, and each session layer (`mm3d/session.ts`) calls it.
- Progress has one shape for every source: the checked locations by the seed's own IDs (table
  indexes for MM3D, Archipelago IDs for recomp), and the live inventory, null without one. The
  game turns checked locations into collected checks.
- `check-needs.ts` stays in `mm3d/logic/`, since recomp gets its own search in step 5. MM3D's zone
  sorting stays in its seed loading until step 6.
- `seed-file.ts` holds `SeedFileUnreadable` and the read both games' seed loaders share.
- Settings store `session` (kind and path) in place of `seedPath`, with no migration: the first
  launch after updating asks for the seed again.

## 5. Logic converter

Convert the apworld's rules to TypeScript, as `scripts/convert-logic.mts` does for the MM3D
generator.

- **Input:** the release's `mm_recomp.apworld` (a zip), so the rules match the exact version
  players run, with no checkout.
- **Converter:** `scripts/convert-ap-logic.mts`, parsing Python with tree-sitter's Python grammar
  (its WebAssembly build, as for C++). It stops on anything it doesn't recognize. Rules become
  functions of `has(item, count)`, `canReach(region)`, and `canReachLocation(name)`. It writes
  checked-in generated files:
  - regions and their exits with each exit's rule, from `Regions.py` and `get_region_rules`;
  - each location's region and rule, from `Locations.py` and `get_location_rules`;
  - item names and IDs, from `Items.py`.
- **Helpers:** the ~30 helper functions at the top of `NormalRules.py` are ported by hand, like
  `logic/has.ts`. They're short, and their `if`/`elif` counters don't fit a one-line converter.
- **Settings:** from the slot data. Both logic modes follow the rules, as with MM3D.
- **Engine:** recomp's own, in `recomp/logic/`: regions, exits, and locations, searched until
  nothing new opens. `can_reach` on a location is the main new part. MM3D's engine is built
  around its generator's events, overrides, and checks with several copies, so the two stay
  separate.
- **What a check needs:** recomp's own search too, using the same approach as MM3D's
  `check-needs.ts` (drop items by halves, then cut counts by halves). That works because no rule
  gets harder with more items: none has a `not`. The inputs differ too much to share one: recomp
  checks are single locations, its items are names, and solo and multiworld get "items still out
  there" differently.
- **Hand-ported from `set_rules`:** no logic mode skips every rule, Skullsanity's third setting
  leaves the spider house rewards without one, and finishing is the `Victory` event.
- Logic names items as the apworld does, like `Progressive Bomb Bag`. Step 3's get-item IDs are
  only for the inventory.
- **Test:** replay each fixture's playthrough, from the `spheres` in its multidata, the same way as
  MM3D's: every location in sphere N must be in logic with only the items from earlier spheres
  and the starting items.

Check: the replay passes, and checks come into logic while playing.

Done (checks, tests, and the build pass; the replay passes all 15 spheres of the test seed, run
locally with `RECOMP_SEED` since the run isn't finished; checks coming into logic while playing
waits for step 7). What shifted:

- Generated from the solo save folder's `minipelago.zip` (0.9.5a), which holds the same
  `worlds/mm_recomp/` files as the release's apworld. Neither carries a version, so it's an argument
  to the script. 46 regions, 420 locations, and 112 items.
- Rules read `state.has(item, count)`, `state.canReach(region)`, `state.canReachLocation(name)`,
  `state.settings`, and the helpers under their names in camel case (`state.hasBottle()`), so they
  read like the Python. Each name is typed from the generated tables, so a rule naming something
  that doesn't exist fails the type check.
- Two quirks in 0.9.5a's rules: one `state.has("Great Fairy's Mask")` names no item (it's
  `Great Fairy Mask`), so Archipelago reads it as false, and the converter folds it out of the rule
  the same way.
  The rule for `Goron Village Freestanding HP (Spring)` is for a location that doesn't exist, which
  `set_rules` never looks up, so the converter drops it.
- Settings decode in `recomp/logic/settings.ts`, which the solo seed and later the server's slot
  data share. `logic_difficulty` isn't decoded, since both modes follow the rules.
- The engine only searches the seed's locations, plus `Defeat Majora` (the `Victory` event).
- What a check needs is returned by apworld item name; step 7 maps names to the page's item keys
  and icons. The automated test of apworld items against step 3's names moves to step 7 with that
  mapping.

## 6. Zones

Sort the apworld's locations into the existing zones (the Termina map is the same game), by each
location's logic region from step 5's generated data, then by name where the region isn't enough.

- **Shared:** `src/shared/zones.ts` keeps what the page needs: each zone's name, area, and temple.
  Each game's placement moves to its own folder: MM3D's prefixes under `mm3d/`, recomp's rules
  under `recomp/`.
- **By region:** a table from the apworld's regions to zones, about 34 entries. Most match one to
  one, and some fold together, like `Stone Tower Temple (Inverted)` into Stone Tower Temple and
  `Gorman Brothers Track` into Milk Road.
- **By name, before the region:** the `Clock Town` region's 100 checks, split into the town's zones
  by about 20 prefixes (`East Clock Town`, `Laundry Pool`, `Stock Pot Inn`, the shops, the Milk
  Bar, `Link's Inventory (...)` and the Clock Tower in South Clock Town, Tingle's maps in both
  zones where he sells them, `Oath to Order` on the Moon), and `Road to Swamp` checks, which the
  `Southern Swamp` region holds.
- A test runs every location in the apworld through the rules and expects none in "Other", so a
  new apworld version shows what needs sorting.

Check: the test passes, and the fixture's checks show in the right pins.

Done (checks, tests, and the build pass, and all 420 locations sort into a zone; the pins wait
for step 7, which shows recomp checks on the page). What shifted:

- MM3D's prefixes are a table by zone ID in `mm3d/seed/place-in-zone.ts`, typed so every zone has
  an entry. `recomp/zones.ts` exports `placeInZones(location)`, which returns one placement for
  most locations or two (primary plus `countedElsewhere`, each with its spot's logic) for Tingle
  maps.
- The region table covers all 46 regions, so a new one fails the type check. `Clock Town` and
  `Menu` map to Other, so a new town check the prefixes miss shows up in the test instead of in
  the wrong part of town.
- Calls worth a look in play: the Clock Tower, `Link's Inventory (...)`, the postbox, and
  `Before Clock Town Chest` in South Clock Town; Keaton and the Bombers' hide-and-seek in North
  Clock Town; each Tingle map in both zones where he sells it (primary plus `countedElsewhere`,
  matching MM3D, with per-spot logic); the Trading Post, Bomb Shop, and Curiosity Shop in West
  Clock Town;
  the Milk Bar, Bombers' Hideout, and Astral Observatory in East Clock Town; the Swamp Shooting
  Gallery on the road to the swamp; the Deku Palace butler race in Deku Palace; and Snowhead's
  Great Fairy in Snowhead (even though the apworld files it under `Snowhead Temple`). The other
  Great Fairy rewards follow their region (Great Bay's in Zora Cape, Stone Tower's in Ikana
  Canyon), and `Stone Tower (Inverted)` folds into Stone Tower.

## 7. Recomp solo sessions

- **Game:** the recomp game service: the converted logic, the zones, and each item's game ID,
  taken from its Archipelago ID. The whole inventory comes from what's been found: the starting
  items plus the items at checked locations. That's accurate because the mod never removes items,
  and shops only sell refills of what's been found (see `recomp-research.md`). Live counts the
  save held for MM3D, like keys used up or ammo, aren't available.
- **Source:** the solo source, from step 2's readers, and the recomp solo session layer.
- **Landing screen:** shown on first launch, if the last seed is missing, or when switching from
  the top bar. Three vertical banners side by side (MM3D, recomp solo, recomp multiworld), with
  art. Clicking a banner opens that session's file picker (`code.ips` or `_solo.zip`) or, for
  multiworld, the connect form. Each banner has its own short list of recent sessions (up to 3)
  underneath to resume in one click; the last opened session still auto-resumes on launch. Opening
  the screen from an active session keeps the current run open until a new one is chosen, with a
  "Back to tracker" button (and `Esc`) to return. File pickers remember the last folder used per
  mode, falling back on first pick to the standard OS default for recomp solo
  (`~/.config/Zelda64Recompiled/saves/mm_recomp_rando` on Linux,
  `%LOCALAPPDATA%\Zelda64Recompiled\saves\mm_recomp_rando` on Windows) if it exists.
- **Polling:** read the save twice a second, like the Azahar connection reads the game. Polling
  covers a save that doesn't exist yet, and disks where file watching is unreliable. A missing
  save waits for the session to start, and a half-written one waits for the next read.
- **Status:** the shared states get recomp's: waiting for the session to start (the save is still
  `null`), and tracking. Banners for each.
- Pick which icons the recomp shows (the 3DS icons, or N64 ones) once the rest works.

Check: play a solo seed from start to Clock Town's exit with the tracker open, and the inventory
matches the game's.

Built (checks, tests, and the build pass; the live play check is still open). Checked once against
the test seed's zip and save in a throwaway test: all 358 locations sort into zones, the 7 checked
show their items, and the inventory matches what the game's own save held (Ocarina, Kokiri Sword,
Hero's Shield, the two starting songs, 3 hearts, 1 Ocean Skulltula token). What shifted:

- `Game` gained `baseHearts`, the hearts before any heart item: 0 for MM3D, whose save reports the
  starting hearts, and 1 for recomp. With `held: null`, the tracker builds the inventory from an
  empty one plus what's been found.
- `recomp/game.ts` takes a `RecompSeed` (locations, starting items, settings), which the solo seed
  already is and the multiworld source can build. It keeps each seed's checks and logic input, so a
  poll only reruns logic. What a check needs counts the items at unchecked locations as still out
  there, which multiworld will replace with totals less what's been received.
- `recomp/item-names.ts` decodes each apworld item's code by its prefix, with exceptions by name for
  the progressive items (which use their first level's get-item ID) and the two tokens. A test
  checks every apworld item with an ID resolves to a name the rules or the tiles cover.
- Recomp checks keep their full apworld names, since the zones don't line up with a prefix the way
  MM3D's do.
- The solo source only publishes when the checked locations change, so the page and logic don't
  rerun twice a second. A file that isn't a zip gets its own message.
- Settings keep `recent` (one list, up to 3 of each kind, newest first) and `folders` (the last
  folder per kind), and build once in the app's runtime so IPC and the session share them. Recents
  only take sessions that loaded, the same as the last session.
- The landing screen follows the approved mockup, under the app's current name. The error banner's
  button opens it, so a missing or unreadable last seed leads back to it. Clicking the open session
  in a recent list just goes back to the tracker.
- Icons stay the 3DS ones for now.

## 8. Multiworld

- The multiworld source and session: connect to the Archipelago server with the `archipelago.js`
  TypeScript library as a `Tracker` client on the player's slot. Checked locations, received items,
  slot data, and names all come from the server, so no seed file is needed.
- **Connect form & disconnects:** clicking the multiworld banner opens a compact connect form
  (server `host:port`, slot name, optional password) and saves the room to multiworld's recent list.
  The server password goes in Electron's `safeStorage`, not in `settings.json`. If the room drops
  or hibernates, keep the last tracker state visible and show a disconnect banner with a Reconnect
  button.
- **Checked locations & received items:** call `LocationScouts` only on already-checked locations
  (never unchecked ones) so finished checks show what they held, even from before the tracker
  connected. A checked location's item can belong to another player, showing their name (and a
  generic icon if it's from another game). Inventory tiles received from another player show who
  sent them instead of jumping to a Termina check.
- What a check needs only suggests items still out there. Solo reads them from the seed; multiworld
  uses the fixed total count of every logic item (remembering the +1 copy `__init__.py` adds for
  Progressive Sword, Progressive Shield, and Progressive Wallet—so 3, 2, and 2) minus what's been
  received. Every logic-relevant item has the same total regardless of settings (settings only
  decide whether items are shuffled or locked in vanilla spots, and `skullsanity = ignore` also
  drops the Skulltula Token rules).

Built (checks, tests, and the build pass; live play check against an Archipelago server is still
open). What shifted:

- `scripts/convert-ap-logic.mts` now writes each item's `Items.py` `num_exist` `count` into
  `recomp/logic/generated/items.ts`, and `recomp/game.ts` adds `__init__.py`'s +1 copy for
  Progressive Sword, Progressive Shield, and Progressive Wallet to compute multiworld pool totals.
- `Progress` gained optional `received` and `scouted` fields so `RecompGame` and `Tracker` handle
  multiworld received items (attributed to `'starting'`, local checks, or `{ player }`) and
  incrementally scouted checked locations without changing MM3D or Recomp solo. `Tracker`'s needs
  cache key includes received items so incoming multiworld items invalidate cached check needs.
- `recomp/multiworld/passwords.ts` stores optional room passwords encrypted via Electron's
  `safeStorage` in `multiworld-passwords.json` in `userData` (falling back to in-memory-only when OS
  encryption isn't available).
- `recomp/multiworld/source.ts` sorts `allLocations` in apworld order so check IDs (and saved
  routes) stay stable across reconnects, keeps the last seed and progress visible if the connection
  drops or a reconnect attempt fails, and only saves rooms to recent sessions once connected.
- Items belonging to another game at a checked location show their name with `for <Player>` (`key:
  null`), and `Landing.svelte` reveals the compact connect form inline inside the Multiworld poster.

## Open questions

- Whether the app and README get a new name once it covers both games.
- Whether to keep following apworld updates past 0.9.5a, or pin each release like MM3D's v1.5.1.
