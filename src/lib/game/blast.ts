// A BLAST: what an explosion takes off everything around it.
//
// This was the body of `lobs.ts` and belonged to grenades alone. A MINE wants
// exactly the same thing — a point, a core damage and a reach, and then every
// pig and every dummy inside it takes its share (lib/game/mines.ts) — and the
// only honest way to give it one was to stop the grenade owning it.
//
// The DAMAGE's falloff stays in `grenade.ts` beside the exe reading it came
// from (`blastFalloff`): a core of 512 units at full damage, then linear down to a
// quarter at 512 and its reach. The THROW runs the sweep's own, which has no core
// (`sweepFalloff`, lib/game/blastPush.ts).
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { catches, catchesPig } from './blastCatch'
import { blastFalloff, blastRadius, falloffRange } from './grenade'
import { blastPush, sweepFalloff } from './blastPush'
import type { Velocity } from './tumble'
import { DAMAGE_UNIT } from './projectile'
import { fromExeSpeed } from './ballistics'
import { heal, hurtPig, isDead, maxHealthFor } from './health'
import { blowExertion, exert } from './exertion'
import { PieceHit, takeDamage } from './pieceDamage'
import { originY } from './body'
import type { Oriented } from './orientedBox'
import type { Point } from './pose'
import { PROP_MASS } from './propBody'
import type { PropBody } from './propBody'
import type { Pig } from './game'
import type { Target } from './targets'
import type { Disguises } from './disguise'
import type { Emit } from './events'
import { blastSmoke } from './hurtSmoke'
import { hurtsBuildings, wreckCharge } from './wreck'
import type { Wreckable, Wrecks } from './wreck'
import { blastOnHull } from './hullDamage'
import { blastSpin } from './spin'
import type { Spin } from './spin'
import type { Random } from './random'
import { hiddenFrom } from './blastSight'
import type { Seen, SightWorld } from './blastSight'
import { sweepPickups } from './sweptPickups'
import type { SweptPickups } from './sweptPickups'

/** What a blast is, once everything about WHERE it came from is forgotten. */
export interface Charge {
  /** Points at the core, in 128ths — a row's +0x0C (lib/game/projectile.ts). */
  damage: number
  /** How far the falloff runs on a PIG: `blastRange(row)` for a lob, and the same
   * arithmetic off its own row for anything else. Another body's is its own size's
   * (`falloffRange`, lib/game/grenade.ts). */
  reach: number
  /**
   * The EFFECT id its destructor spawns — what the bang looks like.
   *
   * It belongs to the charge because that is where the exe keeps it: a projectile
   * row's destructor arm names one id, and the two mine rows differ in nothing
   * ELSE (0x433cd0 and 0x433d1f against a lob's 0x432e75). Two ids here, and they
   * read two different parameter rows: **0x54 → row 0** for a grenade, **0x4c →
   * row 14** for a mine (lib/game/effects.ts). Anything without one still hurts
   * and simply looks like a grenade.
   */
  effect?: number
  /**
   * **How hard it THROWS** — a row's +0x08, the column `weapons/fire.md` calls
   * FORCE and the effect keeps at `[eff+0x64]` (`flingSpeed`).
   *
   * Absent or zero throws nobody, which is not a default so much as a
   * behaviour: the gases and the medicine ball carry a real 0 in that column,
   * and a blast raised by something with no row of its own says so by leaving
   * it out.
   */
  force?: number
  /**
   * Whatever raised it has made its own noise already, so the blast is silent
   * (`blasted.quiet`): a building's dead arm plays E_1 itself and the effect it
   * raises plays nothing (lib/game/wreck.ts, `wreckCharge`).
   */
  quiet?: true
  /**
   * Nobody's weapon went off and the turn goes on through it, so the battle opens no
   * wait on it or on what it breaks (`blasted.unwatched`): a crate a vehicle drove into
   * (lib/game/crateBlast.ts), a pig drowned in a mount (lib/game/corpses.ts).
   */
  unwatched?: true
}

