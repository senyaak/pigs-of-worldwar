// The engine, assembled: everything a battle IS, built from parsed map data
// and nothing else.
//
// The pieces were already the engine's — the terrain, the map's script, the
// projectiles, the effects, the drop-in — but the only place that knew how to
// put them together was `three/battle.ts`, which meant a battle could not be
// built without a scene graph to build it in. That is the last thing between
// this and an engine that runs in its own process with the renderer talking to
// it over a port.
//
// The scene now builds ART around an engine it is handed. What it may still
// read is on `Engine` below; what it must not do is TICK any of it — `update()`
// runs the whole frame, in the order the game needs, once.
//
// Game space (Y-down) throughout.

import { TerrainQuery } from './terrain'
import { buildWaterMask } from './watermask'
import type { TerrainArt } from './watermask'
import { isTrainingGround } from './tutorial'
import { isProvingGround } from './provingGround'
import { bootsTarget, targetsOf } from './targets'
import type { Target } from './targets'
import { missionTargetIds } from './endOfGame'
import { createChimneys } from './chimneys'
import { createTurningPieces } from './turningPieces'
import { createWokenPieces } from './wokenPieces'
import type { WokenPieces } from './wokenPieces'
import { createScenery, restingPlaceOf } from './scenery'
import { returnsOn } from './crateHandovers'
import { ONE_PLAYER } from './classRecords'
import type { Scenery } from './scenery'
import { createAirDrops } from './airDrop'
import type { AirDrops } from './airDrop'
import { wreckAmbient } from './ambientWreck'
import { crateWorldOf, medalWorldOf } from './crateWorld'
import { meetFallingCrates } from './fallingCrates'
import type { FlightGround } from './hullFlight'
import { createMedalSpins } from './medalSpins'
import { createPickupDamage } from './pickupDamage'
import { BlowCause, blowPickup } from './pickupBlow'
import { tossDrum } from './drumToss'
import { propBoxAt } from './propBody'
import { createWokenCrates } from './wokenCrates'
import type { WokenCrates } from './wokenCrates'
import { createAnim } from './anim'
import type { Anim } from './anim'
import { createFootsteps } from './footsteps'
import { createGroundMarks } from './groundMarks'
import { hoofprintOf } from './hoofprint'
import { scorchOf } from './scorch'
import { createDoorRows } from './doorRows'
import { createHeave } from './heave'
import { createClipNoises } from './clipNoises'
import { createPanting } from './panting'
import { createWeaponDraw } from './weaponDraw'
import { createCanopyBodies } from './canopyBodies'
import type { FiledProjectile } from './canopyContact'
import type { CanopyWorld } from './canopyLanding'
import { createDropIn } from './dropIn'
import { createRespawns } from './respawn'
import { createRevival } from './revival'
import { respawnStores } from './respawnPoints'
import type { RespawnStore } from './respawnPoints'
import { queueStrip } from './strengthStrip'
import type { DropIn } from './dropIn'
import { createStrikes } from './strikes'
import type { Strikes } from './strikes'
import { createHealing } from './healing'
import type { Heals } from './healing'
import { createPockets } from './pickpocket'
import type { Pockets } from './pickpocket'
import type { Disguises } from './disguise'
import { createHide, startsHidden } from './hide'
import { createSacrifice } from './suicide'
import { createFirstAid } from './firstAid'
import { createShockwave } from './shockwave'
import { createAirStrike } from './airStrike'
import { createAirships } from './airships'
import type { Airships } from './airships'
import { createAmbientAirships } from './ambientAirships'
import { createAnimalFlock } from './animalFlock'
import type { AnimalFlock } from './animalFlock'
import { thingsOf } from './animalThings'
import { isFishRecord } from './animals'
import type { AmbientAirships } from './ambientAirships'
import { createChargeCamera } from './chargeCamera'
import { createShotCamera } from './shotCamera'
import { createStrikeCamera, strikeShot } from './strikeCamera'
import { createBlastCamera } from './blastCamera'
import { createJetpack, packBody } from './jetpack'
import { crateTouching, cratesStanding, lobBody, mineBox, pigBox } from './bodyTouch'
import type { Canopies, HurtCrates } from './bodyTouch'
import type { Jetpack } from './jetpack'
import { createGuided, guidedBody } from './guided'
import type { Guided, GuidedState } from './guided'
import { createHoming, homingBody } from './homing'
import { createLastMoves } from './lastMoves'
import { createWaterCrossings } from './waterCrossings'
import { createLaunchHolds } from './launchHold'
import { UNTURNED, bodyOf, flightAxes } from './projectileBody'
import type { ProjectileBody } from './projectileBody'
import type { Homing } from './homing'
import { homingShot } from './homingShot'
import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { SKILL } from './skills'
import { ANGLE_UNITS, HOMING_SKILL } from './targeting'
import type { Hides } from './hide'
import { createBullets } from './bullets'
import type { Bullets } from './bullets'
import { createLobs } from './lobs'
import { dropletBodies } from './droplet'
import type { Lobs } from './lobs'
import { lobOf } from './grenade'
import type { Lobbed } from './grenade'
import { sinkAlpha } from './sinkFade'
import type { Sink } from './waterSink'
import { lobPose } from './projectilePose'
import { createMines } from './mines'
import type { Mines } from './mines'
import { blowCrate, isDrum } from './crateBlast'
import { PIG_HEADING_OFFSET } from './skeleton'
import { createGas } from './gas'
import { createPoison } from './poison'
import type { Poison } from './poison'
import { createFreeze } from './freeze'
import type { Freeze } from './freeze'
import { createMadness } from './madness'
import type { Madness } from './madness'
import { createMadRun } from './madRun'
import type { MadRun } from './madRun'
import { createReaction } from './reaction'
import { createCowerBox } from './cowerBox'
import type { InFlight } from './cowerBox'
import { createFlinch } from './flinch'
import { createTumbles } from './tumble'
import type { Tumbles, Velocity } from './tumble'
import { createCorpses, dispatchedAtOnce } from './corpses'
import type { Corpses } from './corpses'
import { isDead } from './health'
import { announceBurst, sweepBurst } from './blast'
import type { BlastWorld } from './blast'
import { createFlightSweeps } from './flightSweeps'
import { sightWorld } from './blastSight'
import { createEffectField } from './effectField'
import { guidedCarrier, homingCarrier, lobCarrier, packCarrier, roundCarrier } from './carriers'
import { createProjectileEffects } from './projectileEffects'
import type { Carrier } from './projectileEffects'
import { NO_DRIFT, PuffId } from './hurtPuff'
import { createHurtSmoke } from './hurtSmoke'
import type { HurtSmoke } from './hurtSmoke'
import type { EffectField } from './effectField'
import { NO_PIGS_SKIN, createDamageNumbers } from './damage'
import { projectileMarks } from './projectileMark'
import { createDrowning } from './drowning'
import { createWalkHome } from './walkHome'
import type { WalkHome } from './walkHome'
import type { DamageNumbers } from './damage'
import { createIndoors } from './indoors'
import type { Building, Indoors } from './indoors'
import { createWrecks } from './wreck'
import { createHulls } from './hullDamage'
import type { Hulls } from './hullDamage'
import { wreckHulls } from './hullWreck'
import { wreckBuildings } from './buildingWreck'
import { createHullWater } from './hullWater'
import { createGunMotors } from './gunMotor'
import { createHullEngines } from './hullEngine'
import { leanBuilt, leans } from './hullLean'
import { colliderBox } from './hullCollider'
import { setDownGround, setDownInPlace } from './hullSetDown'
import { cellsOf } from './mapCells'
import { mountCentre, mountHinge } from './mountCentre'
import { createFlyingMounts } from './flyingMounts'
import { vehicleHealth } from './vehicles'
import { seatAtStart } from './startInside'
import { createBattle } from './battle'
import type { Battle } from './battle'
import { witsFor } from './wits'
import { aimMapId } from './aimError'
import { DEFAULT_SEED, exeRand, seeded } from './random'
import type { BrainPort } from './brainPort'
import { SHIPPED_PATCHES } from './patches'
import type { Patches } from './patches'
import { ONE_MACHINE } from './network/netBattle'
import type { LeavePort } from './network/netBattle'
import { createBonePose } from './bonePose'
import type { BonePose } from './bonePose'
import type { BattleSnapshot, DescentShot, FlightShot, GuidedShot, LobShot, PigShot } from './snapshot'
import { projectileOf } from './projectile'
import type { Shot } from './projectile'
import type { ClipFrames } from './clipPose'
import type { Point, Pose } from './pose'
import type { Bone } from '../formats/hir'
import { handling } from './events'
import type { BattleBus, PigId } from './events'
import { skinOf } from './nations'
import type { ObstacleField } from './obstacles'
import { boxOf, orientedOf } from './obstacles'
import { isBodiless } from './bodiless'
import { SHAPE_BOX } from '../formats/pog'
import { createScopeEye } from './scopeEye'
import type { ScopeWorld } from './scopeRay'
import type { MapObject } from '../formats/pog'
import type { TerrainBlock } from '../formats/pmg'
import type { ClipTiming } from './clips'
import { ANIM, createLocomotion } from './locomotion'
import { idleColdFor, nightFor } from './sky'
import type { Game, Pig } from './game'

/** The map, as data. Every field of it comes out of `lib/formats`. */
export interface BattleWorld {
  game: Game
  blocks: TerrainBlock[]
  /** The ground's textures — read for their PALETTES, not to draw with: the
   * water verdict is per-texel and comes off the same art the ground shows
   * (lib/game/watermask.ts). */
  terrainArt: TerrainArt[]
  /** The map's .POG records: the crates, the boxes, the script. */
  objects: MapObject[]
  /** Every clip, with its rotations: how long one runs times a swing, and the
   * rotations POSE the pig — the muzzle, the blade and the scope's eye are all
   * points in a bone's frame (lib/game/bonePose.ts). */
  clips: ClipFrames[]
  /** The HIR chain the models bind to. Empty and nothing can be posed, which
   * is a battle whose blows all miss — see `pose` below. */
  skeleton: Bone[]
  /** Which map this is — the training ground hands out its crates on its own
   * terms (lib/game/pickups.ts). */
  map: string
  /** The map whose mission record the battle has, when it is not its own: a
   * generated level's (lib/game/generated/mission.ts). Its mood and no more; the
   * map's id, its rules and its ground are `map`'s. */
  mission?: string
  /**
   * Whether a squad has a canopy to come down under.
   *
   * A flag rather than the art itself: whether the drop-in happens is the
   * engine's business, and whether there is a model to hang is the scene's.
   */
  parachutes: boolean
}

/**
 * The map as the rules see it.
 *
 * The per-texel water verdict rides on the same art the ground draws — a pig
 * stands on the painted dry half of a shore tile and swims one step further,
 * exactly where the water shows (lib/game/watermask.ts).
 */
export function buildQuery(blocks: TerrainBlock[], art: TerrainArt[]): TerrainQuery {
  return new TerrainQuery(blocks, buildWaterMask(blocks, art))
}

export interface EngineParts {
  world: BattleWorld
  /** The stream everything is announced on, and heard on (lib/game/events.ts). */
  bus: BattleBus
  /** Called whenever the state changed this frame (a HUD refresh). */
  onChanged: () => void
  /** The map, already built — the renderer stands its art on the same ground
   * and there is no reason to walk the blocks twice. Left out, the engine
   * builds its own from `world`. */
  query?: TerrainQuery
  /**
   * What this battle rolls from (lib/game/random.ts). Two machines that agree
   * on the seed and step the same inputs get the same battle; left out, every
   * battle is the same battle, which is what a suite wants.
   */
  seed?: number
  /**
   * Where a bone is, in the world (lib/game/pose.ts).
   *
   * The engine works this out for ITSELF now — forward kinematics over the
   * skeleton and the clip each pig is wearing — and hands the same pose back
   * for the renderer to draw with (`Engine.pose`). This is here for a caller
   * that wants to answer it some other way, and for the pure specs.
   */
  pose?: Pose
  /**
   * Which sides the MACHINE plays (lib/game/ai.ts, lib/game/battle.ts). The
   * app hands in "everyone but side 0"; left out, nobody's — a battle
   * assembled without it is the hotseat the pure specs drive.
   */
  computer?: (side: number) => boolean
  /** Whether the battle is played between machines, the exe's `[game+0x320]`
   * (`frontend/network-game-flag.md`). Left out is not one. */
  networkGame?: boolean
  /** Whether the battle opens on the PREGAME CARD (lib/game/pregameCard.ts,
   * `opensOnCard`). Left out, it opens at START OF GAME. */
  pregame?: boolean
  /** Where each side's pigs come back in a death match, on a level whose records
   * hold no markers: a generated one (lib/game/generated/fielding.ts). Left
   * out, the map's own player markers. */
  respawnStores?: RespawnStore[]
  /** What a departure reads of the network object, in a network battle
   * (lib/game/network/netBattle.ts, `leavePortOf`). Left out, a battle of one
   * machine, where nobody leaves (`ONE_MACHINE`). */
  network?: LeavePort
  /**
   * WHERE the brain thinks (lib/game/brainPort.ts).
   *
   * Left out, the engine seats a brain of its own that thinks on the step it
   * is asked — which is what every headless run wants and what the whole
   * engine did until the brain got a process. The app hands in a port to the
   * brain process so a 400 ms plan does not stand on the frame the renderer
   * was about to draw.
   */
  brain?: BrainPort
  /**
   * Which patches over the core are on (lib/game/patches.ts). Left out, the
   * shipped game's: every patch off, the exe as it is. A spec that needs a
   * patch switches it on here.
   */
  patches?: Patches
}

