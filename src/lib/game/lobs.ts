// The grenades in the air, and what they do when they stop.
//
// `grenade.ts` is one lob's arc, its bounce and its fuse; this is the WORLD's
// worth of them — the list, the substepping, what each contact resolves
// against, and the blast. It lived in `three/grenades.ts` around a pool of
// meshes, which is the same knot the bullets were in: a grenade could only
// exist where there was something to draw it.
//
// Nothing here draws or makes a noise. A splash, a skim, a dousing and a blast
// are ANNOUNCED (`LobEvents`) and whoever is presenting the battle decides what
// they look and sound like.
//
// The BLAST is the part with the least binary behind it, and `grenade.ts` says
// so at every constant. Decoded: the arc, the fuse and the ±0x400 box the
// projectile marks pigs in. Invented: how much it takes off, and the falloff.
//
// Game space (Y-down) throughout.

import {
  MINE_LAYER,
  armed,
  blastRange,
  answerContact,
  bounceLob,
  douseInWater,
  lob,
  lobBounce,
  isPlanted,
  lobOf,
  skipOffWater,
  inOrderMade,
  fuseSeconds,
  shardsOf
} from './grenade'
import { WaterArm, contactSpeed, waterArm } from './waterContact'
import { sinkFor } from './waterSink'
import { originY } from './body'
import { bodied, disguisesTouched, lobBody, pigBox, pigTouching, touchesPig } from './bodyTouch'
import type { Canopies, HurtCrates } from './bodyTouch'
import { boxesMet, contactOn, middleBefore } from './boxesMet'
import type { LaunchHolds } from './launchHold'
import { givePig } from './lobPig'
import type { PigBody } from './lobPig'
import { AT_REST, giveProp, isProp, pairOff } from './lobThing'
import type { AwakeThing, PickupMet, ThingBody } from './lobThing'
import { laidBirth, stillsOnTouch } from './laidCharge'
import { dropletBodies, dropletMeets, touchesDroplet } from './droplet'
import type { ScorchWorld } from './droplet'
import { sightSphere } from './blastSweep'
import type { Sweep } from './blastSweep'
import type { SightSphere } from './blastSight'
import { bodyCentre, shoveLob } from './shellShove'
import type { Lob, LobCounts, Lobbed } from './grenade'
import { countRefused, refusedFuse, uncounted } from './fallingMine'
import type { FallingMine } from './fallingMine'
import type { ShotCamera } from './shotCamera'
import { createShotChain } from './shotChain'
import { announceBurst, mend, sweepBurst } from './blast'
import { burstPoint } from './burstPoint'
import type { Gas } from './gas'
import { muzzleOffset } from './bullets'
import type { Bullets } from './bullets'
import { fanRounds } from './bulletFan'
import { ARM_FRAMES, SHELL_MINE, isMine } from './mines'
import type { Laid, Mines } from './mines'
import { TrippedBy } from './trippedMine'
import type { BlastWorld } from './blast'
import { HAND_BONE } from './pose'
import type { Point, Pose } from './pose'
import { isEmplaced, shotAim, shotHeading, shotMuzzle } from './barrel'
import { muzzleOf } from './muzzleFlash'
import type { Mounted } from './barrel'
import { contains } from './orientedBox'
import { FRAME_SECONDS, fromExeFrames } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { PROJECTILE, PROJECTILE_MASS, dragSpin, product } from './contactResponse'
import type { Inertia, Touch } from './contactResponse'
import type { Oriented } from './orientedBox'
import { groundBox } from './boxGround'
import type { BoxOnGround } from './boxGround'
import { flightAxes, spunAxes } from './projectileBody'
import type { ProjectileBody } from './projectileBody'
import { turnsToFlight } from './projectilePose'
import { inertiaOf } from './propBody'
import { ON_THE_FRAME, beginsFrame, framesFlown } from './frameClock'
import { driftLob, endLobFrame, fuseOut, groundLob, lobLift } from './lobFlight'
import { clickOnBounce, countClickFrame } from './lobClick'
import { countGravityFrame, landingDropsGravity } from './rollerGravity'
import { projectileCollider } from './projectileCollider'
import type { Random } from './random'
import { pastEdge } from './roundFlight'
import type { Pig } from './game'
import type { Target } from './targets'
import { orientedOf } from './obstacles'
import type { Obstacle, Obstruction } from './obstacles'
import type { TerrainQuery } from './terrain'
import type { Emit } from './events'

/**
 * How far a lob may move between its tests against what stands in the air —
 * a box, a pig: its own drawn size, so it cannot step over a thing it is
 * smaller than. 35 is what the body factory gives a projectile (`bulletSize`,
 * lib/game/projectile.ts). The ground is not one of them: every lob meets it
 * once a frame, at the frame's end — a grenade by its sphere (`land`), a
 * contact round by its box (`contactLanding`).
 */
export const LOB_STEP = 35

/** Straight up out of flat ground or water: up is −y in game space. */
const UP: Velocity = { x: 0, y: -1, z: 0 }

/** A place cut to whole units, as the exe's words keep it (0x4AE390). */
const whole = (at: Point): Point => ({ x: Math.trunc(at.x), y: Math.trunc(at.y), z: Math.trunc(at.z) })

/** A spin of so much a second as one of the exe's frames has it. */
const perFrame = (spin: Velocity): Velocity => ({
  x: spin.x * FRAME_SECONDS,
  y: spin.y * FRAME_SECONDS,
  z: spin.z * FRAME_SECONDS
})

/**
 * Flat ground or water met straight below. A sphere's contact lies `lobLift`
 * under its centre (lib/game/lobFlight.ts). A contact round meets the ground
 * by its box's corners (`contactLanding`) and brings its own touch; the other
 * boxes thrown — 59's fire bomb (#921) and the laid charges — are still met
 * at their own place.
 */
const levelTouch = (row: Lob): Touch => {
  const collider = projectileCollider(row.kind)
  return { normal: UP, lever: { x: 0, y: 'sphere' in collider ? lobLift(collider.sphere) : 0, z: 0 } }
}

/** The radius of a lob's sphere — the grenades' of 64 (the arms 0x4322AE and
 * 0x432278 of the switch at 0x432211, `weapons/fire/collider-by-kind.md`),
 * the fire-rain droplet's of 128 (0x432232) — or null for 59's FIRE BOMB,
 * the one timed lob whose collider is a box (64, 128, 64; 0x4322A2). */
const sphereOf = (row: Lob): number | null => {
  const collider = projectileCollider(row.kind)
  return 'sphere' in collider ? collider.sphere : null
}

/**
 * Where it leaves the hand.
 *
 * The shot's own byte map (0x47cf68) picks a row of 0x4d0ee0 per weapon and
 * the grenade family's rows have NOT been pulled out of it — that table is
 * read for weapons 6..0x26 and the grenades are 19..27, so they are in range
 * and simply not transcribed yet. The bone itself stands in meanwhile, which
 * puts the throw at the trotter rather than a hand's length in front of it.
 */
const THROW_FROM: Point = { x: 0, y: 0, z: 0 }

/** The world a grenade bounces around in — everything a BLAST needs (the pigs,
 * the dummies and the training rule, lib/game/blast.ts) plus the ground it
 * bounces off on the way there. */
export interface LobWorld extends BlastWorld, Pick<ScorchWorld, 'aloft' | 'toss'> {
  query: TerrainQuery
  obstacles: Obstruction
  /** What is buried in the ground: a thrown thing sets a mine off the same way a
   * foot does (lib/game/mines.ts) — and a mine that comes to rest is handed
   * over to it (`Lob.lays`), and taken back by an explosion that throws it. */
  mines: Mines
  /** The poison canister's stream (lib/game/gas.ts). Optional the way `fling`
   * is: a bare spec that throws no gas needs none. */
  gas?: Gas
  /** The guns' rounds in the air (lib/game/bullets.ts), which a SUPER
   * GRENADE's burst lets ten of go (`Lob.fan`). Optional the way `gas` is: a
   * bare spec that bursts no fan needs none. */
  bullets?: Pick<Bullets, 'release'>
  /** The crates, which this engine keeps out of its collision world
   * (lib/game/bodyTouch.ts): a contact round bursts on one, a thrown lob
   * bounces off it, and a laid charge that comes down on one stops on top of
   * it (`stopOnBody`). Optional the way `gas` is: a bare spec whose lobs meet
   * no crate needs none. */
  crates?: HurtCrates
  /** Told of every lob as it is made and of every laid thing as it comes down: what
   * hangs an effect on one and takes it off (lib/game/projectileEffects.ts). Optional
   * the way `gas` is. */
  hangs?: LobHangs
  /** The canopies a lob takes off the pigs it touches (lib/game/bodyTouch.ts).
   * Optional the way `gas` is: a bare spec drops nobody. */
  canopies?: Canopies
  /** Who is out of the world while its shot leaves, and what brings it back
   * (lib/game/launchHold.ts). Optional the way `gas` is: with none, a shot meets its
   * shooter from the first. */
  holds?: Pick<LaunchHolds, 'raise' | 'touched' | 'reached' | 'setOff' | 'passes'>
  /** A pig's body as a lob on its fuse bounces off it, or null for one out of
   * the physics (lib/game/lobPig.ts); `lostCanopy` when this very touch took its canopy.
   * Optional the way `gas` is: a bare spec's pigs all stand on their feet. */
  pigBody?: (pig: Pig, lostCanopy: boolean) => PigBody | null
  /** What a lob on its fuse comes off at the box or the crate with this id, asked once it
   * has touched it (lib/game/lobThing.ts). Optional the way `gas` is: in a bare spec
   * everything stands, and nothing is a building. */
  thing?: (id: Obstacle['id']) => ThingBody
  /** The pickups in the air that a thrown lob's body touches, which are neither among the
   * map's boxes nor among `crates` (lib/game/battle/lobbedThing.ts). Optional the way
   * `gas` is: in a bare spec none is thrown. */
  aloftMet?: (body: ProjectileBody) => readonly PickupMet[]
  /** The camera a throw hands the shot to (lib/game/shotCamera.ts). Optional
   * the way `gas` is: a bare spec has none. */
  camera?: Pick<ShotCamera, 'lob'>
  /** Where the hand is (lib/game/pose.ts). */
  pose: Pose
  /** The battle's own stream (lib/game/random.ts). The fuse is thrown with a
   * jitter of up to seven frames and that decides when it goes off, so it is
   * a roll the whole battle has to agree on. */
  random: Random
}

