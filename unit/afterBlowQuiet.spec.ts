// PHASE 002 (domain): how much quiet the wait after a blow asks for (#1131).
//
// The wait 0x495240 reads `[game+0x518]` on every frame and asks for fifteen
// quiet frames with it up and ONE with it down (0x4952BC..0x4952D3,
// `turns/aftermath.md` in the disasm repo). The settle beat, which opens the wait
// while the turn is being played, lowers the flag itself (0x495435..0x495450); a
// shot copies its record's "watch the hurt" (0x494340), and `Game::EndTurn` raises
// it (0x4944BC).
//
// The first half stands the beat up alone, with a made crate waiting: the step its
// crate turn comes in is the step the quiet is over (0x4952D4, then 0x4952E3). The
// second half is a whole headless battle.

import { expect, test } from '@playwright/test'

import { SETTLE_KEPT, beginAftermath } from '../src/lib/game/aftermath'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { aftermathBeat } from '../src/lib/game/battle/aftermathBeat'
import type { BattleCore } from '../src/lib/game/battle/core'
import { createState } from '../src/lib/game/battle/state'
import type { BattleState } from '../src/lib/game/battle/state'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent, Emit } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { endsTurn } from '../src/lib/game/spend'
import { terrain, terrainBlocks } from './fixture'

const BLOW = { x: 1024, y: 0, z: 1024 }

/** Whatever part of the battle the wait does not need: every method of it answers
 * false. */
const inert: unknown = new Proxy({}, { get: () => () => false })

interface Wait {
  state: BattleState
  acting: Pig
  /** One exe frame of the beat, the wait standing as it began. */
  step: () => void
  /** …and one the wait was opened inside of. */
  openedIn: () => void
  /** Something is moving. */
  move: (busy: boolean) => void
  /** The quiet is over: the crate turn has come. */
  over: () => boolean
  handedBack: () => boolean
}

function wait(): Wait {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 14 }]
  })
  const acting = game.currentPig
  const state = createState(game, terrain(() => 0), () => false)
  state.aftermath = beginAftermath(BLOW)
  const heard: BattleEvent[] = []
  let busy = false
  let turns = 0
  const real = {
    game,
    state,
    emit: (event: BattleEvent) => void heard.push(event),
    indoors: { all: () => [] },
    // No burst under way.
    shots: { busy: () => false, turning: () => 0, inBurst: () => false },
    mines: { live: () => (busy ? 1 : 0), laid: () => [] },
    // No follow camera up, and no shot has the camera.
    blastCamera: { subject: () => null, open: () => false },
    shotCamera: { clear: () => {} },
    airDrops: { watching: () => null, falling: () => 0 },
    corpses: { watching: () => null, playing: () => 0 },
    madRun: { holding: () => false, running: () => false },
    // One crate waits for the first crate turn, and none for the next.
    scenery: { counting: () => false, crateTurn: () => (turns++ === 0 ? [137] : []) }
  }
  const core = new Proxy(real, {
    get: (target, key) => (Reflect.has(target, key) ? Reflect.get(target, key) : inert)
  }) as unknown as BattleCore
  return {
    state,
    acting,
    step: () => void aftermathBeat(core, acting, FRAME_SECONDS),
    openedIn: () => void aftermathBeat(core, acting, FRAME_SECONDS, null),
    move: (now) => {
      busy = now
    },
    over: () => turns > 0,
    handedBack: () => state.aftermath === null && heard.some((event) => event.kind === 'cameraReset')
  }
}

/** Steps until the quiet is over, this one included. */
const stepsUntilOver = (one: Wait): number => {
  for (let step = 1; step <= 60; step++) {
    one.step()
    if (one.over()) return step
  }
  return -1
}

test('#1131 R1: with the turn being played the wait asks for one quiet frame', { tag: '@nodata' }, () => {
  // exe: 0x495435..0x495450 lowers `[game+0x518]`, 0x4952BC..0x4952D3 makes n 1 of
  // it, and 0x415420(1) answers true on the first quiet frame. The frame is
  // 40 ms (scale/frame-rate.md, 0x48F02B).
  expect(SETTLE_KEPT).toBe(FRAME_SECONDS)
  expect(stepsUntilOver(wait())).toBe(1)
})

test('#1131 R1: something still moving holds it, and one quiet frame after the last of it is enough', { tag: '@nodata' }, () => {
  const one = wait()
  one.move(true)
  for (let step = 0; step < 7; step++) one.step()
  expect(one.over()).toBe(false)
  one.move(false)
  // exe: 0x495329..0x495331 zeroes the counter on every busy frame.
  expect(stepsUntilOver(one)).toBe(1)
})