/** What a GRENADE's destructor spawns (0x432e75) — parameter row 0. */
export const LOB_EFFECT_ID = 0x54
/** …and what a MINE's does (0x433cd0/0x433d1f) — parameter row 14. */
export const MINE_EFFECT_ID = 0x4c
/** …and the MEDICINE BALL's (0x4331D1) — parameter row 4, the one burst in
 * the game that heals (`mend` below). The id is in the GAS group's phantom
 * flags, which is what makes it push nobody and ignore line of sight. */
export const HEAL_EFFECT_ID = 0x60
/** …and what a pig taking itself out spawns (0x47cc37) — skill 51 has no
 * projectile and therefore no row, so its id lives here beside the mine's
 * (lib/game/suicide.ts carries the damage and the range). */
export const SUICIDE_EFFECT_ID = 0x56
/** …and the JETPACK's pack coming down (0x434F91) — parameter row 1, the
 * shells' row. Its numbers are its row's (lib/game/jetpack.ts). */
export const JETPACK_EFFECT_ID = 0x52
/** …and the HOMING MISSILE's burst (0x433182) — parameter row 16, the fan of
 * smoke jets. Its numbers are its row's (lib/game/homing.ts). */
export const HOMING_EFFECT_ID = 0x49
/** …and the GUIDED MISSILE's (0x433133) — parameter row 16 as well. Its
 * numbers are its row's (lib/game/guided.ts). */
export const GUIDED_EFFECT_ID = 0x48
// The CLUSTER's own pop (0x46), its bomblet's (0x47), the MORTAR's (0x58) and
// its sub-shell's (0x4A) stood here too and are on their ROWS now
// (lib/game/grenade.ts, `Lob.effect`) — one home per id, beside the numbers
// the same destructor reads. What is left here is what no row carries: the
// family default, the mine's, and the heal the ear and the camera tell apart.

/** Everything a blast can catch. The same four fields the bullets and the blade
 * take, and the SAME dummy array — a list of its own means a dummy dies twice
 * (lib/game/targets.ts). */
