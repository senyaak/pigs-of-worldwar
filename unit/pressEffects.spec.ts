// PHASE 002 (domain) — WHAT A PRESS OF FIRE MAKES IS IN THE BATTLE'S LIST OF EFFECTS
// (#807): the target marker 5 and its five 4s, the dark puff 6 of a jetpack let go, and
// the same puff of a HIDE decoy and of a dropped crate's first touch. In a whole headless engine on fixture ground, no
// Electron.
//
// What each is: unit/targetMarker.spec.ts and unit/jetpackScreen.spec.ts. The marker off
// a real press is in unit/targetingArm.spec.ts, the exhaust in
// unit/projectileEffectsBattle.spec.ts.

import { expect, test } from '@playwright/test'

import type { ClipFrames } from '../src/lib/game/clipPose'
import type { Effect } from '../src/lib/game/effects'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DecoyGoes } from '../src/lib/game/hide'
import { hungId } from '../src/lib/game/hungEffect'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * BONE_FLOATS)
}))

const AT = { x: 500, y: -40, z: 300 }

interface Scene {
  engine: Engine
  pig: Pig
  emit: (event: BattleEvent) => void
  /** What is in the list, in its order. */
  names: () => string[]
  step: () => void
}

const nameOf = ({ marker, dark, hung, gas, row }: Effect): string => {
  if (marker !== null) return 'ring'
  if (dark.length > 0) return 'dark'
  if (hung !== null) return hungId(hung.art).toString(16)
  if (gas !== null) return 'gas'
  return row === null ? 'marker' : 'parent'
}

const scene = (seed = 7): Scene => {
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
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false,
    seed
  })
  return {
    engine,
    pig: game.players[0].pigs[0],
    emit: bus.emit,
    names: () => engine.snapshot().effects.map(nameOf),
    step: () => engine.update(STEP_SECONDS)
  }
}

const placed = (at = AT): BattleEvent => ({ kind: 'targetPlaced', at, pig: null })

test('#807: a target put down makes the marker, its rings behind it, on whole units', { tag: '@nodata' }, () => {
  const { engine, emit, names } = scene()
  emit(placed({ x: 500.7, y: -40.7, z: -300.7 }))
  // exe: effects/marker.md — effect 5 is in the list before its Init (0x488539..0x48856A)
  // makes the five 4s, each at its point; the press hands over whole words (0x493A84).
  expect(names()).toEqual(['marker', 'ring', 'ring', 'ring', 'ring', 'ring'])
  for (const { at } of engine.snapshot().effects) expect(at).toEqual({ x: 500, y: -40, z: -300 })
})

test('#807: what a press makes takes its first step in the battle step of the press', { tag: '@nodata' }, () => {
  const { engine, emit, step } = scene()
  emit(placed())
  emit({ kind: 'packLetGo', pig: 0, at: AT })
  step()
  // exe: the fire routine 0x48FCA0 runs at 0x47FB35, ahead of the world's step
  // (0x4A8930 at 0x47FBD4), whose walk so finds them all.
  const all = engine.snapshot().effects
  expect(all.map((one) => one.frame)).toEqual(Array(7).fill(1))
  // Type 7's age step 1 (0x486D1A), type 8's 5 (0x486D41).
  expect(all.flatMap((one) => (one.marker === null ? [] : [one.marker.slots[0].age]))).toEqual(Array(5).fill(1))
  expect(all[6].dark.map((one) => one.age)).toEqual(Array(5).fill(5))
})

test('#807: letting go of the jetpack makes the puff first, and then hangs the trail', { tag: '@nodata' }, () => {
  const { engine, pig, names, step } = scene()
  const { jetpack } = engine
  expect(jetpack.begin(pig, 512)).toBe(true)
  while (!jetpack.bailable()) step()
  const before = jetpack.state().pack
  if (before === null) throw new Error('no pack up')
  expect(jetpack.bail()).toBe(true)
  // exe: the let-go's arm — 6 at 0x435C7F, where the pack still is, and 0x14 at 0x435E1B,
  // once it has turned and jumped.
  expect(names()).toEqual(['21', '22', 'dark', '14'])
  const all = engine.snapshot().effects
  expect(all[2].at).toEqual({ x: before.x, y: before.y, z: before.z })
  expect(all[3].at).not.toEqual(all[2].at)
})

test('#807: a decoy that passed a left-over on goes in the dark puff, and one that did not in the smoke', { tag: '@nodata' }, () => {
  // exe: weapons/hidden-pig-hit.md § The break — 0x48D8D3 and 0x48D909.
  const gone = (goes: DecoyGoes): string[] => {
    const { pig, emit, names } = scene()
    emit({ kind: 'revealed', pig: pig.id, broke: { goes, at: AT } })
    return names()
  }
  expect(gone(DecoyGoes.Puff)).toEqual(['dark'])
  expect(gone(DecoyGoes.Smoke)).toEqual(['parent'])
})

test('#807: a dropped crate puffs where it first touches, and not again as it lands', { tag: '@nodata' }, () => {
  const { engine, emit, names } = scene()
  engine.scenery.handOut(1, 1, { x: 4000, y: 0, z: 4000 }, 0)
  const [{ id }] = engine.scenery.remaining()
  // exe: objects/vehicle-touch.md § Under its parachute — 0x46661E, a body's touch, and
  // objects/airship-crate-fall.md — 0x4663CD, the ground's: effect 6 at the crate. When it
  // is told: unit/crateCanopy.spec.ts.
  emit({ kind: 'crateThud', id, at: AT })
  expect(names()).toEqual(['dark'])
  expect(engine.snapshot().effects[0].at).toEqual(AT)
  emit({ kind: 'crateLanded', id })
  expect(names()).toEqual(['dark'])
  expect(engine.effects.busy()).toBe(false)
})

test('#807: neither holds the turn', { tag: '@nodata' }, () => {
  // The remake's own, as it was: what the exe waits on is senyaak/pigs-of-worldwar#1189.
  const { engine, emit, step } = scene()
  emit(placed())
  emit({ kind: 'packLetGo', pig: 0, at: AT })
  expect(engine.effects.busy()).toBe(false)
  step()
  expect(engine.effects.busy()).toBe(false)
})

test('#807: two battles of one seed have the same marker and the same puff, and another seed another', { tag: '@nodata' }, () => {
  // Every roll is the battle's one stream, so two machines of a network game that step
  // the same inputs have the same list (docs/netplay.md).
  const run = (seed: number): string[] => {
    const { engine, pig, emit, step } = scene(seed)
    engine.jetpack.begin(pig, 512)
    const each: string[] = []
    for (let n = 0; n < 200; n++) {
      if (n === 10) emit(placed())
      if (n === 40) engine.jetpack.bail()
      step()
      each.push(JSON.stringify(engine.snapshot().effects))
    }
    return each
  }
  const one = run(7)
  expect(one.some((list) => list.includes('"marker":{'))).toBe(true)
  expect(one.some((list) => list.includes('"dark":[{'))).toBe(true)
  expect(run(7)).toEqual(one)
  expect(run(8)).not.toEqual(one)
})
