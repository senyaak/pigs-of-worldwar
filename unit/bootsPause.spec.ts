// PHASE 002 (domain) — after a death the turn waits as the exe's wait does,
// and the boots hold none of it (#547).
//
// `turns/aftermath.md` § After a death, in the disasm repo: a pig the turn-end
// pass kills on land is watched dying (mode 15) until it is dead, state 8 —
// the step its clip ends, which is the step the boots, the crates and the
// blast are made (0x46FB88). The wait that follows is mode 14's 0x495340 with
// a literal 15 (0x49539C): fifteen QUIET steps, 0.6 s, held only by the bodies
// the blast threw. The boots hold none of its tests: their update never runs,
// their body is born asleep, and they are on no list the wait walks
// (`damage/remains.md` § The boots' body). So the pass runs again — the next
// hurt pig, the sergeant or the next turn — fifteen steps after mode 15 has let
// go, the boots already down, not a second and fifteen steps.

import { test, expect } from '@playwright/test'

import { BEAT_QUIET_FRAMES } from '../src/lib/game/aftermath'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { terrain, terrainBlocks } from './fixture'

/** The boots' health: row 1 of the table at 0x4D6D18, 0x6400 in 128ths
 * (`damage/remains.md`, 0x4D6D1C). */
const BOOTS_POINTS = 0x6400 / 128

/** Two pigs on side 0, one on side 1, far enough apart that no corpse's blast
 * reaches anybody: whatever holds the wait after the boots, it is not a body
 * the blast threw. On flat ground, the turn's card cut. */
function battle(): { game: Game; engine: Engine; bus: BattleBus; heard: { event: BattleEvent; at: number }[]; clock: () => number } {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: 0, z: 0, body: NO_BODY },
      { x: 8192, z: 0, body: NO_BODY },
      { x: -8192, z: 8192, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  let elapsed = 0
  const heard: { event: BattleEvent; at: number }[] = []
  bus.on((event) => void heard.push({ event, at: elapsed }))
  const clock = (): number => elapsed
  const step = engine.update.bind(engine)
  engine.update = (delta: number): number => {
    const ran = step(delta)
    elapsed += delta
    return ran
  }
  return { game, engine, bus, heard, clock }
}

/** Step the engine until `done`, at most `seconds`; the time it took. */
function stepUntil(engine: Engine, clock: () => number, done: () => boolean, seconds = 30): number {
  const start = clock()
  while (!done()) {
    if (clock() - start > seconds) throw new Error(`not done in ${seconds} s`)
    engine.update(STEP_SECONDS)
  }
  return clock() - start
}

test('R1: the boots hold nothing: fifteen quiet steps after them, 0.6 s, and no longer', { tag: '@nodata' }, () => {
  const { game, engine, bus, heard, clock } = battle()
  const able = game.players[0].pigs[0]
  expect(game.currentPig).toBe(able)
  // The acting pig dies of a blow: its turn ends into the end-of-turn beat,
  // and its death plays out inside it.
  die(able)
  bus.emit({ kind: 'killed', pig: able.id })
  stepUntil(engine, clock, () => engine.battle.view().walkAway !== null)
  stepUntil(engine, clock, () => heard.some(({ event }) => event.kind === 'remains'))
  const remains = heard.find(({ event }) => event.kind === 'remains')
  expect(remains?.event).toMatchObject({ kind: 'remains', pig: able.id })
  expect((remains?.event as { boots: unknown }).boots, 'a land death leaves its boots').not.toBeNull()
  // Mode 15 runs out its watch over the boots, then mode 14's wait stands
  // (turns/aftermath.md § After a death, 0x4919B0; lib/game/battle/hurtWatch.ts).
  stepUntil(engine, clock, () => engine.battle.view().walkAway !== null)
  // The corpse's blast is still on screen, and the remake's waits hold for
  // any effect still running (`settling`, lib/game/battle/waits.ts) — a hold
  // of the remake's own: no test of the exe's wait asks after an effect
  // (turns/aftermath.md § After a death, the blast's row). That hold is every
  // blow's, not the death's, and is not this spec's: the picture is taken off
  // here so that what is left to hold the beat is the boots and nothing else.
  engine.effects.clear()
  expect(engine.tumbles.live(), 'the blast threw nobody').toBe(0)
  // From mode 14's start, the beat lets go and the pass runs on.
  const waited = stepUntil(engine, clock, () => engine.battle.view().walkAway === null)
  // exe: turns/aftermath.md § After a death — mode 14's 0x495340, a literal 15
  // (0x49539C) counted by 0x415420; nothing thrown, and the boots hold none of
  // its tests (damage/remains.md § The boots' body: `[obj+0x50]` = 0 at
  // 0x48D07C, the body born asleep at 0x4A8D95). 15 steps of 40 ms
  // (scale/frame-rate.md, 0x48F02B): 0.6 s — not a second more.
  const wait = BEAT_QUIET_FRAMES * FRAME_SECONDS
  expect(wait).toBeCloseTo(0.6, 9)
  expect(waited).toBeGreaterThanOrEqual(wait - STEP_SECONDS)
  expect(waited).toBeLessThanOrEqual(wait + 2 * STEP_SECONDS)
})