export interface BlastWorld {
  pigs: () => Pig[]
  targets: Target[]
  /** Whether the map SCRIPT has placed this dummy yet (lib/game/script.ts). */
  present: (id: number) => boolean
  training: boolean
  /**
   * Throw a pig with this starting velocity (`blastThrow` builds the
   * blast's). WHERE the velocity goes is the
   * caller's business — the acting pig has a locomotion state of its own and
   * everybody else has one made for the flight (lib/game/battle.ts).
   *
   * Optional, and a blast without it only hurts: the pure specs that measure
   * damage have no bodies to move and no ground to land on.
   */
  fling?: (pig: Pig, velocity: Velocity) => void
  /**
   * …and SPIN the pig it has just thrown (lib/game/spin.ts): `coin` is the
   * battle's own stream, which picks the sign, and `add` puts the spin on the
   * flight `fling` started (lib/game/battle.ts `spin`). Optional the way
   * `fling` is: a world that throws nobody spins nobody.
   */
  spin?: { coin: Random; add: (pig: Pig, amount: Spin) => void }
  /**
   * A hidden pig's DECOY is caught, and takes its share, in its place
   * (lib/game/disguise.ts): the sweep's candidates leave the pig's body out
   * (0x406A3F), the decoy's own effect arm runs the falloff onto itself
   * (0x48EB2E), and the pig gets only the left-over of the share that breaks
   * it, as plain damage (0x48DB4E). Optional the way `fling` is: a bare spec
   * has no disguises.
   */
  disguises?: Disguises
  /**
   * Whether this pig carries a STATUS a heal would take off (lib/game/
   * poison.ts) — the second half of the heal arm's own gate (0x4778D8):
   * a body at its ceiling is passed over UNLESS the status word is set, and
   * then a zero-amount heal goes through for the cure alone. Only `mend`
   * reads it; a world without one simply never cures at full health.
   */
  afflicted?: (pig: Pig) => boolean
  /**
   * The BUILDINGS and the ground VEHICLES a blast can break, and which pigs sit
   * out of its reach inside a building or a vehicle (lib/game/wreck.ts,
   * lib/game/hullDamage.ts). Optional the way `fling` is: the
   * pure specs that measure a blast on pigs have no buildings.
   */
  buildings?: Wrecks
  /**
   * The sweep has reached a CORPSE: wake it if it is still in the sweep, and
   * say whether it was (lib/game/corpses.ts, `Corpses.wake`). Optional the way
   * `fling` is: a world with no corpses list has nobody lying about.
   */
  wake?: (pig: Pig) => boolean
  /**
   * …and a BREAKABLE that something has loosened before: knock it loose, and give its
   * body to push, or null when it is not to be moved (lib/game/wokenPieces.ts, `wake`).
   * Optional the way `fling` is: a world with no loose pieces only breaks them.
   */
  loosen?: (id: Target['id']) => PropBody | null
  /**
   * What can hide a body from the blast: the ground and the boxes its two
   * sight lines may be cut by (lib/game/blastSight.ts). A body hidden from it
   * is neither hurt nor thrown (`weapons/fire/blast-sight-rays.md`,
   * 0x40A272). Optional the way `fling` is: the pure specs that measure a
   * blast in the open have no ground and no boxes.
   */
  sight?: SightWorld
  /**
   * The crates, the medals and the drums a sweep finds, and the push it gives one
   * (lib/game/sweptPickups.ts). Optional the way `fling` is.
   */
  pickups?: SweptPickups
}

/**
 * **WHAT A BLAST THROWS WITH: the effect's own FORCE, over the body's MASS.**
 *
 * This replaces a `[play]`-tuned invention — `6 × the damage in points`, capped
 * at the cattle prod's 200 — and it is replaced because play measured it in the
 * one unit that matters: **"граната откидывает через чур далеко, раза в 3-4
 * дальше чем надо"** (2026-09-01). The arithmetic agrees exactly, and this
 * file's own comment had already written down why it would:
 *
 * | | old, 6×points | the exe |
 * | - | - | - |
 * | a grenade at the core | 180 | **86.7** |
 * | TNT | 200, at the cap | **173** |
 * | a mine | 120 | **130** |
 *
 * A throw is ballistic, so the DISTANCE goes as the square of the launch
 * speed: `(180 / 86.7)² = 4.3`, which is the "three or four times" play saw.
 * The mine and TNT were close all along; it was the grenade — the thing thrown
 * most — that was double.
 *
 * **The exe's own model** (`weapons/fire.md` §"phantom sweep", 0x40A500) is the
 * EFFECT's one-shot world sweep, not any arm of the pig's
 * (weapons/fire/phantom-sweep.md), and its push is the force builder's, the
 * one routine it runs for every body (`blastPush`, lib/game/blastPush.ts;
 * `weapons/fire/blast-push-projectile.md`): the row's FORCE scaled by
 * `1 − 3d/4R` from the burst itself over the row's radius, three quarters of
 * it gone at the rim — the damage's law with the damage's 512-unit core left
 * out (0x40A726..0x40A7D5); across, along the bearing from the burst to the
 * body; up, twice that strength WHATEVER the bearing, so a pig beside the
 * burst, under it or straight above it is tossed up the same (0x40A82A); and
 * the whole divided by the body's MASS, which for a pig is 30 (`blastThrow`).
 *
 * The falloff is the sweep's own (`sweepFalloff`), the one the sweep pushes a
 * projectile with too: it once borrowed the damage's falloff, whole
 * inside 512 units, and threw a pig 133 units from a grenade at 86.7 where the
 * exe throws it at 78.2 (#213). The direction was once a stand-in play had
 * shaped — the engine's 45° knock past the pig's footprint, straight up or
 * straight down inside it, up the ground's own normal on a slope — and is the
 * exe's now (#223).
 *
 * **And it does not ride the damage**, which is the second half of the exe's
 * shape. The force is a column of its own (row +0x08) and the two do not track:
 * the MEDICINE BALL does forty points of healing at force **0**, the gases hurt
 * at force 0, and the mine throws harder than the grenade while hurting less.
 * A weapon that heals or poisons must not shove, and now it cannot.
 *
 * The exe divides and does not clamp, and nothing in a shipped kit reaches the
 * old ceiling anyway — the hardest force in the game is the SHOCKWAVE's 9750
 * (325 a frame), which is a push weapon and is supposed to be.
 */
