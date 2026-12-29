// THE CROSSES of the targeting view: while the camera is in mode 9 (34 HOMING MISSILE,
// 57 SPECIAL OPS and the air strikes 58 and 59) no pig is drawn, and an X in its skin's
// colour stands at the feet of each in its place. Which pig has one, where, and in what.
//
// `[exe]` `weapons/targeting.md` § The flag over each pig, in the disasm repo:
// `Pig::Draw`'s arm for mode 9, 0x440B34..0x440C23.
//
// Pure. Game space, Y-down. The drawing is three/targetCrossArt.ts.

import type { Pig } from './game'
import { skinOf } from './nations'
import { PIG_HALF, pigMiddle } from './pigBox'
import type { Point } from './pose'
import { BLINK_FRAMES, HIDDEN_CLASSES } from './scanner'
import { unseen } from './snapshot'
import type { PigShot } from './snapshot'

/** The archive the X is in and its only picture (0x485344..0x485362), by the name
 * `loadTims` gives it. */
export const CROSS_ARCHIVE = 'Language/Tims/FLAGTIMS.MAD'
export const CROSS_IMAGE = 'cross'

/** How many pixels of the battle's picture an X is across, at any height of the camera and
 * in any picture: the image's 24 less one, halved whole to either side of the point
 * (0x440BC8, 0x440BCE; `_d3d.dll` 0x1000F1DA..0x1000F218). */
export const CROSS_SIDE = 22

/** How far from the eye an X stands in the depth, whatever its pig's own distance: every
 * corner has the z 0.0001526 (`_d3d.dll` 0x1000F3C7..0x1000F401). So nothing of the field
 * hides it. */
export const CROSS_DEPTH = 76

/**
 * The X's colour by the pig's SKIN, bytes, the table 0x4C2E78 read at 0x440BD8..0x440C01.
 *
 * The table has six rows. The seventh, Team Lard's, is what lies after it, the words at
 * 0x4C2E9C..0x4C2EA0, whose low bytes come out this blue: the exe's defect, built as it is
 * (docs/facts/exe-fixes.md).
 */
const CROSS_COLOURS: readonly (readonly [number, number, number])[] = [
  [0, 128, 0],
  [96, 255, 255],
  [0, 0, 255],
  [128, 128, 128],
  [255, 0, 0],
  [255, 255, 0],
  [0, 39, 211]
]

/** The colour of this nation's X. */
export const crossColour = (nation: Pig['nation']): readonly [number, number, number] => CROSS_COLOURS[skinOf(nation)]

/** Whether the X of the pig on turn is up at `turnClock`, whole hundredths since the turn
 * began: bit 0x40 of the battle clock down (0x440B40), so for the first 0.64 s of the turn
 * and of every 1.28 s after. */
export const crossBlinksUp = (turnClock: number): boolean => (turnClock & BLINK_FRAMES) === 0

/** Whose X is asked about. */
export interface CrossPig {
  pigClass: Pig['pigClass']
  /** Whether it is the pig on turn, and whether its side is the one on turn. */
  onTurn: boolean
  ownTurn: boolean
}

/**
 * Whether a pig has an X now. The pig on turn's blinks, whatever its class (0x440B3B). A
 * scout, a sniper or a spy of a side not on turn has none (0x440B7E..0x440B96). Any other's
 * is steady.
 *
 * A pig with its drawn byte down has none, unless it sits in a mount (0x44E43E..0x44E4F7):
 * hidden by HIDE, aboard an airship, dead in a mount. A dead one on the field has its own as
 * long as its body lies there (0x440A4D).
 */
export function hasCross(shot: PigShot, { pigClass, onTurn, ownTurn }: CrossPig, turnClock: number): boolean {
  if (shot.seat === null && unseen(shot)) return false
  if (onTurn) return crossBlinksUp(turnClock)
  return ownTurn || !HIDDEN_CLASSES.has(pigClass)
}

/**
 * Where an X's middle is: the pig's feet, its body's point cut to whole units with the
 * half of its height off it (0x440AAA..0x440B1E). A pig in a mount has its body at the
 * mount's, `seat`, whatever height its own feet were left at.
 */
export function crossAt(feet: Point, seat: PigShot['seat']): Point {
  const body = seat ?? pigMiddle(feet)
  return { x: Math.trunc(body.x), y: Math.trunc(body.y) + PIG_HALF[1], z: Math.trunc(body.z) }
}
