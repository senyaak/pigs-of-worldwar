// The battle scene, assembled: a real map, the map's own squads standing on
// it, and one frame loop that drives them.
//
// Everything game-space (Y-down) under the usual 180°-X group. What this
// file owns is the WIRING and the frame's order of events; the pieces each
// live next door — `squad.ts` the pigs, `chase.ts` the camera, `dropIn.ts`
// the level's opening, `marker.ts` the pointer, `debug.ts` the window the
// e2e suite looks through. The rules themselves are pure and live in
// `lib/game`; this scene feeds them intents and draws what they say.
//
// The parts it wires live in `battle/`, sharing one core (`battle/core.ts`).

import type { Battle } from '../../../lib/game/battle'
import type { DetailDistances } from '../../../lib/game/detailLevel'
import { createEngine, STEP_SECONDS } from '../../../lib/game/engine'
import type { BattleBus } from '../../../lib/game/events'
import type { Game, Pig } from '../../../lib/game/game'
import type { RespawnStore } from '../../../lib/game/respawnPoints'
import type { Blip, Eye } from '../../../lib/game/scanner'
import type { Collected } from '../../../lib/game/scenery'
import { missionColoursFor } from '../../../lib/game/missionColours'
import { skyFogFor } from '../../../lib/game/sky'
import type { TerrainQuery } from '../../../lib/game/terrain'
import type {
  Bone,
  Clip,
  MapObject,
  MapProp,
  Model,
  Sky,
  TerrainBlock,
  TerrainTexture,
  Texture,
  TimImage
} from '../api'
import type { FloatingNumber, MarkLetters, PigPlate, PlatesFade } from '../contracts/overlay'
import type { SceneSound } from '../contracts/sound'
import type { Made } from '../pieces/made'
import type { SoundFlags } from '../../../lib/game/network/frameRecord'
import { ONE_MACHINE } from '../../../lib/game/network/netBattle'
import type { LeavePort } from '../../../lib/game/network/netBattle'
import { createAirDropArt } from './airDrop'
import { chooseBodies } from './battle/bodies'
import { createBrainLink, remoteBrainFor } from './battle/brainLink'
import type { SceneCore } from './battle/core'
import { crossPigs } from './battle/crosses'
import { exposeDebug } from './battle/debugSurface'
import { drawnAt, marks, settle, stanceNow } from './battle/drawn'
import { focus, trainingStep } from './battle/jumps'
import { listen } from './battle/listeners'
import { blips, eye } from './battle/mapReadout'
import { closeCard, openingAfterPause } from './battle/openingView'
import { plates, platesFade, stepPlates } from './battle/plates'
import { buildBlockers, fadeBlockers } from './battle/seeThrough'
import { show } from './battle/show'
import { soundWorld } from './battle/soundWorld'
import { createSceneState } from './battle/state'
import { survey } from './battle/survey'
import { createChase } from './chase'
import { projectDamage } from './damageNumbers'
import { createDecoyArt } from './decoyArt'
import { createMountArt } from './mountArt'
import { createAnimalArt } from './animalArt'
import { createAirshipArt } from './airshipArt'
import { createDropInArt } from './dropIn'
import { createEffectArt } from './effects'
import { FIELD_OF_VIEW } from './fieldOfView'
import { createFaces } from './faces'
import { createGrenadeArt } from './grenades'
import { HAND, createHeldWeapons } from './heldWeapon'
import { createGroundMarkArt } from './groundMarkArt'
import type { GroundMarkImages } from './groundMarkArt'
import { createHoofPuffArt } from './hoofPuffs'
import { createColouredPuffArt } from './colouredPuffArt'
import { createHurtSmokeArt } from './hurtSmokeArt'
import { createChimneySmokeArt } from './chimneySmokeArt'
import { createTargetCrossArt } from './targetCrossArt'
import { createTargetMarkerArt } from './targetMarkerArt'
import { buildMarker } from './marker'
import { createMineArt } from './mineArt'
import { createMarkArt } from './projectileMarks'
import { createMineGround } from './mineGround'
import { castShadows } from './battle/shadows'
import { createShadowArt } from './shadowArt'
import { standLaterLooks } from './laterLooks'
import { createWaterGrid } from './waterGrid'
import { buildMapProps } from './props'
import { createRemainsArt } from './remains'
import type { SceneHost } from './scene'
import { createBulletArt } from './shots'
import { createDropletFlameArt } from './dropletFlames'
import { createFuseArt } from './fuse'
import { createTrailArt } from './trailArt'
import { createRocketArt } from './rocketArt'
import { createJetpackArt } from './jetpackArt'
import { createPackSmokeArt } from './packSmokeArt'
import { buildFog } from './fog'
import { buildSky } from './sky'
import { advanceSkyFade, createSkyFadeClock } from './skyFade'
import { orderEachView } from './sortList'
import { createSquareList } from './squareList'
import type { SquareParts } from './squarePool'
import { fieldSquad } from './squad'
import type { SoldierArt } from './squad'
import { dressGround, layGround } from './terrain'
import type { Terrain } from './terrain'
import { createTween } from './tween'
import { createWear } from './wear'
import { WEATHER_DEFAULTS, buildWeather } from './weather'
import * as THREE from 'three'

