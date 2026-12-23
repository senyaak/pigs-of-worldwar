// 50 JETPACK — the pig rides a rocket along a fixed line, and either rides it
// down to the bang or lets go under a parachute.
//
// Read whole in `weapons/jetpack.md` (the disasm repo): the fire arm 0x47C70A,
// the pack's constructor, its per-frame arm 0x436349, the destructor 0x434E48
// and the hand-cut, kind 47's arm of 0x435B90. What the player sees:
//
// - the pig takes off from where it stands along the aim (never under 45°,
//   lib/game/aim.ts) and its own heading, **weightless, speeding up**, for
//   sixty frames;
// - then the thrust stops and gravity takes the pack, the pig still on it,
//   until the pack meets the ground: a TWENTY-POINT BLAST under the pilot,
//   who is thrown off the top of it, and the turn is over;
// - once armed, the same burst the moment the pack itself — not its rider —
//   touches a pig, a building, a vehicle, a prop or a crate (the pack's
//   contact slot 0x4381F0, `weapons/jetpack.md` § Meeting a box, a building
//   or a pig);
// - or the player presses FIRE once the pack has armed: the pig drops under a
//   canopy, and the pack turns round and flies off on its own to burst
//   wherever it lands. The pad drifts the pilot about under the canopy
//   (lib/game/canopySteer.ts), and once down the pilot keeps the turn — the
//   cut ends nothing (`weapons/jetpack-let-go.md` § The turn,
//   lib/game/battle/wade.ts). Down on dry ground the pack is gone from its
//   back until 50 is taken in hand again; down in water with jetpacks left it
//   is put back on (0x471835, 0x471CFE);
// - or an EXPLOSION reaches the pack, at any age: it jumps once with the
//   blast's push and bursts there, the same burst (the pack's effect arm
//   0x4383E6..0x4383F6, `weapons/projectile-contacts.md` § Meeting a blast) —
//   while the rider, out of the physics, is not reached at all;
// - or the pack meets WATER slowly or plunging and is put out
//   (`weapons/jetpack-doused.md`, 0x437CCE): a splash, no blast, the pilot
//   lifted and dropped into the water — the battle hands it back to the
//   player there, the turn kept (lib/game/battle/wade.ts) — and the pack
//   sinks out of sight.
//
// The pack is a projectile in the exe, stepped once a frame by the projectile
// update and the physics world, so it is stepped here in whole frames of the
// battle's step, `FRAME_SECONDS` — the clock every flight
// distance rides (`shot.age`, lib/game/projectile.ts) — and every per-frame
// number below is the exe's own. A sub-frame of motion is not something the
// exe has; the renderer tweens between steps anyway.
//
// Pure, game space (Y-down), like the rest of lib/game. Only the PILOT's
// position is written onto the pig; what the battle keeps for a pig it drives
// is the battle's to bring up to date (lib/game/battle/ride.ts).

import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { JETPACK_EFFECT_ID, burst } from './blast'
import type { BlastWorld } from './blast'
import { burstPoint } from './burstPoint'
import { originY } from './body'
import { AIM_UNITS } from './aim'
import { GAUGE_FULL } from './gauge'
import { blastReach } from './grenade'
import { amountOf } from './inventory'
import { ANIM } from './locomotion'
import { CANOPY_STILL, steerCanopy } from './canopySteer'
import type { CanopyInput } from './canopySteer'
import { Touchdown, descendPig, loseCanopy, touchDown } from './canopyLanding'
import type { CanopyEnd, CanopyWorld } from './canopyLanding'
import { hangAt } from './parachute'
import type { DropState } from './parachute'
import { WORLD_LIMIT } from './terrain'
import type { TerrainQuery } from './terrain'
import { skipsOnWater } from './waterContact'
import { sinkFor, startSink } from './waterSink'
import type { Sink } from './waterSink'
import { bodyMet } from './bodyTouch'
import { groundBox } from './boxGround'
import { UNTURNED, boxBodyOf, flightAxes } from './projectileBody'
import type { BoxBody } from './projectileBody'
import { lastMove, strike } from './blastSweep'
import type { Sweep } from './blastSweep'
import type { Bodies } from './bodyTouch'
import { LOB_STEP } from './lobs'
import type { Point } from './pose'
import type { Mines } from './mines'
import { TrippedBy } from './trippedMine'
import type { Pig } from './game'
import type { Emit } from './events'
import { SKILL } from './skills'

