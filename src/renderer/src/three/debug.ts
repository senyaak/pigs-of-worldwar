// The window the e2e suite looks at the battle through (docs/testing.md).
//
// Everything the dashboard says, it says in brass and in the game's own
// letters, which no assertion can read; and a canopy coming down or a camera
// gliding is not something markup can show. So the STATE comes from here and
// the pixels are asserted separately.
//
// `warp` is the one write of WHERE. A spec that wants a pig in front of a
// particular wall cannot walk it there across a whole map, and doing so through
// the controller would test the walk rather than the wall. `asClass` is its twin
// for WHAT, for a subject only some classes meet on a map fielding none of them.

import type * as THREE from 'three'
import type { Game, Pig } from '../../../lib/game/game'
import type { GuidedState } from '../../../lib/game/guided'
import type { JetpackState } from '../../../lib/game/jetpack'
import type { PregameItem } from '../../../lib/game/pregameCard'
import type { Animal } from '../../../lib/game/animals'
import type { LeapPoint } from '../../../lib/game/fishLeap'
import type { AmbientView } from '../../../lib/game/ambientAirships'
import type { EyesFile, MouthFile } from '../../../lib/game/face/art'
import type { PigPlate } from '../contracts/overlay'
import type { HeardSound } from '../contracts/sound'
import type { TerrainQuery } from '../../../lib/game/terrain'
import { controller } from '../input/controller'
import { inWater } from '../../../lib/game/locomotion'
import { surfaceUnder } from '../../../lib/game/footsteps'
import type { DropIn } from '../../../lib/game/dropIn'
import type { MapProps } from './props'
import { boardOnScreen, boardTexels, drawnMaps } from './signBoards'
import type { Blip, Eye } from '../../../lib/game/scanner'
import { skinOf } from '../../../lib/game/nations'
import type { Squad } from './squad'
import type { JetpackPart } from './jetpackArt'
import { skillName } from '../../../lib/game/skills'

/** A held weapon as the scene draws it (`DebugParts.heldWeapon`), world space. */
export interface DrawnHeld {
  /** The node's own name: the `Chars/WEAPONS.MAD` model it was built from. */
  name: string
  x: number
  y: number
  z: number
  /** The radius of the sphere round its bounds. */
  radius: number
  /** Which of the pig's bones it hangs off, HIR order; −1 if none of them. */
  bone: number
}

/** 50 JETPACK as the scene draws it (`DebugParts.jetpackDrawn`), world space:
 * the pack on the acting pig's back, and the pack flying on its own
 * (three/jetpackArt.ts). Each null when nothing of it is drawn. */
export interface DrawnJetpackParts {
  worn: DrawnHeld | null
  pack: { name: string; x: number; y: number; z: number; radius: number } | null
}

/** A strike airship as the scene draws it (`DebugParts.airshipsDrawn`): its
 * model's name, the centre and radius of its bounds, world space, and the way
 * its hull's +x points, game space (Y-down) (three/airshipArt.ts). */
export interface DrawnAirship {
  name: string
  x: number
  y: number
  z: number
  radius: number
  along: { x: number; y: number; z: number }
}

/** An animal as the scene draws it (`DebugParts.animalsDrawn`). */
export interface DrawnAnimal {
  name: string
  x: number
  y: number
  z: number
  radius: number
}

/** The ambient airship as the scene draws it (`DebugParts.ambientDrawn`): a
 * strike airship's reading and its hull's +z, game space — which its roll
 * tips (lib/game/ambientAirships.ts, `AmbientView`). */
export interface DrawnAmbient extends DrawnAirship {
  across: { x: number; y: number; z: number }
}

/** What the acting pig's legs are at (`DebugParts.legs`). */
export interface ActingLegs {
  airborne: boolean
  crouching: boolean
  gettingUp: boolean
  jumpReady: boolean
}

/** A hull as the scene draws it (`DebugParts.hull`): which way its own axes
 * point, read off the drawn node. */
export interface DrawnHull {
  /** The model's +x (its length) and +z (its width), unit vectors, game space
   * (Y-down): a level hull's are both flat. */
  along: { x: number; y: number; z: number }
  across: { x: number; y: number; z: number }
  /** …its origin in game space: where the engine stood it, its height the
   * ground it was set down on (lib/game/hullSetDown.ts)… */
  centre: { x: number; y: number; z: number }
  /** …its length again in world space, where a lens stands (`lensFrom`)… */
  alongWorld: { x: number; y: number; z: number }
  /** …and its origin, world space, where a lens looks. */
  centreWorld: { x: number; y: number; z: number }
  /** The highest and the lowest of its own art's drawn corners, its barrel
   * not among them: game space, Y-down, so `top` is the smaller. */
  art: { top: number; bottom: number }
}

/** A barrel as the scene draws it (`DebugParts.barrel`). */
export interface DrawnBarrel {
  /** The carrier's yaw, radians — the box's own turn (lib/game/obstacles.ts). */
  turn: number
  /** The barrel's tilt, 4096ths of a circle, positive up. */
  tilt: number
  /** The drawn tip, game space (Y-down). */
  tip: { x: number; y: number; z: number }
  /** …and world space, where a lens stands (`lensFrom`). */
  tipWorld: { x: number; y: number; z: number }
  /** The drawn hinge, world space. */
  hingeWorld: { x: number; y: number; z: number }
}

