// PHASE 002 (domain) — a LOST TURN leaves its poison-killed corpse lying, and
// the computer counts it among its enemies. Pure, no Electron.
//
// `turns/lost-turn-corpse.md` in the disasm repo. When no pig of a side can
// act, `Game::NextTurn` runs the top-of-turn pass on the pig it passes over
// (0x48F946) and writes mode 3 after it (0x48F95B); mode 3 ends in `NextTurn`
// with no pass (0x4910A1). So a pig that pass's poison killed is never marked
// (`[pig+0x233]`), and on land its corpse lies in state 6 into the turns
// after, until one ends the ordinary way; meanwhile the enemy list, which
// skips only states 8 and 1 (0x44A803..0x44A82C), takes it. The exe's defect,
// built as it has it (docs/facts/exe-fixes.md). The wiring through a whole
// battle is e2e/002/freeze.spec.ts.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import type { Anim } from '../src/lib/game/anim'
import { NO_BODY } from '../src/lib/game/body'
import { ONE_PLAYER, recordFor } from '../src/lib/game/classRecords'
import { createCorpses, DEATH_QUIET } from '../src/lib/game/corpses'
import type { Corpses } from '../src/lib/game/corpses'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { outfit } from '../src/lib/game/kits'
import { ANIM } from '../src/lib/game/locomotion'
import { nobodyCanAct } from '../src/lib/game/missedTurn'
import { NEAR_RANGE, enemyList, onField, pickTarget } from '../src/lib/game/targetPick'
import { TerrainQuery } from '../src/lib/game/terrain'
import type { TerrainArt } from '../src/lib/game/watermask'
import { buildWaterMask } from '../src/lib/game/watermask'
import { terrain, terrainBlocks } from './fixture'

/** The engine steps the DEATH_QUIET takes (fifteen exe frames, exe:
 * turns/aftermath.md, 0x4952BC). */
const QUIET_STEPS = Math.round(DEATH_QUIET / STEP_SECONDS)

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 0,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** The clip calls corpses makes, with a hand on whether the clip still runs. */
const stubAnim = (): Anim & { busy: boolean; played: number[] } => {
  const stub = {
    busy: false,
    played: [] as number[],
    setClip: () => {},
    playOnce: (_pig: Pig, index: number) => {
      stub.played.push(index)
      stub.busy = true
    },
    overlay: () => {},
    animating: () => stub.busy,
    replay: () => {},
    hold: () => {},
    pace: () => {},
    update: () => {},
    wornBy: () => ({ index: null, once: false, revision: 0, left: 0, elapsed: 0, passes: 1 }),
    overlayOf: () => ({ index: -1, phase: 0 }),
    clear: () => {}
  }
  return stub
}

/** A corpse list over `query` on a field that is STILL the whole time: the
 * one gate a corpse that is not left waits behind is the quiet. */
const stillField = (query: TerrainQuery): { corpses: Corpses; anim: ReturnType<typeof stubAnim>; events: BattleEvent[] } => {
  const anim = stubAnim()
  const events: BattleEvent[] = []
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: () => false,
      still: () => {},
      cleared: () => true,
      roll: () => 0,
      sideOf: () => 1,
      poisoned: () => true,
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {}
    },
    (event) => events.push(event)
  )
  return { corpses, anim, events }
}

/** Open water (type 4 under the water bit) north of z = 512, all-wet art;
 * plain ground south of it. */
const watered = (): TerrainQuery => {
  const wet: TerrainArt = {
    width: 2,
    height: 2,
    rgba: new Uint8Array(2 * 2 * 4),
    palette: Uint16Array.from([0x8000 | 0x1234]),
    indices: Uint8Array.from([0, 0, 0, 0])
  }
  const blocks = terrainBlocks(
    () => 0,
    (_x, z) => (z > 512 ? { type: 0x24, texture: 0 } : {})
  )
  return new TerrainQuery(blocks, buildWaterMask(blocks, [wet]))
}

test('R1 a side loses its turn the second way only when none of its pigs can act', { tag: '@nodata' }, () => {
  const a = pigAt(0, 0, 1)
  const b = pigAt(0, 0, 2)
  const c = pigAt(0, 0, 3)
  const side = [a, b, c]
  const frozen = new Set<Pig>()
  const away = new Set<Pig>()
  const ask = (): boolean =>
    nobodyCanAct(
      side,
      (pig) => frozen.has(pig),
      (pig) => away.has(pig)
    )
  // exe: turns/lost-turn-corpse.md § The lost turn, 0x499120 at 0x48F830 —
  // every pig in state 8 or failing `CanTakeTurn` 0x46A7C0 (frozen, or state 1).
  frozen.add(a)
  frozen.add(b)
  frozen.add(c)
  expect(ask(), 'all frozen').toBe(true)
  // …one gone (state 8) and one still off the field (state 1) count with them.
  frozen.delete(b)
  b.gone = true
  frozen.delete(c)
  away.add(c)
  expect(ask(), 'frozen, gone and off the field').toBe(true)
  // One that can act: the first way (0x48F8E0), the pass after mode 3, and a
  // death there ends the turn through the pass (UNCHANGED, #516).
  away.delete(c)
  expect(ask(), 'one pig able').toBe(false)
  // A corpse still lying (state 6 or 7) is neither: `CanTakeTurn` tests only
  // the freeze's bit and state 1 (exe: weapons/gas.md, 0x46A7C0..0x46A7EC).
  c.health = 0
  expect(ask(), 'a lying corpse is not one of 0x499120').toBe(false)
})

