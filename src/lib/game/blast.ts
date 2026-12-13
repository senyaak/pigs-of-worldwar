// A BLAST: what an explosion takes off everything around it.
//
// This was the body of `lobs.ts` and belonged to grenades alone. A MINE wants
// exactly the same thing — a point, a core damage and a reach, and then every
// pig and every dummy inside it takes its share (lib/game/mines.ts) — and the
// only honest way to give it one was to stop the grenade owning it.
//
// The DAMAGE's falloff stays in `grenade.ts` beside the exe reading it came
// from (`blastShare`): a core of 512 units at full damage, then linear down to a
// quarter at the rim. The THROW runs the sweep's own, which has no core
// (`sweepFalloff`, lib/game/blastSweep.ts).
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { blastRadius, blastShare } from './grenade'
import { sweepFalloff } from './blastSweep'
import { hurlVelocity } from './tumble'
import type { Velocity } from './tumble'
import { DAMAGE_UNIT } from './projectile'
import { fromExeSpeed } from './ballistics'
import { heal, hurtPig, isDead, maxHealthFor } from './health'
import { PieceHit, takeDamage } from './pieceDamage'
import { originY } from './body'
import type { Point } from './pose'
import type { Pig } from './game'
import type { Target } from './targets'
import type { Emit } from './events'
import { blastSmoke } from './hurtSmoke'
import { hurtsBuildings, wreckCharge } from './wreck'
import type { Wreckable, Wrecks } from './wreck'
import { blastOnHull } from './hullDamage'
import { blastSpin } from './spin'
import type { Spin } from './spin'
import type { Random } from './random'
import { hiddenFromBlast } from './breakableBox'
import { hiddenFrom } from './blastSight'
import type { Seen, SightWorld } from './blastSight'

