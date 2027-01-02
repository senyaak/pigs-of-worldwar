// The battle itself: the order of events in one frame.
//
// Everything that decides what happens — the turn clock, the drop-in, the beat
// after a blow, the fire button, the gauge, the shot's fuse, the walk, the aim,
// the zoom and the stick down the sights — and nothing that shows it. This was the body of
// `three/battle.ts`, which meant the game could not be stepped without a scene
// graph to step it in.
//
// The renderer's half is now a READER: once the frame has run it asks `view()`
// where the pig is, what it is aiming along, how far the sniper has zoomed and
// what the camera should be looking at, and draws that. Only four things cannot
// be read back and so are announced (`BattlePresenter`).
//
// Game space (Y-down) throughout.
//
// The frame's phases each have a module under `battle/`, sharing one core
// (`battle/core.ts`) and one state (`battle/state.ts`); this file is their
// ORDER, and the battle's face to the rest of the game.

import type { MapObject } from '../formats/pog'
import type { Aftermath } from './aftermath'
import type { AirDrops } from './airDrop'
import type { WokenCrates } from './wokenCrates'
import type { PickupDamage } from './pickupDamage'
import type { Anim } from './anim'
import { aftermathBeat } from './battle/aftermathBeat'
import { arrivalsFall } from './battle/arrival'
import { ambientGate } from './battle/ambientGate'
import { animalGate } from './battle/animalGate'
import { ArmsPose } from './battle/armsPose'
import { tickBeat } from './battle/clockTick'
import type { ClockTickView } from './battle/clockTick'
import type { Bearing } from './barrel'
import { giveCameraBack } from './battle/cameraBack'
import { createHitCamera } from './battle/hitCamera'
import type { HitCamera } from './battle/hitCamera'
import { createCore } from './battle/core'
import { answerAction, drawAgain } from './battle/actionKey'
import type { ActionPress } from './battle/actionKey'
import { createGunner } from './battle/burst'
import { doorBeat, doorThroughBlow } from './battle/doors'
import { dressActing, dressBystanders, startingBeat } from './battle/dress'
import { drivePig } from './battle/driving'
import { menuBeat, tellMenu } from './battle/menuGate'
import { endingBeat } from './battle/ending'
import { fireButton, refuseCharge } from './battle/firing'
import { menuFire } from './battle/menuFire'
import type { PressCut } from './pressCamera'
import { pressTicks } from './pressView'
import { airDrop, answerContact, fling, motionOf, spin, still, wallAtTurnStart } from './battle/flight'
import { climbingIn, outOfPhysics } from './battle/bodies'
import { doorAfterBlow } from './battle/doorCut'
import { tiltBarrel } from './battle/gun'
import { arrivalBeat, focus, handOver, openingDrop } from './battle/handover'
import { raiseOpeningWait } from './battle/openingWait'
import { startBattle } from './battle/opening'
import { pregameBeat, takePregamePass } from './battle/pregame'
import { worldBeat } from './battle/worldBeat'
import { raiseStepCount } from './sidestep'
import { missedTurnBeat, offerMissedTurnKey } from './battle/missedTurn'
import { offerSelection, selectionBeat } from './battle/selection'
import { pigMetByLob } from './battle/lobbedPig'
import { pickupsMetByLob, thingMetByLob } from './battle/lobbedThing'
import { vehicleMeetsPickup } from './battle/hullCrates'
import { dropPig, pigsNearPieces } from './battle/loosePigs'
import { meetCrates } from './battle/crateMeeting'
import { meetPigs } from './battle/pigMeeting'
import { awakeCount } from './battle/awake'
import { hurtWatchBeat, offerHurtWatchKey } from './battle/hurtWatch'
import { advanceHands } from './battle/hands'
import { rideBeat } from './battle/ride'
import { steerCanopy, steerMissile } from './battle/steer'
import { swaySights } from './battle/swaySights'
import { aimHoming } from './battle/target'
import { listen } from './battle/listeners'
import { machineStep } from './battle/machine'
import { sargeBeat } from './battle/sargeBeat'
import { clockLine } from './battle/sargeMultiplayer'
import { sargeMute, sargeUp } from './battle/sargeVoice'
import { clockBeat, plantAfterShot, spentBeat, walkAwayBeat } from './battle/turnEnd'
import { newTurnBeat } from './battle/turnPass'
import { offerTurnStart } from './battle/turnStart'
import { wadeBeat } from './battle/wade'
import { settleBeat } from './battle/settleBeat'
import { departSide, handleLeavers } from './battle/departure'
import { situationOf, viewOf } from './battle/view'
import type { BrainPort } from './brainPort'
import type { Patches } from './patches'
import type { LeavePort } from './network/netBattle'
import type { Bullets, Gunner } from './bullets'
import type { ClipTiming } from './clips'
import type { Corpses } from './corpses'
import type { Revival } from './revival'
import type { DamageNumbers } from './damage'
import type { DropIn } from './dropIn'
import type { Respawns } from './respawn'
import type { Drowning } from './drowning'
import type { EffectField } from './effectField'
import type { EndOfGame } from './endOfGame'
import type { BattleBus, Emit, PigId } from './events'
import type { Game, Pig } from './game'
import type { ScoreboardTally } from './scoreboard'
import type { SelectionInput } from './selectPig'
import type { Heals } from './healing'
import type { Hides } from './hide'
import type { Building, Indoors } from './indoors'
import type { Pickup } from './pickups'
import type { Jetpack } from './jetpack'
import type { Held } from './launchHold'
import type { Guided } from './guided'
import type { Homing } from './homing'
import type { AirStrike } from './airStrike'
import type { Airships } from './airships'
import type { AmbientAirships } from './ambientAirships'
import type { AnimalFlock } from './animalFlock'
import type { ChargeCamera } from './chargeCamera'
import type { ShotCamera } from './shotCamera'
import { StrikeLook } from './strikeCamera'
import type { StrikeCamera } from './strikeCamera'
import type { Throw } from './cameraShake'
import type { BlastCamera } from './blastCamera'
import type { HandRow } from './handRow'
import type { Hulls } from './hullDamage'
import type { HullWater } from './hullWater'
import type { Wrecks } from './wreck'
import type { TargetPose } from './homingAim'
import type { Lobs } from './lobs'
import type { PigBody } from './lobPig'
import type { PickupMet, ThingBody } from './lobThing'
import type { ProjectileBody } from './projectileBody'
import type { Obstacle } from './obstacles'
import { createLocomotion } from './locomotion'
import type { LocomotionState } from './locomotion'
import type { Mines } from './mines'
import type { Point } from './pose'
import type { PregameInput, PregameItem } from './pregameCard'
import type { Visited } from './passCamera'
import type { Pockets } from './pickpocket'
import type { Poison } from './poison'
import type { Freeze } from './freeze'
import type { Madness } from './madness'
import type { MadRun } from './madRun'
import type { Reaction } from './reaction'
import type { CowerBox } from './cowerBox'
import type { Flinch } from './flinch'
import type { Random } from './random'
import type { Scenery } from './scenery'
import { bleedOut, isDead } from './health'
import type { Firing } from './shot'
import type { Strikes } from './strikes'
import { passStick } from './stick'
import type { StickBytes } from './stick'
import type { Intent } from './controls'
import type { Sacrifice } from './suicide'
import type { FirstAid } from './firstAid'
import type { Shockwave } from './shockwave'
import type { TerrainQuery } from './terrain'
import type { Target } from './targets'
import type { PigNear, WokenPieces } from './wokenPieces'
import type { ScopeEye } from './scopeEye'
import type { ScopeWorld } from './scopeRay'
import type { Tumbles, Velocity } from './tumble'
import type { Spin } from './spin'
import type { WalkHome } from './walkHome'
import { weaponOf } from './weapons'