test('R1 on land the corpse a lost turn left lies on, however still the field, until a turn ends the ordinary way', { tag: '@nodata' }, () => {
  const { corpses, anim, events } = stillField(terrain(() => 0))
  const pig = pigAt(0, 0)
  // The pass's poison killed it (exe: 0x470413..0x47041E, cause 3: state 6 at
  // 0x467D8C)…
  corpses.claim(pig, null, false)
  // …and mode 3, written after the pass (0x48F95B), hands over with no pass
  // to mark it (0x4910A1).
  corpses.leave(pig)
  // exe: turns/lost-turn-corpse.md § The corpse stays, 0x46F62B — on land
  // state 6 waits for `[pig+0x233]`, which only the pass writes (0x49778A):
  // the card's whole 498 hundredths and the next side's turn go by, still.
  for (let step = 0; step < 20 * QUIET_STEPS; step++) corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([])
  expect(events).toEqual([])
  expect(pig.gone).toBe(false)
  expect(corpses.live()).toBe(1)
  expect(corpses.playingOut(pig), 'still in state 6').toBe(false)
  // exe: 0x497760, 0x4976E0 — a turn ends the ordinary way: its pass finds the
  // corpse (0x49772F) and marks it, and it goes on as any other: the quiet,
  // then its dying (0x46F62B → 0x46F732).
  corpses.mark()
  for (let step = 0; step < QUIET_STEPS - 1; step++) corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([])
  corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([ANIM.DEATHS[0]])
  anim.busy = false
  corpses.update(STEP_SECONDS)
  expect(events.map((event) => event.kind)).toEqual(['dying', 'remains'])
  expect(pig.gone).toBe(true)
  expect(corpses.live()).toBe(0)
})

test('R1 in wet water a left corpse still marks itself and dies at once', { tag: '@nodata' }, () => {
  const { corpses, anim } = stillField(watered())
  const pig = pigAt(256, 1500)
  corpses.claim(pig, null, false)
  corpses.leave(pig)
  corpses.update(STEP_SECONDS)
  // exe: damage/dying-body.md, 0x46F5C7..0x46F614 — the state-6 arm, its feet
  // down on a wet tile, writes the mark itself (0x46F60D): no pass needed
  // (turns/lost-turn-corpse.md § The corpse stays, "In water").
  expect(anim.played).toEqual([ANIM.DROWNING])
  expect(corpses.playingOut(pig)).toBe(true)
})

test('R1 a corpse no lost turn left is not held: the quiet is its mark (UNCHANGED)', { tag: '@nodata' }, () => {
  const { corpses, anim } = stillField(terrain(() => 0))
  const pig = pigAt(0, 0)
  corpses.claim(pig, null, false)
  // exe: turns/aftermath.md, 0x4952BC — fifteen quiet frames, then the pass
  // marks it (0x49778A) and its dying starts (damage/dying-body.md, 0x46F62B).
  for (let step = 0; step < QUIET_STEPS; step++) corpses.update(STEP_SECONDS)
  expect(anim.played).toEqual([ANIM.DEATHS[0]])
})

/** A pig of the computer's field: a GRUNT at the origin unless told. */
const fieldPig = (over: Partial<FieldPig> & { id: number }): FieldPig => ({
  x: 0,
  y: 0,
  z: 0,
  side: 1,
  rank: 0,
  health: 50,
  maxHealth: 50,
  inside: null,
  hidden: false,
  poisoned: false,
  frozen: false,
  mad: false,
  feetDown: true,
  swimming: false,
  kills: 0,
  dealt: 0,
  ...over
})

test('R2 the corpse is on the computer\'s field, and its nearest enemy is its target', { tag: '@nodata' }, () => {
  // exe: turns/lost-turn-corpse.md § The enemy test, 0x44A803..0x44A82C — the
  // test skips states 8 and 1 and nothing else of the state: the corpse, dead
  // and lying (state 6), is on it; one gone (8) or still off the field (1) is not.
  const corpse = { gone: false }
  expect(onField(corpse, false), 'a corpse still lying').toBe(true)
  expect(onField({ gone: true }, false), 'gone, state 8').toBe(false)
  expect(onField(corpse, true), 'off the field, state 1').toBe(false)

  // A computer GRUNT at its turn's first think, the corpse the nearest enemy.
  const me = fieldPig({ id: 0 })
  const dead = fieldPig({ id: 1, side: 0, health: 0, z: NEAR_RANGE / 2, poisoned: true })
  const living = fieldPig({ id: 2, side: 0, z: NEAR_RANGE * 2 })
  const field = [me, living, dead]
  const list = enemyList(field, me, null)
  // exe: 0x44A7D0, 0x44A500 — nearest first: the corpse heads the list
  // (turns/lost-turn-corpse.md § The corpse stays, "it can be the head").
  expect(list.entries.map((pig) => pig.id)).toEqual([1, 2])
  const pick = pickTarget({
    field,
    me,
    list,
    carrying: outfit(recordFor(me.rank, ONE_PLAYER)),
    players: ONE_PLAYER,
    head: false,
    aside: null
  })
  // exe: ai/walk-choice.md, 0x449007 — an enemy within 4144: the head, the
  // corpse (ai/dying-target.md § What happens, "Already dying at the turn's
  // first think").
  expect(pick?.target.id).toBe(1)
})