export type { SoldierArt } from './squad'

export interface BattleAssets {
  blocks: TerrainBlock[]
  terrainTextures: TerrainTexture[]
  /** `Mine.tim`, what a detector's mines show as (three/mineGround.ts). Null is
   * fine: a battle plays with its mines showing as plain ground. */
  mineGround: TerrainTexture | null
  /** `wat02.tim`, the ripple the water grid wears (three/waterGrid.ts). Null is
   * fine: a battle plays with no water grid under its ground. */
  water: TerrainTexture | null
  /** `Shad_org` out of `EXPLTIMS.MAD`, the spot under a pig, a pickup and a
   * projectile (lib/game/shadow.ts). Null is fine: a battle plays without it. */
  shadow: TimImage | null
  /** The nine prints out of the same archive, by name (lib/game/hoofprint.ts).
   * One missing is fine: a battle plays without the prints that wear it. */
  groundMarks: GroundMarkImages
  /** `ptp0` out of the same archive, the flame the fire-rain droplets
   * (three/dropletFlames.ts), the flame throwers' trail (three/trailArt.ts) and a lit
   * drum's sparks (three/colouredPuffArt.ts) wear. Null is fine: a battle plays with
   * none of them. */
  ptp0: TimImage | null
  /** …and `ptp1`, the grey puff the target marker (three/targetMarkerArt.ts), a
   * chimney's smoke (three/chimneySmokeArt.ts), the gas (three/effects.ts) and the
   * coloured puffs (three/colouredPuffArt.ts) wear. Null is fine the same way. */
  ptp1: TimImage | null
  /** `cross` out of `FLAGTIMS.MAD`, the X the targeting view has for each pig
   * (lib/game/targetCross.ts). Null is fine: that view plays without them. */
  cross: TimImage | null
  /** Every model the squads need — one per class group on the map, per NATION
   * fielded. The first is the fallback for a class nothing loaded art for. */
  soldiers: SoldierArt[]
  skeleton: Bone[]
  /** The nation hats out of `Chars/FHATS.MAD`, by nation — only the
   * heavy-gunner family wears one (three/squad.ts). */
  hats: ReadonlyMap<number, { model: Model; textures: Texture[] }>
  clips: Clip[]
  /** The map's .POG records and the geometry they name. Empty is fine — a
   * map whose objects failed to load still plays. */
  objects: MapObject[]
  props: MapProp[]
  /** `gtext`, the battle's own strings — the skill names among them
   * (lib/game/skills.ts). Empty is fine: a battle plays without them. */
  strings: string[]
  /** `WE_PARA` out of `Chars/WEAPONS.MAD` — the canopy the drop-in hangs
   * under. Null is fine: a map whose squad parachutes simply stands instead
   * of dropping under nothing (three/dropIn.ts). */
  canopy: { model: Model; textures: Texture[] } | null
  /** `Chars/FACES.MTD` — the eyes and mouths every battle pig's face is drawn in
   * (three/faces.ts). Empty is fine: every pig keeps the pair its head bakes in. */
  faces: TimImage[]
  /** The dome the map stands under, already skinned with its own mood
   * (lib/game/sky.ts). Null is fine: the battle shows the flat background
   * behind it (three/fog.ts). */
  sky: Sky | null
  /** `Snow0..3` or `Rain0..3`, and which of the two — null on the forty-odd
   * maps whose mood draws no weather at all (lib/game/sky.ts). */
  weather: { kind: 'snow' | 'rain'; images: Texture[] } | null
}

export interface BattleScene {
  /**
   * The battle this scene is drawing.
   *
   * Handed out rather than proxied: INPUT drives the engine directly
   * (input/battleInput.ts), and every accessor this fasade used to mirror —
   * `setIntent`, `situation`, `charging` — was the same method one level down.
   */
  readonly battle: Battle
  /** Point the camera at the active pig and park the marker over it. */
  focus(pig: Pig): void
  /** Whether the level's opening drop is still going: what the dashboard
   * shows the mission's title card over. */
  dropping(): boolean
  /** Every pig with a name plate, in a view this big — the camera lives here,
   * so the dashboard asks rather than guesses (contracts/overlay.ts). */
  plates(width: number, height: number): PigPlate[]
  /** How far the plates are faded in, and whether they are spread apart. */
  platesFade(): PlatesFade
  /** Where the camera stands and which way it looks, GAME space — what the
   * dashboard's map is centred on and turned by (lib/game/scanner.ts). The
   * camera lives here, so the dashboard asks rather than guesses, exactly as
   * it does for the plates. */
  eye(): Eye
  /** Everything the map draws a marker for. Built here because it takes both
   * halves — the squads out of the game and the crates out of the map's art,
   * which is the only place that knows one has been taken. */
  blips(): Blip[]
  /** The damage numbers floating over the battle, projected into a view this
   * big — the dashboard draws them in the game's own letters. */
  numbers(width: number, height: number): FloatingNumber[]
  /** How full the power gauge is, 0..1 — or null when nothing is charging,
   * which is what the dashboard hides it on. */
  charging(): number | null
  /** Whether the view is actually down the barrel — held AND holding a gun,
   * the rifle cam or the barrel cam, which the sights overlay is drawn over
   * (ui/hud/sights.ts). */
  scoped(): boolean
  /**
   * Run the training ground's script to one of its steps and stand the pig on
   * the crate that step hands over (lib/game/training.ts). False on any map that
   * is not the training ground, which has no such script.
   *
   * Only FORWARD — a broken dummy does not stand back up, so a step behind the
   * one the battle is on is a battle starting over (ui/battle.ts).
   */
  trainingStep(step: number): boolean
  dispose(): void
}

