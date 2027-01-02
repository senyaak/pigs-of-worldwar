// The bullets in the air, and what they hit.
//
// `projectile.ts` is one shot's flight; this is the WORLD's worth of them —
// the list, the substepping, and resolving each one against the ground, the
// map's boxes, the pigs and the training ground's dummies. All of it used to
// live in `three/shots.ts` around a pool of meshes, which meant a bullet could
// only exist where there was something to draw it with.
//
// Nothing here draws or makes a noise. What a hit LOOKS like — the number that
// floats off it, the dying clip, the report — is announced through `BulletEvents`
// and belongs to whoever is presenting the battle.
//
// Game space (Y-down) throughout.

import { DAMAGE_UNIT, burstTurnOn, damageOf, fireShot, firesOn, projectileOf } from './projectile'
import { flyRound, isFlame, leftAt } from './roundFlight'
import { dousedByWater } from './waterContact'
import { sinkFor, startSink } from './waterSink'
import { flyDart, isDart, launchDart } from './dart'
import type { DartFlight, DartWorld } from './dart'
import type { SightSphere, SightWorld } from './blastSight'
import { ROUND_SMOKE, roundSmokes } from './hurtSmoke'
import { roundFreezes } from './freeze'
import type { Freeze } from './freeze'
import type { Revival } from './revival'
import type { Cadence, Projectile, Shot } from './projectile'
import { boxMet } from './disguise'
import type { Disguises } from './disguise'
import { PIG_HALF } from './pigBox'
import { reachOf } from './boxesMet'
import type { SolidBody } from './boxesMet'
import { orientedOf } from './obstacles'
import { frameEnd, frameLength, lowestOf, pointMeets, sweepFrame, touchesLand } from './roundSweep'
import type { Standing } from './roundSweep'
import { ON_THE_FRAME } from './frameClock'
import type { FrameWay } from './frameWay'
import type { Obstacle, Obstruction } from './obstacles'
import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { AIM_UNITS } from './aim'
import type { Random } from './random'
import type { Velocity } from './tumble'
import { heal, hurtPig, isDead, maxHealthFor } from './health'
import { blowExertion, exert } from './exertion'
import { PieceHit, takeDamage } from './pieceDamage'
import { originY } from './body'
import { HAND_BONE } from './pose'
import type { Point, Pose } from './pose'
import { isEmplaced, shotAim, shotHeading, shotMuzzle } from './barrel'
import { muzzleOf } from './muzzleFlash'
import type { LaunchHolds } from './launchHold'
import type { Mounted } from './barrel'
import type { Pig } from './game'
import { roundOnHull } from './hullDamage'
import type { Hulls } from './hullDamage'
import type { Wrecks } from './wreck'
import type { Mines } from './mines'
import { TrippedBy } from './trippedMine'
import type { Target } from './targets'
import type { TerrainQuery } from './terrain'
import type { Emit, PigId, RoundEnd, ShotEnd, Struck } from './events'
import { HitBy } from './face/hit'
import { ENDS_ON_A_MINE, bodied, mineTouching } from './bodyTouch'
import type { Canopies, HurtCrates } from './bodyTouch'
import { touchesDroplet } from './droplet'
import { UNTURNED, bodyOf, flightAxes } from './projectileBody'
import type { ProjectileBody, SphereBody } from './projectileBody'
import { sightSphere } from './blastSweep'
import type { Sweep } from './blastSweep'
import { shoveRound } from './shellShove'
import { burst as explode } from './blast'
import type { BlastWorld } from './blast'
import { burstPoint } from './burstPoint'
import { goesOffOnTouch, rocketCharge } from './rocket'

/**
 * Where the muzzle sits, per weapon: the row of 0x4d0ee0 the shot's own byte
 * map (0x47cf68) picks. Model units and bone-local, exactly like the melee's
 * reach and for the same reason (`melee.ts` argues it).
 */
const MUZZLE: Record<number, Point> = {
  6: { x: 44, y: 32, z: 230 },
  7: { x: 44, y: 36, z: 350 },
  8: { x: 44, y: 36, z: 350 },
  9: { x: 64, y: 46, z: 356 },
  10: { x: 44, y: 24, z: 650 },
  11: { x: 32, y: 68, z: 450 },
  12: { x: 28, y: 36, z: 376 },
  13: { x: 28, y: 36, z: 376 },
  14: { x: 82, y: 24, z: 470 },
  15: { x: 146, y: -28, z: 256 },
  /** 16 GUIDED MISSILE is the ROCKET's row 1 as well: the byte map gives index
   * 10 the byte 7, whose arm 0x47A076 picks row 1 (`weapons/missiles.md`). It
   * is fired by lib/game/guided.ts, not here. */
  16: { x: 146, y: -28, z: 256 },
  17: { x: 44, y: 36, z: 350 },
  18: { x: 44, y: 36, z: 350 },
  /** …and the launchers', 28..32 (`weapons/shoot.md` § The head): their muzzle effect
   * stands here (lib/game/lobs.ts). */
  28: { x: 146, y: -28, z: 256 },
  29: { x: 146, y: -28, z: 256 },
  30: { x: 146, y: -28, z: 256 },
  31: { x: 146, y: -28, z: 256 },
  32: { x: 146, y: -28, z: 256 },
  /** …and so is 34 HOMING MISSILE's: index 28 of the byte map is 0x0D, whose
   * jump-table entry is the same arm 0x47A076 (`weapons/missiles.md`). Fired
   * by lib/game/homing.ts. */
  34: { x: 146, y: -28, z: 256 }
}

/** Where this skill's muzzle sits off the HAND bone (`MUZZLE`), or null for
 * a skill whose row is not transcribed. The muzzle effect stands there. */
export const muzzleOffset = (skill: number): Point | null => MUZZLE[skill] ?? null

/**
 * …and where its round is born off that bone: beside the hand that holds the gun and
 * not at the barrel's end. The row's z runs along the barrel, and the shot's routine
 * hands the round's point a 0 for it (0x47A0BF, 0x47A0DC; `weapons/fire/muzzle-in-box.md`).
 */
export const birthOffset = (skill: number): Point | null => {
  const row = muzzleOffset(skill)
  return row && { ...row, z: 0 }
}

/** The two points a shot has off the hand: where its round is born, and where its
 * muzzle effect stands. A mount's gun has one for both, its barrel's tip. */
interface ShotFrom {
  round: Point
  flash: Point
}

/**
 * The furthest a round moves between two tests, half the width of the pig's box
 * (lib/game/pigBox.ts): a round flying at its middle is tested inside it.
 */
const SUBSTEP = PIG_HALF[0]

/**
 * How near a round has to pass a dead pig's BOOTS to hit them: the remake's
 * stand-in, borrowed from the pig's box, for the one target with no box in the
 * collision world yet (lib/game/targets.ts, `bootsTarget`). `[gap]` Their own box
 * is senyaak/pigs-of-worldwar#1192.
 */
const BOOTS_REACH = PIG_HALF[0]
const BOOTS_RISE = 320