/** Everything the battle drives. Each of these is the engine's too; they are
 * passed in because the scene builds them alongside the art that shows them. */
export interface BattleParts {
  game: Game
  query: TerrainQuery
  scenery: Scenery
  /** The BUILDINGS on the map and who is standing in one (lib/game/indoors.ts). */
  indoors: Indoors
  /** A building's or a ground vehicle's health `[+0x4C]`, in 128ths, or null for
   * a mount with none kept (lib/game/wreck.ts, lib/game/hullDamage.ts): what the
   * computer prices a mount by (lib/game/battle/machineFacts.ts). */
  mountHealth: (id: Building['id']) => number | null
  anim: Anim
  clips: ClipTiming[]
  shots: Bullets
  grenades: Lobs
  /** What is buried in the ground, and what has been trodden on
   * (lib/game/mines.ts). */
  mines: Mines
  swings: Strikes
  /** The healing hands, when a pig of the medic careers holds them
   * (lib/game/healing.ts). */
  heals: Heals
  /** …and the espionage careers' theft (lib/game/pickpocket.ts). */
  pockets: Pockets
  /** …and their disguise (lib/game/hide.ts). */
  hides: Hides
  /** …and the last resort the engineer and sniper careers carry
   * (lib/game/suicide.ts). */
  sacrifice: Sacrifice
  /** …and the first-aid kit the hero careers carry (lib/game/firstAid.ts). */
  firstAid: FirstAid
  /** …and the ACE's shockwave (lib/game/shockwave.ts). */
  shockwave: Shockwave
  /** …and the ride the commando careers carry (lib/game/jetpack.ts). */
  jetpack: Jetpack
  /** …and the missile the player flies (lib/game/guided.ts). */
  guided: Guided
  /** …and who is out of the world while its shot leaves (lib/game/launchHold.ts). */
  holds: Held
  /** …and the one that flies itself to a placed target (lib/game/homing.ts). */
  homing: Homing
  /** …and the HERO's air strike: the call (lib/game/airStrike.ts) and the
   * airships it sends (lib/game/airships.ts). */
  airStrike: AirStrike
  airships: Airships
  /** …and the one the battle sends by itself (lib/game/ambientAirships.ts). */
  ambient: AmbientAirships
  /** …and the animals, whose fish leap only in some modes
   * (lib/game/animalFlock.ts, lib/game/battle/animalGate.ts). */
  animals: AnimalFlock
  /** …and the camera they take (lib/game/strikeCamera.ts). */
  strikeCamera: StrikeCamera
  /** …and the one a charge still lying takes as the clock runs out
   * (lib/game/chargeCamera.ts). */
  chargeCamera: ChargeCamera
  /** …and the camera on a shot that has left, and on what comes after it
   * (lib/game/shotCamera.ts). */
  shotCamera: ShotCamera
  /** …and the camera a blast takes, mode 2 (lib/game/blastCamera.ts). */
  blastCamera: BlastCamera
  /** What water costs a TANK or a CARRY resting on it, and whether that held
   * the turn this frame (lib/game/hullWater.ts). */
  hullWater: HullWater
  /** …and whether a round hurt a building last step, which holds the turn too
   * (lib/game/wreck.ts). */
  buildings: Pick<Wrecks, 'holding'>
  /** Every ground hull's health (lib/game/hullDamage.ts): what a pig walking home
   * takes a point off (lib/game/battle/toss.ts). */
  hulls: Pick<Hulls, 'standing'>
  /** Pigs a blast has THROWN — every pig but the one being driven
   * (lib/game/tumble.ts). */
  tumbles: Tumbles
  /** The deaths still playing out — the dying clip and the corpse
   * blast (lib/game/corpses.ts), which the waits hold for. */
  corpses: Corpses
  /** …and what gets a dead one up again (lib/game/revival.ts). */
  revival: Pick<Revival, 'revive'>
  effects: EffectField
  numbers: DamageNumbers
  airDrops: AirDrops
  /** Every pickup a blast threw or a wreck let fall, flying or sinking (lib/game/wokenCrates.ts). */
  wokenCrates: WokenCrates
  /** This crate or drum goes up where it is (lib/game/pickupBlow.ts). */
  blowPickup: (id: MapObject['id']) => void
  /** A vehicle has touched this pickup: a drum under its parachute is tossed, and rings
   * (lib/game/drumToss.ts). */
  tossDrum: (id: MapObject['id']) => void
  /** What the crates and the drums have left, and the fuses burning
   * (lib/game/pickupDamage.ts). */
  pickupDamage: Pick<PickupDamage, 'counting'>
  dropIn: DropIn
  /** A death match's pigs coming back, and their points freed as they drop
   * in (lib/game/respawn.ts). */
  respawns: Respawns
  /** What being in the water costs, for every pig on the map
   * (lib/game/drowning.ts). */
  drowning: Drowning
  /** …and who is past the line, and on the way back (lib/game/walkHome.ts). */
  walkHome: WalkHome
  /** …and what the gas's bit costs the acting pig at the top of its own turn
   * (lib/game/poison.ts). */
  poison: Poison
  /** …and the freeze's bit, which the handover asks of the side's next pig
   * (lib/game/freeze.ts). */
  freeze: Freeze
  /** …and the madness's timer (lib/game/madness.ts), and what a mad pig does
   * every frame (lib/game/madRun.ts). */
  madness: Madness
  madRun: MadRun
  /** …and what a pig does about having been hurt, when the turn has played out
   * (lib/game/reaction.ts). */
  reaction: Reaction
  /** …and the flinch of a pig the acting pig comes near (lib/game/flinch.ts). */
  flinch: Flinch
  /** …and the box round every projectile, which a pig cowers in
   * (lib/game/cowerBox.ts). */
  cowerBox: CowerBox
  /** Whether this is the TRAINING ground, whose mission ends on its own
   * condition rather than on the squads (lib/game/endOfGame.ts). */
  training: boolean
  /** Whether the battle opens on the PREGAME CARD (lib/game/pregameCard.ts). */
  pregame: boolean
  /** Whether this is the PROVING ground, whose rules are its own (lib/game/provingGround.ts). */
  proving: boolean
  /** …and that condition: how many of the map's mission targets are still
   * standing. Every dummy the map carries, placed or not. */
  targetsLeft: () => number
  /** Everything breakable still standing, with its health (lib/game/targets.ts). */
  targets: readonly Target[]
  /** …and those knocked loose (lib/game/wokenPieces.ts). */
  woken: WokenPieces
  /** Called whenever the state changed this frame (a HUD refresh). */
  onChanged: () => void
  /** The stream everything the battle does is announced on, and the one it
   * hears its own weapons on (lib/game/events.ts). */
  bus: BattleBus
  /** Every roll this battle makes (lib/game/random.ts). */
  random: Random
  /** …and the one a departed side's line is drawn from under the patch
   * `departureDraw` (lib/game/battle/departure.ts), which leaves the shared
   * stream alone. */
  leaveLines: Random
  /** What a departure reads of the network object (lib/game/network/netBattle.ts):
   * `ONE_MACHINE` in a battle of one machine, where nobody leaves. */
  network: LeavePort
  /** Whether the map's pigs stand about in the cold stand rather than the hot
   * one (lib/game/sky.ts, `idleColdFor`). */
  idleCold: boolean
  /** Whether a status bit is up on a pig: the poison, the freeze, the madness
   * (`[pig+0x3A4]` as a whole). */
  afflicted: (pig: Pig) => boolean
  /**
   * Which sides the MACHINE plays (lib/game/ai.ts). Input never drives their
   * pigs and the battle answers their turns itself. Absent means nobody's —
   * a battle assembled without it is the hotseat every pure spec drives.
   */
  computer?: (side: number) => boolean
  /** WHERE the brain thinks (lib/game/brainPort.ts). Left out, one is seated
   * that thinks on the step it is asked. */
  brain?: BrainPort
  /** The seed for the brain's OWN stream — not the battle's (see the engine,
   * `BRAIN_SEED_SALT`). */
  brainSeed?: number
  /** …and how well it thinks here, 0..1 — the campaign ramp's dial
   * (lib/game/wits.ts). Absent is 0: the dumbest machine there is. */
  wits?: number
  /** The map's id, `[0x520700]`, which the computer's aim error reads
   * (lib/game/aimError.ts). Absent is 0, ROAD's. */
  mapId?: number
  /** Which patches over the core are on (lib/game/patches.ts), handed to the
   * brain with every decision's facts. */
  patches: Patches
  /** Where the rifle camera stands (lib/game/scopeEye.ts)… */
  scopeEye: ScopeEye
  /** …and what the zoom's ray down the sights meets (lib/game/scopeRay.ts). */
  scopeWorld: ScopeWorld
}

