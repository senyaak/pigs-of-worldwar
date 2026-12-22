// PHASE 002 (domain) — THE MODES A TURN ENDS THROUGH, through the whole headless
// engine: no RUN AWAY countdown anywhere (#745).
//
// `turns/mode-machine.md` in the disasm repo. The exe has a mode that prints
// "RUN AWAY!!! %d" and counts, mode 12 (0x491879), and no store in the image
// ever enters it. `Game::EndTurn` goes to mode 13, the wait for all objects to
// stop moving (0x4944DA, 0x4918EA), and from there the pass over the hurt pigs
// hands the turn on. The one place a player is told to run, after planting TNT,
// is NORMAL MODE on the ordinary turn clock (§ Where the run-away is counted
// instead, 0x494598..0x494607).
//
// So what a phase of its own would show is looked for on every step: a stretch
// where nobody drives and none of the known waits has the frame, or a wait that
// goes on once everything is still.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

/** The SAPPER, whose kit holds 37 TNT (lib/game/kits.ts). */
const SAPPER = 5
/** Every clip as long as the laying clip, 77. exe: weapons/fire/press-camera.md
 * § How long it lasts — 28 frames. */
const CLIP_FRAMES = 28
/** A minute of steps: a turn that lasts it never ends. */
const CAP = 60 / STEP_SECONDS
/** The exe's frames, as this engine's steps. */
const frames = (count: number): number => Math.round((count * FRAME_SECONDS) / STEP_SECONDS)

/** Who has a step, as the player sees it. */
enum Phase {
  /** The pig in hand: the exe's mode 6. */
  Played = 'played',
  /** FIRE pressed and its clip running: mode 11. */
  Clip = 'clip',
  /** The wait for everything to stop: mode 13. */
  Stillness = 'stillness',
  /** The camera on a dying or a hurt pig: modes 15 and 16. */
  Watch = 'watch',
  /** Nobody drives and nothing above has the frame. */
  Unknown = 'unknown'
}

const phaseOf = (engine: Engine): Phase => {
  const view = engine.battle.view()
  if (view.walkAway !== null) return Phase.Stillness
  if (view.hurtWatch !== null) return Phase.Watch
  if (!engine.battle.situation().locked) return Phase.Played
  if (view.pressing) return Phase.Clip
  return Phase.Unknown
}

/** Two sides of one sapper each, far apart on flat ground, the first one's turn
 * running. */
const rig = () => {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE'] },
      { name: 'THEIRS', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: SAPPER },
      { x: -8192, z: -8192, heading: 0, pigClass: SAPPER }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 128 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 15 * 3) })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  engine.update(STEP_SECONDS)
  return { game, engine, heard, able: game.players[0].pigs[0] }
}

/** The run of `phases` as it is met: each phase once, in order. */
const inOrder = (phases: readonly Phase[]): Phase[] => phases.filter((phase, at) => phase !== phases[at - 1])

test('R1 WHEN the clock runs a turn out THEN it is the wait for stillness and nothing else, and the next turn after its fifteen quiet frames', { tag: '@nodata' }, () => {
  const { game, engine } = rig()
  while (game.timeLeft > 3 * STEP_SECONDS) game.tick(STEP_SECONDS)
  const phases: Phase[] = []
  while (game.currentPlayer === game.players[0] && phases.length < CAP) {
    engine.update(STEP_SECONDS)
    if (game.currentPlayer === game.players[0]) phases.push(phaseOf(engine))
  }
  // exe: turns/mode-machine.md, 0x4944DA — `Game::EndTurn` writes mode 13 over
  // the turn being played; no store writes 12 (§ Mode 12, 0x491879).
  expect(inOrder(phases)).toEqual([Phase.Played, Phase.Stillness])
  // exe: 0x4952BC, 0x415420 — with everything still it lasts its fifteen quiet
  // frames, the pass finds nobody hurt and the turn is the next side's: no
  // countdown `[game+0x4F0]` is added to them.
  expect(phases.filter((phase) => phase === Phase.Stillness)).toHaveLength(frames(15))
})

test('R1 WHEN TNT is planted THEN its four seconds are the turn clock\'s, with the pig in hand, and the wait for stillness follows', { tag: '@nodata' }, () => {
  const { game, engine, heard, able } = rig()
  able.holding = SKILL.TNT
  for (let at = 0; !engine.battle.view().mayAct; at++) {
    if (at > CAP) throw new Error('the pig never may act with TNT in hand')
    engine.update(STEP_SECONDS)
  }
  engine.battle.setFiring(true, true)
  engine.update(STEP_SECONDS)
  engine.battle.setFiring(false, false)
  // Run: straight ahead from the charge, for as long as the pig is in hand.
  engine.battle.setIntent(1, 0, true)
  const phases: Phase[] = [phaseOf(engine)]
  /** The turn clock and the pig's way, on every step it is in hand. */
  const running: { left: number; z: number }[] = []
  while (game.currentPlayer === game.players[0] && phases.length < CAP) {
    engine.update(STEP_SECONDS)
    if (game.currentPlayer !== game.players[0]) break
    const phase = phaseOf(engine)
    phases.push(phase)
    if (phase === Phase.Played) running.push({ left: game.timeLeft, z: able.position.z })
  }
  // exe: turns/mode-machine.md § Where the run-away is counted instead — the
  // laying clip in mode 11, then 0x4945FD puts the game back in mode 6 and the
  // pig runs there; the clock's run-out writes 13 (0x49015A, 0x4944DA).
  expect(inOrder(phases)).toEqual([Phase.Clip, Phase.Played, Phase.Stillness])
  // exe: 0x4D7318 + 37·80, the record's wait of 400 hundredths, written as the
  // turn's time left (0x4945E1..0x4945F1) with the clock's hold down (0x494607):
  // the clock falls step by step from four seconds to nothing…
  expect(running[0].left).toBeCloseTo(4, 9)
  expect(running[running.length - 1].left).toBeLessThanOrEqual(STEP_SECONDS)
  for (let at = 1; at < running.length; at++) {
    expect(running[at - 1].left - running[at].left, `step ${at}`).toBeCloseTo(STEP_SECONDS, 9)
  }
  // …and the pig answers the walk through all of it.
  for (let at = 2; at < running.length; at++) expect(running[at].z, `step ${at}`).toBeGreaterThan(running[at - 1].z)
  // The charge went off inside the wait, which held for it.
  expect(heard.some((event) => event.kind === 'blasted')).toBe(true)
})