test('R2: the boots are no body any blast meets: a second death on the spot leaves them as they were', { tag: '@nodata' }, () => {
  const { game, engine, bus, heard, clock } = battle()
  const [able, baker] = game.players[0].pigs
  const targets = engine.targets.length
  die(able)
  bus.emit({ kind: 'killed', pig: able.id })
  stepUntil(engine, clock, () => heard.some(({ event }) => event.kind === 'remains'))
  const first = heard.find(({ event }) => event.kind === 'remains')?.event
  if (first?.kind !== 'remains' || first.boots === null) throw new Error('no boots from a land death')
  const boots = first.boots
  // exe: damage/remains.md § Kind 0 only — the boots are built by the
  // breakable class's own constructor, 0x48D000(0x1D, …) at 0x468634, so they
  // join the one target list, with row 1 of 0x4D6D18's health, 200 points
  // (0x4D6D1C; unit/bootsProp.spec.ts's R1).
  expect(engine.targets.length, 'the boots joined the target list').toBe(targets + 1)
  expect(engine.targets.find((one) => one.id === boots.id), 'the boots, by the id the remains carry').toMatchObject({
    built: 'BOOTS',
    health: BOOTS_POINTS
  })
  // exe: damage/remains.md § The boots' body — kind 1 builds its box through
  // MakeCollider(0, 0x80, 0x40, 0x40) (0x48D2F6) and sets bit 1 of
  // `[body+0x44]` (0x48D2FE), which drops a body from a blast's candidates and
  // its hits alike (0x406A44, 0x40A11B): on the list, but out of every blast's
  // reach. The height itself, 32 under the box and its centre 64 over the
  // ground (0x4686AA), is unit/corpses.spec.ts's R2.
  // A second pig dies standing on them, and its own land blast — twenty
  // points, force 3250 (lib/game/corpses.ts, DEATH_CHARGES) — goes off right
  // there.
  const mark = heard.length
  baker.position.x = boots.x
  baker.position.z = boots.z
  die(baker)
  bus.emit({ kind: 'killed', pig: baker.id })
  stepUntil(engine, clock, () => heard.slice(mark).some(({ event }) => event.kind === 'remains'))
  for (let i = 0; i < 60; i++) engine.update(STEP_SECONDS)
  const after = heard.slice(mark).map(({ event }) => event)
  expect(after.some((event) => event.kind === 'blasted'), 'the second blast went off').toBe(true)
  // exe: 0x48D2FE — hidden from the blast: nothing of the first death's is
  // hurt, thrown or announced again: the boots stay where they were left,
  // standing, with all their 200 points (0x4D6D1C).
  expect(after.filter((event) => 'pig' in event && event.pig === able.id)).toEqual([])
  expect(after.filter((event) => event.kind === 'broke' && event.target === boots.id), 'the boots never broke').toEqual([])
  expect(engine.targets.find((one) => one.id === boots.id), 'the boots still stand, untouched').toMatchObject({
    x: boots.x,
    y: boots.y,
    z: boots.z,
    health: BOOTS_POINTS
  })
})
