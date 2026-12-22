// THE MARK OVER A PROJECTILE: a "!" while a laid mine waits, a countdown while a
// fuse burns.
//
// The exe prints it from the projectile's arm of the object draw, 0x45E110, read
// to its `ret` (weapons/fire/mark-over-projectile.md): it splits on the
// projectile's STATE `[proj+0xB4]` (0x45E281..0x45E290) and prints in two of
// them and nothing in any other —
//
// - state 3, PARKED: a bare "!" (the string at 0x4D018C, 0x45E299);
// - state 1, the FUSE: "%d" of `(fuse − timer) / 25 + 1` (0x45E2D5, the divide
//   at 0x45E2E3..0x45E2EA) — whole seconds left, never 0.
//
// Which projectiles are ever in those states is off the rows (the note's
// § Which projectiles are in state 1 or state 3); this engine does not hold a
// projectile's state number, so it is answered here from what the engine does
// hold — a lob's row, its age and its fuse, a laid mine's arming, a trodden
// one's fuse. How it is DRAWN — one size on screen, hung on the point and hidden
// by what stands in front of it — is the scene's (three/projectileMarks.ts).
//
// ITS HEIGHTS ARE THE GROUND'S OWN UNIT, not `fromExeY`'s half of it: an exe
// vertical number is in the PMG's unit, so "an anchor 100 up is 100 up"
// (`terrain/height.md` § In the remake). Halved, a laid TNT's countdown hung
// inside the stick, which hid it (#1515). Undoing the halving
// everywhere is #811.
//
// Pure, seconds and game space (Y-DOWN), like the rest of lib/game.

import { FRAME_SECONDS, fromExeFrames } from './ballistics'
import { drawsNothing } from './droplet'
import { lobOf } from './grenade'
import type { Lobbed } from './grenade'
import { stillsOnTouch } from './laidCharge'
import type { Laid } from './mines'
import type { Tripped } from './trippedMine'
import { projectileCollider } from './projectileCollider'
import { bodyCentre } from './shellShove'
import type { ProjectileKind } from './waterContact'

/**
 * The kinds whose row puts them in state 1, the FUSE, and so under the
 * countdown: `[+0xA2]` = 2, entered at 0x4369ED once the arming count runs out
 * (or at once, 0x43203C). The grenade family 24..33, kinds 3, 21 and 37 —
 * though 21 is never drawn, so prints nothing (`lobMark`) —
 * the trodden mine 40/41, and TNT and SUPER TNT 52/53 (the same section of the
 * same note). Kind 22 is in the set because its row (0x4C23A0) says the fuse
 * too, but the exe never builds one: no call of the constructor 0x431F00 hands
 * it id 410 (`weapons/fire/projectile-builders.md`). A contact round sits in
 * state 2 and a rocket in 4: neither is here, and neither carries text.
 */
export const FUSED_KINDS: ReadonlySet<number> = new Set([
  3, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37, 40, 41, 52, 53
])

/** What the parked state prints: the string at 0x4D018C is `21 00`, a bare
 * "!" (0x45E299). */
export const PARKED_MARK = '!'

/** The countdown's divisor: `mul 0x51EB851F` then `shr edx, 3`, a divide by
 * 25 (0x45E2E3..0x45E2EA). */
export const MARK_DIVISOR = 25

/**
 * How far above the projectile's body's CENTRE the mark is anchored: `y + 100`
 * (0x45E2CE, 0x45E324) handed to the text's 3D anchor (0x430E90), `y` the body's
 * position, the point the model is drawn at (`weapons/fire/grenade-centre.md`
 * § The draw). Game space is Y-DOWN, so above is a SMALLER y.
 */
export const MARK_LIFT = 100

/**
 * How far over the place a lob is kept at its body's centre is. A laid thing is
 * kept at its box's underside, and half the box is over that: 64 for TNT
 * (0x4322A2), 96 for skill 38's charge (0x432296), 32 for a mine-layer
 * (0x432226; `weapons/laid-charge-rest.md` § Born with its box in the ground).
 * Taken off the collider here, because `chargeHalfHeight`
 * (lib/game/laidCharge.ts) halves it once more (#811).
 */
function centreUp(shot: Lobbed, kind: ProjectileKind): number {
  const collider = projectileCollider(kind)
  if (stillsOnTouch(kind) && 'box' in collider) return collider.box[1] / 2
  // Y-down: the centre over the place is the smaller y.
  return shot.y - bodyCentre(shot, kind).y
}

/**
 * The figure a fuse with `seconds` left prints: `(fuse − timer) / 25 + 1`
 * (0x45E2D5..0x45E2EA). `fuse − timer` is the frames state 1 has left, which is
 * what every fuse in this engine counts down in seconds; the divide is a whole
 * one, so the figure never reaches 0.
 */
