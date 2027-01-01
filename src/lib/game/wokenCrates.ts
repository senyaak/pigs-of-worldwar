// A PICKUP AWAKE — a crate, a medal or a drum that a blast has thrown, or that a
// downed airship let fall — from its wake to where it stops, or to the bottom of
// the water.
//
// `[exe]` A pickup is a body of the breakables' class, asleep where it was made
// (`objects/pickup-height.md`), until something wakes it onto the awake list
// (0x4A97CE):
//
// - a **blast** whose one sweep finds it with no canopy over it, which then adds
//   its push over the pickup's mass, 60 (`weapons/fire/phantom-sweep.md`, the
//   `[obj+0x89]` gate, 0x40A309, 0x40A500; lib/game/blast.ts). A second blast adds
//   to the speed it has;
// - the **wreck** of an ambient airship, whose crate is made awake and at rest
//   (0x49AFE0, `objects/airship-crate-fall.md`). Blasts pass that one by until its
//   first touch of anything, a thrown lob among them (0x49AFDC; 0x466530, 0x4662E5).
//
// The world step moves it from then on as it moves any body of its class
// (lib/game/propBody.ts), and its class's contact slots say what a touch makes:
//
// - the **ground** stops it dead at the first touch (slot +0x50, 0x466200): speed
//   and spin zeroed, off the awake list (0x466407, 0x46640E), no position written,
//   no sound and no dust. So it stays where the step's box test left it, its
//   deepest corner 1 to 2 under the ground, turned as it came down;
// - on **water** — the tile's type 4 or 0x0B and `IsInWater` (0x46642F) — it
//   splashes, FT_WATER at a pitch of 95 + (`rand()` & 31) off the battle's stream
//   (0x46646E), and sinks 48 a frame for 25 frames, raising `[0x537FC0]` on each,
//   and is gone (0x4648F2..0x464956);
// - a **pig** in the physics it runs into, whoever's turn it is, collects it, unless
//   its kit refuses it (slot +0x54, 0x4664F0, `objects/vehicle-touch.md` § On the
//   ground); a refused crate comes off the pig as off a wall
//   (`movement/prop-meets-pig.md`);
// - a **vehicle**, parked or driven, takes it for the acting pig if that one is aboard,
//   and otherwise it blows up (lib/game/battle/hullCrates.ts); so does the ambient
//   airship, which nobody is aboard of;
// - **anything else at rest** — a building, a prop, another pickup — only
//   turns it aside: it hardly bounces, and on a roof the world's rest rule puts it to
//   sleep (0x415460; lib/game/restRule.ts).
//
// Its own update holds it inside the map's ±12288 lines while it is awake
// (0x464ADC..0x464B60, `objects/pickup-bounds.md`), but for one that crosses z +12288:
// that one is put on the OPPOSITE line, z −12288, and flies on from there
// (0x4651A9..0x4651BF), a defect of the exe kept as it is (docs/facts/exe-fixes.md).
// Past ±15871, which takes a jump of 3583 in one frame or a wreck's crate made out there,
// it blows up where it is (0x4649E6..0x464AB3, 0x4651C9), a promotion point too. `[gap]` The test's third axis, a
// height past ±32766, is not built: nothing falls or is thrown that far.
//
// The physics runs before the object walk in the world step (0x4A8930,
// `effects/child-first-update.md`), and blasts sweep and wrecks go off in the walk:
// the first step is the exe frame after the wake.
//
// The pickup itself — what it holds, where everything else finds it — is the
// scenery's (lib/game/scenery.ts); this is its body on the move.
//
// `[gap]` Another awake body, a hull in the air among them, is passed through (#1345), a
// projectile but a thrown lob among them (#929; lib/game/lobThing.ts); what stands on it when it is woken is not told
// (0x4A9800, #939); a pig under a canopy is passed by (#1586).
//
// Pure, game space (Y-down), stepped in whole exe frames, as a hull's flight is
// (lib/game/hullFlight.ts).

