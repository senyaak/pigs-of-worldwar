// PHASE 002 (domain) — WHAT A PIG'S OWN UPDATE THROWS IS IN THE BATTLE'S LIST OF
// EFFECTS (#807): the hoof's puff, the hurt pig's smoke, the breath, the dust and the
// mad pig's colours, each made where the engine hears it and in the exe's order. In a
// whole headless engine on fixture ground, no Electron.
//
// What each is: unit/hoofPuff.spec.ts, unit/hurtPuff.spec.ts and
// unit/colouredPuffs.spec.ts. When a pig lets one go: unit/footsteps.spec.ts,
// unit/hurtSmoke.spec.ts, unit/heave.spec.ts and unit/colouredPuffs.spec.ts.

import { expect, test } from '@playwright/test'

import type { ClipFrames } from '../src/lib/game/clipPose'
import type { Effect } from '../src/lib/game/effects'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { HOOF_PUFF_COLOURS } from '../src/lib/game/hoofPuff'
import { PuffId } from '../src/lib/game/hurtPuff'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * BONE_FLOATS)
}))

const AT = { x: 500, y: -40, z: 300 }
const DRIFT = { x: 10, y: 0, z: 0 }
const SAND = 7

interface Scene {
  engine: Engine
  pig: Pig
  emit: (event: BattleEvent) => void
  /** The names of what is in the list, in its order. */
  names: () => string[]
  step: () => void
}

/** What an entry is, by what it carries; a landing's ring stands in the list as the
 * parent that has yet to build it. */
const nameOf = ({ hoof, puff, row }: Effect): string => {
  if (hoof !== null) return `hoof ${hoof.id.toString(16)}`
  if (puff !== null) return `puff ${puff.id.toString(16)}`
  return row === null ? 'child' : 'parent'
}

const scene = (map = 'SPEC'): Scene => {
  const flat = (): number => 0
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pig'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: { footOffset: 160 } },
      { x: 9000, z: 9000, heading: 0, body: { footOffset: 160 } }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: CLIPS,
      skeleton: [],
      map,
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false
  })
  return {
    engine,
    pig: game.players[0].pigs[0],
    emit: bus.emit,
    names: () => engine.snapshot().effects.map(nameOf),
    step: () => engine.update(STEP_SECONDS)
  }
}

test('#807: a step throws the ground\'s puff into the list, where the hoof came down', { tag: '@nodata' }, () => {
  const { engine, pig, emit, step } = scene()
  emit({ kind: 'stepped', pig: pig.id, foot: 0, surface: SAND, at: AT, soft: false, bare: false })
  const [{ hoof, at }] = engine.snapshot().effects
  // exe: effects/hoof-puff.md, 0x475421 — one effect at the step's own point; type 7
  // is 0x29, its records 0x1CA0.
  expect(at).toEqual(AT)
  if (hoof === null || hoof.cloud === null) throw new Error('no cloud off the sand')
  expect(hoof.id).toBe(0x29)
  expect(hoof.cloud.colours[0]).toEqual(HOOF_PUFF_COLOURS[0x29])
  // exe: effects/child-first-update.md § The two cases — stepped in the step that made
  // it, whose age step is 0x14 (0x48946f).
  step()
  expect(hoof.cloud.age).toBe(20)
})

test('#807: a landing raises its ring and then throws its footstep\'s puff', { tag: '@nodata' }, () => {
  const { pig, emit, names } = scene()
  // exe: movement/landing.md, `Pig::Land` — the ring's constructor call 0x470AE9,
  // then the footstep 0x470B19.
  emit({ kind: 'landed', pig: pig.id, at: AT, surface: SAND, dropped: false })
  expect(names()).toEqual(['parent', 'hoof 29'])
})

test('#807: a flying contact raises its ring and then scuffs, and an object is not scuffed', { tag: '@nodata' }, () => {
  const land = scene()
  // exe: movement/landing.md — over 75 the ring (0x471143), then over 25 the sound and,
  // on the landscape alone, `Pig::Footstep(0, 0x28, 0, 0)` (0x4711b8).
  land.emit({ kind: 'thudded', at: AT, volume: 8, dust: true, surface: SAND })
  expect(land.names()).toEqual(['parent', 'hoof 29'])
  const soft = scene()
  soft.emit({ kind: 'thudded', at: AT, volume: 3, dust: false, surface: SAND })
  expect(soft.names()).toEqual(['hoof 29'])
  const object = scene()
  object.emit({ kind: 'thudded', at: AT, volume: 8, dust: true, surface: null })
  expect(object.names()).toEqual(['parent'])
})