/** What the renderer reads once the frame has run. */
export interface BattleView {
  /** The acting pig's frame-by-frame state — where it is, and what it wears. */
  loco: LocomotionState
  /** Where the weapon in hand points, engine units. */
  aimAngle: number
  /** Whether the view is down the barrel. */
  scoped: boolean
  /** Whether the aim view is up at all — a THROWN weapon gets one too, and it
   * is a camera of its own (lib/game/sights.ts, three/chase.ts). */
  sighting: boolean
  /** How many times the scope magnifies the view, 1 at rest
   * (lib/game/zoom.ts). */
  magnify: number
  /** Where the rifle camera stands while the view is down the barrel, game
   * space, or null (lib/game/scopeEye.ts). */
  eye: Point | null
  /** The building or vehicle whose barrel is not drawn, the barrel cam looking
   * along it, or null when every barrel is (lib/game/hiddenBarrel.ts). */
  hiddenBarrel: Building['id'] | null
  /** Seconds left of the getting-it-out clip — the model is not in the hand
   * until it has run (`[pig+0x2fd]`, exe 0x4702c3). */
  readying: number
  /** Whether a press of FIRE would be the acting pig's now: `Pig::MayAct`
   * (lib/game/battle/mayAct.ts). */
  mayAct: boolean
  /** What the acting pig has chosen, as of this frame. */
  holding: number | null
  /** The turn clock's tick, or null while none sounds
   * (lib/game/battle/clockTick.ts). */
  clockTick: ClockTickView | null
  /** The seconds the dashboard's clock shows
   * (lib/game/battle/vehicleBlow.ts). */
  clockShown: number
  /** Whether the player is driving — what the camera stops holding for. */
  driving: boolean
  /** Whether the PRESS VIEW is up — camera mode 0x10 on the acting pig
   * (lib/game/pressView.ts, lib/game/pressCamera.ts). */
  pressing: boolean
  /** Where a pause's end cut the press view's camera to, and it stands still, or
   * null while it glides (lib/game/battle/cameraBack.ts). It outlives
   * `pressing`, for the blast camera that opens where the press view ended. */
  pressCut: PressCut | null
  /** The shot in progress, or null. */
  firing: Firing | null
  /** 34 HOMING MISSILE's TARGETING VIEW — camera mode 9 — where its camera
   * stands and looks, or null when it is not up (lib/game/homingAim.ts). */
  target: TargetPose | null
  /** Which of mode 4's two rows is in force: what a ridden guided missile
   * is watched from (lib/game/handRow.ts). */
  handRow: HandRow
  /** The beat after a blow, and the spot it is watching. */
  aftermath: Aftermath | null
  /** The beat at the END of a turn, and how many pigs it is still waiting to
   * see out of the water (lib/game/walkAway.ts). Null when a turn is being
   * played. */
  walkAway: { swimming: number } | null
  /** The SERGEANT is making his end-of-turn remark, and the camera belongs to
   * the pig that reacts to it, or to nobody (`visited`). */
  sergeant: boolean
  /** A side is MISSING its turn — the card ">S MISSES A TURN!" is up, the
   * exe's mode 3 (lib/game/battle/missedTurn.ts). */
  missing: boolean
  /** The PREGAME CARD's lit item while it stands, or null
   * (lib/game/pregameCard.ts). */
  pregame: PregameItem | null
  /** The pig the turn's end watches, dying or left under twenty points — the
   * exe's mode 15 or 16 (lib/game/battle/hurtWatch.ts). Null when there is
   * none. */
  hurtWatch: PigId | null
  /** The pig camera mode 3 is on, as it reads it (lib/game/passCamera.ts): one
   * the turn's end left dead or badly hurt, one reacting to the sergeant, a
   * survivor of the ending's tour. Null when mode 3 has no pig. */
  visited: Visited | null
  /** The MISSION being over, and which pig the tour is on — the exe's mode 2
   * (lib/game/endOfGame.ts). Null for as long as there is a game to play. */
  ending: EndOfGame | null
  /** The battle clock `[0x520878]` in whole hundredths, as the exe reads it
   * (lib/game/battle/machineFacts.ts): what the water grid drifts and sways
   * on (lib/game/waterGrid.ts). */
  clock: number
  /** …and since the turn began, where the exe's restarts (0x48F4E5). */
  turnClock: number
  /** The building the acting pig is standing in, or null. A pig inside one is
   * NOT DRAWN — the exe's own rule (lib/game/indoors.ts). */
  inside: Building | null
  /** Whether it has a building or a vehicle for a carrier, which it has through the
   * door's clip too, in and out (lib/game/battle/doorClip.ts, `actingCarried`). */
  carried: boolean
  /** Which way the barrel of the vehicle it is in points, the way out of it included,
   * or null (lib/game/battle/doorClip.ts, `actingBarrel`). */
  barrel: Bearing['heading'] | null
  /** How many pigs are in that one, the acting pig included — what a troop
   * carrier's EJECT cell counts (lib/game/ejectPig.ts). Nought on foot. */
  aboard: number
  /** …and the one it could jump into from where it stands, which is what a
   * prompt would be drawn off. Null while it is already in one. */
  doorway: Building | null
}

