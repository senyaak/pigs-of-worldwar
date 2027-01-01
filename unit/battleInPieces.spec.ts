// A BATTLE'S SCENE BUILT IN PIECES (three/battle.ts `buildBattle`, issue #1492):
// stopped between any two of them it leaves nothing behind (R3), and what goes on
// between them changes no roll of the battle's. No window (unit/sceneFixture.ts).
// What the page shows meanwhile is e2e/002/battle-in-pieces.spec.ts. The whole scene
// being here, what it does NOT hold is asked too: a mark over the pig on turn.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { createEngine } from '../src/lib/game/engine'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { createMade } from '../src/renderer/src/pieces/made'
import type { BattleScene } from '../src/renderer/src/three/battle'
import { BLOCKS, GROUND, SKELETON, brainListeners, buildScene, mustered, newHost } from './sceneFixture'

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
  await buildScene(newHost(), made, async () => void (breaks += 1))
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
      const building = buildScene(host, made, async () => {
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
    expect(brainListeners(), `break ${stop}: still hears the AI`).toBe(0)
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
    scene = (await buildScene(host, made, async () => {})).scene
    expect(host.onFrame.size).toBe(1)
    expect(brainListeners()).toBe(1)
    scene.dispose()
  })
  expect(seen.left()).toEqual([])
  expect(host.scene.children).toEqual([])
  expect(host.scene.fog).toBeNull()
  expect(host.scene.background).toBe(background)
  expect(host.onFrame.size).toBe(0)
  expect(brainListeners()).toBe(0)
  // A second letting go undoes nothing twice.
  made.release()
  expect(brainListeners()).toBe(0)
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
  const { scene: pieces } = await buildScene(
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
  const { scene } = await buildScene(host, made, async () => {}, createBus(), undefined, null)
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
