import { Effect, Layer } from 'effect';

import type { SessionChoice } from '../../shared/tracker-state';
import { makeTracker, Tracker } from '../tracker';
import { Mm3dGame } from './game';
import { Mm3dSource } from './source';

/**
 * An MM3D session: the seed's `code.ips` and Azahar, with MM3D's game.
 *
 * @param choice - The session to open.
 * @returns Its tracker, which reaches Azahar until the layer's scope closes.
 */
export const mm3dSession = (choice: Extract<SessionChoice, { kind: 'mm3d' }>) =>
  Layer.effect(
    Tracker,
    Effect.gen(function* () {
      return yield* makeTracker(choice, yield* Mm3dSource, yield* Mm3dGame);
    })
  ).pipe(Layer.provide(Layer.mergeAll(Mm3dSource.layer(choice.path), Mm3dGame.layer)));