export interface DebugParts {
  game: Game
  query: TerrainQuery
  squad: Squad
  dropIn: DropIn
  props: MapProps
  /** How many .POG records the map carried, against how many were drawn. */
  objectCount: number
  /** Which model each pig was last drawn in, and how far in front of the camera
   * it stood (three/battle/bodies.ts). */
  bodies: () => { id: number; model: string; depth: number }[]
  camera: THREE.Camera
  /** Draw the scene once through another lens, and the canvas it lands on: a paint
   * check's own look at something (e2e/002/seams.spec.ts). */
  drawThrough(lens: THREE.Camera): void
  canvas: HTMLCanvasElement
  /** Every sound the battle has played, in order — out of the sound domain
   * (contracts/sound.ts), because a spec cannot listen. */
  sounds: () => string[]
  /** …and where each one was: its volume, its pan, its channel. */
  heard: () => HeardSound[]
  /** How far the name plates are faded in, 0 to 255 (lib/game/platesUp.ts). */
  platesUp: () => number
  /** Whether a side is MISSING its turn — the card ">S MISSES A TURN!" is up
   * (lib/game/battle/missedTurn.ts). */
  missing: () => boolean
  /** Whether the battle takes a line of the sergeant's for still playing: it
   * holds the card at a turn's top (lib/game/battle/turnStart.ts). */
  sargeSpeaking: () => boolean
  /** Whether PIG SELECTION stands, under the SELECT PIG option
   * (lib/game/battle/selection.ts). */
  selecting: () => boolean
  pregame: () => PregameItem | null
  /** `gtext`, for naming what a pig is carrying. Empty on an install with
   * no strings, which is not a reason for the battle to refuse to run. */
  strings: () => string[]
  /** Whether a hand-to-hand swing is under way, wind-up included — a spec
   * cannot see the clip, and this is what says the pig is committed. */
  swinging: () => boolean
  /** What the last strike measured: where the blade was and how near every
   * other pig came, per axis (three/swing.ts). A miss has four ways of being
   * true and this is the only way to tell them apart. */
  strike: () => unknown
  /** What the last laying-on of HEALING HANDS measured: who stood where
   * against the cone, who was taken and what went back on
   * (lib/game/healing.ts, HealReport). A heal that did nothing has three ways
   * of being true — out of range, out of the arc, a body at its ceiling. */
  heal: () => unknown
  /** How many effect rings are alive (three/effects.ts): that a hit threw one.
   * Whether it was drawn is the canvas's to say (e2e/002/landing-dust.spec.ts). */
  effects: () => number
  /** Where each of those rings is, game space and exe units: what a paint check
   * needs to know where to look (e2e/002/landing-dust.spec.ts). */
  ringsAt: () => { x: number; y: number; z: number; radius: number; width: number; colour: [number, number, number] }[]
  /** Lay the effects out as the engine has them, or as if none were running. Next
   * frame's draw decides again, so this only holds in a pause: the same frozen
   * world with the effects and without them. */
  paintEffects: (live: boolean) => void
  /** …and how many puffs of smoke: a thing BREAKING throws those instead. */
  smoke: () => number
  /** …and how many sprites its FIREBALL has. */
  fire: () => number
  /** …and where each of them was last drawn, WORLD space, with its cloud's
   * authored colour and age: what a paint check needs to know where to look
   * (e2e/002/black-smoke.spec.ts). */
  fireball: () => { x: number; y: number; z: number; colour: [number, number, number]; age: number }[]
  /** Show those sprites as the last draw laid them, or hide them: in a pause, the
   * same frozen world with them and without them (three/effects.ts). */
  paintFireball: (live: boolean) => void
  /** …and where each smoke-jet particle was last drawn, WORLD space: which jet,
   * its particle type (2 the head, 0x1E the trail), its authored colour, age and
   * drawn width (e2e/002/bazooka-jets.spec.ts). */
  jets: () => {
    x: number
    y: number
    z: number
    child: number
    type: number
    colour: [number, number, number]
    age: number
    width: number
  }[]
  /** Show the smoke-jet particles of the listed types as the last draw laid
   * them, and hide the rest: in a pause, the same frozen world with a jet's head
   * or trail and without it (three/effects.ts). */
  paintJets: (types: readonly number[]) => void
  /** …and each puff of a burst as last drawn: WORLD space, with its stage's
   * authored colour, its age and drawn width (e2e/002/mortar-burst.spec.ts). */
  puffs: () => { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Show only the burst puffs of the listed authored colours as the last draw
   * laid them, and hide every other effect: in a pause, the same frozen world with
   * those puffs and with no effect at all (e2e/002/burst-colour.spec.ts). */
  paintPuffs: (colours: readonly [number, number, number][]) => void
  /** Show the effects' rings as the last draw laid them, and hide every sprite of the
   * effects (three/effects.ts). A `paintEffects` puts them back. */
  paintRings: () => void
  /** Show a swamp death's streamers as the last draw laid them, or hide them: in
   * a pause, the same frozen world with them and without them
   * (three/effects.ts). */
  paintStreamers: (live: boolean) => void
  /** …and where each of their particles was last drawn, WORLD space: which
   * child, its particle type (6 the head, 0x1E the trail), its age and drawn
   * width (e2e/002/swamp-streamers.spec.ts). */
  streamers: () => { x: number; y: number; z: number; child: number; type: number; age: number; width: number }[]
  /** …and where each puff of a gas cloud was last drawn, WORLD space, with its
   * authored colour, age and drawn width (e2e/002/gas-cloud.spec.ts). */
  gasPuffs: () => { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Lay the coloured puffs out as they are, or as if none were up: in a pause,
   * the same frozen world with them and without them (three/colouredPuffArt.ts). */
  paintColouredPuffs: (live: boolean) => void
  /** …and where each of their particles was last drawn, WORLD space, with its
   * authored colour, age and drawn width (e2e/002/madness-puffs.spec.ts). */
  colouredPuffs: () => { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Lay the hooves' puffs out as they are, or as if none were up: in a pause,
   * the same frozen world with them and without them (three/hoofPuffs.ts). */
  paintHoofPuffs: (live: boolean) => void
  /** …and where each of their sprites was last drawn, WORLD space, with its
   * cloud's authored colour and age (e2e/002/hoof-puff.spec.ts). */
  hoofPuffs: () => { x: number; y: number; z: number; colour: [number, number, number]; age: number }[]
  /** Lay a hurt pig's puffs out as they are, or as if none were up: in a pause,
   * the same frozen world with them and without them (three/hurtSmokeArt.ts). */
  paintHurtSmoke: (live: boolean) => void
  /** …and where each of their particles was last drawn, WORLD space, with its
   * authored colour, age and drawn width (e2e/002/hurt-smoke.spec.ts). */
  hurtSmoke: () => { x: number; y: number; z: number; colour: [number, number, number]; age: number; width: number }[]
  /** Every pig still smoking, and the exe frames it has left (lib/game/hurtSmoke.ts). */
  smoking: () => { pig: number; left: number }[]
  /** Lay the damage numbers and their hearts out as they are, or as if none were up
   * (three/damageNumbers.ts). */
  paintNumbers: (live: boolean) => void
  /** …and where each number's point was last drawn, WORLD space, with what it says and its
   * age, and each heart, with its age, drawn width and colour
   * (e2e/002/damage-number.spec.ts). */
  numbers: () => { x: number; y: number; z: number; value: number; style: 'damage' | 'heal'; age: number }[]
  hearts: () => { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the target markers out as they are, or as if none were up: in a
   * pause, the same frozen world with them and without them
   * (three/targetMarkerArt.ts). */
  paintTargetMarker: (live: boolean) => void
  /** …and where each of their particles was last drawn, WORLD space, with its
   * age, drawn width and the colour it was drawn in, 0..1
   * (e2e/002/target-marker.spec.ts). */
  targetMarker: () => { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the chimneys' smoke out as it is, or as if there were none: in a pause, the same
   * frozen world with it and without it (three/chimneySmokeArt.ts). */
  paintChimneySmoke: (live: boolean) => void
  /** …and where each of its puffs was last drawn, WORLD space, with its age, drawn width
   * and the colour it was drawn in, 0..1 (e2e/002/chimney-smoke.spec.ts). */
  chimneySmoke: () => { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the fire-rain droplets' flames out as they are, or as if none were up:
   * in a pause, the same frozen world with them and without them
   * (three/dropletFlames.ts). */
  paintDropletFlame: (live: boolean) => void
  /** …and where each of their particles was last drawn, WORLD space, with its
   * age, drawn width and the colour it was drawn in, 0..1
   * (e2e/002/droplet-flame.spec.ts). */
  dropletFlame: () => { x: number; y: number; z: number; age: number; width: number; colour: [number, number, number] }[]
  /** Lay the trails out as they are, or as if none were up (three/trailArt.ts). */
  paintTrails: (live: boolean) => void
  /** …and where each of their puffs was last drawn, WORLD space, with the id of its
   * effect, its age, drawn width and the colour it was drawn in, 0..1
   * (e2e/002/trail-paint.spec.ts). */
  trails: () => {
    effect: number
    x: number
    y: number
    z: number
    age: number
    width: number
    colour: [number, number, number]
  }[]
  /** Let a fire-rain droplet go from no hand, a little over the ground at this
   * point, as a shell or a fire bomb sows one (lib/game/lobs.ts, `Lobs.drop`):
   * nothing a player holds sows one yet (docs/facts/weapons/fire-rain-droplet.md).
   * Its id, or null when the row is missing. */
  sowDroplet: (x: number, z: number) => number | null
  /** Let the lob of this skill fall from no hand, with no speed, from `up` over
   * the ground at this point: a MINE SHELL's mine or a grenade coming down in
   * water after a flight of a known length (e2e/002/doused-mark.spec.ts). Its id,
   * or null when the row is missing. */
  letFall: (skill: number, x: number, z: number, up: number) => number | null
  /** What the map SCRIPT is still holding back, and what is in the air. */
  script: () => { absent: number[]; falling: number }
  /** How many bullets are in flight. */
  shots: () => number
  /** Where the weapon in hand points, or null when nothing aims. */
  aim: () => number | null
  /** How many grenades are in the air or lying about (three/grenades.ts). */
  grenades: () => { x: number; y: number; z: number; fuse: number }[]
  /** How each PLANTED charge is drawn: the y of its mesh's lowest corner
   * (three/grenades.ts). A fact about the mesh, so the engine's list cannot
   * answer for it. */
  charges: () => { base: number }[]
  /** How many planted charges have a FUSE alight (three/fuse.ts). A spark is a
   * sprite on a transparent quad, so nothing else can see one. */
  burning: () => number
  /** Where each burning fuse's flame stands in the picture, 0x3C over its charge
   * (lib/game/fuse.ts, `fuseSeat`), in clip space: x and y
   * −1..1 across the canvas, y up, and z past 1 behind the far plane. What a paint
   * check needs to know where to look (e2e/002/fuse.spec.ts). */
  fuseFlames: () => { x: number; y: number; z: number }[]
  /** Every lob's MESH on the scene: the model's name off the drawn node,
   * where the node is and where its model −y and its own +x point, WORLD
   * space, and its geometry's extent in model units (three/grenades.ts). */
  lobMeshes: () => {
    name: string
    x: number
    y: number
    z: number
    nose: { x: number; y: number; z: number }
    side: { x: number; y: number; z: number }
    box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
  }[]
  /** Take the lobs' meshes off the picture, or put them back, until the next
   * frame: a paint check's with and without (e2e/002/grenade-model.spec.ts). */
  paintLobs: (live: boolean) => void
  /** The GUIDED MISSILE as the engine has it — game space, its angles in
   * 4096ths — or null when none is up (lib/game/guided.ts). */
  missile: () => GuidedState['missile']
  /** Take its body off the picture, or put it back: a paint check's with
   * and without (three/rocketArt.ts `show`). Stays until put back. */
  paintMissile: (live: boolean) => void
  /** …and where its body is drawn, WORLD space, or null when none is. */
  missileDrawn: () => { x: number; y: number; z: number } | null
  /** Every rocket's MESH on the scene, the ROCKET's rounds and the GUIDED
   * MISSILE: the model's name off the drawn node, where the node is and where
   * its nose and its own +x point, WORLD space, and its geometry's extent in model units
   * (three/rocketArt.ts). */
  rocketMeshes: () => {
    name: string
    x: number
    y: number
    z: number
    nose: { x: number; y: number; z: number }
    side: { x: number; y: number; z: number }
    box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
  }[]
  /** Take the rockets' meshes off the picture, or put them back: a paint
   * check's with and without. Stays until put back. */
  paintRockets: (live: boolean) => void
  /** Where every shot's SPHERE is drawn, WORLD space (three/shots.ts) — a
   * round that wears a model has none. */
  shotSpheres: () => { x: number; y: number; z: number }[]
  /** Every mark hung over a projectile — what it reads and its anchor, WORLD
   * space (three/projectileMarks.ts). */
  marks: () => { text: string; x: number; y: number; z: number }[]
  /** Take the marks off the picture, or put them back — drawn with and
   * without, as `paintLobs` does for the lobs. */
  paintMarks: (live: boolean) => void
  /** Every cross the targeting view has up: whose, its middle, WORLD space, and its
   * colour, bytes (three/targetCrossArt.ts). */
  crosses: () => { pig: number; x: number; y: number; z: number; colour: readonly [number, number, number] }[]
  /** Take the crosses off the picture, or put them back, until the next frame. */
  paintCrosses: (live: boolean) => void
  /** The barrel hung on one record's carrier, read off the DRAWN nodes
   * (three/mountArt.ts): the carrier's yaw and the barrel's tilt as the scene
   * wears them, and where the drawn tip is, in game space and in world space.
   * Null where the record carries none. */
  barrel: (id: number) => DrawnBarrel | null
  /** Take the barrels off the picture, or put them back — drawn with and
   * without, as `paintLobs` does for the lobs. */
  paintBarrels: (live: boolean) => void
  /** A vehicle record's hull as the scene draws it (three/mountArt.ts), or any
   * other record's model the same way, or null where the record is not drawn. */
  hull: (id: number) => DrawnHull | null
  /** Draw every hull level, or leaning again — drawn with and without, until
   * it is put back. */
  paintLean: (live: boolean) => void
  /** Take one record's hull off the picture, or put it back — drawn with and
   * without, until it is put back. */
  paintHull: (id: number, live: boolean) => void
  /** Switch the patch that fades what hides the acting pig, for this battle
   * (lib/game/patches.ts, `seeThrough`). */
  seeThrough: (on: boolean) => void
  /** Take the ACTING pig's model off the picture, or put it back: drawn with
   * and without, as `paintLobs` does for the lobs. The next frame puts back
   * whatever the battle says (three/battle/watch.ts). */
  paintActing: (live: boolean) => void
  /** …and EVERY pig's, the same way: what a puff born inside a body is read
   * against (e2e/002/hurt-smoke.spec.ts). */
  paintPigs: (live: boolean) => void
  /** Where a pig's HEAD bone is drawn, world space, where a lens stands
   * (`lensFrom`); null for a pig no soldier was built for. */
  headAt: (id: number) => { x: number; y: number; z: number } | null
  /** Every face roll from now on comes out this, or the stream again on null
   * (three/faces.ts, `pin`). */
  pinFaceRolls: (roll: number | null) => void
  /** Draw a pig's face in these files until the next frame, or its rolled one
   * again (three/faces.ts, `paint`). */
  paintFace: (id: number, eyes?: EyesFile, mouth?: MouthFile) => void
  /** The weapon in the acting pig's hand, off the DRAWN node (three/heldWeapon.ts):
   * the model's name, the centre and radius of its bounds, world space, and the
   * bone it hangs off. Null when the hand is empty. */
  heldWeapon: () => DrawnHeld | null
  /** Take the held weapons off the picture, or put them back — drawn with and
   * without, as `paintLobs` does for the lobs. */
  paintHeld: (live: boolean) => void
  /** 50 JETPACK as drawn (three/jetpackArt.ts). */
  jetpackDrawn: () => DrawnJetpackParts
  /** 50's pack as the engine has it — game space — or null when none is up
   * (lib/game/jetpack.ts): what a spec waits on before a frozen read. */
  jetpack: () => JetpackState['pack']
  /** Take one of its pictures off, or put it back, until put back: a paint
   * check's with and without. */
  paintJetpack: (part: JetpackPart, live: boolean) => void
  /** Lay the jetpack's smoke out as it is, or as if none were up
   * (three/packSmokeArt.ts). */
  paintPackSmoke: (live: boolean) => void
  /** …and where each particle of it was last drawn, WORLD space, with the id of the
   * effect it is of, its age and drawn width (e2e/002/jetpack-art.spec.ts). */
  packSmoke: () => { effect: number; x: number; y: number; z: number; age: number; width: number }[]
  /** 58 AIR STRIKE's airships as drawn (three/airshipArt.ts). */
  airshipsDrawn: () => DrawnAirship[]
  /** Take them off the picture, or put them back. */
  paintAirships: (live: boolean) => void
  /** The ambient airship as drawn, and its hull's +z too (three/airshipArt.ts). */
  ambientDrawn: () => DrawnAmbient[]
  /** Take it off the picture, or put it back. */
  paintAmbient: (live: boolean) => void
  /** …and as the engine has it, or null (lib/game/ambientAirships.ts). */
  ambient: () => AmbientView | null
  /** …and every crate a blast threw or a downed one let fall, while it flies or
   * sinks (lib/game/wokenCrates.ts): its record's id, its centre and its frames of
   * sinking left (e2e/002/ambient-airship-wreck.spec.ts). */
  wokenCrates: () => { id: number; x: number; y: number; z: number; sinking: number }[]
  /** Let a gun's round go from no muzzle, at a point of game space on the exe's
   * aim, as a super grenade's burst lets its ten go (lib/game/bullets.ts,
   * `Bullets.release`): what can reach the ambient airship high over the map
   * (e2e/002/ambient-airship-hit.spec.ts). False when `skill` is not a gun. */
  looseRound: (skill: number, at: { x: number; y: number; z: number }, aim: number) => boolean
  /** The animals as drawn (three/animalArt.ts): the model and the centre and
   * radius of its bounds, game space. */
  animalsDrawn: () => DrawnAnimal[]
  /** Take them off the picture, or put them back. */
  paintAnimals: (live: boolean) => void
  /** …and as the engine has them, every one, drawn or not (lib/game/animalFlock.ts). */
  animals: () => Animal[]
  /** …and the fish's leap points (lib/game/fishLeap.ts). */
  leapPoints: () => LeapPoint[]
  /** Mines that have been trodden on and are counting down. Nothing is DRAWN for
   * a buried one unless somebody can SEE it, so this is the only way a spec can
   * find one at all (lib/game/mines.ts). */
  mines: () => { x: number; y: number; z: number; fuse: number; sinking: boolean }[]
  /** How many mine MODELS are on the scene, trodden and laid (three/mineArt.ts). */
  mineModels: () => number
  /** Every LAID mine's mesh on the scene: the model's name off the drawn node,
   * where the node is, world space, and its geometry's extent in model units
   * (three/mineArt.ts). */
  laidMines: () => { name: string; x: number; y: number; z: number; box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } }[]
  /** Take the laid mines' meshes off the picture, or put them back; it stays
   * until put back (e2e/002/laid-mine-model.spec.ts). */
  paintLaid: (live: boolean) => void
  /** Every shadow on the scene: who cast it, the centre of its square on the
   * ground, world space, and its side (three/shadowArt.ts). */
  shadows: () => { of: string; x: number; y: number; z: number; side: number }[]
  /** Take every shadow off the picture, or put them back; it stays until put
   * back (e2e/002/shadow.spec.ts). */
  paintShadows: (live: boolean) => void
  /** Every mark on the ground, a hoof's print or a scorch: its image, the centre of its
   * square, world space, its side and its alpha, 0..1 (three/groundMarkArt.ts). */
  groundMarks: () => { id: number; image: string; x: number; y: number; z: number; side: number; opacity: number }[]
  /** Take every ground mark off the picture, or put them back; it stays until
   * put back (e2e/002/hoofprints.spec.ts). */
  paintGroundMarks: (live: boolean) => void
  /** Take the sky, the ground and the water off the picture, or put them back: a ring
   * is seen from below, where the map would hide it, and its light is told on the one
   * flat colour behind the scene (e2e/002/ring-side.spec.ts). */
  paintMap: (live: boolean) => void
  water: () => { drawn: boolean; green: boolean }
  paintWater: (live: boolean) => void
  /** The tiles wearing the mine ground: what the side whose turn it is can see of
   * the field (three/mineGround.ts). */
  mineGround: () => { col: number; row: number }[]
  /** Where a tile's four corners land in the picture, in clip space: x and y −1..1
   * across the canvas, y up. What a paint check needs to know where to look. */
  tileOnScreen: (col: number, row: number) => { x: number; y: number; z: number }[] | null
  /** Where points of the game's space land in the picture, in the same clip
   * space: for a paint check that looks inside a tile, not only at its corners. */
  groundOnScreen: (points: { x: number; y: number; z: number }[]) => { x: number; y: number; z: number }[]
  /** Make the acting pig this class, for what a class is gated on. */
  asClass: (pigClass: number) => void
  /** The dashboard's map from the side it is drawn for (lib/game/scanner.ts). */
  map: () => { eye: Eye; blips: Blip[] }
  /**
   * …and how many of those are TRODDEN ones, which wear a different model.
   *
   * The only way to tell that the engine's own `WE_APMIN` actually arrived: it
   * comes out of the MAP's archive rather than the weapon one, and a map loader
   * that failed to pick it up would draw NOTHING and say nothing about it
   * (lib/game/ammo.ts).
   */
  minesTripped: () => number
  /** How many pairs of BOOTS are drawn — the renderer's word that a `remains`
   * event became art (three/remains.ts). The engine's event fired for days
   * while nothing was drawn, which is what this counter is for. */
  remains: () => number
  /** …and how many DISGUISES are drawn — the same word for the decoys
   * (three/decoyArt.ts). */
  decoys: () => number
  /** How full the power gauge is, 0..1, or null when nothing charges. */
  charging: () => number | null
  /** Whether the acting pig may act: FIRE does nothing while it may not
   * (lib/game/mayAct.ts). */
  mayAct: () => boolean
  /** Whether nobody drives (lib/game/battle/view.ts, `locked`). */
  locked: () => boolean
  /** What the acting pig's legs are at (lib/game/locomotion.ts): in the air, in
   * a standing jump's crouch, getting up off a landing, and whether the jump
   * has recharged. */
  legs: () => ActingLegs
  /** Where the shot SEQUENCE has got to: the fuse, the flight, or nothing at
   * all (lib/game/shot.ts). */
  firing: () => string | null
  /** Every voice line the pigs have said, in order — the only way a spec can
   * hear one (audio/pigVoice.ts). */
  barks: () => string[]
  /** The pigs with a line of their own still going, from the ask to the end or
   * the cut: a line ends on the sound's own time, so this is how a spec waits
   * for it (contracts/sound.ts, `speakers`). */
  speakers: () => Pig['id'][]
  /**
   * How long the LAST drawn frame took, seconds — the very delta the battle's
   * own `onFrame` was handed (three/battle.ts).
   *
   * A spec watching the view cannot time its own samples: it reads in a
   * `requestAnimationFrame` callback of its own, which runs AFTER the battle's,
   * so the gap between two of its readings is the frame interval plus however
   * much the app's work varied. That difference is what made
   * `002/camera-smooth.spec.ts` fail on a busy machine and pass on a quiet one —
   * the camera was smooth in TIME and the ruler was not. Paired with the
   * displacement it produced, this turns a step into a rate.
   */
  frame: () => number
  /** How many steps the engine has run in this battle, and what is left of the
   * turn, seconds, the fraction with it — `hud().seconds` is whole ones
   * (lib/game/snapshot.ts). */
  clock: () => { step: number; timeLeft: number }
  /**
   * The SHELTER the acting pig is in, the one it could jump into, and whether its
   * model is on the scene at all (lib/game/indoors.ts).
   *
   * Being inside is invisible by design — the pig is not drawn — so nothing a
   * spec can look at says whether it worked. `drawn` is the mesh's own answer,
   * which is the half a screenshot could not be held to either.
   */
  shelter: () => { inside: number | null; doorway: number | null; drawn: boolean }
  /**
   * The SKY, and null on a map whose dome would not load (three/sky.ts).
   *
   * The dome is drawn behind everything and centred on the eye, so how much of
   * it a screenshot catches is whatever the terrain does not cover — a band
   * over one map and nothing at all over another. What a spec can hold it to
   * is this: which mood loaded, that it is the whole dome, and that its centre
   * has not drifted off the camera.
   */
  sky: () => { mood: string; triangles: number; skins: number; offEye: number; radius: number } | null
  /** Snow or rain and how much of it, or null on a map whose mood draws
   * neither — which is most of them (three/weather.ts). */
  weather: () => {
    kind: string
    flakes: number
    layers: number
    onScreen: number
    fallen: number
  } | null
  /** Where each flake of it was last drawn, world space (three/weather.ts). */
  weatherDrawn: () => { x: number; y: number; z: number }[]
  /** Take the snow or rain off the picture, or put it back: in a pause, the
   * same frozen world with it and without it (three/weather.ts). */
  paintWeather: (live: boolean) => void
  /** Whether the beat after a blow is still running. */
  aftermath: () => boolean
  /**
   * WHICH WAY the camera is pointing at the pig from, this frame — one of the
   * rig's views (three/chase.ts).
   *
   * A screenshot cannot be held to a camera and a position alone cannot say
   * WHY the camera is where it is: the two a thrown weapon gets differ by a
   * lift and a distance, which the terrain clamp can eat on a slope.
   */
  view: () => string
  /** Whether the flight over the map looks at the acting pig (three/battle/survey.ts). */
  flownOnActing: () => boolean
  /**
   * **WHERE THE MACHINE IS THINKING**, and how much of it has come back.
   *
   * The whole point of the AI's own process is invisible from the picture:
   * the game simply stops stuttering. So the counts are the evidence — an
   * `answered` that climbs is a brain in `src/brain/` that is being asked and
   * is replying, and a spec can hold the app to it (lib/game/brainPort.ts).
   */
  brain: () => { remote: boolean; asked: number; answered: number }
  /** The beat at the END of a turn, and how many pigs are still in the water
   * (lib/game/walkAway.ts). Null while a turn is being played. */
  walkAway: () => { swimming: number } | null
  /** The pig the turn's end watches, dying or left under twenty points —
   * the exe's mode 15 or 16 (lib/game/battle/hurtWatch.ts) — or null. */
  hurtWatch: () => Pig['id'] | null
  /** The SERGEANT's own beat, between that wait and the handover
   * (lib/game/sergeant.ts). */
  sergeant: () => boolean
  /** …and every line of his that has been played (audio/sarge.ts). */
  sargeSpoken: () => string[]
  /** The MISSION being over: whether it was won, which pig the tour is on and
   * how long it has been running (lib/game/endOfGame.ts). Null while there is a
   * game to play — and the only thing on this surface that says the training
   * ground ever finishes, since the ending is a camera and a voice. */
  ending: () => { won: boolean; watching: number | null; elapsed: number } | null
  /** How many of the map's mission targets are still standing — every dummy it
   * carries, placed or not. What the ending is measured by. */
  targetsLeft: () => number
  /** The acting pig's pose from both ends: the engine's sampler and the bone the
   * mesh is wearing (three/battle.ts). */
  pose: () => {
    clip: number | null
    elapsed: number
    /** What the keyframe head is lifting the whole body by, model units — the
     * gait's bob, on the root bone. */
    lift: number
    /** Every bone the MESH is wearing, HIR order — 0 the hip, 1 the torso, 2 the
     * head, 9..14 the legs. */
    bones: [number, number, number, number][]
    foot: [number, number, number] | null
    drawn: [number, number, number, number] | null
  }
  /** Any pig's clip, off the snapshot, and every bone its MESH is wearing —
   * for a pig nobody is driving (e2e/002/idle-stance.spec.ts). */
  poseOf: (pig: Pig['id']) => {
    clip: number | null
    elapsed: number
    bones: [number, number, number, number][]
  }
  /** End that beat now — what a spec does so it is not paying for one it is not
   * testing (lib/game/battle.ts). */
  cutTurnBeat: () => void
  warp: (x: number, z: number, heading: number) => void
  /** Console command, not a spec hook: hand the machine's sides to the
   * keyboard for THIS battle (three/battle.ts). No argument toggles; returns
   * where it stands. */
  hotseat: (on?: boolean) => boolean
  /** Throw the first living NON-acting pig at a grenade's full knock, 45°
   * along bearing 0 (three/battle.ts). The flung-pig PAINT spec's trigger:
   * nothing else a spec can reach flings anybody but the acting pig on
   * demand. Returns who was thrown and from where, or null on a one-pig
   * map. */
  flingOther: (speed?: number, spin?: number) => { pig: number; x: number; z: number } | null
  /** Stand this pig on the ground at (x, z), past the map's edge included, as a
   * throw leaves one (e2e/002/hull-toss.spec.ts). Staging, like `fell`. */
  standPig: (pig: Pig['id'], x: number, z: number) => void
  /** Park this hull at (x, z) at this box yaw, set down on the ground there: near
   * the edge is a long drive from where any map puts one. Staging. */
  parkHull: (id: number, x: number, z: number, turn: number) => void
  /** Knock this breakable loose with this motion, world units a frame and a spin
   * (lib/game/wokenPieces.ts). Staging: a blow gives a piece no motion of a
   * spec's choosing. */
  wakePiece: (
    id: number,
    velocity: { x: number; y: number; z: number },
    spin: { x: number; y: number; z: number }
  ) => void
  /** Bring this pig down with nobody's blow behind it: the turn is not spent, so
   * a paint spec can look at the empty spot from the view it had
   * (e2e/002/proving-dummies.spec.ts). */
  fell: (pig: Pig['id']) => void
  /** Take these points off this pig through the damage path, with nobody's
   * blow behind it, as a fall's are taken (lib/game/falling.ts): the turn is
   * not spent, and the turn's end sees the pig hurt (lib/game/reaction.ts). */
  wound: (pig: Pig['id'], points: Pig['health']) => void
  /** Put the gas's bite on this pig (lib/game/poison.ts). */
  poison: (pig: Pig['id']) => void
  /** …and the freeze's bit (lib/game/freeze.ts). */
  freeze: (pig: Pig['id']) => void
  /** …and the madness, touched and released (lib/game/madness.ts). */
  madden: (pig: Pig['id']) => void
  /** Each living pig's plate, in a view this big and with no lift over the
   * crown (three/squad.ts): where a pig stands on the screen. */
  plates: (width: number, height: number) => PigPlate[]
}

/** Hang the battle's debug surface off `window.pow`, keeping whatever else
 * is already there (the controller, the map selector, the HUD layout). */
export function exposeBattleDebug(parts: DebugParts): void {
  const { game, query, squad, dropIn, props, camera } = parts
  /** The chase's own lens, stood somewhere else: the chase is not touched. */
  const lookFrom = (eye: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }): THREE.Camera => {
    const lens = camera.clone()
    lens.position.set(eye.x, eye.y, eye.z)
    lens.lookAt(at.x, at.y, at.z)
    lens.updateMatrixWorld(true)
    return lens
  }
  window.pow = {
    ...(window.pow ?? { controller }),
    // Beside `debug`, not in it: it is a play convenience like `pow.swapMap`,
    // and rebuilt with the scene — so the next battle starts machine-on.
    hotseat: parts.hotseat,
    debug: {
      currentPig: () => ({ x: game.currentPig.position.x, z: game.currentPig.position.z }),
      currentHeading: () => game.currentPig.heading,
      flingOther: parts.flingOther,
      standPig: parts.standPig,
      parkHull: parts.parkHull,
      wakePiece: parts.wakePiece,
      fell: parts.fell,
      wound: parts.wound,
      poison: parts.poison,
      freeze: parts.freeze,
      madden: parts.madden,
      faces: () =>
        squad.members.map((soldier) => ({ id: soldier.pig.id, name: soldier.pig.name, ...soldier.face() })),
      plates: parts.plates,
      // What a hoof landing NOW would sound like — the tile the pig is over with
      // its feet down, the default arm with them held up, which is the
      // footstep's own question (lib/game/footsteps.ts).
      surface: () => surfaceUnder(query, game.currentPig),
      /** Whose turn it is and how it stands. */
      hud: () => ({
        turn: game.turn,
        side: game.currentPlayer.name,
        pig: game.currentPig.name,
        health: game.currentPig.health,
        seconds: Math.max(0, Math.ceil(game.timeLeft)),
        // IN the water, not merely OVER it — the pig's feet against the
        // waterline (lib/game/locomotion.ts `inWater`), which is the same
        // question the water's damage and the end-of-turn swim ask. Asking the
        // landscape alone, this said a pig standing on CAMP's bridge was
        // swimming, and a spec written against it would have been told the bug
        // play reported was working as intended.
        swimming: inWater(
          query,
          game.currentPig.position.x,
          game.currentPig.position.z,
          game.currentPig.position.y
        ),
        plates: parts.platesUp(),
        starting: game.starting,
        startingSettled: game.startingSettled && !parts.sargeSpeaking(),
        missing: parts.missing(),
        selecting: parts.selecting(),
        pregame: parts.pregame()
      }),
      currentNodeY: () => squad.of(game.currentPig.id)?.node.position.y ?? 0,
      /** Where a pig's MESH stands — the drawn node, not the engine's body.
       * The difference is exactly what a spec that reads only the engine can
       * never see, and it cost a session: the tumbles moved a thrown pig 1700
       * units while its mesh stood still (three/battle.ts, the snapshot
       * placement loop). A paint-side read, in the spirit of the rule that a
       * debug read is not a paint check. */
      nodeAt: (id: number) => {
        const node = squad.of(id)?.node
        return node
          ? { x: node.position.x, y: node.position.y, z: node.position.z, yaw: node.rotation.y }
          : null
      },
      /** What the acting pig is carrying, in its slots' order, rising by skill:
       * the skill's id, its name, and how many (−1 is unlimited, which is
       * everything on the training ground). */
      carrying: () =>
        game.currentPig.carrying.map((slot) => ({
          skill: slot.skill,
          name: skillName(parts.strings(), slot.skill),
          amount: slot.amount
        })),
      /** The skill chosen out of the menu, or null for empty hands. */
      holding: () => game.currentPig.holding,
      /** Whether the acting pig is mid-swing: the ten-frame wind-up and the
       * attack clip together (lib/game/melee.ts). */
      swinging: () => parts.swinging(),
      /** Where the blade was on the last strike, and how near everyone came:
       * `gap.x`/`gap.z` against 170, `gap.y` against 360, `degrees` against
       * 67.5. Whichever is over is the reason nothing was hit. */
      strike: () => parts.strike(),
      /** Who the healing hands measured when they last landed, who they took
       * and what went back on — `distance` against 1024, `degrees` against
       * 45, `amount` 0 for a body already at its ceiling. */
      heal: () => parts.heal(),
      /** How many rings a blow has in the air — two or three per hit, for
       * about half a second (lib/game/effects.ts). */
      effects: () => parts.effects(),
      ringsAt: () => parts.ringsAt(),
      paintEffects: (live) => parts.paintEffects(live),
      /** How many puffs of smoke are up — fourteen per thing broken or blown
       * up, over three bursts (lib/game/effects.ts). */
      smoke: () => parts.smoke(),
      /** …and how many sprites the FIREBALL has: a hundred and forty at the
       * peak, over two clouds a frame apart (lib/game/cloud.ts). */
      fire: () => parts.fire(),
      fireball: () => parts.fireball(),
      paintFireball: (live) => parts.paintFireball(live),
      /** The particles of the smoke jets: a grey head of three a jet, for
       * fifty frames, and the trail it lays in the row's colour
       * (lib/game/smokeJets.ts). */
      jets: () => parts.jets(),
      paintJets: (types) => parts.paintJets(types),
      /** The puffs of the bursts: fourteen on a mortar's first frame, none on a
       * grenade's (lib/game/effects.ts). */
      puffs: () => parts.puffs(),
      paintPuffs: (colours) => parts.paintPuffs(colours),
      paintRings: () => parts.paintRings(),
      /** A swamp death's streamers: three to seven children, a head of three
       * and a trail of up to thirty particles each (lib/game/streamers.ts). */
      paintStreamers: (live) => parts.paintStreamers(live),
      streamers: () => parts.streamers(),
      /** The puffs of the gas clouds: up to seventeen a cloud
       * (lib/game/gasPuffs.ts). */
      gasPuffs: () => parts.gasPuffs(),
      /** A mad pig's red steam and snort and the green of a fart
       * (lib/game/hurtPuff.ts). */
      paintColouredPuffs: (live) => parts.paintColouredPuffs(live),
      colouredPuffs: () => parts.colouredPuffs(),
      /** The puffs the hooves throw: twenty sprites a step on grass, sand,
       * water, snow or ice, for five frames (lib/game/hoofPuff.ts). */
      paintHoofPuffs: (live) => parts.paintHoofPuffs(live),
      hoofPuffs: () => parts.hoofPuffs(),
      /** The puffs a hurt pig lets go: five grey particles each, effect 0x26
       * (lib/game/hurtPuff.ts), and who is smoking (lib/game/hurtSmoke.ts). */
      paintHurtSmoke: (live) => parts.paintHurtSmoke(live),
      hurtSmoke: () => parts.hurtSmoke(),
      smoking: () => parts.smoking(),
      /** The damage numbers, effect 0x35, and the hearts a heal's lets rise
       * (lib/game/damage.ts). */
      paintNumbers: (live) => parts.paintNumbers(live),
      numbers: () => parts.numbers(),
      hearts: () => parts.hearts(),
      /** The marker a placed target leaves, effect 5: five rings of forty
       * puffs (lib/game/targetMarker.ts). */
      paintTargetMarker: (live) => parts.paintTargetMarker(live),
      targetMarker: () => parts.targetMarker(),
      /** The smoke of a chimney, effect 0x3B (lib/game/chimneySmoke.ts). */
      paintChimneySmoke: (live) => parts.paintChimneySmoke(live),
      chimneySmoke: () => parts.chimneySmoke(),
      /** The fire-rain droplets' flames, effect 0x23 (lib/game/dropletFlame.ts),
       * and a droplet sown to burn one. */
      paintDropletFlame: (live) => parts.paintDropletFlame(live),
      dropletFlame: () => parts.dropletFlame(),
      /** The trails of everything in flight, effects 0x14..0x17 and 0x1B
       * (lib/game/trailMap.ts). */
      paintTrails: (live) => parts.paintTrails(live),
      trails: () => parts.trails(),
      sowDroplet: (x, z) => parts.sowDroplet(x, z),
      letFall: (skill, x, z, up) => parts.letFall(skill, x, z, up),
      /** The records still off the map, and how many crates are coming down
       * under a canopy right now (lib/game/script.ts). */
      script: () => parts.script(),
      /** Bullets still flying. Every one comes down or leaves the map, so this
       * goes back to zero on its own (lib/game/roundFlight.ts). */
      shots: () => parts.shots(),
      aim: () => parts.aim(),
      grenades: () => parts.grenades(),
      /** How the planted charges STAND — the fuse's world direction and the
       * ground under each one (three/grenades.ts). */
      charges: () => parts.charges(),
      /** …and how many of them are BURNING: play's "динамит не горит"
       * (three/fuse.ts). */
      burning: () => parts.burning(),
      /** …and where their tips land in the picture, for a paint check. */
      fuseFlames: () => parts.fuseFlames(),
      /** Which MODEL each lob is drawn as, read off the node: a grenade in the
       * air is `WE_GRE2`, not the hand's `WE_GREN` (lib/game/ammo.ts). */
      lobMeshes: () => parts.lobMeshes(),
      paintLobs: (live: boolean) => parts.paintLobs(live),
      missile: () => parts.missile(),
      paintMissile: (live: boolean) => parts.paintMissile(live),
      missileDrawn: () => parts.missileDrawn(),
      /** Which MODEL each rocket is drawn as and which way its nose points:
       * `WE_ROCKT` for 15 and 16 (lib/game/ammo.ts). */
      rocketMeshes: () => parts.rocketMeshes(),
      paintRockets: (live: boolean) => parts.paintRockets(live),
      shotSpheres: () => parts.shotSpheres(),
      marks: () => parts.marks(),
      paintMarks: (live: boolean) => parts.paintMarks(live),
      crosses: () => parts.crosses(),
      paintCrosses: (live: boolean) => parts.paintCrosses(live),
      barrel: (id: number) => parts.barrel(id),
      paintBarrels: (live: boolean) => parts.paintBarrels(live),
      hull: (id: number) => parts.hull(id),
      paintLean: (live: boolean) => parts.paintLean(live),
      paintHull: (id: number, live: boolean) => parts.paintHull(id, live),
      seeThrough: (on) => parts.seeThrough(on),
      paintActing: (live: boolean) => parts.paintActing(live),
      paintPigs: (live: boolean) => parts.paintPigs(live),
      headAt: (id) => parts.headAt(id),
      pinFaceRolls: (roll) => parts.pinFaceRolls(roll),
      paintFace: (id, eyes, mouth) => parts.paintFace(id, eyes, mouth),
      /** What is in the acting pig's hand, read off the node the scene draws:
       * `rocklau` for the rocket, `grenlau` for the grenade launcher
       * (lib/game/weapons.ts). */
      heldWeapon: () => parts.heldWeapon(),
      paintHeld: (live: boolean) => parts.paintHeld(live),
      /** The jetpack's pack, worn or flying, read off what the scene draws
       * (three/jetpackArt.ts), and its smoke (three/packSmokeArt.ts). */
      jetpackDrawn: () => parts.jetpackDrawn(),
      jetpack: () => parts.jetpack(),
      paintJetpack: (part: JetpackPart, live: boolean) => parts.paintJetpack(part, live),
      paintPackSmoke: (live) => parts.paintPackSmoke(live),
      packSmoke: () => parts.packSmoke(),
      /** The strike airships, read off what the scene draws (three/airshipArt.ts). */
      airshipsDrawn: () => parts.airshipsDrawn(),
      paintAirships: (live: boolean) => parts.paintAirships(live),
      /** The ambient airship, read off what the scene draws, and the engine's. */
      ambientDrawn: () => parts.ambientDrawn(),
      paintAmbient: (live: boolean) => parts.paintAmbient(live),
      ambient: () => parts.ambient(),
      wokenCrates: () => parts.wokenCrates(),
      looseRound: (skill: number, at: { x: number; y: number; z: number }, aim: number) => parts.looseRound(skill, at, aim),
      /** The animals, read off what the scene draws, and the engine's. */
      animalsDrawn: () => parts.animalsDrawn(),
      paintAnimals: (live: boolean) => parts.paintAnimals(live),
      animals: () => parts.animals(),
      leapPoints: () => parts.leapPoints(),
      /** Every mine counting down under somebody's feet (lib/game/mines.ts). */
      mines: () => parts.mines(),
      /** …and how many mine MODELS are on the scene, which a buried one is not. */
      mineModels: () => parts.mineModels(),
      /** Which MODEL each laid mine lies as, read off the node: `WE_APMIN`, not
       * the hand's `WE_MINE` (lib/game/ammo.ts). */
      laidMines: () => parts.laidMines(),
      paintLaid: (live: boolean) => parts.paintLaid(live),
      /** The spot under every pig, pickup and projectile (lib/game/shadow.ts). */
      shadows: () => parts.shadows(),
      paintShadows: (live: boolean) => parts.paintShadows(live),
      /** The prints the hooves leave (lib/game/groundMarks.ts). */
      groundMarks: () => parts.groundMarks(),
      paintGroundMarks: (live: boolean) => parts.paintGroundMarks(live),
      paintMap: (live: boolean) => parts.paintMap(live),
      water: () => parts.water(),
      paintWater: (live: boolean) => parts.paintWater(live),
      /** …and the tiles wearing the mine ground for the side whose turn it is: a
       * mine is hidden unless a pig near it has the class to see one. */
      mineGround: () => parts.mineGround(),
      tileOnScreen: (col: number, row: number) => parts.tileOnScreen(col, row),
      groundOnScreen: (points: { x: number; y: number; z: number }[]) => parts.groundOnScreen(points),
      asClass: (pigClass: number) => parts.asClass(pigClass),
      map: () => parts.map(),
      minesTripped: () => parts.minesTripped(),
      remains: () => parts.remains(),
      decoys: () => parts.decoys(),
      charging: () => parts.charging(),
      mayAct: () => parts.mayAct(),
      locked: () => parts.locked(),
      legs: () => parts.legs(),
      /** Where the shot sequence is: 'fuse' while the ten frames run down,
       * 'wind' while a throw's clip runs up to its release event,
       * 'flight' while the camera rides the bullet, null when the pig is its
       * own again (lib/game/shot.ts). */
      firing: () => parts.firing(),
      /** Every line a pig has said. */
      barks: () => parts.barks(),
      speakers: () => parts.speakers(),
      /** True while the turn is held on what the blow left behind — the clock
       * is stopped and the camera is off the pig (lib/game/aftermath.ts). */
      shelter: () => parts.shelter(),
      propDrawn: (id: number) => props.drawn(id),
      sky: () => parts.sky(),
      weather: () => parts.weather(),
      weatherDrawn: () => parts.weatherDrawn(),
      paintWeather: (live) => parts.paintWeather(live),
      frame: () => parts.frame(),
      clock: () => parts.clock(),
      aftermath: () => parts.aftermath(),
      /** True while the turn is ENDING: the exe's mode 13, the wait for
       * everything to stop, or 14, the same after a dying. Nobody can drive,
       * the clock is stopped and `swimming` is how many pigs are still in the
       * water (lib/game/walkAway.ts). */
      walkAway: () => parts.walkAway(),
      hurtWatch: () => parts.hurtWatch(),
      sergeant: () => parts.sergeant(),
      sargeSpoken: () => parts.sargeSpoken(),
      /** The mission being over — the exe's mode 2, END OF GAME. Nothing else a
       * spec can look at says the training ground finished (lib/game/endOfGame.ts). */
      ending: () => parts.ending(),
      targetsLeft: () => parts.targetsLeft(),
      /** Whether the pig's own body is MOVING, and which half of the chain is
       * responsible when it is not: `foot` is the ankle relative to the hip out
       * of the engine's sampler, `drawn` the quaternion that bone wears on the
       * mesh. Neither should hold still while a walk clip runs. */
      pose: () => parts.pose(),
      poseOf: parts.poseOf,
      /** Every pig's health, side by side — what a bayonet is measured by. */
      health: () =>
        game.players.flatMap((player) =>
          player.pigs.map((pig) => ({ name: pig.name, health: pig.health }))
        ),
      /** The level's opening drop: who is still arriving and how far up they
       * are. `running` false is what says the battle has begun. */
      dropIn: () => dropIn.state(),
      /** Every sound the battle has played, in order — a spec cannot listen,
       * so this is what it asserts on instead. */
      sounds: () => parts.sounds(),
      /** …and how each was placed (contracts/sound.ts, `HeardSound`). */
      heard: () => parts.heard(),
      /** The squads as they were fielded — where each pig started, what class
       * the map called it, which record it was built from, what it carries,
       * and which art it actually wears. */
      squads: () =>
        game.players.map((player) => ({
          name: player.name,
          nation: player.nation,
          skin: skinOf(player.nation),
          pigs: player.pigs.map((pig) => ({
            id: pig.id,
            name: pig.name,
            voice: pig.voice,
            origin: pig.origin,
            wears: squad.of(pig.id)?.nation ?? null,
            pigClass: pig.pigClass,
            record: pig.record,
            health: pig.health,
            carrying: pig.carrying.map((slot) => ({ skill: slot.skill, amount: slot.amount })),
            art: squad.of(pig.id)?.art ?? '',
            hat: squad.of(pig.id)?.hat ?? false,
            x: pig.position.x,
            z: pig.position.z,
            heading: pig.heading
          }))
        })),
      secondLap: () => game.secondLap,
      bodies: () => parts.bodies(),
      /** What the map put on its ground: how many records were drawn, and
       * where each one landed — the spec's only view of placement. */
      props: () => ({
        placed: props.placed,
        objects: parts.objectCount,
        /** How many records are SEE-THROUGH this frame, because they stand between
         * the camera and the pig (lib/game/seeThrough.ts). Transparency is not
         * something a screenshot can be asserted on. */
        faded: props.faded(),
        at: props.group.children.map((mesh) => ({
          name: mesh.name,
          x: mesh.position.x,
          y: mesh.position.y,
          z: mesh.position.z,
          // A mesh the view has switched off is still a child: held back by the
          // script, or a crate taken on the proving ground (three/props.ts, `show`).
          visible: mesh.visible,
          // …and WHEN it was drawn in the last view, which says which of two
          // faces in one plane shows (three/sortList.ts).
          order: mesh.renderOrder,
          // What it is drawn in, off the mesh's own materials.
          maps: drawnMaps(mesh),
          texels: boardTexels(mesh)
        }))
      }),
      /** Where a SIGN's board is in the frame (three/signBoards.ts). */
      boardOnScreen: (id: number) => {
        const mesh = props.meshOf(id)
        return mesh ? boardOnScreen(mesh, camera) : null
      },
      /** Where the chase camera actually is, world space — the only way a
       * spec can tell "swimming" from "the view has gone under the water". */
      camera: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
      lensFrom: (eye, at) => {
        const lens = lookFrom(eye, at)
        return {
          view: [...lens.matrixWorldInverse.elements],
          projection: [...lens.projectionMatrix.elements],
          width: parts.canvas.width,
          height: parts.canvas.height
        }
      },
      placeProp: (id, at) => {
        const mesh = props.meshOf(id)
        if (mesh === null) throw new Error(`no record ${id} is drawn`)
        mesh.position.set(at.x, at.y, at.z)
      },
      pixelsFrom: (eye, at, spots, without = []) => {
        // Left out of this one drawing, and put back as they were.
        const hidden = without.flatMap((id) => {
          const mesh = props.meshOf(id)
          if (mesh === null || !mesh.visible) return []
          mesh.visible = false
          return [mesh]
        })
        parts.drawThrough(lookFrom(eye, at))
        for (const mesh of hidden) mesh.visible = true
        const { canvas } = parts
        const copy = document.createElement('canvas')
        copy.width = canvas.width
        copy.height = canvas.height
        const context = copy.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('no 2d context to read the canvas back with')
        context.drawImage(canvas, 0, 0)
        const { data } = context.getImageData(0, 0, copy.width, copy.height)
        return spots.map(([x, y]): [number, number, number] => {
          const pixel = (y * copy.width + x) * 4
          return [data[pixel], data[pixel + 1], data[pixel + 2]]
        })
      },
      /** …and which of the rig's views put it there (three/chase.ts). */
      view: () => parts.view(),
      flownOnActing: () => parts.flownOnActing(),
      brain: () => parts.brain(),
      /**
       * Where the camera is LOOKING, as a unit vector.
       *
       * The rig eases its position and does not ease what it points at, so a
       * shake in the view shows up here and barely shows up in `camera()` —
       * which is how play could feel the camera tremble while every position
       * reading looked calm.
       */
      facing: () => {
        // -Z through the camera's rotation, worked out by hand: this module
        // imports three for its TYPES only and a `new Vector3` here would drag
        // the library in for one debug reading.
        const { x, y, z, w } = camera.quaternion
        return {
          x: -2 * (x * z + w * y),
          y: -2 * (y * z - w * x),
          z: -(1 - 2 * (x * x + y * y))
        }
      },
      warp: parts.warp,
      /** Skip the beat at the top of a turn outright — the FLOOR under it
       * included, which a player's own press waits out (lib/game/game.ts).
       * Same reason as `cutTurnBeat` below. */
      beginTurn: () => game.cutTurnStart(),
      /** Hand the turn over NOW, cutting the beat at the end of it short. The
       * player has no way to do this — a turn ending is not something anybody
       * hurries — so it is here for the specs that are not about the beat, the
       * same as `beginTurn` (lib/game/walkAway.ts). */
      cutTurnBeat: () => parts.cutTurnBeat(),
      /** Leave this many seconds on the turn clock, so it runs out on its own
       * — a pig standing in the water has no other way to end its turn, its
       * SKIP TURN refused like every press (lib/game/battle/firing.ts). */
      hurryTurn: (seconds: number) => game.hurryTurn(seconds)
    }
  }
}