/**
 * **A bullet KNOCKS the body it hits FLYING, along its own line.**
 * `Pig::HitByProjectile` (0x478710) ends every bullet path in
 * `0x4A9260(0x30, [proj+0x90], [proj+0x94], 0)` at 0x478AA1 — an **ADD** of
 * 48 units a frame along the projectile's OWN launch pitch and bearing (kind
 * 0x12, the shotgun, adds 6 per pellet — 0x478A99: `Projectile.shove` — and
 * each add goes on top of the speed the body has, a volley's pellets and a
 * burst's rounds alike: `Knock`), and knocks a body that is not already
 * falling down beside it (state 5 at 0x470C88 through 0x470C70, clip 39 at
 * 0x478AC4; `weapons/fire/hit-by-projectile.md`). A round is sent along
 * those two angles (0x4A9100 at 0x43238E, `weapons/fire/projectile-class.md`)
 * and keeps them (`Shot.line`): a level shot knocks level, one already falling
 * past its life included. 0x4A9260 has no physics gate, so a standing pig
 * takes the write, and 0x470C70 puts its body back in the world: on the
 * ground that is a flying pig's contact (`movement/landing.md`, lib/game/
 * locomotion.ts `fly`), whose arrival of 48 is over the 25 that settles, so
 * it skims on along the line until it is under. The exe's own ladder holds:
 * a full super shotgun volley 480 (kind 0x13 is not 0x12, so its pellets
 * add the 48 — 0x478A92) > knife 125 > a full shotgun volley 60 > this 48.
 * It is the same 0x30 the jump's own push uses (`JUMP_PUSH`).
 */
export const SHOT_SHOVE = fromExeSpeed(0x30)

/** The world a bullet flies through. */
export interface BulletWorld {
  /** Everyone who can be shot — asked for each frame, because a squad outlives
   * any one list of it. */
  pigs: () => Pig[]
  /** The map's dummies, as things to knock down. Spliced in place: the blade
   * shares this exact array, and two copies once let a dummy be killed twice
   * (lib/game/targets.ts). */
  targets: Target[]
  /** Whether the map SCRIPT has placed this dummy yet (lib/game/script.ts). */
  present: (id: number) => boolean
  /** The ground, so a bullet cannot fly through a hill. */
  query: TerrainQuery
  /** The map's boxes, so it cannot fly through a wall either. */
  obstacles: Obstruction
  /** …nor through a crate, which this engine keeps out of its collision world
   * (lib/game/bodyTouch.ts). Optional the way `disguises` is: a bare spec has none. */
  crates?: HurtCrates
  /** What hides the 15 ROCKET or a flame from a blast's sweep
   * (lib/game/blastSight.ts, `shoveRound`). Optional the way
   * `BlastWorld.sight` is. */
  sight?: SightWorld
  /** What is buried in the ground: a round that meets the ground sets a mine
   * off the same way a foot does (lib/game/mines.ts). */
  mines: Pick<Mines, 'tread'>
  /** The mines LAID and not yet bedded, each where it lies on the ground
   * (lib/game/mines.ts, `laid`): a round of `ENDS_ON_A_MINE` that
   * touches one ends there, and the mine stays (lib/game/bodyTouch.ts, `mineTouching`).
   * Optional the way `disguises` is: a bare spec lays none. */
  laid?: () => readonly Point[]
  /** The fire-rain DROPLETS' bodies (lib/game/droplet.ts, `dropletBodies`):
   * a round that touches one goes off there (0x43841E → 0x43845C). Optional
   * the way `laid` is: a bare spec sows none. */
  droplets?: () => readonly SphereBody[]
  /** The training ground, where a PIG cannot be killed (lib/game/health.ts). */
  training: boolean
  /** A hidden pig's DECOY stops a round in its place, at its own box, and
   * hands the pig only the left-over of the round that breaks it
   * (lib/game/disguise.ts). Optional the way `fling` is: a bare spec has no
   * disguises. */
  disguises?: Disguises
  /** The FREEZE bit a tranquilliser dart sets on the pig it hits
   * (lib/game/freeze.ts `roundFreezes`). Optional the way `disguises` is: a bare
   * spec has no statuses. */
  freeze?: Pick<Freeze, 'afflict'>
  /** Told of every round that leaves: what hangs an effect on it
   * (lib/game/projectileEffects.ts). Optional the way `disguises` is. */
  made?: (shot: Shot) => void
  /** Where the hand is, and so where a round is born and its muzzle effect stands
   * (lib/game/pose.ts). */
  pose: Pose
  /** The battle's one stream of chance (lib/game/random.ts) — the pellet
   * jitter rolls from it, so lockstep holds. */
  random: Random
  /** The ground VEHICLES, which a round stopped in a hull's box hurts
   * (lib/game/hullDamage.ts). Optional the way `disguises` is: a bare spec has no
   * hulls. */
  hulls?: Pick<Hulls, 'shot'>
  /** …and the BUILDINGS, which one hurts the same way (lib/game/wreck.ts,
   * `Wrecks.hurt`). Optional the way `disguises` is: a bare spec has none. */
  buildings?: Pick<Wrecks, 'hurt'>
  /** Who is out of the world while its shot leaves, and what brings it back
   * (lib/game/launchHold.ts). Optional the way `disguises` is: with none, a shot meets its
   * shooter from the first. */
  holds?: Pick<LaunchHolds, 'raise' | 'touched' | 'reached' | 'passes'>
  /** The canopy a struck pig is under (lib/game/bodyTouch.ts). Optional the
   * way `disguises` is: a bare spec drops nobody. */
  canopies?: Canopies
  /** The dead a round still meets, and the getting up its knock gives them
   * (lib/game/revival.ts). Optional the way `disguises` is: with none, a round
   * passes every dead pig by. */
  dead?: Revival
  /** The struck pig's body, to knock (SHOT_SHOVE above). OPTIONAL the way
   * `BlastWorld`'s `fling` is: a spec about the flight or the damage alone
   * needs no thrower. */
  knock?: Knock
  /** The shooter behind a burst, whose body the burst moves and whose rounds
   * go where it then points. Optional the way `disguises` is: a bare spec's
   * shooter stands where the press left it. */
  gunner?: Gunner
  /** What the 15 ROCKET's burst throws, spins, wakes and breaks besides the
   * pigs and dummies above (lib/game/rocket.ts) — the blast's own optional
   * seams (`BlastWorld`), optional here the way they are there: a bare spec's
   * rocket still hurts what is in reach, and throws nobody. */
  blast?: Pick<BlastWorld, 'fling' | 'spin' | 'buildings' | 'wake' | 'loosen' | 'pickups'>
  /** The camera (lib/game/shotCamera.ts, lib/game/battle/hitCamera.ts).
   * Optional the way `disguises` is: a bare spec has none. */
  camera?: RoundCamera
}

/** What a round tells the camera. */
export interface RoundCamera {
  /** It is leaving a muzzle, and the camera is handed it: a volley's last. */
  round(shot: Shot): void
  /** The count of a burst is over, not cut short, and its pig still holds the
   * last round it loosed (0x479E41, 0x479E49). */
  burstOver(last: Shot): void
  /** A round of `skill` has reached a pig, its knock still to come: the pig has
   * the camera (0x478970..0x4789B4). `lying` for a corpse. */
  struck(pig: Pig, skill: Shot['skill'], lying: boolean): void
}

/**
 * What a bullet's knock needs of the body it hits: the speed it has now, and a
 * way to throw it. Both, because the exe's knock is an ADD (0x4A9260,
 * `weapons/fire/hit-by-projectile.md`) and the remake's throw a SET: the sum
 * is made here, out of the speed the body has by the time the round lands.
 */
export interface Knock {
  /** The velocity this pig's body is moving at — its flight's, or none for a
   * body on the ground (lib/game/battle/flight.ts `motionOf`). */
  moving: (pig: Pig) => Velocity
  /** Throw it with this velocity, which replaces what it had. */
  fling: (pig: Pig, velocity: Velocity) => void
}