/** The pack is projectile kind 47; its row of the projectile table is at
 * 0x4C2788, read whole. */
export const JETPACK_KIND = 47
/** The row's speed, 35 (0x4C2788). */
export const JETPACK_ROW_SPEED = 35
/**
 * The launch speed, a distance a frame: the row's speed scaled by the charge
 * out of 4096, and the charge is the full 0xFFF that the fire routine hands
 * `Pig::Fire` for 28, 49 and 50 (0x493f25, `weapons/fire/gauge.md`). 34.
 */
export const LAUNCH_SPEED = Math.floor((JETPACK_ROW_SPEED * GAUGE_FULL) / 4096)
/** …and the THRUST: a seventh of it added along the launch angles every
 * frame, the signed divide at 0x43638C..0x43639F. 4 a frame squared. */
export const THRUST = Math.trunc(LAUNCH_SPEED / 7)
/** The pack's lifetime, sixty frames for kind 47 (the constructor's lifetime
 * switch, `weapons/missiles.md`): thrust on ages 1..59, gravity on at 60
 * (0x436367, 0x436374). */
export const THRUST_FRAMES = 60
/** The row's arming, 5: the pack sits in state 0 until its state timer is
 * past this, and only then can a press let go of it or the ground set it off
 * (0x436961, 0x435BBC). */
export const ARMING_FRAMES = 5
/** Plain gravity, ten a frame squared, attached at the sixtieth frame by the
 * physics world's attach-a-force routine (0x436367, `movement/physics.md`).
 * No drag: the integrator skips it for the projectile's body type outright. */
export const PACK_GRAVITY = 10
/**
 * Born at least 0x100 over the ground under the launch point (0x47C790 ..
 * 0x47C7C0).
 */
export const LAUNCH_CLEARANCE = 0x100
/** The box the pack holds its own x and z inside (0x436412..0x436498): the
 * walk's own line, 0x3000. */
export const RIDE_LIMIT = WORLD_LIMIT

/**
 * The pack's BODY at `at`, having moved by `move` this frame: that box, its
 * long side along the move — row 47's +0x26 is 1 (0x4C27AE), so the update
 * turns it to each frame's movement (`weapons/fire/projectile-pose.md`,
 * 0x4361F2..0x436297; lib/game/projectileBody.ts `flightAxes`). It is what
 * touches a pig or another projectile. A pack in flight always moves; one
 * that did not is taken unturned.
 */
export const packBody = (at: Point, move: Point): BoxBody =>
  boxBodyOf(JETPACK_KIND, at, flightAxes(move) ?? UNTURNED)

/** The burst at 0x434F91: effect 0x52, radius 1024, force 2600, twenty
 * points (2560) — the row's own radius, force and damage. */
export const PACK_BLAST = 1024
export const PACK_FORCE = 2600
export const PACK_DAMAGE = 2560
/** The pilot is lifted 180 off the pack before it is thrown (0x434F2D) —
 * and by the same 180 when the water puts the pack out (0x437D98). */
export const THROW_LIFT = 180

/** Letting go (0x435CD3..0x435DAB): the pack turns round, jumps 356 along
 * the new heading and is SET going at half its launch speed. */
export const LET_GO_JUMP = 356
export const LET_GO_SPEED = Math.trunc(LAUNCH_SPEED / 2)
/** …and its state timer is set back to half the arming, two, so it arms
 * again once that has run past five, four frames on (0x435DC9..0x435DDD). */
export const LET_GO_TIMER = Math.trunc(ARMING_FRAMES / 2)

export interface JetpackWorld extends BlastWorld {
  /** The pack was made: what its constructor hangs on it, the exhaust (0x432515,
   * lib/game/projectileEffects.ts). Optional, and so is the next: a bare spec has no
   * effects. */
  made?: () => void
  /** The pack was let go of, and stands where that left it: what ends the grey jet
   * (0x435DF8) and hangs the rocket's trail on it (0x435E1B). */
  letGo?: () => void
  query: TerrainQuery
  /** Put the pilot into an ordinary FLIGHT from where it now is — the exe's
   * FLYING entry (0x470C70), which sets no velocity of its own: the blast
   * that follows is what throws it (lib/game/battle.ts `fling`), and with
   * no blast — a doused pack — it falls from rest. */
  knock: (pig: Pig) => void
  /** Whatever is buried under a landing, set off as any projectile's landing
   * sets it off (0x437A50, lib/game/mines.ts). */
  mines: Pick<Mines, 'tread'>
  /** The map's boxes and its crates — what the pack meets besides the pigs
   * (lib/game/bodyTouch.ts, `bodyMet`). */
  obstacles: Bodies['obstacles']
  crates: Bodies['crates']
  /** What the let-go pilot's canopy comes down on (lib/game/canopyLanding.ts). */
  canopy: CanopyWorld
}