export const PIG_MASS = 30

/** The STRENGTH of a blast's push on a pig, as a speed: the FORCE at `share`
 * of it — the sweep's falloff from the burst, `sweepFalloff`
 * (lib/game/blastPush.ts) — over a pig's mass. Across, a throw is this along
 * the bearing; up, twice it (`blastThrow`). Force 0 throws nobody, which is
 * how the heals and the gases are built. */
export const flingSpeed = (force: number, share: number): number =>
  fromExeSpeed((force * share) / PIG_MASS)

/**
 * The velocity a blast of `force` and `radius` throws a pig with, `off` from
 * the burst to the body's centre (body − burst, game space): the force
 * builder's push over a pig's mass (`blastPush`, 0x40A500), as a speed. Up is
 * twice the strength whatever the bearing (0x40A82A), so a burst under the
 * trotters, beside them or overhead throws the pig up alike; across is the
 * strength along the bearing, nothing for a burst on the centre itself.
 */
export const blastThrow = (force: number, radius: number, off: Point): Velocity => {
  const push = blastPush(force, radius, off, PIG_MASS)
  return { vx: fromExeSpeed(push.vx), vy: fromExeSpeed(push.vy), vz: fromExeSpeed(push.vz) }
}

/**
 * **The points a blast comes to this far from it on a PIG, CUT and not rounded**: the
 * falloff's 128ths to whole points toward zero. `[exe]` a pig's hurt
 * (0x477C3C..0x477C4D) and its heal (0x477900..0x47790D) alike. Whether the blast
 * catches the body at all is `catches` (lib/game/blastCatch.ts).
 */
const pointsAt = (charge: Charge, distance: number): number =>
  Math.trunc(blastFalloff(charge.damage, distance, charge.reach) / DAMAGE_UNIT)

/**
 * Set one off at `at`: announce it, and hurt everything within reach.
 *
 * The announcement comes FIRST and unconditionally — the beat after a blow hangs
 * off it and the fireball is drawn from it, so a blast that hit nothing still
 * has to be seen (lib/game/battle.ts).
 *
 * `by` is the pig whose weapon this blast is — the lob's own `owner` — and it
 * rides out on any `killed` the blast causes, which is how a kill finds its
 * attacker (lib/game/events.ts). A MINE passes none: nobody's weapon, the
 * map's own.
 */
export function burst(at: Point, charge: Charge, world: BlastWorld, emit: Emit, by?: number): void {
  announceBurst(at, charge, emit)
  sweepBurst(at, charge, world, emit, by)
}

/**
 * `burst`'s first half, the effect MADE: the `blasted` announcement, which the
 * fireball is drawn from and the projectiles in flight are swept by
 * (lib/game/flightSweeps.ts), and which draws nothing from the stream. A wreck
 * makes its blast, then its streamer, then puts its pigs out, all before the
 * blast's first update sweeps (`goUp`).
 */
