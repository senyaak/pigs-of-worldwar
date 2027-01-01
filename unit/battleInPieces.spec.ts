// A BATTLE'S SCENE BUILT IN PIECES (three/battle.ts `buildBattle`, issue #1492):
// stopped between any two of them it leaves nothing behind (R3), and what goes on
// between them changes no roll of the battle's. Pure three.js over a map built to
// order; the page and its art are stand-ins, no Electron. What the page shows
// meanwhile is e2e/002/battle-in-pieces.spec.ts. The whole scene being here with no
// window, what it does NOT hold is asked here too: a mark over the pig on turn.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import type { Model } from '../src/lib/formats/model'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { DISTANCES, DetailLevel, threeBodies } from '../src/lib/game/detailLevel'
import { buildQuery, createEngine } from '../src/lib/game/engine'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { FACE_FILES } from '../src/lib/game/face/art'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { PLAYERS, fieldMap, musterGame } from '../src/lib/game/muster'
import type { Game } from '../src/lib/game/game'
import type { Bone, TerrainTexture, Texture } from '../src/renderer/src/api'
import type { SceneSound } from '../src/renderer/src/contracts/sound'
import { createMade } from '../src/renderer/src/pieces/made'
import type { Made } from '../src/renderer/src/pieces/made'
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
const SKELETON: Bone[] = Array.from({ length: 16 }, () => ({ parentIndex: 0, x: 0, y: 0, z: 0 }))
/** Texture 0 dry land, 1 open water: every colour translucent. */
const GROUND: TerrainTexture[] = [0x1234, 0x8000 | 0x1234].map((colour) => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(16).fill(128),
  palette: Uint16Array.from([colour]),
  indices: new Uint8Array(4)
}))
const BLOCKS = terrainBlocks(
  () => 100,
  (x) => ({ texture: x > 6000 ? 1 : 0 })
)
const FACES = FACE_FILES.map(skin)

/** What a battle is built of besides the page: the map, its two sides of two. */
const mustered = (): { game: Game; objects: MapObject[]; query: BattleSceneParts['query'] } => {
  const query = buildQuery(BLOCKS, GROUND)
  const teams = ['A', 'B'].map((name) => ({ name, pigNames: Array.from({ length: 9 }, (_, i) => `${name}${i}`) }))
  const { objects, squads } = fieldMap(RECORDS, teams, [], undefined, PLAYERS)
  return { game: musterGame({ squads, map: 'BOOM', ground: query, bodyOf: () => NO_BODY }), objects, query }
}

// ------------------------------------------------------------------- the page

/** The AI's replies listened to, which main sends as long as it is. */
let listening = 0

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