/** The pack in the air. Game space; velocities are distances a FRAME. */
interface Pack {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Radians: the aim it was launched at, positive up, and its heading. */
  pitch: number
  heading: number
  /** …and the heading it was LAUNCHED on, which the let-go's turn round does
   * not move: the exhaust's offset was taken off it (0x4324F7). */
  launch: number
  /** Frames since launch, counted up first thing each frame (0x436352). */
  age: number
  /** The state timer (0x436938), and the state: 0 arming, 2 live. */
  timer: number
  live: boolean
  /** Whether a press still lets go of it (the hand-detonate flag the input
   * handler asks, `weapons/missiles.md`). Cleared by doing so (0x435DC3). */
  cuttable: boolean
  gravity: boolean
  /** The sink once the water has put it out, `[pack+0x86]` its frames left
   * (lib/game/waterSink.ts); null while it flies. */
  sink: Sink | null
  /** Who rides it, or null once let go or doused. */
  pilot: Pig | null
  /** Whether its pilot LET GO of it: the one store that draws it on its own
   * (`[+0x30] = 1`, 0x435DE9). The douse lets go of the pilot too, but never
   * writes that flag (0x437CCE..0x437E58, `weapons/jetpack-doused.md`). */
  letGo: boolean
  /** Who launched it, for the kill it makes. */
  by: number
  /** A blast's sweep has reached it: state 6, set by its effect arm in any
   * state (0x4383F6 → 0x43845C). It moves once more and bursts (`blown`). */
  struck: boolean
}

/** A pilot under the canopy. */
interface Canopy {
  pig: Pig
  drop: DropState
  /** The pad as the battle last handed it over (`steer`). */
  input: CanopyInput
}

/** Where the jetpack has its pilot. */
export enum PilotPhase {
  /** On the pack. */
  Riding = 'riding',
  /** Let go, under the canopy. */
  Canopy = 'canopy'
}

/** The pack in the air, as it is drawn. Game space; velocities a frame. */
export interface PackState {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Radians: where it is going now, and where it was launched — the second
   * is what the exhaust hangs off (lib/game/packSmoke.ts). */
  heading: number
  launch: number
  age: number
  live: boolean
  /** Whether its pilot LET GO of it: from then on it is drawn on its own
   * (`[+0x30] = 1`, 0x435DE9), its grey jet is finished (0x435DF8) and it
   * trails the rocket's smoke (0x435E1B). Until then the pig's own RPACK is
   * the picture (0x432557) — a pack ridden into the water included, whose
   * douse writes no draw flag (lib/game/packLook.ts). */
  cut: boolean
  /** Whether the water has put it out (`[+0x84]`, the quiet flag, 0x437D34). */
  doused: boolean
  /** …and its frames of sinking left, `[+0x86]` (0x435F8E): 24 in the
   * douse's own step, 0 in the last step it is up (0x435FF0); 0 while it
   * flies. */
  sinking: number
}

export interface JetpackState {
  pack: PackState | null
  pilot: { pig: Pig['id']; phase: PilotPhase } | null
  /** The pigs whose back is NOT the pack though they may hold 50: the canopy
   * took it at a let-go (`[pig+0x5C]` = 0x18, 0x4716C0), and a dry landing
   * left it empty (0x471835) until 50 is taken in hand again. */
  bare: Pig['id'][]
}