/** See `LobWorld.hangs`. */
export interface LobHangs {
  made(shot: Lobbed): void
  landed(shot: Lobbed): void
}

export interface Lobs {
  /** Throw one from this pig at `aim`, with the gauge's `charge` behind it —
   * or, `mounted`, from its mount's barrel and along it (lib/game/barrel.ts).
   * False if what it holds is not lobbed, or there is no hand to throw from. */
  throwOne(pig: Pig, aim: number, charge: number, mounted?: Mounted): boolean
  /**
   * PUT one down instead: born in front of the pig with no speed, it drops
   * straight down onto what is under it — or, born with its box in the
   * ground, is lifted onto it — and lies there (lib/game/laidCharge.ts).
   *
   * A charge is not a throw with the gauge left alone — it leaves the pig at a
   * different PLACE, at the laying clip's own event (lib/game/grenade.ts) —
   * and it is made with the `charge` the attack hands it, which for every
   * laid charge is `LAID_CHARGE`, nothing (lib/game/gauge.ts): the exe's shot
   * arm makes all four with a charge of 0 and a pitch of 0, so they are born
   * with no speed (`weapons/laid-charge-rest.md`, 0x47B3EC, 0x47B3F3; the
   * mines' 0x47B336, 0x47B33D).
   *
   * A MINE or an AP MINE is not parked on the pig, as a TNT is: its arm never
   * writes `[pig+0x16C]` (0x47B2C8..0x47B3AC), so neither the press nor the
   * camera has it.
   * False when what it holds is not something a pig plants.
   */
  plant(pig: Pig, charge: number): boolean
  /**
   * LET ONE GO from no hand at all: `skill`'s row at `at`, on `heading` (this
   * engine's) and the exe's `aim`, with `charge` behind it, and nobody's — a
   * strike airship's bomb, which 0x49B5A5 makes with a null owner
   * (lib/game/airships.ts). It makes no noise of its own, and the camera is
   * not handed it here: the airship's cargo arm does that for the one it
   * follows (lib/game/strikeCamera.ts). The shot made, or null when `skill`
   * has no row.
   */
  drop(skill: number, at: Point, heading: number, aim: number, charge: number): Lobbed | null
  /** One frame of every grenade in the air or rolling. */
  update(delta: number): void
  /** A blast went off: its one sweep shoves every lob it reaches and does not
   * set any of them off (lib/game/shellShove.ts, `shoveLob`) — a laid charge or
   * an AP MINE lying still among them, which flies until it is stilled again
   * where it comes down (`layDown`). */
  blasted(sweep: Sweep): void
  /**
   * The balls among them that can cut a blast's sight line
   * (lib/game/blastSight.ts): every grenade, gas canister and medicine ball
   * in the air or lying about, its sphere where its body is
   * (lib/game/blastSweep.ts, `sightSphere`).
   *
   * Not one the water doused, which is out of the physics while it sinks
   * (bit 0 of `[body+0x44]`, 0x437D57..0x437D60; the sweep's candidates skip
   * it, 0x406A3F). And not one going off: the world step runs a projectile's
   * `Detonate`, which makes its blast, and deletes it in the same pass
   * (0x4A8985..0x4A899F, `weapons/fire/explosion-in-destructor.md`), its body
   * going with it through the base destructor 0x45E060 (0x4327BC,
   * `weapons/projectile-destructor.md`; `objects/vehicle-wreck.md` § The
   * destructor); the blast is a new object appended to the world's list and
   * sweeps at its own first update, later in the walk
   * (`effects/child-first-update.md`, 0x48A579). So a grenade never hides
   * anything from its own blast, nor do any that go off in the same frame —
   * by their fuses, on landing or at one press — from each other's.
   */
  spheres(): SightSphere[]
  /**
   * `pig`'s second FIRE press: set off the shot it last fired and those
   * chained behind it, now.
   *
   * The exe's hand-detonate: the battle input handler hands the pig's parked
   * shot `[pig+0x16C]` to 0x435B90 on a fresh FIRE press when its row's +0x1D
   * is set (0x494839, `weapons/missiles.md`), and unless the shot is still in
   * its arming frames (0x435BB3..0x435BC0) that finishes it this frame —
   * the same blast the fuse or the touch runs (lib/game/grenade.ts,
   * `Lob.handDetonate`) — after passing the press on to the next shot in its
   * chain (0x435E6F). Which shot is parked once one has burst, and what the
   * chain holds, is lib/game/shotChain.ts.
   */
  detonateNow(pig: Pig['id']): void
  /**
   * Whether `pig`'s next FIRE press goes to a shot it threw: its `[pig+0x16C]`
   * holds one. The battle input handler tests that pointer before anything
   * else, and only when it is nil does the press go on to the pig's own
   * controls (0x494829, `weapons/missiles.md` § The pad STEERS the shot the
   * camera rides). So it is the POINTER and not what is in the air: after an
   * AIRBURST has burst nothing is parked while its five sub-shells still fall
   * (lib/game/shotChain.ts), and the press is the pig's again; once one of
   * them has ended the pointer is on a neighbour, which the press goes to and
   * does not set off.
   *
   * A charge it PLANTED does not count, though the exe parks one too
   * (0x47B41D; `weapons/laid-charge-press.md`): what the player sees is the
   * same. The handler that hands a press to the pointer runs only in modes 11
   * and 13 (its callers 0x4951CD, 0x495283), and there it turns a laid TNT or
   * 38 away at 0x494882, neither of their rows carrying the hand-detonate
   * flag nor the steered shot's 3 — FIRE does nothing. The remake's beats
   * reach the same nothing with the charge left out: the laying emptied the
   * hand (0x47CD83 → 0x4944F0, lib/game/attack.ts) and the waits at the turn's
   * end swallow the press. In mode 6, the four seconds, the handler does not
   * run at all and the pig walks, turns, aims and jumps (0x492820); counted
   * here, the charge would put the ARMED control set up and freeze it
   * (lib/game/battle/view.ts). `unit/plantedChargePress.spec.ts`.
   */
  parked(pig: Pig['id']): boolean
  /** …and the shot itself, or null when `parked` is false: what a reader of
   * the pointer measures, the computer's second press among them
   * (`ai/executor-arms.md` § 0x449E40, lib/game/battle/machineFacts.ts). */
  parkedShot(pig: Pig['id']): Lobbed | null
  /** …and the charge it LAID, when that is what the pointer holds and it is not
   * over yet: what the turn clock running out hands the camera
   * (`turns/run-out-camera.md`, 0x49007B; lib/game/battle/runOut.ts). */
  laid(pig: Pig['id']): Lobbed | null
  /**
   * How many are still LIVE: what keeps the shot sequence open and what the
   * battle's waits wait for.
   *
   * A SINKING one is: nothing sets it off and it hurts nobody, but every frame
   * of its sink raises the world's wait `[0x537FC0]` (0x435F97,
   * `weapons/fire/water-douse.md` § While it sinks) and the beat's waits stay
   * while that is up (0x495288, 0x49537E; `turns/aftermath.md`), the same as
   * for a sinking round (lib/game/bullets.ts `busy`).
   */
  live(): number
  /** The mines among them the plant pass can still meet in the air: not one
   * sinking, nor one it has refused already (lib/game/battle/plantPass.ts). */
  falling(): FallingMine[]
  /**
   * …and how many of the ones not sinking were THROWN rather than planted.
   *
   * The difference is the whole of "plant it and run": a grenade in the air holds
   * the pig still and turns the fire key into a detonator, and a charge lying at
   * its feet must do neither, or the four seconds the turn hands back are four
   * seconds of standing next to it (lib/game/spend.ts).
   */
  thrown(): number
  /** Every one that exists, sinking ones included — what a renderer draws. */
  all(): readonly Lobbed[]
  /** Where each one is and how long it has left — what a spec measures a miss
   * with, since a grenade that lands short looks exactly like a blast that does
   * not reach. */
  at(): { x: number; y: number; z: number; fuse: number }[]
  /**
   * The child `shot` handed the camera when it burst into children — the head
   * shard, the one every scattering destructor re-seats the camera on
   * (`weapons/cluster.md`, 0x432BA8) — or null for one that went off childless,
   * was doused or is still up. The camera on a shot asks it (lib/game/shotCamera.ts),
   * and the strike's of the fire bomb it rides, whose arm hands the camera its
   * upright droplet (0x43447C..0x4344AE, lib/game/strikeCamera.ts).
   */
  heir(shot: Lobbed): Lobbed | null
  clear(): void
}