export function announceBurst(at: Point, charge: Charge, emit: Emit): void {
  const effect = charge.effect ?? LOB_EFFECT_ID
  // …with the phantom it sweeps with, which is what reaches a projectile in
  // flight (lib/game/blastSweep.ts).
  const radius = blastRadius(charge.reach)
  const force = charge.force ?? 0
  emit({
    kind: 'blasted',
    at: { x: at.x, y: at.y, z: at.z },
    effect,
    radius,
    force,
    ...(charge.quiet === true ? { quiet: true } : {}),
    ...(charge.unwatched === true ? { unwatched: true } : {})
  })
}

/** `burst`'s second half, the SWEEP: everything within reach hurt, thrown,
 * broken. */
export function sweepBurst(at: Point, charge: Charge, world: BlastWorld, emit: Emit, by?: number): void {
  const effect = charge.effect ?? LOB_EFFECT_ID
  const radius = blastRadius(charge.reach)
  const force = charge.force ?? 0
  const sphere = { at, radius }
  const buildings = world.buildings
  // The sweep's two sight lines run to each body's centre before it is hurt or
  // thrown, and a body hidden from both is passed over (0x40A125..0x40A274,
  // lib/game/blastSight.ts). A pig and a corpse have no record of their own;
  // a dummy, a building and a hull leave theirs out of their own lines.
  const sight = world.sight
  const unseen: Seen = sight === undefined ? () => false : hiddenFrom({ at, effect, radius }, sight)
  const took = (dx: number, dy: number, dz: number): number =>
    pointsAt(charge, Math.hypot(dx, dy, dz))
  // What is left for any other body, in 128ths, by its own size (0x48CC40..0x48CC4F).
  const shareOf = ({ half }: Oriented, { x, y, z }: Point): number =>
    blastFalloff(charge.damage, Math.hypot(x - at.x, y - at.y, z - at.z), falloffRange(radius, half))
  const spinBy = (pig: Pig, x: number, y: number, z: number): void => {
    const spin = world.spin
    if (spin === undefined || force <= 0) return
    const push = (force * sweepFalloff(Math.hypot(x, y, z), radius)) / PIG_MASS
    spin.add(pig, blastSpin(push, { x, y, z }, spin.coin()))
  }
  for (const pig of world.pigs()) {
    // A pig INSIDE a building or a vehicle, or whose own shot is still leaving, is
    // out of every blast's sweep (lib/game/wreck.ts, `Wrecks.sheltered`).
    if (buildings !== undefined && buildings.sheltered(pig)) continue
    // A DISGUISED pig is not in the sweep at all: its body carries the
    // out-of-the-physics bit the candidates skip (0x406A3F,
    // `weapons/fire/phantom-sweep.md`), so the pig's blast arm (0x477C22) is
    // never reached — no winding, no smoke, no throw, no spin. Its DECOY is
    // found instead, by its own box, and takes its share uncut as any breakable
    // does (0x48EB2E..0x48EB36).
    if (pig.hidden && world.disguises !== undefined) {
      const box = world.disguises.box(pig)
      if (!catches(sphere, { box }) || unseen(box.centre)) continue
      const share = shareOf(box, box.centre)
      if (share > 0) world.disguises.absorb(pig, share / DAMAGE_UNIT, by)
      continue
    }
    if (!catchesPig(sphere, pig)) continue
    const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    const dx = body.x - at.x
    const dy = body.y - at.y
    const dz = body.z - at.z
    if (unseen(body)) continue
    if (isDead(pig)) {
      // A CORPSE takes no damage — `TakeDamage` returns at once for states 6,
      // 7 and 8 (0x467ac9) — but one still lying in state 6 is in the sweep,
      // which wakes and pushes it as it would a living body (0x40A309,
      // `damage/dying-body.md`, `weapons/fire/phantom-sweep.md`). So it is
      // WOKEN, and thrown the same way.
      const wake = world.wake
      if (wake === undefined || !wake(pig)) continue
      world.fling?.(pig, blastThrow(force, radius, { x: dx, y: dy, z: dz }))
      // …and it takes its spin with a coin like any pig pushed, which nothing
      // shows until it is got up and flies (lib/game/corpses.ts, `keepSpin`).
      spinBy(pig, dx, dy, dz)
      continue
    }
    const points = took(dx, dy, dz)
    if (points <= 0) continue
    // …and it WINDS the pig: twice what the arm deals, in 128ths, added right
    // after its `TakeDamage` (0x477C54, lib/game/exertion.ts).
    exert(pig, blowExertion(points))
    const amount = points
    const outcome = hurtPig(pig, amount, world.training, emit)
    emit({ kind: 'damaged', at: body, amount, pig: pig.id, blow: true, swept: true })
    // …and it SMOKES for 25 frames a 30 points it took: the blast arm's write
    // after TakeDamage (0x477C90, lib/game/hurtSmoke.ts).
    const smoke = blastSmoke(amount)
    if (smoke > 0) emit({ kind: 'scorched', pig: pig.id, frames: smoke })
    if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, by, gibbed: true })
    // …AND IT GOES FLYING: up at twice the push whatever the bearing, across
    // along the bearing from the burst (`blastThrow`, 0x40A500, 0x40A82A) — as
    // hard as the FORCE at this distance from the burst, which is what makes
    // standing back save your footing as well as your health. The pig it
    // brings to nothing flies like any other: it is alive until the turn's end
    // or the water (`damage/dying-body.md`). The throw is the FORCE's, not the damage's, and
    // so is its falloff: from the burst itself over the row's radius, no core
    // (0x40A726..0x40A7D5, `sweepFalloff`).
    world.fling?.(pig, blastThrow(force, radius, { x: dx, y: dy, z: dz }))
    // …AND IT SPINS: a pig the sweep pushes takes twice the push's length as a
    // spin, its sign a coin (`weapons/fire/phantom-sweep.md`, 0x40A3B1..0x40A414;
    // lib/game/spin.ts). Only what the sweep PUSHES: a force of 0 is a gas's,
    // whose phantom stops before the push half and rolls no coin.
    spinBy(pig, dx, dy, dz)
  }
  const standing = world.targets
  for (let i = standing.length - 1; i >= 0; i--) {
    const dummy = standing[i]
    if (!world.present(dummy.id)) continue
    // The flowers and the grass are out of the physics, so no sweep finds them
    // (bit 0, 0x406A3F; lib/game/bodiless.ts).
    if (dummy.bodiless) continue
    if (dummy.box === null || !catches(sphere, { box: dummy.box })) continue
    if (unseen(dummy, dummy.id)) continue
    const off = { x: dummy.x - at.x, y: dummy.y - at.y, z: dummy.z - at.z }
    // One that something has loosened, a blow or an earlier wake, is woken and pushed
    // as a pig is (0x40A2C8, 0x40A309, 0x40A500), before the pump hands it the hurt.
    // One as the map built it is only hurt, and so is any by a gas.
    if (force > 0 && !dummy.atRest && world.loosen !== undefined) {
      const body = world.loosen(dummy.id)
      if (body !== null) {
        const { vx, vy, vz } = blastPush(force, radius, off, PROP_MASS)
        body.velocity = { x: body.velocity.x + vx, y: body.velocity.y + vy, z: body.velocity.z + vz }
      }
      // With ten bodies awake the wake has broken it (0x4A978E).
      if (standing[i] !== dummy) continue
    }
    // Its share is handed on uncut (0x48EB2E..0x48EB36, `damage/dummy.md`).
    const share = shareOf(dummy.box, dummy)
    if (share <= 0) continue
    // The breakable's own TakeDamage (lib/game/pieceDamage.ts): a fixed piece
    // refuses the hit before its number is made (0x48D999).
    const hit = takeDamage(dummy, share / DAMAGE_UNIT)
    if (hit === PieceHit.Refused) continue
    // The number is the whole points, and under one there is none (0x48D9B6, 0x48DA4B).
    const amount = Math.trunc(share / DAMAGE_UNIT)
    if (amount > 0) emit({ kind: 'damaged', at: dummy, amount, structure: dummy.printsHit, metal: dummy.metal })
    if (hit === PieceHit.Broke) {
      standing.splice(i, 1)
      emit({
        kind: 'broke',
        target: dummy.id,
        at: { x: dummy.x, y: dummy.y, z: dummy.z },
        bog: dummy.bog,
        ...(charge.unwatched === true ? { unwatched: true } : {})
      })
    }
  }
  if (world.pickups !== undefined) sweepPickups({ at, radius, force, effect }, charge.damage, world.pickups, unseen)
  if (buildings === undefined || !hurtsBuildings(effect)) return
  // …and the BUILDINGS, through their own contact handler (lib/game/wreck.ts):
  // the falloff over its own size, cut to whole points (0x4406F4), the number over it,
  // and a gun's clang on half the blows.
  const fallen: Wreckable[] = []
  for (let i = buildings.standing.length - 1; i >= 0; i--) {
    const building = buildings.standing[i]
    if (buildings.firing(building.id)) continue
    const box = buildings.collider(building)
    if (!catches(sphere, { box })) continue
    if (unseen(building, building.id)) continue
    const amount = Math.trunc(shareOf(box, building) / DAMAGE_UNIT)
    if (amount <= 0) continue
    building.health -= amount
    const spot = { x: building.x, y: building.y, z: building.z }
    emit({ kind: 'damaged', at: spot, amount, structure: true, metal: buildings.rings(building.kind) })
    // Under a point left is dead (0x43F7A8).
    if (building.health >= 1) continue
    building.health = 0
    buildings.standing.splice(i, 1)
    fallen.push(building)
  }
  // …and the GROUND VEHICLES, through theirs (lib/game/hullDamage.ts): the same
  // filter on the effect id (0x49C678..0x49C68A), the share cut to whole points,
  // and the clang on every blast that reaches one. A hull this leaves with
  // nothing goes on its own next update (lib/game/hullWreck.ts), not here.
  // …and the AMBIENT AIRSHIP beside them, its body in the physics (0x499ECA)
  // and its handler the same `Vehicle::OnHit` (lib/game/ambientAirships.ts):
  // one point, so a share of a point or more downs it.
  for (const hulls of [buildings.hulls, buildings.ambient]) {
    for (const one of hulls.standing()) {
      if (buildings.firing(one.hull.id)) continue
      if (!catches(sphere, { box: one.box })) continue
      if (unseen(one.at, one.hull.id)) continue
      hulls.blasted(one, blastOnHull(shareOf(one.box, one.at)))
    }
  }
  // Each one that went: off the map, its blast and its streamer made, its pigs
  // put out, and THEN its blast's sweep, which catches them (`goUp`). Nobody's
  // weapon, so it credits nobody, like a mine's.
  for (const building of fallen) {
    goUp(building.id, { x: building.x, y: building.y, z: building.z }, wreckCharge(building.kind), world, buildings, emit)
  }
}