export interface Jetpack {
  /** Take off — the fire arm, at the end of the shot's fuse. False while a
   * pack of this battle is still up. `aim` is the sights', game units. */
  begin(pig: Pig, aim: number): boolean
  /** Whether a press would LET GO now: somebody is riding, and the pack has
   * armed and not been let go of before. */
  bailable(): boolean
  /** The press. True when it let go. */
  bail(): boolean
  /** The pad as it is now — what the next frames drift a pilot under the
   * canopy by (lib/game/canopySteer.ts). */
  steer(input: CanopyInput): void
  /** Whether a pilot is under the canopy, which the pad steers: the acting
   * pig holding no shot and parachuting (0x49486C, 0x494945). */
  steerable(): boolean
  /** Whether this pig wears the pack — `[pig+0x5C]` = 0x19, which
   * `Pig::MayAct` asks before 50 fires (0x467A49..0x467A61). */
  worn(pig: Pig): boolean
  /** 50 taken in hand (`0x493BB0(1)` → `Pig::ReadyWeapon(1)`, 0x4690F2..0x469125):
   * its event 45 puts the pack on the back (0x474674). */
  drawn(pig: Pig): void
  /** A blast went off: its one sweep, which reaches the pack in flight
   * (lib/game/blastSweep.ts) and sets it off. */
  blasted(sweep: Sweep): void
  /** Whether this pig is ON the pack — out of the physics for the ride
   * (0x47C877), so out of every blast's sweep (0x406A3F) and every body's
   * touch. */
  rides(pig: Pig): boolean
  /** A projectile in flight has touched this pig (lib/game/bodyTouch.ts,
   * `Canopies`): a let-go pilot's canopy is lost, and true. Nothing for anyone
   * else. */
  touched(pig: Pig): boolean
  /** Whether the jetpack has this pig — on the pack, or under its canopy. */
  holds(pig: Pig): boolean
  /** Whether anything of it is still going: a pack in the air, a pilot on a
   * canopy. What the turn waits on. */
  live(): boolean
  update(delta: number): void
  state(): JetpackState
  /** A turn handed over, or a warp: everything of it is dropped where it is. */
  reset(): void
}

/** The pilot's feet, for a hip at `y` (the pack rides at the hip, which is
 * the pig's body origin and bone 0 — lib/game/body.ts). */
const feetUnder = (pig: Pig, hip: number): number => hip + pig.body.footOffset

