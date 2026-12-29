// A BREAKABLE PIECE KNOCKED LOOSE BY A BUMP: by a hull driven into it, or by a pig
// walking home. Nothing else that touches one at rest moves it.
//
// `[exe]` **The hull**: the vehicle's arm of the breakable's own `OnHit` 0x48EA80
// (0x48EB46..0x48EE0D, `objects/vehicle-touch.md` § The vehicle arm). It answers the
// hull the acting pig drives, on a frame the drive ran, and moves only a piece asleep
// that something has loosened before (`[obj+0x89]` 0, 0x48EBC6..0x48EBCE): woken, it
// leaves at 64 a frame along the line from the hull's middle to its own, with a spin
// of 0.09 about its own z (0x48EE0D). A piece as it was built only stops the hull.
//
// `[exe]` **The pig walking home**: the arm of `Pig::OnHit` that tosses a hull and a
// pig (0x4773AD..0x477539; toss.ts, homeThrow.ts), which asks nothing about the piece:
// it is woken whatever state it is in, thrown 64 a frame at 45 degrees along the
// bearing from the pig, and hurt for a point, on every frame of the touch.
//
// `[exe]` **What a hull's touch costs**: the arm falls into the tail every toucher's
// contact ends in (0x48EE12..0x48EF32), and so does any other gather of a vehicle's, a
// settling one's or one's in the air: an awake piece, one just shoved among them, pays an
// eighth of a point, or all it has once it has been awake 100 updates. A piece at rest pays
// nothing. The tail's thud is by the contact's speed (lib/game/pieceThud.ts), which is
// the piece's own against a hull driven or settling, no velocity being in its body, and
// 0 for the piece the arm shoves: it was at rest when the two met.
// **A dead pig's BOOTS** go at the drive's touch, whatever state they are in, in
// grey smoke and without a noise (0x48EB87..0x48EB8F).
//
// `[gap]` A pig's touch ends in that tail as well (0x48EAF0..0x48EAFA), out of its own
// walk (0x46B753): the thud and the eighth of a point. Here the pig walking home charges
// its point alone, and any other pig's walk does nothing to a loose piece: #950.
//
// `[gap]` The walking pig's crate is #1586's.

import { FRAME_SECONDS } from '../ballistics'
import type { Pig } from '../game'
import type { Building } from '../indoors'
import { orientedOf } from '../obstacles'
import { overlap } from '../orientedBox'
import type { Vec } from '../orientedBox'
import { pigBoxOn } from '../pigBox'
import type { Point } from '../pose'
import { DAMAGE_UNIT } from '../projectile'
import { spinAboutOwnZ } from '../propBody'
import { BOOTS_MODEL } from '../targets'
import type { Target } from '../targets'
import { flingVelocity } from '../tumble'
import type { BattleCore } from './core'
import { HOME_THROW_DAMAGE, HOME_THROW_SPEED, TRIED_EARLY, touchDue } from './homeThrow'

/** How hard a hull shoves it, units a frame (0x48EE0D). */
const HULL_SHOVE = 0x40

const pieceOf = ({ scenery, targets }: BattleCore, id: Target['id']): Target | null =>
  targets.find((one) => one.id === id && !one.bodiless && !scenery.absent(id)) ?? null

const STILL: Vec = { x: 0, y: 0, z: 0 }

/** The gather of a vehicle going at `velocity`, which only one in the air has, has
 * touched these of the map's things: the awake pieces among them pay for it, once a frame
 * however many steps the remake takes in one. `inUpdate` when it is the gather of the
 * vehicle's own update, driven or settling (0x49E913), and not the world step's sweep of
 * one in the air. */
export const scuffPieces = (
  core: BattleCore,
  hull: Building['id'],
  met: readonly Target['id'][],
  { velocity = STILL, inUpdate = false }: { velocity?: Vec; inUpdate?: boolean } = {}
): void => {
  for (const id of met) {
    if (!core.woken.drawn().some((one) => one.id === id)) continue
    if (touchDue(core.state, `hull ${hull}:piece ${id}`)) core.woken.touched(id, velocity, inUpdate ? hull : null)
  }
}

/** The driven hull `driven`, its middle at `hull`, has touched these of the map's things. */
export const shovePieces = (core: BattleCore, driven: Building['id'], hull: Vec, met: readonly Target['id'][]): void => {
  for (const id of met) {
    const piece = pieceOf(core, id)
    if (piece !== null && piece.built === BOOTS_MODEL) {
      core.woken.finish(id)
      continue
    }
    if (piece === null || piece.atRest || core.woken.drawn().some((one) => one.id === id)) continue
    const body = core.woken.wake(id, driven)
    if (body === null) continue
    scuffPieces(core, driven, [id], { inUpdate: true })
    const away = { x: body.x - hull.x, y: body.y - hull.y, z: body.z - hull.z }
    const by = HULL_SHOVE / Math.max(1, Math.hypot(away.x, away.y, away.z))
    body.velocity = { x: away.x * by, y: away.y * by, z: away.z * by }
    body.spin = spinAboutOwnZ(body)
  }
}

/**
 * **A pig walking home steps into a piece**: `at` is where its step was tried,
 * feet at the height they had, as `runIntoHull` has it.
 */
export const runIntoPieces = (core: BattleCore, walker: Pig, at: Point): void => {
  const { scenery, state, woken } = core
  const pig = pigBoxOn(at)
  for (const box of scenery.obstacles.around(at.x, at.z, Math.hypot(...pig.half))) {
    const piece = pieceOf(core, box.id)
    if (piece === null || !overlap(pig, orientedOf(box))) continue
    if (!touchDue(state, `${walker.id}:piece ${box.id}`, TRIED_EARLY)) continue
    // A fixed piece refuses the point as it does the wake (0x48D999), and with ten
    // bodies awake the wake has broken the piece already.
    const body = woken.wake(box.id, core.game.recordOf(walker.id))
    if (body === null) continue
    const bearing = Math.atan2(body.x - walker.position.x, body.z - walker.position.z)
    const { vx, vy, vz } = flingVelocity(HOME_THROW_SPEED, bearing)
    body.velocity = { x: vx * FRAME_SECONDS, y: vy * FRAME_SECONDS, z: vz * FRAME_SECONDS }
    woken.hurt(box.id, HOME_THROW_DAMAGE / DAMAGE_UNIT)
  }
}