const newHost = (): SceneHost => {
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

const build = async (
  host: SceneHost,
  made: Made,
  turn: () => Promise<void>,
  bus: BattleBus = createBus(),
  weather: BattleSceneParts['assets']['weather'] = { kind: 'snow', images: [skin('snow0')] }
): Promise<BattleScene> => {
  withPage()
  const { OWN_STEPS, buildBattle } = await import('../src/renderer/src/three/battle')
  const { game, objects, query } = mustered()
  const canopy = { model: model(2), textures: [skin('CANOPY')] }
  return buildBattle({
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
    made,
    turn
  })
}

// ------------------------------------------------- what stands and what is gone

/** Everything with a `dispose` of three's that is put into a scene while `work`
 * runs, and whether it has been disposed of since. */
const watched = async (work: () => Promise<void>): Promise<{ all: number; left: () => string[] }> => {
  const objects: THREE.Object3D[] = []
  const gone = new Set<unknown>()
  const { add } = THREE.Object3D.prototype
  const { dispatchEvent } = THREE.EventDispatcher.prototype
  THREE.Object3D.prototype.add = function (...children) {
    objects.push(...children)
    return add.apply(this, children)
  }
  THREE.EventDispatcher.prototype.dispatchEvent = function (this: THREE.EventDispatcher, event) {
    if ((event as { type: string }).type === 'dispose') gone.add(this)
    dispatchEvent.call(this, event)
  }
  try {
    await work()
  } finally {
    THREE.Object3D.prototype.add = add
    THREE.EventDispatcher.prototype.dispatchEvent = dispatchEvent
  }
  const things = new Map<unknown, string>()
  for (const one of objects) {
    if (!(one instanceof THREE.Mesh || one instanceof THREE.Sprite)) continue
    // A sprite's geometry is three's own, one for them all.
    if (one instanceof THREE.Mesh) things.set(one.geometry, `a geometry of ${one.name || one.type}`)
    for (const material of [one.material].flat() as (THREE.MeshBasicMaterial | THREE.SpriteMaterial)[]) {
      things.set(material, `a material of ${one.name || one.type}`)
      if (material.map) things.set(material.map, `a texture of ${one.name || one.type}`)
    }
  }
  return { all: things.size, left: () => [...things].filter(([thing]) => !gone.has(thing)).map(([, name]) => name) }
}

/** The breaks of a whole build. */
const breaksOf = async (): Promise<number> => {
  let breaks = 0
  const made = createMade()
  await build(newHost(), made, async () => void (breaks += 1))
  made.release()
  return breaks
}

test('R3 stopped at any break, a battle leaves nothing behind it and builds nothing more', { tag: '@nodata' }, async () => {
  // issue #1492 R3 — "what was made is let go, and nothing goes on building".
  const breaks = await breaksOf()
  // issue #1492 R1 — the ground, the engine, the props and the squads are pieces
  // of their own: at least a break before each and one after the last.
  expect(breaks).toBeGreaterThanOrEqual(5)

  let most = 0
  for (let stop = 1; stop <= breaks; stop++) {
    const host = newHost()
    const { background } = host.scene
    const made = createMade()
    let at = 0
    const seen = await watched(async () => {
      const building = build(host, made, async () => {
        at += 1
        if (at !== stop) return
        // As the view does it (ui/battle/load.ts): everything goes here and now,
        // and the load is told so as it comes back from its break.
        made.release()
        throw new Error('put away')
      })
      await expect(building).rejects.toThrow('put away')
    })
    expect(at, `break ${stop}: built on`).toBe(stop)
    expect(seen.left(), `break ${stop}: not let go`).toEqual([])
    expect(host.scene.children, `break ${stop}: still in the scene`).toEqual([])
    expect(host.scene.fog, `break ${stop}: its haze stays`).toBeNull()
    expect(host.scene.background, `break ${stop}: its sky stays`).toBe(background)
    expect(host.onFrame.size, `break ${stop}: still stepped`).toBe(0)
    expect(listening, `break ${stop}: still hears the AI`).toBe(0)
    most = Math.max(most, seen.all)
  }
  // …and there was something to let go of: the ground, the props and the squads.
  expect(most).toBeGreaterThan(20)
})

test('R3 a battle that was up goes by the same list, once', { tag: '@nodata' }, async () => {
  const host = newHost()
  const { background } = host.scene
  const made = createMade()
  let scene: BattleScene | null = null
  const seen = await watched(async () => {
    scene = await build(host, made, async () => {})
    expect(host.onFrame.size).toBe(1)
    expect(listening).toBe(1)
    scene.dispose()
  })
  expect(seen.left()).toEqual([])
  expect(host.scene.children).toEqual([])
  expect(host.scene.fog).toBeNull()
  expect(host.scene.background).toBe(background)
  expect(host.onFrame.size).toBe(0)
  expect(listening).toBe(0)
  // A second letting go undoes nothing twice.
  made.release()
  expect(listening).toBe(0)
})

/** Everything a battle announces, in order, its creation included. */
const written = (): { bus: BattleBus; events: string[] } => {
  const bus = createBus()
  const events: string[] = []
  bus.on((event) => events.push(JSON.stringify(event)))
  return { bus, events }
}

test('UNCHANGED the battle rolls as one built at one go, whatever goes on between its pieces', { tag: '@nodata' }, async () => {
  // Two machines of a network battle build theirs with other breaks between, and
  // step the same battle: its rolls are one stream the engine draws from, from
  // its making on (docs/netplay.md; lib/game/random.ts).
  const { game, objects, query } = mustered()
  const one = written()
  const whole = createEngine({
    world: {
      game,
      blocks: BLOCKS,
      terrainArt: GROUND,
      objects,
      clips: [],
      skeleton: SKELETON,
      map: 'BOOM',
      parachutes: true
    },
    query,
    onChanged: () => {},
    bus: one.bus,
    computer: () => false
  })

  const host = newHost()
  const made = createMade()
  const other = written()
  let breaks = 0
  const pieces = await build(
    host,
    made,
    async () => {
      // What else the page has to do goes on, more of it at every break.
      breaks += 1
      for (let task = 0; task < breaks; task++) await Promise.resolve().then(() => Math.random())
    },
    other.bus
  )
  // Ten seconds of it, every pig smoking: when a puff leaves and where are both
  // rolled off that stream (lib/game/hurtSmoke.ts).
  for (const { bus } of [one, other]) {
    for (const { id } of game.players.flatMap((player) => player.pigs)) bus.emit({ kind: 'scorched', pig: id, frames: 250 })
  }
  for (let step = 0; step < 10 / FRAME_SECONDS; step++) {
    whole.update(FRAME_SECONDS)
    for (const frame of host.onFrame) frame(FRAME_SECONDS)
  }
  expect(other.events).toEqual(one.events)
  expect(JSON.stringify(pieces.battle.view())).toBe(JSON.stringify(whole.battle.view()))
  // …and there was something rolled to tell of.
  expect(one.events.filter((event) => event.includes('"smoked"')).length).toBeGreaterThan(20)
  made.release()
})

test('issue #1900 R1 nothing hangs over the pig on turn once it has landed', { tag: '@nodata' }, async () => {
  const host = newHost()
  const made = createMade()
  // In fair weather: a flake hangs over a pig too.
  const scene = await build(host, made, async () => {}, createBus(), null)
  const step = (): void => {
    for (const frame of host.onFrame) frame(FRAME_SECONDS)
  }
  for (let steps = 0; scene.dropping() && steps < 30 / FRAME_SECONDS; steps++) step()
  expect(scene.dropping(), 'the drop never ended').toBe(false)
  // …and two seconds on, past the card and with the last canopy gone.
  for (let steps = 0; steps < 2 / FRAME_SECONDS; steps++) step()

  const pig = scene.battle.view().loco
  host.scene.updateMatrixWorld(true)
  const over: string[] = []
  let drawn = 0
  host.scene.traverseVisible((one) => {
    if (!(one instanceof THREE.Mesh || one instanceof THREE.Sprite)) return
    drawn += 1
    const at = one.getWorldPosition(new THREE.Vector3())
    // World space is the game's with y and z negated.
    const aside = Math.hypot(at.x - pig.x, -at.z - pig.z)
    if (aside < 50 && at.y + pig.y > 100) over.push(`${one.name || one.type} ${one.geometry.type}`)
  })
  expect(drawn).toBeGreaterThan(5)
  // exe: scanner/acting-pig-mark.md, 0x44E290..0x44E5E5 — no draw call of the
  // battle's picture is a mark over the acting pig.
  expect(over).toEqual([])
  made.release()
})