/**
 * What a BURST needs of the pig that fires it (lib/game/battle/burst.ts): the
 * exe's 0x479BD0 calls `ChangeAimAngle` and `Pig::Turn` on it frame by frame,
 * and each round is a whole call of the fire routine, which reads the sights,
 * the heading and the mount afresh (`weapons/fire/burst.md`).
 */
export interface Gunner {
  /** Where it points now. */
  line: (pig: Pig) => Pointed
  /** Its sights moved up by this many 4096ths, at once. */
  kick: (pig: Pig, units: number) => void
  /** It, or the mount it sits in, turned: `request` a frame (`BurstTurn`) for
   * `seconds`. */
  turn: (pig: Pig, request: number, seconds: number) => void
}

/** What a round leaves along: the sights' angle, and the mount's barrel for a gun
 * that is not in the hand (`Bullets.fire`). */
export interface Pointed {
  aim: number
  mounted: Mounted | undefined
}

export interface Bullets {
  /**
   * Loose one from this pig, pointed at `aim` — the angle in the engine's
   * 4096-to-the-turn units (lib/game/aim.ts). False when what it holds is not
   * a gun, or when there is no posed hand to fire it from.
   *
   * `mounted` overrides the hand for a gun that is not IN the hand: an
   * EMPLACED weapon's barrel belongs to the mount, its round is born at the
   * barrel's tip, leaves along the barrel's heading and elevation rather than
   * the pig's and `aim`, and passes out through the mount's own box
   * (lib/game/barrel.ts, lib/game/launchHold.ts).
   */
  fire(pig: Pig, aim: number, mounted?: Mounted): boolean
  /**
   * LET ONE GO from no muzzle: `skill`'s round at `at`, on `heading` (this
   * engine's) and the exe's `aim`, credited to `owner` — what a SUPER
   * GRENADE's burst makes, ten at a time (lib/game/bulletFan.ts). No report:
   * the noise is the burst's own. No camera rides it either: the arm that
   * makes them re-seats it on none (0x432E7C..0x433033 calls no camera
   * routine, `weapons/missiles.md`). Otherwise it is
   * the gun's round in every way, flown and resolved by the same update.
   * False when `skill` is not a gun.
   */
  release(skill: number, at: Point, heading: number, aim: number, owner: PigId | undefined): boolean
  /** One frame of every bullet in the air — and the next round of a burst,
   * on the frame it is owed. */
  update(delta: number): void
  /** Every bullet still flying, and every one the water put out still
   * sinking — what a renderer draws and the camera rides. */
  live(): readonly Shot[]
  /**
   * Whether the gun is still doing anything: a bullet in the air or sinking —
   * every sinking frame raises the world's wait (0x435F97,
   * lib/game/waterSink.ts) — or a BURST with rounds still to loose
   * (`Projectile.cadence`). Every wait that asks
   * whether the shooting is over asks this rather than `live()`, which is
   * empty between two rounds of a burst.
   */
  busy(): boolean
  /** Whether a burst still OWES a round — one of its frames still to come
   * fires. The beat after a blow waits for the burst's last round, not its
   * first, to land. */
  bursting(): boolean
  /** Whether this pig's burst runs, from the press's round to the end of the count:
   * the exe's flag `[pig+0x228]`. */
  inBurst(pig: PigId): boolean
  /** What the burst under way turns this pig by now (`BurstTurn.request`), 0
   * when it turns it not at all: what the turning body wears
   * (lib/game/battle/burst.ts). */
  turning(pig: PigId): number
  /**
   * This pig took damage: if it is firing a burst, the burst is over and the
   * rounds it still owes never leave — nor its own noises, which are the
   * burst's too, nor its turns: the pig is left facing where it had it. `Pig::TakeDamage` clears the burst flag (0x467BD6), and the
   * pig's update calls the burst routine 0x479BD0 only while it is set
   * (`damage/hit-cancels-attack.md`). Rounds already loosed fly on: the arm
   * touches no projectile.
   */
  cut(pig: PigId): void
  /** A blast went off: its one sweep shoves the 15 ROCKET and the flames in
   * flight, which fly on, and never meets a gun's round or a dart
   * (lib/game/shellShove.ts, `shoveRound`). */
  blasted(sweep: Sweep): void
  /** The balls among them that can cut a blast's sight line
   * (lib/game/blastSight.ts): the pillbox's flame round, kind 45, a ball of
   * 64 centred on its place (lib/game/blastSweep.ts, `sightSphere`). Not one
   * the water put out, which is out of the physics while it sinks
   * (0x437D57..0x437D60; the sweep's candidates skip it, 0x406A3F). */
  spheres(): SightSphere[]
  clear(): void
}

/** Dry ground is a round's end apart from every other hard one, by its own noise
 * (`roundGrounded`). */
type RoundOver = ShotEnd | 'ground'

/** The two shotguns' kinds, whose pellets are heard in a pig for the first of the shot
 * alone (0x4788CF..0x4788EA). Every other kind is heard each time it lands. */
const FIRST_PELLET_HEARD: ReadonlySet<Projectile['kind']> = new Set([18, 19])

