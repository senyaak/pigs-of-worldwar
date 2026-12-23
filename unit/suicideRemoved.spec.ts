// PHASE 002 (domain) — 51 SUICIDE takes its pig OFF THE FIELD, through the
// whole headless engine and the battle's record (#995).
//
// The arm hurts nobody but the pigs round it: before the blast is made it
// zeroes its own pig's health, sets its state to 8, REMOVED, and stops it being
// drawn (0x47CBD7, 0x47CBDE, 0x47CBE4), and calls neither `TakeDamage`, nor the
// kill handler, nor the death dispatcher (`weapons/suicide.md` § State 8). So
// there is no corpse and no dying, nobody's kill, and nothing for the end of
// the turn to watch. The arm alone is unit/suicide.spec.ts.

import { test, expect } from '@playwright/test'

import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { fall, newSquad, writeBack } from '../src/lib/game/roster'
import { SKILL } from '../src/lib/game/skills'
import { listenRecord } from '../src/renderer/src/ui/battle/record'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { terrain, terrainBlocks } from './fixture'

const GRUNT = 0
/** A class with a SUICIDE of its own (lib/game/kits.ts). */
const ENGINEER = 6

/** Far enough from the blast at the origin to take part of it and live, and to
 * be thrown (its reach is 2048, unit/suicide.spec.ts). */
const NEAR = { x: 1100, z: 0 }
/** …and out of its reach altogether. */
const FAR = { x: 0, z: 9000 }

/** What a spec changes of the field. */
interface Field {
  /** The grunts on the engineer's side, far from the blast. */
  mates?: number
  /** Where side B's only pig stands. */
  foe?: { x: number; z: number }
  training?: boolean
  /** A turn's length: short where the spec waits several of them out. */
  turnSeconds?: number
}

/** An engineer at the origin with 51 in hand, its turn running, on flat open
 * ground, with a view's own record listening to the battle. */
const rig = ({ mates = 1, foe = NEAR, training = false, turnSeconds }: Field = {}) => {
  const mateNames = Array.from({ length: mates }, (_, at) => `mate${at}`)
  const game = new Game({
    turnSeconds,
    players: [
      { name: 'A', pigNames: ['sapper', ...mateNames] },
      { name: 'B', pigNames: ['foe'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: ENGINEER },
      ...mateNames.map((_, at) => ({ x: -9000, z: 1000 * at, heading: 0, pigClass: GRUNT })),
      { ...foe, heading: 0, pigClass: GRUNT }
    ]
  })
  game.cutTurnStart()
  const [ours, theirs] = game.players.map((player) => player.pigs)
  const sapper = ours[0]
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  // The view's own state loads the whole screen; the record reads these two.
  const ui: Pick<UiCore['state'], 'game' | 'fallen'> = { game, fallen: [] }
  listenRecord({ state: ui } as unknown as UiCore, bus, () => {}, () => {})
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 53, rotations: new Float32Array() })),
      skeleton: [],
      map: training ? 'CAMP' : 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(() => 0)
  })
  const step = (): void => {
    expect(engine.update(STEP_SECONDS)).toBe(1)
  }
  const until = (what: string, done: () => boolean, seconds: number, each: () => void = () => {}): void => {
    for (let left = seconds / STEP_SECONDS; !done(); left--) {
      if (left <= 0) throw new Error(`never: ${what}`)
      step()
      each()
    }
  }
  /** What was said of one pig, by kind. */
  const saidOf = (pig: Pig): string[] =>
    heard.filter((one) => 'pig' in one && one.pig === pig.id).map((one) => one.kind)
  /** FIRE pressed with 51 in hand, and run to the blast. */
  const blowUp = (): void => {
    sapper.holding = SKILL.SUICIDE
    until('the pig may act', () => engine.battle.view().mayAct, 10)
    engine.battle.setFiring(true, true)
    step()
    engine.battle.setFiring(false, false)
    heard.length = 0
    until('the blast', () => heard.some((one) => one.kind === 'blasted'), 5)
  }
  return { game, sapper, ours, foe: theirs[0], engine, heard, saidOf, until, blowUp, fallen: ui.fallen }
}

test('R1 WHEN a pig uses 51 THEN it is off the field before its blast, and leaves no corpse', { tag: '@nodata' }, () => {
  const { sapper, engine, heard, saidOf, until, blowUp, game } = rig()
  blowUp()
  // exe: weapons/suicide.md, 0x47CBD7 — the health zeroed; 0x47CBDE — the
  // state 8, REMOVED; 0x47CBE4 — not drawn. All ahead of the blast (0x47CC3D).
  expect(sapper.health).toBe(0)
  expect(sapper.dead).toBe(true)
  expect(sapper.gone).toBe(true)
  const kinds = heard.map((one) => one.kind)
  expect(kinds.filter((kind) => kind === 'pigRemoved')).toHaveLength(1)
  expect(kinds.indexOf('pigRemoved')).toBeLessThan(kinds.indexOf('blasted'))
  // exe: 0x47A225, 0x47CBDE — the fire arm ends the pig; no corpse is claimed,
  // so nothing lies there, dies, blows up or leaves boots behind.
  expect(engine.corpses.live()).toBe(0)
  until('the turn is handed on', () => game.currentPig !== sapper, 60)
  expect(engine.corpses.live()).toBe(0)
  // exe: weapons/suicide.md § State 8 — no `TakeDamage`, no kill handler and no
  // death dispatcher: no number over it, no squeal, no death, no remains.
  const said = saidOf(sapper)
  for (const kind of ['damaged', 'hurt', 'killed', 'dying', 'remains', 'flung']) expect(said).not.toContain(kind)
})