/**
 * The destructor arms that CLEAR the tail's flag `[esp+0x13]` — they jump to
 * 0x4357F4 rather than 0x4357F9 — so a shot that ends in one leaves its
 * owner's pointer nil instead of handing it on (lib/game/shotChain.ts): kind 0
 * the AIRBURST (0x433755), 32 the SUPER GRENADE (its arm leaves at 0x433033
 * into the airburst's after-loop stores, 0x433755 and 0x43375E), 42 the mortar
 * (0x433CC5), 48 the tank's airburst (0x435313) and 51 the tank's mortar
 * (0x4357EF), 7 the MINE SHELL (0x434C4C, 0x434C55), 39 the AP MINE going off
 * in the air; and 3 (0x4344EF, then 0x43485A and 0x434860), 5 and 41, which no
 * row here carries
 * (`weapons/missiles.md` § Which shots one press
 * reaches; the switch is 0x4328DE over the table at 0x435A6C). Every other
 * arm, the CLUSTER's and the SUPER AIRBURST's among them, hands it on.
 * Exported for its spec, which walks it against the exe's list.
 */
export const CLEARS_SEAT: ReadonlySet<Lob['kind']> = new Set([0, 3, 5, 7, 32, 39, 41, 42, 48, 51])

/** A contact round's box met by the water (`intoWater`). */
interface BoxInWater {
  met: BoxOnGround
  inertia: Inertia
}

/** One body a lob comes off (`bounceOff`). */
interface Struck {
  /** The box it touched, and the lob's own body where it touched it. */
  box: Oriented
  body: ProjectileBody
  /** The two materials multiplied. */
  pair: Bounciness
  /** What takes the other half of the push: a pig, a vehicle, a piece or a crate on the
   * move. */
  awake: AwakeThing | null
  /** `ThingBody.touched`. */
  touched?: ThingBody['touched']
}

/** What on the move has had a lob's contact this frame: the exe finds one a frame, and
 * this walks the frame in pieces. */
type Answered = Set<Pig | Obstacle['id']>