export function createBullets(world: BulletWorld, emit: Emit): Bullets {
  const flying: Shot[] = []
  /** The DARTS among them, by the shot's name: what their frame step keeps
   * (lib/game/dart.ts). */
  const flights = new Map<Shot['id'], DartFlight>()
  /** The pellets that end no launch hold, by name: all of a volley's but its last
   * (`loose`). */
  const ownerless = new Set<Shot['id']>()
  /** Whose body each round's own firing took out of the world: the pig's, or the mount's
   * whose own gun it was. */
  const raised = new Map<Shot['id'], { pig?: Pig['id']; mount?: Obstacle['id'] }>()
  /** Names them in the order they were fired, which is the same on any machine
   * stepping the same battle. */
  let named = 0
  /** How many pellets of the CURRENT volley each body has already taken —
   * `Projectile.burst`'s counter, the remake's `[pig+0x1B1]`. Cleared as the
   * next trigger is pulled; only one pig is ever firing at once. */
  const volley = new Map<number, number>()
  /**
   * The BURST under way, or null: who fires it, along what at the press, and
   * how far into it the count has got (`Projectile.cadence`). `clock` is the
   * exe's frames since the fuse ran out and `frame` the last of them already
   * acted on — 0 the moment it starts, which is the frame the fuse ran out on.
   * `last` is the round loosed last, which the pig holds until any round of its
   * own is over; one that is sinking is not.
   */
  let burst:
    | (Pointed & { pig: Pig; skill: number; cadence: Cadence; clock: number; frame: number; last: Shot | null })
    | null = null
  const standing = world.targets

  /** Take a shot's damage off the target at `at`, and knock it down if that
   * finished it. One place, because two callers reach it now: the box that
   * stopped the bullet, and a dead pig's boots (`nearBoots`). */
  const breakInto = (at: number, skill: number): void => {
    const dummy = standing[at]
    const amount = damageOf(skill)
    // The breakable's own TakeDamage (lib/game/pieceDamage.ts): a fixed piece
    // refuses the round before its number is made (0x48D999).
    const hit = takeDamage(dummy, amount)
    if (hit === PieceHit.Refused) return
    emit({ kind: 'damaged', at: dummy, amount, structure: dummy.printsHit, metal: dummy.metal })
    if (hit === PieceHit.Broke) {
      standing.splice(at, 1)
      emit({ kind: 'broke', target: dummy.id, at: { x: dummy.x, y: dummy.y, z: dummy.z }, bog: dummy.bog })
    }
  }

  /** Whether this bullet is inside the boots' stand-in (`BOOTS_REACH`). */
  const nearBoots = (shot: Shot, boots: Point): boolean =>
    Math.abs(shot.x - boots.x) < BOOTS_REACH &&
    Math.abs(shot.z - boots.z) < BOOTS_REACH &&
    Math.abs(shot.y - boots.y) < BOOTS_RISE

  /** The ground and the water under a round that is not a dart: at its middle, or as
   * its own `body` touches them where the sweep put it back. */
  const landscape = (shot: Shot, body: SolidBody | null): 'ground' | 'water' | null => {
    // **WATER PUTS A ROUND OUT.** The landscape handler's water arm is the
    // same one a grenade meets (0x437bfb, lib/game/waterContact.ts), and
    // every gun's round but the two darts' (17, 18) is a kind it douses
    // however fast and flat (0x437C9D..0x437CC8): the FT_WATER, the
    // 0x0E splash, and the projectile stops dead and is gone, with nothing
    // set off (0x437cce..0x437d4b). The darts, which it may let skim, are
    // flown by lib/game/dart.ts.
    if (world.query.isWater(shot.x, shot.z)) {
      const level = world.query.surface(shot.x, shot.z)
      const row = projectileOf(shot.skill)
      if (!row) throw new Error(`a round of skill ${shot.skill} is not a gun's`)
      if ((body === null ? shot.y : lowestOf(body)) >= level && dousedByWater(row.kind, shot)) {
        // The mine arm comes before the water arm in the same handler
        // (0x437a50, then 0x437bfb), as it does for a grenade.
        if (world.mines.tread(shot.x, shot.z, TrippedBy.Round)) {
          emit({ kind: 'mineTripped', at: { x: shot.x, y: level, z: shot.z } })
        }
        emit({ kind: 'doused', at: { x: shot.x, y: level, z: shot.z } })
        return 'water'
      }
    }
    // The exe's projectile update reads the terrain table
    // itself — four sites inside 0x436xxx, the same `[tile] & 0x1F` lookup
    // the walk uses — so a shot is stopped by the ground, and the map's own
    // boxes stop it the same way (lib/game/obstacles.ts).
    const ground = world.query.height(shot.x, shot.z)
    if (body === null ? shot.y >= ground : touchesLand(body, world.query)) {
      // **…AND A MINE TILE GOES OFF UNDER IT.** Every projectile takes its
      // landscape contact through one handler, 0x4377d0, and the mine arm in
      // it (0x437a50) asks nothing of the kind, so a bullet is as good as a
      // grenade (lib/game/lobs.ts). On the contact: a round passing over the
      // tile touches nothing and sets nothing off.
      if (world.mines.tread(shot.x, shot.z, TrippedBy.Round)) {
        emit({ kind: 'mineTripped', at: { x: shot.x, y: ground, z: shot.z } })
      }
      // …and its noise there, which a flame and the ROCKET have none of (bytes 11, 33
      // and 34 of 0x4381C4).
      const row = projectileOf(shot.skill)
      if (row !== null && !isFlame(row.kind) && !goesOffOnTouch(row.kind)) {
        emit({ kind: 'roundGrounded', at: { x: shot.x, y: shot.y, z: shot.z } })
      }
      return 'ground'
    }
    return null
  }

  /**
   * The common TAIL of `Pig::HitByProjectile` past the hit counter — every
   * round that reaches a pig ends here, the medic dart's heal included
   * (it rejoins at 0x478970, `weapons/medic.md` § The DART's heal).
   *
   * The KNOCK, along the line the round was sent on (SHOT_SHOVE above). The
   * exe's `0x4A9260` is an ADD (`weapons/fire/hit-by-projectile.md`, 0x478AA1): the
   * round's knock goes on top of the speed the body has when the round lands.
   * So a volley's pellets, landing with no frame between them, STACK — the
   * shotgun climbs 6, 12, … 60 across its ten, the super shotgun 48, 96, …
   * 480 — and a burst's later round adds its 48 to whatever the flight has
   * made of the earlier ones by then (`weapons/fire/burst.md`), a single
   * bullet its one 48 to a body at rest. Run after the kill is announced,
   * because the exe's one gate is the body being GONE (state 8, 0x4789EF) — a
   * corpse still lying is thrown as happily as a live pig, and gets up by it
   * (0x470C70 at 0x478AB2, `damage/dying-body.md`).
   */
  const knockOver = (pig: Pig, shot: Shot, row: Projectile | null): void => {
    // The camera first, whatever state the pig is in (0x478970, 0x4789EC).
    world.camera?.struck(pig, shot.skill, isDead(pig))
    if (pig.gone) return
    if (world.knock) {
      const unit = row !== null && row.shove !== undefined ? fromExeSpeed(row.shove) : SHOT_SHOVE
      const now = world.knock.moving(pig)
      if (world.dead !== undefined) world.dead.revive(pig)
      world.knock.fling(pig, {
        vx: now.vx + shot.line.x * unit,
        vy: now.vy + shot.line.y * unit,
        vz: now.vz + shot.line.z * unit
      })
    }
    // The routine's tail, behind the same gate: the round sets the face, an
    // absorbed pellet's and the medic dart's too (0x478AD9, 0x478AF1;
    // lib/game/face/hit.ts).
    emit({ kind: 'hit', pig: pig.id, by: HitBy.Projectile })
  }

  /**
   * …and whatever BOX stopped a round takes the hit, if that box is something
   * that breaks.
   *
   * Play: "пуля врезается в манекен и ничего не происходит — там что-то с
   * регистрацией попаданий." A DUMMY is BOTH a collision box (128 × 512 × 256)
   * and a target, and a box that only stopped the round left the dummy to the
   * point test in `meets`, which the round never reached. So the box is asked WHICH
   * record it is: a bullet is stopped by geometry, and the geometry's owner
   * takes the damage. The first one alone: the touch puts the round in state
   * 6, and its handler does nothing for another after that (0x4382C2).
   */
  const stoppedBy = (shot: Shot, stopper: Obstacle, touchHurts: boolean): Struck => {
    const at = standing.findIndex((one) => one.id === stopper.id)
    if (at >= 0 && world.present(stopper.id) && touchHurts) breakInto(at, shot.skill)
    // A HULL takes the round's own row whole, if its kind hurts one
    // (`Projectile::OnHit` 0x43832D, lib/game/hullDamage.ts).
    if (world.hulls) world.hulls.shot(stopper.id, shot.skill)
    // …and so do a BUILDING (0x43F6C0, `objects/building-hits.md`) and a drum,
    // which is a box here.
    const bite = roundOnHull(shot.skill)
    if (bite !== null) {
      world.buildings?.hurt(stopper.id, bite)
      world.crates?.hurt(stopper.id, bite)
    }
    return 'hard'
  }

  /** What a round meets standing on the landscape, where it now is: the first of the
   * bodies it `reached`, a mine, a droplet or a dead pig's boots.
   *
   * `spent` says whether dry ground met in the same step has put the round in state 6
   * already: it is asked as the first body is met, and answers the ground by then
   * (`land`). A round that is spent hurts nothing by its own handler
   * (0x4382B5..0x4382C2), and only the bodies whose own handlers ask nothing of it
   * still answer: a crate under its canopy, and a pig (0x478052,
   * 0x478710..0x478835). */
  const meets = (shot: Shot, reached: readonly Standing[], spent: () => boolean): Struck | null => {
    /** A 15 ROCKET's touch hurts nothing: the box, the dummy and the pig it
     * meets take only its burst (lib/game/rocket.ts, `goesOffOnTouch`). */
    const own = projectileOf(shot.skill)
    const touchHurts = own === null || !goesOffOnTouch(own.kind)
    const shape = shapeOf(shot)
    const box = reached.flatMap((one) => ('obstacle' in one ? one.obstacle : [])).at(0)
    if (box !== undefined && !spent()) return stoppedBy(shot, box, touchHurts)
    /** What it takes off a crate or a drum (lib/game/hullDamage.ts). */
    const bite = roundOnHull(shot.skill)
    // …and a CRATE, a body like any other (0x4382EB → 0x438462): the round ends
    // on it, hurts it (0x43832D, lib/game/pickupDamage.ts), and one still under its
    // canopy drops (0x4665B1).
    if (world.crates !== undefined) {
      const crate = reached.flatMap((one) => ('crate' in one ? one.crate : [])).at(0)
      if (crate !== undefined) {
        const over = spent()
        if (bite !== null && !over) world.crates.hurt(crate.id, bite)
        world.crates.touched(crate.id)
        if (!over) return 'hard'
      }
    }
    // …and another PROJECTILE.
    if (own !== null) {
      // A LAID MINE: a gun's round, a dart or a flame that touches one ends
      // there and the mine stays (0x438429 → 0x43845C; the mine's own handler
      // does nothing to it, `weapons/projectile-contacts.md` § Meeting another
      // projectile). The 15 ROCKET passes on.
      const onMine = world.laid !== undefined && ENDS_ON_A_MINE.has(own.kind) && mineTouching(shape, world.laid()) !== null
      if (onMine && !spent()) return 'hard'
      // …and a fire-rain DROPLET: any round that touches one goes off there
      // (lib/game/droplet.ts).
      if (world.droplets !== undefined && touchesDroplet(shape, world.droplets()) && !spent()) return 'hard'
    }
    for (const pig of reached.flatMap((one) => ('pig' in one ? one.pig : []))) {
      const corpse = isDead(pig)
      const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
      const over = spent()
      // A canopy goes to the touch itself, whatever the round, and before the
      // round's own arm: its knock lands on a pig already thrown.
      world.canopies?.touched(pig)
      // The ROCKET: `Pig::HitByProjectile` refuses kind 0x2E
      // (0x47872F..0x478756), so no damage, no knock and no face from the
      // touch; the object contact sets it off (0x43847B).
      if (!touchHurts) return 'flesh'
      const row = projectileOf(shot.skill)
      // A DISGUISED pig is out of the physics, so the round meets its DECOY
      // and stops there (`weapons/hidden-pig-hit.md`): `Projectile::OnHit`
      // hands the decoy's `TakeDamage` the row's amount WHOLE (0x43832D) —
      // no burst multiplier and no hit counter, both `HitByProjectile`'s,
      // which is not reached, so each pellet or round is a hit of its own;
      // and none of that routine's tail: no heal, no freeze, no smoke, no
      // winding, no knock, no face. The medic dart's row is 0, which the
      // decoy refuses (0x48D9AB). The noise is the round on wood, `hard`.
      if (pig.hidden && world.disguises !== undefined) {
        if (over) continue
        world.disguises.absorb(pig, damageOf(shot.skill), shot.owner)
        return 'hard'
      }
      // **THE MEDIC DART PUTS POINTS ON** — kind 0x24's own arm inside
      // `Pig::HitByProjectile` (0x4787F8): `min(deficit, 0x1400)` through
      // `Pig::Heal`. The `healed` event is the heal's whole common tail: the
      // pink number, the sigh, and the CURE (lib/game/poison.ts) — a dart
      // into a pig at its ceiling heals nothing and still takes the poison
      // off, which is the exe's own zero-amount heal let through for the
      // status. `Pig::Heal` tests no state (0x467FD0), so a corpse is given its
      // points too, and is got up ALIVE by the knock: the pass has no pig under
      // a point to kill.
      if (row?.heal) {
        const amount = Math.min(
          row.heal / DAMAGE_UNIT,
          Math.max(0, maxHealthFor(pig.record) - pig.health)
        )
        heal(pig, amount)
        emit({ kind: 'healed', at: body, amount, pig: pig.id })
        // …and then it KNOCKS THE PIG OVER like a bullet: the arm jumps to
        // 0x478970, past the damage and the hit counter but into the common
        // tail, whose shove (0x478AA1) and clip 0x27 (0x478AC4) no kind test
        // keeps the dart out of (`weapons/medic.md` § The DART's heal).
        knockOver(pig, shot, row)
        return 'flesh'
      }
      // `Projectile.burst` — the exe's `edi`, and the FIRST hit PREPAYS the
      // next four: pellet one deals ×burst (0x478828 `imul ecx,edi`), pellets
      // 2..burst are ABSORBED — `cmp eax,edi; jl` at 0x478891 jumps PAST the
      // damage while the counter is still under burst — and from burst+1 on
      // each pellet pays its own row damage, with no cap at all. (An earlier
      // reading here had that branch backwards, as "refused past burst";
      // play's arithmetic caught it — "а не 15 + 3*5?" Right: a full volley
      // is 3 × max(5, hits) = 30, not 27.) Absorbed pellets still count,
      // still stop and still shove. A weapon without the field is its own
      // single hit.
      // Every landed pellet counts on this volley counter; the knock does
      // not run on it (below).
      const struck = volley.get(pig.id) ?? 0
      volley.set(pig.id, struck + 1)
      let amount = damageOf(shot.skill)
      if (row?.burst) {
        amount = struck === 0 ? amount * row.burst : struck < row.burst ? 0 : amount
      }
      // …and the round WINDS the pig it reaches: twice what it deals, in
      // 128ths, right after the `TakeDamage` it pays — the first hit's
      // (0x47883E) and a later pellet's that pays its own (0x4788B5); an
      // absorbed pellet jumps past both (0x478893).
      exert(pig, blowExertion(amount))
      // A CORPSE refuses it (0x467AC9), number and all, and squeals (0x478885).
      // The knock below gets it up, so what is left of the volley hurts it.
      if (corpse) {
        emit({ kind: 'squealed', at: body, pig: pig.id, round: true })
      } else if (amount > 0) {
        const outcome = hurtPig(pig, amount, world.training, emit)
        emit({ kind: 'damaged', at: body, amount, pig: pig.id, blow: true, round: true })
        if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, by: shot.owner, gibbed: true })
      }
      // …and what is heard of the round in the pig, an absorbed one's too: only a
      // shotgun's pellets are silent behind the first (0x4788CF..0x4788EA).
      if (struck === 0 || row === null || !FIRST_PELLET_HEARD.has(row.kind)) {
        emit({ kind: 'roundInPig', at: { x: shot.x, y: shot.y, z: shot.z } })
      }
      // A TRANQUILLISER DART's round leaves the pig FROZEN: its arm ORs bit 2
      // in after the damage is paid (0x47893E, past `TakeDamage` at
      // 0x478835), so a pig it kills is frozen as it dies (`weapons/medic.md`
      // § 18 TRANQUILLISER DART; lib/game/freeze.ts).
      if (row !== null && roundFreezes(row.kind) && world.freeze) world.freeze.afflict(pig)
      // A FLAME-THROWER round leaves the pig smoking for at least 125 frames,
      // 14's kind 0x17 and the pillbox 46's 0x2D alike, an absorbed round
      // included: the case 0x478773 runs ahead of the hit counter
      // (lib/game/hurtSmoke.ts).
      if (row !== null && roundSmokes(row.kind)) emit({ kind: 'scorched', pig: pig.id, frames: ROUND_SMOKE })
      knockOver(pig, shot, row)
      return 'flesh'
    }
    // …and a dead pig's boots, by the point test. Every other target that has a
    // body is met by its box above; the flowers and the grass have none in the exe
    // either, so a round flies through them (bit 0, 0x406A3F;
    // lib/game/bodiless.ts).
    for (let i = standing.length - 1; i >= 0; i--) {
      const dummy = standing[i]
      if (dummy.built === undefined || !world.present(dummy.id)) continue
      if (!nearBoots(shot, dummy) || spent()) continue
      if (touchHurts) breakInto(i, shot.skill)
      return 'hard'
    }
    return null
  }

  /** The pigs a round can meet: its own shooter among them, once the launch hold is
   * over, for nothing on the way from here to the damage asks whose the round is
   * (`weapons/projectile-contacts.md` § Meeting its own shooter; lib/game/launchHold.ts).
   * Of the dead only a corpse still LYING is in the physics (`Revival.lying`). */
  const inTheWay = (shot: Shot): readonly Pig[] =>
    bodied(world.pigs(), world.blast?.buildings, world.holds).filter(
      (pig) =>
        pig.id !== firedBy(shot)?.pig && (!isDead(pig) || (world.dead !== undefined && world.dead.lying(pig)))
    )

  /** Who is out of the world for this round's FIRST frame, whatever another round of the
   * burst has touched meanwhile: each round's firing raises the bit again, and its first
   * sweep comes before the touches of that step are handed over (0x4A8945, then 0x4A8955;
   * `weapons/projectile-contacts.md` § When the shooter is back). A round's age is in the
   * exe's frames. */
  const firedBy = (shot: Shot): { pig?: Pig['id']; mount?: Obstacle['id'] } | undefined =>
    shot.age <= 1 + ON_THE_FRAME ? raised.get(shot.id) : undefined

  /** The round's own body: its kind's collider, turned to its flight as every gun's row
   * is (lib/game/projectileBody.ts). A gun's round and a dart are the null point, a flame
   * a sphere of 64, the 15 ROCKET a box of 64. */
  const shapeOf = (shot: Shot): ProjectileBody => {
    const own = projectileOf(shot.skill)
    if (own === null) return { point: { x: shot.x, y: shot.y, z: shot.z } }
    return bodyOf(own.kind, shot, flightAxes({ x: shot.vx, y: shot.vy, z: shot.vz }) ?? UNTURNED)
  }

  /** Every body a round can meet within `reach` of `at`, but the mount whose own gun has
   * just fired it. A tank whose pig fired a dart in it is among them (lib/game/seatShot.ts):
   * nothing takes that hull out of the physics (0x47AC0F raises the pig's own body bit
   * alone), so a dart aimed steeply, or up at all from under the bottom, ends in its own
   * tank: the exe's defect, built as it is (docs/facts/exe-fixes.md). */
  const standingBy = (shot: Shot, at: Point, reach: number): Standing[] => {
    const mount = firedBy(shot)?.mount
    return [
      ...world.obstacles
        .around(at.x, at.z, reach)
        .filter(({ id }) => mount === undefined || id !== mount)
        .map((obstacle) => ({ obstacle, box: orientedOf(obstacle) })),
      ...(world.crates?.standing() ?? []).map((crate) => ({ crate, box: orientedOf(crate.box) })),
      ...inTheWay(shot).map((pig) => ({ pig, box: boxMet(pig, world.disguises) }))
    ]
  }

  /** Resolve one bullet where it now is: WHAT it ended in, or null for
   * still flying — 'flesh' is a pig, 'water' a round the water put out,
   * 'ground' dry ground, 'hard' everything else that stops a round. A DART meets the landscape in
   * lib/game/dart.ts, and only `meets` here. */
  const land = (shot: Shot, from: Point, way: FrameWay): RoundEnd<RoundOver> | null => {
    const shape = shapeOf(shot)
    if ('point' in shape) {
      const over = answered(shot, null, pointMeets(shot, from, way, standingBy(shot, shot, SUBSTEP)))
      return over && { ...over, left: leftAt(frameEnd(shot, way), way.from) }
    }
    // A FLAME AND THE 15 ROCKET HAVE A SIZE, and a frame of theirs that meets a body ends
    // where the sweep leaves them: put back short of the body, when their middle goes into
    // it from outside. The ground is asked there, with their own shape, and not on the way
    // (lib/game/roundSweep.ts).
    const swept = sweepFrame(shot, shape, way, standingBy(shot, frameEnd(shot, way), reachOf(shape) + frameLength(shot)))
    if (swept.met.length === 0) return answered(shot, null, [])
    if (!swept.arrived) {
      const loose = meets(shot, [], () => false)
      return loose && { end: loose, body: null, left: { x: shot.x, y: shot.y, z: shot.z } }
    }
    shot.x = swept.at.x
    shot.y = swept.at.y
    shot.z = swept.at.z
    return answered(shot, swept.body, swept.met)
  }

  /** What a round ends in where it is, of the ground and of the bodies it `reached`.
   *
   * THE GROUND ANSWERS FIRST. The sweep asks it last, after every body (0x40751B,
   * 0x4076C5), but each touch is put at the head of one list (0x409D24..0x409D37) and
   * the pump takes them from the head (0x4A8B08, 0x4A8B8B): last in, first out. So of
   * a round that touches a body and the ground in one step, the ground's part is played
   * whatever the body is: the mine in the tile, the noise, the water's splash. Dry ground
   * spends the round (0x437F31), and then only a pig is hurt; water does not (0x437CCE),
   * and whatever it touched is (`weapons/fire/body-and-ground.md`). */
  const answered = (shot: Shot, own: SolidBody | null, reached: readonly Standing[]): RoundEnd<RoundOver> | null => {
    const ground = landscape(shot, own)
    const body = meets(shot, reached, () => ground === 'ground')
    const left = { x: shot.x, y: shot.y, z: shot.z }
    if (ground !== null) return { end: ground, body, left }
    return body && { end: body, body: null, left }
  }

  /** The water put it out: it stops dead where it touched, on the line, and
   * sinks (0x4A9EE0, 0x437D3B; lib/game/waterSink.ts). */
  const douse = (shot: Shot): void => {
    shot.y = world.query.surface(shot.x, shot.z)
    shot.vx = 0
    shot.vy = 0
    shot.vz = 0
    shot.sink = startSink(shot)
  }

  /** It has touched something: its shooter is back (0x43828C, 0x437869), unless the
   * round is nobody's. */
  const touched = (shot: Shot): void => {
    if (!ownerless.has(shot.id)) world.holds?.touched(shot.owner)
  }

  /** A dart's air test and ground, for lib/game/dart.ts. */
  const dartWorld: DartWorld = {
    query: world.query,
    mines: world.mines,
    meets: (shot, from, way, spent) => meets(shot, pointMeets(shot, from, way, standingBy(shot, shot, SUBSTEP)), spent),
    grounded: touched,
    reach: SUBSTEP
  }

  /** A round is off the list: what was kept of it by name goes too. */
  const forget = (shot: Shot): void => {
    flights.delete(shot.id)
    ownerless.delete(shot.id)
    raised.delete(shot.id)
    if (burst !== null && burst.pig.id === shot.owner) burst.last = null
  }

  /** Where a shot of this pig's leaves from now — or null when its hand cannot be
   * found. A burst asks again for every round: the exe works both points out of
   * bone 5 on every call of the fire routine (`weapons/fire/shot-and-muzzle.md`). */
  const leavesFrom = (pig: Pig, skill: number, mounted: Mounted | undefined): ShotFrom | null => {
    // A gun that cannot find its own barrel does not go off — unless the
    // barrel is not the pig's at all, and the caller has handed one in.
    if (mounted) return { round: mounted.from, flash: mounted.from }
    const onBone = { x: 0, y: 0, z: 0 }
    const round = world.pose.boneToWorld(pig, HAND_BONE, birthOffset(skill) ?? onBone)
    const flash = world.pose.boneToWorld(pig, HAND_BONE, muzzleOffset(skill) ?? onBone)
    return round && flash && { round, flash }
  }

  /**
   * Whether this round goes off where it ended: a 15 ROCKET that met the
   * ground, a box, a pig, a dummy or a droplet — never one the water put out
   * (the douse's quiet flag, 0x4328C1), nor, yet, one that met nothing
   * (`[gap]` senyaak/pigs-of-worldwar#899; lib/game/rocket.ts). Its touch plays
   * nothing of its own (0x438168, 0x438462): the sound is its burst's.
   */
  const goesOff = (shot: Shot, end: ShotEnd | 'air'): boolean => {
    if (end === 'water' || end === 'air') return false
    const row = projectileOf(shot.skill)
    return row !== null && goesOffOnTouch(row.kind)
  }

  /**
   * A round is over: told where it ended, and whether that end played a sound
   * of its own. A FLAME's does, however it ended but in water: its destructor's
   * one arm (0x434E1E, `flameOut`), reached from its life (0x436925), the edge
   * (0x436110), the ground (0x437F31), a body, a pig among them (0x43847B), and
   * a laid mine or a droplet (0x43845C), while neither contact handler has a
   * sound for it (bytes 11 and 33 of 0x4381C4 and 0x43856C are 6). On a PIG it
   * is heard beside the round's own noise in the body, which is the pig's
   * (`roundInPig`). The water's douse goes past the arm (0x4328C9).
   *
   * `body` is what the same step's sweep met beside the ground or the water that ended
   * it, and its noise is heard after theirs, as it would be alone: the ROCKET's touch
   * has none, nor a flame's on anything but a pig. `left` is where the destructor finds
   * the round (`RoundEnd`).
   */
  const tellEnd = (shot: Shot, end: ShotEnd | 'air', ownSound: boolean, body: Struck | null, left: Point): void => {
    const at = { x: shot.x, y: shot.y, z: shot.z }
    const row = projectileOf(shot.skill)
    const flame = row !== null && isFlame(row.kind) && end !== 'water'
    const silent = row !== null && (goesOffOnTouch(row.kind) || (isFlame(row.kind) && body !== 'flesh'))
    emit({
      kind: 'shotLanded',
      at,
      hit: end,
      ownSound: ownSound || (flame && end !== 'flesh'),
      ...(body !== null && !silent && { body })
    })
    if (flame) emit({ kind: 'flameOut', at })
    // Its destructor runs whatever ended it, but not in water (0x4328C9). The
    // ROCKET's that met nothing is `goesOff`'s gap (#899).
    if (row === null || end === 'water' || (goesOffOnTouch(row.kind) && !goesOff(shot, end))) return
    emit({ kind: 'detonated', at: burstPoint(left), projectile: row.kind, damage: row.damage })
  }

  /** …and its burst (`explode`, lib/game/blast.ts `burst`: the name is the
   * gun's BURST's here), where it ended — on the ground's face when it was the
   * ground it met — credited to whoever fired it (0x433344). Called once it is
   * off the list, so its own sweep does not find it: the burst is raised by
   * the shot's destructor as the world step deletes it (0x4A8985), before the
   * effect's sweep runs (0x48A579). */
  const blowUp = (shot: Shot): void => {
    const at = { x: shot.x, y: Math.min(shot.y, world.query.height(shot.x, shot.z)), z: shot.z }
    explode(
      // Made whole, as Detonate makes every burst (lib/game/burstPoint.ts,
      // 0x432862..0x4328A8). How high its box stands when it meets the ground
      // is #847's.
      burstPoint(at),
      rocketCharge(),
      {
        pigs: world.pigs,
        targets: world.targets,
        present: world.present,
        training: world.training,
        disguises: world.disguises,
        sight: world.sight,
        ...world.blast
      },
      emit,
      shot.owner
    )
  }

  /**
   * ONE call of the fire routine: one report, and the round — or a fan's
   * pellets — off the hand at `from`. A burst makes one of these per
   * round, so each round is its own `fired` (`weapons/fire/burst.md`: the
   * arms of 8, 9, 10 and 14 each build one projectile, and all but 14's play
   * their sound).
   */
  const loose = (pig: Pig, skill: number, from: ShotFrom, aim: number, mounted: Mounted | undefined): void => {
    const row = projectileOf(skill)
    if (!row) throw new Error(`skill ${skill} is not a gun`)
    // ONE call, ONE report — however many pellets it looses.
    emit({ kind: 'fired', skill })
    const count = row.pellets ?? 1
    const spread = row.spread ?? 0
    // The exe's own jitter, fresh per pellet per axis: `(rand & 0x1F) - 0x10`
    // — a uniform ±spread in the 4096-to-the-turn units, yaw rolled first,
    // then aim (0x47a803..0x47a82c). Integer, like the exe's.
    const jitter = (): number => (spread ? Math.floor(world.random() * spread * 2) - spread : 0)
    const own = mounted !== undefined && !isEmplaced(skill)
    // The arm takes the shooter out of the world, once a call however many pellets
    // (0x47A77D, 0x47A78C), or the mount whose own gun it is (0x47B46D).
    world.holds?.raise(pig, mounted === undefined || own ? undefined : mounted.carrier)
    for (let pellet = 0; pellet < count; pellet++) {
      const shot = fireShot(
        skill,
        from.round,
        shotHeading(pig, mounted) + (jitter() / AIM_UNITS) * 2 * Math.PI,
        shotAim(aim, mounted) + jitter()
      )
      if (!shot) throw new Error(`skill ${skill} is not a gun`)
      shot.id = named++
      shot.owner = pig.id
      // The exe builds a volley's pellets with no owner but the last, the one its
      // camera rides (0x47A87B), so the others end no hold.
      raised.set(shot.id, mounted === undefined || own ? { pig: pig.id } : { mount: mounted.carrier })
      if (pellet < count - 1) ownerless.add(shot.id)
      else {
        world.camera?.round(shot)
        if (burst !== null) burst.last = shot
      }
      if (isDart(row)) flights.set(shot.id, launchDart(shot))
      // Nothing asks about the spot it is born at (0x479F60..0x47D080,
      // 0x431F00..0x43854C): its first test is its first frame's
      // (lib/game/frameWay.ts).
      flying.push(shot)
      world.made?.(shot)
    }
    // The muzzle's effect is the last thing a call makes (0x47CD88): behind the rounds in
    // the world's list, and at the barrel's end, where no round starts.
    const effect = muzzleOf(skill)
    if (effect !== null) emit({ kind: 'flashed', effect, muzzle: shotMuzzle(pig, from.flash, aim, mounted) })
  }

  /**
   * What the burst does on its frame: its round, along where the shooter points
   * by now — on the press's own frame, where the press found it — then the kick
   * that follows a round (0x479CB5, then 0x479CBD), then the burst's own noise, a
   * test on the frame alone past the round's (0x479D0C, past the fire call at
   * 0x479CDE).
   */
  const actOn = ({ pig, skill, cadence, frame, aim, mounted }: NonNullable<typeof burst>): void => {
    if (firesOn(cadence, frame)) {
      const pressed = { aim, mounted }
      const now = frame === 0 || world.gunner === undefined ? pressed : world.gunner.line(pig)
      const from = leavesFrom(pig, skill, now.mounted)
      // A round whose hand cannot be found this frame is not loosed; the
      // burst goes on counting.
      if (from) loose(pig, skill, from, now.aim, now.mounted)
      if (cadence.kick !== 0) world.gunner?.kick(pig, cadence.kick)
    }
    if (cadence.noise.includes(frame)) emit({ kind: 'burstNoise', skill })
  }

  /**
   * `delta` seconds of the burst under way. A frame's turn is spread over the
   * frame it begins, so the shooter goes round smoothly and stands, as each of the
   * exe's frames comes, exactly where that frame's round finds it.
   */
  const stepBurst = (delta: number): void => {
    let left = delta / FRAME_SECONDS
    while (burst !== null) {
      const now = burst
      const stretch = Math.min(left, now.frame + 1 - now.clock)
      const request = burstTurnOn(now.cadence, now.frame)
      if (request !== 0) world.gunner?.turn(now.pig, request, stretch * FRAME_SECONDS)
      // …and a turning pillbox's blow can end it.
      if (burst !== now) return
      now.clock += stretch
      left -= stretch
      // The nudge keeps a sum of steps from landing a hair short of a frame.
      if (now.clock < now.frame + 1 - 1e-6) return
      now.frame++
      now.clock = now.frame
      // The count past the last frame is the end of it (0x479E41).
      if (now.frame > now.cadence.last) {
        burst = null
        if (now.last !== null) world.camera?.burstOver(now.last)
      } else actOn(now)
    }
  }

  return {
    fire(pig, aim, mounted) {
      const skill = pig.holding
      const row = skill === null ? null : projectileOf(skill)
      if (skill === null || !row) return false
      const from = leavesFrom(pig, skill, mounted)
      if (!from) return false
      // A fresh press, a fresh hit counter — and only a fresh press: a
      // burst's later rounds count on into the same one, since 0x479BD0
      // never goes back through 0x469610, which zeroes it
      // (`weapons/fire/burst.md`, "One burst, one hit counter").
      volley.clear()
      const cadence = row.cadence
      if (!cadence) {
        loose(pig, skill, from, aim, mounted)
        return true
      }
      // A BURST: the press looses only what frame 0 owes — the rifle burst's
      // first round, nothing at all for a machine gun winding up — and
      // `update` looses the rest on their frames.
      const begun = { pig, skill, cadence, aim, mounted, clock: 0, frame: 0, last: null }
      burst = begun
      actOn(begun)
      return true
    },
    release(skill, at, heading, aim, owner) {
      const shot = fireShot(skill, at, heading, aim)
      if (!shot) return false
      shot.id = named++
      if (owner !== undefined) shot.owner = owner
      world.made?.(shot)
      flying.push(shot)
      return true
    },
    update(delta) {
      // The burst first, so a round loosed now flies this update the way the
      // press's own round does (it leaves in the battle's frame, before this).
      stepBurst(delta)
      for (let i = flying.length - 1; i >= 0; i--) {
        const shot = flying[i]
        // PUT OUT: nothing steps it but the sink, and when its 25 frames are
        // up it is gone, quietly — its landing was told at the douse.
        if (shot.sink !== null) {
          if (sinkFor(shot, shot.sink, delta)) {
            flying.splice(i, 1)
            forget(shot)
          }
          continue
        }
        const flight = flights.get(shot.id)
        let done: ShotEnd | 'air' | null = null
        /** What it met beside the ground or the water it ended in. */
        let body: Struck | null = null
        /** Where its destructor finds it, when something stopped it. */
        let left: Point | null = null
        /** Whether the arm that ended it has answered for its sound: dry ground has
         * (`roundGrounded`), and for the rest it is a hard end. */
        let ownSound = false
        if (flight) {
          // A DART flies the exe's frames, and its life never ends it.
          const ended = flyDart(shot, flight, delta, dartWorld, emit)
          ownSound = ended?.end === 'ground'
          done = ended === null ? null : ended.end === 'ground' ? 'hard' : ended.end
          body = ended?.body ?? null
          left = ended?.left ?? null
        } else {
          const row = projectileOf(shot.skill)
          if (!row) throw new Error(`a round of skill ${shot.skill} is not a gun's`)
          // Asked every SUBSTEP so a slow frame cannot carry a bullet clean
          // THROUGH a body: a rifle covers 7500 units a second and a pig's box
          // is 160 across. Its life does not end it, a flame's aside
          // (lib/game/roundFlight.ts).
          const ended = flyRound(shot, row.kind, delta, SUBSTEP, (from, way) => land(shot, from, way))
          ownSound = ended !== 'air' && ended?.end === 'ground'
          done = ended === 'air' || ended === null ? ended : ended.end === 'ground' ? 'hard' : ended.end
          body = ended === 'air' || ended === null ? null : ended.body
          left = ended === 'air' || ended === null ? null : ended.left
        }
        if (done) {
          if (done !== 'air') touched(shot)
          flights.delete(shot.id)
          raised.delete(shot.id)
          // Wherever it ended — a body, the ground, a box, thin air — the
          // camera's beat wants the spot, and the EAR wants to know which
          // (lib/game/battle.ts, audio/battleAudio.ts).
          const blows = goesOff(shot, done)
          tellEnd(shot, done, ownSound || blows, body, left ?? shot)
          // The water does not end it: it sinks first.
          if (done === 'water') douse(shot)
          else {
            flying.splice(i, 1)
            forget(shot)
            if (blows) blowUp(shot)
          }
        }
      }
    },
    live: () => flying,
    busy: () => flying.length > 0 || burst !== null,
    bursting() {
      if (!burst) return false
      for (let frame = burst.frame + 1; frame <= burst.cadence.last; frame++) {
        if (firesOn(burst.cadence, frame)) return true
      }
      return false
    },
    inBurst: (pig) => burst !== null && burst.pig.id === pig,
    turning: (pig) => (burst !== null && burst.pig.id === pig ? burstTurnOn(burst.cadence, burst.frame) : 0),
    cut(pig) {
      if (burst && burst.pig.id === pig) burst = null
    },
    blasted(sweep) {
      for (const shot of flying) if (shoveRound(sweep, shot, world.sight)) world.holds?.reached(shot.owner)
    },
    spheres() {
      const out: SightSphere[] = []
      for (const shot of flying) {
        if (shot.sink !== null) continue
        const row = projectileOf(shot.skill)
        if (row === null) {
          console.warn(`bullets: a live round of skill ${shot.skill} is not a gun's`)
          continue
        }
        const ball = sightSphere(row.kind, shot, shot)
        if (ball !== null) out.push(ball)
      }
      return out
    },
    clear() {
      flying.length = 0
      flights.clear()
      ownerless.clear()
      raised.clear()
      burst = null
    }
  }
}