test('R1 the suicide is nobody\'s kill: not its own side\'s loss, not a friend killed', { tag: '@nodata' }, () => {
  const { sapper, engine, blowUp } = rig()
  blowUp()
  // exe: damage/kill-handler.md — the friends-killed and the score are the kill
  // handler's (0x467DD2..0x467DE0, 0x499240), which the arm never calls.
  expect(engine.battle.tally.friends(sapper.id)).toBe(0)
  expect(engine.battle.tally.kills(sapper.id)).toBe(0)
})

test('UNCHANGED: a pig its blast kills is still the acting pig\'s kill', { tag: '@nodata' }, () => {
  const { game, sapper, foe, engine, until, blowUp } = rig({ foe: { x: 300, z: 0 } })
  blowUp()
  until('the pass over the hurt kills it', () => foe.dead === true, 60)
  // exe: weapons/suicide.md — 0x1900 of damage at the core is fifty points, a
  // grunt's all; damage/kill-handler.md 0x467DB9..0x467E11 — the credit is the
  // acting side's controller's pig, gone from the field or not.
  expect(game.currentPig).toBe(sapper)
  expect(engine.battle.tally.kills(sapper.id)).toBe(1)
})

test('R1 on the training ground the pig goes as well: the arm asks for no floor', { tag: '@nodata' }, () => {
  const { sapper, blowUp } = rig({ training: true })
  blowUp()
  // exe: weapons/suicide.md, arm 0x47CBA0..0x47CC9B read whole — the training
  // floor is `TakeDamage`'s, and the arm writes the health itself (0x47CBD7).
  expect(sapper.gone).toBe(true)
  expect(sapper.health).toBe(0)
})

test('R2 WHEN the next pig of its side is chosen THEN the suicider is skipped', { tag: '@nodata' }, () => {
  const { game, sapper, ours, until, blowUp, foe } = rig({ mates: 2, turnSeconds: 5 })
  blowUp()
  const order: Pig[] = []
  for (let turn = 0; turn < 6; turn++) {
    const now = game.currentPig
    until('the turn is handed on', () => game.currentPig !== now, 120, () => game.cutTurnStart())
    order.push(game.currentPig)
  }
  // exe: turns/notes.md § Team::NextPig — the walk passes over a pig that is
  // not standing, state 8 among them, so the side's two mates take its turns
  // between them.
  expect(order).toEqual([foe, ours[1], foe, ours[2], foe, ours[1]])
  expect(order).not.toContain(sapper)
})

test('R2 WHEN the roster is written back THEN the suicider\'s slot is emptied, in its order', { tag: '@nodata' }, () => {
  const { fallen, blowUp, ours } = rig({ mates: 2, foe: FAR })
  expect(fallen).toEqual([])
  blowUp()
  // exe: weapons/suicide.md, 0x47CC8A..0x47CC98 — the arm stamps the pig with
  // its side's order of death and puts the count up, so the slot is the first
  // to fall…
  expect(fallen).toEqual([0])
  const squad = newSquad(ours.map((pig) => pig.name), [0, 1, 2], 0)
  for (const slot of fallen) fall(squad, slot)
  // exe: 0x497930, 0x497A18..0x497A25 — …and the writeback stores that order in
  // the slot, −1 for a pig that stood.
  expect(writeBack(squad, 3).map((pig) => pig.deathOrder)).toEqual([0, -1, -1])
})

test('R3 WHEN all is still after the blast THEN the camera is still mode 2\'s: no dying takes it', { tag: '@nodata' }, () => {
  const { game, sapper, foe, engine, until, blowUp } = rig()
  blowUp()
  expect(engine.snapshot().blast).not.toBeNull()
  const watched: (Pig['id'] | null)[] = []
  let dropped = 0
  let resting = 0
  until('the turn is handed on', () => game.currentPig !== sapper, 60, () => {
    if (game.currentPig !== sapper) return
    watched.push(engine.battle.view().hurtWatch)
    if (engine.snapshot().blast === null) dropped++
    if (!engine.tumbles.has(foe)) resting++
  })
  // The pig the blast threw came to rest before the turn went on, so the field
  // was still while the camera held.
  expect(foe.dead).not.toBe(true)
  expect(resting).toBeGreaterThan(1)
  // exe: weapons/suicide.md § State 8 — the walk for who is dying passes over
  // state 8 (0x497709), so mode 15 is never set (0x4977FC) and the arm's mode 2
  // (0x47CC67) stays.
  expect(watched).not.toContain(sapper.id)
  expect(dropped).toBe(0)
})

test('WHEN the suicider was its side\'s last pig THEN that side is out and the battle is over', { tag: '@nodata' }, () => {
  const { heard, until, blowUp } = rig({ mates: 0, foe: FAR })
  blowUp()
  until('the mission is over', () => heard.some((one) => one.kind === 'missionOver'), 60)
  // exe: turns/notes.md, 0x4990D0 — a side is in while it has a pig standing,
  // and state 8 is not standing.
  expect(heard.find((one) => one.kind === 'missionOver')).toMatchObject({ won: false })
})