/**
 * What the scene needs that is not art.
 *
 * `sound` is passed IN rather than built here: sound is its own domain and this
 * file may not import it at all (`npm run boundaries`). The scene asks it for
 * two things only — the pig's own footfalls, which ride the locomotion state,
 * and the canopy poll — and everything else it plays comes off the bus.
 */
export interface BattleSceneParts {
  host: SceneHost
  assets: BattleAssets
  /** The map as the rules see it. Built by whoever mustered the squads, since
   * a pig's starting height comes off the same ground (lib/game/muster.ts). */
  query: TerrainQuery
  game: Game
  /** Where this battle steps a pig's body down (lib/game/detailLevel.ts). */
  detail: DetailDistances
  /** Which sides the MACHINE plays (lib/game/ai.ts). */
  computer: (side: number) => boolean
  /** Called whenever the game state changed this frame (HUD refresh). */
  onGameChanged: () => void
  /** Which map this is — the training ground hands out its crates on its own
   * terms (lib/game/pickups.ts). */
  map: string
  /** The map whose mission record it is played under (lib/game/generated/mission.ts). */
  mission: string
  /** Whether the squads come down under canopies, as a level opens. False
   * stands them on their markers at once — a spec that is not about the
   * drop starts from the ground (`pow.open`). */
  drop: boolean
  /** Called once per crate the acting pig walks into. */
  onCollected: (collected: Collected) => void
  /** The battle's own bus, already carrying whatever else listens. */
  bus: BattleBus
  sound: SceneSound
  /** The marks' letters, which are the dashboard's (contracts/overlay.ts). */
  letters: MarkLetters
  /**
   * Whether the battle is the view yet. The scene is BUILT before it is
   * shown — that is exactly what the briefing's loading bar waits on — so
   * without this the world starts stepping under the loading screen and the
   * drop-in, five seconds of descent, is over before the player presses a
   * key. Play saw the mission open with the squad already down.
   */
  running: () => boolean
  /**
   * Whether the game is PAUSED, as opposed to merely not on screen.
   *
   * The two are not the same thing and the camera is the reason: a battle that
   * has not been shown yet is not drawn at all, while a PAUSED one hands the
   * camera to the exe's mode 7 and tours the field (lib/game/mapView.ts). So
   * `running` stops the world and this one says what to do instead.
   */
  paused: () => boolean
  /** How each frame's steps are run: on this machine's clock (`OWN_STEPS`),
   * or a network battle's way (ui/network/battleLink.ts). */
  steps: BattleSteps
  /** In a network battle, what a departure reads of the network object
   * (lib/game/network/netBattle.ts); null in a battle of one machine. */
  network: LeavePort | null
  /** Whether it opens on the PREGAME CARD (lib/game/pregameCard.ts). */
  pregame: boolean
  /** A generated level's spawn points (lib/game/engine.ts, `EngineParts`). */
  respawnStores: RespawnStore[] | undefined
  /** Everything the scene is made of, as it is made: what lets go of it all,
   * whole or half built. `BattleScene.dispose` is its `release`. */
  made: Made
  /** Between two pieces of the building: the page may draw. Rejects when the
   * battle was put away meanwhile, and nothing more is built. */
  turn: () => Promise<void>
}

/** What a frame's stepping is handed. */
export interface StepWork {
  /** What the rules read off this machine's sound now. */
  sound(): SoundFlags
  /** …told to the battle, this machine's or another's. */
  setSound(flags: SoundFlags): void
  /** The rules on this machine's clock (`Engine.update`). */
  update(delta: number, stop?: () => boolean): number
  /** Exactly so many steps (`Engine.advance`). */
  advance(steps: number, stop?: () => boolean): number
}

/** How a frame's steps are run, answering how many ran. */
export interface BattleSteps {
  run(delta: number, work: StepWork): number
}

/** A battle of one machine: its own sound, its own clock. */
export const OWN_STEPS: BattleSteps = {
  run(delta, work) {
    work.setSound(work.sound())
    return work.update(delta)
  }
}

/**
 * The battle built IN PIECES, the page let draw between two of them: the sky,
 * the ground, what lies and stands on it, the squads, the engine, the art that
 * shows what it moves (docs/facts/loading-page.md § What a load costs). Their
 * order is the battle's own and the same in every load.
 *
 * Whoever calls it holds the scene's frames till it is done (`SceneHost.holds`):
 * a half-built scene is neither stepped nor drawn.
 */
