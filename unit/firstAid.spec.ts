// PHASE 002 (domain) — MEDIC, skill 53, the HERO's first-aid kit. Pure.
//
// The arm is 0x47BF48 (`weapons/fire/hero-five.md` in the disasm repo): P_HEAL,
// then the pig's own deficit capped at fifty goes back through `Pig::Heal` —
// and a pig with no deficit is passed over unless a status is on it, which is
// what cures the poison at full health. It runs at the END of clip 81, after
// the ten-frame fuse, and the kit is spent when the clip goes on.
// lib/game/firstAid.ts.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import { FIRST_AID_POINTS, createFirstAid, firstAidAmount } from '../src/lib/game/firstAid'
import { maxHealthFor } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { weaponOf } from '../src/lib/game/weapons'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { ClipTiming } from '../src/lib/game/clips'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'

const HERO = 14

/** A HERO on its own, carrying its own kit — the kit is `outfit`'s, so the one
 * MEDIC is the exe's record and not a fixture's (lib/game/kits.ts). */
const hero = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['hero'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: HERO }]
  })
  return game.players[0].pigs[0]
}

/** Clip 81 at fifty frames — two seconds — and nothing else timed. */
const CLIP_FRAMES = 50
const clips = (): ClipTiming[] => {
  const all: ClipTiming[] = []
  all[weaponOf(SKILL.MEDIC).attackClip] = { frameCount: CLIP_FRAMES }
  return all
}

const kit = (
  afflicted = false
): { aid: ReturnType<typeof createFirstAid>; events: BattleEvent[] } => {
  const events: BattleEvent[] = []
  const aid = createFirstAid({ clips: clips(), afflicted: () => afflicted }, (event) =>
    events.push(event)
  )
  return { aid, events }
}

/** Press, then run the fuse and the clip out. */
const use = (aid: ReturnType<typeof createFirstAid>, pig: Pig): void => {
  expect(aid.begin(pig)).toBe(true)
  aid.update(FIRE_FUSE + CLIP_FRAMES / CLIP_FPS + 0.01)
}

test('the HERO carries one, and it is the record clip 81 and ends the turn', { tag: '@nodata' }, () => {
  // exe: kits.ts's class 14 record, 0x4d02e0 — `[53, 1]`.
  expect(amountOf(hero().carrying, SKILL.MEDIC)).toBe(1)
  // exe: the skill record 0x4d7300 — attack clip 81, the one 51 and 55 share.
  expect(weaponOf(SKILL.MEDIC).attackClip).toBe(81)
  // exe: record +0x1c is 1 on skill 53 (lib/game/spend.ts) — it spends the turn.
  expect(endsTurn(SKILL.MEDIC)).toBe(true)
})

test('fifty points, capped at the deficit', { tag: '@nodata' }, () => {
  // exe: weapons/fire/hero-five.md, 0x47BF8A — `cmp eax, 0x1900`, 50 points.
  expect(FIRST_AID_POINTS).toBe(50)
  const pig = hero()
  const max = maxHealthFor(HERO)
  pig.health = max - 80
  // exe: 0x47BF8A — a deficit over fifty is cut to fifty…
  expect(firstAidAmount(pig, false)).toBe(50)
  pig.health = max - 12
  // …and one under it is given whole, never past the ceiling.
  expect(firstAidAmount(pig, false)).toBe(12)
})