test('#763 R2: a night map\'s step on sand makes an effect with no cloud', { tag: '@nodata' }, () => {
  // exe: effects/hoof-puff.md, 0x48936c..0x489396; sky/notes.md — BAY's mood is 2.
  const { engine, pig, emit } = scene('BAY')
  emit({ kind: 'stepped', pig: pig.id, foot: 0, surface: SAND, at: AT, soft: false, bare: false })
  expect(engine.snapshot().effects.map((one) => one.hoof)).toEqual([{ id: 0x29, cloud: null }])
})

test('#807: each puff a pig lets go is its own effect, drifting as its maker sent it', { tag: '@nodata' }, () => {
  const { engine, pig, emit } = scene()
  const made = (event: BattleEvent): unknown => {
    emit(event)
    const effects = engine.snapshot().effects
    const { puff, at } = effects[effects.length - 1]
    if (puff === null) throw new Error(`no puff off ${event.kind}`)
    return { id: puff.id, drift: puff.drift, at }
  }
  // exe: effects/hurt-smoke.md, 0x46CCE0 — 0x26, its words 0, 1 and 2 coming to no
  // drift at 20/256.
  expect(made({ kind: 'smoked', pig: pig.id, at: AT })).toEqual({ id: PuffId.Hurt, drift: { x: 0, y: 0, z: 0 }, at: AT })
  // exe: effects/coloured-puffs.md — the emitter's table 0x475930: 2 and 3 are 0x26, 1
  // and 5 are 0x10.
  expect(made({ kind: 'dusted', pig: pig.id, at: AT, drift: DRIFT })).toEqual({ id: PuffId.Hurt, drift: DRIFT, at: AT })
  expect(made({ kind: 'breathed', pig: pig.id, at: AT, drift: DRIFT })).toEqual({ id: PuffId.Breath, drift: DRIFT, at: AT })
  // exe: 0x46D466, 0x46D3F0 and 0x46D4A0 — the mad pig's.
  for (const puff of [PuffId.EarSteam, PuffId.Snort, PuffId.Fart]) {
    expect(made({ kind: 'puffed', pig: pig.id, puff, at: AT, drift: DRIFT })).toEqual({ id: puff, drift: DRIFT, at: AT })
  }
})

test('#807: a puff takes its first step in the battle step that made it', { tag: '@nodata' }, () => {
  const { engine, pig, emit, step } = scene()
  emit({ kind: 'smoked', pig: pig.id, at: AT })
  step()
  const [{ puff }] = engine.snapshot().effects
  if (puff === null) throw new Error('no puff in the list')
  // exe: effects/child-first-update.md § The two cases — the walk that updates the pig
  // comes to its puff. effects/hurt-smoke.md — Init's particle and tick 1's
  // (0x48AB3D), each a step of 15 old (0x48A783).
  expect(puff.slots.map((one) => one.age)).toEqual([15, 15])
})

test('#807: a mad pig that smokes lets its smoke go before its steam', { tag: '@nodata' }, () => {
  const { engine, pig, emit, step } = scene()
  engine.madness.afflict(pig)
  emit({ kind: 'scorched', pig: pig.id, frames: 1600 })
  // One world step makes both when the smoke's one in sixteen comes up while it is mad.
  const orders = new Set<string>()
  let before = new Set<Effect>()
  for (let n = 0; n < 600; n++) {
    step()
    const now = engine.snapshot().effects
    const born = now.filter((one) => !before.has(one)).map(nameOf)
    if (born.includes('puff 26') && born.includes('puff 11')) orders.add(born.join(', '))
    before = new Set(now)
  }
  // exe: the pig's update — its smoke block 0x46CC0C..0x46CD01 stands before the
  // madness 0x46D1FA..0x46D53A, whose steam goes from both ears (0x46D466).
  expect([...orders]).toEqual(['puff 26, puff 11, puff 11'])
})

test('#807: two battles of one seed throw the same effects, step for step', { tag: '@nodata' }, () => {
  // Every roll is the battle's one stream, so two machines of a network game that step
  // the same inputs have the same list (docs/netplay.md).
  const run = (): string[] => {
    const { engine, pig, emit, step } = scene()
    engine.madness.afflict(pig)
    emit({ kind: 'scorched', pig: pig.id, frames: 300 })
    const each: string[] = []
    for (let n = 0; n < 200; n++) {
      if (n % 40 === 0) emit({ kind: 'stepped', pig: pig.id, foot: 0, surface: SAND, at: AT, soft: false, bare: false })
      step()
      each.push(JSON.stringify(engine.snapshot().effects))
    }
    return each
  }
  const [one, other] = [run(), run()]
  expect(one.some((list) => list.includes('"cloud":{'))).toBe(true)
  expect(one.some((list) => list.includes(`"id":${PuffId.EarSteam}`))).toBe(true)
  expect(other).toEqual(one)
})
