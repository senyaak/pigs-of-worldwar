// A BATTLE'S WHOLE SCENE with no window: three.js over a map built to order, two
// sides of two pigs on flat ground. The page and its art are stand-ins, no
// Electron; `host.onFrame` is what steps it.

import * as THREE from 'three'

import type { Model } from '../src/lib/formats/model'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { DISTANCES, DetailLevel, threeBodies } from '../src/lib/game/detailLevel'
import { buildQuery } from '../src/lib/game/engine'
import { FACE_FILES } from '../src/lib/game/face/art'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { PLAYERS, fieldMap, musterGame } from '../src/lib/game/muster'
import type { Game } from '../src/lib/game/game'
import type { DropLift } from '../src/lib/game/parachute'
import type { Bone, TerrainTexture, Texture } from '../src/renderer/src/api'
import type { SceneSound } from '../src/renderer/src/contracts/sound'
import type { Made } from '../src/renderer/src/pieces/made'
import { HEART, NUMBER_DIGITS } from '../src/lib/game/explTims'
import type { BattleScene, BattleSceneParts } from '../src/renderer/src/three/battle'
import type { SceneHost } from '../src/renderer/src/three/scene'
import { classArt } from '../src/renderer/src/three/soldiers'
import { terrainBlocks } from './fixture'

// ------------------------------------------------------------ the map to order

/** `existsForPlayers`'s flag bits and field 28's, as unit/twoPlayerBattle.spec.ts
 * has them off 0x4A58CB and 0x4A5D2A. */
const PLACED = 0x20
const ONE_PLAYER = 0x01
const PLAYER = 0x01

const marker = (id: number, side: number): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = side === 0 ? PLAYER : 0
  return {
    name: 'GR_ME',
    id,
    type: 0,
    x: id * 700,
    y: 0,
    z: side * 900,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: (1 << (8 + side)) | PLACED | ONE_PLAYER,
    contents: null,
    fields
  } as unknown as MapObject
}
const crate = { ...marker(5, 0), name: 'TREE', box: { x: 64, y: 64, z: 64 }, flags: PLACED | ONE_PLAYER } as MapObject
const RECORDS = [marker(1, 0), marker(2, 0), marker(3, 1), marker(4, 1), crate]

const model = (triangles: number): Model => ({
  positions: Float32Array.from({ length: triangles * 9 }, (_, i) => i % 7),
  normals: new Float32Array(triangles * 9),
  uvs: new Float32Array(triangles * 6),
  boneIndices: new Int16Array(triangles * 3),
  lightBone: 0,
  groups: [{ texture: 0, start: 0, count: triangles * 3 }],
  triangleCount: triangles,
  sourceTriangles: triangles,
  sourceQuads: 0,
  vertexCount: triangles * 3
})
const skin = (name: string): Texture => ({ name, width: 1, height: 1, rgba: new Uint8Array([255, 255, 255, 255]) })
export const SKELETON: Bone[] = Array.from({ length: 16 }, () => ({ parentIndex: 0, x: 0, y: 0, z: 0 }))
/** Texture 0 dry land, 1 open water: every colour translucent. */
export const GROUND: TerrainTexture[] = [0x1234, 0x8000 | 0x1234].map((colour) => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(16).fill(128),
  palette: Uint16Array.from([colour]),
  indices: new Uint8Array(4)
}))
export const BLOCKS = terrainBlocks(
  () => 100,
  (x) => ({ texture: x > 6000 ? 1 : 0 })
)
const FACES = FACE_FILES.map(skin)

/** What a battle is built of besides the page: the map, its two sides of two, each
 * pig opening the level as `drop` says, or as its marker does. */
export const mustered = (drop?: DropLift): { game: Game; objects: MapObject[]; query: BattleSceneParts['query'] } => {
  const query = buildQuery(BLOCKS, GROUND)
  const teams = ['A', 'B'].map((name) => ({ name, pigNames: Array.from({ length: 9 }, (_, i) => `${name}${i}`) }))
  const { objects, squads } = fieldMap(RECORDS, teams, [], undefined, PLAYERS)
  if (drop !== undefined) for (const spawn of squads.flatMap((squad) => squad.spawns)) spawn.drop = drop
  return { game: musterGame({ squads, map: 'BOOM', ground: query, bodyOf: () => NO_BODY }), objects, query }
}