import { FRAME_SECONDS } from './ballistics'
import type { Emit } from './events'
import type { Pig } from './game'
import type { FlightBody, FlightGround } from './hullFlight'
import type { Building } from './indoors'
import type { Oriented, Vec } from './orientedBox'
import type { MapObject } from '../formats/pog'
import { betweenProps, propBoxAt, stepProp, wakeProp } from './propBody'
import type { PropBody, PropMake, PropPose } from './propBody'
import type { Quat } from './quaternion'
import type { Rand } from './random'
import { QUIET_MOVE, QUIET_STEPS, QUIET_TURN } from './restRule'
import type { SweptPickup, SweptPickups } from './sweptPickups'
import { THROWN_LIMIT, WATER_TYPES } from './terrain'
import type { Velocity } from './tumble'
import type { PieceShot, PigNear } from './wokenPieces'

/** What every pickup's body is made of: mass 60 (0x3C pushed at 0x46438B,
 * `movement/body-mass.md`), friction 0.6 and restitution 0.1
 * (0x46445C..0x46448E). */
export const PICKUP_MAKE: PropMake = { mass: 60, material: { friction: 0.6, restitution: 0.1 } }

/** How far a crate in water sinks a frame: 0x30 (0x464925). */
export const CRATE_SINK = 0x30
/** …and for how many frames: `[obj+0xBC]` = 25 (0x4664C6), counted down one a
 * frame, gone at 0 (0x4648FC, 0x46493E). */
export const SINK_FRAMES = 25

/** The splash's pitch: 95 and `rand()` & 31 more (0x46646E..0x466482). */
export const SPLASH_PITCH = 95
export const SPLASH_JITTER = 31

/** The line its own update holds an awake pickup to: ±0x3000 (0x464ADC). */
const MAP_LINE = 0x3000

/** A pickup's body where the scenery has it. */
export interface PickupBody {
  id: MapObject['id']
  at: PropPose
  half: Oriented['half']
}

/** One of them, from its wake until it is down, collected or sunk. */
export interface WokenCrate {
  /** The pickup's id, its art's (lib/game/scenery.ts). */
  id: MapObject['id']
  body: PropBody
  /** Bit 1 of `[body+0x44]`, up on a wreck's crate until its first touch: no blast
   * finds it (0x49AFDC). */
  unswept: boolean
  /** `[body+0x60]`: quiet steps running. */
  quiet: number
  /** Frames of sinking left, `[obj+0xBC]`: 0 while it flies. */
  sinking: number
}

/** Something at rest that one can meet. */
export interface CrateSolid extends FlightBody {
  /** The vehicle it is, or null. */
  vehicle: Building['id'] | null
}

