// PHASE 002 — THE MACHINE'S TURN UNDER THE APP'S FRAME. Plain Node, no app,
// no renderer: the engine stepped as the app steps it.
//
// The app runs one frame as the player's input poll (input/battleInput.ts)
// and then the battle's steps (three/battle.ts, `engine.update`). A headless
// battle runs the steps alone. On the machine's turn the two must play the
// same: the battle steps the walk once a battle frame, whatever the drawing
// and the input layer do (exe: docs/facts/time.md, scale/frame-rate.md,
// 0x48F02B), and the hands hold the walk's word from one exe frame to the
// next (exe: ai/walk.md § The walk, 0x444920; lib/game/actuator.ts,
// `walkPath`). A poll that wrote the player's still keys over the hands' word
// on every frame let the walk stride only on the steps between, and the walk
// took about three times as long (senyaak/pigs-of-worldwar#621).
//
// LIBERATE, side 1 the machine, the walk's patch on (`[exe-fix]`,
// lib/game/walkPatch.ts): the computer's first pig walks to shoot along a
// 3-leg path, the walk #531's run caught in the app.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { SHIPPED_PATCHES } from '../../src/lib/game/patches'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import type { Order } from '../../src/lib/game/orders'
import type { SkillMenu } from '../../src/renderer/src/ui/skillMenu'

const MAP = 'LIBERATE'
/** The app's frame at 60 a second: one engine step a frame. */
const FRAME = 1 / 60
const GRUNT = 'pcgru_me'

const haveGame = (): boolean => existsSync(path.join(GAME_DIR, 'warhogs_.exe'))

/**
 * The app's input layer, loaded as the renderer loads it. Its controller
 * hangs itself on `window.pow` as it is imported (input/controller.ts), so
 * Node is handed a window first: this process's own global.
 */
const loadInput = async (): Promise<typeof import('../../src/renderer/src/input/battleInput')> => {
  if (!('window' in globalThis)) Object.assign(globalThis, { window: globalThis })
  return import('../../src/renderer/src/input/battleInput')
}

/** The skill menu as the poll sees it on the machine's turn: shut. */
const shutMenu: SkillMenu = {
  load: async () => {},
  open: () => false,
  toggle: () => false,
  refill: () => {},
  close: () => {},
  cursorMoves: () => false,
  move: () => {},
  chosen: () => null,
  selectable: () => false,
  icon: () => null,
  draw: () => {}
}

/** Where a walk ended: the battle steps it took and the place it left the pig. */
interface WalkRun {
  points: Extract<Order, { kind: 'walkPath' }>['points']
  steps: number
  x: number
  z: number
}

/**
 * The machine's first walk to shoot on LIBERATE, from its order to the
 * pig's next decision, which the seat asks for on the step the walk ends
 * (lib/game/battle/machine.ts, `mullBefore`: no mull after a walk).
 * `poll` runs the app's input layer before every frame's steps.
 */
const firstWalk = async (poll: boolean): Promise<WalkRun> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), GRUNT)
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map: MAP,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips,
      skeleton: art.skeleton,
      map: MAP,
      parachutes: false
    },
    query,
    onChanged: () => {},
    bus,
    // The app's seat: the machine plays every side but the player's
    // (three/battle.ts).
    computer: (side) => side > 0,
    patches: { ...SHIPPED_PATCHES, walk: true }
  })
  const { createBattleInput } = await loadInput()
  const input = createBattleInput({
    battle: () => engine.battle,
    game: () => game,
    emit: () => {},
    skills: shutMenu,
    hold: (skill) => {
      game.currentPig.holding = skill
    },
    up: () => true,
    drives: () => true,
    chatKey: () => {},
    paused: () => false,
    togglePause: () => {},
    pauseVerb: () => {}
  })
  const frame = (): void => {
    if (poll) input.poll()
    engine.update(FRAME)
  }
  while (engine.dropIn.running()) frame()
  // Side 0 presses nothing, and its clock runs out into the machine's turn.
  let walkAt = -1
  for (let frames = 0; walkAt < 0 && frames < 60 * 120; frames++) {
    const before = heard.length
    frame()
    walkAt = heard.slice(before).findIndex((one) => one.kind === 'aiDecided' && one.order.kind === 'walkPath')
    if (walkAt >= 0) walkAt += before
  }
  const walked = heard[walkAt]
  if (walked === undefined || walked.kind !== 'aiDecided' || walked.order.kind !== 'walkPath') {
    throw new Error('the machine never walked on LIBERATE')
  }
  const pig = game.players.flatMap((one) => one.pigs).find((one) => one.id === walked.pig)
  if (pig === undefined) throw new Error(`no pig ${walked.pig}`)
  const began = engine.snapshot().step
  const turn = game.turn
  for (let frames = 0; game.turn === turn && frames < 60 * 60; frames++) {
    const before = heard.length
    frame()
    if (heard.slice(before).some((one) => one.kind === 'aiDecided' && one.pig === pig.id)) {
      return { points: walked.order.points, steps: engine.snapshot().step - began, x: pig.position.x, z: pig.position.z }
    }
  }
  throw new Error('the walk never ended')
}

test("the machine's walk takes the same battle frames under the app's input poll as headless", async () => {
  test.setTimeout(180_000)
  if (!haveGame()) test.skip(true, `no game install at ${GAME_DIR}`)
  const headless = await firstWalk(false)
  const app = await firstWalk(true)
  // The same plan: the poll changes nothing the brain is told.
  expect(app.points).toEqual(headless.points)
  // exe: docs/facts/time.md, scale/frame-rate.md, 0x48F02B — the walk steps
  // once a battle frame whatever the frame around the steps does; ai/walk.md
  // § The walk, 0x444920 — the walk's word once an exe frame, held to the
  // next. So the same walk takes the same battle frames and ends in the same
  // place.
  expect(app.steps, `headless ${headless.steps} steps to ${headless.x.toFixed(0)},${headless.z.toFixed(0)}`).toBe(
    headless.steps
  )
  expect({ x: app.x, z: app.z }).toEqual({ x: headless.x, z: headless.z })
})
