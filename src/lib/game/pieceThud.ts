// THE THUD OF A LOOSE PIECE OF SCENERY: which sound, how loud, how often.
//
// `[exe]` Both of the breakable's contact slots end in it, the ground's 0x48E8D0
// (0x48E97F..0x48EA38) and the one for a body 0x48EA80 (0x48EE4F..0x48EF08), with the
// same gates and the same numbers (`objects/prop-thud.md`):
//
// - the contact's speed, chopped to whole units a frame, is over 10, and the piece's
//   count `[obj+0xAC]` over 3. The count goes up on every update the piece has
//   (0x48DC33..0x48DC42) and the thud puts it back to 0, so it is heard at most once in
//   four frames. One knocked loose from rest is first heard four frames after the frame
//   of its wake, or five: whether its own update still came in that frame
//   (lib/game/wokenPieces.ts, `updateToCome`);
// - the volume is a tenth of that speed, up to 60, and the pitch 100 and `rand()` & 63;
// - **which sound is decided by the piece's place in the name table**: kinds under 0x4E
//   thud, 30 I_PICKUP, and the rest rustle, 52 P_BUSH. The code goes on to ask about two
//   more ranges, and that question never decides anything (0x48E9A5..0x48E9AD,
//   0x48EE75..0x48EE7D): a defect, kept as it is (docs/facts/exe-fixes.md). So BUSH1 and
//   BUSH2 thud like a crate and every wall, floor and roof rustles like a bush.
//
// Pure data and arithmetic.

import type { MapObject } from '../formats/pog'
import { isStructure } from './breakable'

/** The speed a contact must be OVER, units a frame (0x48E97F, 0x48EE4F). */
const THUD_SPEED = 10
/** The count it must be OVER (0x48E988, 0x48EE58). */
const THUD_GAP = 3
/** The loudest it is (0x48E9BB, 0x48EE84). */
const THUD_LOUDEST = 0x3c
/** The pitch: 100 and up to 63 more (0x48E9E5..0x48E9E7, 0x48EEB5..0x48EEB7). */
export const THUD_PITCH = 100
export const THUD_JITTER = 63

/** The kinds 0x4E to 0x6D by the name table 0x4D9680: the greenery from BUSH3 on. After
 * them come the building sets alone, 0x6E to 0x15F (`isStructure`). */
const GREENERY = new Set([
  'BUSH3', 'STUMP1', 'STUMP2', 'TREEB', 'TREEG', 'TREEP', 'TREEPA', 'TREEW', 'CACTUS', 'CACT2',
  'BUSH1H', 'BUSH2H', 'BUSH3H', 'TREEBH', 'TREEBH1', 'TREEGH', 'TREEGH1', 'TREEGH2', 'TREEPH',
  'TREEPH1', 'TREEPH2', 'TREEPAH', 'TREEPAH1', 'TREEPAH2', 'TREEWH', 'TREEWH1', 'FLOWERS',
  'FLOWERS2', 'FLOWERS3', 'GRASS', 'GRASS1', 'GRASS2'
])

/** Whether a piece of this model rustles, P_BUSH, where the others thud (0x48E9A0,
 * 0x48EE70). */
export const rustles = (name: MapObject['name']): boolean => GREENERY.has(name.toUpperCase()) || isStructure(name)

/** The machines, whose update runs from the start of the battle (`[obj+0x50]`, 0x48D1F0,
 * 0x48D254). Any other piece has none until it is nudged or woken. */
const MACHINES = new Set([
  'WIN_SH', 'WIN_SV', 'WIND2H', 'WIND2V', 'SWILLARM', 'SWILL2', 'SW2ARM', 'PIST', 'WATWHE', 'RADAR'
])

/** The chimneys, which have one update, the battle's first, and switch it off in it
 * (0x48DF2D, 0x48E21C; `effects/chimney-smoke.md`). */
const CHIMNEYS = new Set(['CHIM', 'SWILL1', 'CHIM2'])

/** Its count while nothing has touched it: 0 (0x48D0ED), but a machine's is long past
 * the gate and a chimney's is 1. */
export const countAtRest = (name: MapObject['name']): number => {
  const kind = name.toUpperCase()
  if (MACHINES.has(kind)) return THUD_GAP + 1
  return CHIMNEYS.has(kind) ? 1 : 0
}

/** How loud a contact at `speed`, units a frame, is with the count at `count`; null when
 * it is not heard. */
export function thudVolume(speed: number, count: number): number | null {
  const whole = Math.trunc(speed)
  if (whole <= THUD_SPEED || count <= THUD_GAP) return null
  return Math.min(THUD_LOUDEST, Math.trunc(whole / 10))
}