export function createLobs(world: LobWorld, emit: Emit): Lobs {
  const flying: Lobbed[] = []
  /** Named in the order they were thrown (lib/game/bullets.ts). */
  let named = 0
  /** The ones going off now, out of the world before their blasts sweep
   * (`spheres`); each leaves the set as it ends. */
  const going = new Set<Lobbed>()
  /**
   * The SUPER AIRBURST's mark, the exe's `[0x51BAB8]` (lib/game/grenade.ts,
   * `marks`). Nothing in the exe resets it; here it lives as long as the
   * battle's lobs, and `clear` leaves it alone.
   */
  let mark = 0
  /** Which shot each pig's press goes to, and the chains behind them
   * (lib/game/shotChain.ts). */
  const chain = createShotChain<Lobbed>()
  /** The laid things STILLED this frame (`layDown`): a mine is out of the air
   * without a blast, the mines' from now on; a charge lies where it stopped
   * with its fuse running. */
  const down = new Set<Lobbed>()
  /** The projectile each mine at rest is: what an explosion throws. */
  const layers = new WeakMap<Laid, Lobbed>()
  /** The lobs a fire-rain droplet that ended on them has STRUCK (lib/game/droplet.ts,
   * `dropletMeets`): the one contact goes through both handlers, so each goes
   * off at its next test, whichever of the two the update reached first. */
  const struck = new Set<Lobbed>()
  const strike = (other: Lobbed): void => {
    struck.add(other)
  }
  /** What each burst that threw children handed the camera: its head shard
   * (`heir`). Weak, so a burst nobody asks about is forgotten with it. */
  const heirs = new WeakMap<Lobbed, Lobbed>()
  /** What in the air each lob has met this frame (`pigsStruck`, `thingStruck`). */
  const answeredBy = new WeakMap<Lobbed, Answered>()
  /** Where each lob's last frame left it, whole. Its x and z are the words
   * `[obj+0x2C]` and `[obj+0x2E]`, which the world step writes after the object's
   * own update (0x4A8982, then 0x4A8AAA and 0x4A8ACB): what the map's edge puts
   * it back on. All three are what the update measures the frame's movement from
   * (0x436163, 0x4362C1). */
  const filed = new WeakMap<Lobbed, Point>()
  /** …and its counts as that frame's update left them: what a douse in the
   * next stops them at (`intoWater`). */
  const counted = new WeakMap<Lobbed, LobCounts>()
  const lastCounts = (shot: Lobbed): LobCounts => {
    const last = counted.get(shot)
    if (last === undefined) throw new Error(`lobs: a shot of skill ${shot.skill} met something before it began a frame`)
    return last
  }
  /** Whether what `shot` meets in this frame finds it armed: in the state the
   * frame before left it in, the update coming after the contacts (0x4A8955,
   * then 0x4A895A). */
  const armedInFrame = (shot: Lobbed, row: Lob): boolean => armed(lastCounts(shot), row)
  /** The box lobs already said to have gone under the ground (`land`). */
  const sunk = new WeakSet<Lobbed>()
  /**
   * `shot` has left the list: the destructor's tail (0x4357F9). A DOUSED one
   * goes there straight from the quiet flag's test (0x4328C9), past every arm,
   * so it always hands on.
   */
  const ended = (shot: Lobbed): void => {
    const row = lobOf(shot.skill)
    if (row === null) console.warn(`lobs: an ended shot of skill ${shot.skill} has no row`)
    const handsOn = shot.doused || (row !== null && !CLEARS_SEAT.has(row.kind))
    chain.retire(shot, shot.owner, handsOn)
    struck.delete(shot)
    going.delete(shot)
  }
  /** `flying[i]` goes off: out of the list and among the `going` at once,
   * its blast in `off` for `goOff`. */
  const takeOff = (off: Lobbed[], i: number): void => {
    const [shot] = flying.splice(i, 1)
    going.add(shot)
    off.push(shot)
  }
  /**
   * The ones `takeOff` took, each bursting in turn — every one of them already
   * out of the world, so none hides anything from another's blast
   * (`spheres`). Whoever a burst makes begins where `flying` ends now.
   */
  const goOff = (off: readonly Lobbed[]): void => {
    for (const shot of off) {
      detonate(shot)
      const row = lobOf(shot.skill)
      if (row !== null) {
        emit({ kind: 'detonated', at: burstPoint(bodyCentre(shot, row.kind)), projectile: row.kind, damage: row.damage })
      }
      ended(shot)
    }
  }

  /** Everything within reach takes its share (lib/game/blast.ts). */
  const detonate = (shot: Lobbed): void => {
    const row = lobOf(shot.skill)
    // No row and there is nothing to announce either: a lob without one cannot
    // have been thrown in the first place (`throwOne` refuses).
    if (!row) return
    // A fire-rain DROPLET goes out with no effect and no sound: its destructor is
    // the common tail (0x4357F9; lib/game/droplet.ts), which `goOff` tells of.
    if (row.burnsOut === true) return
    // A GAS canister does not burst: its destructor is one last cloud and a
    // pop, with no 0x54 and no push — the exe's own shape (lib/game/gas.ts).
    if (row.gas !== undefined) {
      world.gas?.pop(shot)
      return
    }
    // …and the MEDICINE BALL's burst PUTS POINTS ON — same seam, the mirror
    // routine (lib/game/blast.ts `mend`; the row's `heals` is the read).
    // Either stands on its own centre, made whole (lib/game/burstPoint.ts,
    // 0x432862..0x4328A8) — a grenade's sphere 63 over its place, a laid
    // charge's box half its height over its underside — never on the ground
    // under it.
    const body = bodyCentre(shot, row.kind)
    const centre = burstPoint(body)
    if (row.heals) {
      mend(
        centre,
        { damage: row.damage, reach: blastRange(row) },
        world,
        emit
      )
      return
    }
    // The SUPER AIRBURST's mark (lib/game/grenade.ts, `marks`): an airburst
    // that bursts while it is set draws its `marked` effect and counts it
    // down (0x4333DC); the super's own blast draws its own and then SETS it,
    // before its children exist (0x4337FF).
    let effect = row.effect
    if (row.marked !== undefined && mark > 0) {
      mark--
      effect = row.marked
    }
    if (row.marks !== undefined) mark = row.marks
    // 59's FIRE BOMB has no blast: its arm plays its sound first, then lets its
    // droplets go (0x43425C..0x434270, lib/game/grenade.ts `blastless`).
    if (row.blastless === true) emit({ kind: 'scattered', at: { x: shot.x, y: shot.y, z: shot.z }, skill: shot.skill })
    // A SCATTERING burst lets its children go on top of its own blast — the
    // CLUSTER's five bomblets, the MORTAR's three sub-shells, the AIRBURST's
    // five, the SUPER AIRBURST's two whole airbursts (lib/game/grenade.ts,
    // `scatter`; the destructor arms 0x43290E, 0x4339A6, 0x4333DC and
    // 0x433763 read whole). `shardsOf` hands them over HEAD FIRST, which is
    // the one the exe's camera re-seats on (`heir`). Each is born its own `rise` above the
    // burst so none is inside the one before it (Y-down: higher is smaller),
    // flies at its row's charge on its own row, and credits the same thrower.
    // They are born off the burst's own point, its centre made whole, like the
    // blast (`weapons/cluster.md` § The height step goes up; each coordinate
    // through 0x4AE390, the mine shell's at 0x434A0A..0x434A2D).
    // Each one's fuse is rolled as it is made, below (`raise`).
    const shards = shardsOf(row, shot.heading)
    const made: Lobbed[] = []
    if (shards) {
      const at = { x: shot.x + centre.x - body.x, y: shot.y + centre.y - body.y, z: shot.z + centre.z - body.z }
      for (const shard of shards) {
        const child = lob(
          shard.skill,
          { x: at.x, y: at.y - shard.rise, z: at.z },
          shard.heading,
          shard.aim,
          shard.charge,
          () => 0
        )
        if (!child) continue
        child.id = named++
        // The thrower is kept as the child's owner — except where the
        // destructor pushes a NULL one, the MINE SHELL's (`Scatter.ownerless`,
        // 0x434A33): its mines are nobody's.
        if (row.scatter?.ownerless !== true) child.owner = shot.owner
        flying.push(child)
        made.push(child)
      }
      // …and into the shot's chain, behind it, in the order made: what a later
      // press reaches through it (lib/game/shotChain.ts).
      chain.insertAfter(shot, inOrderMade(made))
      // The head is the one the camera riding this shot is handed (`heir`).
      if (made.length > 0) heirs.set(shot, made[0])
    }
    /** The children's constructors, one after another in the order made: a child's
     * fuse is rolled (0x432080, 0x43209D), then what hangs on it is made, with that
     * one's rolls, and then the next child's. All of it behind the burst's own blast,
     * which every arm draws before it makes one (`weapons/cluster.md`), and before
     * that blast sweeps, at its first update (0x48A587). */
    const raise = (): void => {
      for (const child of inOrderMade(made)) {
        const own = lobOf(child.skill)
        if (own !== null) child.fuse = fuseSeconds(own, world.random)
        world.hangs?.made(child)
      }
    }
    if (row.blastless === true) {
      raise()
      return
    }
    // The row's own effect id where it has one — the bomblet's 0x47 dry
    // crack, an airburst's 0x53 on the mark; everything else takes the
    // family's 0x54 default.
    const charge = { damage: row.damage, reach: blastRange(row), effect, force: row.force }
    announceBurst(centre, charge, emit)
    raise()
    sweepBurst(centre, charge, world, emit, shot.owner)
    // …and a FAN of a gun's rounds after the blast: the SUPER GRENADE's ten
    // bullets, flat and evenly round from where it burst — its centre, made
    // whole, as the blast's (`weapons/missiles/press-chain.md`: "from where it
    // burst"; `weapons/fire/grenade-centre.md`: it bursts at its centre) — the thrower's
    // (lib/game/bulletFan.ts; kind 32's arm draws its blast at 0x432ECE and
    // makes them from 0x432F16). They are not chained behind it: the arm
    // leaves the owner's pointer nil (`CLEARS_SEAT`), a bullet's row carries
    // no hand-detonate flag (0x4C222D), so a press reaches none of them
    // whichever of them the pointer is later handed to (`weapons/missiles.md`
    // § What that makes of a press).
    if (row.fan) {
      if (!world.bullets) console.warn(`lobs: skill ${shot.skill} bursts into bullets and there are none to fly them`)
      else {
        for (const round of fanRounds(row.fan)) {
          world.bullets.release(row.fan.round, centre, round.heading, round.aim, shot.owner)
        }
      }
    }
  }

  /**
   * What a contact did to the thing that made it.
   *
   * `'burst'` is the rocket's: state 2 goes straight to state 6 on a landscape
   * contact (lib/game/grenade.ts, `Lob.contact`) or a body's (0x438462,
   * lib/game/bodyTouch.ts), and the destructor is where the blast is. Everything else either bounced, skipped or sank, and the
   * caller has nothing more to do about it.
   */
  type Landing = 'none' | 'settled' | 'burst'

  /** The pigs with a body to touch (lib/game/bodyTouch.ts, `bodied`). A hidden one's is
   * out of the physics (0x47D3B6): what is met there is its disguise (`disguisesAt`). */
  const pigsIn = (): readonly Pig[] =>
    bodied(world.pigs(), world.buildings, world.holds).filter((pig) => !pig.hidden)

  /** The boxes of the disguises `body` touches (lib/game/bodyTouch.ts). */
  const disguisesAt = (body: ProjectileBody): Oriented[] => disguisesTouched(body, world.pigs(), world.disguises)

  /** `shot` has touched something: its thrower is back (0x43828C, 0x437869;
   * lib/game/launchHold.ts). */
  const touched = (shot: Lobbed): void => world.holds?.touched(shot.owner)

  /** The canopies `shot` takes where it now is, whatever its kind and its
   * state: a grenade on its fuse, a round still arming, a droplet and a laid
   * charge on its way down with the rest (lib/game/bodyTouch.ts, `Canopies`).
   * Whose they were. */
  const takeCanopies = (shot: Lobbed, row: Lob): Set<Pig> => {
    const lost = new Set<Pig>()
    const { canopies } = world
    if (canopies === undefined) return lost
    const body = lobBody(shot, row)
    for (const pig of pigsIn()) {
      if (touchesPig(body, pig) && canopies.touched(pig)) lost.add(pig)
    }
    return lost
  }

  /**
   * The PIGS a lob on its fuse touches, each to be bounced off: it neither
   * bursts on one nor hurts it (0x4382D6 → 0x438462, state 2 alone;
   * `Pig::HitByProjectile` 0x478710 turns every one of these kinds away).
   *
   * One on its feet is asleep, a wall of the lob's OWN material (0x4139B0 →
   * 0x414010, the pair the lob's twice over). One in the air is awake and
   * brings its own pair and its half of the push (0x413A44..0x413FEB;
   * lib/game/lobPig.ts). `answered` is who of those has had the frame's contact.
   */
  const pigsStruck = (
    shot: Lobbed,
    row: Lob,
    body: ProjectileBody,
    lost: ReadonlySet<Pig>,
    answered: Answered
  ): Struck[] => {
    const own = lobBounce(row)
    const struck: Struck[] = []
    for (const pig of pigsIn()) {
      if (answered.has(pig) || !touchesPig(body, pig)) continue
      const met = world.pigBody === undefined ? { awake: null } : world.pigBody(pig, lost.has(pig))
      if (met === null) continue
      if (met.awake !== null) answered.add(pig)
      const pair = product(own, met.awake === null ? own : met.awake.material())
      struck.push({ box: pigBox(pig), body, pair, awake: met.awake })
    }
    return struck
  }

  /** The thing `id`, its box at `box`, as a lob comes off it, or null for one on the
   * move that has had the frame's contact. */
  const thingStruck = (
    row: Lob,
    { id, box }: PickupMet,
    body: ProjectileBody,
    answered: Answered
  ): Struck | null => {
    if (answered.has(id)) return null
    const thing = world.thing?.(id) ?? AT_REST
    if (thing.awake !== null) answered.add(id)
    return { box, body, pair: pairOff(lobBounce(row), thing), awake: thing.awake, touched: thing.touched }
  }

  /**
   * What `shot` meets on its way through a frame, tested every `LOB_STEP`: a
   * box, a disguise, a pig. The ground and the water it meets only at the frame's end
   * (`land`, `contactLanding`).
   */
  const settle = (shot: Lobbed, was: Point, answered: Answered): Landing => {
    // Its own row's physics material — the surface multiplies its half in.
    const row = lobOf(shot.skill)
    if (!row) return 'none'
    // A pig's canopy first, ahead of what the lob does to it.
    const lost = takeCanopies(shot, row)
    // A fire-rain DROPLET meets things by its own handler (lib/game/droplet.ts)
    // and ends, with nothing, on what stops it.
    if (row.burnsOut === true) return dropletMeets(shot, was, row, flying, world, emit, strike) ? 'burst' : 'none'
    // …and anything else that touches one goes off, whatever it is and
    // whatever state it is in (0x43841E → 0x43845C): a grenade on its fuse, a
    // laid charge on its way down, a mine-layer.
    const body = lobBody(shot, row)
    if (struck.delete(shot) || touchesDroplet(body, dropletBodies(flying))) return 'burst'
    const from = middleBefore(body, shot, was)
    if (stillsOnTouch(row.kind)) return stopOnBody(shot, row, body, from, was.y)
    // The map's boxes and the crates, each touched by the lob's own collider
    // (lib/game/boxesMet.ts), except the hull it was thrown inside of, which is
    // met at the frame's end (`meetSeat`).
    const swept = boxesMet(world.obstacles, body, from, (id) => id === shot.within)
    if (row.contact && swept.boxes.length > 0) {
      shot.y = was.y
      return 'burst'
    }
    /** What it comes off: the boxes, the disguises and the crate first… */
    const off = swept.boxes.flatMap(
      (box) => thingStruck(row, { id: box.id, box: orientedOf(box) }, swept.body, answered) ?? []
    )
    const disguises = disguisesAt(body)
    const crate = world.crates === undefined ? null : world.crates.touching(body)
    if (crate !== null) {
      // The crate's own side of the touch, whatever touches it: one still
      // under its canopy drops (lib/game/bodyTouch.ts, `bodyMet`).
      if (world.crates !== undefined) world.crates.touched(crate.id)
    }
    if (disguises.length > 0 || crate !== null) {
      touched(shot)
      // A contact round goes off on a crate or a disguise as on a pig, once it is
      // armed: state 2's own arm (0x4382EB → 0x438462).
      if (row.contact && armedInFrame(shot, row)) return 'burst'
      if (!row.contact) {
        const pair = pairOff(lobBounce(row), AT_REST)
        off.push(...disguises.map((box): Struck => ({ box, body, pair, awake: null })))
        const struck = crate === null ? null : thingStruck(row, { id: crate.id, box: orientedOf(crate.box) }, body, answered)
        if (struck !== null) off.push(struck)
      }
    }
    // …and the pickups in the air, which a thrown lob alone meets yet (#929).
    for (const pickup of row.contact ? [] : (world.aloftMet?.(body) ?? [])) {
      world.crates?.touched(pickup.id)
      touched(shot)
      const struck = thingStruck(row, pickup, body, answered)
      if (struck !== null) off.push(struck)
    }
    const objects = off.length > 0
    // …then the pigs. A contact round goes off on the one it touches, where it
    // touches it (0x438462, lib/game/bodyTouch.ts); the rest come off it.
    if (!row.contact) off.push(...pigsStruck(shot, row, body, lost, answered))
    if (off.length > 0) {
      const speed = speedOf(shot)
      const came = velocityOf(shot)
      for (const one of off) bounceOff(shot, row, one, was, came)
      // …and an object's handler clicks it like the ground's (0x43837B); a
      // pig's touch leaves before the click (0x4382D6).
      if (objects) clickOnBounce(shot, row, speed, emit)
      return 'settled'
    }
    if (!row.contact || pigTouching(body, pigsIn()) === null) return 'none'
    // One still arming has touched it all the same: the hold ends ahead of the test
    // of its state (0x43828C..0x4382A0, then 0x438462).
    touched(shot)
    return armedInFrame(shot, row) ? 'burst' : 'none'
  }

  /**
   * A thrown lob off a BOX it touches — one of the map's, a crate's, a disguise's or a pig's: the
   * response the ground gives it, on the contact its own collider makes
   * (`contactOn`): along that contact's normal, and only when it is closing
   * (0x4141F4). So a grenade beside a wall is not held up by it, and one on a
   * roof stands on it.
   *
   * The way it went INTO the face since `was` is taken back, as the whole of
   * its height was: the exe has no such step for one so slow
   * (`movement/sweep.md` § The test, 0x406D3C) and leaves it a little deeper.
   *
   * `came` is its velocity before any answer of this test's, which every contact of it has
   * (0x407A6C).
   */
  const bounceOff = (
    shot: Lobbed,
    row: Lob,
    { box, body, pair, awake, touched: told }: Struck,
    was: Point,
    came: Velocity
  ): void => {
    if ('point' in body) throw new Error(`lobs: a lob of kind ${row.kind} has no size to bounce by`)
    const contact = contactOn(body, box)
    if (contact === null) return
    const { normal, point } = contact
    const centre = 'sphere' in body ? body.sphere : body.box.centre
    const into = (shot.x - was.x) * normal.x + (shot.y - was.y) * normal.y + (shot.z - was.z) * normal.z
    if (into < 0) {
      shot.x -= into * normal.x
      shot.y -= into * normal.y
      shot.z -= into * normal.z
    }
    const lever = { x: point.x - centre.x, y: point.y - centre.y, z: point.z - centre.z }
    const inertia = 'box' in body ? inertiaOf(body.box, PROJECTILE_MASS) : PROJECTILE
    told?.(came)
    if (awake === null) answerContact(shot, { normal, lever }, pair, null, inertia)
    else if (isProp(awake)) giveProp(shot, { normal, lever }, { point, box }, pair, awake, inertia)
    else givePig(shot, { normal, lever }, pair, awake)
  }

  /**
   * A ball thrown by a pig in a seat, against the hull it was born in, at a
   * frame's end; `was` is where the frame began.
   *
   * `[exe]` Nothing takes that hull out of the physics: the throw raises the
   * pig's own body bit alone (0x47B1DB), and no sweep asks whose the shot is
   * (0x406660, 0x406BB0). The pair is asked once a frame, about the whole of it
   * (`movement/sweep.md` § The test; lib/game/boxesMet.ts), and a wall turns the
   * ball back from the inside as from the outside (0x404200,
   * `movement/box-sphere.md`): the exe's defect, built as it is
   * (docs/facts/exe-fixes.md). Which throws come back is a matter of where the
   * frames fall: thrown level, the least comes back off the nose of either tank,
   * and one of half the gauge or more is out
   * (`weapons/heal-from-vehicle.py`). Asked every `LOB_STEP` like the rest, one of
   * half the gauge would hit the wall on its way.
   *
   * Once the ball stands clear outside, the hull is a box like any other.
   */
  const meetSeat = (shot: Lobbed, row: Lob, was: Point): void => {
    const body = lobBody(shot, row)
    if (!('sphere' in body)) throw new Error(`lobs: a kind ${row.kind} thrown from a seat has no sphere`)
    const hull = world.obstacles.around(shot.x, shot.z, body.radius).find(({ id }) => id === shot.within)
    if (hull === undefined) {
      shot.within = undefined
      return
    }
    const swept = boxesMet({ around: () => [hull] }, body, middleBefore(body, shot, was))
    if (swept.boxes.length === 0) {
      if (!contains(orientedOf(hull), body.sphere)) shot.within = undefined
      return
    }
    if (!('sphere' in swept.body)) throw new Error('lobs: the sweep handed back another shape')
    shot.x += swept.body.sphere.x - body.sphere.x
    shot.y += swept.body.sphere.y - body.sphere.y
    shot.z += swept.body.sphere.z - body.sphere.z
    const speed = speedOf(shot)
    const struck = thingStruck(row, { id: hull.id, box: orientedOf(hull) }, swept.body, new Set())
    if (struck !== null) bounceOff(shot, row, struck, { x: shot.x, y: shot.y, z: shot.z }, velocityOf(shot))
    clickOnBounce(shot, row, speed, emit)
    touched(shot)
  }

  /**
   * A laid thing is STILLED where it first touches (lib/game/laidCharge.ts,
   * `stillsOnTouch`; `weapons/laid-charge-rest.md` § It stops dead at the
   * first thing it touches): its velocity and spin zeroed (0x4A9EE0), off the
   * world's list so nothing moves it (0x4A9E50), and its rotation set back to
   * none (slot +0x48 with (0, 0, 0)) — `unturned` (lib/game/projectilePose.ts,
   * `lobPose`). Its underside is at `bottom`. A mine is the mines' from then
   * on (`Lob.lays`), with its age, for it has partly armed in the air; the
   * MINE SHELL's is a plain MINE. A charge lies there, its fuse running,
   * until it goes off or an explosion throws it (`blasted`) — and is stilled
   * here again where that throw brings it down.
   */
  const layDown = (shot: Lobbed, row: Lob, bottom: number): void => {
    shot.y = bottom
    shot.vx = 0
    shot.vy = 0
    shot.vz = 0
    shot.spin = { x: 0, y: 0, z: 0 }
    shot.unturned = true
    world.hangs?.landed(shot)
    if (row.lays !== true) shot.resting = true
    // One refused in the air is counting down: it is handed over with its
    // count, once the step is known to be over for it (`update`).
    else if (shot.refused === undefined) {
      const mine = world.mines.put(shot, flavourOf(shot))
      if (mine !== null) layers.set(mine, shot)
    }
    down.add(shot)
  }

  /** Which mine a lob that lays comes down as, 35 or 36: a MINE SHELL's is a
   * plain MINE (`SHELL_MINE`). */
  const flavourOf = (shot: Lobbed): Laid['skill'] => (shot.skill === MINE_LAYER ? SHELL_MINE : shot.skill)

  /** `flying[i]` is a projectile no more, or the mines' now: out of the air,
   * with no blast and nothing born of it, and no destructor run, so its owner's
   * press goes where it went. */
  const leaveAir = (shot: Lobbed): void => {
    flying.splice(flying.indexOf(shot), 1)
    chain.retire(shot, undefined, false)
  }

  /** Where the plant pass finds a falling mine: where its last frame left it,
   * since the pass runs between two of the exe's steps. */
  const standsAt = (shot: Lobbed): Point =>
    shot.age - fromExeFrames(framesFlown(shot.age)) > ON_THE_FRAME ? lastFiled(shot) : whole(shot)

  /**
   * A laid thing against a BODY, every `LOB_STEP`: a box the map stands for,
   * a disguise, a crate or a pig, each touched by its own box, `body`. `Projectile::OnHit` stills it there with the same three
   * calls the ground arm makes and takes no height (0x4384DF): it stays ON TOP
   * of what it touched, and nothing goes off — the body handler's burst is
   * state 2's alone (0x438462), and a laid thing is in 0, 1 or 3. A box, a
   * disguise or a crate puts it back where the step began, as a box does every lob.
   */
  const stopOnBody = (shot: Lobbed, row: Lob, body: ProjectileBody, from: Point, wasY: number): Landing => {
    if (boxesMet(world.obstacles, body, from).boxes.length > 0 || disguisesAt(body).length > 0) {
      layDown(shot, row, wasY)
      return 'settled'
    }
    if (world.crates !== undefined) {
      const crate = world.crates.touching(body)
      if (crate !== null) {
        // The crate's own side of the touch: one still under its canopy drops
        // (lib/game/bodyTouch.ts, `bodyMet`).
        world.crates.touched(crate.id)
        layDown(shot, row, wasY)
        return 'settled'
      }
    }
    if (pigTouching(body, pigsIn()) !== null) {
      layDown(shot, row, shot.y)
      return 'settled'
    }
    return 'none'
  }

  /**
   * …and against the GROUND, at a frame's end. The landscape handler runs its
   * buried-mine arm first, which asks nothing of the kind (0x437A6E: landing
   * on a mine tile trips it), then the water test — slow as these come down,
   * that is the douse and the sink with no blast (0x437C8C) — and on dry ground
   * the arm stills it, zeroes its turn and seats it on the ground under it,
   * kinds 38 and 39 through 0x437F82, 52 and 53 straight to
   * 0x437FA5..0x438048. It goes nowhere across. One born with its box in the
   * ground is lifted out on its first step and seated by the same arm, at the
   * same place (0x40E6D0; `weapons/laid-charge-rest.md` § Born with its box in
   * the ground): its underside under the ground is seated the same as one
   * that fell there.
   *
   * On WATER one an explosion threw always comes down steeper than it
   * travels, so the plunge douses it whatever its speed (0x437C92) and it
   * sinks without going off. One that came in grazing and fast enough to
   * skim — only from a throw that lands well above where it began — has its
   * skim (0x437E5D) and then falls through into the same landing code
   * (0x437F10; map 0x438190 → 0x437FA5), stilled and seated on the water as
   * on dry ground (`weapons/fire/blast-push-projectile.md` § A thrown charge
   * coming down on water).
   */
  const seat = (shot: Lobbed, row: Lob): Landing => {
    if (wetAt(shot)) {
      trodden(shot)
      const landed = intoWater(shot, row, null)
      if (!shot.doused) layDown(shot, row, world.query.surface(shot.x, shot.z))
      return landed
    }
    const ground = world.query.height(shot.x, shot.z)
    if (shot.y < ground) return 'none'
    trodden(shot)
    layDown(shot, row, world.query.height(shot.x, shot.z))
    return 'settled'
  }

  /** A MINEFIELD is set off by anything that touches it, not only by a foot:
   * the projectile's landscape handler (0x4377d0) tests the same tile bit the
   * pig's ground update does and spawns the same blast (0x437a50,
   * lib/game/mines.ts). No test of the kind stands before it, so a grenade, a
   * rocket and a bullet (lib/game/bullets.ts) are all one here. On CONTACT
   * rather than at rest — a grenade that bounces once on a mine and rolls off
   * has still trodden on it — and AHEAD of the water arms, so a wet mine tile
   * goes off under what then sinks or skips (the arms at 0x437bfb come after). */
  const tread = (shot: Lobbed): void => {
    if (world.mines.tread(shot.x, shot.z, TrippedBy.Round)) {
      emit({ kind: 'mineTripped', at: { x: shot.x, y: world.query.height(shot.x, shot.z), z: shot.z } })
    }
  }

  /** Where the last frame left `shot` (`filed`). */
  const lastFiled = (shot: Lobbed): Point => {
    const last = filed.get(shot)
    if (last === undefined) throw new Error(`lobs: a shot of skill ${shot.skill} never began a frame`)
    return last
  }

  /** Its movement over the frame just ended, in whole units, the step's lift out
   * of the ground in it: what the update turns the body along (0x436163). */
  const moved = (shot: Lobbed): Velocity => {
    const last = lastFiled(shot)
    const now = whole(shot)
    return { x: now.x - last.x, y: now.y - last.y, z: now.z - last.z }
  }

  /** `shot` put back where its last frame left it if it is past the map's edge,
   * its height and its velocity kept. Whether it was. */
  const putBackInside = (shot: Lobbed): boolean => {
    if (!pastEdge(shot)) return false
    const last = lastFiled(shot)
    shot.x = last.x
    shot.z = last.z
    return true
  }

  /**
   * THE MAP'S EDGE, at a frame's end after its contacts: past ±15871 on x or z
   * the projectile's update puts it back and finishes it (0x436044..0x43614C),
   * whatever its kind, so its destructor runs there as on land: a bazooka's
   * rocket bursts in the air (`weapons/fire/bazooka-after-skim.md` § What ends
   * it). Not one still arming, in state 0 (0x43601C): that is asked ahead of
   * the switch that ends the arming (0x43695A), so of the update before.
   *
   * One that touched the ground or the water out there on this frame is inside
   * again before this is asked: the landscape handler puts it back first
   * (0x437882..0x4379A5; `trodden`). So a skim across the line is a skim, and
   * the burst is the next frame's; and a grenade on the ground is held at the
   * line until its fuse.
   */
  const overTheEdge = (shot: Lobbed, row: Lob): boolean => armedInFrame(shot, row) && putBackInside(shot)

  /** The landscape handler's first arms, in its order: back inside the map's
   * edge (0x437882..0x4379A5), then the buried mine under it there (0x437A6E). */
  const trodden = (shot: Lobbed): void => {
    putBackInside(shot)
    tread(shot)
  }

  const velocityOf = ({ vx, vy, vz }: Lobbed): Velocity => ({ x: vx, y: vy, z: vz })

  /** How fast `shot` meets what it meets: the length of its velocity before
   * the response, the contact's `+0x14` (lib/game/lobClick.ts). */
  const speedOf = (shot: Lobbed): number => Math.hypot(shot.vx, shot.vy, shot.vz)

  /** Whether `shot` is in water: over a wet tile and at or under its surface. */
  const wetAt = (shot: Lobbed): boolean =>
    world.query.isWater(shot.x, shot.z) && shot.y >= world.query.surface(shot.x, shot.z)

  /**
   * WATER, and it is ONE contact — the surface and the bed are the same
   * plane. `Projectile::OnHitLandscape` (0x4377d0) splits on the contact
   * scalar: under 150 it douses (0x437bfb, gated on the water test
   * `0x4A6FA0`), over it the thing is kicked up and skips (0x437e5d). The
   * shipped maps' water is 0 to 48 units deep, so where the water is and where
   * the ground is are the same place. (The `Sound::Play(0x28)` this used to
   * name here belongs to the MINEFIELD arm of the same handler — see the
   * correction in `grenade.ts`.)
   *
   * `box` is a contact round's own contact, where its box's lift left it
   * (`contactLanding`), and its own inertia: a skim's response takes its lever
   * from the corners and the material from the tile under them (0x414010 on the record
   * 0x40E6D0 wrote, 0x415590 at the corners' mean). Null for the rest, which
   * are put on the surface and touched straight below (`levelTouch`).
   */
  const intoWater = (shot: Lobbed, row: Lob, box: BoxInWater | null): Landing => {
    const level = world.query.surface(shot.x, shot.z)
    const on = { x: shot.x, y: level, z: shot.z }
    // The splash happens either way — the handler does it before it looks at
    // the speed at all.
    emit({ kind: 'splashed', at: on })
    // FAST AND GRAZING: it SKIPS — 150 or more in all, and flatter than 45°
    // (0x437c8c, 0x437c92). The engine resolves the contact with the tile's
    // own material and then ADDS a kick straight up (0x4A9260 at an angle of
    // 0x400 — a quarter turn) of a fifth of the contact's speed, which is a
    // stone off a pond (lib/game/grenade.ts, `skipOffWater`). FAST AND
    // RISING, the arm jumps past the skim to 0x437F10 (0x437e68): the same
    // response and the same landing after it, but no sound, no spray and no
    // kick.
    // **A ROCKET SKIPS LIKE ANYTHING ELSE.** A first pass read play's "важно в
    // воде не взрывается, а тонет" as "a rocket never skims" and made it a
    // divergence; play corrected it on sight — "ракеты скачат! как и гранаты! я
    // про потонуть когда нельзя скакать!" The rule was the exe's all along and
    // there is no special case: fast along the surface it skips, and when it
    // cannot skip it goes DOWN without going off. (The kinds the arm douses
    // whatever the speed are passed in with the row — none of the lobs is one:
    // lib/game/waterContact.ts.)
    const arm = waterArm(row.kind, shot)
    if (arm !== WaterArm.Douse) {
      const speed = speedOf(shot)
      const contact = contactSpeed(shot)
      if (box === null) {
        shot.y = level
        bounceLob(shot, levelTouch(row), world.query.tileType(shot.x, shot.z), lobBounce(row))
      } else {
        const { point, lever } = box.met
        bounceLob(shot, { normal: UP, lever }, world.query.tileType(point.x, point.z), lobBounce(row), box.inertia)
      }
      if (arm === WaterArm.Skim) {
        skipOffWater(shot, contact)
        emit({ kind: 'skimmed', at: on })
      }
      // …and the skip, or the rise, falls through into the landing code: its
      // first switch takes a ROLLER's gravity off (0x437F10 → 0x437F1D →
      // 0x437F6C, lib/game/rollerGravity.ts), and its bounce arm clicks a
      // grenade (0x43804B → 0x438103).
      landingDropsGravity(shot, row)
      clickOnBounce(shot, row, speed, emit)
      return 'settled'
    }
    // …or it goes in and DOWN, and it does not go off. The quiet flag is the
    // engine's (0x437d34) — play remembered it before the binary said so,
    // "по-моему даже не взрываться" — and so is the sink: stopped dead where it
    // touched, then 32 a frame for 25 frames (lib/game/waterSink.ts).
    // …and a ROCKET goes the same way. Play, and the exe: the water test comes
    // FIRST in the handler (0x437c74) and the douse sets the quiet flag the
    // destructor reads before anything else (0x4328c9), so nothing that goes
    // in the water goes off — contact weapon or not.
    douseInWater(shot, level, lastCounts(shot))
    emit({ kind: 'doused', at: on })
    return 'settled'
  }

  /**
   * The ground under a point as a contact round meets it: the water's surface
   * over a wet tile, the ground elsewhere — the remake's water, whose bed is
   * the same place (`intoWater`).
   */
  const groundUnder = (x: number, z: number): number =>
    world.query.isWater(x, z) ? world.query.surface(x, z) : world.query.height(x, z)

  /**
   * A CONTACT round against the ground and the water, at a frame's end, after
   * the frame's whole move and its gravity, as a grenade's (`land`): the
   * physics integrates every body and then sweeps each, once a frame
   * (0x4166A0; `weapons/fire/static-contact-response.md` § Where it runs).
   * Its collider is a box (`weapons/fire/collider-by-kind.md`), and the ground
   * meets it when a CORNER is at or under it, not its centre: the
   * heightfield's box test (0x40E6D0, lib/game/boxGround.ts), inside the
   * physics step, so a box more than 1 deep is lifted until its deepest corner
   * is 1 to 2 under (0x40E875..0x40E8C2). The handler then runs where the
   * lift left it, and judges water by the tile under the CENTRE
   * (0x437BE9, 0x437C74; `weapons/fire/bazooka-after-skim.md` § The water
   * contact): on land it goes off there (0x437F31), and the blast is centred
   * on it (`weapons/fire/box-burst-height.md`).
   *
   * Its box lies along the move of the frame before, turned by its spin
   * (`Lobbed.axes`).
   */
  const contactLanding = (shot: Lobbed, row: Lob): Landing => {
    const body = lobBody(shot, row)
    if (!('box' in body)) throw new Error(`lobs: a contact round of kind ${row.kind} has no box`)
    const met = groundBox(body.box, groundUnder, true)
    if (met === null) return 'none'
    shot.y -= met.lift
    trodden(shot)
    if (world.query.isWater(shot.x, shot.z)) return intoWater(shot, row, { met, inertia: inertiaOf(body.box, PROJECTILE_MASS) })
    return 'burst'
  }

  /**
   * A GRENADE against the ground and the water, at a frame's end — the
   * physics finds its contacts once a frame, after the step (lib/game/lobFlight.ts).
   * Its sphere is lifted straight up out of the ground if it has sunk in,
   * the ground touches it at the nearest point (lib/game/sphereGround.ts),
   * and the response runs on that touch before the landscape handler's arms
   * (0x4A8945 before 0x4A8955).
   */
  const land = (shot: Lobbed, row: Lob): Landing => {
    if (stillsOnTouch(row.kind)) return seat(shot, row)
    const radius = sphereOf(row)
    if (radius === null) {
      // `[gap]` 59's FIRE BOMB is a timed BOX: it bursts in the air 10..17
      // frames after it is let go, but let go less than about a thousand over
      // the ground it can reach the ground first, and how its box meets the
      // ground and the water is not built (#921). Said once a bomb, the
      // moment it is under.
      if (shot.y > world.query.height(shot.x, shot.z) && !sunk.has(shot)) {
        sunk.add(shot)
        console.warn(`lobs: a kind ${row.kind} box went under the ground: its landing is not built`)
      }
      return 'none'
    }
    if (wetAt(shot)) {
      trodden(shot)
      return intoWater(shot, row, null)
    }
    const touched = groundLob(shot, world.query, radius)
    if (touched === null) return 'none'
    trodden(shot)
    const speed = speedOf(shot)
    bounceLob(shot, touched.touch, world.query.tileType(touched.point.x, touched.point.z), lobBounce(row))
    // Every touch runs the landing code, one that is not closing too, so a
    // ROLLER on the ground never has gravity (0x437F1D, 0x437F6C;
    // lib/game/rollerGravity.ts).
    landingDropsGravity(shot, row)
    clickOnBounce(shot, row, speed, emit)
    return 'settled'
  }

  /**
   * Fly `shot` from `from` seconds of age to its age now. Each of the exe's
   * frames is a straight line at the velocity it began with, walked in steps
   * no longer than `LOB_STEP` for what the lob meets on the way (`settle`),
   * and ended where the battle's clock passes it: gravity, the spin drag, the
   * ground (`land`, `contactLanding`), the map's edge (`overTheEdge`), and last
   * the fuse (`fuseOut`). True when it is spent — its fuse ran out, a contact
   * set it off, or it left the map.
   */
  const fly = (shot: Lobbed, from: number): boolean => {
    const row = lobOf(shot.skill)
    const answered = answeredBy.get(shot) ?? new Set<Pig | Obstacle['id']>()
    answeredBy.set(shot, answered)
    let at = from
    for (;;) {
      const ends = framesFlown(shot.age) > framesFlown(at)
      const to = ends ? (framesFlown(at) + 1) * FRAME_SECONDS : shot.age
      if (beginsFrame(at, to)) {
        answered.clear()
        filed.set(shot, whole(shot))
        counted.set(shot, { age: fromExeFrames(framesFlown(at)), fuse: shot.fuse })
        // The step turns the body by its spin, less the frame's drag, before the
        // contacts are found (0x4147D0).
        if (row !== null && turnsToFlight(row.kind)) shot.axes = spunAxes(shot.axes, perFrame(dragSpin(shot.spin)))
      }
      if (walk(shot, Math.max(0, to - at), answered)) return true
      if (!ends || shot.doused || down.has(shot)) return false
      at = to
      const began = {
        x: shot.x - shot.vx * FRAME_SECONDS,
        y: shot.y - shot.vy * FRAME_SECONDS,
        z: shot.z - shot.vz * FRAME_SECONDS
      }
      endLobFrame(shot)
      if (row !== null && shot.within !== undefined) meetSeat(shot, row, began)
      if (row !== null && row.contact) {
        const landed = contactLanding(shot, row)
        if (landed !== 'none') touched(shot)
        if (landed === 'burst') return true
      } else if (row !== null && land(shot, row) !== 'none') touched(shot)
      if (row !== null && !shot.doused && !down.has(shot) && overTheEdge(shot, row)) return true
      if (row !== null && turnsToFlight(row.kind)) shot.axes = flightAxes(moved(shot)) ?? shot.axes
      // The update's counts run after the frame's contacts (lib/game/lobClick.ts,
      // lib/game/rollerGravity.ts).
      countClickFrame(shot)
      if (row !== null) countGravityFrame(shot, row)
      if (shot.doused || down.has(shot)) return false
      if (fuseOut(shot)) return true
      if (shot.refused !== undefined && countRefused(shot.refused)) return true
    }
  }

  /** `seconds` of a frame's straight line, in steps no longer than
   * `LOB_STEP`. True when what it met set it off. */
  const walk = (shot: Lobbed, seconds: number, answered: Answered): boolean => {
    const speed = Math.hypot(shot.vx, shot.vy, shot.vz)
    const steps = Math.max(1, Math.ceil((speed * seconds) / LOB_STEP))
    let spent = false
    for (let step = 0; step < steps && !spent && !shot.doused && !down.has(shot); step++) {
      const was = { x: shot.x, y: shot.y, z: shot.z }
      driftLob(shot, seconds / steps)
      const landing = settle(shot, was, answered)
      if (landing !== 'none') touched(shot)
      spent = landing === 'burst'
    }
    return spent
  }

  /** Whether a droplet touching the laid thing `shot` where it lies ends it
   * (`update`'s resting branch). A droplet itself is never at rest: nothing
   * stills a projectile but a laid kind's landing (lib/game/grenade.ts,
   * `bounceLob`), so it meets things in its flight (`settle`). */
  const touchedAtRest = (shot: Lobbed, row: Lob): boolean =>
    struck.delete(shot) || touchesDroplet(lobBody(shot, row), dropletBodies(flying))

  /** The shot parked on `pig` when it is a thrown one — a planted one does
   * not count (`Lobs.parked`). */
  const parkedShot = (pig: Pig['id']): Lobbed | null => {
    const shot = chain.parkedOn(pig)
    return shot === undefined || isPlanted(shot.skill) ? null : shot
  }

  /** A mine at rest is reached as the projectile it is, its arming counted on
   * from where the ground had it. One no lob came down as is said, and stays. */
  const throwMine = (sweep: Sweep, mine: Laid): void => {
    const shot = layers.get(mine)
    if (shot === undefined) {
      console.warn(`lobs: a mine of skill ${mine.skill} came down as no lob`)
      return
    }
    if (!shoveLob(sweep, shot, world.sight)) return
    world.mines.lift(mine)
    shot.age = Math.max(shot.age, fromExeFrames(ARM_FRAMES) - mine.arming)
    flying.push(shot)
    world.holds?.reached(shot.owner)
  }

  return {
    throwOne(pig, aim, charge, mounted) {
      const skill = pig.holding
      const row = skill === null ? null : lobOf(skill)
      if (skill === null || row === null) return false
      // A TANK's three come out of the turret, not the trotters — and they have
      // to, because the pig is sitting in the middle of a solid box
      // (lib/game/barrel.ts). A pig's own ball leaves its hand even there
      // (lib/game/seatShot.ts).
      const from = mounted ? mounted.from : world.pose.boneToWorld(pig, HAND_BONE, THROW_FROM)
      if (!from) return false
      // …and a mount's leaves the way the BARREL points, not the pig (lib/game/barrel.ts).
      const shot = lob(skill, from, shotHeading(pig, mounted), shotAim(aim, mounted), charge, world.random)
      if (!shot) return false
      shot.id = named++
      shot.owner = pig.id
      const own = mounted !== undefined && !isEmplaced(skill)
      world.holds?.raise(pig, mounted === undefined || own ? undefined : mounted.carrier)
      if (mounted !== undefined && own) {
        // Thrown from a seat: the hand is where its CENTRE is born (0x47A128 →
        // 0x47B24E), and its place is kept under that (lib/game/lobFlight.ts).
        const radius = sphereOf(row)
        if (radius === null) throw new Error(`lobs: skill ${skill} thrown from a seat has no sphere`)
        shot.y += lobLift(radius)
        shot.within = mounted.carrier
      }
      flying.push(shot)
      world.camera?.lob(shot)
      chain.park(pig.id, shot)
      world.hangs?.made(shot)
      // …and the barrel is heard. Every weapon's fire arm plays a sound of its
      // own — the bazooka's is decoded (audio/battle.ts) — and a lob whose sound
      // nobody has read simply makes none.
      emit({ kind: 'fired', skill })
      // …and a launcher's or a mount's muzzle effect, last of all (0x47CD88), off a point
      // of its own; a throw makes none.
      const effect = muzzleOf(skill)
      if (effect !== null) {
        const offset = muzzleOffset(skill)
        const at = mounted || offset === null ? from : world.pose.boneToWorld(pig, HAND_BONE, offset)
        if (at === null) throw new Error(`lobs: no hand to put skill ${skill}'s muzzle at`)
        emit({ kind: 'flashed', effect, muzzle: shotMuzzle(pig, at, aim, mounted) })
      }
      return true
    },
    plant(pig, charge) {
      const skill = pig.holding
      if (skill === null || !isPlanted(skill)) return false
      const row = lobOf(skill)
      if (row === null) return false
      // **BORN IN FRONT, at the hand's height, and it DROPS.** The exe makes
      // the charge off bone 5 as the last draw left it, 181 in front of the
      // layer's centre and 77.8 of the exe's height over its feet (lib/game/laidCharge.ts,
      // `LAID_BIRTH`), with no speed and gravity on: it falls straight down
      // onto whatever is under that point, or, born with its box in the
      // ground, is lifted onto it on its first step — and is stilled there
      // (`layDown`). Not at the hand's plan and the feet's height, put down
      // already at rest, as the remake had it.
      //
      // Pitch 0 and the charge the shot arm hands it (0x47B3F3, 0x47B3EC):
      // the constructor's `row.speed * charge >> 12` gives a laid charge no
      // speed at all.
      const shot = lob(skill, laidBirth(pig, row.kind), pig.heading, 0, charge, world.random)
      if (!shot) return false
      shot.id = named++
      shot.owner = pig.id
      flying.push(shot)
      if (isMine(skill)) {
        // 35's and 36's arm plays a sound as it lays one, at the pig (0x47B2F6).
        emit({ kind: 'mineLaid', at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z } })
      } else {
        chain.park(pig.id, shot)
      }
      world.hangs?.made(shot)
      // **AND IT IS NOT A WEAPON FIRING.** `fired` was emitted here for one
      // commit and play threw it out on sight — "какой ещё файред на динамит".
      // Right: nothing is loosed, nothing reports, and the noise a charge makes
      // is its FUSE rather than its going down (audio/battleAudio.ts).
      return true
    },
    drop(skill, at, heading, aim, charge) {
      const shot = lob(skill, at, heading, aim, charge, world.random)
      if (!shot) return null
      shot.id = named++
      flying.push(shot)
      world.hangs?.made(shot)
      return shot
    },
    update(delta) {
      // The ones that go off this step. Each leaves the list where the walk
      // meets it, and all of them burst after the walk: the exe's world step
      // deletes a projectile in the pass that runs its `Detonate`
      // (0x4A8985..0x4A899F), and each blast is a new object at the list's end
      // that sweeps at its own first update, later in the walk
      // (`effects/child-first-update.md`, 0x48A579). So no two going off in one
      // frame hide anything from each other's blast (`spheres`).
      const off: Lobbed[] = []
      for (let i = flying.length - 1; i >= 0; i--) {
        const shot = flying[i]
        const was = shot.age
        shot.age += delta
        // DOUSED: it is under the water and on its way down. Nothing steps it but
        // the sink — not the fuse, not the ground, not a bounce — and when its
        // 25 frames are up it is simply gone (lib/game/waterSink.ts). The
        // engine's quiet flag is the first thing the destructor tests and that
        // branch spawns no effect and plays no sound (0x4328c9), so there is no
        // blast to hold back.
        if (shot.sink !== null) {
          // …and a gas canister's valve is CLOSED by the water — the quiet
          // flag's own arm (0x437d3b): no stream, and never a pop.
          world.gas?.quench(shot)
          if (sinkFor(shot, shot.sink, delta)) {
            flying.splice(i, 1)
            ended(shot)
          }
          continue
        }
        // A live canister STREAMS — from frame 15 of the flight, rolling or
        // flying alike, so the plume follows wherever it goes (lib/game/gas.ts).
        const row = lobOf(shot.skill)
        if (row?.gas !== undefined) world.gas?.stream(shot)
        // **A LAID CHARGE THAT HAS COME DOWN DOES NOT MOVE.** Play: "динамит
        // катится по склону." It did, when a placed bundle was stepped as a
        // bouncing lob: the contact carried the slope-parallel part on.
        //
        // The exe: the ground's landing arm zeroes its velocity, takes it off
        // the world's list and seats it level where it first touches
        // (0x437FA5..0x438048), so it never slides or rolls, on a slope either
        // (`weapons/laid-charge-rest.md`). Once `layDown` has stilled it, its
        // fuse is the only thing about it that runs — until an explosion
        // throws it (`blasted`), and it flies again.
        if (shot.resting) {
          shot.fuse -= delta
          // …and a fire-rain DROPLET that touches it where it lies sets it
          // off, as a droplet does anything it touches (0x43841E → 0x43845C,
          // lib/game/droplet.ts).
          const struck = row !== null && touchedAtRest(shot, row)
          if (fuseOut(shot) || struck) takeOff(off, i)
          continue
        }
        const spent = fly(shot, shot.age - delta)
        // A mine clicks when its 25 frames of arming are up, in the air
        // as on the ground: state 0 counts from its birth, whose own step has
        // its first update (`fuseSeconds`), so the 26th is frame 25's, and its a2 of 1
        // plays L_MINETR as it parks (0x436961, 0x43699D). One that comes
        // down later is laid already armed (lib/game/mines.ts, `put`). The
        // water's contact is ahead of the update that would park it, and one
        // it douses never does (0x435F8E).
        if (row?.lays === true && !shot.doused && was < fromExeFrames(row.arming) && armed(shot, row)) {
          emit({ kind: 'mineArmed', at: { x: shot.x, y: shot.y, z: shot.z } })
        }
        if (!spent) {
          // A mine that came to rest is the mines' now. A charge stays, at rest.
          if (down.delete(shot) && row !== null && row.lays === true) {
            leaveAir(shot)
            // …whose own step comes after this one, `delta` long.
            if (shot.refused !== undefined) {
              world.mines.takeOver(shot, flavourOf(shot), shot.refused.left, uncounted(shot.refused, shot.age) - delta)
            }
          }
          continue
        }
        takeOff(off, i)
      }
      goOff(off)
    },
    blasted(sweep) {
      // The bursting ones are out of the list before their blasts are told.
      for (const shot of flying) if (shoveLob(sweep, shot, world.sight)) world.holds?.reached(shot.owner)
      // …and the mines at rest, an AP MINE thrown as a laid TNT is and the plain
      // one never (lib/game/blastSweep.ts, `BLAST_PROOF`).
      for (const mine of [...world.mines.laid()]) throwMine(sweep, mine)
    },
    spheres() {
      const out: SightSphere[] = []
      for (const shot of flying) {
        if (shot.doused || going.has(shot)) continue
        const row = lobOf(shot.skill)
        if (row === null) {
          console.warn(`lobs: a live shot of skill ${shot.skill} has no row`)
          continue
        }
        const ball = sightSphere(row.kind, bodyCentre(shot, row.kind), shot)
        if (ball !== null) out.push(ball)
      }
      return out
    },
    detonateNow(pig) {
      // The press reaches the pig's parked shot and the run chained behind it,
      // all of it gathered before any goes off — the exe sets each one's state
      // in the recursion and their destructors run after (0x435E6F, 0x435E7B) —
      // so the children those bursts make are not part of this press.
      const reached = chain.reach(pig, (shot) => {
        // A DOUSED one is not set off by anything, ever: the douse clears its
        // `[+0xA3]` (0x437D44), so the press does not take it and a run ends at
        // it. Play caught the hand-detonate going through one — "взрывать руками
        // когда граната тонет ещё можно" — and it goes on sinking instead.
        if (shot.doused) return false
        // **THE ROW SAYS WHETHER A PRESS SETS IT OFF**, its own byte +0x1D and
        // not the contact class (`weapons/missiles.md` § The HAND-DETONATE,
        // 0x435B90): the AIRBURSTS burst where they fly on it though they are
        // contact shells, and the bazooka's rocket and the mortar's shell fly
        // on to what they touch because theirs is 0. Both TNTs' is 0 too.
        const row = lobOf(shot.skill)
        if (row === null) {
          console.warn(`lobs: a live shot of skill ${shot.skill} has no row`)
          return false
        }
        // …and NOT WHILE IT IS STILL ARMING: 0x435B90's entry turns away a
        // shot in state 0 (0x435BB3..0x435BC0, `weapons/missiles.md` § The
        // HAND-DETONATE), so a press in a grenade's or a bomblet's first three
        // frames does nothing to it and passes nothing on down its chain.
        return row.handDetonate && armed(shot, row)
      })
      // All of them are out of the world before any of their blasts sweeps
      // (`spheres`).
      const off: Lobbed[] = []
      for (const shot of reached) {
        const i = flying.indexOf(shot)
        if (i < 0) {
          console.warn(`lobs: a reached shot of skill ${shot.skill} is not in the air`)
          continue
        }
        // Its thrower is back at once, for this very blast (0x435E57..0x435E6A).
        world.holds?.setOff(shot.owner)
        takeOff(off, i)
      }
      goOff(off)
    },
    parked: (pig) => parkedShot(pig) !== null,
    parkedShot,
    laid(pig) {
      const shot = chain.parkedOn(pig)
      return shot !== undefined && isPlanted(shot.skill) && flying.includes(shot) ? shot : null
    },
    live: () => flying.length,
    falling: () =>
      flying.flatMap((shot) => {
        const row = lobOf(shot.skill)
        if (row === null || row.lays !== true || shot.doused || shot.refused !== undefined) return []
        return [
          {
            mine: { id: shot.id, ...standsAt(shot), skill: flavourOf(shot), heading: shot.heading },
            parked: armed(shot, row),
            refuse: (left) => {
              shot.refused = refusedFuse(left, shot.age)
            },
            planted: () => leaveAir(shot)
          }
        ]
      }),
    thrown: () => flying.filter((one) => !one.doused && !isPlanted(one.skill)).length,
    all: () => flying,
    at: () => flying.map((one) => ({ x: one.x, y: one.y, z: one.z, fuse: one.fuse })),
    heir: (shot) => heirs.get(shot) ?? null,
    clear() {
      flying.length = 0
      going.clear()
      down.clear()
      struck.clear()
      chain.clear()
    }
  }
}
