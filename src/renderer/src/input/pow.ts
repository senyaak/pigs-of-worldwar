// THE CONSOLE'S SURFACE: the shape of `window.pow` — the controller, the
// battle's debug hooks, each frontend screen's reader and the console's own
// commands. The controller module puts it on the window (input/controller.ts);
// every view hangs its own part off it.

import type { AimDial } from '../../../lib/game/aimDial'
import type { Game, Pig } from '../../../lib/game/game'
import type { Focus, SelectRow } from '../../../lib/game/levelSelect'
import type { FieldStates } from '../../../lib/game/fieldConditions'
import type { PigSlot, SetUpPig, SetUpSide } from '../../../lib/game/multiPlayerSetup'
import type { GuidedState } from '../../../lib/game/guided'
import type { JetpackState } from '../../../lib/game/jetpack'
import type { PregameItem } from '../../../lib/game/pregameCard'
import type { AmbientView } from '../../../lib/game/ambientAirships'
import type { Animal } from '../../../lib/game/animals'
import type { LeapPoint } from '../../../lib/game/fishLeap'
import type { EyesFile, MouthFile } from '../../../lib/game/face/art'
import type { Film } from '../../../lib/game/filmNames'
import type { ColdPicture } from '../../../lib/game/coldStart'
import type { WordPlace } from '../../../lib/game/titleScreen'
import type { FrontendVisit, PryingFlag } from '../../../lib/game/pryingPigs'
import type { CrossingDraw } from '../../../lib/game/loadingPig/crossing'
import type { ActionEnd } from '../actions/actions'
import type { PigPlate } from '../contracts/overlay'
import type { HeardSound } from '../contracts/sound'
import type { CreditsPhase, DrawnCredit } from '../ui/credits'
import type { KindTwoMachinery } from '../ui/kindTwo'
import type { FrontendUnits } from '../../../lib/game/credits'
import type { MapObject } from '../../../lib/formats/pog'
import type { Controller } from './controller'
import type { ResultsDrawn, ResultsPage } from '../ui/battleResults'
import type { DebriefRowDrawn } from '../ui/debrief'
import type { BattleResults } from '../../../lib/game/battleResults'
import type { GeneratedLevel } from '../../../lib/game/generated/launch'
import type { PageExit } from '../../../lib/game/resultsKeys'

type Spot = { x: number; y: number; z: number }

