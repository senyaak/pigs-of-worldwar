// PHASE 002 (domain) — A PRESS OF 52 HEALING HANDS WITH NOBODY TO HEAL, through
// the whole headless engine: the gesture, the press view and the turn (#341).
//
// `Pig::Fire` (0x469360) asks for the press view, plays the mutter and lights
// the ten-frame fuse before anybody is looked for (0x469518..0x469547,
// 0x46937B), and `Pig::Attack` starts clip 78 when the fuse is out. Only clip
// 78's event 65 runs the arm that searches, and one that finds nobody, or a pig
// that lacks nothing, plays P_OWW and nothing more (`weapons/healing-hands.md`
// § From FIRE to the heal and § The arm 0x47B894; `weapons/fire/press-camera.md`
// § How long it lasts). So such a press looks like any other until the hands
// land. The hands' own timing with a pig in reach is unit/healing.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { maxHealthFor } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

const GRUNT = 0
/** The first medic step, whose kit holds three of 52 (lib/game/kits.ts). */
const ORDERLY = 11
/** The Heal clip. exe: weapons/healing-hands.md § The record, 0x4D8360. */
const HEAL_CLIP = 78
/** exe: weapons/fire/press-camera.md § How long it lasts — the fuse is ten
 * frames (0x46937B), event 65 is the clip's frame 33 (0x474DA8) and the clip is
 * 74 frames long. */
const FUSE = 10
const ACTS = FUSE + 33
const OVER = FUSE + 74

/** An orderly at the origin facing +z with 52 in hand and drawn, its turn
 * running, and a grunt of the other side where the spec stands it. */
const rig = (grunt: { x: number; z: number }) => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['medic'] },
      { name: 'B', pigNames: ['grunt'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: ORDERLY },
      { ...grunt, heading: 0, pigClass: GRUNT }
    ]
  })
  game.cutTurnStart()
  const [medic, other] = game.players.flatMap((player) => player.pigs)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = () => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 74, rotations: new Float32Array() })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (): void => {
    expect(engine.update(STEP_SECONDS)).toBe(1)
  }
  // Out of the pocket first: the gate loses a press made while 52 is being
  // drawn (exe: weapons/fire/may-act.md, 0x467A92..0x467AA2), so the draw is
  // waited out by the gate's own answer. Every clip here is 74 frames long, and
  // twice that is a draw that never ends.
  medic.holding = SKILL.HEALING_HANDS
  for (let last = (2 * 74 * FRAME_SECONDS) / STEP_SECONDS; !engine.battle.view().mayAct; last--) {
    if (last <= 0) throw new Error('the pig never may act with 52 in hand')
    step()
  }
  heard.length = 0

  /** Press FIRE on one engine step, and then run up to `frame` exe frames
   * after the press, the step that reaches it included. */
  let done = 0
  const press = (): void => {
    engine.battle.setFiring(true, true)
    step()
    engine.battle.setFiring(false, false)
    done = 1
  }
  const runTo = (frame: number): void => {
    for (const last = Math.ceil((frame * FRAME_SECONDS) / STEP_SECONDS); done < last; done++) step()
  }
  const kinds = (): BattleEvent['kind'][] => heard.map((one) => one.kind)
  const gestures = (): number =>
    heard.filter((one) => one.kind === 'clip' && one.pig === medic.id && one.index === HEAL_CLIP).length
  return { game, medic, other, engine, heard, kinds, gestures, press, runTo }
}

/** The two ways there is nobody to heal: the arm's two exits into P_OWW. */
const NOBODY = [
  // exe: weapons/healing-hands.md, 0x47BCF9..0x47BD03 — behind the healer is
  // out of the 45° cone, so nobody is chosen (0x47BD3C → 0x47C6D2).
  { who: 'nobody in the cone', grunt: { x: 0, z: -300 }, health: 1 },
  // exe: 0x47BD53..0x47BD6B → 0x47C6DC — chosen, lacking nothing and clean.
  { who: 'a pig at full health in the cone', grunt: { x: 0, z: 300 }, health: maxHealthFor(GRUNT) }
]

for (const { who, grunt, health } of NOBODY) {
  test(`R1 WHEN 52 is pressed with ${who} THEN the press view goes up and the Heal clip plays to its end`, { tag: '@nodata' }, () => {
    const one = rig(grunt)
    one.other.health = health
    expect(one.engine.battle.view().pressing).toBe(false)
    one.press()
    // exe: 0x469518 → 0x469522 — `Pig::Fire` asks for mode 0x10 at the press,
    // whatever the arm finds later.
    expect(one.engine.battle.view().pressing).toBe(true)
    expect(one.kinds()).toContain('muttered')
    expect(one.kinds()).not.toContain('healFailed')

    // exe: 0x46DBC3..0x46DBE2, 0x469676..0x469737 — the clip after the fuse.
    one.runTo(FUSE - 1)
    expect(one.gestures()).toBe(0)
    one.runTo(FUSE + 1)
    expect(one.gestures()).toBe(1)

    // exe: 0x474DA8 — the arm runs at event 65, and only then says "oww".
    one.runTo(ACTS - 1)
    expect(one.kinds()).not.toContain('healFailed')
    one.runTo(ACTS + 1)
    expect(one.kinds().filter((kind) => kind === 'healFailed')).toHaveLength(1)

    // exe: weapons/fire/press-camera.md § What each hands on to — the view
    // holds to the clip's end and not just to the hands', then mode 4.
    one.runTo(OVER - 1)
    expect(one.engine.battle.view().pressing).toBe(true)
    expect(one.engine.heals.running()).toBe(true)
    one.runTo(OVER + 1)
    expect(one.engine.battle.view().pressing).toBe(false)
    expect(one.engine.heals.running()).toBe(false)
    expect(one.gestures()).toBe(1)

    // …and nothing is healed, nor any round spent: the debit is the heal
    // path's alone (exe: 0x47BD70).
    expect(one.kinds()).not.toContain('healed')
    expect(one.kinds()).not.toContain('healBegan')
    expect(one.other.health).toBe(health)
    expect(amountOf(one.medic.carrying, SKILL.HEALING_HANDS)).toBe(3)
  })
}

test('R1 hands laid on nobody keep the turn and stay in hand, the clock held until they land', { tag: '@nodata' }, () => {
  const one = rig({ x: 0, z: -300 })
  one.press()
  const pressedAt = one.game.timeLeft
  one.runTo(ACTS - 1)
  // exe: turns/clock-hold.md, 0x493B50 — the press raises the clock's hold…
  expect(one.game.timeLeft).toBe(pressedAt)
  one.runTo(OVER + 1)
  // …and `Pig::Shoot`'s head lets it go at event 65, before any arm (0x479FAF).
  expect(one.game.timeLeft).toBeLessThan(pressedAt)
  // exe: weapons/healing-hands.md § After the gesture — 52 stays in hand and
  // the turn goes on (0x494781..0x494794, 0x49475E).
  expect(one.game.currentPig).toBe(one.medic)
  expect(one.medic.holding).toBe(SKILL.HEALING_HANDS)
  expect(one.engine.battle.view().aftermath).toBeNull()

  // …so it answers again, gesture and all.
  one.press()
  expect(one.engine.battle.view().pressing).toBe(true)
  one.runTo(FUSE + 1)
  expect(one.gestures()).toBe(2)
})