/**
 * **A BUILDING OR A HULL GOES UP**, in the order its own frame runs it. The
 * object's arm (a building's dead arm 0x43FE48, a hull's wreck arm 0x49ABB9)
 * plays the bang (`wrecked`, whose listener takes the art off the map and
 * holds the camera on the spot like any break), makes its blast and then ONE
 * streamer from its own position (0x440039, 0x49ACFD: effect 2, whose Init
 * draws its three `rand()` after the blast's own, `effects/streamers.md` § A
 * broken building and a wrecked hull). Its finish then puts every pig inside
 * out (0x43F660, 0x49A190 → 0x46A5B0), and the blast's first update sweeps
 * after it, so it catches them.
 *
 * The camera arm after the streamer's call (0x440067..0x440077,
 * 0x49AD28..0x49AD38) never runs: no building and no hull that can be wrecked
 * is ever the camera's subject (`objects/buildings.md` § The camera arm never
 * runs, `objects/vehicle-wreck.md` § The camera on a hull), so nothing here
 * moves the camera.
 */
export function goUp(
  id: Wreckable['id'],
  at: Point,
  charge: Charge,
  world: BlastWorld,
  buildings: Wrecks,
  emit: Emit
): void {
  emit({ kind: 'wrecked', building: id, at: { ...at } })
  announceBurst(at, charge, emit)
  emit({ kind: 'streamerThrown', at: { ...at } })
  buildings.finish({ id, ...at })
  sweepBurst(at, charge, world, emit)
}

