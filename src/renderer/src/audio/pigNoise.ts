// WHAT A PIG SOUNDS LIKE at the two moments its own voice can be replaced by
// a noise: the TOP OF ITS TURN and its DEATH.
//
// Both moments are one arm of the exe that tests a few bits before it asks
// for a voice line (audio/pigVoice.ts), and a bit up means a bank sound
// (audio/battle.ts) is played INSTEAD — never both, and the line's rotation
// is not stepped when it is skipped:
//
// - the turn's opening, `Pig::React(7)` (0x4724DA, `anim/idle.md` row 7),
//   split on the side's kind at 0x4724E2 (`army/team-kind.md`: 0 the local
//   human, 1 a remote one, 2 the computer): a HUMAN's pig speaks a line off
//   its health, the COMPUTER's hums P_HMMM — and with the gas's bit up,
//   either plays **P_SICK** instead (0x47262C at 90, or 0x4725B4 at 60 when
//   the human's pig is inside a vehicle or a building). The same shelter
//   test halves the LINE: 50 rather than 100 (0x4724FE, 0x47255B,
//   `speech/pigs.md`);
// - the dying arm (0x46F840..0x46F965): a pig dying in the water gurgles
//   P_DROWN (0x46f854) and skips the rest; otherwise the gas's bit (0x46F881)
//   plays **P_SICK** (0x46F920) and jumps past the death line.
//
// So a poisoned pig does not cough: `P_COUGH1` is on no clip and never plays
// (`anim/faces.md`, 0x473A1B). Pure: which noise, not the playing of it.

import { BATTLE_SOUNDS } from './battle'
import type { Cue } from './battle'
import { LINE_VOLUME, SHELTERED_TURN_VOLUME } from './pigVoice'
import type { BattleEvent } from '../../../lib/game/events'

type TurnBegan = Extract<BattleEvent, { kind: 'turnBegan' }>
type Dying = Extract<BattleEvent, { kind: 'dying' }>

/** Either the pig SPEAKS its own line (audio/pigVoice.ts), at this volume,
 * or a bank sound is played in its place. */
export type PigNoise = { speaks: true; volume: Cue['volume'] } | { speaks: false; cue: Cue }

const speaks = (volume: Cue['volume']): PigNoise => ({ speaks: true, volume })
const instead = (cue: Cue): PigNoise => ({ speaks: false, cue })

/**
 * The top of a turn. `computer` is the exe's split on the side's kind, 2
 * against the rest (0x4724E2, lib/game/events.ts `turnBegan`): the computer's
 * pig hums (0x4725BE), a human's speaks; the poison overrides both, and only
 * the human's arm tests the shelter (0x4724FE). The table is read at the
 * call, so a `pow.sfx` rebind is heard.
 */
export function turnNoise(turn: Pick<TurnBegan, 'computer' | 'poisoned' | 'sheltered'>): PigNoise {
  if (turn.computer) return instead(turn.poisoned ? BATTLE_SOUNDS.sick : BATTLE_SOUNDS.ready)
  if (!turn.poisoned) return speaks(turn.sheltered ? SHELTERED_TURN_VOLUME : LINE_VOLUME)
  return instead(turn.sheltered ? BATTLE_SOUNDS.sickSheltered : BATTLE_SOUNDS.sick)
}

/** The dying clip starting: the drown first, then the poison, then the line. */
export function deathNoise(death: Pick<Dying, 'wet' | 'poisoned'>): PigNoise {
  if (death.wet) return instead(BATTLE_SOUNDS.drown)
  if (death.poisoned) return instead(BATTLE_SOUNDS.sickDying)
  return speaks(LINE_VOLUME)
}