export interface DebugHooks {
  currentPig(): { x: number; z: number }
  currentHeading(): number
  currentNodeY(): number
  /** Where a pig's MESH is drawn — the node, not the engine's body — and
   * which way it is turned, the node's own `rotation.y` (three/debug.ts).
   * Null for a pig no soldier was built for. */
  nodeAt(id: number): { x: number; y: number; z: number; yaw: number } | null
  /** Throw the first living NON-acting pig at a 45° knock, a grenade's full one
   * unless a speed is asked for — the flung-pig paint specs' trigger
   * (three/battle.ts), and with a blast's SPIN when one is asked for, in
   * 4096ths of a turn a frame (lib/game/spin.ts). Returns who was thrown and
   * from where, or null on a one-pig map. */
  flingOther(speed?: number, spin?: number): { pig: number; x: number; z: number } | null
  /** Stand this pig on the ground at (x, z), past the map's edge included. */
  standPig(pig: Pig['id'], x: number, z: number): void
  /** Knock this breakable loose with this motion (three/debug.ts). */
  wakePiece(
    id: number,
    velocity: { x: number; y: number; z: number },
    spin: { x: number; y: number; z: number }
  ): void
  /** Park this hull at (x, z) at this box yaw, set down on the ground there. */
  parkHull(id: number, x: number, z: number, turn: number): void
  /** Bring this pig down with nobody's blow behind it, and the turn unspent. */
  fell(pig: Pig['id']): void
  /** Take these points off this pig with nobody's blow behind it, as a fall
   * does: the turn unspent, and the pig hurt for the turn's end to find.
   * Staging, like `poison`. */
  wound(pig: Pig['id'], points: Pig['health']): void
  /** Put the gas's bite on this pig, as a cloud's touch does (lib/game/poison.ts).
   * Staging, not a move: no spec should have to throw a canister to get one. */
  poison(pig: Pig['id']): void
  /** …and the freeze's bit, as a 0x5D cloud's touch does (lib/game/freeze.ts):
   * the side misses that pig's next turn. Staging, like `poison`. */
  freeze(pig: Pig['id']): void
  /** …and the madness, as a 0x5F cloud's touch and then the canister's end do
   * (lib/game/madness.ts): the pig runs at once, the camera on it. Staging,
   * like `poison`. */
  madden(pig: Pig['id']): void
  /** Every drawn pig's FACE: the names of the textures its eyes and mouth groups
   * wear right now, off the materials themselves (three/faces.ts). */
  faces(): { id: Pig['id']; name: string; eyes: string[]; gob: string[] }[]
  /** Every pig with a name plate, in a view this big: where its body's centre is
   * and what the plate says. */
  plates(width: number, height: number): PigPlate[]
  /** The terrain TYPE the acting pig is standing on — the tile byte's low five
   * bits (lib/game/terrain.ts). What its footsteps are picked by, and the only
   * way a spec can tell a stone one from a grass one (audio/battle.ts). */
  surface(): number
  /** What the dashboard is saying: whose turn, which pig, how it stands. */
  hud(): {
    turn: number
    side: string
    pig: string
    health: number
    seconds: number
    swimming: boolean
    /** How far the name plates are faded in, 0 to 255. */
    plates: number
    /** Whether the turn has not begun yet — the beat before the clock
     * starts, which any input ends (lib/game/game.ts). */
    starting: boolean
    /** Whether that beat takes an answer yet: false for its first half
     * second (lib/game/game.ts, `TURN_START_FLOOR_SECONDS`) and while the
     * sergeant's line plays (lib/game/battle/turnStart.ts). */
    startingSettled: boolean
    /** Whether a side is missing its turn, the card ">S MISSES A TURN!" up
     * (lib/game/battle/missedTurn.ts). */
    missing: boolean
    /** Whether PIG SELECTION stands, under the SELECT PIG option
     * (lib/game/battle/selection.ts). */
    selecting: boolean
    /** The PREGAME CARD's lit item while it stands, or null
     * (lib/game/battle/pregame.ts). */
    pregame: PregameItem | null
  }
  /** What the acting pig is carrying, rising by skill — skill id, name and
   * amount, where −1 means unlimited (lib/game/inventory.ts). */
  carrying(): { skill: number; name: string; amount: number }[]
  /** The skill in hand, chosen out of the menu, or null. */
  holding(): number | null
  /** Whether the acting pig is mid-swing — the ten-frame wind-up and the
   * attack clip together (lib/game/melee.ts). */
  swinging(): boolean
  /** What the last hand-to-hand strike measured — the blade's three points
   * and how near every other pig came, per axis (three/swing.ts). */
  strike(): unknown
  /** What the healing hands measured when they last landed — who stood where
   * against the cone, who was taken and what went back on
   * (lib/game/healing.ts). */
  heal(): unknown
  /** How many effect rings a blow has in the air (three/effects.ts). */
  effects(): number
  /** Where each of those rings is, game space and exe units (three/effects.ts). */
  ringsAt(): { x: number; y: number; z: number; radius: number; width: number; colour: [number, number, number] }[]
  /** Lay the effects out as the engine has them, or as if none were running: in a
   * pause, the same frozen world with them and without them (three/debug.ts). */
  paintEffects(live: boolean): void
  /** How many puffs of smoke a breaking has in the air (three/effects.ts). */
  smoke(): number
  /** …and how many sprites its fireball has (three/effects.ts). */
  fire(): number
  /** Each of those sprites as last drawn: WORLD space, with the colour it wears, five
   * bits a channel, and its cloud's age (three/effects.ts). */
  fireball(): { x: number; y: number; z: number; colour: [number, number, number]; age: number }[]
  /** Show those sprites as last laid out, or hide them, and nothing else
   * (three/effects.ts). */
  paintFireball(live: boolean): void
  /** …and each smoke-jet particle as last drawn: WORLD space, its jet, its
   * particle type (2 the head, 0x1E the trail), authored colour, age and drawn
   * width (three/effects.ts). */
  jets(): {
    x: number
    y: number
    z: number
    child: number
    type: number
    colour: [number, number, number]
    age: number
    width: number
  }[]
  /** Show the smoke-jet particles of the listed types as last laid out, hide
   * the rest, and nothing else (three/effects.ts). */
  paintJets(types: readonly number[]): void
  /** …and each puff of a burst as last drawn: WORLD space, with its stage's
   * authored colour, its age and drawn width (three/effects.ts). */
  puffs(): { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Show only the burst puffs of the listed authored colours as last laid out,
   * and hide every other effect (three/effects.ts). */
  paintPuffs(colours: readonly [number, number, number][]): void
  /** The rings of the effects alone, every sprite of theirs hidden, until a
   * `paintEffects`. */
  paintRings(): void
  /** Show a swamp death's streamers as last laid out, or hide them, and nothing
   * else (three/effects.ts). */
  paintStreamers(live: boolean): void
  /** …and each streamer particle as last drawn: WORLD space, its child, its
   * particle type (6 the head, 0x1E the trail), age and drawn width. */
  streamers(): { x: number; y: number; z: number; child: number; type: number; age: number; width: number }[]
  /** …and each puff of a gas cloud as last drawn: WORLD space, its authored
   * colour, age and drawn width (three/effects.ts). */
  gasPuffs(): { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Lay the coloured puffs — a mad pig's steam and snort, a fart — out as they
   * are, or as if none were up (three/colouredPuffArt.ts). */
  paintColouredPuffs(live: boolean): void
  /** Each of their particles as last drawn: WORLD space, with its authored
   * colour, age and drawn width (three/colouredPuffArt.ts). */
  colouredPuffs(): { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Lay the hooves' puffs out as they are, or as if none were up
   * (three/hoofPuffs.ts). */
  paintHoofPuffs(live: boolean): void
  /** Each of their sprites as last drawn: WORLD space, with its cloud's authored
   * colour and age (three/hoofPuffs.ts). */
  hoofPuffs(): { x: number; y: number; z: number; colour: [number, number, number]; age: number }[]
  /** Lay a hurt pig's puffs out as they are, or as if none were up
   * (three/hurtSmokeArt.ts). */
  paintHurtSmoke(live: boolean): void
  /** Each of their particles as last drawn: WORLD space, with its authored
   * colour, age and drawn width (three/hurtSmokeArt.ts). */
  hurtSmoke(): { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Every pig still smoking, by id, and the exe frames it has left
   * (lib/game/hurtSmoke.ts). */
  smoking(): { pig: number; left: number }[]
  /** Lay the damage numbers and their hearts out as they are, or as if none
   * were up (three/damageNumbers.ts). */
  paintNumbers(live: boolean): void
  /** Each number's point as last drawn: WORLD space, with what it says and its
   * age… */
  numbers(): { x: number; y: number; z: number; value: number; style: 'damage' | 'heal'; age: number }[]
  /** …and each heart, with its age, drawn width and the colour it was drawn in,
   * 0..1. */
  hearts(): { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the target markers out as they are, or as if none were up
   * (three/targetMarkerArt.ts). */
  paintTargetMarker(live: boolean): void
  /** Each of their particles as last drawn: WORLD space, with its age, drawn
   * width and the colour it was drawn in, 0..1 (three/targetMarkerArt.ts). */
  targetMarker(): { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the chimneys' smoke out as it is, or as if there were none
   * (three/chimneySmokeArt.ts). */
  paintChimneySmoke(live: boolean): void
  /** Each of its puffs as last drawn: WORLD space, with its age, drawn width and the
   * colour it was drawn in, 0..1 (three/chimneySmokeArt.ts). */
  chimneySmoke(): { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the fire-rain droplets' flames out as they are, or as if none were up
   * (three/dropletFlames.ts). */
  paintDropletFlame(live: boolean): void
  /** Each of their particles as last drawn: WORLD space, with its age, drawn
   * width and the colour it was drawn in, 0..1 (three/dropletFlames.ts). */
  dropletFlame(): { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the trails out as they are, or as if none were up (three/trailArt.ts). */
  paintTrails(live: boolean): void
  /** Each of their puffs as last drawn: WORLD space, with the id of its effect, its
   * age, drawn width and the colour it was drawn in, 0..1 (three/trailArt.ts). */
  trails(): { effect: number; x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Let a fire-rain droplet go a little over the ground at this point, from no
   * hand (lib/game/lobs.ts, `Lobs.drop`): its id, or null with no row. */
  sowDroplet(x: number, z: number): number | null
  /** Let the lob of this skill fall from no hand from `up` over the ground at
   * this point (lib/game/lobs.ts, `Lobs.drop`): its id, or null with no row. */
  letFall(skill: number, x: number, z: number, up: number): number | null
  /** What the map script is still holding back, and what is in the air. */
  script(): { absent: number[]; falling: number }
  /** How many bullets are in flight (three/shots.ts). */
  shots(): number
  /** Where the weapon in hand points, in the game's own angle units, or null
   * when nothing that aims is out (lib/game/aim.ts). */
  aim(): number | null
  /** How many grenades are in the air or lying about (three/grenades.ts). */
  grenades(): { x: number; y: number; z: number; fuse: number }[]
  /** How each planted charge is drawn: the y of its mesh's lowest corner. */
  charges(): { base: number }[]
  /** How many planted charges have a spark alight on the fuse (three/fuse.ts). */
  burning(): number
  /** Where each burning fuse's flame stands in the picture, in clip space. */
  fuseFlames(): { x: number; y: number; z: number }[]
  /** Every lob's mesh on the scene: the model's name off the drawn node,
   * where the node is and where its model −y (a rocket's nose) and its own +x
   * point, world space, and its geometry's extent in model units — which
   * tells the map's copy of a model from the hand's (three/grenades.ts). */
  lobMeshes(): {
    name: string
    x: number
    y: number
    z: number
    nose: { x: number; y: number; z: number }
    side: { x: number; y: number; z: number }
    box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
  }[]
  /** Take the lobs' meshes off the picture, or put them back, until the next
   * frame — drawn with and without, as `paintEffects` does for the effects. */
  paintLobs(live: boolean): void
  /** The GUIDED MISSILE as the engine has it — game space, its angles in
   * 4096ths — or null when none is up (lib/game/guided.ts). */
  missile(): GuidedState['missile']
  /** Take its body off the picture, or put it back; it stays until put
   * back (three/rocketArt.ts `show`). */
  paintMissile(live: boolean): void
  /** …and where its body is drawn, world space, or null when none is. */
  missileDrawn(): { x: number; y: number; z: number } | null
  /** Every rocket's mesh on the scene — the ROCKET's rounds and the GUIDED
   * and HOMING MISSILES: the model's name off the drawn node, where the node is and where
   * its nose and its own +x point, world space, and its geometry's extent in model units
   * (three/rocketArt.ts). */
  rocketMeshes(): {
    name: string
    x: number
    y: number
    z: number
    nose: { x: number; y: number; z: number }
    side: { x: number; y: number; z: number }
    box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
  }[]
  /** Take the rockets' meshes off the picture, or put them back; they stay
   * until put back. */
  paintRockets(live: boolean): void
  /** Where every shot's sphere is drawn, world space (three/shots.ts). */
  shotSpheres(): { x: number; y: number; z: number }[]
  /** Every mark hung over a projectile — the "!" over a laid mine, the
   * countdown over a fuse — what it reads and its anchor, world space
   * (three/projectileMarks.ts). */
  marks(): { text: string; x: number; y: number; z: number }[]
  /** Take the marks off the picture, or put them back, until the next frame. */
  paintMarks(live: boolean): void
  /** Every cross the targeting view has up: whose, its middle, world space, and its
   * colour, bytes (three/targetCrossArt.ts). */
  crosses(): { pig: number; x: number; y: number; z: number; colour: readonly [number, number, number] }[]
  /** Take the crosses off the picture, or put them back, until the next frame. */
  paintCrosses(live: boolean): void
  /** The barrel hung on one record's carrier, off the drawn nodes
   * (three/mountArt.ts), or null where it has none. */
  barrel(id: number): {
    turn: number
    tilt: number
    tip: { x: number; y: number; z: number }
    tipWorld: { x: number; y: number; z: number }
    hingeWorld: { x: number; y: number; z: number }
  } | null
  /** Take the barrels off the picture, or put them back. */
  paintBarrels(live: boolean): void
  /** A vehicle record's hull, off the drawn node (three/mountArt.ts): its own
   * length and width as unit vectors in game space, its length and origin in
   * world space, and the top and bottom of its own art, game space (Y-down).
   * Null where the record is not drawn. */
  hull(id: number): {
    along: { x: number; y: number; z: number }
    across: { x: number; y: number; z: number }
    centre: { x: number; y: number; z: number }
    alongWorld: { x: number; y: number; z: number }
    centreWorld: { x: number; y: number; z: number }
    art: { top: number; bottom: number }
  } | null
  /** Draw every hull level, or leaning again, until it is put back. */
  paintLean(live: boolean): void
  /** Take one record's hull off the picture, or put it back, until put back. */
  paintHull(id: number, live: boolean): void
  /** Switch the patch that fades what hides the acting pig, for this battle
   * (lib/game/patches.ts, `seeThrough`). */
  seeThrough(on: boolean): void
  /** Take the acting pig off the picture, or put it back — until the next
   * frame, which draws it as the battle says (three/battle/watch.ts). */
  paintActing(live: boolean): void
  /** …and every pig, the same way. */
  paintPigs(live: boolean): void
  /** Where a pig's head bone is drawn, world space; null for a pig with no
   * soldier. */
  headAt(id: number): Spot | null
  /** Every face roll from now on comes out `roll`, in [0, 1), or the stream
   * again on null (three/faces.ts). */
  pinFaceRolls(roll: number | null): void
  /** Draw a pig's face in these files until the next frame — the part not
   * named as rolled — or, with neither, its rolled face again. */
  paintFace(id: number, eyes?: EyesFile, mouth?: MouthFile): void
  /** The weapon in the acting pig's hand, off the drawn node (three/heldWeapon.ts):
   * its model's name and the centre and radius of its bounds, world space; null
   * when the hand is empty. */
  heldWeapon(): { name: string; x: number; y: number; z: number; radius: number; bone: number } | null
  /** Take the held weapons off the picture, or put them back. */
  paintHeld(live: boolean): void
  /** 50 JETPACK as drawn: the worn pack and the pack let go
   * (three/jetpackArt.ts), world space. */
  jetpackDrawn(): {
    worn: { name: string; x: number; y: number; z: number; radius: number; bone: number } | null
    pack: { name: string; x: number; y: number; z: number; radius: number } | null
  }
  /** Take one of its pictures off — `worn` or `pack`, the values
   * of three/jetpackArt.ts `JetpackPart` — or put it back. */
  paintJetpack(part: 'worn' | 'pack', live: boolean): void
  /** Lay its smoke out as it is, or as if none were up (three/packSmokeArt.ts). */
  paintPackSmoke(live: boolean): void
  /** Each particle of the smoke as last drawn: WORLD space, with the id of the effect
   * it is of, its age and drawn width (three/packSmokeArt.ts). */
  packSmoke(): { effect: number; x: number; y: number; z: number; age: number; width: number }[]
  /** 50's pack as the engine has it, or null when none is up. */
  jetpack(): JetpackState['pack']
  /** 58 AIR STRIKE's airships as drawn (three/airshipArt.ts): the model's name,
   * the centre and radius of its bounds, world space, and its hull's +x, game
   * space. */
  airshipsDrawn(): { name: string; x: number; y: number; z: number; radius: number; along: { x: number; y: number; z: number } }[]
  /** Take them off the picture, or put them back. */
  paintAirships(live: boolean): void
  /** The ambient airship as drawn (three/airshipArt.ts): the same reading,
   * and its hull's +z, game space, which its roll tips. */
  ambientDrawn(): {
    name: string
    x: number
    y: number
    z: number
    radius: number
    along: { x: number; y: number; z: number }
    across: { x: number; y: number; z: number }
  }[]
  /** Take it off the picture, or put it back. */
  paintAmbient(live: boolean): void
  /** …and as the engine has it, or null (lib/game/ambientAirships.ts). */
  ambient(): AmbientView | null
  /** …and every crate a blast threw or a downed one let fall, while it flies or
   * sinks (lib/game/wokenCrates.ts): its record's id, its centre, game space, and its
   * frames of sinking left. */
  wokenCrates(): { id: number; x: number; y: number; z: number; sinking: number }[]
  /** Let `skill`'s round go from no muzzle at `at`, game space, on the exe's
   * `aim` — 0x400 straight up — and no heading (lib/game/bullets.ts,
   * `Bullets.release`): false when `skill` is not a gun. */
  looseRound(skill: number, at: { x: number; y: number; z: number }, aim: number): boolean
  /** The animals as drawn (three/animalArt.ts): the model, and the centre and
   * radius of its bounds, game space. */
  animalsDrawn(): { name: string; x: number; y: number; z: number; radius: number }[]
  /** Take them off the picture, or put them back. */
  paintAnimals(live: boolean): void
  /** …and as the engine has them (lib/game/animalFlock.ts). */
  animals(): Animal[]
  /** …and the fish's leap points (lib/game/fishLeap.ts). */
  leapPoints(): LeapPoint[]
  /** Mines that have been trodden on and are counting down (lib/game/mines.ts). */
  mines(): { x: number; y: number; z: number; fuse: number; sinking: boolean }[]
  /** How many mine MODELS are on the scene, trodden and laid (three/mineArt.ts). */
  mineModels(): number
  /** Every laid mine's mesh on the scene: the model's name off the drawn node,
   * where the node is, world space, and its geometry's extent in model units
   * (three/mineArt.ts). */
  laidMines(): { name: string; x: number; y: number; z: number; box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } }[]
  /** Take the laid mines' meshes off the picture, or put them back. */
  paintLaid(live: boolean): void
  /** Every shadow on the scene: who cast it, the centre of its square on the
   * ground, world space, and its side (three/shadowArt.ts). */
  shadows(): { of: string; x: number; y: number; z: number; side: number }[]
  /** Take every shadow off the picture, or put them back. */
  paintShadows(live: boolean): void
  /** Every mark on the ground, a hoof's print or a scorch: its image, the centre of its
   * square, world space, its side and its alpha, 0..1 (three/groundMarkArt.ts). */
  groundMarks(): { id: number; image: string; x: number; y: number; z: number; side: number; opacity: number }[]
  /** Take every ground mark off the picture, or put them back. */
  paintGroundMarks(live: boolean): void
  /** Take the sky, the ground and the water off the picture, or put them back. */
  paintMap(live: boolean): void
  /** Whether this map built the water grid, and whether it is green — the
   * library's memory of the run included (three/waterGrid.ts). */
  water(): { drawn: boolean; green: boolean }
  /** Take the water grid off the picture, or put it back. */
  paintWater(live: boolean): void
  /** The tiles wearing the mine ground for the side whose turn it is — only a
   * nearby pig of the right class lights one (three/mineGround.ts). */
  mineGround(): { col: number; row: number }[]
  /** Where a tile's four corners land in the picture, in clip space. */
  tileOnScreen(col: number, row: number): { x: number; y: number; z: number }[] | null
  /** Where points of the game's space land in the picture, in clip space. */
  groundOnScreen(points: { x: number; y: number; z: number }[]): { x: number; y: number; z: number }[]
  /** Make the acting pig this class. */
  asClass(pigClass: number): void
  /** How many pairs of BOOTS are drawn — the renderer's word that a `remains`
   * event became art (three/remains.ts). */
  remains(): number
  /** …and how many DISGUISES — a hidden pig's decoy became art
   * (three/decoyArt.ts). */
  decoys(): number
  /** How full the power gauge is, 0..1, or null when nothing is charging
   * (lib/game/gauge.ts). */
  charging(): number | null
  /** Whether the acting pig may act: FIRE does nothing while it may not
   * (lib/game/mayAct.ts). */
  mayAct(): boolean
  /** Whether nobody drives: a door's clip, a wait for a still world, a turn spent
   * (lib/game/battle/view.ts, `locked`). */
  locked(): boolean
  /** What the acting pig's legs are at: in the air, in a standing jump's
   * crouch, getting up off a landing — none of the three on its feet — and
   * whether the jump has recharged (lib/game/locomotion.ts). */
  legs(): { airborne: boolean; crouching: boolean; gettingUp: boolean; jumpReady: boolean }
  /** Where the shot sequence has got to — 'fuse', 'wind' (a throw's clip is
   * on and the grenade not yet out), 'flight', or null when the pig is its
   * own again (lib/game/shot.ts). */
  firing(): string | null
  /** Every voice line the pigs have said, in order (audio/pigVoice.ts). */
  barks(): string[]
  /** The pigs with a line of their own still going (contracts/sound.ts). */
  speakers(): Pig['id'][]
  /** Whether the game is holding on what a blow left behind — the clock is
   * stopped and the camera is on the spot or on the crate coming down
   * (lib/game/aftermath.ts). */
  aftermath(): boolean
  /** The beat at the END of a turn — the exe's mode 13, the wait for
   * everything to stop, or 14, the same after a dying — and how many pigs it
   * is still waiting to see out of the water. Null while a turn is being
   * played (lib/game/walkAway.ts). */
  walkAway(): { swimming: number } | null
  /** The pig the turn's end watches, dying or left under twenty points — the
   * exe's mode 15 or 16 (lib/game/battle/hurtWatch.ts). Null when there is
   * none. */
  hurtWatch(): Pig['id'] | null
  /** The SERGEANT's own beat, between that wait and the handover — he says
   * well done for a kill and bad luck for a loss (lib/game/sergeant.ts). */
  sergeant(): boolean
  /** …and which of his lines have been played, as file paths (audio/sarge.ts). */
  sargeSpoken(): string[]
  /** The MISSION being over — the exe's mode 2, END OF GAME: whether it was won,
   * which pig the camera's tour is on and how long the beat has run. Null while
   * there is a game to play (lib/game/endOfGame.ts). */
  ending(): { won: boolean; watching: number; elapsed: number } | null
  /** How many of the map's mission targets are still standing: every dummy the
   * map carries, whether its script has placed it yet or not. */
  targetsLeft(): number
  /** The acting pig's pose from both ends of the chain — the engine's sampler
   * and the bone the mesh wears — for telling a frozen clip from a renderer that
   * is not applying one (three/battle.ts). */
  pose(): {
    clip: number | null
    elapsed: number
    /** What the keyframe head lifts the whole body by — the gait's BOB, which is
     * the only motion the rump has of its own (lib/game/clipPose.ts). */
    lift: number
    /** Every bone the MESH wears, HIR order: 0 the hip and the tail with it,
     * 1 the torso where the run cycle's swing lives, 9..14 the legs. */
    bones: [number, number, number, number][]
    foot: [number, number, number] | null
    drawn: [number, number, number, number] | null
  }
  /** Any pig's clip, off the snapshot, and every bone its MESH wears, HIR
   * order — what is drawn, for a pig nobody is driving (three/battle.ts). */
  poseOf(pig: Pig['id']): {
    clip: number | null
    elapsed: number
    bones: [number, number, number, number][]
  }
  /** Every pig's health, in turn order. Water takes FRACTIONS of a point
   * (lib/game/drowning.ts), so this is not always whole. */
  health(): { name: string; health: number }[]
  /** Where the chase camera actually is, world space. */
  camera(): { x: number; y: number; z: number }
  /** The matrices of a look at the world from anywhere, and the canvas's size:
   * what puts a point of the world on a pixel, for a paint check that needs to know
   * which pixel to read (e2e/002/seams.spec.ts). World space, as `camera()` is. */
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  /** That look, drawn once on the canvas, and what these pixels of it came out as.
   * The next frame draws over it, and nothing else about the battle moves.
   * `without` leaves these map records out of that one drawing, so a paint check
   * can read what stands behind a see-through edge (e2e/002/model-filter-paint.spec.ts). */
  pixelsFrom(
    eye: Spot,
    at: Spot,
    spots: readonly (readonly [number, number])[],
    without?: readonly MapObject['id'][]
  ): [number, number, number][]
  /** Stand a map record's drawn mesh at this point, game space (Y down), until
   * it is moved again. Only the drawing moves — nothing of the battle's own
   * state — so a paint check can stand a see-through prop under the water
   * (e2e/002/model-filter-paint.spec.ts). */
  placeProp(id: MapObject['id'], at: Spot): void
  /**
   * The dashboard's map, from the side it is drawn for: where it is centred
   * and turned, and one entry per marker on it.
   *
   * `blips` is already filtered by whose turn it is, so an espionage pig
   * missing from this list is the rule working (lib/game/scanner.ts).
   */
  map(): {
    eye: { x: number; z: number; heading: number }
    blips: { x: number; z: number; icon: string; colour: [number, number, number] }[]
  }
  /** Where it is LOOKING, as a unit vector — the rig eases its position and
   * not its aim, so a shake in the view lives here (three/debug.ts). */
  facing(): { x: number; y: number; z: number }
  /** WHICH of the rig's views put it there: `chase`, `face`, `melee`, `scope`, `press`,
   * the two a thrown weapon gets — `lob` and `throw` — or `ride`, which is the
   * camera off the pig altogether (three/chase.ts). */
  view(): string
  /** Whether the flight over the map looks at the acting pig (three/battle/survey.ts). */
  flownOnActing(): boolean
  /** WHERE the machine is thinking, and how much of it has come back
   * (lib/game/brainPort.ts, src/brain/). `remote` is whether the battle was
   * built with a port to the AI's own process at all. */
  brain(): { remote: boolean; asked: number; answered: number }
  /** Which building the acting pig is in and which it could jump into, by record
   * id, plus whether its model is drawn (three/battle.ts). */
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
  /** Whether one map record's art is on the map right now (three/props.ts,
   * `drawn`): false once it is taken off — a building that went up
   * (lib/game/wreck.ts) — or while the script holds it back. */
  propDrawn(id: number): boolean
  /** The sky dome: which mood loaded, how big it is, and how far its centre
   * has drifted off the camera — which is meant to be nothing (three/sky.ts).
   * Null on a map whose dome would not load. */
  sky(): { mood: string; triangles: number; skins: number; offEye: number; radius: number } | null
  /** Snow or rain and how much of it, or null on a map whose mood draws
   * neither (three/weather.ts). */
  weather(): { kind: string; flakes: number; layers: number; onScreen: number; fallen: number } | null
  /** Where each flake of it was last drawn, world space. */
  weatherDrawn(): { x: number; y: number; z: number }[]
  /** Take the snow or rain off the picture, or put it back: a paint check's
   * with and without (three/weather.ts). */
  paintWeather(live: boolean): void
  /** How many mines are drawn, and how many of those are TRODDEN ones wearing
   * the engine's own `WE_APMIN` out of the map's archive (three/mineArt.ts). */
  minesTripped(): number
  /** How long the last drawn frame took, seconds. Pairs with `facing()` to turn
   * a step into a RATE, which is the only way to measure judder on a machine
   * whose frame interval is itself uneven (three/debug.ts). */
  frame(): number
  /** How many steps the engine has run in this battle, and what is left of the
   * turn, seconds, the fraction with it. */
  clock(): { step: number; timeLeft: number }
  /** Every sound the battle has played, in order. */
  sounds(): string[]
  /** …and how each was placed: its volume after the duck and the distance, its
   * pan, the channel it took or null when it was dropped (audio/ears.ts). */
  heard(): HeardSound[]
  /** The squads as fielded: where each pig started, the class the map gave
   * it, its voice and the nation its name comes from (lib/game/game.ts,
   * `Pig`), and the art it wears. */
  squads(): {
    name: string
    /** Which nation this side wears, and the SKIN that picks its art — a
     * side's slot on the map says neither (lib/game/nations.ts). */
    nation: number
    skin: number
    pigs: {
      id: Pig['id']
      name: string
      voice: Pig['voice']
      origin: Pig['origin']
      /** The nation whose skins are on its mesh (three/squad.ts). */
      wears: Pig['nation'] | null
      pigClass: number
      art: string
      hat: boolean
      x: number
      z: number
      heading: number
    }[]
  }[]
  /** Whether the computer plays this battle on the campaign's second lap,
   * `[ai+0x509]` (lib/game/game.ts, `secondLap`). */
  secondLap(): boolean
  /** Which of its class's three models each pig was last drawn in, by name, and
   * how far in front of the camera it stood (three/battle/bodies.ts). */
  bodies(): { id: Pig['id']; model: string; depth: number }[]
  /** What the map's .POG put on the ground: how many records were drawn out
   * of how many, and where each one landed (game space, Y-down). */
  props(): {
    placed: number
    objects: number
    /** How many props are faded because they stand between the camera and the
     * pig (three/props.ts). */
    faded: number
    at: {
      name: string
      x: number
      y: number
      z: number
      /** False for a record on the map's list but not on the ground right now:
       * the script holding it back, or a crate taken on the proving ground. */
      visible: boolean
      order: number
      /** The texture each of its face groups is drawn in, off the mesh itself. */
      maps: string[]
      /** The sum of the colour bytes of its last group's texture. */
      texels: number
    }[]
  }
  /** Where a SIGN's board is in the frame, as fractions of the canvas, or null
   * if the record has no mesh. */
  boardOnScreen(id: number): { left: number; top: number; right: number; bottom: number } | null
  /** The level's opening drop: who is still coming down under a canopy, and
   * how far up. `running` false is what says the battle has begun — nothing
   * else moves until it has (lib/game/parachute.ts). */
  dropIn(): {
    running: boolean
    pigs: { name: string; y: number; landed: boolean; canopy: boolean }[]
  }
  /** Set the acting pig down somewhere, facing somewhere. Not a player move:
   * it exists so a spec can stage a situation it could not walk to. */
  warp(x: number, z: number, heading: number): void
  /** Start the turn now, skipping the beat at the top of it. A player does
   * this by pressing anything — but every key a player has also DRIVES the
   * pig, and a spec that wanted a running clock would have to move first and
   * measure after. This is that press without the pig moving. */
  beginTurn(): void
  /** …and the beat at the END of one, cut short the same way and for the same
   * reason: there is no player input for it at all, and a spec that is not about
   * the beat should not spend a second a turn on it (lib/game/walkAway.ts). */
  cutTurnBeat(): void
  /** Leave this many seconds on the turn clock (lib/game/game.ts
   * `hurryTurn`): the way a spec ends a turn whose pig can do nothing to end
   * it — one standing in the water, whose SKIP TURN is refused
   * (lib/game/battle/firing.ts). */
  hurryTurn(seconds: number): void
}

/** How a spec reads a frontend screen: the frontend draws on a canvas, so
 * there is no markup to assert on (ui/barScreen.ts). */
export interface BarScreenView {
  selected(): number
  labels(): string[]
  /** What each bar says on the RIGHT — null where it carries no setting. */
  values(): (string | null)[]
  /** Whether a bar is still turning over. A spec that presses during a flip
   * is pressing into a refusal, which is the machine working as designed. */
  flipping(): boolean
}

declare global {
  interface Window {
    pow?: {
      controller: Controller
      debug?: DebugHooks
      /** The main menu, while it is the view: which bar is lit, what the bars
       * say, and what each says on the right where it carries a setting. The
       * frontend draws on a canvas, so this is how a spec reads it
       * (docs/testing.md). */
      menu?: BarScreenView
      /** ONE PLAYER — NEW GAME, LOAD GAME, PROVING GROUND (ui/onePlayer.ts). */
      onePlayer?: BarScreenView
      /** OPTIONS — AUDIO, CONTROLS, CREDITS (ui/options.ts). */
      options?: BarScreenView
      /** VOLUME CONTROL over OPTIONS (ui/volumeControl.ts): the four rows and
       * what each prints, whether it is up at all, where the two knobs were
       * last drawn, the engine's levels, and every frontend sound played. */
      volumeControl?: BarScreenView & {
        open(): boolean
        knobs(): { master: { x: number; y: number }; sfx: { x: number; y: number } }
        engine(): { master: number; sfx: number; speech: boolean; mode: number }
        heard(): string[]
      }
      /** CONTROLLER SETUP (ui/controllerSetup.ts): the twelve rows, their keys
       * and pad lines, the window, the capture, the poster's frame and the
       * frontend's sounds. */
      controllerSetup?: BarScreenView & {
        pads(): (string | null)[]
        phase(): 'arriving' | 'here' | 'leaving' | 'gone'
        shown(): number[]
        armed(): boolean
        listening(): boolean
        poster(): number
        heard(): string[]
        keyBox(): { x: number; y: number; width: number; height: number }
      }
      /** CREDITS (ui/credits.ts): the 18 names and roles, the scroll's y in
       * the frontend's units, and the rows the last frame drew, in pixels. */
      credits?: BarScreenView & {
        phase(): CreditsPhase
        scroll(): FrontendUnits
        drawn(): DrawnCredit[]
      }
      /** LOAD GAME and SAVE ARMY — the eight slots (ui/slotScreen.ts). */
      loadScreen?: BarScreenView
      saveScreen?: BarScreenView
      /** CHEAT LEVEL SELECT — record 44, the seven boxes of the scrolling
       * list; `selected` is the cursor (ui/cheatLevelSelect.ts). */
      cheatLevelSelect?: BarScreenView
      /** PLAY TRAINING MISSION? — YES over NO (ui/confirmBox.ts). */
      askTraining?: BarScreenView
      /** REALLY QUIT? — record 24, YES over NO (ui/confirmBox.ts). */
      reallyQuit?: BarScreenView
      /** REALLY QUIT APP? — record 43, YES over NO (ui/confirmBox.ts). */
      reallyQuitApp?: BarScreenView
      /** ARE YOU SURE YOU WANT TO QUIT? — record 0, YES over NO
       * (ui/confirmBox.ts). */
      sureQuit?: BarScreenView
      /** The PIG MAP — which of the chain's phases is up (ui/pigMap.ts):
       * 'off', 'world', 'zoom' or 'region'. */
      pigMap?: { phase(): string; patches(): number; flags(): number }
      /** THE BATTLE itself: whether it is frozen, and a way to freeze it
       * without the keyboard (ui/battle.ts). */
      battle?: {
        paused(): boolean
        menu(): {
          row: number
          confirming: boolean
          yes: boolean
          master: number
          sfx: number
          speech: boolean
        } | null
        pause(wanted?: boolean): boolean
        /** The last battle put away as it last stood: what the load screen
         * after it lies over (ui/battle/lastScreen.ts). */
        lastScreen(): HTMLCanvasElement | null
      }
      /** The BRIEFING — whether the load is in and a key would start the
       * mission, and what its canvas was given since the page went up: the
       * page's name, the widest bar fill and the load stages counted
       * (ui/briefing.ts). */
      briefing?: { ready(): boolean; drawn(): { page: string | null; fill: number; steps: number; barNow: number; pressY: number | null } }
      /** THE LOAD SCREEN's grunt (ui/loadingPig.ts): the phase it is in
       * ('off' between crossings), the skin it last wore, the last frame it
       * drew, and one frame painted at once over black with the pig or
       * without — the screen is put up for it; `close` goes to the menu. */
      loadingPig?: {
        phase(): string
        skin(): number
        drawn(): CrossingDraw | null
        /** The model the grunt was last drawn in (lib/game/detailLevel.ts). */
        model(): string | null
        paint(skin: number, draw: CrossingDraw, pig: boolean): Promise<void>
        /** One frame of the dim (0x4820E0), 1..20, over a white screen. */
        paintDim(frame: number): void
        close(): void
      }
      /** THE DEBRIEF of a mission at `position`, put up directly — WON with
       * the five pigs' medal tallies summing to `earned`, or lost when `won`
       * is false
       * (ui/debrief.ts); `paint` draws it at once with the tokens at
       * `angle`, or without them, and the five rows or without them; `drawn`
       * names the rows the last paint blitted (a debug read); `close` goes to
       * the menu. */
      debrief?: {
        open(position: number, earned: number, won?: boolean): Promise<void>
        paint(angle: number, tokens: boolean, rows: boolean): void
        drawn(): DebriefRowDrawn[]
        close(): void
      }
      /** BATTLE RESULTS after a battle that is not the campaign, put up
       * directly over `results` (ui/battleResults.ts), as after a battle on
       * one machine unless `network`: `paint` draws it at once, `drawn` is what it says, `exits` the ways it was left since it
       * was opened, `close` goes to the menu. */
      results?: {
        open(page: ResultsPage, results: BattleResults, network?: boolean): Promise<void>
        paint(): void
        drawn(): ResultsDrawn | null
        exits(): PageExit[]
        close(): void
      }
      /** THE NEWSPAPER a campaign win prints, put up directly for `nation`
       * with the win's numbers (`paperFor`, lib/game/newspaper.ts); `ready` says
       * whether its three bitmaps are in and the next frame draws them. */
      paper?: {
        open(
          nation: number,
          lost: number,
          points: number,
          position: number,
          mapId: number
        ): void
        ready(): boolean
      }
      /** THE FILM PLAYER (ui/film.ts): `play` runs a list of films and lands
       * on the squad as the films after a win do; `playing` is the film on
       * the screen, `shown` the films the last list showed, `frame` the
       * frame drawn last and `sound` the seconds of soundtrack queued. */
      film?: {
        play(films: Film[]): void
        playing(): Film | null
        shown(): Film[]
        frame(): number
        sound(): number
      }
      /** THE COLD START (ui/coldStart.ts): the step on the screen, the steps
       * that showed, in order, and how long the picture stood (−1 before). */
      coldStart?: {
        step(): Film | ColdPicture | null
        shown(): (Film | ColdPicture)[]
        held(): number
      }
      /** THE TITLE SCREEN (ui/titleScreen.ts): whether it waits for its key,
       * how often it opened this launch, where PRESS, ANY and KEY were drawn
       * last, and the front end's sounds played so far. */
      title?: {
        up(): boolean
        opened(): number
        words(): WordPlace[]
        heard(): string[]
      }
      /** THE PRYING PIGS SHOW (ui/pryingPigsShow.ts, lib/game/pryingPigs.ts):
       * whether the flag `[0x5207AA]` is up, which visit to the frontend is
       * open, and the films the last show opened, in order. */
      pryingPigs?: {
        flag(): PryingFlag
        visit(): FrontendVisit
        shown(): Film[]
      }
      /** SELECT TEAM — the six armies (ui/teamScreen.ts), and the kind-2
       * machinery as the last frame drew it (ui/kindTwo.ts). */
      teamScreen?: BarScreenView & { machinery(): KindTwoMachinery }
      /** PLEASE NAME YOUR TEAM (ui/nameScreen.ts). `selected` is the exe's own
       * cursor — an index into the alphabet, or one of the three keys past its
       * end — and `type` is the remake's keyboard, which the original has no
       * way to offer. */
      nameScreen?: BarScreenView & { typed(): string; type(character: string): void }
      /** The PLAYER screen — the eight pigs and START MISSION
       * (ui/playerScreen.ts). `selected` is 0..7 a pig, then START. */
      /** The SQUAD screen, plus what its `pigpro` board is saying: the
       * team's tokens, then either the lit pig's lines or — while START
       * MISSION is lit — the next mission's name and number. */
      playerScreen?: BarScreenView & { board(): string[] }
      /** The PIG MENU over the squad — PROMOTE / SWAP POSITION / RENAME
       * (ui/pigMenu.ts); `open` says whether it is up at all. */
      pigMenu?: BarScreenView & { open(): boolean }
      /** CAREER PATH, a GRUNT's four ways out (ui/careerPath.ts). */
      careerPath?: BarScreenView & { open(): boolean }
      /** The frontend's one particle list (ui/particles/list.ts): how many
       * clouds and puffs, bursts and sparks and sparkles are on it, where each
       * sparkle stands, and a steam cloud, a burst of sparks or a sparkle
       * spawned at a point of the frontend's half-height space (with a drift,
       * for the first two). */
      frontendParticles?: {
        counts(): { clouds: number; puffs: number; bursts: number; sparks: number; sparkles: number }
        sparkles(): { x: number; y: number; age: number }[]
        steam(x: number, y: number, vx: number, vy: number): void
        sparks(x: number, y: number, vx: number, vy: number): void
        sparkle(x: number, y: number): void
      }
      /** The MULTI-PLAYER screen, read the same way (ui/multiPlayer.ts), and
       * every front-end sound played so far. */
      multiPlayer?: BarScreenView & { heard(): string[] }
      /** MULTI-PLAYER SELECT LEVEL (ui/levelSelect.ts): `selected` and `labels`
       * are the record's the cursor is in, the six items or the level list;
       * `rows` is both. `fields` is FIELD CONDITIONS' rows' states
       * (lib/game/fieldConditions.ts). `open` puts it up for a game of that
       * many sides; `stop` as the campaign's stop opens it, over the campaign
       * in play with the pigs of the slots `lost` gone and, slot by slot, of
       * `classes` (lib/game/campaignStop.ts). */
      levelSelect?: BarScreenView & {
        focus(): Focus
        rows(): { items: SelectRow[]; list: SelectRow[] }
        fields(): FieldStates
        open(sides: Game['playerCount']): void
        stop(lost: PigSlot[], classes?: SetUpPig['rank'][]): void
      }
      /** A MULTI-PLAYER side's PLAYER screen (ui/sideScreen.ts): `selected` is
       * 0..3 an action, then the five pigs; `board` the lit pig's lines;
       * `side` the side it is for; `sides` every side as it is set up;
       * `arrows` whether the lit pig's arrows are drawn. */
      sideScreen?: BarScreenView & {
        board(): string[]
        side(): number
        sides(): SetUpSide[]
        arrows(): boolean
        menu: BarScreenView & { open(): boolean }
      }
      /** NETWORK: CONNECT, record 47 (ui/network/connectScreen.ts). */
      netConnect?: BarScreenView & { type(char: string): void; entering(): boolean }
      /** NETWORK: GAMES, record 48 (ui/network/gamesScreen.ts). */
      netGames?: BarScreenView & { searching(): boolean }
      /** NETWORK: PLAYERS, record 49 (ui/network/playersScreen.ts). */
      netPlayers?: BarScreenView & {
        type(char: string): void
        line(): string
        log(): string[]
        lamps(): boolean[]
        held(): boolean
        hosting(): boolean
      }
      /** Where the frontend's furniture sits, live: nudge a piece in the
       * console and `print()` it back out to paste into ui/barScreen.ts.
       * Placing this art is eyework, the same as `pow.hud`. */
      screen?: { layout: unknown; print(): unknown; reset(): void }
      /** The dashboard's layout, live: nudge a piece in the console and
       * `print()` it back out to paste into ui/hud.ts. */
      hud?: {
        layout: unknown
        print(): unknown
        /** The aim dial as of its last picture (lib/game/aimDial.ts): a debug
         * read, which the dial's paint check does not stand on. */
        dial(): AimDial
      }
      /** The battle's sounds, live: list the bank, hear one, rebind a moment
       * to it and `print()` the table back out (audio/console.ts). Most of
       * that table is a name pick and only play can settle it. */
      sfx?: {
        list(filter?: string): { index: number; name: string }[]
        play(which: string | number): string | null
        /** Walk the bank hands-free, each sound held for its own length.
         * `pow.sfx.walk('L_')` is the launches, `walk(undefined, { fresh: true })`
         * is everything not heard yet; the handle stops it. */
        walk(
          filter?: string,
          opts?: { gap?: number; fresh?: boolean }
        ): { stop(): void; at(): string | null; heard(): string[] }
        /** …or step it by hand: `const g = pow.sfx.each('I_'); g.next()`.
         * `each(undefined, true)` skips what has already sounded. */
        each(
          filter?: string,
          fresh?: boolean
        ): Generator<{ index: number; name: string }, void, unknown>
        /** What is left to hear — the same list `fresh` walks. */
        left(filter?: string): { index: number; name: string }[]
        /** One more each time you ask: the generator kept for you, so the
         * console's up-arrow is the whole interface. */
        next(
          filter?: string,
          /** Skip what is already settled. TRUE by default; `false` steps all
           * ninety-nine in bank order. */
          fresh?: boolean
        ): { index: number; name: string } | null
        /** Start `next()` over. */
        rewind(): void
        /** Point `next()` at a list of FILE PATHS instead of at the bank —
         * a shortlist, stepped one key at a time. */
        queue(paths: readonly string[]): number
        /** Any audio file in the install, by path — the battle bank is not all
         * there is: `pow.sfx.file('FESounds/hiss1.wav')`. */
        file(path: string): Promise<string>
        now(): Record<string, unknown>
        set(
          moment: string,
          name: string | number,
          mix?: { volume?: number; pitch?: number; jitter?: number }
        ): string | null
        print(): Record<string, unknown>
      }
      /**
       * The SERGEANT, live — `pow.sarge.play(2, 1)` is the praise for a kill.
       *
       * Which of his 22 categories belongs to which moment is an EAR's
       * question and nobody else's: the lines carry no subtitles anywhere in
       * either text table, so listening is the only way to place one. Two are
       * built (lib/game/sergeant.ts); the other nineteen are decoded, written
       * up, and waiting for a moment to be pinned to (docs/history/turns.md).
       */
      sarge?: {
        /** By the exe's own SECTION argument, 0-based. */
        play(section: number, line: number): string
        /** …and by the FILE's number, which is what the folder shows: `file(3,
         * 1)` is SGEN0301, the praise. One higher than the section, always. */
        file(category: number, line: number): string
        stop(): void
        /** Whether a line of his is up. */
        saying(): boolean
        spoken(): string[]
        /** Settles once the line last asked for has started or been given up. */
        started(): Promise<void>
        /** What each of the 22 is, as far as the exe says — the MOMENT is read,
         * the WORDS are not, and no table in the game holds them. */
        list(): Record<number, string>
      }
      /** The level's MUSIC, live — which of the thirty clips is sounding, and
       * a way to hear any of them: `pow.music.play(7)`, `pow.music.turn(0)`,
       * `pow.music.stop()` (audio/music.ts). Which SET of four a side owns is
       * the one thing about it that has not been read, so this is how it gets
       * settled by ear. */
      music?: {
        play(clip: number): number
        turn(side: number): number
        stop(): void
        now(): { clip: number | null; track: string | null; played: number[] }
        /** Settles once the clip last asked for has started or been given up. */
        started(): Promise<void>
      }
      /** The FRONT END's music — Track02 on the menus and the debrief
       * (audio/frontMusic.ts): every play asked with its level, the track
       * asked and not yet ended or stopped, the one sounding, and the
       * keeper's count. */
      frontMusic?: {
        played(): { track: number; level: number }[]
        asked(): number | null
        sounding(): number | null
        count(): number
      }
      /** Console command: restart the battle on another map —
       * `pow.swapMap('ARTGUN')`. No argument lists what ships. */
      swapMap?(name?: string): Promise<boolean>
      /** The game's one audio context: whether it is running, how far its
       * own clock has got, and the focus gain the effects and the speech pass
       * through (audio/mixer.ts, `audioClock`). */
      audio?(): { state: AudioContextState; time: number; sound: number } | null
      /** Whether the pause menu's click has been loaded (audio/menuClick.ts). */
      pauseClickLoaded?(): boolean
      /** Open a battle on `map` from wherever the app is — `pow.open('ARTGUN')`
       * — with no campaign behind it and, unless `drop`, the squads already
       * standing. Resolves with the action's end: how it went and how long it
       * took (actions/actions.ts). The specs start here (`e2e/load.ts`). */
      open?(map: string, drop?: boolean): Promise<ActionEnd>
      /** Open a battle on the level GENERATE makes of `code`, the same way: two
       * players' sides, the same ones each time, coming down as they do there. */
      openGenerated?(code: GeneratedLevel['code']): Promise<ActionEnd>
      /** Console command: hand the machine's sides to the keyboard for THIS
       * battle — `pow.hotseat()` toggles, a boolean sets, and it lands on the
       * NEXT turn (the seat is decided at each handover). The next battle is
       * machine-on again (three/battle.ts). For testing weapons from both
       * ends; the original has no such thing. */
      hotseat?(on?: boolean): boolean
      /** Console command: put a line through the briefing bar —
       * `pow.say('USE SHIFT BUTTON TO JUMP THE GAP.')`. With no argument it
       * sends the tutorial's own line 227. The tutorial script drives the
       * same bar. */
      say?(text?: string): void
      /** The line on show in the briefing bar and where it starts, in pixels
       * right of its window's left edge; null with none (ui/briefingBar.ts). */
      barLine?(): { text: string; x: number } | null
      /** A network battle's link, or null in a battle of one machine: what the
       * battle is doing this frame — `Waiting`, `Local`, `Remote`, `Free` or
       * `Over` — and whether the frame is held (ui/network/battleLink.ts). */
      netBattle?(): { role: string; holding: boolean } | null
      /** A network battle's chat line: what is printed while it is open, or
       * null, and a character typed into it (lib/game/network/battleLine.ts). */
      chatLine?: { shown(): string | null; type(char: string): void }
      /** Every training clip spoken this battle, in order — the tutorial
       * script runs on speech, so this is how it is watched (ui/battle.ts). */
      spoken?(): number[]
      /** Which training clip the instructor is saying now, or 0 — no pig line
       * starts while he talks (audio/pigLines.ts). */
      saying?(): number
      /** Console command: put a skill in the acting pig's hands —
       * `pow.give(19)` for a grenade. The remake's own: no crate on the
       * training ground carries one, so nothing else can reach it. */
      give?(skill?: number, amount?: number): boolean
      /** Console command: go to one of the training ground's steps —
       * `pow.step(9)` for the bazooka, no argument to list them and say where
       * the battle stands (lib/game/training.ts). */
      step?(want?: number): Promise<number>
      /** Which map the battle is on. */
      map?(): string
      /** How many battle opens have begun since the app started — the
       * menus', `pow.open`'s and `pow.swapMap`'s alike. A spec counts what a
       * choice opened by it. */
      opens?(): number
    }
  }
}