/**
 * Set a HEALING burst off at `at` — the MEDICINE BALL's, and the mirror of
 * `burst` with every destructive half taken out, each absence the exe's own:
 *
 * - **Nobody is thrown.** The row's force is 0 and the id's phantom flags are
 *   the gas group's no-push set (Init 0x489A00) — a heal moves no bodies.
 * - **Nothing breaks.** Only pigs are mended; the dummies and the scenery are
 *   left alone, and there is no `killed` to credit.
 * - **A crate or a drum is only touched** (lib/game/sweptPickups.ts): one on its way down
 *   loses its canopy (0x40A296, 0x4665B1).
 * - **A hidden pig gets NOTHING**: the decoy's contact handler excludes the
 *   status band 0x5C..0x61 whole (lib/game/hide.ts) — a bush does not
 *   convalesce, and the pig under it is out of the physics.
 * - The amount is `min(deficit, falloff)` (0x4778C6): the same
 *   ramp every blast runs (`pointsAt`), clamped to what the body is actually missing —
 *   forty at the core, never past the ceiling. A body at its ceiling is
 *   passed over UNLESS it carries a status (`afflicted`), and then the zero
 *   heal goes through and the `healed` event's cure does the work
 *   (lib/game/poison.ts).
 *
 * The announcement is the same `blasted` beat — the effect id is what tells
 * the picture and the ear apart (HEAL_EFFECT_ID).
 */
