import { Effect, Layer } from 'effect';

import type { SessionChoice } from '../../../shared/tracker-state';
import { makeTracker, Tracker } from '../../tracker';
import { RecompGame } from '../game';
import { RecompSoloSource } from './source';

/**
 * A recomp solo session: the seed's `AP_<seed>_solo.zip` and its save, with recomp's game.
 *
 * @param choice - The session to open.
 * @returns Its tracker, which reads the save until the layer's scope closes.
 */
export const recompSoloSession = (choice: Extract<SessionChoice, { kind: 'recomp-solo' }>) =>
  Layer.effect(
    Tracker,
    Effect.gen(function* () {
      return yield* makeTracker(choice, yield* RecompSoloSource, yield* RecompGame);
    })
  ).pipe(Layer.provide(Layer.mergeAll(RecompSoloSource.layer(choice.path), RecompGame.layer)));