export interface Battle {
  /** One frame. */
  update(delta: number): void
  /** Take the battle to a pig: a new turn, or a warp. */
  focus(pig: Pig): void
  view(): BattleView
  /** The sights' sway, last of everything in the engine's step
   * (lib/game/battle/swaySights.ts). */
  sway(delta: number): void
  /** A pig's KILLS this battle, the exe's `[pig+0x1D0]`: the pigs of other
   * sides that died on its turns, whoever's weapon did it
   * (lib/game/scoreboard.ts, 0x467E11) — what the debrief puts on its roster
   * slot (lib/game/roster.ts, `killsBySlot`). */
  kills(pig: Pig['id']): number
  /** Everything the scoreboard keeps — kills, friends killed, best turn,
   * damage dealt and the sides' scores — for the pages after a skirmish
   * (lib/game/battleResults.ts). */
  tally: ScoreboardTally
  /** Tank controls: walk -1|0|1 (back/stop/forward), turn -1|0|1, and
   * whether a walk key is down at all (`Intent['walkKeys']`). */
  setIntent(walk: Intent['walk'], turn: Intent['turn'], walkKeys: Intent['walkKeys']): void
  /** Which pairs of walk keys are held together, which the axes of `setIntent`
   * lose (`Intent['pairs']`). None until it is called. */
  setPairs(pairs: Intent['pairs']): void
  /** This pass's stick bytes; last pass's are kept beside them
   * (lib/game/stick.ts). */
  setStick(bytes: StickBytes): void
  jump(): void
  /** FIRE while somebody is coming down: every canopy goes. Nothing once they
   * are all on the ground. */
  cutCanopies(): void
  /** The ACTION key: into the building or vehicle in reach or out of the one
   * the pig is in, and away from any door the weapon put back
   * (lib/game/battle/actionKey.ts). */
  action(press: ActionPress): void
  /** The skill menu shut with nothing chosen: the skill in hand is drawn
   * again. */
  drawAgain(): void
  /**
   * Whether the fire button is DOWN, and whether it went down THIS frame.
   *
   * Held, because the power gauge is what being held means. Everything else
   * goes off on the press — and the press arrives as its own flag rather than
   * being worked out from `held` rising, because a control set that does not
   * read the fire key reports it up while the player is holding it
   * (lib/game/controls.ts).
   */
  setFiring(held: boolean, pressed: boolean): void
  /** Point the weapon in hand: -1 down, 0 nothing, +1 up. */
  setAim(direction: number): void
  /** Whether the aim view is HELD. */
  setSighting(held: boolean): void
  /**
   * The pause has opened on this machine: what its opening does to the battle
   * before the world stops. The barrel the barrel cam hid is drawn again
   * (0x492018, lib/game/hiddenBarrel.ts), and stays so until the view is up
   * once more, and the sights' sway starts again from its smallest.
   */
  pauseOpened(): void
  /**
   * The pause has closed on this machine, by CONTINUE or the pause button and
   * not by ABORT: the camera MAP VIEW had is given back with a cut
   * (0x491F61, 0x49219E, lib/game/battle/cameraBack.ts).
   */
  pauseClosed(): void
  /**
   * Whether the acting pig is still saying its firing LINE.
   *
   * Play: "надо ждать пока свинья договорит фразу — только потом стрелять."
   * Polled once a frame from where the voice lives, because the engine has no
   * sound — and it is the only reading the rules take from the presentation
   * layer at all. What that costs is written up in `lib/game/shot.ts`.
   */
  setSpeaking(saying: boolean): void
  /**
   * …and whether the SERGEANT is, which is what the beat between the wait at the
   * turn's end and the handover holds on (lib/game/sergeant.ts). The same road
   * and the same reason as the one above.
   */
  setSargeSpeaking(saying: boolean): void
  /** …as last told, or asked for in this very frame: a line of his is up,
   * `0x43BB10() == 3` (lib/game/battle/sargeVoice.ts). */
  sargeSpeaking(): boolean
  /** …or SPEECH is off: either way he says nothing now, and a made crate's line is
   * skipped, roll and all (lib/game/scenery.ts, `make`). */
  sargeMute(): boolean
  /** A frame's steps are about to run, the sound's flags told: what was asked
   * for in the last one is the sound's to answer for now (lib/game/engine.ts,
   * `update`, `advance`). */
  frameBegins(): void
  /**
   * …and whether SPEECH is switched on in the pause menu: with it off the
   * sergeant's turn-start arm says nothing and latches nothing (0x497FCE,
   * lib/game/battle/handover.ts), and neither does his end-of-turn remark
   * (0x498356, lib/game/battle/sargeBeat.ts). The same road as the two above.
   */
  setSpeechOn(on: boolean): void
  /** Where the screen's camera stands: what the follow camera starts from when
   * the turn ends under it (lib/game/blastCamera.ts, `setLens`). Each machine's
   * own, and only ever a place to draw from. */
  setLens(pose: TargetPose): void
  /** …and how far a blast's shake has thrown that camera off the place kept HERE: a
   * strike's seat, or else mode 2's (three/chase.ts, `jolted`). The screen's own too:
   * it rolls off no stream of the battle's. */
  jolt(by: Throw): void
  /**
   * …and whether the SKILL MENU is up: the exe's mode 10, which the clock's
   * line tells from normal mode (0x491753, lib/game/sargeMultiplayer.ts).
   * The same road as the two above. The battle shuts it by itself too, and says
   * so: `menuShut` (lib/game/battle/menuGate.ts).
   */
  setSkillMenu(up: boolean): void
  /** Whether the exe has crashed in this battle (lib/game/exeFault.ts): nothing
   * of it is stepped again. */
  faulted(): boolean
  /** How full the power gauge is, 0..1 — or null when nothing in hand charges,
   * which is what the dashboard hides it on. */
  charging(): number | null
  /** Where the weapon points, or null when it holds nothing that aims. */
  aim(): number | null
  /** The three states the CONTROL SET turns on that only the battle knows
   * (lib/game/controls.ts). */
  situation(): {
    ending: boolean
    /** The PREGAME CARD stands, and takes the keys (lib/game/pregameCard.ts). */
    pregame: boolean
    /** The opening drop, or a pig from off the field, is still in the air,
     * and answers only the chute cut (mode 1's arm and mode 4's with
     * `[game+0x535]` up, `parachute/notes.md`). */
    dropping: boolean
    /** A side is missing its turn, and any key past two seconds cuts the
     * card (lib/game/missedTurn.ts). */
    missing: boolean
    /** The camera is on a pig the turn's end left dying or badly hurt, and any
     * key past half the watch ends it (lib/game/hurtWatch.ts). */
    watching: boolean
    starting: boolean
    /** PIG SELECTION stands, under the SELECT PIG option: the side's keys
     * move its cursor and take its pig (lib/game/battle/selection.ts). */
    selecting: boolean
    locked: boolean
    charging: boolean
    /** A GUIDED MISSILE is in the air, and the walk keys fly it. */
    steering: boolean
    armed: boolean
    /** The camera a blast took is up, and the aim-view key turns it
     * (lib/game/blastCamera.ts). */
    looking: boolean
    sights: boolean
    /** …and whether that view is down the weapon, the rifle or the barrel cam,
     * and not the throw camera's (`Situation['downBarrel']`). */
    downBarrel: boolean
    /** The skill menu does not open: the acting pig is off the ground, wedged,
     * in the water or acting a skill out (0x468B90 at 0x492A29), or a planted
     * charge's wait has run this turn (`[game+0x519]`, 0x492A36;
     * lib/game/battle/view.ts `menuShut`). */
    menuShut: boolean
    /** The machine is playing this turn: input must drive nothing
     * (lib/game/ai.ts). */
    computerTurn: boolean
    /** A player at this machine waits while the side up is another's: the pass
     * reads their word beside the acting one's (lib/game/waitingWord.ts). Asked
     * under the pregame card alone, which no network battle has: every side but
     * the computer's is taken for one played here. */
    othersWait: boolean
  }
  /**
   * End the beat at the top of a turn: any input does — and it only OFFERS the
   * press, the way `leaveMission` does. Nothing happens for the beat's first
   * half second (`TURN_START_FLOOR_SECONDS`, lib/game/game.ts), nor while the
   * sergeant's line plays (lib/game/battle/turnStart.ts).
   */
  beginTurn(): void
  /** The players' words this pass while the PREGAME CARD stands
   * (lib/game/pregameCard.ts, `pregamePass`). */
  pregamePass(input: PregameInput): void
  /** The side's input this pass while PIG SELECTION stands, as mode 5's input
   * reads it (lib/game/selectPig.ts, `selectionPass`). */
  selectPass(input: SelectionInput): void
  /**
   * Any key while a side is MISSING its turn: it only offers the press — the
   * card's first two seconds take none (lib/game/missedTurn.ts).
   */
  cutMissedTurn(): void
  /**
   * Any key while the camera is on a hurt pig at the turn's end: it only offers
   * the press — the first half of the watch takes none (lib/game/hurtWatch.ts).
   */
  cutHurtWatch(): void
  /**
   * End the beat at the END of a turn now, handing over on the spot.
   *
   * The debug path a spec takes so it does not pay a second a turn for a beat it
   * is not testing — the same reason `beginTurn` exists, and there is no player
   * input for it: a turn ending is not something the player can hurry
   * (lib/game/walkAway.ts). Nothing when no beat is running.
   */
  cutTurnBeat(): void
  /**
   * Any key, once the mission is over: put the battle away.
   *
   * The engine decides whether it counts — nothing does for the first three
   * seconds of the ending (lib/game/endOfGame.ts) — so this only ever OFFERS the
   * press, exactly as `beginTurn` offers one to the beat at the top of a turn.
   */
  leaveMission(): void
  /**
   * A network battle's side taken as departed, from outside the step: the
   * acting side when its turn has waited 15 seconds, or when more than fifteen
   * of its records were missed (lib/game/battle/departure.ts). Null is an id
   * with no side, which still draws.
   */
  depart(side: number | null): void
  /** …and the leavers handled from outside the step: a turn that has waited
   * 5 seconds on another machine (0x48CF6C). */
  handleLeavers(): void
  /**
   * Say something on the battle's own bus.
   *
   * For the things a CONTROL announces rather than the game — opening the
   * inventory is one — so input has somewhere to put them without holding the
   * bus itself (lib/game/events.ts).
   */
  announce: Emit
  /**
   * Throw a pig — WHICH pig decides where the velocity goes.
   *
   * The acting one takes it on the locomotion state the battle is already driving,
   * which is the very same flight a jump gets; everybody else takes one of their
   * own (lib/game/tumble.ts). Two states over one pig would fight over its
   * position, and this is the seam that keeps there being one.
   */
  fling(pig: Pig, velocity: Velocity, ejected?: boolean, struck?: boolean, from?: Point): void
  /** Add to the SPIN of a pig a blast has just thrown (lib/game/spin.ts),
   * on whichever flight `fling` put it in (lib/game/battle/flight.ts). */
  spin(pig: Pig, amount: Spin): void
  /** A pig let go by a SPECIAL OPS airship over its target: its soles `at`,
   * facing `heading`, falling (lib/game/battle/flight.ts, `airDrop`). */
  airDrop(pig: Pig, at: Point, heading: number): void
  /** Stop this pig's flight where it is, either kind (lib/game/battle/flight.ts,
   * `still`): a corpse's dying in the water zeroes its body's velocity. */
  still(pig: Pig): void
  /**
   * Whether this pig is OFF THE GROUND — for anybody but the acting one that is
   * `tumbles.has`, and for the acting one it is the flight the battle drives
   * itself. One question, one answer, because a caller that has to know which
   * kind of pig it is holding will get it wrong.
   */
  aloft(pig: Pig): boolean
  /** Whether this pig is climbing in, its body out of the physics, and so out of
   * every blast's sweep (lib/game/battle/bodies.ts, `climbingIn`). */
  climbingIn(pig: Pig): boolean
  /** Whether no sweep finds this pig's body (lib/game/battle/bodies.ts). */
  outOfPhysics(pig: Pig): boolean
  /** What a pig in the air makes of every crate that lies and every other pig it
   * touches, its flight just stepped (lib/game/battle/crateMeeting.ts, pigMeeting.ts). */
  meetInFlight(flyer: Pig, flight: LocomotionState): void
  /** Every pig a loose piece of scenery can meet, and the one whose floor has gone
   * dropped (lib/game/battle/loosePigs.ts). */
  pigsNearPieces(): PigNear[]
  dropPig(id: Pig['id']): void
  /** A pickup on the move has met this vehicle (lib/game/battle/hullCrates.ts): whether
   * it is gone. */
  vehicleMeetsPickup(vehicle: Building['id'], pickup: Pickup['id']): boolean
  /** A pig's body as a thrown lob meets it (lib/game/battle/lobbedPig.ts). */
  pigMetByLob(pig: Pig, lostCanopy: boolean): PigBody | null
  /** …and as it meets the box or the crate with this id (lib/game/lobThing.ts). */
  thingMetByLob(id: Obstacle['id']): ThingBody
  /** The pickups in the air a lob's body touches (lib/game/battle/lobbedThing.ts). */
  pickupsMetByLob(body: ProjectileBody): PickupMet[]
  /** How many bodies are awake now (lib/game/battle/awake.ts). */
  awakeBodies(): number
  /** The velocity this pig is moving at — its flight's, either kind, or none on
   * the ground (lib/game/battle/flight.ts `motionOf`). */
  motion(pig: Pig): Velocity
  /** The shooter behind a burst, which the burst kicks and turns
   * (lib/game/battle/burst.ts). */
  readonly gunner: Gunner
  /** What a round's hit does to the camera (lib/game/battle/hitCamera.ts). */
  readonly hitCamera: HitCamera
  /** Warp the acting pig — the debug surface the e2e suite drives through. */
  warp(x: number, z: number, heading: number): void
}