export async function buildBattle(parts: BattleSceneParts): Promise<BattleScene> {
  const {
    host,
    assets,
    query,
    game,
    detail,
    computer,
    onGameChanged,
    map,
    mission,
    drop,
    onCollected,
    bus,
    sound: sounds,
    letters,
    running,
    paused,
    steps: stepping,
    network,
    pregame,
    respawnStores,
    made,
    turn
  } = parts
  const root = new THREE.Group()
  root.rotation.x = Math.PI

  // The sky goes in FIRST so it is the scene's first child, though what
  // actually keeps it behind everything is its own render order (three/sky.ts).
  const sky = assets.sky ? made.keep(buildSky({ root, sky: assets.sky })) : null
  // The mood's fog is a table, not an asset: it is set whether the dome
  // loaded or not, as the exe's `afSetFog` is once every battle (three/fog.ts).
  const fog = made.keep(buildFog({ scene: host.scene, fog: skyFogFor(mission) }))
  // …and what the weapons are drawn in, which are read as they are first held.
  const colours = missionColoursFor(mission)
  /** Where the targeting view's sky fade stands, and the time toward its next
   * step (three/skyFade.ts). */
  const skyFade = createSkyFadeClock()
  // …and what falls out of it. NOT under `root`: the weather is a SCREEN
  // effect and lives on the camera's own plane, so the game-space flip has
  // nothing to say about it (three/weather.ts).
  const weather = assets.weather
    ? made.keep(
        buildWeather({
          scene: host.scene,
          camera: host.camera,
          ...assets.weather,
          screen: { width: host.canvas.width, height: host.canvas.height },
          ...WEATHER_DEFAULTS
        })
      )
    : null

  await turn()
  const laid = layGround(assets.blocks, assets.terrainTextures)

  await turn()
  const terrain: Terrain = made.keep(dressGround(laid, assets.terrainTextures))
  // The ground comes in its own converted group; unwrap into ours. Its
  // one child is the inner game-space group — ground and water together.
  root.add(terrain.group.children[0])

  await turn()
  /** …and the water the player sees through every tile the ground leaves out:
   * the library's one grid under the whole map (three/waterGrid.ts). */
  const waterGrid = made.keep(createWaterGrid(root, assets.blocks, assets.terrainTextures, assets.water))

  // Whatever the map stands on its ground: trees, crates, bridges, and on
  // the training map the dummies and the gate.
  const props = made.keep(buildMapProps(assets.objects, assets.props))
  root.add(props.group)
  /** What every sprite of an effect is laid by (three/squareList.ts), and how the arts of
   * them are made. */
  const squares = createSquareList(() => host.canvas)
  const effectParts: SquareParts = { root, squares }
  /** The crosses the targeting view has for its pigs (three/targetCrossArt.ts). */
  const crossArt = made.keep(createTargetCrossArt(root, () => host.canvas, assets.cross))
  // A prop faded out of the camera's way is drawn after the squares and the flakes, so one
  // that hid what is behind it would cut a hole in the prop (three/addedOrder.ts): none does
  // while one is.
  made.keep(
    orderEachView(host.scene, (camera) => {
      props.order(camera)
      const cut = props.faded() === 0
      squares.lay(camera, cut)
      crossArt.lay(camera)
      weather?.cut(cut)
    })
  )
  // What could stand between the camera and the pig (`battle/seeThrough.ts`).
  const blockers = buildBlockers(assets)

  await turn()
  const squad = made.keep(fieldSquad(assets, game.players.map((player) => player.pigs), query, root))
  // A pig that starts OFF THE FIELD is not drawn until it comes in: its drawn
  // byte is cleared by the constructor's off-field arm (0x466FB9,
  // `objects/getting-inside.md`). Off the scene like a finished body, and back
  // on it at `arrived` (three/battle/listeners.ts).
  for (const pig of game.players.flatMap((player) => player.pigs)) if (game.waiting(pig)) squad.bury(pig.id)
  // The level opens with whoever the map's markers say drops in. Built after
  // the squad because it LIFTS them off it.
  const dropInArt = made.keep(createDropInArt(squad, assets.canopy))
  /** …and every pig's face, rolled off its clip, health and poison
   * (three/faces.ts). */
  const faces = made.keep(createFaces(squad, assets.faces))
  /** The canopy art a descent wears, and the record it lifts (three/airDrop). */
  const airDropArt = made.keep(createAirDropArt(props, assets.canopy))
  const marker = made.keep(buildMarker(root))
  const chase = createChase(host.camera, query, (x, y, z) => {
    // What the projectile camera swings around: the map's boxes, and the
    // ground itself where it stands above the line. `surface` rather than
    // `height` so the water's top does not read as a wall (lib/game/terrain.ts).
    if (obstacles.solid(x, y, z)) return true
    // Y-DOWN, so underground is a LARGER y — and with a margin, because a
    // grenade lying still sits exactly on the surface and must not read as
    // buried in it.
    return y - query.surface(x, z) > 100
  })
  /** …and the marker a placed target leaves (three/targetMarkerArt.ts). */
  const targetMarkerArt = made.keep(createTargetMarkerArt(effectParts, assets.ptp1))
  /** …and the smoke of a chimney (three/chimneySmokeArt.ts). */
  const chimneySmokeArt = made.keep(createChimneySmokeArt(effectParts, assets.ptp1))

  /**
   * The SCENE's subscription: everything the engine announces that has to be
   * SHOWN, and nothing that has to be remembered.
   *
   * Hung BEFORE the engine is built, because the engine announces while it is
   * still building — a record the map's script holds back is announced hidden
   * inside `createScenery`, and a canopy opens inside `createDropIn`. A
   * listener hung afterwards misses both, and the map comes up with the eight
   * dummies standing on it that the script has not placed yet.
   */
  /** 50 JETPACK: the pack worn and let go (three/jetpackArt.ts). */
  const jetpackArt = made.keep(createJetpackArt(root, (name) => props.spawn(name), colours))
  listen({
    bus,
    props,
    dropInArt,
    squad,
    chase,
    airDropArt,
    onCollected,
    faces,
    remainsArt: () => remainsArt
  })

  await turn()
  /**
   * The battle itself, assembled: the terrain, the map's script, the
   * projectiles, the effects, the drop-in and the frame's own order of events —
   * every rule in it, and none of them here (lib/game/engine.ts).
   *
   * What this file does below is feed it art and READ what it did.
   */
  const link = createBrainLink()
  const brain = remoteBrainFor(link, map, assets.objects)
  // The AI's process is told the battle is over and the reply subscription goes
  // with it (lib/game/brainPort.ts). The process itself stays up for the next
  // battle; main kills it with the window.
  made.undo(() => brain.close())
  const engine = createEngine({
    world: {
      game,
      blocks: assets.blocks,
      terrainArt: assets.terrainTextures,
      objects: assets.objects,
      clips: assets.clips,
      skeleton: assets.skeleton,
      map,
      mission,
      // A map with no canopy art stands its squad on the markers instead: a pig
      // hanging from nothing is worse than one that starts where it was going
      // to end up (three/dropIn.ts).
      parachutes: drop && assets.canopy !== null
    },
    query,
    onChanged: onGameChanged,
    bus,
    // The battle latches the answer at each turn's start, so `pow.hotseat()`
    // above lands on the NEXT handover (play's call: "достаточно только на
    // начале хода").
    computer: (side) => computer(side) && !link.hotseat,
    brain,
    // The exe's `[game+0x320]` (`frontend/network-game-flag.md`), and the
    // network object a departure reads (lib/game/battle/departure.ts).
    networkGame: network !== null,
    pregame,
    respawnStores,
    network: network === null ? ONE_MACHINE : network
  })
  const { battle, scenery, obstacles, anim, swings, heals, shots, grenades, mines, effects, numbers, airDrops, dropIn } =
    engine
  link.field = obstacles

  await turn()
  /** The mixers, brought into line once a frame with what the engine says each
   * pig is wearing (three/wear.ts). */
  const wear = createWear(squad, assets.clips)
  // Up they go, before the first frame is drawn: the engine has already lifted
  // them, and a squad standing on its markers for one frame reads as a stutter.
  dropInArt.draw(engine.snapshot().pigs.filter((one) => one.arriving), (one) => one)

  host.scene.add(root)
  made.undo(() => host.scene.remove(root))
  host.camera.near = 10
  host.camera.far = 100_000
  host.camera.fov = FIELD_OF_VIEW
  host.camera.updateProjectionMatrix()

  /** The weapons in hand, one mesh per pig that has one out. */
  const weapons = made.keep(createHeldWeapons(HAND, colours))
  /** The bands, puffs and sprites that show what the engine's effect field is
   * running (three/effects.ts). */
  const effectArt = made.keep(createEffectArt(effectParts, assets.ptp1))
  /** …and the sprites that show the hooves' puffs (three/hoofPuffs.ts). */
  const hoofPuffArt = made.keep(createHoofPuffArt(effectParts))
  /** …and those that show the pigs' grey ones (three/hurtSmokeArt.ts). */
  const hurtSmokeArt = made.keep(createHurtSmokeArt(effectParts))
  /** …and those that show the coloured (three/colouredPuffArt.ts). */
  const colouredPuffArt = made.keep(createColouredPuffArt(effectParts, assets))
  /** …and those that show what hangs on the projectiles: the trails
   * (three/trailArt.ts), the charges' fuses (three/fuse.ts), the fire-rain
   * droplets' flames (three/dropletFlames.ts) and the jetpack's exhaust, with
   * every effect 6 (three/packSmokeArt.ts). */
  const trailArt = made.keep(createTrailArt(effectParts, assets.ptp0))
  const packSmokeArt = made.keep(createPackSmokeArt(effectParts))
  const fuseArt = made.keep(createFuseArt(effectParts))
  const dropletFlameArt = made.keep(createDropletFlameArt(effectParts, assets.ptp0))
  /** The field of view the camera had before anything magnified it. */
  const openFov = FIELD_OF_VIEW
  /** The spheres that show the bullets (three/shots.ts). */
  const bulletArt = made.keep(createBulletArt(root))
  /** The grenade models (three/grenades.ts). */
  const grenadeArt = made.keep(createGrenadeArt(root, colours, (name) => props.spawn(name)))
  /** …and the rounds that wear a model of their own, the 15 ROCKET's
   * `WE_ROCKT`, nose along the flight (three/rocketArt.ts). */
  const rocketArt = made.keep(createRocketArt(root, (name) => props.spawn(name)))
  /** …and the guided one's body, `WE_ROCKT` like the ROCKET's round
   * (three/rocketArt.ts). */
  const missileRocket = made.keep(createRocketArt(root, (name) => props.spawn(name)))
  /** …and the HOMING MISSILE's body, row 423's `WE_ROCKT` (three/rocketArt.ts). */
  const homingRocket = made.keep(createRocketArt(root, (name) => props.spawn(name)))
  /** …and the trodden mines and the laid ones, which wear the MAP's own
   * `WE_APMIN` (three/mineArt.ts). */
  const mineArt = made.keep(createMineArt(root, (name) => props.spawn(name)))
  /** …and the ground a detector sees the buried ones in (three/mineGround.ts). */
  const mineGround = made.keep(createMineGround(root, terrain, assets.mineGround))
  /** …and the spot on the ground under every pig, pickup and projectile
   * (three/shadowArt.ts). */
  const shadowArt = made.keep(createShadowArt(root, assets.shadow))
  made.keep(standLaterLooks(root))
  /** …and the marks lying on it, the hooves' prints (three/groundMarkArt.ts). */
  const groundMarkArt = made.keep(createGroundMarkArt(root, assets.groundMarks))
  /** …and the "!" and the countdowns hung over them (three/projectileMarks.ts). */
  const markArt = made.keep(createMarkArt(root, letters))
  /** …and the boots a finished death leaves on the spot (three/remains.ts). */
  const remainsArt = made.keep(createRemainsArt(root, (name) => props.spawn(name)))
  /** …and the DISGUISES — a bush where a hidden pig stands
   * (three/decoyArt.ts). */
  const decoyArt = made.keep(createDecoyArt(root, (name) => props.spawn(name), props.sorted))
  /** …and the MOUNTS: a hull driven, a gun turned, and the barrel hung on
   * each that has one (three/mountArt.ts). */
  const mountArt = made.keep(createMountArt(assets.objects, props))
  /** …and the AIR STRIKE's airships (three/airshipArt.ts). */
  const airshipArt = made.keep(createAirshipArt(root, (name) => props.spawn(name)))
  /** …and the airship the battle sends by itself (three/airshipArt.ts). */
  const ambientArt = made.keep(createAirshipArt(root, (name) => props.spawn(name)))
  /** …and the birds, bees, butterflies and leaping fish (three/animalArt.ts). */
  const animalArt = made.keep(createAnimalArt(root, (name) => props.spawn(name)))
  /**
   * …and everything else the engine moves that has an IDENTITY: what is in the
   * air, what is coming down under a canopy, and the spot a blow left behind
   * (three/tween.ts). The camera rides these, and it eases where it stands but
   * not what it looks at — so a stepping target goes almost entirely into the
   * aim, which is the shake play reported.
   */
  const tween = createTween()
  const state = createSceneState(engine)
  const core: SceneCore = {
    host,
    assets,
    query,
    game,
    detail,
    map,
    onGameChanged,
    sounds,
    root,
    sky,
    weather,
    props,
    blockers,
    squad,
    faces,
    dropInArt,
    marker,
    chase,
    link,
    engine,
    battle,
    scenery,
    swings,
    heals,
    shots,
    grenades,
    mines,
    effects,
    effectArt,
    colouredPuffArt,
    hoofPuffArt,
    hurtSmokeArt,
    trailArt,
    packSmokeArt,
    fuseArt,
    dropletFlameArt,
    targetMarkerArt,
    chimneySmokeArt,
    airDrops,
    dropIn,
    weapons,
    openFov,
    bulletArt,
    rocketArt,
    grenadeArt,
    missileRocket,
    homingRocket,
    jetpackArt,
    mineArt,
    markArt,
    crossArt,
    mineGround,
    shadowArt,
    groundMarkArt,
    terrain,
    waterGrid,
    remainsArt,
    decoyArt,
    mountArt,
    airshipArt,
    ambientArt,
    animalArt,
    tween,
    state
  }
  // From here on a sound has somewhere to be (three/battle/soundWorld.ts).
  sounds.attend(soundWorld(core))

  const onFrame = (delta: number): void => {
    // The mission's clock does not start until the mission is on screen — but
    // a PAUSE is not that: the world stops and the camera goes touring.
    if (!running()) {
      if (paused()) {
        survey(core, delta)
        // Read off the battle itself: the pause's opening has just put the
        // barrel back, and no step has run since the snapshot (0x492018,
        // lib/game/hiddenBarrel.ts).
        mountArt.hideBarrel(battle.view().hiddenBarrel)
        chooseBodies(core)
        // A paused battle is drawn every picture still, plates and all.
        stepPlates(core, delta)
      }
      return
    }
    // The pregame card's camera is the pause's: one flight, which a pause over
    // the card neither starts again nor ends (`SetMode(7)` in mode 7 returns).
    if (state.now.pregame === null && state.flight !== null) {
      state.flight = null
      openingAfterPause(core)
    }
    state.time += delta
    state.lastFrame = delta
    // A GAP between two frames says a stall happened SOMEWHERE — render,
    // GC, IPC, the engine — where the engine.update line below says how
    // much of it was the engine's. The two together are what play's
    // "секунда-полсекунды пролага" needs to be attributed instead of
    // guessed: a fat gap over a thin update points OUTSIDE the engine.
    if (delta > 0.1) {
      window.api.logTelemetry(`[perf] frame gap ${(delta * 1000).toFixed(0)}ms`)
    }
    // Where this screen's camera stands, for the view that goes on from it when
    // the turn ends under it (lib/game/blastCamera.ts, `setLens`).
    battle.setLens(chase.lens())
    // The GAME, in whole steps — the order of events and everything running
    // with it, the engine's own business from end to end. A step that is about
    // to run leaves behind where the pig stood, which is what the picture is
    // drawn from (lib/game/engine.ts).
    const updateBegan = performance.now()
    const beforeStep = (): void => {
      state.before = stanceNow(core)
      tween.from(marks(core))
    }
    const steps = stepping.run(delta, {
      // **THE LINE COMES BEFORE THE SHOT**, so the rules are told whether the
      // pig is still talking before they step (0x46DBD6, lib/game/shot.ts).
      // …and the SERGEANT's line the same way: the beat between the wait at the
      // turn's end and the handover lasts exactly as long as he does
      // (lib/game/sergeant.ts). …and the SPEECH switch: off, the turn-start
      // arm says nothing at all.
      sound: () => ({ speaking: sounds.saying(), sargeSpeaking: sounds.sargeSaying(), speechOn: sounds.speechOn() }),
      setSound(flags) {
        battle.setSpeaking(flags.speaking)
        battle.setSargeSpeaking(flags.sargeSpeaking)
        battle.setSpeechOn(flags.speechOn)
      },
      update: (time, stop) => engine.update(time, beforeStep, stop),
      advance: (count, stop) => engine.advance(count, beforeStep, stop)
    })
    // **THE HITCH MEASURED, not guessed.** Play keeps feeling stalls while
    // the machine thinks ("пролаги пока свин думает"); a frame whose ENGINE
    // half ran long is logged with what it cost, so the next report points
    // at a number. 40 ms is over two whole frames at 60 — a real hiccup,
    // not noise.
    const updateMs = performance.now() - updateBegan
    if (updateMs > 40) {
      window.api.logTelemetry(
        `[perf] engine.update ${updateMs.toFixed(0)}ms (${steps} steps, delta ${(delta * 1000).toFixed(0)}ms)`
      )
    }
    // ONE reading of the battle, and everything below draws from it
    // (lib/game/snapshot.ts).
    const last = state.now
    state.now = engine.snapshot()
    if (last.pregame !== null && state.now.pregame === null) closeCard(core, last)
    // …and the water drifts and sways on the battle clock (three/waterGrid.ts).
    waterGrid.draw(state.now.clock)
    if (steps > 0) {
      state.after = stanceNow(core)
      tween.to(marks(core))
    }
    // A new acting pig is drawn where IT stands, never where the last one did —
    // on a frame with no step in it too: a handover can come between two
    // (`cutTurnBeat`), and this frame's `state.now` already names the new pig.
    if (state.before.pig !== state.now.acting) settle(core)
    // …and then everything that SHOWS it. Every mixer is brought into line with
    // what the engine now says each pig wears (three/wear.ts).
    wear.apply(state.now.pigs, engine.alpha())
    faces.draw(state.now.pigs, steps * STEP_SECONDS, sounds.speakers())
    show(core, delta)
    // …with a cross for each pig in the targeting view (three/battle/crosses.ts).
    crossPigs(core)
    // …and the name plates come and go by what that did to the camera.
    stepPlates(core, delta)
    marker.bob(state.time)
    // …and what the engine says is in the air gets drawn where it now is. Once
    // a frame, after everything that could have moved or spent one.
    bulletArt.draw(state.now.bullets, (shot) => drawnAt(core, `shot:${shot.id}`, shot))
    rocketArt.draw(state.now.bullets, (shot) => drawnAt(core, `shot:${shot.id}`, shot))
    grenadeArt.draw(state.now.lobs, (lob) => drawnAt(core, `lob:${lob.id}`, lob))
    missileRocket.draw(state.now.missile ? [state.now.missile] : [], (one) => drawnAt(core, 'missile', one))
    homingRocket.draw(state.now.homing ? [state.now.homing] : [], (one) => drawnAt(core, 'homing', one))
    const pack = state.now.jetpack.pack
    jetpackArt.draw(state.now, squad, pack === null ? null : drawnAt(core, 'pack', pack))
    // The minefield, through the eyes of whoever's turn it is: a buried mine is
    // shown to the side that has somebody near it who can see one, and to nobody
    // else, in the ground itself (lib/game/mines.ts).
    mineGround.draw(mines.revealed(game.currentPlayer.pigs))
    // …and every one that has been TRODDEN ON: play asked for the mine to show
    // itself the moment a foot finds it, and by then it is nobody's secret. Those
    // are the ENGINE's own art and get its model (`WE_APMIN`).
    mineArt.draw(mines.at(), mines.laid())
    // …and the mark over each of them that wears one, over a lob where the lob
    // is drawn (lib/game/projectileMark.ts; `up` takes it to the centre).
    markArt.draw(state.now.marks, (mark) => (mark.lob === null ? mark : drawnAt(core, `lob:${mark.lob}`, mark)))
    // …and the disguises, straight off the snapshot (lib/game/hide.ts).
    decoyArt.draw(state.now.decoys)
    // …and every mount where its box has been driven or turned, its barrel at
    // its tilt (lib/game/barrel.ts).
    mountArt.draw(state.now.mounts)
    // …all but the one the barrel cam looks along (lib/game/hiddenBarrel.ts).
    mountArt.hideBarrel(state.now.hiddenBarrel)
    // …and every sail, pump arm and radar dish as it has turned
    // (lib/game/turningPieces.ts), and every breakable knocked loose and every
    // crate thrown where its body is, turned as it is (lib/game/wokenPieces.ts,
    // lib/game/wokenCrates.ts).
    for (const one of state.now.turning) props.pose(one.id, one)
    for (const one of state.now.loose) props.pose(one.id, one)
    // …and every strike airship where it has flown to (lib/game/airships.ts).
    airshipArt.draw(state.now.airships, (ship) => drawnAt(core, `airship:${ship.id}`, ship), () => 0)
    // …and the ambient one, banked into its turn (lib/game/ambientAirships.ts).
    ambientArt.draw(
      state.now.ambient === null ? [] : [state.now.ambient],
      (ship) => drawnAt(core, `ambient:${ship.id}`, ship),
      (ship) => ship.roll
    )
    // …and the animals, each as its draw shows it now (lib/game/animalFlock.ts).
    animalArt.draw(state.now.animals, (animal) => drawnAt(core, `animal:${animal.id}`, animal))
    // **AND WHATEVER STANDS BETWEEN THE CAMERA AND THE PIG GOES SEE-THROUGH.**
    // Play: "здание не просвечивает когда свинья внутри." Indoors the camera has
    // nowhere to swing to — every heading is a wall (lib/game/sightline.ts) — so
    // the wall fades instead. From the eye to the pig's own middle rather than its
    // feet, or the floor it stands on counts as being in the way.
    // The eye in GAME space, wanted twice below: the sky is centred on it —
    // an infinite dome drawn at a size a depth buffer can hold (three/sky.ts) —
    // and the see-through test measures from it. AFTER `show`, which is what
    // moved the camera this frame.
    root.worldToLocal(state.eyeInGame.copy(host.camera.position))
    sky?.follow(state.eyeInGame)
    // The targeting view, mode 9, steps the sky fade down and every other view
    // back up; the pause's flight changes nothing (three/skyFade.ts). The level
    // dims the dome and the background and lifts the haze.
    const skyLevel = advanceSkyFade(skyFade, state.now.target !== null, delta)
    sky?.fade(skyLevel)
    fog.fade(skyLevel)
    // The weather rides the camera the same way, and takes its own drift off
    // how far the camera turned this frame — so it goes after `show` too.
    weather?.draw(delta)
    fadeBlockers(core)
    effectArt.draw(state.now.effects)
    colouredPuffArt.draw(state.now.effects)
    hoofPuffArt.draw(state.now.effects)
    groundMarkArt.draw(state.now.groundMarks)
    hurtSmokeArt.draw(state.now.effects)
    trailArt.draw(state.now.effects)
    fuseArt.draw(state.now.effects)
    dropletFlameArt.draw(state.now.effects)
    packSmokeArt.draw(state.now.effects)
    targetMarkerArt.draw(state.now.effects)
    chimneySmokeArt.draw(state.now.effects)
    airDropArt.draw(state.now.crates, (one) => drawnAt(core, `crate:${one.id}`, { x: 0, y: one.y, z: 0 }).y)
    // …and the shadow under everything that casts one, where it now stands
    // (three/battle/shadows.ts).
    castShadows(core)
    // …and the body each pig is seen in from where the camera now stands
    // (three/battle/bodies.ts).
    chooseBodies(core)
  }
  host.onFrame.add(onFrame)
  made.undo(() => host.onFrame.delete(onFrame))

  exposeDebug(core)

  return {
    battle,
    focus: (pig) => focus(core, pig),
    dropping: () => state.now.dropping,
    plates: (width, height) => plates(core, width, height),
    platesFade: () => platesFade(core),
    numbers: (width, height) => projectDamage(state.now.numbers, host.camera, root, width, height),
    eye: () => eye(core),
    blips: () => blips(core),
    charging: battle.charging,
    scoped: () => state.now.scoped,
    trainingStep: (step) => trainingStep(core, step),
    dispose: made.release
  }
}
