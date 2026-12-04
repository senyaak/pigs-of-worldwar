// THE STICK IN PLAY — what the battle input handler makes of a joystick's two
// bytes when no walk key is down: the walk and the turn, as the keys' own
// axes (`frontend/analog-input.md` § The readers, axis by axis; the handler
// 0x492820).
//
// The bytes are lib/game/stick.ts's. The walk and the turn go to the same
// `Pig::Walk` and slot +0x20 the keys reach, so whatever the pig is in — a
// hull, a gun — takes them the way it takes the keys' (`objects/vehicles.md`
// § Where the input reaches it). The aim is never driven: byte 3 is always 0
// on the PC (0x492DAF..0x492DC9).
//
// Pure: numbers in, numbers out.

import type { Intent } from './controls'
import { TURN_REQUEST } from './locomotion'
import type { StickByte, StickBytes } from './stick'

/** Every reader halves a byte toward zero first (`cdq; sub; sar 1`,
 * 0x492829..0x492851). */
const half = (byte: StickByte): number => Math.trunc(byte / 2)

/**
 * The walk, as a share of the keys' request: Y halved and negated
 * (0x492841..0x49284C) — forward is Y below 0 — and, for a side played at this
 * machine, snapped to ±0x40 by its sign (0x492D55..0x492D6E), which is the
 * walk keys' own 0x40 (0x492BCC, 0x492BDF). So any push walks at full speed.
 * A half of 0 calls nothing (0x492D3E).
 */
export function stickWalk(y: StickByte): Intent['walk'] {
  const walk = -half(y)
  if (walk > 0) return 1
  if (walk < 0) return -1
  return 0
}

/**
 * The turn, as a share of a held key's `TURN_REQUEST`: X halved, then halved
 * again toward zero, into slot +0x20 (0x492D84..0x492DA1) — the same sign as
 * the right key's (0x492C8D), so right on the stick turns right. At most 31,
 * at the smallest push (byte 8) 2. A half of 0 calls nothing (0x492D88).
 */
export function stickTurn(x: StickByte): Intent['turn'] {
  const request = Math.trunc(half(x) / 2)
  return request === 0 ? 0 : request / TURN_REQUEST
}

/** The walk and the turn of one pass's bytes. */
export function stickDrive(stick: StickBytes): Pick<Intent, 'walk' | 'turn'> {
  const [x, y] = stick
  return { walk: stickWalk(y), turn: stickTurn(x) }
}
