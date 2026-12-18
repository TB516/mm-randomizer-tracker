import { Schema } from 'effect';

/**
 * The settings the rules read, from the seed's slot data (`fill_slot_data` in the apworld's
 * `__init__.py`). Solo seeds and the Archipelago server both give the slot data.
 *
 * `logic_difficulty` isn't read: as with MM3D, the tracker follows the rules for both normal and
 * no logic.
 */
export const LogicSettings = Schema.Struct({
  /** Boss remains needed to reach the Moon after playing Oath to Order. */
  moonRemainsRequired: Schema.Int,
  /** Boss remains needed to fight Majora. */
  majoraRemainsRequired: Schema.Int,
  /** Each Spider House's tokens needed for its reward. */
  requiredSkullTokens: Schema.Int,
  /** Each temple's stray fairies needed for its Great Fairy's reward. */
  requiredStrayFairies: Schema.Int,
  /** Whether a boss's remains open its warp, so the boss can be reached again without the temple. */
  remainsAllowBossWarps: Schema.BooleanFromBit,
  /** Each shop slot's price, by the apworld's shop ID. Empty without Shopsanity. */
  shopPrices: Schema.Array(Schema.Int),
  /** 0 keeps tokens in the Spider Houses, 1 shuffles them, and 2 leaves the Spider Houses out. */
  skullsanity: Schema.Literals([0, 1, 2])
}).pipe(
  Schema.encodeKeys({
    moonRemainsRequired: 'moon_remains_required',
    majoraRemainsRequired: 'majora_remains_required',
    requiredSkullTokens: 'required_skull_tokens',
    requiredStrayFairies: 'required_stray_fairies',
    remainsAllowBossWarps: 'remains_allow_boss_warps',
    shopPrices: 'shop_prices_ints'
  })
);

export type LogicSettings = typeof LogicSettings.Type;