/**
 * The simulation's quantum: how much time ONE step of the rules is.
 *
 * A step has to be fixed. Two machines stepping the same inputs by whatever
 * their monitors happened to hand them do not get the same battle, and neither
 * does one machine replaying itself — which is what lockstep and a replay both
 * need (`net play is lockstep`).
 *
 * WHY a sixtieth, when the exe's own step is a twenty-fifth
 * (`FRAME_SECONDS`)? Because this is the rate the remake already integrates at: the
 * scene has been handing the rules its render delta, ~1/60, since the first
 * frame it drew. Fixing the number changes nothing anybody can see, and every
 * trajectory play has looked at stays exactly where it was. Anything coarser
 * moves the picture in visible jumps and cannot land until the renderer
 * interpolates between steps — a separate piece of work, and the thing that
 * would let this drop to the engine's own frame.
 */
export const STEP_SECONDS = 1 / 60

/** What the brain's seed is the battle's seed XOR'd with, so the two streams
 * are different sequences from one number. Arbitrary and fixed. */
const BRAIN_SEED_SALT = 0x42_52_41_4e

/**
 * The BRAIN's seed for a battle with this one.
 *
 * Exported because a brain in another process has to be seeded to the same
 * number the engine would have seeded a local one with — one function so the
 * two cannot answer differently (src/renderer/src/three/battle.ts hands it
 * over, src/brain/ takes it).
 */
export const brainSeedFor = (seed?: number): number => (seed ?? DEFAULT_SEED) ^ BRAIN_SEED_SALT

/** …and the ANIMALS' (lib/game/animalFlock.ts): a bee rolls on every frame, so
 * a stream of their own leaves the battle's as it was. Arbitrary and fixed. */
const ANIMAL_SEED_SALT = 0x41_4e_49_4d

/** The animals' seed for a battle with this one. */
export const animalSeedFor = (seed?: number): number => (seed ?? DEFAULT_SEED) ^ ANIMAL_SEED_SALT

/** …and the departed side's line under the patch `departureDraw`
 * (lib/game/battle/departure.ts): a stream of its own, so the draw leaves the
 * battle's alone. Arbitrary and fixed. */
const LEAVE_SEED_SALT = 0x4c_45_46_54

/** The departed side's line's seed, under the patch, for a battle with this one. */
export const leaveSeedFor = (seed?: number): number => (seed ?? DEFAULT_SEED) ^ LEAVE_SEED_SALT

/**
 * The most steps one call will run.
 *
 * A window that was minimised, a breakpoint, a slow load — the delta comes back
 * enormous and the rules would try to catch up all of it, which takes longer
 * than the frame it is catching up and never ends. Time past this is DROPPED:
 * the battle runs slow for an instant rather than freezing. (A networked
 * battle cannot drop steps — there the step count comes off the wire and not
 * off a clock, which is the same accumulator with a different source.)
 */
const MAX_CATCHUP = 8

/** A built battle, and the parts of it worth reading from outside. */
export interface Engine {
  /**
   * Advance by however much real time has passed — in whole STEPS, of which
   * this runs as many as the time buys. Returns how many it ran, which is 0
   * on a frame that arrived early.
   *
   * `beforeStep` is called just before each one: where a renderer takes the
   * snapshot it will interpolate FROM, so that a call which runs two steps
   * still leaves it holding the state one step back rather than two.
   *
   * `stop` is asked after each one, and true ends the call there with the
   * time not yet stepped dropped: a network battle stops where the turn
   * leaves this machine (renderer/src/ui/network/battleLink.ts).
   */
  update(delta: number, beforeStep?: () => void, stop?: () => boolean): number
  /**
   * Run exactly `steps` steps, whatever the clock says, stopping early where
   * `stop` says: another machine's frame run again here, as many steps as
   * it ran there (renderer/src/ui/network/battleLink.ts). Returns how many
   * ran.
   */
  advance(steps: number, beforeStep?: () => void, stop?: () => boolean): number
  /**
   * How far into the step that has NOT run yet the clock stands, 0..1.
   *
   * What a renderer drawing faster than the rules step interpolates with. It
   * is 0 whenever a step has just landed.
   */
  alpha(): number
  /**
   * The whole battle as DATA, as of the last step that ran
   * (lib/game/snapshot.ts).
   *
   * What a renderer draws. Nothing on it is a live object, so it crosses a port
   * unchanged — which is the difference between hosting this engine somewhere
   * else and rewriting it.
   */
  snapshot(): BattleSnapshot
  readonly battle: Battle
  readonly query: TerrainQuery
  readonly scenery: Scenery
  readonly obstacles: ObstacleField
  /** The buildings and the vehicles, and who is inside them (lib/game/indoors.ts). */
  readonly indoors: Indoors
  readonly anim: Anim
  /** The pose the rules measured this frame — bone turns and all, for whoever
   * is drawing (lib/game/bonePose.ts). */
  readonly pose: BonePose
  readonly targets: Target[]
  /** The breakables knocked loose (lib/game/wokenPieces.ts). */
  readonly woken: WokenPieces
  /** How many of the map's MISSION targets are still standing — the dummies and
   * the shooting targets alone, and every one the map carries whether the script
   * has placed it or not (lib/game/endOfGame.ts). */
  targetsLeft(): number
  readonly shots: Bullets
  readonly grenades: Lobs
  /** The minefields, and what has been trodden on (lib/game/mines.ts). */
  readonly mines: Mines
  /** Who carries the gas's bit, and the ten points a turn it costs
   * (lib/game/poison.ts). */
  readonly poison: Poison
  /** …and who carries the freeze's, which costs the side the pig's next turn
   * (lib/game/freeze.ts). */
  readonly freeze: Freeze
  /** …and who is mad, and for how long (lib/game/madness.ts). */
  readonly madness: Madness
  /** Pigs still in the air because something blew up under them
   * (lib/game/tumble.ts). */
  readonly tumbles: Tumbles
  /** Who is past the line, and on the way back (lib/game/walkHome.ts). */
  readonly walkHome: WalkHome
  readonly corpses: Corpses
  readonly swings: Strikes
  /** The healing hands (lib/game/healing.ts). */
  readonly heals: Heals
  /** The pickpocket (lib/game/pickpocket.ts). */
  readonly pockets: Pockets
  /** The disguise, and who stands behind which bush (lib/game/hide.ts). */
  readonly hides: Hides
  /** The jetpack's pack and pilot (lib/game/jetpack.ts). */
  readonly jetpack: Jetpack
  /** The missile the player flies (lib/game/guided.ts). */
  readonly guided: Guided
  /** …and the one that flies itself to a placed target (lib/game/homing.ts). */
  readonly homing: Homing
  /** …and the strike airships in the air (lib/game/airships.ts). */
  readonly airships: Airships
  /** …and the one the battle sends by itself (lib/game/ambientAirships.ts). */
  readonly ambient: AmbientAirships
  /** …and the birds, bees, butterflies and fish (lib/game/animalFlock.ts). */
  readonly animals: AnimalFlock
  readonly effects: EffectField
  /** Who is smoking from a blast or a flame-thrower round, and for how long
   * yet (lib/game/hurtSmoke.ts). */
  readonly hurtSmoke: HurtSmoke
  readonly numbers: DamageNumbers
  readonly airDrops: AirDrops
  /** …and every one a blast threw or a downed airship let fall, with no canopy
   * (lib/game/wokenCrates.ts). */
  readonly wokenCrates: WokenCrates
  readonly dropIn: DropIn
  /** Whether this is the training ground, which several rules ask. */
  readonly training: boolean
}