export function createJetpack(world: JetpackWorld, emit: Emit): Jetpack {
  let pack: Pack | null = null
  let canopy: Canopy | null = null
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0
  /** …and the canopy's, whose pad is read once an exe frame. */
  let canopyCarry = 0
  /** Who has no pack on the back (`JetpackState['bare']`). */
  const bare = new Set<Pig['id']>()

  /** Set the pack going along these angles at `speed` a frame — the physics'
   * set-velocity routine, at the launch (0x43238E) and the letting go
   * (0x435DAB). */
  const aim = (one: Pack, speed: number): void => {
    const flat = Math.cos(one.pitch) * speed
    one.vx = Math.sin(one.heading) * flat
    one.vy = -Math.sin(one.pitch) * speed
    one.vz = Math.cos(one.heading) * flat
  }

  /** The pilot sits where the pack is (0x43649B..0x436545). */
  const seat = (one: Pack): void => {
    if (!one.pilot) return
    one.pilot.position = { x: one.x, y: feetUnder(one.pilot, one.y), z: one.z }
  }

  /** The destructor, kind 47's arm (0x434E48): the pilot thrown off the top,
   * then the twenty points. A doused pack never comes here (`douse`). */
  const end = (one: Pack): void => {
    pack = null
    if (one.pilot) {
      const pig = one.pilot
      pig.position = { x: one.x, y: feetUnder(pig, one.y - THROW_LIFT), z: one.z }
      emit({ kind: 'clip', pig: pig.id, index: ANIM.EJECTED, once: false })
      world.knock(pig)
      // …and the turn ends here if the pilot is the acting pig (0x434F81):
      // the burst, not the press, is what ends a jetpack's turn.
      emit({ kind: 'pilotThrown', pig: pig.id })
    }
    // On the pack's own centre, made whole: kind 47's arm reads the frame's
    // two words on entry (0x434E48) and pushes them (0x434FD7)
    // (lib/game/burstPoint.ts).
    const at = burstPoint(one)
    burst(
      at,
      { damage: PACK_DAMAGE, reach: blastReach(PACK_BLAST), effect: JETPACK_EFFECT_ID, force: PACK_FORCE },
      world,
      emit,
      one.by
    )
    emit({ kind: 'detonated', at, projectile: JETPACK_KIND, damage: PACK_DAMAGE })
  }

  /**
   * The water put it out — the landscape handler's douse, 0x437CCE..0x437E58
   * (`weapons/jetpack-doused.md`): FT_WATER and the splash on the surface
   * (0x437CF3, 0x437D26), the pack quiet, stilled and let go of
   * (0x437D34..0x437D4B), and a pilot still on it lifted 180 and put into
   * FLYING (0x437D98, 0x437DDE). Nothing writes the pilot a velocity, so it
   * falls from rest, from where the pack last seated it — the pack's place a
   * frame before the contact (0x470C70; the physics runs before the object
   * update, 0x4A8930). **No blast and no end of turn**: the quiet flag sends
   * Detonate past the landing's arm (0x4328C9), and the douse calls no
   * `Game::EndTurn` — `pilotDoused` is what tells the battle (lib/game/battle/wade.ts).
   *
   * The pack stays where the water caught it (`step`), and its sink's first
   * frame is run in the douse's own step: the douse comes from the contact
   * pump, before the object walk that updates it (0x4A8955, then 0x4A895A;
   * `weapons/jetpack-doused.md` § When 0x22 is deleted, step by step,
   * lib/game/waterSink.ts `startSink`).
   */
  const douse = (one: Pack): void => {
    const level = world.query.surface(one.x, one.z)
    const on = { x: one.x, y: level, z: one.z }
    emit({ kind: 'splashed', at: on })
    emit({ kind: 'doused', at: on })
    one.vx = 0
    one.vy = 0
    one.vz = 0
    one.cuttable = false
    one.sink = startSink(one)
    const pig = one.pilot
    one.pilot = null
    if (pig === null) return
    pig.position = { x: pig.position.x, y: pig.position.y - THROW_LIFT, z: pig.position.z }
    // `0x470C70` puts clip 38 on (0x470CF5).
    emit({ kind: 'clip', pig: pig.id, index: ANIM.EJECTED, once: false })
    world.knock(pig)
    emit({ kind: 'pilotDoused', pig: pig.id })
  }

  /** One frame of a doused pack: down 0x20 and the counter down one while it
   * is above nought (0x435FA8..0x435FE0); the frame after the one that brought
   * it to nought is the whole update, whose state 6 ends it (0x435FF0,
   * 0x43614C) — 25 steps after the douse's. Every sinking frame returns
   * before the kind's own arm (0x435FEA), and nothing of the end is seen: no
   * hit camera, no ground mark 800 under the surface (0x435814, 0x435975). */
  const sink = (one: Pack, sinking: Sink): void => {
    if (sinkFor(one, sinking, FRAME_SECONDS)) pack = null
  }

  /**
   * Whether the pack's own body meets a BODY at `at`, come there `from`, having
   * moved by `move` in the frame — a pig, a box (a building, a vehicle, a prop)
   * or a crate, each by the pack's box (`packBody`) — and the other side's half
   * of it. Only
   * the pack touches: the pilot's body is out of the physics for the ride
   * (0x47C877), so its own pilot is never a body to it, and a pig sunk
   * into the RIDER is touched by nothing (`weapons/jetpack.md` § Meeting a box,
   * a building or a pig). A pig, a box or a crate on the ground takes nothing
   * from the touch (0x478052, 0x49C650, 0x4406B0, 0x48EE12); a crate still
   * under its canopy drops (0x4665B1..0x46664E).
   */
  const meets = (one: Pack, at: Point, from: Point, move: Point): boolean => {
    const pigs = (): readonly Pig[] => world.pigs().filter((pig) => pig !== one.pilot)
    return bodyMet(packBody(at, move), from, { ...world, pigs })
  }

  /**
   * The bodies along this frame's move, from `from` to where the pack now
   * is, in pieces no longer than a lob's so a pack doing 270 a frame cannot
   * pass through a pig or a wall between two tests (lib/game/lobs.ts,
   * `LOB_STEP`; lib/game/guided.ts does the same). The first piece under the
   * ground or the water stops the walk: there the landscape is met first,
   * and the frame's own landing below takes it. True when a body was met,
   * and the pack is then where it met it.
   */
  const sweep = (one: Pack, from: Point): boolean => {
    const dx = one.x - from.x
    const dy = one.y - from.y
    const dz = one.z - from.z
    const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / LOB_STEP))
    const { query } = world
    let was = from
    for (let piece = 1; piece <= pieces; piece++) {
      const at = {
        x: from.x + (dx * piece) / pieces,
        y: from.y + (dy * piece) / pieces,
        z: from.z + (dz * piece) / pieces
      }
      if (query.isWater(at.x, at.z) && at.y >= query.surface(at.x, at.z)) return false
      if (at.y >= query.height(at.x, at.z)) return false
      const met = meets(one, at, was, { x: dx, y: dy, z: dz })
      was = at
      if (!met) continue
      one.x = at.x
      one.y = at.y
      one.z = at.z
      return true
    }
    return false
  }

  /**
   * One exe frame of a pack a blast has reached. The sweep added its push to
   * the velocity in the frame it went off (0x40A41A..0x40A468); the next
   * world update's physics moves the pack along it (0x410DE0), then the pump
   * delivers the blast's contact, state 6 (0x4383F6 → 0x43845C), and the
   * destructor bursts it there (0x434E48) —
   * `weapons/fire/blast-push-projectile.md` § A missile in flight;
   * `lastMove` (lib/game/blastSweep.ts) says what stops it.
   */
  const blown = (one: Pack): void => {
    lastMove(one, world.query)
    end(one)
  }

  /** The ground the heightfield's box test asks under a corner: the water's
   * surface on a water tile, the ground elsewhere (lib/game/lobs.ts asks the
   * same of a contact round). */
  const groundUnder = (x: number, z: number): number =>
    world.query.isWater(x, z) ? world.query.surface(x, z) : world.query.height(x, z)

  /** One exe frame of the pack: the kind's own arm, the state machine, the
   * physics step, and what it meets. */
  const step = (one: Pack): void => {
    one.age += 1
    if (one.age === THRUST_FRAMES) one.gravity = true
    else if (one.age < THRUST_FRAMES) {
      // The thrust is ADDED (0x436382) — along the angles it was launched (or
      // turned round) with, whoever is on it.
      const flat = Math.cos(one.pitch) * THRUST
      one.vx += Math.sin(one.heading) * flat
      one.vy -= Math.sin(one.pitch) * THRUST
      one.vz += Math.cos(one.heading) * flat
    }
    one.timer += 1
    if (!one.live && one.timer > ARMING_FRAMES) one.live = true
    // The integrator: the position from the old velocity, then the force.
    const from = { x: one.x, y: one.y, z: one.z }
    one.x += one.vx
    one.y += one.vy
    one.z += one.vz
    if (one.gravity) one.vy += PACK_GRAVITY
    if (one.pilot) {
      one.x = Math.max(-RIDE_LIMIT, Math.min(RIDE_LIMIT, one.x))
      one.z = Math.max(-RIDE_LIMIT, Math.min(RIDE_LIMIT, one.z))
    }
    // A BODY on the way: in state 2 — armed — a pig, a box or a crate sends
    // the pack to state 6, the same burst as a landing (0x4382D6 for a pig,
    // 0x4382EB → 0x438330 for the rest, both to 0x438462). In state 0, its
    // first five frames and the four after a let-go, the touch leaves the
    // state alone and it flies on (0x438462 asks for state 2;
    // 0x435DC9..0x435DDD). What the physics then does to an unarmed pack's
    // body — slide, stop or bounce — is not read (senyaak/pigs-disasm#125);
    // here it passes through.
    if (one.live && sweep(one, from)) {
      end(one)
      return
    }
    // WATER first, the landscape handler's own order (0x437BFB before the
    // landing at 0x437F31): fast and flat it skips, kicked straight up by a
    // fifth of its speed; otherwise it is doused (lib/game/waterContact.ts,
    // `douse` above).
    //
    // The water meets the pack's BOX, in the physics step: the heightfield's
    // box test counts a corner at or under the surface, and with the deepest
    // more than 1 under it lifts the body straight up by that depth less 1
    // (0x40E875..0x40E8C2, lib/game/boxGround.ts) — so the douse finds the
    // pack with its deepest corner at the water line, its centre 62.5 to 71.2
    // over it for a ridden pack, however fast it came (`weapons/jetpack-doused.md`
    // § Where the pack stands at the douse). Nothing after the sweep moves it
    // before the douse (0x4168BB..0x416B45, 0x4A9EE0).
    const { query } = world
    const caught = query.isWater(one.x, one.z)
      ? groundBox(packBody(one, { x: one.x - from.x, y: one.y - from.y, z: one.z - from.z }).box, groundUnder, true)
      : null
    if (caught !== null) {
      one.y -= caught.lift
      const moving = {
        vx: fromExeSpeed(one.vx),
        vy: fromExeSpeed(one.vy),
        vz: fromExeSpeed(one.vz)
      }
      if (skipsOnWater(JETPACK_KIND, moving)) {
        one.vy -= Math.hypot(one.vx, one.vy, one.vz) / 5
        seat(one)
        return
      }
      douse(one)
      return
    }
    const ground = query.height(one.x, one.z)
    if (one.y >= ground) {
      one.y = ground
      if (world.mines.tread(one.x, one.z, TrippedBy.Round)) {
        emit({ kind: 'mineTripped', at: { x: one.x, y: ground, z: one.z } })
      }
      // Still arming, a landing is only a landing. Born a clearance over the
      // ground and climbing at 45° or more, a pack never meets it this soon.
      if (one.live) {
        end(one)
        return
      }
      if (one.vy > 0) one.vy = 0
    }
    seat(one)
  }

  /** The canopy coming down — the parachute force the drop-in rides
   * (lib/game/parachute.ts), the pad drifting it once an exe frame
   * (0x494945..0x495187, lib/game/canopySteer.ts), and what it ends in, the
   * drop-in's own (lib/game/canopyLanding.ts). */
  const descend = (delta: number): void => {
    if (!canopy) return
    const { pig, drop } = canopy
    canopyCarry += delta
    while (canopyCarry >= FRAME_SECONDS) {
      canopyCarry -= FRAME_SECONDS
      const to = steerCanopy(pig.position, canopy.input, pig.heading)
      pig.position = { x: to.x, y: pig.position.y, z: to.z }
    }
    const end = descendPig(drop, world.canopy, pig, delta)
    if (end !== null) comeDown(pig, end)
  }

  /** The pilot's time under the canopy is over. */
  const comeDown = (pig: Pig, end: CanopyEnd): void => {
    canopy = null
    canopyCarry = 0
    const wet = touchDown(pig, end, true, world.canopy, emit)
    // Every end empties the back (0x471835, 0x471C12, 0x471A10). With the
    // jetpack still drawn, in hand, the water puts the pack back on
    // (0x471CE2..0x471CFE) and so does losing the canopy (0x471BA4..0x471BBE),
    // each with rounds of it left; landing on a pig puts it back whatever is
    // left (0x477652).
    if (pig.holding === SKILL.JETPACK) {
      const rounds = amountOf(pig.carrying, SKILL.JETPACK) !== 0
      if (end.touchdown === Touchdown.Pig || (rounds && (wet || end.touchdown === Touchdown.Lost))) bare.delete(pig.id)
    }
    if (end.touchdown === Touchdown.Pig || end.touchdown === Touchdown.Lost) emit({ kind: 'pilotFallen', pig: pig.id })
    else emit({ kind: 'pilotLanded', pig: pig.id, wet })
  }

  return {
    begin(pig, angle) {
      if (pack || canopy) return false
      // The arm's first call is the rocket's launch sound, L_ROC at 100/100
      // (`weapons/jetpack.md`, 0x47C70A): the battle hears it as the shot.
      emit({ kind: 'fired', skill: SKILL.JETPACK })
      const { x, z } = pig.position
      // From the root bone with no offset, which is the hip (0x47C745).
      let hip = originY(pig.position.y, pig.body)
      const floor = world.query.height(x, z) - LAUNCH_CLEARANCE
      if (hip > floor) hip = floor
      pack = {
        x,
        y: hip,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        pitch: (angle / AIM_UNITS) * 2 * Math.PI,
        heading: pig.heading,
        launch: pig.heading,
        age: 0,
        timer: 0,
        live: false,
        cuttable: true,
        gravity: false,
        sink: null,
        pilot: pig,
        letGo: false,
        by: pig.id,
        struck: false
      }
      aim(pack, LAUNCH_SPEED)
      world.made?.()
      carry = 0
      seat(pack)
      // Clip 38, the FLYING pose, for the whole ride (0x47C89C).
      emit({ kind: 'clip', pig: pig.id, index: ANIM.EJECTED, once: false })
      return true
    },
    // A pack in state 6, a blast's, is refused like one still arming
    // (0x435BB3..0x435BC0).
    bailable: () => pack !== null && pack.pilot !== null && pack.cuttable && pack.live && !pack.struck,
    bail() {
      if (!pack || !pack.pilot || !pack.cuttable || !pack.live || pack.struck) return false
      const pig = pack.pilot
      // The puff where it was, before it turns (0x435C7F).
      emit({ kind: 'packLetGo', pig: pig.id, at: { x: pack.x, y: pack.y, z: pack.z } })
      // The pack: round, back 356, half speed, falling, arming again.
      pack.heading += Math.PI
      pack.x += Math.sin(pack.heading) * LET_GO_JUMP
      pack.z += Math.cos(pack.heading) * LET_GO_JUMP
      aim(pack, LET_GO_SPEED)
      pack.gravity = true
      pack.pilot = null
      pack.letGo = true
      pack.cuttable = false
      pack.timer = LET_GO_TIMER
      pack.live = false
      world.letGo?.()
      // The pilot: `Pig::StartParachuting` (0x4716C0) — the velocity zeroed,
      // the parachute's force on, clip 82, the canopy on its back in the
      // pack's place (`[pig+0x5C]` = 0x18).
      canopy = { pig, drop: hangAt(pig.position.y), input: CANOPY_STILL }
      canopyCarry = 0
      bare.add(pig.id)
      // …called with 1 (0x435DB8), so the canopy opens with P_CHUTE.
      emit({ kind: 'dropOpened', pig: pig.id, sounded: true })
      emit({ kind: 'clip', pig: pig.id, index: ANIM.PARACHUTE, once: false })
      return true
    },
    blasted(sweep) {
      // A doused pack is out of the physics while it sinks (bit 0 of
      // `[body+0x44]`, 0x437D57..0x437D60), and the sweep's candidates skip
      // that bit (0x406A3F).
      if (pack === null || pack.sink !== null) return
      // The push lands whatever the state (`strike`), and the effect arm sets
      // state 6 in any state but 6, for kind 47 alone (0x4383E6..0x4383F6 →
      // 0x43845C).
      if (strike(sweep, pack, packBody(pack, { x: pack.vx, y: pack.vy, z: pack.vz }), world.sight)) pack.struck = true
    },
    steer(input) {
      if (canopy !== null) canopy.input = input
    },
    steerable: () => canopy !== null,
    worn: (pig) => !bare.has(pig.id),
    drawn(pig) {
      bare.delete(pig.id)
    },
    rides: (pig) => pack !== null && pack.pilot === pig,
    touched(pig) {
      if (canopy === null || canopy.pig !== pig) return false
      comeDown(pig, loseCanopy(canopy.drop))
      return true
    },
    holds: (pig) => (pack !== null && pack.pilot === pig) || (canopy !== null && canopy.pig === pig),
    live: () => pack !== null || canopy !== null,
    update(delta) {
      descend(delta)
      if (!pack) {
        carry = 0
        return
      }
      carry += delta
      while (pack && carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        // The sink counter is tested before the state machine (0x435F8E).
        if (pack.sink !== null) sink(pack, pack.sink)
        else if (pack.struck) blown(pack)
        else step(pack)
      }
    },
    state() {
      if (pack === null) {
        return {
          pack: null,
          pilot: canopy ? { pig: canopy.pig.id, phase: PilotPhase.Canopy } : null,
          bare: [...bare]
        }
      }
      return {
        pack: {
          x: pack.x,
          y: pack.y,
          z: pack.z,
          vx: pack.vx,
          vy: pack.vy,
          vz: pack.vz,
          heading: pack.heading,
          launch: pack.launch,
          age: pack.age,
          live: pack.live,
          cut: pack.letGo,
          doused: pack.sink !== null,
          sinking: pack.sink === null ? 0 : pack.sink.frames
        },
        pilot: pack.pilot
          ? { pig: pack.pilot.id, phase: PilotPhase.Riding }
          : canopy
            ? { pig: canopy.pig.id, phase: PilotPhase.Canopy }
            : null,
        bare: [...bare]
      }
    },
    reset() {
      pack = null
      canopy = null
      carry = 0
      canopyCarry = 0
      bare.clear()
    }
  }
}