// ------------------------------------------------------------------- the page

/** The AI's replies listened to, which main sends as long as it is. */
let listening = 0
export const brainListeners = (): number => listening

/** Node handed the few things of the page a scene asks for. The input layer and
 * the debug surface hang themselves on `window.pow` (input/controller.ts). */
const withPage = (): void => {
  const page = {
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => null }) },
    api: {
      brainSend: () => {},
      onBrainReply: () => {
        listening += 1
        return () => (listening -= 1)
      },
      logTelemetry: () => {},
      loadModel: async () => ({ ok: true, model: model(1), textures: [skin('WE')] })
    }
  }
  Object.assign(globalThis, { window: globalThis, ...page })
}

export const newHost = (): SceneHost => {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x23271d)
  return {
    scene,
    camera: new THREE.PerspectiveCamera(),
    onInput: new Set(),
    holds: new Set(),
    onFrame: new Set(),
    ready: async () => {},
    frameObject: () => {},
    canvas: { width: 640, height: 480 } as HTMLCanvasElement,
    drawThrough: () => {}
  }
}

const SILENCE: SceneSound = {
  attend: () => {},
  follow: () => {},
  reset: () => {},
  clockTick: () => {},
  gasHissing: () => {},
  stepped: () => {},
  played: () => [],
  spoken: () => [],
  heard: () => [],
  saying: () => false,
  speakers: () => new Set(),
  sargeSaying: () => false,
  speechOn: () => true,
  sargeSpoken: () => []
}

/** The scene of `mustered`'s battle, built on `host` with `turn` at each break. */
export const buildScene = async (
  host: SceneHost,
  made: Made,
  turn: () => Promise<void>,
  bus: BattleBus = createBus(),
  drop?: DropLift,
  weather: BattleSceneParts['assets']['weather'] = { kind: 'snow', images: [skin('snow0')] }
): Promise<{ scene: BattleScene; game: Game }> => {
  withPage()
  const { OWN_STEPS, buildBattle } = await import('../src/renderer/src/three/battle')
  const { game, objects, query } = mustered(drop)
  const canopy = { model: model(2), textures: [skin('CANOPY')] }
  const scene = await buildBattle({
    host,
    query,
    game,
    assets: {
      blocks: BLOCKS,
      terrainTextures: GROUND,
      mineGround: GROUND[0],
      water: GROUND[0],
      shadow: skin('shad_org'),
      ptp0: skin('ptp0'),
      ptp1: skin('ptp1'),
      numbers: { digits: NUMBER_DIGITS.map(skin), heart: skin(HEART) },
      cross: skin('cross'),
      groundMarks: new Map([['print', skin('print')]]),
      soldiers: [
        { base: classArt(0), nation: 0, models: threeBodies(() => ({ model: model(2), textures: [skin('EYES000.TIM')] })) }
      ],
      skeleton: SKELETON,
      hats: new Map(),
      clips: [],
      objects,
      props: [{ name: 'TREE', model: model(3), textures: [{ ...GROUND[0], name: 'TREE' }], boards: [] }],
      strings: [],
      canopy,
      faces: FACES,
      sky: { name: 'sunny', above: model(1), below: model(1), textures: [skin('sky')] },
      weather
    },
    detail: DISTANCES[DetailLevel.High],
    computer: () => false,
    onGameChanged: () => {},
    map: 'BOOM',
    mission: 'BOOM',
    drop: true,
    onCollected: () => {},
    bus,
    sound: SILENCE,
    letters: () => null,
    running: () => true,
    paused: () => false,
    steps: OWN_STEPS,
    network: null,
    pregame: false,
    respawnStores: undefined,
    made,
    turn
  })
  return { scene, game }
}