export function countdownFigure(seconds: number): number {
  // Frames left as the exe's counter holds them: it steps once a frame and
  // holds its value through that frame, so a fuse entered with 150 left reads
  // 150 until a whole frame has passed — up, not down. (The hair taken off is a
  // float's drift after many steps, not a frame.)
  const frames = Math.max(0, Math.ceil(seconds / FRAME_SECONDS - 1e-6))
  return Math.floor(frames / MARK_DIVISOR) + 1
}

/**
 * What a lob prints, or null for nothing.
 *
 * A kind in state 1 prints its countdown once its arming count is over — state
 * 0 prints nothing (0x45E290 sends every other state past the text) — and a
 * contact round or a rocket never prints. A DOUSED one has stopped: its fuse no
 * longer burns in this engine (lib/game/lobs.ts), so it prints nothing either.
 */
export function lobMark(shot: Lobbed): string | null {
  const row = lobOf(shot.skill)
  if (row === null) {
    console.warn(`projectileMark: a lob of skill ${shot.skill} has no row`)
    return null
  }
  if (shot.doused) return null
  // …and a projectile nothing draws prints nothing: the text is the
  // projectile's own draw's, 0x45E110, behind the gate `[obj+0x30]` that a
  // fire-rain droplet's constructor arm clears (0x4324F2;
  // `weapons/mines/exclamation-mark.md`, `effects/fire-rain-flame.md`).
  if (drawsNothing(row.kind)) return null
  // A MINE-LAYER in the air — the MINE SHELL's — is in state 3 once its
  // arming is up, and prints the "!" a laid one does.
  if (row.lays === true) return shot.age < fromExeFrames(row.arming) ? null : PARKED_MARK
  if (!FUSED_KINDS.has(row.kind)) return null
  if (shot.age < fromExeFrames(row.arming)) return null
  return String(countdownFigure(shot.fuse))
}

/**
 * What a laid mine prints. It is the one projectile here in state 3: kinds 38
 * and 39, the mine laid by skills 35/36, carry `[+0xA2]` = 1 (the note's § Which
 * projectiles are in state 1 or state 3, off 0x4C2030). Nothing while its arming
 * count of 25 runs (state 0), then a "!" — state 3 from 0x4369C6, right after
 * the L_MINETR click — until it plants at the turn's end. The MINE SHELL's
 * children are the same kind and print the same, in the air (`lobMark`) and
 * once down.
 */
export const laidMark = (mine: Laid): string | null => (mine.arming > 0 ? null : PARKED_MARK)

/**
 * What a mine going off prints — trodden on (kinds 40/41, no arming: straight
 * into state 1, 0x43203C) or laid and refused its tile (state 1 at 0x43759D):
 * its countdown, for as long as it is in state 1. Nothing on the frame of state
 * 6 before the blast, and nothing for one a round set off, which is in state 6
 * from the start.
 *
 * One the water has put out stays in state 1 with its count standing, and
 * prints on until the frame its sink runs out makes it 6 (0x435FF0): the text
 * asks for the state alone (0x45E290).
 */
export function trippedMark(mine: Tripped): string | null {
  const burning = mine.left >= 0 && (mine.sink === null || mine.sink.frames > 0)
  return burning ? String(countdownFigure(fromExeFrames(mine.left))) : null
}

/** One mark the battle shows, over the projectile kept at (x, y, z): its place,
 * which is its own body's centre only where `up` is 0. */
export interface ProjectileMark {
  /** The lob it hangs over, by id, so it is drawn where that lob is drawn; null
   * over a mine, which does not move. */
  lob: Lobbed['id'] | null
  x: number
  y: number
  z: number
  /** How far over that place its body's centre is, game units: what `MARK_LIFT`
   * is counted from. */
  up: number
  /** What it prints: `PARKED_MARK` or a figure. */
  text: string
}

/** Every mark the battle shows this frame: the lobs', the laid mines' and the
 * counting mines'. The draw asks no side, class or pig on turn
 * (weapons/laid-mine-draw.md, 0x45E110), so neither does this. */
export function projectileMarks(
  lobs: readonly Lobbed[],
  laid: readonly Laid[],
  tripped: readonly Tripped[]
): ProjectileMark[] {
  const out: ProjectileMark[] = []
  for (const shot of lobs) {
    const text = lobMark(shot)
    const row = lobOf(shot.skill)
    // One with no row prints nothing, and `lobMark` has said so.
    if (text === null || row === null) continue
    out.push({ lob: shot.id, x: shot.x, y: shot.y, z: shot.z, up: centreUp(shot, row.kind), text })
  }
  // A mine's place is its box's underside, and its mark is hung from there for
  // now, half the box too low (#1518).
  for (const mine of laid) {
    const text = laidMark(mine)
    if (text !== null) out.push({ lob: null, x: mine.x, y: mine.y, z: mine.z, up: 0, text })
  }
  for (const mine of tripped) {
    const text = trippedMark(mine)
    if (text !== null) out.push({ lob: null, x: mine.x, y: mine.y, z: mine.z, up: 0, text })
  }
  return out
}