export interface WokenCrateWorld {
  ground: FlightGround
  /** Whether (x, z) is in water, `IsInWater` (lib/game/terrain.ts,
   * `TerrainQuery.isWater`). */
  isWater(x: number, z: number): boolean
  /** The pickup with this id as it lies (lib/game/scenery.ts, `bodyOf`), or null
   * when there is none. */
  bodyOf(id: MapObject['id']): PickupBody | null
  /** Every pickup in the physics but the ones awake here, `hung` under a canopy: what a
   * sweep finds. */
  sweepable(): readonly (PickupBody & Pick<SweptPickup, 'hung'>)[]
  /** Everything else at rest within `reach` of a point: the map's boxes and the
   * other pickups. */
  solids(at: Vec, reach: number): readonly CrateSolid[]
  /** Every pig it can meet, one in the air to be pushed off as well
   * (lib/game/battle/loosePigs.ts). */
  pigs(): readonly PigNear[]
  /** It is awake: off whatever it lay on, and how fast it was falling already,
   * units a frame — a crate whose canopy is gone (lib/game/airDrop.ts). */
  woke(id: MapObject['id']): number
  /** Where it now is, for everything that asks (lib/game/scenery.ts, `place`). */
  moved(body: PickupBody): void
  /** Something has touched it (lib/game/scenery.ts, `touched`). */
  touched(id: MapObject['id']): void
  /** This pig has run into it, or it into the pig: whether the pig took it
   * (lib/game/scenery.ts, `metInPassing`). */
  met(id: MapObject['id'], pig: Pig['id']): boolean
  /** …or this vehicle: whether the pickup is gone (lib/game/battle/hullCrates.ts). */
  metVehicle(id: MapObject['id'], vehicle: Building['id']): boolean
  /** It lies where it last moved to (lib/game/scenery.ts, `land`). */
  landed(id: MapObject['id']): void
  /** It sank out of sight: gone (lib/game/scenery.ts, `lose`). */
  sank(id: MapObject['id']): void
  /** It goes up where it is (lib/game/pickupBlow.ts). */
  blow(id: MapObject['id']): void
  /** The tail of a frame of one still in the air, its own update's: a promotion point
   * turns and bobs there too (lib/game/medalSpins.ts). */
  spin(id: MapObject['id'], body: PropBody): void
  /** The battle's stream as the exe's `rand()`, which the splash's pitch draws
   * from (0x4AE3E0 at 0x46646E). */
  rand: Rand
}

export interface WokenCrates extends Pick<SweptPickups, 'swept' | 'push'> {
  /** Let a wreck's crate fall from where it was made, from rest. */
  drop(id: MapObject['id']): void
  /** Wake one where it lies, from rest (0x4A9720); one awake is left as it is. */
  wake(id: MapObject['id']): void
  /** The body of one in the air, for a thrown lob to push (lib/game/lobThing.ts); null
   * for any other. */
  bodyOf(id: MapObject['id']): PropBody | null
  /** A projectile has touched one: a wreck's crate is passed by no longer (0x466530).
   * Nothing for any other. */
  touched(id: MapObject['id']): void
  /** One awake goes this way from now, units a frame, whatever speed it had (0x4A9100). */
  launch(id: MapObject['id'], velocity: Velocity): void
  /** Put the middle of one awake here, its motion left alone; false for any other. */
  shift(id: MapObject['id'], to: Vec): boolean
  /** One has come down under its canopy where it was to rest: over water it sinks, as
   * one thrown there does, the same landing slot having both (0x466200, 0x46642F). */
  cameDown(id: MapObject['id']): void
  /** It is gone by another road, and is no longer stepped. */
  forget(id: MapObject['id']): void
  /** Step them all, a whole exe frame at a time. */
  update(delta: number): void
  /** How many are on the awake list: from the wake (0x4A97CE) to the landing
   * (0x46640E) or the rest rule (0x4154DA). The waits hold on it (0x415428). */
  awake(): number
  /** Whether one is sinking this frame, raising `[0x537FC0]` (0x4648F2), which
   * mode 13's wait holds on (0x495288). */
  sinking(): boolean
  /** Every one still in the air or in the water. */
  live(): readonly WokenCrate[]
  /** …and where each is drawn. */
  drawn(): PieceShot[]
}

const poseOf = ({ x, y, z, turn }: PropPose): PropPose => ({ x, y, z, turn })

/** How far the turn went in a step, as `[body+0x8C]` has it: the squares of what the
 * quaternion's four parts moved by, summed (0x4169E0..0x416B20). */
const turned = (a: Quat, b: Quat): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 + (a.w - b.w) ** 2

