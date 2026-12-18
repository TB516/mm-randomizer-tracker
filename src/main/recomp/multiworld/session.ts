import { Effect, Layer } from 'effect';

import type { SessionChoice } from '../../../shared/tracker-state';
import { makeTracker, Tracker } from '../../tracker';
import { RecompGame } from '../game';
import { RecompMultiworldSource } from './source';

/**
 * A recomp multiworld session: an Archipelago server connection on the player's slot, with recomp's
 * game.
 *
 * @param choice - The multiworld room to connect to.
 * @param password - Optional room password (empty string when none).
 * @returns Its tracker, which stays connected until the layer's scope closes.
 */
export const recompMultiworldSession = (
  choice: Extract<SessionChoice, { kind: 'recomp-multiworld' }>,
  password: string
) =>
  Layer.effect(
    Tracker,
    Effect.gen(function* () {
      return yield* makeTracker(choice, yield* RecompMultiworldSource, yield* RecompGame);
    })
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        RecompMultiworldSource.layer({
          address: choice.address,
          slot: choice.slot,
          password
        }),
        RecompGame.layer
      )
    )
  );