test('#1131 R1: after the crate turn one more quiet frame hands the pig back', { tag: '@nodata' }, () => {
  const one = wait()
  one.step()
  // exe: 0x4952E3..0x4952EA, a crate switched on is one more objection: the wait
  // stays, its counter back at nought (0x49532F)…
  expect(one.over()).toBe(true)
  expect(one.handedBack()).toBe(false)
  // …and with nothing left the next quiet frame takes 0x494570 to 0x494729: the
  // same pig, the camera on it (0x49474F, 0x49475E).
  one.step()
  expect(one.handedBack()).toBe(true)
})

test('#1131 R1: the step a wait is opened in is not a quiet frame of it', { tag: '@nodata' }, () => {
  const one = wait()
  // exe: 0x495420 only writes the mode; the wait's list first runs in the next
  // step's mode machine (0x47FB35 before 0x47FBD4, scale/frame-rate.md).
  one.openedIn()
  expect(one.over()).toBe(false)
  expect(stepsUntilOver(one)).toBe(1)
})

test("#1131 UNCHANGED: a shot's own wait keeps its fifteen", { tag: '@nodata' }, () => {
  // exe: turns/notes.md § The per-SKILL wait, `+0x1D` of the record into
  // `[game+0x518]` (0x494340), 1 for the RIFLE (7), GRENADE (19) and SUICIDE (51)…
  for (const skill of [7, 19, 51]) {
    const one = wait()
    one.state.spent = endsTurn(skill)
    expect(stepsUntilOver(one), `skill ${skill}`).toBe(15)
  }
  // …and 0 for the thirteen that do not watch the hurt: one frame.
  for (const skill of [0, 35, 36, 37, 38, 50, 52, 54, 60, 61, 62, 63, 64]) {
    const one = wait()
    one.state.spent = endsTurn(skill)
    expect(stepsUntilOver(one), `skill ${skill}`).toBe(1)
  }
})

test("#1131 UNCHANGED: the acting pig's own death ends its turn, so its wait asks for fifteen", { tag: '@nodata' }, () => {
  const one = wait()
  one.acting.dead = true
  // exe: 0x467D4F, `Game::EndTurn` for the acting pig dead of any cause, which
  // raises the flag (0x4944BC).
  expect(stepsUntilOver(one)).toBe(15)
})

test('#1131 R1: a turn that ends in the middle of the wait makes it the fifteen', { tag: '@nodata' }, () => {
  const one = wait()
  one.move(true)
  one.step()
  // exe: 0x49004E, the clock run out in mode 13; the wait reads the flag on every
  // frame (0x4952BC).
  one.state.spent = true
  one.move(false)
  expect(stepsUntilOver(one)).toBe(15)
})

/** Two pigs on flat ground in a whole headless battle, the first one's turn. */
function battle(): { engine: Engine; emit: Emit; pig: Pig['id'] } {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: 0 },
      { x: 4096, z: 4096, heading: 0, pigClass: 0 }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  return { engine, emit: bus.emit, pig: game.currentPig.id }
}

/** A blast nobody fired, far from both pigs. */
const blast = { kind: 'blasted', at: BLOW, effect: 0, radius: 0, force: 0, quiet: true } as const

/** How long the wait goes on once the blast's own picture has gone, in the engine's
 * steps: a picture holds it here, which is #1189's and no part of the count. */
const quietSteps = (engine: Engine, ended: () => boolean): number => {
  let steps = 0
  for (let step = 0; step < 600; step++) {
    const busy = engine.effects.busy()
    engine.update(STEP_SECONDS)
    steps = busy ? 0 : steps + 1
    if (ended()) return steps
  }
  return -1
}

test('#1131 R1: in a battle a blast nobody shot is waited out for one quiet frame, and the turn goes on', { tag: '@nodata' }, () => {
  const { engine, emit } = battle()
  engine.update(STEP_SECONDS)
  const { x, z } = engine.battle.view().loco
  emit(blast)
  expect(engine.battle.view().aftermath).not.toBeNull()
  // exe: 0x495435..0x495450, 0x4952BC, one quiet frame of 40 ms (0x48F02B). The
  // engine's step is a sixtieth (docs/facts/time.md): the third is the first that has
  // the whole frame behind it.
  expect(quietSteps(engine, () => engine.battle.view().aftermath === null)).toBe(3)
  // …then normal mode on the same pig (0x494729).
  expect(engine.battle.view().walkAway).toBeNull()
  expect(engine.battle.view().loco).toMatchObject({ x, z })
  expect(engine.battle.situation().locked).toBe(false)
})

test('#1131 UNCHANGED: in a battle the same blast, hurting the acting pig, is waited out for fifteen', { tag: '@nodata' }, () => {
  const { engine, emit, pig } = battle()
  engine.update(STEP_SECONDS)
  emit(blast)
  emit({ kind: 'damaged', at: BLOW, amount: 1, blow: true, pig })
  // exe: 0x467C6B, a blow on the acting pig is `Game::EndTurn`, the flag up
  // (0x4944BC): fifteen quiet frames, 0.6 s, 36 of the engine's steps.
  expect(quietSteps(engine, () => engine.battle.view().walkAway !== null)).toBe(36)
})