export function createEngine(parts: EngineParts): Engine {
  const { world, bus, onChanged } = parts
  const { game, objects } = world
  /** Every pig ON THE FIELD: one still off it is not drawn and is no body for
   * anything here to reach (lib/game/game.ts, `onField`). */
  const pigs = (): Pig[] => game.onField()
  /** The bus carries ids, not pigs (lib/game/events.ts) — this is the engine's
   * own way back. Nothing outside it needs one. */
  const pigOf = (id: number): Pig | undefined => pigs().find((pig) => pig.id === id)
  /** One stream, and everything that rolls draws from it (lib/game/random.ts). */
  const random = seeded(parts.seed ?? DEFAULT_SEED)

  const query = parts.query ?? buildQuery(world.blocks, world.terrainArt)
  const training = isTrainingGround(world.map)
  const mission = world.mission ?? world.map

  /** What each pig is playing, how far into it, and whether a committed clip
   * has run out. */
  const anim = createAnim(world.clips)
  // NOBODY stands in the bind pose. A pig with no clip at all is drawn as the
  // HIR's T-pose, and until something happened to it nothing ever gave it one
  // — the enemy squad stood like that through the whole opening drop. Everyone
  // starts standing about; the drop-in re-dresses its arrivals the moment it
  // lifts them (lib/game/dropIn.ts).
  for (const one of pigs()) anim.setClip(one, ANIM.IDLE)
  /** …and where that puts its bones. The blade, the muzzle and the scope's eye
   * are the same question, asked of the engine now (lib/game/bonePose.ts). */
  const bones = createBonePose({ skeleton: world.skeleton, clips: world.clips, anim })
  const pose: Pose = parts.pose ?? bones
  /** The rings a blow throws, and the numbers that float off it. */
  const effects = createEffectField(random, nightFor(mission))
  /** …and what hangs on each projectile (lib/game/projectileEffects.ts). */
  const hangs = createProjectileEffects(effects, random)
  const numbers = createDamageNumbers(effects)
  /** Whose colour a hit's number is in: the pig's, or what is no pig's. */
  const skinOver = (id: PigId | undefined): number => {
    const pig = id === undefined ? undefined : pigOf(id)
    return pig === undefined ? NO_PIGS_SKIN : skinOf(pig.nation)
  }
  /** …and the smoke a hurt pig gives off, on the same stream: the exe rolls its
   * gate and its spot from its one `rand` (lib/game/hurtSmoke.ts). */
  const hurtSmoke = createHurtSmoke({ pigs, random, seatedAt: (pig) => indoors.seatedAt(pig) }, bus.emit)
  /** …and what lies on the ground: the prints the hooves leave and the scorches
   * of the projectiles (lib/game/groundMarks.ts, lib/game/hoofprint.ts,
   * lib/game/scorch.ts). */
  const groundMarks = createGroundMarks()

  // The engine hears its OWN announcements before anything is built that can
  // make one — a record the script is holding back is announced hidden while
  // `createScenery` is still running, and a parachute opens inside
  // `createDropIn`. A listener hung afterwards would miss both.
  bus.on(
    handling({
      // What a pig WEARS is the engine's: the renderer is told what is playing,
      // it does not decide it (lib/game/anim.ts).
      clip: ({ pig, index, once }) => {
        const one = pigOf(pig)
        if (!one) return
        if (once) anim.playOnce(one, index)
        else anim.setClip(one, index)
      },
      // A death PLAYS OUT — the dying clip, the corpse blast, the boots — and
      // all of it is the corpse list's business (lib/game/corpses.ts). Built
      // further down (it waits on the tumbles); nothing can be killed while
      // the engine is still assembling.
      killed: ({ pig, gibbed, crushed, noShore }) => {
        const one = pigOf(pig)
        if (one) corpses.claim(one, dispatchedAtOnce(gibbed === true, crushed === true, noShore), noShore !== undefined)
        // …and it is off the list of the mount it dies in and inside nothing, its
        // body where that mount last seated it (0x467D54..0x467D7E), the overkill's
        // arm aside, which jumps past (0x467CB1..0x467D10) and no pig inside meets.
        if (one) indoors.died(one)
        // Death sheds the disguise before the dying (the exe's 0x467D87).
        hides.reveal(pig)
      },
      // …and a departed side's pig is taken off the map where it sits, its mount
      // keeping it (0x499170..0x499198).
      pigRemoved: ({ pig }) => {
        const one = pigOf(pig)
        if (one) indoors.departed(one)
      },
      // …and being THROWN sheds it too — every fling in the exe enters the
      // flying state through 0x470C70, whose first act is the unhide.
      flung: ({ pig }) => hides.reveal(pig),
      // A crate on the ground is something to walk into again. Collision, not
      // art — the canopy coming off is the scene's half of the same event.
      crateLanded: ({ id }) => {
        obstacles.restore(id)
        // …and its landing slot lets go of the turn clock an arrival's crate
        // holds (0x466421, lib/game/crateClock.ts).
        scenery.touched(id)
        wokenCrates.cameDown(id)
      },
      // A crate's canopy goes as any breakable does (lib/game/airDrop.ts).
      crateCut: ({ at }) => effects.broke(at),
      // …and its first touch puffs (0x4663CD the ground's, 0x46661E a body's).
      crateThud: ({ at }) => effects.dark(at),
      // A drum catches (lib/game/pickupDamage.ts).
      drumLit: ({ at }) => effects.lit(at),
      // A shot leaves its muzzle's effect behind (lib/game/muzzleFlash.ts).
      flashed: ({ effect, muzzle }) => effects.muzzle(effect, muzzle),
      // The effect field and the floating damage are the ENGINE's — the beat
      // after a blow waits on both (lib/game/effectField.ts, damage.ts) — so
      // they are started here and not by whoever happens to be drawing.
      // A bush, a fir or a building set's wall takes its points with no number
      // (0x48D9C2..0x48D9D4): `structure` names what prints one beside a pig.
      damaged: ({ at, amount, pig, structure }) => {
        if (pig !== undefined || structure) numbers.show(at, amount, 'damage', skinOver(pig))
        // Any damage REVEALS — the tail of `Pig::TakeDamage` (0x47863D,
        // lib/game/hide.ts). A hit on a hidden pig lands on its decoy first
        // (`absorb`), which has revealed it by the time a left-over arrives.
        if (pig !== undefined) hides.reveal(pig)
      },
      // A pig that takes damage, from anything, stops its burst: the exe's
      // TakeDamage clears the burst flag (0x467BD6, lib/game/bullets.ts `cut`).
      hurt: ({ pig, amount }) => {
        shots.cut(pig)
        // …and the damage adds up to the next wound pass, whatever dealt it: the
        // water's bite sends this event alone (0x467B53, 0x4700FF).
        reaction.took(pig, amount)
        // …and any damage above zero brings a mad pig to its senses within 25
        // frames (0x467BE1, lib/game/madness.ts).
        madness.hurt(pig, amount)
      },
      // A blast or a flame-thrower round raised this pig's smoke word
      // (lib/game/hurtSmoke.ts).
      scorched: ({ pig, frames }) => {
        const one = pigOf(pig)
        if (one === undefined) console.warn(`engine: scorched pig ${pig} is not on the map`)
        else hurtSmoke.raise(one, frames)
      },
      // A heal shows the same number a hit does — one spawner, one style
      // argument apart (lib/game/scenery.ts) — **and it CURES**: the tail of
      // `Pig::Heal` zeroes the status word (0x4680a6), so any heal in the
      // game takes the poison off through this one event (lib/game/poison.ts).
      healed: ({ at, amount, pig }) => {
        numbers.show(at, amount, 'heal')
        poison.cure(pig)
        // …and the freeze with it: the same zeroed word (`weapons/gas.md`
        // § FREEZE, 0x4680A6)…
        freeze.thaw(pig)
        // …and the madness, whose timers the same tail zeroes (§ MADNESS).
        madness.cure(pig)
      },
      // …and a blade's rings are a struck pig's alone (0x476187).
      struck: ({ skill, at, pig }) => {
        if (pig !== undefined) effects.hit(skill, at)
      },
      // The two a press of FIRE makes: 34's target placed or an air call's, the marker
      // (0x493A4F, 0x494009)…
      targetPlaced: ({ at }) => effects.marker(at),
      // …and a rider letting go of the jetpack, the dark puff where the pack was, before
      // anything of the pack itself is touched (0x435C7F).
      packLetGo: ({ at }) => effects.dark(at),
      // A flying contact's ring, then its scuff's puff on the landscape, at the
      // feet: the ring is built first (0x471143) and the thud's footstep,
      // `Pig::Footstep(0, 0x28, 0, 0)`, after it (0x4711B8, 0x4711C2), its point
      // the body less its foot offset (0x4751DA..0x475270). An object's contact has
      // no scuff (`surface` null).
      thudded: ({ at, dust, surface }) => {
        if (dust) effects.landingDust(at)
        if (surface !== null) effects.hoof(surface, at)
      },
      // …and every plain landing raises the same ring, `Pig::Land`'s 0x1E
      // (0x470AE9), whatever its speed, and then its footstep's puff (0x470B19); a
      // canopy's landing the same two (0x4719B9, 0x4719E9; 0x471B35, 0x471B65).
      landed: ({ at, surface }) => {
        effects.landingDust(at)
        effects.hoof(surface, at)
      },
      dropLanded: ({ pig, surface, wet }) => {
        const at = pigOf(pig)?.position
        if (at === undefined) console.warn(`engine: pig ${pig} came down and is not on the map`)
        else if (!wet) {
          effects.landingDust(at)
          effects.hoof(surface, at)
        }
      },
      // …and so does a clip's thud on the ground, events 44 and 66: the same
      // 0x1E through the same spawner (0x47457A, 0x474E45; lib/game/clipNoises.ts).
      thudDust: ({ at }) => effects.landingDust(at),
      blasted: ({ at, effect }) => effects.blast(at, effect),
      // …and what a projectile's end leaves: a round's puff where it was
      // (lib/game/roundPuff.ts), and a mark on the ground (lib/game/scorch.ts).
      detonated: (end) => {
        effects.roundOver(end.projectile, end.at)
        const scorch = scorchOf(end, query)
        if (scorch !== null) groundMarks.lay(scorch)
      },
      // A swamp death's second effect, its grey streamers (lib/game/streamers.ts).
      streamersThrown: ({ at }) => effects.streamers(at),
      // …and a broken building's or a wrecked hull's one streamer, effect 2
      // (0x440039, 0x49ACFD; lib/game/blast.ts, `goUp`), a downed ambient
      // airship's too (lib/game/ambientWreck.ts).
      streamerThrown: ({ at }) => effects.streamer(at),
      // A gas canister's little cloud — thirty green blobs where it stands
      // (lib/game/gas.ts announces, lib/game/effects.ts is the picture).
      gasPuffed: ({ at, cloud, reached }) => effects.gas(at, cloud, reached),
      // What a pig lets go, five particles each (lib/game/hurtPuff.ts): a hurt one's
      // smoke, which goes nowhere…
      smoked: ({ at }) => effects.puff(PuffId.Hurt, at, NO_DRIFT),
      // …a clip's dust at a hand, the same effect off the emitter…
      dusted: ({ at, drift }) => effects.puff(PuffId.Hurt, at, drift),
      // …the breath at a snout on a cold map…
      breathed: ({ at, drift }) => effects.puff(PuffId.Breath, at, drift),
      // …a mad pig's steam and snort, and any fart.
      puffed: ({ puff, at, drift }) => effects.puff(puff, at, drift),
      // Every hoof set down throws the ground's puff (lib/game/hoofPuff.ts), and on
      // land leaves its print (lib/game/hoofprint.ts)…
      stepped: ({ pig, foot, at, surface }) => {
        effects.hoof(surface, at)
        const one = pigOf(pig)
        if (!one) return
        const acting = game.currentPig
        const mount = indoors.inside(acting)
        const seat = mount === null ? null : mountCentre(mount)
        const by = { pig: one, clip: anim.wornBy(one).index, acting, seat }
        const print = hoofprintOf({ foot, at }, by, query)
        if (print !== null) groundMarks.lay(print)
      },
      // …whose time runs on the clock this restarts (0x48F4E5).
      nextTurn: () => groundMarks.nextTurn(),
      // A laid mine going into the ground puffs as it goes (0x437385).
      minePlanted: ({ at }) => effects.dark(at),
      // A projectile's skip sprays where it touched (0x437EA8)…
      skimmed: ({ at }) => effects.spray(at),
      // …and a pig that crosses the water's edge splashes. The splash is drawn on
      // the WATER LINE however deep it gets, because effect 0x0E snaps its own y
      // there (0x488c19).
      waterCrossed: ({ at }) => effects.splash(at),
      // A flying pig skipping off the water makes the same 0x0E (0x470f1d).
      pigSkipped: ({ at }) => effects.splash(at),
      doused: ({ at }) => effects.splash(at),
      // A driven hull crossing the water's edge (0x49DC49, lib/game/hullEngine.ts).
      hullSplashed: ({ at }) => effects.splash(at),
      // …and a crate landing in water, effect 0x0E at the contact point
      // (0x4664B5, lib/game/wokenCrates.ts).
      crateSplashed: ({ at }) => effects.splash(at),
      // A leaping fish falling back: effect 0x1F at its body's point
      // (0x439030..0x439058; lib/game/fishLeap.ts).
      fishLanded: ({ at }) => effects.fishSplash(at)
    })
  )

  /**
   * The crates, the map's SCRIPT and the collision world (lib/game/scenery.ts).
   * Field 14 is an opcode and the objects are the program: most of what CAMP
   * carries is not on its ground at the start, and each of them arrives when
   * the thing it waits on has been finished off.
   */
  const scenery = createScenery(
    objects,
    training,
    isProvingGround(world.map),
    () => game.currentPig,
    (id, fromY, lift) => airDrops.send(id, fromY, lift),
    (x, z) => query.height(x, z),
    random,
    bus.emit,
    // Asked only from inside a battle frame, so the battle is there by then.
    () => battle.sargeMute(),
    // The proving ground's own rule for a taken crate goes before a death match's.
    game.scoreGame === null || isProvingGround(world.map)
      ? null
      : () => returnsOn(game.handovers, game.playerCount, exeRand(random))
  )
  const obstacles = scenery.obstacles
  /** …and what the hooves do on the way: a footstep is a key-frame event on the
   * clip, so the cursor above is most of what it needs; the rest is the tile
   * under the pig and whose turn it is (lib/game/footsteps.ts). */
  const footsteps = createFootsteps(
    { pigs, anim, clips: world.clips, query, acting: () => game.currentPig, pose },
    bus.emit
  )
  /** One of the exe's `rand()`s, 0..0x7FFF, off the battle's own stream: what the
   * clips' events below roll. */
  const roll = (): number => Math.floor(random() * 0x8000)
  /** …and the heave, event 22 on the throw, the standing jump, the blade, the
   * heavy weapon's draw and more: a grunt, the fatigue, and on a cold map a
   * breath (lib/game/heave.ts). */
  const heave = createHeave({ pigs, anim, clips: world.clips, pose, cold: idleColdFor(mission), roll }, bus.emit)
  /** …and event 25 on the run cycle and four clips more: a winded pig pants,
   * its pitch rolled off the battle's stream (lib/game/panting.ts). */
  const panting = createPanting({ pigs, anim, clips: world.clips, roll }, bus.emit)
  /** …and every clip's own noises, events 16 and 20..66: the groans, sighs, shivers,
   * whimpers, brushes, scrapes, flaps and whoops, rolled off the battle's
   * stream (lib/game/clipNoises.ts). The whoop asks whether the dying pig is
   * watched and whether the game is over, both answered at the frame. */
  const clipNoises = createClipNoises(
    {
      pigs,
      anim,
      clips: world.clips,
      pose,
      cold: idleColdFor(mission),
      roll,
      ground: (x, z) => query.height(x, z),
      watchingDying: () => corpses.watching() !== null,
      ending: () => battle.situation().ending
    },
    bus.emit
  )
  /** …and the doorway's clip 7: its snort, its heave and its coin-flip fart,
   * one row a frame (lib/game/doorRows.ts). */
  const doorRows = createDoorRows(
    { pigs, anim, clips: world.clips, pose, cold: idleColdFor(mission), random },
    bus.emit
  )
  /** …and the draw clip's event 45, the weapon out of the holster
   * (lib/game/weaponDraw.ts). */
  const weaponDraw = createWeaponDraw({ pigs, anim, clips: world.clips }, bus.emit)
  /** Crates that come down under a canopy, because the script says they are
   * pickups and the placer drops those from 0xC00 up — the DESCENT is the
   * engine's, because the beat after a blow waits on it (lib/game/airDrop.ts). */
  const airDrops = createAirDrops(
    { groundOf: (id) => scenery.restingY(id), at: (id) => scenery.at(id) },
    bus.emit
  )
  // The heightfield's box test samples the exe's own whole ground (0x40E7FD).
  const crateGround: FlightGround = {
    height: setDownGround(cellsOf(query)),
    normal: (x, z) => query.normal(x, z),
    tileType: (x, z) => query.tileType(x, z)
  }
  /** The promotion points, turning and bobbing (lib/game/medalSpins.ts). */
  const medals = createMedalSpins(medalWorldOf({ scenery, airDrops, ground: crateGround }))
  /** …and every pickup a blast throws or a downed airship lets fall, with no
   * canopy: the engine's for the same reason, the waits holding on it
   * (lib/game/wokenCrates.ts). What it runs into is built further down and only
   * asked inside a step. */
  const crateWorld = crateWorldOf({
    scenery,
    airDrops,
    medals: () => medals,
    ground: crateGround,
    isWater: (x, z) => query.isWater(x, z),
    // The battle is built below, and nothing wakes before its first step.
    pigs: () => battle.pigsNearPieces(),
    everyone: pigs,
    mounts: () => indoors.all(),
    airship: () => ambient.view()?.id ?? null,
    metVehicle: (id, vehicle) => battle.vehicleMeetsPickup(vehicle, id),
    loose: () => woken.drawn(),
    computer: (pig) => played(pig),
    blow: (id) => blow(id),
    tossed: (id, pig) => tossed(id, walkHome.walking(pig)),
    rand: exeRand(random)
  })
  const wokenCrates = createWokenCrates(crateWorld, bus.emit)
  /** One goes up, whatever set it off (lib/game/pickupBlow.ts). What its blast catches is
   * built further down, and only asked inside a step. */
  const blow = (id: MapObject['id'], cause = BlowCause.Touch): void =>
    blowPickup(id, cause, {
      scenery,
      airDrops,
      wokenCrates: () => wokenCrates,
      bodyOf: crateWorld.bodyOf,
      blast: (model, at) =>
        blowCrate(
          model,
          at,
          { pigs, targets, present, training, fling, spin, sight, disguises, buildings, wake, loosen, pickups, cloud: gas.loose },
          bus.emit
        )
    })
  /** What the crates and the drums have left, and the drums alight
   * (lib/game/pickupDamage.ts). */
  const pickupDamage = createPickupDamage(
    {
      model: scenery.pickupModel,
      box(id) {
        const body = crateWorld.bodyOf(id)
        if (body === null) throw new Error(`the pickup ${id} is on the map and has no body`)
        return propBoxAt(body.at, body.half)
      },
      asleep() {
        const falling = new Set(airDrops.live().map((one) => one.id))
        return scenery.lying().flatMap(({ id }) => (falling.has(id) ? [] : [id]))
      },
      touched(id) {
        scenery.touched(id)
        if (!parachuting(id)) return
        const model = scenery.pickupModel(id)
        // A drum may catch and shake on its way down, which is a body awake's.
        if (model !== null && isDrum(model)) wokenCrates.wake(id)
        else airDrops.touched(id)
      },
      sinking: (id) => wokenCrates.live().some((one) => one.id === id && one.sinking > 0),
      waiting: (id) => scenery.heldAt(id) !== null,
      shift(id, to) {
        if (wokenCrates.shift(id, to)) return
        const body = scenery.bodyOf(id)
        if (body === null) throw new Error(`the pickup ${id} is on the map and has no body`)
        const at = { ...body.at, ...to }
        scenery.place({ ...body, at })
        bus.emit({ kind: 'crateStopped', id, at })
      },
      // One coming down is awake already.
      wake(id) {
        if (descending(id) === null) wokenCrates.wake(id)
      },
      blow,
      burnOut: (id) => blow(id, BlowCause.Fuse),
      spark: effects.spark,
      rand: exeRand(random)
    },
    bus.emit
  )
  const parachuting = (id: MapObject['id']): boolean => airDrops.live().some((one) => one.id === id && one.parachuting)
  /** A pig or a vehicle has touched this pickup: whether it was a drum under its parachute,
   * which is now tossed (lib/game/drumToss.ts). `home` is a pig's walking home. */
  const tossed = (id: MapObject['id'], home: boolean): boolean =>
    tossDrum(
      id,
      home,
      {
        model: scenery.pickupModel,
        parachuting,
        touched: scenery.touched,
        hit: pickupDamage.hit,
        wokenCrates: () => wokenCrates,
        bodyOf: crateWorld.bodyOf,
        rand: exeRand(random)
      },
      bus.emit
    )

  /**
   * The training ground's dummies — the other thing a blow can land on, and the
   * only one that is not a pig (lib/game/targets.ts).
   *
   * ONE list, shared by the blade and the barrel. Each of them splices a dummy
   * out when it goes down, so two lists meant a dummy shot dead was still
   * standing as far as the bayonet was concerned — killable a second time, and
   * its script step run twice.
   */
  const targets = targetsOf(objects)
  /**
   * …and which of them the MISSION is measured by — the dummies and the
   * shooting targets, not the trees and not the house (lib/game/endOfGame.ts).
   *
   * Taken off the map ONCE, every record it carries, including the ones its
   * script is still holding back: the exe's own test never looks at the placed
   * flag, which is the only reason a mission cannot end on its first frame.
   * What is left is whichever of them are still in the shared target list, which
   * the blade and the barrel splice as they go.
   */
  const missionIds = missionTargetIds(objects)
  const targetsLeft = (): number =>
    targets.reduce((left, one) => left + (missionIds.has(one.id) ? 1 : 0), 0)
  /** A dummy the script has not placed yet is not a target: the exe's own
   * strike tests `[obj+0x30]`, the placed flag, before it will hit one
   * (0x476319). */
  const present = (id: number): boolean => !scenery.absent(id)
  /** Who and what is out of the world while a shot of its own leaves it
   * (lib/game/launchHold.ts): nothing that moves meets it, and no blast. */
  const holds = createLaunchHolds()
  obstacles.passOver((id) => holds.passesMount(id))
  /**
   * …and the BUILDINGS a blast can break, beside them (lib/game/wreck.ts) — with
   * who sits out of a blast inside one. `indoors` and `battle` are built further
   * down and only asked inside a step, by which time both exist.
   */
  const buildings = createWrecks({
    objects,
    pigs: () => game.players.flatMap((player) => player.pigs),
    random,
    // …and the ground VEHICLES, their health and the two weapon paths into it
    // (lib/game/hullDamage.ts), where they now stand.
    hulls: createHulls({ objects, mounts: () => indoors.all() }, bus.emit),
    // …and the AMBIENT AIRSHIP, built further down and only asked inside a
    // step (lib/game/ambientAirships.ts).
    ambient: {
      standing: () => ambient.standing(),
      blasted: (one, amount) => ambient.blasted(one, amount)
    },
    // …or on a JETPACK's ride, out of the physics as well (0x47C877) and so out
    // of every blast's sweep (0x406A3F; lib/game/jetpack.ts, `rides`).
    // …or climbing in, whose IN arm takes the body out as its last write
    // (0x46A3F4, 0x46A0ED; lib/game/battle/bodies.ts).
    // …or its own shot still leaving (0x47A24B).
    inside: (pig) =>
      indoors.holdsBody(pig) || jetpack.rides(pig) || battle.climbingIn(pig) || holds.misses(pig),
    firing: (id) => holds.missesMount(id),
    mounts: () => indoors.all(),
    evict: (id) => indoors.remove(id),
    // …a dead one back on its feet first (lib/game/revival.ts), built below with
    // the corpses.
    revive: (pig) => revival.revive(pig),
    patches: parts.patches ?? SHIPPED_PATCHES,
    // Put out where the exe puts it, awake and free to fall: a throw with
    // nothing in it, from that spot (lib/game/battle/flight.ts).
    setDown: (pig, origin) => {
      const soles = { x: origin.x, y: origin.y + pig.body.footOffset, z: origin.z }
      pig.position = { ...soles }
      battle.fling(pig, { vx: 0, vy: 0, vz: 0 }, false, false, soles)
    }
  }, bus.emit)
  /** …and what water costs a TANK or a CARRY resting on it, every frame of
   * every hull (lib/game/hullWater.ts). */
  const hullWater = createHullWater({ hulls: buildings.hulls, mounts: () => indoors.all(), query })
  /** …and every ground hull's engine and turret motor, off the keys its drive
   * and its aim raised, and the splash at the water's edge (lib/game/hullEngine.ts). */
  const hullEngines = createHullEngines({ mounts: () => indoors.all(), query }, bus.emit)

  /** What a bayonet does when the fire key goes down, blade and all. */
  const swings = createStrikes(
    {
      pigs,
      targets,
      present,
      training,
      pose,
      clips: world.clips,
      // A swing throws what it hits, through the same seam the blast's toss
      // takes. `fling` is declared below and only ever called inside a step,
      // by which time `battle` exists.
      fling: (pig, velocity, ejected) => fling(pig, velocity, ejected),
      // …and gets a dead one up first, and has the camera follow it: both built
      // below, the same way.
      revive: (pig) => revival.revive(pig),
      camera: { open: () => blastCamera.open(), follow: (pig) => blastCamera.follow(pig) }
    },
    bus.emit
  )
  /** PICK POCKET, the healing hands' cone with the looser filter
   * (lib/game/pickpocket.ts). */
  const pockets = createPockets({ pigs, clips: world.clips, random }, bus.emit)
  /** …and HIDE: the disguise, the decoy and every way it is shed
   * (lib/game/hide.ts). */
  const hides = createHide(
    {
      pigs,
      objects,
      pickups: () => scenery.listed().map(({ at }) => at),
      clips: world.clips,
      claimId: () => scenery.claimId(),
      pose,
      random,
      training
    },
    bus.emit
  )
  /** …and what the rounds, the blasts and the droplets meet of a hidden pig
   * (lib/game/disguise.ts). */
  const disguises: Disguises = hides
  // **THE ENEMY'S SPIES START HIDDEN** — the exe's own Map::Load tail sweep
  // (0x47D790): every machine-side pig holding the skill takes the disguise
  // before the first turn.
  for (const [side, player] of game.players.entries()) {
    if (parts.computer === undefined || !parts.computer(side)) continue
    for (const one of player.pigs)
      if (startsHidden(one, true, game.startingInside.has(one.id))) hides.concealNow(one)
  }
  /**
   * Pigs a blast has THROWN (lib/game/tumble.ts) — and the seam that decides
   * whose state a throw lands on.
   *
   * The acting pig has one already and the battle drives it, so its impulse goes
   * there; `battle` is built further down and `fling` is only ever called from
   * inside a step, by which time it exists.
   */
  const tumbles = createTumbles(
    {
      query,
      pigs,
      obstacles,
      training,
      random,
      // A flight's touch on a mine tile sets it off (lib/game/mineContact.ts).
      // The mines are built below and a flight is only stepped inside a step,
      // by which time they exist.
      mines: { tread: (x, z, by) => mines.tread(x, z, by) },
      // …and what a flight makes of the crates and the pigs it meets is the battle's,
      // which knows whose flight each of them is on. Built further down, like `fling`.
      meets: (flyer, flight) => battle.meetInFlight(flyer, flight),
      // …and a MAD pig the flight throws out of a wall faces the throw
      // (0x46FC85..0x46FCAB): the madness, built below, answers.
      facesThrow: (pig) => madness.loose(pig)
    },
    bus.emit
  )
  /** …and what hides a body from a blast's two sight lines: the ground, the
   * collision world's live boxes, less the props that never cut one, and the
   * balls in the air or lying about (lib/game/blastSight.ts). The lobs and the
   * rounds are built below and a blast only goes off inside a step, by which
   * time they exist. A mount out of the physics is no hit the blast records, so it
   * cuts neither (0x406A3F). */
  const sightField = { live: () => obstacles.live().filter(({ id }) => !holds.missesMount(id)) }
  const sight = sightWorld(query, sightField, objects, () => [...grenades.spheres(), ...shots.spheres()])
  const fling = (pig: Pig, velocity: Velocity, ejected?: boolean, struck?: boolean): void =>
    battle.fling(pig, velocity, ejected, struck)
  /** …and the SPIN a blast gives a pig it throws (lib/game/spin.ts): its sign off
   * the battle's own stream, the spin onto whichever flight the throw started. */
  const spin: BlastWorld['spin'] = { coin: random, add: (pig, amount) => battle.spin(pig, amount) }
  /** …and what a blast's sweep does to a corpse still lying: wakes it
   * (lib/game/corpses.ts, `wake`). The corpses are built below and a blast only
   * goes off inside a step, by which time they exist. */
  const wake = (pig: Pig): boolean => corpses.wake(pig)
  /** …and the crates it throws (lib/game/sweptPickups.ts). */
  const pickups: BlastWorld['pickups'] = {
    swept: wokenCrates.swept,
    push: wokenCrates.push,
    struck: pickupDamage.struck
  }
  /** …and to a breakable something has loosened: knocks it loose
   * (lib/game/wokenPieces.ts, `wake`), built below as the corpses are. */
  const loosen: BlastWorld['loosen'] = (id) => woken.wake(id)
  /** Which side fields a pig: the index of the player whose squad it is in. */
  const sideOf = (pig: Pig): number => game.players.findIndex((player) => player.pigs.includes(pig))
  /** What becomes of a body once it is killed: the dying clip, the corpse
   * blast, the boots (lib/game/corpses.ts). After the tumbles, because a corpse
   * a blast threw finishes its flight before it finishes its death. */
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: (pig) => tumbles.has(pig),
      // …and the water's start stops the flight where it is, either kind. The
      // battle is built below and only stepped after it exists, so the late
      // binding is safe.
      still: (pig) => battle.still(pig),
      roll: random,
      seatedAt: (pig) => indoors.seatedAt(pig),
      acting: (pig) => pig === game.currentPig,
      sideOf,
      // The poison is built below, and only asked once a body's dying starts —
      // the same late binding as `still`.
      poisoned: (pig) => poison.poisoned(pig),
      // The corpse's bang is a REAL blast — the exe's own damage and range
      // (lib/game/corpses.ts carries the read). It goes through the same
      // `burst` a grenade does, so the falloff, the fling and the picture
      // are one path; nobody is credited with the kill, because the exe
      // credits nobody either.
      blast: (at, charge) => announceBurst(at, charge, bus.emit),
      sweep: (at, charge) =>
        sweepBurst(at, charge, { pigs, targets, present, training, fling, spin, sight, disguises, buildings, wake, loosen, pickups }, bus.emit),
      // …and the crates a land death spills (lib/game/deathSpill.ts) go on the
      // field the way every crate the battle makes does.
      handOut: (skill, amount, at, bearing) => scenery.handOut(skill, amount, at, bearing),
      // …and its BOOTS are a breakable prop like any the map placed, numbered
      // in the order the battle makes things and in the one target list the
      // barrel, the blade and the blast share (lib/game/targets.ts,
      // `bootsTarget`).
      leaveBoots: (at, heading) => {
        const id = scenery.claimId()
        targets.push(bootsTarget(id, at, heading + PIG_HEADING_OFFSET))
        return id
      },
      // …and its command is its marker's: the record it was built from
      // (`Game.recordOf`; the loader hangs the marker's command on the pig,
      // 0x4A62A7). A pig no map fielded carries none.
      runScript: (pig, fromY) => {
        const record = game.recordOf(pig.id)
        if (record === null) return
        scenery.advance(record, fromY)
      },
      // …and in a death match it comes back (lib/game/respawn.ts). The
      // respawn is built below, and nobody dies before the first step.
      scoreGame: game.scoreGame,
      // …the camera off it first of all (0x467228..0x46724A).
      respawn: (pig) => {
        battle.hitCamera.respawned(pig)
        respawns.respawn(pig)
      }
    },
    bus.emit
  )
  /** …and the dead pig a breaking building or a knock gets up again
   * (lib/game/revival.ts). `indoors` and the battle are built below, and only
   * asked once something breaks or strikes. */
  const revival = createRevival(
    {
      game,
      anim,
      corpses,
      still: (pig) => battle.still(pig),
      indoors: { clear: (pig) => indoors.clear(pig) }
    },
    bus.emit
  )
  /** What is already buried in the ground: the map's MINEFIELDS, which are a bit
   * in a tile rather than anything anybody put there (lib/game/mines.ts). Before
   * the guns and the grenades, because a bullet or a thrown thing sets one off
   * the same way a foot does. */
  const mines = createMines(
    {
      pigs,
      targets,
      present,
      query,
      training,
      random,
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      side: () => game.currentPlayer.pigs,
      // An anti-personnel mine's shells are lobs (lib/game/trippedMine.ts). The
      // lobs are built below, and a mine only bursts inside a step.
      drop: (skill, at, heading, aim, charge) => grenades.drop(skill, at, heading, aim, charge),
      camera: { planted: (mine) => shotCamera.planted(mine), refused: (mine) => shotCamera.refused(mine) }
    },
    bus.emit
  )
  /** The freeze's bit (lib/game/freeze.ts) — before the guns, because a
   * tranquilliser dart's round sets it as well as the canister's cloud. */
  const freeze = createFreeze(bus.emit, () => game.handovers, game.selectPig)
  /** …and the madness's timer (lib/game/madness.ts), which the canister's
   * cloud sets and its end releases. */
  const madness = createMadness(bus.emit)
  /** **A DEATH MATCH'S PIGS COME BACK** (lib/game/respawn.ts) at their side's
   * points, kept off the map's player markers as the map loads, or a generated
   * level's drop spots (lib/game/respawnPoints.ts). The picker's sweep meets the pigs on the
   * field that are bodies: neither removed nor inside anything. The poison is
   * built below, and asked only when a pig comes back. */
  const respawns = createRespawns(
    {
      game,
      anim,
      query,
      bodies: () => pigs().filter((pig) => !pig.gone && !indoors.holdsBody(pig)),
      outside: (pig) => indoors.clear(pig),
      poison: { cure: (pig) => poison.cure(pig) },
      freeze,
      rand: exeRand(random),
      strip: () => queueStrip(training, bus.emit)
    },
    parts.respawnStores ?? respawnStores(objects, game.playerCount)
  )
  /** The crates as a flying round meets them: a crate still coming down is
   * met where its descent has it, and told it was touched
   * (lib/game/bodyTouch.ts, `bodyMet`). */
  const crates: HurtCrates = {
    touching: (body, way) => crateTouching(body, scenery.remaining(), (id) => descending(id) ?? 0, way),
    standing: () => cratesStanding(scenery.remaining(), (id) => descending(id) ?? 0),
    touched: (id) => {
      airDrops.touched(id)
      // The contact slot's head, for any toucher (0x46651C, 0x466530).
      scenery.touched(id)
      wokenCrates.touched(id)
    },
    hurt: pickupDamage.hit
  }
  /** A pig under a canopy as a projectile in flight meets it
   * (lib/game/bodyTouch.ts): the drop-in's, or a let-go jetpack pilot's. Both
   * are built below and only asked once a projectile flies. Handed to
   * everything that flies but the jetpack's own pack, which is
   * senyaak/pigs-of-worldwar#776. */
  const canopies: Canopies = {
    touched: (pig) => dropIn.touched(pig) || jetpack.touched(pig)
  }
  /** What a round or a fire-rain droplet stopped in a vehicle's box hurts: the
   * ground hulls (lib/game/hullDamage.ts) and the ambient airship
   * (lib/game/ambientAirships.ts), which is built further down. */
  const hulls: Pick<Hulls, 'shot' | 'hurt'> = {
    shot: (id, skill) => {
      buildings.hulls.shot(id, skill)
      ambient.shot(id, skill)
    },
    hurt: (id, amount) => {
      buildings.hulls.hurt(id, amount)
      ambient.hurt(id, amount)
    }
  }
  /** What a GUN does: the flight, the substepping and every verdict about what
   * was hit (lib/game/bullets.ts). */
  const shots = createBullets(
    {
      pigs,
      targets,
      present,
      query,
      obstacles,
      crates,
      sight,
      mines,
      laid: () => mines.laid(),
      // …and a round that touches a fire-rain droplet goes off there
      // (lib/game/droplet.ts). The lobs are built below and only asked once a
      // round flies — the same late binding as the corpses' `still`.
      droplets: () => dropletBodies(grenades.all()),
      training,
      pose,
      random,
      disguises,
      freeze,
      canopies,
      holds,
      dead: revival,
      hulls,
      // …and one stopped in a building's hurts that (lib/game/wreck.ts).
      buildings,
      // A bullet shoves the body it hits (SHOT_SHOVE, lib/game/bullets.ts),
      // on top of the speed it has (`Knock`), through the same seam every
      // other throw takes — STRUCK, so the knockdown wears the exe's clip 39
      // from the impact itself, whatever the shove's size (the shotgun's 6
      // knocks a pig down as surely as 48).
      knock: {
        moving: (pig) => battle.motion(pig),
        fling: (pig, velocity) => fling(pig, velocity, false, true)
      },
      // A burst kicks and turns the pig that fires it (lib/game/battle/burst.ts):
      // the battle's, built below and only asked once one is fired.
      gunner: {
        line: (pig) => battle.gunner.line(pig),
        kick: (pig, units) => battle.gunner.kick(pig, units),
        turn: (pig, request, seconds) => battle.gunner.turn(pig, request, seconds)
      },
      // …and the 15 ROCKET's burst throws, spins, wakes and breaks as every
      // blast does (lib/game/rocket.ts).
      blast: { fling, spin, buildings, wake, loosen, pickups },
      made: (shot) => hangs.made(roundCarrier(shot)),
      // …and the camera: on the round as it leaves (lib/game/shotCamera.ts), and
      // on the pig it hits (lib/game/battle/hitCamera.ts).
      camera: {
        round: (shot) => shotCamera.round(shot),
        burstOver: (last) => shotCamera.burstOver(last),
        struck: (pig, skill, lying) => battle.hitCamera.struck(pig, skill, lying)
      }
    },
    bus.emit
  )
  /** The gas's bit on a pig, and the ten points a turn it costs — before the
   * grenades, because the canister's clouds are what set it. */
  const poison = createPoison({ training }, bus.emit)
  /**
   * Whether ANY status bit is up on a pig — what the exe's generic tests read
   * off `[pig+0x3A4]` as a whole: the sneeze of a pig hurt with one on
   * (0x467F2A), and the heals' gate, a deficit OR a status (0x467FE3, the ball
   * 0x4778DA), so a frozen pig at full health is healed and thawed all the
   * same (`weapons/gas.md` § FREEZE).
   */
  const afflicted = (pig: Pig): boolean => poison.poisoned(pig) || freeze.frozen(pig) || madness.mad(pig)
  /** …and the sneeze of a pig hurt with a bit on, the brushoff of one hurt
   * with none, rolled off the battle's stream like everything else. */
  const reaction = createReaction(
    {
      pigs,
      afflicted,
      inside: (pig) => indoors.inside(pig) !== null,
      roll: () => Math.floor(random() * 0x8000)
    },
    bus.emit
  )
  /** …and the flinch of a pig the acting pig comes near (lib/game/flinch.ts). */
  const flinch = createFlinch({ pigs, afflicted })
  /** …and the box round every projectile, which a pig cowers in until one
   * goes off (lib/game/cowerBox.ts). */
  const cowerBox = createCowerBox()
  /** …and the canister's stream itself (lib/game/gas.ts). */
  const gas = createGas(
    { pigs, buildings, training, poison, freeze, madness, pickups, behind: (shot) => hangs.behind(shot) },
    bus.emit
  )
  // An attack clears the gas's marks (0x46965E), whichever of these says it began, and
  // the pass a turn ends in clears them again (0x467ED8).
  const unmark = (): void => gas.unmark()
  bus.on(handling({ fired: unmark, whoosh: unmark, shot: unmark, turnBegan: unmark }))
  /** …and what a GRENADE does, which is a parabola rather than a line. */
  const grenades = createLobs(
    {
      pigs,
      targets,
      present,
      query,
      obstacles,
      training,
      pose,
      random,
      mines,
      gas,
      // A SUPER GRENADE bursts into a gun's rounds (lib/game/bulletFan.ts).
      bullets: shots,
      // …and a laid charge comes down on a crate as on any body (0x4384DF).
      crates,
      hangs: {
        made: (shot) => hangs.made(lobCarrier(shot)),
        landed: (shot) => hangs.landed(lobCarrier(shot))
      },
      canopies,
      holds,
      pigBody: (pig, lostCanopy) => battle.pigMetByLob(pig, lostCanopy),
      thing: (id) => battle.thingMetByLob(id),
      aloftMet: (body) => battle.pickupsMetByLob(body),
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      // The medicine ball's zero-amount cure gate: a pig at its ceiling is
      // healed anyway when a status is on it (lib/game/blast.ts, `mend`).
      afflicted,
      hulls,
      // A fire-rain droplet's touch throws a pig that is not in the air
      // already (lib/game/droplet.ts, `scorch`): lifted to `from` and thrown,
      // knocked down on the flying clip 38 (0x470C70).
      aloft: (pig) => battle.aloft(pig),
      toss: (pig, velocity, from) => {
        pig.position = { ...from }
        battle.fling(pig, velocity, true, false, from)
      },
      camera: { lob: (shot) => shotCamera.lob(shot) }
    },
    bus.emit
  )
  // …and every blast's one sweep shoves the lobs and the 15 ROCKET it reaches,
  // and sets none of them off (lib/game/shellShove.ts).
  bus.on(handling({ blasted: (sweep) => grenades.blasted(sweep) }))
  bus.on(handling({ blasted: (sweep) => shots.blasted(sweep) }))

  /** …and the camera a blast takes, mode 2 (lib/game/blastCamera.ts). The
   * battle, the walk home and the buildings are built below and only asked
   * once a step runs, so the late binding is safe. */
  const blastCamera = createBlastCamera({
    pigs,
    height: (x, z) => query.height(x, z),
    surface: (x, z) => query.surface(x, z),
    aloft: (pig) => inPhysics(pig),
    lastMove: (pig) => lastMoves.of(pig),
    motion: (pig) => battle.motion(pig),
    walkingHome: (pig) => walkHome.walking(pig),
    inside: (pig) => indoors.inside(pig) !== null,
    pressCut: () => battle.view().pressCut
  })
  /** …and SUICIDE, which is a blast rather than a projectile and so is built
   * with the blast's own world (lib/game/suicide.ts). */
  const sacrifice = createSacrifice(
    {
      pigs,
      targets,
      present,
      training,
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      clips: world.clips,
      camera: blastCamera
    },
    bus.emit
  )
  /** …and the MEDIC kit, which heals the pig that uses it — and cures it at
   * full health, the medicine ball's gate (lib/game/firstAid.ts). */
  const firstAid = createFirstAid(
    { clips: world.clips, afflicted },
    bus.emit
  )
  /** …and the HEALING HANDS: the cone, the nearest body in it and the points
   * back on — and, at full health, the cure when a status is on it, the same
   * gate (lib/game/healing.ts). */
  const heals = createHealing(
    { pigs, clips: world.clips, afflicted, seatedAt: (pig) => indoors.seatedAt(pig) },
    bus.emit
  )
  /** …and the ACE's SHOCKWAVE, a blast with no projectile like the suicide's,
   * whose burst sweeps the pig that set it off (lib/game/shockwave.ts). */
  const shockwave = createShockwave(
    {
      pigs,
      targets,
      present,
      training,
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      holds,
      clips: world.clips,
      camera: blastCamera
    },
    bus.emit
  )

  /** …and the HERO's AIR STRIKE and SPECIAL OPS: the airships in the air,
   * whose bombs go into the battle's lobs and whose pig the battle lets fall
   * (lib/game/airships.ts), and the call that sends a bomber
   * (lib/game/airStrike.ts). The battle is built below and only stepped after
   * it exists, so the late binding is safe. */
  /** …and the camera each one takes as it is sent, which hands on to mode 2
   * at its bomb's end (lib/game/strikeCamera.ts). */
  const strikeCamera = createStrikeCamera({ blast: blastCamera })
  /** …and the one on a charge still lying as the clock runs out, which hands on
   * to mode 2 the same way (lib/game/chargeCamera.ts). */
  const chargeCamera = createChargeCamera({ blast: blastCamera })
  /** …and the one on a shot that has left, which hands on to mode 2 the same
   * way where it goes off or sinks (lib/game/shotCamera.ts). */
  const shotCamera = createShotCamera({ blast: blastCamera, shooter: () => game.currentPig })
  bus.on(
    handling({
      // 16's and 34's fire arms hand it their missile (0x47ABE6, 0x47B0F5)…
      fired: ({ skill }) => {
        if (skill === SKILL.GUIDED_MISSILE || skill === HOMING_SKILL) shotCamera.missile()
      },
      // …and a MADNESS canister's end the last pig it caught.
      madLoose: ({ pig }) => {
        const held = pigs().find((one) => one.id === pig)
        if (held === undefined) console.warn(`engine: mad pig ${pig} is not on the list`)
        else shotCamera.maddened(held)
      }
    })
  )
  const airships = createAirships(
    {
      ceiling: query.peak,
      lobs: grenades,
      camera: strikeCamera,
      release: (pig, at, heading) => battle.airDrop(pig, at, heading),
      // …and whoever climbed to one drops from where it hangs as that one leaves.
      finished: (ship) => {
        const mount = flying.of(ship)
        if (mount !== null) buildings.finish({ id: mount.id, ...mountCentre(mount) })
      }
    },
    bus.emit
  )
  const airStrike = createAirStrike({ clips: world.clips, airships }, bus.emit)
  /** …and the airship nobody calls, droning (lib/game/ambientAirships.ts). */
  const ambient = createAmbientAirships(
    {
      ceiling: query.peak,
      networkGame: parts.networkGame ?? false,
      strikes: () => airships.all().length,
      random,
      // Its body is in the physics (0x499ECA): its box is one of the world's.
      boxes: obstacles,
      // …and its wreck arm, a blast like every other's and a crate the
      // scenery makes and lets fall (lib/game/ambientWreck.ts).
      wreck: (at) =>
        wreckAmbient(
          at,
          {
            pigs,
            targets,
            present,
            training,
            fling,
            spin,
            sight,
            disguises,
            buildings,
            wake,
            loosen,
            pickups,
            alive: () => scenery.alive(),
            rand: exeRand(random),
            fall: (skill, amount, from) => wokenCrates.drop(scenery.fallFrom(skill, amount, from))
          },
          bus.emit
        )
    },
    bus.emit
  )
  /** …and the animals: the map's two fish and their leap points, and the
   * birds, bees and butterflies START OF GAME sends in, on one machine
   * (lib/game/animalFlock.ts). What a bee goes to is read off the pigs and the
   * target list as they stand (lib/game/animalThings.ts). */
  const recordNames = new Map(objects.map((object) => [object.id, object.name]))
  const animals = createAnimalFlock(
    {
      ceiling: query.peak,
      training,
      cold: idleColdFor(mission),
      networkGame: parts.networkGame ?? false,
      fish: objects.filter((object) => isFishRecord(object.name)).map((object) => ({
        ...restingPlaceOf(object),
        yaw: Math.round((object.yaw * ANGLE_UNITS) / (2 * Math.PI)) & (ANGLE_UNITS - 1)
      })),
      ground: (x, z) => query.height(x, z),
      things: () =>
        thingsOf({
          pigs: game.players.flatMap((player) => player.pigs),
          targets,
          names: recordNames,
          recordOf: (pig) => game.recordOf(pig.id),
          waiting: (pig) => game.waiting(pig),
          acting: game.currentPig,
          computerInCampaign: (pig) =>
            game.playerCount === ONE_PLAYER && parts.computer !== undefined && parts.computer(sideOf(pig))
        }),
      birdWings: (parts.patches ?? SHIPPED_PATCHES).birdWings,
      random: seeded(animalSeedFor(parts.seed))
    },
    bus.emit
  )
  // A battle that opens on the pregame card starts them as the card closes
  // (lib/game/battle/pregame.ts).
  if (parts.pregame !== true) animals.start()

  /** Whether this pig is off the ground: in a flight of either kind — not in
   * the get-up after one — or under a canopy. */
  const offTheGround = (pig: Pig): boolean =>
    (pig === game.currentPig ? battle.aloft(pig) : tumbles.aloft(pig)) ||
    jetpack.holds(pig) ||
    dropIn.live().some((one) => one.pig === pig)
  /** …and its body stepped by the physics, which a jetpack's rider is out of
   * (0x47C877). */
  const inPhysics = (pig: Pig): boolean => offTheGround(pig) && !jetpack.rides(pig)
  /** How far each moved in its last step there (lib/game/lastMoves.ts). */
  const lastMoves = createLastMoves({ pigs, awake: inPhysics })
  /** …and who has come into the water or out of it (lib/game/waterCrossings.ts). */
  const waterCrossings = createWaterCrossings({ pigs, query, offTheGround, inside: (pig) => indoors.holdsBody(pig) }, bus.emit)
  /** Whether this pig's body is out of the physics: nothing coming down meets it. */
  const bodiless = (pig: Pig): boolean =>
    pig.gone ||
    pig.hidden ||
    game.waiting(pig) ||
    indoors.holdsBody(pig) ||
    jetpack.rides(pig) ||
    holds.passes(pig) ||
    corpses.playingOut(pig)
  /** Whether the machine plays this pig's side. */
  const played = (pig: Pig): boolean => parts.computer !== undefined && parts.computer(sideOf(pig))
  /** How far off its resting place a crate still coming down is, Y-down. */
  const descending = (id: number): number | null => {
    const descent = airDrops.live().find((one) => one.id === id)
    return descent === undefined ? null : descent.drop.y - descent.ground
  }
  /** What a pig under a canopy comes down on, and what becomes of it there —
   * the drop-in's and the jetpack's let-go pilot alike
   * (lib/game/canopyLanding.ts). Everything it asks after is built below and
   * asked only inside a step. */
  const canopy: CanopyWorld = {
    query,
    random,
    training,
    bodies: createCanopyBodies({
      objects: world.objects,
      obstacles,
      tossed: (id) => indoors.all().some((one) => one.id === id && one.flight !== null),
      pigs,
      out: bodiless,
      inTheAir: offTheGround,
      pickups: () => scenery.remaining(),
      drumsDown: () =>
        crateWorld.sweepable().filter(({ id }) => {
          const model = scenery.pickupModel(id)
          return model !== null && isDrum(model) && descending(id) !== null
        }),
      descending,
      projectiles: () => [...filed(), ...missiles(), ...tripped()],
      decoys: () => hides.decoys()
    }),
    passed(pig, id) {
      if (tossed(id, walkHome.walking(pig))) return
      // The crate's first touch since it was sent is handed over whatever the pig
      // carries (0x4665B1, 0x466690); one touched before is as one on the ground.
      const how = { descending: airDrops.touched(id), computer: played(pig) }
      if (scenery.metInPassing(pig, id, how)) airDrops.taken(id)
    },
    throwOff: (pig, velocity) => battle.fling(pig, velocity, true, false, pig.position)
  }
  /** …and the JETPACK, whose pack comes down as a blast of its own and whose
   * pilot is the battle's acting pig: thrown off the top, it takes the
   * battle's own flight from where the pack left it (lib/game/jetpack.ts). */
  const jetpack = createJetpack(
    {
      pigs,
      targets,
      present,
      training,
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      query,
      mines,
      knock: (pig) => battle.fling(pig, { vx: 0, vy: 0, vz: 0 }, false, false, pig.position),
      obstacles,
      crates,
      canopy,
      made: () => packCarrier(jetpack.state().pack).forEach((pack) => hangs.made(pack)),
      letGo: () => packCarrier(jetpack.state().pack).forEach((pack) => hangs.letGo(pack))
    },
    bus.emit
  )
  /** Every projectile a missile can touch but the two missiles themselves:
   * the bullets and the lobs, flying or lying, the jetpack's pack, and the
   * mines laid and lying still — none the water has put out, which is out of
   * the physics while it sinks (bit 0 of `[body+0x44]`, 0x437D57..0x437D60;
   * `weapons/projectile-contacts.md`). A laid mine is a projectile at rest,
   * filed on the grid, and the step pairs it with a missile in flight like any
   * two bodies (`movement/pairing.md`, 0x416B70: no type and no bit 1 tested).
   * Each is its own kind's collider where it is (lib/game/projectileBody.ts):
   * a gun's round turned to its flight, as every gun's row is (+0x26 is 1,
   * `weapons/fire/projectile-pose.md`); a laid mine its box of 64, seated
   * (`mineBox`). And which are on the awake list: all but the laid mines and
   * the charges stilled where they lie (`FiledProjectile`). */
  const filed = (): FiledProjectile[] => {
    const out: FiledProjectile[] = []
    for (const one of shots.live()) {
      if (one.sink !== null) continue
      const row = projectileOf(one.skill)
      if (row === null) console.warn(`engine: a round of skill ${one.skill} is not a gun's`)
      else {
        const axes = flightAxes({ x: one.vx, y: one.vy, z: one.vz }) ?? UNTURNED
        out.push({ moving: true, body: bodyOf(row.kind, one, axes) })
      }
    }
    for (const one of grenades.all()) {
      if (one.doused) continue
      const row = lobOf(one.skill)
      if (row === null) console.warn(`engine: a lob of skill ${one.skill} has no row`)
      else {
        const body = lobBody(one, row)
        out.push(one.resting && 'box' in body ? { moving: false, body } : { moving: true, body })
      }
    }
    const pack = jetpack.state().pack
    if (pack !== null && !pack.doused) {
      out.push({ moving: true, body: packBody(pack, { x: pack.vx, y: pack.vy, z: pack.vz }) })
    }
    for (const mine of mines.laid()) out.push({ moving: false, body: { box: mineBox(mine) } })
    return out
  }
  /** …their bodies alone: a missile asks no more of them. */
  const shells = (): ProjectileBody[] => filed().map(({ body }) => body)
  /** …the two missiles, while the water has not put them out… */
  const missiles = (): FiledProjectile[] => {
    const out: FiledProjectile[] = []
    const steered = guided.state().missile
    if (steered !== null && !steered.sinking) out.push({ moving: true, body: guidedBody(steered) })
    const seeking = homing.state().missile
    if (seeking !== null && !seeking.sinking) out.push({ moving: true, body: homingBody(seeking) })
    return out
  }
  /** …and the mines going off: stilled from the first step that seats one on
   * the ground to the end of its fuse (`weapons/tripped-mine.md`,
   * 0x437F82..0x438048). */
  const tripped = (): FiledProjectile[] =>
    mines
      .at()
      .filter(({ sink }) => sink === null)
      .map((mine) => ({ moving: mine.lands !== null, body: { box: mineBox(mine) } }))

  /** …and the GUIDED MISSILE, fired from beside the acting pig's hand and steered by
   * the battle's own walk keys (lib/game/guided.ts). It goes off on touching
   * any other projectile, the homing missile's included (0x438481) — not one
   * the water has put out, which is out of the physics while it sinks
   * (0x437D57..0x437D60). */
  const guided = createGuided(
    {
      pigs,
      targets,
      present,
      training,
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      query,
      obstacles,
      crates,
      canopies,
      holds,
      mines,
      random,
      pose,
      shells: () => {
        const other = homing.state().missile
        return other === null || other.sinking ? shells() : [...shells(), homingBody(other)]
      },
      made: () => guidedCarrier(guided.state().missile).forEach((one) => hangs.made(one))
    },
    bus.emit
  )
  /** …and the HOMING MISSILE, fired from the same place at the target 34's
   * targeting view placed (lib/game/homing.ts, lib/game/homingAim.ts). */
  const homing = createHoming(
    {
      pigs,
      targets,
      present,
      training,
      fling,
      spin,
      sight,
      disguises,
      buildings,
      wake,
      loosen,
      pickups,
      query,
      obstacles,
      crates,
      canopies,
      holds,
      mines,
      random,
      pose,
      shells: () => {
        const other = guided.state().missile
        return other === null || other.sinking ? shells() : [...shells(), guidedBody(other)]
      }
    },
    bus.emit
  )
  /** …and every blast's one sweep reaches the jetpack's pack and either missile
   * in flight, pushes it and sets it off — handed over at the step's end
   * (`step`), whatever made the blast (lib/game/flightSweeps.ts). */
  const flightSweeps = createFlightSweeps(bus, [jetpack, guided, homing])

  /** The level's opening, and every pig that comes in from off the field
   * after it. A map whose squad has no canopy stands on its markers instead:
   * nobody opens the level under one. */
  const dropIn = createDropIn(world.parachutes ? pigs() : [], canopy, bus.emit)

  /** What the water costs whoever stands in it (lib/game/drowning.ts). Its own
   * domain because it is nobody's turn in particular: the exe runs it over the
   * whole pig list, every frame, in every mode. */
  const drowning = createDrowning({ pigs, query, training, poison, players: game.playerCount }, bus.emit)

  /** The BUILDINGS on the map and who is standing in one — a shelter a pig can
   * jump into (lib/game/indoors.ts). */
  /** …and the airships in the air, whose doors the same scan offers
   * (lib/game/flyingMounts.ts). */
  const flying = createFlyingMounts(() => {
    const own = ambient.view()
    return own === null ? airships.all() : [...airships.all(), own]
  }, scenery.claimId)
  const indoors = createIndoors(world.objects, bus.emit, sideOf, flying.all)
  /** …and every BIG_GUN's and PILLBOX's motor, off the keys its turn and tilt
   * raised (lib/game/gunMotor.ts). */
  const gunMotors = createGunMotors({ mounts: () => indoors.all() }, bus.emit)
  // Every hull leans onto the ground it was placed on, as it is built
  // (lib/game/hullLean.ts).
  leanBuilt(indoors.all(), (x, z) => query.height(x, z))
  // …and then is set down on the ground under its probes, and its body in the
  // collision world with it, leaned as it now is (0x49E241, after the four
  // leans; lib/game/hullSetDown.ts, lib/game/obstacles.ts). Nobody is inside yet.
  // Its probes stand on the exe's own whole ground (0x49E529, 0x49E52E).
  const probed = setDownGround(cellsOf(query))
  for (const one of indoors.all()) {
    if (!leans(one)) continue
    indoors.driveTo(one, setDownInPlace(one, probed), [])
    obstacles.moveTo(one.id, colliderBox(one))
  }
  // …and the pigs that open the level already inside one, after the disguise
  // above, as the exe orders the two (0x4A6837, 0x4A6842; lib/game/startInside.ts).
  // What each stands on at its marker is what a door hands back.
  seatAtStart(pigs(), game.startingInside, indoors, (pig) =>
    createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
      y: pig.position.y,
      obstruction: obstacles
    })
  )

  /** Who is past the line, and on the way back (lib/game/walkHome.ts). Nobody's
   * turn in particular either: every pig, every frame, in every mode. */
  const walkHome = createWalkHome({
    pigs,
    query,
    obstacles,
    training,
    riding: (pig) => indoors.holdsBody(pig),
    outOfPhysics: (pig) => battle.outOfPhysics(pig),
    tumbles,
    wear: (pig, clip) => anim.setClip(pig, clip),
    worn: (pig) => anim.wornBy(pig).index,
    soaked: drowning.soaked,
    mad: (pig) => madness.mad(pig),
    asks: (pig) => madRun.asks(pig),
    emit: bus.emit
  })
  /** …and what a MAD pig does every frame: twitch, then run (lib/game/madRun.ts).
   * Every pig, every frame, in every mode, like the walk home. */
  const madRun = createMadRun({
    pigs,
    query,
    obstacles,
    madness,
    riding: (pig) => indoors.holdsBody(pig),
    outOfPhysics: (pig) => battle.outOfPhysics(pig),
    tumbles,
    random,
    pose,
    wear: (pig, clip) => anim.setClip(pig, clip),
    emit: bus.emit,
    homeLegs: (pig) => walkHome.legs(pig)
  })

  /** The sails, the pump arms and the radar dishes, turning where they stand
   * (lib/game/turningPieces.ts). */
  const turning = createTurningPieces({ targets, objects, obstacles, rand: exeRand(random) })

  /** …and the chimneys, smoking where they were placed (lib/game/chimneys.ts). */
  const chimneys = createChimneys({ targets, objects, effects, rand: exeRand(random) })

  /** The breakables knocked loose, on the ground and among the bodies a flying hull
   * meets (lib/game/wokenPieces.ts, lib/game/battle/toss.ts). */
  const woken = createWokenPieces(
    {
      targets,
      objects,
      obstacles,
      turned: turning.poseOf,
      ground: {
        height: setDownGround(cellsOf(query)),
        normal: (x, z) => query.normal(x, z),
        tileType: (x, z) => query.tileType(x, z)
      },
      crates: () => {
        const falling = new Set(airDrops.live().map((one) => one.id))
        return scenery.remaining().flatMap((one) => (falling.has(one.id) ? [] : [one.body]))
      },
      present,
      passing: () =>
        new Set([...indoors.all().filter((one) => one.flight !== null), ...wokenCrates.live()].map((one) => one.id)),
      buildings: () => new Set(indoors.all().flatMap((one) => (one.mount === 'building' ? [one.id] : []))),
      // The battle is built below, and nothing wakes before its first step.
      pigs: () => battle.pigsNearPieces(),
      nudgePickups: pickupDamage.nudged,
      dropPig: (id) => battle.dropPig(id),
      awakeBodies: () => battle.awakeBodies(),
      rand: exeRand(random)
    },
    bus.emit
  )
  // One a blow has broken brings down what stood on it; one that went by itself has
  // seen to that already.
  bus.on(
    handling({
      broke: ({ target, worn }) => {
        chimneys.broke(target)
        if (worn !== true) woken.broke(target)
      }
    })
  )

  // A building's health is kept in points (lib/game/wreck.ts), a ground
  // hull's in 128ths (lib/game/hullDamage.ts); the exe keeps both at `[+0x4C]`
  // in 128ths.
  const mountHealth = (id: Building['id']): number | null => {
    const building = buildings.standing.find((one) => one.id === id)
    if (building !== undefined) return Math.round(building.health * 128)
    const hull = buildings.hulls.standing().find((one) => one.hull.id === id)
    if (hull !== undefined) return hull.hull.health
    // An airship a pig climbed to: nothing ever hits a skills' one, so it is
    // whole (`objects/airship-hits.md`).
    const airship = flying.all().find((one) => one.id === id)
    return airship === undefined ? null : vehicleHealth(airship.kind)
  }

  /** …and what the scope's zoom ray meets (lib/game/scopeRay.ts): every body
   * on the map's object grid with a box or a sphere, out of the physics or
   * not, for 0x4082C0 asks neither (`weapons/fire/scope-zoom-limit.md` § The
   * cell's objects) — the collision world's boxes, the records whose
   * constructor takes the body out of the physics but leaves its box (the
   * flowers, the grass, the animals; lib/game/bodiless.ts), the crates as
   * they lie, every pig still in the world, and every projectile as
   * `shells` holds it, the null points among them, which the ray passes over.
   * The ambient airship's box is among the collision world's
   * (lib/game/ambientAirships.ts); the strike airship's is in no world of the
   * remake's. */
  const outOfPhysics = objects
    .filter((one) => isBodiless(one.name) && one.shape === SHAPE_BOX && one.box.y > 0)
    .map((one) => ({ box: orientedOf(boxOf(one)) }))
  const scopeWorld: ScopeWorld = {
    network: parts.networkGame ?? false,
    ground: cellsOf(query),
    bodies: () => [
      ...obstacles.live().map((box) => ({ box: orientedOf(box) })),
      ...outOfPhysics,
      ...scenery.remaining().map((crate) => ({ box: orientedOf(crate.body) })),
      ...pigs()
        .filter((pig) => !pig.gone)
        .map((pig) => ({ box: pigBox(pig) })),
      ...shells()
    ]
  }

  const battle = createBattle({
    game,
    pregame: parts.pregame ?? false,
    query,
    scenery,
    indoors,
    mountHealth,
    anim,
    clips: world.clips,
    shots,
    grenades,
    mines,
    poison,
    freeze,
    reaction,
    flinch,
    cowerBox,
    swings,
    heals,
    pockets,
    hides,
    sacrifice,
    firstAid,
    shockwave,
    airStrike,
    airships,
    ambient,
    animals,
    strikeCamera,
    chargeCamera,
    shotCamera,
    blastCamera,
    hullWater,
    buildings,
    hulls: buildings.hulls,
    jetpack,
    guided,
    homing,
    holds,
    tumbles,
    corpses,
    revival,
    effects,
    numbers,
    airDrops,
    wokenCrates,
    blowPickup: blow,
    tossDrum: (id) => void tossed(id, false),
    pickupDamage,
    dropIn,
    respawns,
    drowning,
    walkHome,
    madness,
    madRun,
    training,
    proving: isProvingGround(world.map),
    /** What ENDS the mission (lib/game/endOfGame.ts). */
    targetsLeft,
    targets,
    woken,
    onChanged,
    bus,
    random,
    leaveLines: seeded(leaveSeedFor(parts.seed)),
    network: parts.network ?? ONE_MACHINE,
    idleCold: idleColdFor(mission),
    afflicted,
    computer: parts.computer,
    brain: parts.brain,
    /**
     * The BRAIN's own random stream, and it is not the battle's.
     *
     * A brain that answers whenever it is done cannot draw from a shared
     * stream in a fixed order (lib/game/brainPort.ts argues it), so it gets
     * one seeded off the battle's own seed — same seed, same battle, and the
     * world's stream is no longer perturbed by how much the machine happened
     * to think.
     */
    brainSeed: brainSeedFor(parts.seed),
    // How well the machine thinks HERE: the campaign ramp's own dial
    // (lib/game/wits.ts).
    wits: witsFor(world.map),
    // …and the map's id, which sizes the computer's aim error
    // (lib/game/aimError.ts).
    mapId: aimMapId(world.map),
    patches: parts.patches ?? SHIPPED_PATCHES,
    scopeEye: createScopeEye(pose, (x, z) => query.height(x, z)),
    scopeWorld
  })

  /** Every projectile in the world, each with what names it across steps: the
   * rounds, the lobs (the strike airships' bombs among them), the two missiles,
   * the jetpack's pack, the mines laid and not yet bedded and the ones counting
   * down — each one an object of the exe's projectile class (vtable 0x4BC468;
   * `weapons/laid-mine-draw.md`, `weapons/tripped-mine.md`). */
  const inFlight = (): InFlight[] => {
    const out: InFlight[] = []
    for (const one of shots.live()) out.push({ key: one, x: one.x, y: one.y, z: one.z, sinking: one.sink !== null })
    // A mine keeps its lob's name from the air to the ground and back: coming to
    // rest, it is not gone.
    for (const one of grenades.all()) out.push({ key: `lob:${one.id}`, x: one.x, y: one.y, z: one.z, sinking: one.sink !== null })
    const missile = guided.state().missile
    if (missile !== null) out.push({ key: 'guided', x: missile.x, y: missile.y, z: missile.z, sinking: missile.sinking })
    const seeker = homing.state().missile
    if (seeker !== null) out.push({ key: 'homing', x: seeker.x, y: seeker.y, z: seeker.z, sinking: seeker.sinking })
    const pack = jetpack.state().pack
    if (pack !== null) out.push({ key: 'pack', x: pack.x, y: pack.y, z: pack.z, sinking: pack.doused })
    for (const one of mines.laid()) out.push({ key: `lob:${one.id}`, x: one.x, y: one.y, z: one.z, sinking: false })
    for (const one of mines.at()) out.push({ key: one, x: one.x, y: one.y, z: one.z, sinking: one.sink !== null })
    return out
  }

  /** …and the ones an effect can hang on (lib/game/carriers.ts). */
  const carriers = (): Carrier[] => [
    ...shots.live().map(roundCarrier),
    ...grenades.all().map(lobCarrier),
    ...guidedCarrier(guided.state().missile),
    ...homingCarrier(homing.state().missile),
    ...packCarrier(jetpack.state().pack)
  ]

  /** One STEP of the rules: the frame's own order of events first — it reads
   * the lists below to decide what the turn is still waiting on — and then
   * everything running burns down by the same amount. */
  const step = (): void => {
    // The exe has crashed: the picture stays on the frame it was making
    // (`library/exception-filter.md` § What the player sees).
    if (battle.faulted()) return
    groundMarks.advance(STEP_SECONDS)
    // Every pig's smoke first of all: its block stands in the pig's update ahead of
    // the madness (0x46CC0C, 0x46D1FA) and of the clip's events (after 0x46DCE4), so
    // its rolls and its puff come before theirs (lib/game/hurtSmoke.ts).
    hurtSmoke.update(STEP_SECONDS)
    battle.update(STEP_SECONDS)
    // The splash of whoever's feet that took over the water's edge: in the pig's own
    // update (0x46BC87..0x46BF2A). One a flight brought down after the last look
    // splashes here too.
    waterCrossings.update()
    // A frame whose beat dressed nobody has the flinch cleared (lib/game/flinch.ts).
    flinch.settle()
    // A pig inside a building or a vehicle plays an attack's clip and no other: its
    // arm of the update moves the cursor only in an attack (0x46E112, 0x46E12E;
    // `objects/inside-update.md`), a door's clip among them. Those are the clips
    // played once; anything else it wears stands still, with no step and no noise.
    for (const pig of pigs()) if (indoors.holdsBody(pig) && !anim.animating(pig)) anim.hold(pig)
    anim.update(STEP_SECONDS)
    // Straight after the clips, because it reads their cursors: the hooves
    // that landed during the step just taken (lib/game/footsteps.ts).
    footsteps.update()
    heave.update()
    panting.update()
    clipNoises.update()
    doorRows.update()
    weaponDraw.update()
    // The world's first step lights the chimneys (lib/game/chimneys.ts).
    chimneys.update()
    // The effects that are up by now are owed this step's frame, and take it below,
    // once every projectile has moved: what hangs on one stands behind it in the exe's
    // list and is put where it now is (0x48A62D, lib/game/projectileEffects.ts). What a
    // projectile's burst raises on the way waits a step.
    effects.owe(STEP_SECONDS)
    // What moves meets no body whose own shot is still leaving (lib/game/launchHold.ts).
    holds.begin(STEP_SECONDS)
    shots.update(STEP_SECONDS)
    grenades.update(STEP_SECONDS)
    // …and the jetpack's pack and pilot, which the battle reads back next
    // step (lib/game/battle/ride.ts).
    jetpack.update(STEP_SECONDS)
    // …and the guided missile, on the keys the battle handed it above.
    guided.update(STEP_SECONDS)
    // …and the homing missile, on its own.
    homing.update(STEP_SECONDS)
    // …and every strike airship, whose bombs join the lobs for the next step.
    airships.update(STEP_SECONDS)
    // …and the battle's own, beside them, and every crate thrown or let fall
    // (lib/game/wokenCrates.ts).
    ambient.update(STEP_SECONDS)
    wokenCrates.update(STEP_SECONDS)
    // …and every promotion point turns and bobs (lib/game/medalSpins.ts).
    medals.update(STEP_SECONDS)
    // …and what a blast took off each and the fuses of the drums alight, once the bodies
    // have moved (lib/game/pickupDamage.ts).
    pickupDamage.update(STEP_SECONDS)
    // …and the animals, a whole exe frame at a time (lib/game/animalFlock.ts).
    animals.update(STEP_SECONDS)
    // …and the camera on the bomb it follows, which takes its droplet or its
    // burst once it is gone.
    strikeCamera.update(grenades)
    // …and on the charge, once that is over.
    chargeCamera.update(grenades)
    mines.update(STEP_SECONDS)
    // …and on the shot, once that is over, or the mine it left.
    shotCamera.update({
      rounds: shots,
      lobs: grenades,
      mines,
      missile: () => guided.state().missile !== null || homing.state().missile !== null
    })
    hangs.update(carriers())
    effects.walk()
    // …and the tail of every projectile's update: the box round it, cleared
    // first if one has gone off (lib/game/cowerBox.ts).
    cowerBox.update(inFlight(), pigs(), game.currentPig)
    // …and every TANK and CARRY on water loses its point a frame, at the end of
    // the hull's own update, after this step's drive (lib/game/hullWater.ts)…
    // …the drive wrapper's sound before its water routine (0x49DF16): every
    // ground hull's engine and turret motor (lib/game/hullEngine.ts)…
    hullEngines.update(STEP_SECONDS)
    hullWater.update(STEP_SECONDS)
    // …and every turning gun's motor, off the keys this step's turn and tilt
    // raised: the building's own update, which reads them and clears them
    // (lib/game/gunMotor.ts).
    gunMotors.update(STEP_SECONDS)
    // …and every hull this step's blows left with nothing goes, on its own next
    // update: its pigs out, and its own blast after them (lib/game/hullWreck.ts).
    // Water's last point goes in the same update (0x49ABB9 follows 0x49C430).
    // Before the tumbles, so the pigs it throws fly on this step.
    wreckHulls({ pigs, targets, present, training, fling, spin, sight, disguises, buildings, wake, loosen, pickups }, bus.emit)
    // …and every building its rounds left with nothing, the same way
    // (lib/game/buildingWreck.ts).
    wreckBuildings({ pigs, targets, present, training, fling, spin, sight, disguises, buildings, wake, loosen, pickups }, bus.emit)
    // …and every pig a blast threw, which is a flight of its own for each of them
    // (lib/game/tumble.ts). After the mines, because a mine going off this step is
    // what launched them.
    tumbles.update(STEP_SECONDS)
    // …and every machine that turns where it stands, and every breakable knocked
    // loose, by the same world step.
    turning.update(STEP_SECONDS)
    woken.update(STEP_SECONDS)
    // The deaths playing out — after the tumbles, so a thrown corpse lands
    // before it goes off (lib/game/corpses.ts).
    corpses.update(STEP_SECONDS)
    airDrops.update(STEP_SECONDS)
    // …which a pig or a vehicle in its way ends (lib/game/fallingCrates.ts).
    meetFallingCrates(airDrops, crateWorld)
    // …and every crate or medal an arrival made counts its fifty frames, its
    // own update's, in every mode: one that reaches 0 is switched on and starts
    // down under its canopy (0x464B85..0x464BA4, lib/game/crateCountdown.ts).
    scenery.countDown(STEP_SECONDS)
    // …and how far every pig off the ground has come in it.
    lastMoves.update(STEP_SECONDS)
    // …and last, this step's blasts reach the pack and the missiles, every
    // projectile's frame taken: they go off in their next one.
    flightSweeps.deliver()
    // …and the shooters' counts go down, everything having moved (0x46D17F).
    holds.end()
    groundMarks.walk()
    // …and last of all the sights sway, every roll of the step made
    // (lib/game/battle/swaySights.ts).
    battle.sway(STEP_SECONDS)
  }

  /** Real time that has arrived and not been stepped yet. */
  let carry = 0
  /** How many steps have run. The number a lockstep peer agrees on. */
  let stepped = 0

  /** The guided missile as it is drawn: a flight like any other, whose
   * velocity — the one its latest frame moved it by, which its nose is turned
   * to — goes over in units a SECOND as a bullet's does, whose heading is its
   * own yaw's, the way its velocity is set along it, and whose fuse is what is
   * left of its flight (lib/game/guided.ts). One the water has put out keeps
   * the nose and the heading it had — its velocity is zeroed, its pose no
   * longer turned (lib/game/waterSink.ts) — and its fuse travels as −1, as
   * every doused flight's does (`flightOf`). */
  const missileOf = (one: GuidedState['missile']): GuidedShot | null => {
    if (one === null) return null
    const yaw = (one.yaw * 2 * Math.PI) / ANGLE_UNITS
    return {
      id: 0,
      skill: SKILL.GUIDED_MISSILE,
      fuse: one.sinking ? -1 : Math.max(0, one.fuse - one.timer) * FRAME_SECONDS,
      x: one.x,
      y: one.y,
      z: one.z,
      vx: fromExeSpeed(one.mx),
      vy: fromExeSpeed(one.my),
      vz: fromExeSpeed(one.mz),
      // Its velocity's (vx, vz) is (cos, sin) of the yaw times a length its
      // pitch never makes nought (lib/game/guided.ts `aim`, `pitchBy`).
      heading: Math.atan2(Math.cos(yaw), Math.sin(yaw)),
      sinking: one.sinking,
      alpha: one.alpha
    }
  }

  const flightOf = (one: {
    id: number
    skill: number
    x: number
    y: number
    z: number
    vx: number
    vy: number
    vz: number
    fuse?: number
    sink: Sink | null
  }): FlightShot => ({
    id: one.id,
    skill: one.skill,
    // A bullet has no fuse, a rocket's is infinite, and a DOUSED one has
    // stopped — nothing steps it but the sink (lib/game/waterSink.ts). All three
    // travel as −1, so nothing downstream has to know which it was
    // (lib/game/snapshot.ts).
    fuse:
      one.fuse !== undefined && Number.isFinite(one.fuse) && one.sink === null ? one.fuse : -1,
    x: one.x,
    y: one.y,
    z: one.z,
    vx: one.vx,
    vy: one.vy,
    vz: one.vz,
    sinking: one.sink !== null,
    alpha: sinkAlpha(one.sink)
  })

  /** …and a lob's, with the pose its model wears now (lib/game/projectilePose.ts). */
  const lobShotOf = (one: Lobbed): LobShot => ({ ...flightOf(one), pose: lobPose(one) })

  /** The hinge of the barrel a pig sits behind, or null while it sits behind
   * none (lib/game/barrel.ts, `barrelHinge`) — the barrel cam's anchor. */
  const hingeOf = (pig: Pig): Point | null => {
    const housing = indoors.inside(pig)
    return housing === null ? null : mountHinge(housing)
  }

  const housingOf = (pig: Pig): PigShot['housing'] => {
    // One dead in a mount is not drawn and is in no mount: no plate
    // (0x459B92..0x459BA1).
    if (isDead(pig) && indoors.holdsBody(pig)) return { health: null, first: false }
    const mount = indoors.inside(pig)
    if (mount === null) return null
    const first = indoors.aboard(mount.id)[0] === pig.id
    return { health: mountHealth(mount.id), first }
  }

  const pigShotOf = (pig: Pig): PigShot => {
    const worn = anim.wornBy(pig)
    const over = anim.overlayOf(pig)
    return {
      id: pig.id,
      name: pig.name,
      health: pig.health,
      dead: isDead(pig),
      x: pig.position.x,
      y: pig.position.y,
      z: pig.position.z,
      heading: pig.heading,
      holding: pig.holding,
      clip: worn.index,
      clipOnce: worn.once,
      clipElapsed: worn.elapsed,
      clipRevision: worn.revision,
      overlay: over.index,
      overlayPhase: over.phase,
      underCanopy: dropIn.underCanopy(pig),
      canopyDrawn: dropIn.canopyDrawn(pig),
      sheltered: indoors.holdsBody(pig),
      housing: housingOf(pig),
      seat: indoors.inside(pig) === null ? null : indoors.seatedAt(pig),
      hidden: pig.hidden,
      aboard: airships.carrying(pig),
      poisoned: poison.poisoned(pig),
      mad: madness.mad(pig),
      arriving: dropIn.live().some((one) => one.pig === pig)
    }
  }

  return {
    update(delta, beforeStep, stop) {
      battle.frameBegins()
      carry += delta
      let steps = 0
      while (carry >= STEP_SECONDS && steps < MAX_CATCHUP) {
        beforeStep?.()
        step()
        stepped++
        carry -= STEP_SECONDS
        steps++
        if (stop?.() === true) {
          carry = 0
          break
        }
      }
      // Whatever is left after the cap is time the battle will never run.
      if (carry >= STEP_SECONDS) carry = 0
      return steps
    },
    advance(steps, beforeStep, stop) {
      battle.frameBegins()
      let ran = 0
      while (ran < steps) {
        beforeStep?.()
        step()
        stepped++
        ran++
        if (stop?.() === true) break
      }
      return ran
    },
    alpha: () => carry / STEP_SECONDS,
    snapshot() {
      const view = battle.view()
      const chargeCut = chargeCamera.cut()
      return {
        step: stepped,
        turn: game.turn,
        player: game.currentPlayer.name,
        timeLeft: game.timeLeft,
        clockTick: view.clockTick === null ? null : { ...view.clockTick },
        starting: game.starting,
        over: game.over,
        acting: game.currentPig.id,
        pigs: pigs().map(pigShotOf),
        loco: view.loco,
        aimAngle: view.aimAngle,
        scoped: view.scoped,
        sighting: view.sighting,
        hinge: hingeOf(game.currentPig),
        carried: view.carried,
        barrel: view.barrel,
        hiddenBarrel: view.hiddenBarrel,
        magnify: view.magnify,
        eye: view.eye === null ? null : { ...view.eye },
        readying: view.readying,
        driving: view.driving,
        firing: view.firing,
        aftermath: view.aftermath,
        // A copy, like everything else here: the ending is a live object in the
        // battle and a snapshot is data (lib/game/endOfGame.ts).
        ending: view.ending === null ? null : { ...view.ending },
        visited: view.visited,
        sergeant: view.sergeant,
        clock: view.clock,
        turnClock: view.turnClock,
        swinging: swings.running(),
        pressing: view.pressing,
        pressCut: view.pressCut === null ? null : { eye: { ...view.pressCut.eye }, look: { ...view.pressCut.look } },
        target: view.target === null ? null : { ...view.target, camera: { ...view.target.camera } },
        dropping: battle.situation().dropping,
        bullets: shots.live().map(flightOf),
        lobs: grenades.all().map(lobShotOf),
        shot: shotCamera.view(),
        missile: missileOf(guided.state().missile),
        handRow: view.handRow,
        pregame: view.pregame,
        homing: homingShot(homing.state().missile),
        jetpack: jetpack.state(),
        airships: [...airships.all()],
        ambient: ambient.view(),
        animals: animals.view(),
        strike: strikeShot(strikeCamera.view()),
        charge: chargeCamera.view(),
        chargeCut: chargeCut === null ? null : { eye: { ...chargeCut.eye }, look: { ...chargeCut.look } },
        blast: blastCamera.pose(),
        crates: airDrops.live().map((one): DescentShot => ({ id: one.id, y: one.drop.y })),
        decoys: hides.decoys().map((one) => ({ ...one })),
        mounts: indoors.all().map((one) => ({
          id: one.id,
          ...mountCentre(one),
          turn: one.box.turn,
          tilt: one.tilt,
          pitch: one.lean.pitch,
          roll: one.lean.roll
        })),
        turning: [...turning.drawn(), ...medals.drawn()],
        loose: [...woken.drawn(), ...wokenCrates.drawn()],
        effects: [...effects.all()],
        groundMarks: groundMarks.all(),
        marks: projectileMarks(grenades.all(), mines.laid(), mines.at())
      }
    },
    battle,
    query,
    scenery,
    obstacles,
    indoors,
    anim,
    pose: bones,
    targets,
    targetsLeft,
    woken,
    shots,
    grenades,
    mines,
    poison,
    freeze,
    madness,
    pockets,
    hides,
    jetpack,
    guided,
    homing,
    airships,
    ambient,
    animals,
    tumbles,
    walkHome,
    corpses,
    effects,
    hurtSmoke,
    numbers,
    airDrops,
    wokenCrates,
    dropIn,
    swings,
    heals,
    training
  }
}