export function mend(at: Point, charge: Charge, world: BlastWorld, emit: Emit): void {
  const radius = blastRadius(charge.reach)
  emit({
    kind: 'blasted',
    at: { x: at.x, y: at.y, z: at.z },
    effect: charge.effect ?? HEAL_EFFECT_ID,
    radius,
    force: 0
  })
  const shareAt = (dx: number, dy: number, dz: number): number =>
    pointsAt(charge, Math.hypot(dx, dy, dz))
  for (const pig of world.pigs()) {
    if (isDead(pig)) continue
    if (pig.hidden) continue
    // …nor one inside a building or a vehicle, no sweep's candidate (0x406A3F;
    // lib/game/wreck.ts, `Wrecks.sheltered`).
    if (world.buildings !== undefined && world.buildings.sheltered(pig)) continue
    // Out of the field entirely: not even the cure reaches it.
    if (!catchesPig({ at, radius }, pig)) continue
    const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    const reach = shareAt(body.x - at.x, body.y - at.y, body.z - at.z)
    if (reach <= 0) continue
    const amount = Math.min(reach, Math.max(0, maxHealthFor(pig.record) - pig.health))
    if (amount <= 0 && !world.afflicted?.(pig)) continue
    heal(pig, amount)
    emit({ kind: 'healed', at: body, amount, pig: pig.id })
  }
  // Its sweep looks round corners, as a gas's does (0x489AAA..0x489AB3).
  const sweep = { at, effect: charge.effect ?? HEAL_EFFECT_ID, radius, force: 0 }
  if (world.pickups !== undefined) sweepPickups(sweep, charge.damage, world.pickups, () => false)
}