export function createWokenCrates(world: WokenCrateWorld, emit: Emit): WokenCrates {
  const live: WokenCrate[] = []
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0

  const wake = (id: MapObject['id'], unswept: boolean): WokenCrate | null => {
    const lying = world.bodyOf(id)
    if (lying === null) {
      console.warn(`woken crates: no pickup ${id} to wake`)
      return null
    }
    if (live.length === 0) carry = 0
    const body = wakeProp(lying.at, lying.half, PICKUP_MAKE)
    body.velocity.y = world.woke(id)
    const one = { id, body, unswept, quiet: 0, sinking: 0 }
    live.push(one)
    return one
  }

  const show = ({ id, body }: WokenCrate, at: PropPose): void => world.moved({ id, at: poseOf(at), half: body.half })

  /** One frame of the pickup's update on a sinking one: down 48, one count
   * less, and gone at 0 (0x4648FC..0x464956). */
  const sink = (one: WokenCrate): boolean => {
    one.body.from = poseOf(one.body)
    one.sinking -= 1
    one.body.y += CRATE_SINK
    if (one.sinking > 0) return false
    world.sank(one.id)
    return true
  }

  /** It lies where the step left it. */
  const stop = (one: WokenCrate): true => {
    show(one, one.body)
    world.landed(one.id)
    emit({ kind: 'crateStopped', id: one.id, at: poseOf(one.body) })
    return true
  }

  /** The landing slot, at the ground's contact point: its speed and its spin zeroed
   * and off the awake list, no position written (0x466407, 0x46640E). */
  const land = (one: WokenCrate, contact: Vec): boolean => {
    one.body.velocity = { x: 0, y: 0, z: 0 }
    one.body.spin = { x: 0, y: 0, z: 0 }
    // The type is its centre's tile's (0x46621E..0x46629E), and the water is asked at
    // the contact point cut to words (0x4662BB).
    const at = { x: Math.trunc(contact.x), y: Math.trunc(contact.y), z: Math.trunc(contact.z) }
    const { x, z } = one.body
    if (!WATER_TYPES.has(world.ground.tileType(x, z)) || !world.isWater(at.x, at.z)) return stop(one)
    return splash(one, at)
  }

  /** The landing slot's water arm, at the point where it touched. */
  const splash = (one: WokenCrate, at: Vec): boolean => {
    // 0x46642F..0x4664C6: the sound at its pitch and the splash there, the count of
    // 25, and the update's first sink in this same frame's walk.
    const pitch = SPLASH_PITCH + (world.rand() & SPLASH_JITTER)
    one.sinking = SINK_FRAMES
    world.touched(one.id)
    emit({ kind: 'crateSplashed', id: one.id, at, pitch })
    return sink(one)
  }

  /** Its update's arm at the map's lines (0x464ADC..0x464B60, 0x4651A9..0x4651BF): the
   * position alone. */
  const hold = (body: PropBody): void => {
    if (Math.trunc(body.x) < -MAP_LINE) body.x = -MAP_LINE
    if (Math.trunc(body.x) > MAP_LINE) body.x = MAP_LINE
    if (Math.trunc(body.z) < -MAP_LINE) body.z = -MAP_LINE
    if (Math.trunc(body.z) > MAP_LINE) {
      body.z = -MAP_LINE
      // It is there at once: nothing of it is drawn on the way over.
      body.from.z = -MAP_LINE
    }
  }

  /** The world's rest rule: thirteen quiet steps running put it to sleep. */
  const rests = (one: WokenCrate): boolean => {
    const { body } = one
    const { from } = body
    const far = (body.x - from.x) ** 2 + (body.y - from.y) ** 2 + (body.z - from.z) ** 2
    one.quiet = far <= QUIET_MOVE && turned(body.turn, from.turn) <= QUIET_TURN ? one.quiet + 1 : 0
    return one.quiet > QUIET_STEPS
  }

  /**
   * One exe frame of one: the world step, its contact slots for what it met, the
   * rest rule, then its own update. True when it is done with: down, at rest,
   * collected, sunk or blown up.
   */
  const frame = (one: WokenCrate): boolean => {
    if (one.sinking > 0) return sink(one)
    const { id, body } = one
    const { velocity, half } = body
    const reach = Math.hypot(...half) + Math.hypot(velocity.x, velocity.y, velocity.z)
    const solids = world.solids(body, reach)
    const pigs = world.pigs()
    const { bodies, ground } = stepProp(body, [...solids, ...pigs], world.ground)
    if (bodies.length > 0) world.touched(id)
    if (bodies.length > 0 || ground !== null) one.unswept = false
    for (const pig of pigs) if (bodies.includes(pig) && world.met(id, pig.id)) return true
    for (const solid of solids) {
      if (solid.vehicle === null || !bodies.includes(solid)) continue
      // Where the step has it is where it goes up.
      show(one, body)
      if (world.metVehicle(id, solid.vehicle)) return true
    }
    if (ground !== null) return land(one, ground)
    if (rests(one)) return stop(one)
    if (Math.abs(Math.trunc(body.x)) > THROWN_LIMIT || Math.abs(Math.trunc(body.z)) > THROWN_LIMIT) {
      show(one, body)
      world.blow(id)
      return true
    }
    hold(body)
    world.spin(id, body)
    return false
  }

  const forget = (id: MapObject['id']): void => {
    const index = live.findIndex((one) => one.id === id)
    if (index >= 0) live.splice(index, 1)
  }

  return {
    drop(id) {
      wake(id, true)
    },
    wake(id) {
      if (!live.some((one) => one.id === id)) wake(id, false)
    },
    bodyOf: (id) => live.find((one) => one.id === id && one.sinking === 0)?.body ?? null,
    touched(id) {
      const one = live.find((each) => each.id === id)
      if (one !== undefined) one.unswept = false
    },
    launch(id, { vx, vy, vz }) {
      const one = live.find((each) => each.id === id)
      if (one === undefined) throw new Error(`the pickup ${id} is thrown and is not awake`)
      one.body.velocity = { x: vx, y: vy, z: vz }
    },
    shift(id, to) {
      const one = live.find((each) => each.id === id)
      if (one === undefined) return false
      Object.assign(one.body, { x: to.x, y: to.y, z: to.z })
      show(one, one.body)
      return true
    },
    cameDown(id) {
      const lying = world.bodyOf(id)
      if (lying === null) throw new Error(`the pickup ${id} came down and has no body`)
      const { x, y, z } = lying.at
      if (!WATER_TYPES.has(world.ground.tileType(x, z)) || !world.isWater(x, z)) return
      const one = wake(id, false)
      if (one !== null) splash(one, { x, y: y + lying.half[1], z })
    },
    forget,
    swept: () => [
      ...live
        .filter((one) => one.sinking === 0 && !one.unswept)
        .map(({ id, body }): SweptPickup => ({ id, box: propBoxAt(body, body.half), hung: false })),
      ...world.sweepable().map(({ id, at, half, hung }): SweptPickup => ({ id, box: propBoxAt(at, half), hung }))
    ],
    push(id, by) {
      const one = live.find((each) => each.id === id) ?? wake(id, false)
      if (one === null) return
      const { velocity } = one.body
      one.body.velocity = { x: velocity.x + by.vx, y: velocity.y + by.vy, z: velocity.z + by.vz }
    },
    update(delta) {
      if (live.length === 0) {
        carry = 0
        return
      }
      carry += delta
      while (carry >= FRAME_SECONDS && live.length > 0) {
        carry -= FRAME_SECONDS
        // One that goes up wakes others, whose first step is the next frame's.
        for (const one of [...live].reverse()) if (frame(one)) forget(one.id)
      }
      for (const one of live) show(one, betweenProps(one.body, carry / FRAME_SECONDS))
    },
    awake: () => live.filter((one) => one.sinking === 0).length,
    sinking: () => live.some((one) => one.sinking > 0),
    live: () => live,
    drawn: () => live.map(({ id, body }) => ({ id, ...betweenProps(body, carry / FRAME_SECONDS) }))
  }
}
