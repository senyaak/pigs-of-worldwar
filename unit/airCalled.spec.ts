// PHASE 002 (domain) — `[game+0x536]`, the air strike called
// (lib/game/battle/state.ts, `airCalled`): raised by 58 and 59 and by the
// skip-turn ladder's last rung, never lowered in a battle, and what the
// computer's price for 58 and 59 reads of it (lib/game/specialPrice.ts). Whole
// headless battles on flat ground with a scripted brain, no Electron.

import { expect, test } from '@playwright/test'

import type { AiFacts } from '../src/lib/game/ai'
import { NO_BODY } from '../src/lib/game/body'
import type { BrainPort } from '../src/lib/game/brainPort'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { passOrder } from '../src/lib/game/orders'
import type { Order } from '../src/lib/game/orders'
import { RUNGS } from '../src/lib/game/skipLadder'
import { SKILL } from '../src/lib/game/skills'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** One decision as the battle put it to the brain. */
interface Told {
  turn: number
  pig: Pig['id']
  airCalled: boolean
}

/** Two computer sides of one pig on flat ground, `decide` the brain of both. */
const battle = (skill: number | null, decide: (facts: AiFacts) => Order): { game: Game; told: Told[]; play: (turns: number) => void } => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  const [pig] = game.players[0].pigs
  pig.carrying = skill === null ? [] : [{ skill, amount: 1 }]
  const told: Told[] = []
  let order: Order | null = null
  const brain: BrainPort = {
    ask(facts) {
      told.push({ turn: game.handovers, pig: facts.acting.id, airCalled: facts.airCalled })
      order = decide(facts)
    },
    answer() {
      if (order === null) return null
      const decision = { order, thought: null, lateDroppable: false, replan: null }
      order = null
      return decision
    },
    thinking: () => order !== null,
    drop() {
      order = null
    },
    reset() {
      order = null
    },
    close() {}
  }
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat),
    computer: () => true,
    brain
  })
  return {
    game,
    told,
    play(turns) {
      const last = game.handovers + turns
      for (let k = 0; game.handovers < last; k++) {
        if (k >= 3600 * turns) throw new Error('a turn took more than a minute')
        engine.update(STEP_SECONDS)
      }
    }
  }
}

const pass = (facts: AiFacts): Order => passOrder(facts.acting.holding)

/** What every decision of the turn `turn` read. */
const read = (told: readonly Told[], turn: number): boolean[] => [...new Set(told.filter((one) => one.turn === turn).map((one) => one.airCalled))]

for (const skill of [SKILL.AIR_STRIKE, SKILL.CLUSTER_AIR_STRIKE, SKILL.SPECIAL_OPS]) {
  const raises = skill !== SKILL.SPECIAL_OPS
  test(`#687: a ${skill} fired by anybody ${raises ? 'raises the flag for the rest of the battle' : 'leaves the flag down'}`, { tag: '@nodata' }, () => {
    const one = battle(skill, (facts) => {
      if (!facts.acting.carrying.some((slot) => slot.skill === skill)) return pass(facts)
      return { kind: 'target', skill, point: { x: 0, z: 3000, height: 0 }, fresh: false }
    })
    one.play(4)
    expect(read(one.told, 0)).toContain(false)
    // exe: weapons/fire/airstrike-press.md — 58 or 59 only (0x494208); only a
    // new game lowers it (skills/crate-makers.md).
    for (const turn of [1, 2, 3]) expect(read(one.told, turn), `turn ${turn}`).toEqual([raises])
  })
}

test('#687: the ladder’s fourth crate raises it, and none of the three before', { tag: '@nodata' }, () => {
  const one = battle(null, pass)
  // exe: skills/crate-makers.md — 4, 3, 3 and 2 passes; 0x4972F9, in the
  // fourth arm alone. Each side's own turn is every second one.
  const passes = RUNGS.reduce((sum, rung) => sum + rung.skips, 0)
  expect(passes).toBe(12)
  one.play(2 * passes + 1)
  for (let turn = 0; turn < 2 * passes; turn++) expect(read(one.told, turn), `turn ${turn}`).toEqual([false])
  expect(read(one.told, 2 * passes)).toEqual([true])
})