/** What a blast is, once everything about WHERE it came from is forgotten. */
export interface Charge {
  /** Points at the core, in 128ths — a row's +0x0C (lib/game/projectile.ts). */
  damage: number
  /** How far the falloff runs: `blastRange(row)` for a lob, and the same
   * arithmetic off its own row for anything else. */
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
   * Throw a pig with this starting velocity (lib/game/tumble.ts,
   * `hurlVelocity` builds the blast's). WHERE the velocity goes is the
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
   * The unit normal of the ground under a point (`TerrainQuery.normal`, game
   * space). Only the footprint case reads it — a burst under the trotters
   * throws along the slope rather than straight up (`hurlVelocity`) — and a
   * world without one keeps the flat answer, which is what the pure damage
   * specs want.
   */
  groundNormal?: (x: number, z: number) => { x: number; y: number; z: number }
  /**
   * A hidden pig's DECOY takes the share first and hands back the remainder
   * (lib/game/hide.ts `absorb`) — the exe's decoy has its own effect arm
   * that computes the same falloff onto itself (0x48EB26), and the pig sees
   * only what breaks through (0x48DB58). Optional the way `fling` is.
   */
  soak?: (pig: Pig, amount: number) => number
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
   * What can hide a body from the blast: the ground and the boxes its two
   * sight lines may be cut by (lib/game/blastSight.ts). A body hidden from it
   * is neither hurt nor thrown (`weapons/fire/blast-sight-rays.md`,
   * 0x40A272). Optional the way `fling` is: the pure specs that measure a
   * blast in the open have no ground and no boxes.
   */
  sight?: SightWorld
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
 * (weapons/fire/phantom-sweep.md). Each body is pushed
 * straight away from the burst, or straight up when it sits on it; the push is
 * the row's FORCE scaled by `1 − 3d/4R` from the burst itself over the row's
 * radius, three quarters of it gone at the rim — the damage's law with the
 * damage's 512-unit core left out (0x40A726..0x40A7D5,
 * `weapons/fire/blast-push-projectile.md`); its vertical part is not the direction's at all but
 * twice that strength, so a blast always tosses UP (0x40A82A..0x40A83A); and
 * the whole is divided by the body's MASS, which for a pig is 30.
 *
 * The falloff is the sweep's own (`sweepFalloff`, lib/game/blastSweep.ts),
 * the one the sweep pushes a projectile with too: it once borrowed the
 * damage's `blastShare`, whole inside 512 units, and threw a pig 133 units
 * from a grenade at 86.7 where the exe throws it at 78.2 (#213). The
 * DIRECTION is `hurlVelocity`'s — four passes of play shaped it (the paragraph
 * below) and none of what play tuned there is about how HARD the throw is.
 *
 * **And it no longer rides the damage**, which is the second half of the exe's
 * shape. The force is a column of its own (row +0x08) and the two do not track:
 * the MEDICINE BALL does forty points of healing at force **0**, the gases hurt
 * at force 0, and the mine throws harder than the grenade while hurting less.
 * A weapon that heals or poisons must not shove, and now it cannot.
 *
 * The cap is gone with the invention it bounded. The exe divides and does not
 * clamp, and nothing in a shipped kit reaches the old ceiling anyway — the
 * hardest force in the game is the SHOCKWAVE's 9750 (325 a frame), which is a
 * push weapon and is supposed to be.
 *
 * The DIRECTION is the engine's one throwing explosion borrowed: a BUILDING
 * going off (PC 0x44050c at 0x40, PSX 0x800FAC84, contact arm 0x78) throws
 * every pig around it along the bearing from its centre to the pig, and
 * `hurlVelocity` (lib/game/tumble.ts) is that knock — 45°, full speed, the
 * pitch both originals throw EVERYTHING at — with one exception the size of
 * the pig's own footprint: a burst under the body goes straight up, one
 * over it slams straight down. Four passes of play shaped it: the fixed 45°
 * alone ("странно отбрасывает" — no vertical from below), a flat shove for
 * downward lines that the landing swallowed whole ("он никуда не
 * сдвинулся"), a steep-centre-line rule whose vertical window was half a
 * pig wide ("должно было вверх по горе подвинуть, а он на месте катился"),
 * and the footprint boundary that answers all three.
 */
export const PIG_MASS = 30

/** How hard a blast of this FORCE throws a body at `share` of it — the
 * sweep's falloff from the burst, `sweepFalloff` (lib/game/blastSweep.ts).
 * Force 0 throws nobody, which is how the heals and the gases are built. */
export const flingSpeed = (force: number, share: number): number =>
  fromExeSpeed((force * share) / PIG_MASS)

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
  const effect = charge.effect ?? LOB_EFFECT_ID
  // …with the phantom it sweeps with, which is what reaches a projectile in
  // flight (lib/game/blastSweep.ts).
  const radius = blastRadius(charge.reach)
  const force = charge.force ?? 0
  emit(
    charge.quiet === true
      ? { kind: 'blasted', at: { x: at.x, y: at.y, z: at.z }, effect, radius, force, quiet: true }
      : { kind: 'blasted', at: { x: at.x, y: at.y, z: at.z }, effect, radius, force }
  )
  const buildings = world.buildings
  // The sweep's two sight lines run to each body's centre before it is hurt or
  // thrown, and a body hidden from both is passed over (0x40A125..0x40A274,
  // lib/game/blastSight.ts). A pig and a corpse have no record of their own;
  // a dummy, a building and a hull leave theirs out of their own lines.
  const sight = world.sight
  const unseen: Seen = sight === undefined ? () => false : hiddenFrom({ at, effect, radius }, sight)
  const took = (dx: number, dy: number, dz: number): number =>
    Math.round((charge.damage * blastShare(Math.hypot(dx, dy, dz), charge.reach)) / DAMAGE_UNIT)
  for (const pig of world.pigs()) {
    // A pig INSIDE a building or a vehicle is out of every blast's sweep
    // (lib/game/wreck.ts, `Wrecks.sheltered`).
    if (buildings !== undefined && buildings.sheltered(pig)) continue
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
      // WOKEN, as the dead the blast makes are, and thrown the same way.
      const away = Math.hypot(dx, dy, dz)
      const wake = world.wake
      if (blastShare(away, charge.reach) <= 0 || wake === undefined || !wake(pig)) continue
      world.fling?.(
        pig,
        hurlVelocity(
          flingSpeed(force, sweepFalloff(away, radius)),
          { x: dx, y: dy, z: dz },
          world.groundNormal?.(pig.position.x, pig.position.z)
        )
      )
      continue
    }
    let amount = took(dx, dy, dz)
    if (amount <= 0) continue
    // A DISGUISED pig's decoy takes the share first (lib/game/hide.ts): the
    // exe's decoy runs this same falloff onto its own health and the pig
    // sees only what breaks through — a blast the cover ate whole moves and
    // reveals nobody.
    const covered = pig.hidden
    if (world.soak) amount = world.soak(pig, amount)
    if (amount <= 0 && covered) continue
    const outcome = hurtPig(pig, amount, world.training, emit)
    emit({ kind: 'damaged', at: body, amount, pig: pig.id, blow: true })
    // …and it SMOKES for 25 frames a 30 points it took: the blast arm's write
    // after TakeDamage (0x477C91, lib/game/hurtSmoke.ts).
    const smoke = blastSmoke(amount)
    if (smoke > 0) emit({ kind: 'scorched', pig: pig.id, frames: smoke })
    // A blast wakes the bodies its sweep finds before the damage lands
    // (`damage/dying-body.md`, 0x40A309), so its dead are WOKEN dead.
    if (outcome === 'died' || outcome === 'gibbed')
      emit({ kind: 'killed', pig: pig.id, by, gibbed: outcome === 'gibbed', woken: true })
    // …AND IT GOES FLYING. Where the burst stood against the body decides —
    // under the trotters is along the GROUND'S OWN NORMAL (straight up on the
    // flat, down the hill on a slope), over the head is straight DOWN, and
    // everything past the footprint is the engine's 45° knock along the flat
    // bearing (`hurlVelocity` says why) — as hard as the FORCE at this
    // distance from the burst (`flingSpeed`, `sweepFalloff`), which is what
    // makes standing back save your footing as well as your health. A corpse flies too: the exe throws bodies about,
    // and a pig killed by the blast is a body from that instant.
    // The throw is the FORCE's, not the damage's, and so is its falloff: from
    // the burst itself over the row's radius, no core (0x40A726..0x40A7D5,
    // `sweepFalloff`).
    const share = sweepFalloff(Math.hypot(dx, dy, dz), radius)
    world.fling?.(
      pig,
      hurlVelocity(
        flingSpeed(force, share),
        { x: dx, y: dy, z: dz },
        world.groundNormal?.(pig.position.x, pig.position.z)
      )
    )
    // …AND IT SPINS: a pig the sweep pushes takes twice the push's length as a
    // spin, its sign a coin (`weapons/fire/phantom-sweep.md`, 0x40A3B1..0x40A414;
    // lib/game/spin.ts). Only what the sweep PUSHES: a force of 0 is a gas's,
    // whose phantom stops before the push half and rolls no coin. A corpse
    // above takes none — it is pushed, but a dead pig never flies, and the
    // flying arm is the only reader (`movement/flight-spin.md` § Open).
    const spin = world.spin
    if (spin !== undefined && force > 0) {
      spin.add(pig, blastSpin((force * share) / PIG_MASS, { x: dx, y: dy, z: dz }, spin.coin()))
    }
  }
  const standing = world.targets
  for (let i = standing.length - 1; i >= 0; i--) {
    const dummy = standing[i]
    if (!world.present(dummy.id)) continue
    // A piece built with bit 1 of `[body+0x44]`, the boots, is out of every
    // blast's sweep: no blast meets it, so none hurts it
    // (lib/game/breakableBox.ts, `hiddenFromBlast`).
    if (dummy.built !== undefined && hiddenFromBlast(dummy.built)) continue
    if (unseen(dummy, dummy.id)) continue
    const amount = took(dummy.x - at.x, dummy.y - at.y, dummy.z - at.z)
    if (amount <= 0) continue
    // The breakable's own TakeDamage (lib/game/pieceDamage.ts): a fixed piece
    // refuses the hit before its number is made (0x48D999).
    const hit = takeDamage(dummy, amount)
    if (hit === PieceHit.Refused) continue
    emit({ kind: 'damaged', at: dummy, amount, structure: dummy.structure, metal: dummy.metal })
    if (hit === PieceHit.Broke) {
      standing.splice(i, 1)
      emit({ kind: 'broke', target: dummy.id, at: { x: dummy.x, y: dummy.y, z: dummy.z }, bog: dummy.bog })
    }
  }
  if (buildings === undefined || !hurtsBuildings(effect)) return
  // …and the BUILDINGS, through their own contact handler (lib/game/wreck.ts):
  // the same falloff, the number over it, and a gun's clang on half the blows.
  const fallen: Wreckable[] = []
  for (let i = buildings.standing.length - 1; i >= 0; i--) {
    const building = buildings.standing[i]
    if (unseen(building, building.id)) continue
    const amount = took(building.x - at.x, building.y - at.y, building.z - at.z)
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
  for (const one of buildings.hulls.standing()) {
    const share = blastShare(Math.hypot(one.at.x - at.x, one.at.y - at.y, one.at.z - at.z), charge.reach)
    if (share <= 0) continue
    if (unseen(one.at, one.hull.id)) continue
    buildings.hulls.blasted(one, blastOnHull(charge.damage, share))
  }
  // Each one that went: off the map, its pigs put out, and THEN its own blast,
  // which catches them (`objects/buildings.md` § The order). Nobody's weapon,
  // so it credits nobody, like a mine's.
  for (const building of fallen) {
    const spot = { x: building.x, y: building.y, z: building.z }
    emit({ kind: 'wrecked', building: building.id, at: spot })
    buildings.finish(building)
    burst(spot, wreckCharge(building.kind), world, emit)
  }
}

/**
 * Set a HEALING burst off at `at` — the MEDICINE BALL's, and the mirror of
 * `burst` with every destructive half taken out, each absence the exe's own:
 *
 * - **Nobody is thrown.** The row's force is 0 and the id's phantom flags are
 *   the gas group's no-push set (Init 0x489A00) — a heal moves no bodies.
 * - **Nothing breaks.** Only pigs are mended; the dummies and the scenery are
 *   left alone, and there is no `killed` to credit.
 * - **A hidden pig gets NOTHING**: the decoy's contact handler excludes the
 *   status band 0x5C..0x61 whole (lib/game/hide.ts) — a bush does not
 *   convalesce, and the pig under it is out of the physics.
 * - The amount is `min(deficit, falloff)` (0x4778C6): the same `blastShare`
 *   ramp every blast runs, clamped to what the body is actually missing —
 *   forty at the core, never past the ceiling. A body at its ceiling is
 *   passed over UNLESS it carries a status (`afflicted`), and then the zero
 *   heal goes through and the `healed` event's cure does the work
 *   (lib/game/poison.ts).
 *
 * The announcement is the same `blasted` beat — the effect id is what tells
 * the picture and the ear apart (HEAL_EFFECT_ID).
 */
export function mend(at: Point, charge: Charge, world: BlastWorld, emit: Emit): void {
  emit({
    kind: 'blasted',
    at: { x: at.x, y: at.y, z: at.z },
    effect: charge.effect ?? HEAL_EFFECT_ID,
    radius: blastRadius(charge.reach),
    force: 0
  })
  const shareAt = (dx: number, dy: number, dz: number): number =>
    Math.round((charge.damage * blastShare(Math.hypot(dx, dy, dz), charge.reach)) / DAMAGE_UNIT)
  for (const pig of world.pigs()) {
    if (isDead(pig)) continue
    if (pig.hidden) continue
    const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    const reach = shareAt(body.x - at.x, body.y - at.y, body.z - at.z)
    // Out of the field entirely: not even the cure reaches it.
    if (reach <= 0) continue
    const amount = Math.min(reach, Math.max(0, maxHealthFor(pig.record) - pig.health))
    if (amount <= 0 && !world.afflicted?.(pig)) continue
    heal(pig, amount)
    emit({ kind: 'healed', at: body, amount, pig: pig.id })
  }
}