test('the pig heals ITSELF at the end of the clip, and the kit is spent', { tag: '@nodata' }, () => {
  const pig = hero()
  const max = maxHealthFor(HERO)
  pig.health = max - 80
  pig.holding = SKILL.MEDIC
  const { aid, events } = kit()
  expect(aid.begin(pig)).toBe(true)
  // A second press while one is under way is refused.
  expect(aid.begin(pig)).toBe(false)
  // exe: weapons/fire/pig-fire-does-not-fire.md, 0x46937b — the ten-frame fuse:
  // nothing is spent and no clip is on before it runs out.
  aid.update(FIRE_FUSE / 2)
  expect(amountOf(pig.carrying, SKILL.MEDIC)).toBe(1)
  // exe: weapons/fire/hero-five.md, 0x469547 — only the press's mutter so far.
  expect(events.map((one) => one.kind)).toEqual(['muttered'])
  // exe: skills/notes.md, 0x469751 — `Pig::Attack` spends it (only 52 is exempt)
  // and puts clip 81 on.
  aid.update(FIRE_FUSE / 2 + 0.001)
  expect(amountOf(pig.carrying, SKILL.MEDIC)).toBe(0)
  expect(events.slice(1)).toEqual([{ kind: 'clip', pig: pig.id, index: 81, once: true }])
  expect(pig.health).toBe(max - 80)
  expect(aid.running()).toBe(true)
  // exe: weapons/espionage.md, 0x473638 — 53 is handed to the fire arm when
  // the clip has played out, not before.
  aid.update(CLIP_FRAMES / CLIP_FPS)
  expect(aid.running()).toBe(false)
  // exe: weapons/fire/hero-five.md, 0x47BF48 — fifty, on the pig itself.
  expect(pig.health).toBe(max - 30)
  const kinds = events.map((one) => one.kind)
  // exe: 0x47BF66 — P_HEAL first, then `Pig::Heal` (0x47BF9B).
  expect(kinds).toEqual(['muttered', 'clip', 'healBegan', 'healed'])
  expect(events[3]).toMatchObject({ kind: 'healed', amount: 50, pig: pig.id })
  // exe: weapons/melee.md, 0x46E3EE — the last one puts the hands away.
  expect(pig.holding).toBeNull()
})

test('at full health with no status NOTHING happens — but the kit is spent', { tag: '@nodata' }, () => {
  const pig = hero()
  const max = maxHealthFor(HERO)
  pig.health = max
  // exe: weapons/fire/hero-five.md, 0x47BF7C — no deficit, no status: out.
  expect(firstAidAmount(pig, false)).toBeNull()
  const { aid, events } = kit(false)
  use(aid, pig)
  expect(pig.health).toBe(max)
  // No heal call at all: no number, no sigh, no cure.
  expect(events.some((one) => one.kind === 'healed')).toBe(false)
  // exe: 0x47BF66 — the P_HEAL is before the gate, so a wasted kit still makes it…
  expect(events.some((one) => one.kind === 'healBegan')).toBe(true)
  // exe: skills/notes.md, 0x469751 — …and it was spent when the clip went on.
  expect(amountOf(pig.carrying, SKILL.MEDIC)).toBe(0)
})

test('at full health WITH the status it still heals — for nothing — and so cures', { tag: '@nodata' }, () => {
  const pig = hero()
  const max = maxHealthFor(HERO)
  pig.health = max
  // exe: weapons/fire/hero-five.md, 0x47BF7C — the status byte lets a zero
  // deficit through to `Pig::Heal`, whose tail clears it (weapons/gas.md, 0x4680A6).
  expect(firstAidAmount(pig, true)).toBe(0)
  const { aid, events } = kit(true)
  use(aid, pig)
  expect(pig.health).toBe(max)
  // The heal goes out with nothing on it — the `healed` event is the one that
  // cures (lib/game/engine.ts → poison.cure).
  const healed = events.filter((one) => one.kind === 'healed')
  expect(healed).toEqual([expect.objectContaining({ amount: 0, pig: pig.id })])
})

test('a pig a crate pushed past its ceiling puts nothing on, and is still cured', { tag: '@nodata' }, () => {
  const pig = hero()
  const max = maxHealthFor(HERO)
  pig.health = max + 20
  // exe: weapons/fire/hero-five.md, 0x47BF78 — a deficit under zero is "none"…
  expect(firstAidAmount(pig, false)).toBeNull()
  // …and with the status `Pig::Heal` adds nothing for it (0x467FF1), only cures.
  expect(firstAidAmount(pig, true)).toBe(0)
})

test('a use cut short by the turn ending still goes through', { tag: '@nodata' }, () => {
  const pig = hero()
  const max = maxHealthFor(HERO)
  pig.health = max - 10
  const { aid } = kit()
  expect(aid.begin(pig)).toBe(true)
  aid.reset()
  expect(aid.running()).toBe(false)
  expect(pig.health).toBe(max)
  expect(amountOf(pig.carrying, SKILL.MEDIC)).toBe(0)
})