export function createBattle(parts: BattleParts): Battle {
  const core = createCore(parts)
  const {
    game,
    query,
    swings,
    heals,
    pockets,
    hides,
    sacrifice,
    firstAid,
    shockwave,
    effects,
    tumbles,
    drowning,
    onChanged,
    emit,
    computerTurn,
    intent,
    sights,
    attack,
    state
  } = core
  listen(core)
  // `StartGame` on the battle's first step, or again as the card closes.
  if (state.pregame === null) raiseOpeningWait(core)

  /**
   * ONE FRAME, in order. Every phase is a module of its own under `battle/`;
   * one that answers true has the frame to itself, and nothing after it runs.
   */
  const frame = (delta: number): void => {
    if (!state.opened && state.pregame === null) startBattle(core)
    // The battle clock runs, hundredths (`[0x520878]`), the opening drop and the end
    // of the game included: what times the contacts of two pigs is read in both.
    state.clock += delta * 100
    // …and every pig's own update counts it, ahead of its walk (0x46CBED).
    for (const pig of core.everyone()) raiseStepCount(pig.steps, delta)
    // The pregame card over it all: no turn, no clock, no canopy cut (mode 0).
    if (pregameBeat(core, delta)) return
    // The level's opening drop, and the first turn's card the frame it lands.
    if (openingDrop(core, delta)) return
    // The mission over: the tour of the survivors (mode 2).
    if (endingBeat(core, delta)) return
    // The beat after a blow as this step finds it: one opened below is the next step's.
    const standing = state.aftermath
    // What every pig and hull does in every mode (lib/game/battle/worldBeat.ts).
    worldBeat(core, delta)

    // The press view's hold runs too: the beats below return early, and a
    // MEDIC's or a HIDE's view is held through the end-of-turn one.
    state.press = pressTicks(state.press, delta)
    // …and the camera a blast took, in every beat, the hand on it first
    // (lib/game/blastCamera.ts).
    core.blastCamera.update(delta, { ...intent, stick: core.stick.now })

    // The ACTING pig's last ground contact (lib/game/battle/flight.ts). Here,
    // before the branches, so it runs whichever beat stepped the flight.
    answerContact(core)
    // A JETPACK pilot under its canopy takes the walk keys and the stick in
    // every beat: the exe steers it from the input call of modes 11 and 13
    // whatever their wait is doing (0x494945, lib/game/battle/steer.ts).
    steerCanopy(core)

    // What a handover brought down falls on, whichever beat has the frame.
    arrivalsFall(core, delta)

    // The beat at the end of a turn (mode 13, and 14 after a dying), the dying
    // and hurt pigs watched (modes 15 and 16), then the sergeant's remark.
    if (walkAwayBeat(core, delta)) return
    if (hurtWatchBeat(core, delta)) return
    if (sargeBeat(core, delta)) return
    // A side missing its turn: the card, then the next side's handover.
    if (missedTurnBeat(core, delta)) return
    // A doused jetpack's pilot wading ashore: mode 13 with the turn kept.
    if (wadeBeat(core, delta)) return
    // A pig's crate or medal made at its drop point, or a pig out of a vehicle on
    // dry ground: mode 13 with the turn kept.
    if (settleBeat(core, delta)) return
    // Crates and pigs coming down at the top of the turn, its card held.
    if (arrivalBeat(core, delta)) return
    // The first frame START OF TURN is over: the sergeant's counts start again, then
    // what the turn brings its pig, the poison's ten or a tent's healing, ahead of
    // the clock.
    if (newTurnBeat(core)) return
    // The turn clock, and a dead acting pig: either ends the turn.
    if (clockBeat(core, delta)) return
    // PIG SELECTION under the SELECT PIG option, with the clock running.
    if (selectionBeat(core, delta)) return

    const acting = game.currentPig

    // **THE COMPUTER'S TURN.** The machine plays this side, so nothing the
    // player holds is read past here — input is muted at the source too
    // (input/battleInput.ts). The brain is asked what it wants only while
    // the hands are FREE — think when idle, so an order is thought about
    // once, not sixty times a second — and the actuator then works the order
    // into the same inputs the player's keys write. **NO RETURN**: the
    // driving code below carries those inputs out exactly as it would a
    // player's, so every clamp and speed holds, the pass is SKIP TURN fired
    // like any skill (`attack.begin` answers 'skip' and the one road through
    // `endTurnBeat` stays one road), and a pig with SKIP TURN in hand stands
    // about like any other (battle/dress.ts). If the brain ever stalls, the clock
    // above still runs the turn out.
    if (computerTurn()) machineStep(core, acting, delta)

    // START OF TURN, then everybody not being driven is dressed: a pig in a wall
    // is on its wedge count under the card too, and thrown out from under it.
    if (wallAtTurnStart(core, delta)) return
    if (startingBeat(core, acting)) return
    dressBystanders(core, acting)
    // A charge the pig may no longer hold is lost, whichever beat has the
    // frame (lib/game/battle/firing.ts).
    refuseCharge(core)
    // A door press in the step a blast's damage is still on its way, then the
    // beat after a blow, then a weapon that has spent the turn.
    doorAfterBlow(core, acting, delta)
    doorThroughBlow(core, acting, delta)
    // …the mines of a shell that spent it planted or refused meanwhile, some
    // still in the air (lib/game/battle/plantPass.ts).
    plantAfterShot(core, acting)
    if (aftermathBeat(core, acting, delta, standing)) return
    if (spentBeat(core, acting)) return
    // …and the turn is being played: a fish may leap (lib/game/battle/animalGate.ts).
    animalGate(core, acting)
    // The sergeant's "hurry up" as the clock runs down, in play or with the
    // skill menu up (lib/game/battle/sargeMultiplayer.ts).
    clockLine(core)
    // The ACTION key, the door it may have asked for, then what the skill menu
    // fired and the fire button.
    answerAction(core, acting)
    if (doorBeat(core, acting)) return
    menuFire(core, acting)
    if (fireButton(core, acting)) return
    // …and, with the pig still in hand, the airship nobody asks for.
    ambientGate(core, delta)
    // A GUIDED MISSILE in the air takes the walk keys…
    steerMissile(core)
    // …and so does 34's targeting view, while it is up.
    aimHoming(core, acting, delta)
    // A pig on a JETPACK, or under its canopy, is the jetpack's to move.
    if (rideBeat(core, acting)) return
    // The pig placed: walked, driven or turned at a gun; crates and mines found.
    const { turning, barrel } = drivePig(core, acting, delta)
    // Then what its hands do, which comes off the HAND bone.
    const weapon = advanceHands(core, acting, delta, turning, barrel)
    tiltBarrel(core, acting)
    dressActing(core, acting, weapon)
  }

  const update = (delta: number): void => {
    frame(delta)
    // The clock's tick, in every beat: the exe's own block runs on each step
    // of the mode machine, after the clock's (lib/game/battle/clockTick.ts).
    tickBeat(core, delta)
    // An open skill menu, whichever beat had the frame: the turn's end shuts it,
    // and so does a pig that may no longer have one (lib/game/battle/menuGate.ts).
    menuBeat(core)
    onChanged()
  }

  return {
    update,
    sway: (delta) => swaySights(core, delta),
    focus: (pig) => focus(core, pig),
    view: () => viewOf(core),
    kills: (pig) => core.scoreboard.kills(pig),
    tally: core.scoreboard,
    setIntent(walk, turn, walkKeys) {
      intent.walk = walk
      intent.turn = turn
      intent.walkKeys = walkKeys
    },
    setPairs(pairs) {
      intent.pairs = pairs
    },
    setStick: (bytes) => passStick(core.stick, bytes),
    jump() {
      state.jumpRequested = true
    },
    cutCanopies() {
      if (state.pregame === null && core.dropIn.running()) state.cutRequested = true
    },
    action(press) {
      state.actionRequested = press
    },
    drawAgain: () => drawAgain(core),
    setFiring: attack.button,
    setAim(direction) {
      sights.push(direction)
      intent.aim = direction
    },
    setSighting(held) {
      intent.sighting = held
      // The key brings the sights up only in the ordinary mode (0x4916F6), which
      // the shot leaves until the pig is handed back or the turn is another's
      // (0x494340, 0x494655): held through the shot, or let go and pressed again.
      // A gauge filling is the ordinary mode still.
      const { charging, locked, armed, steering, looking } = situationOf(core)
      sights.setHeld(held && (charging || !(locked || armed || steering || looking)))
    },
    pauseOpened() {
      core.hiddenBarrel.show()
      // The pause takes the camera and gives it back out of the sights
      // (0x49205F), so a key still held brings them up afresh.
      sights.steady()
    },
    pauseClosed: () => giveCameraBack(core),
    setSpeaking(saying) {
      attack.setSpeaking(saying)
      swings.setSpeaking(saying)
    },
    setSargeSpeaking(saying) {
      state.sargeSpeaking = saying
    },
    sargeSpeaking: () => sargeUp(state),
    sargeMute: () => sargeMute(state),
    frameBegins() {
      state.sargeAsked = false
    },
    setLens: core.blastCamera.setLens,
    jolt(by) {
      const strike = core.strikeCamera.view()
      if (strike !== null && strike.look !== StrikeLook.Pig) core.strikeCamera.jolt(by)
      else core.blastCamera.jolt(by)
    },
    setSpeechOn(on) {
      state.speechOn = on
    },
    setSkillMenu(up) {
      tellMenu(state, up)
    },
    charging: () => attack.gauge(game.currentPig.holding),
    aim: () => (weaponOf(state.holding).aims ? sights.angle() : null),
    situation: () => situationOf(core),
    beginTurn: () => offerTurnStart(core),
    pregamePass: (input) => takePregamePass(core, input),
    selectPass: (input) => offerSelection(core, input),
    cutMissedTurn: () => offerMissedTurnKey(core),
    cutHurtWatch: () => offerHurtWatchKey(core),
    cutTurnBeat() {
      if (state.walkAway === null) return
      state.walkAway = null
      // The pass's deaths, all at once and unwatched (lib/game/reaction.ts)…
      for (const pig of core.everyone()) {
        if (!pig.gone && (isDead(pig) || bleedOut(pig, emit))) core.corpses.mark(pig)
      }
      // …and the same handover the beat's own end runs, mission check and all: a
      // spec that skips the beat must not skip the ending with it.
      handOver(core)
    },
    leaveMission() {
      state.leaveRequested = true
    },
    depart: (side) => departSide(core, side),
    handleLeavers: () => handleLeavers(core),
    announce: emit,
    faulted: () => state.faulted,
    aloft: (pig) => (pig === game.currentPig ? state.loco.airborne !== null : tumbles.has(pig)),
    climbingIn: (pig) => climbingIn(core, pig),
    outOfPhysics: outOfPhysics(core),
    fling: (pig, velocity, ejected, struck, from) => fling(core, pig, velocity, ejected, struck, from),
    spin: (pig, amount) => spin(core, pig, amount),
    airDrop: (pig, at, heading) => airDrop(core, pig, at, heading),
    still: (pig) => still(core, pig),
    meetInFlight(flyer, flight) {
      meetCrates(core, flyer, flight)
      meetPigs(core, flyer, flight)
    },
    pigsNearPieces: () => pigsNearPieces(core),
    pigMetByLob: (pig, lostCanopy) => pigMetByLob(core, pig, lostCanopy),
    thingMetByLob: (id) => thingMetByLob(core, id),
    pickupsMetByLob: (body) => pickupsMetByLob(core, body),
    dropPig: (id) => dropPig(core, id),
    vehicleMeetsPickup: (vehicle, pickup) => vehicleMeetsPickup(core, vehicle, pickup),
    awakeBodies: () => awakeCount(core),
    motion: (pig) => motionOf(core, pig),
    gunner: createGunner(core),
    hitCamera: createHitCamera(core),
    warp(x, z, heading) {
      swings.reset()
      heals.reset()
      pockets.reset()
      hides.reset()
    sacrifice.reset()
      firstAid.reset()
      shockwave.reset()
      core.airStrike.reset()
      core.strikeCamera.clear()
      core.chargeCamera.clear()
      core.shotCamera.clear()
      core.blastCamera.reset()
      core.jetpack.reset()
      core.guided.reset()
      core.homing.reset()
      core.homingAim.reset()
      state.riding = false
      state.wade = null
      state.settle = null
      state.settleOwed = false
      effects.clear()
      state.loco = createLocomotion(query, x, z, heading)
      state.armsPose = ArmsPose.Up
      game.moveCurrentPig(x, state.loco.y, z, heading)
    }
  }
}
