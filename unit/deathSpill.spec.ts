// PHASE 002 (domain) — what a pig that dies on land spills besides its boots:
// up to four crates of what it took in the battle. Pure, no Electron.
//
// The read is `damage/remains.md` § Kind 0 only (the disasm repo): on a land
// death, with the body strictly inside ±0x3000 on x and z, the dispatcher
// walks the pig's slots and makes a crate of each slot whose byte +8 is 1 —
// a slot filled in the battle by a crate (0x4657B6) or a theft (0x47C63A),
// never the kit (0x466CD7) — 0x84 from the body at bearings 0, 0x400, 0x800
// and 0xC00, the bearing moving only after a crate is made. The corpse is
// wired to a REAL scenery, so a spilled crate is what a pig walks into.

import { test, expect } from '@playwright/test'

import { createCorpses, DeathKind, DEATH_CHARGES } from '../src/lib/game/corpses'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { createPockets } from '../src/lib/game/pickpocket'
import { UNLIMITED, give } from '../src/lib/game/inventory'
import type { Slot } from '../src/lib/game/inventory'
import { outfit } from '../src/lib/game/kits'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { NO_BODY } from '../src/lib/game/body'
import type { Charge } from '../src/lib/game/blast'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import type { Anim } from '../src/lib/game/anim'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/**
 * 0x84 along a quarter, a half or three quarters of a turn comes out at 131,
 * not 132. exe: 0x44E620 multiplies the length by its table's double and cuts
 * the product toward zero (0x4AE390); the tables are filled off the exe's own
 * 2π, 6.2831855 (0x4BC710, 0x44E14B), a hair over, so the sine at 0x400 is
 * just under one. At bearing 0 the cosine is exactly one: 132.
 */
const QUARTER_OUT = 131

const pigAt = (x: number, z: number, carrying: Slot[], id = 1): Pig =>
  ({
    id,
    name: `P${id}`,
    index: 0,
    health: 0,
    carrying,
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** The clips are done the moment they start: the dying plays nothing out. */
const quickAnim = (): Anim =>
  ({
    setClip: () => {},
    overlay: () => {},
    playOnce: () => {},
    animating: () => false
  }) as unknown as Anim

/** A crate field with nothing on it but what the battle makes. */
const field = (heard: BattleEvent[], acting: () => Pig): Scenery =>
  createScenery(
    [],
    false,
    false,
    acting,
    () => {
      throw new Error('nothing drops in under a canopy here')
    },
    () => 0,
    () => 0,
    (event) => heard.push(event),
    () => false
  )

interface Death {
  heard: BattleEvent[]
  charges: Charge[]
  /** The crates the death put on the field, in the order it made them. */
  spilled: { skill: number | null; amount: number; x: number; z: number }[]
}

/** Kill `pig` on `query` and let its death play out to the end; `scoreGame`
 * makes it a death match's, and `order` hears its command and its comeback. */
const die = (
  pig: Pig,
  scenery: Scenery,
  heard: BattleEvent[],
  query: TerrainQuery = terrain(() => 0),
  scoreGame: ScoreGame | null = null,
  order: string[] = []
): Death => {
  const before = new Set(scenery.remaining().map((one) => one.id))
  const charges: Charge[] = []
  const corpses = createCorpses(
    {
      anim: quickAnim(),
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: (_at, charge) => charges.push(charge),
      handOut: (skill, amount, at, bearing) => scenery.handOut(skill, amount, at, bearing),
      leaveBoots: () => scenery.claimId(),
      runScript: () => order.push('command'),
      scoreGame,
      respawn: () => order.push('respawn')
    },
    (event) => heard.push(event)
  )
  corpses.claim(pig, null)
  // Marked as the turn-end pass marks it (exe: damage/dying-body.md, 0x49778A).
  corpses.mark(pig)
  for (let step = 0; step < 4 && corpses.live() > 0; step++) corpses.update(STEP_SECONDS)
  expect(pig.gone, 'the death played out').toBe(true)
  const spilled = scenery
    .remaining()
    .filter((one) => !before.has(one.id))
    .map((one) => ({ skill: one.skill, amount: one.amount, x: one.x, z: one.z }))
  return { heard, charges, spilled }
}

/** Put a crate of `skill` × `amount` under the pig and walk it in. */
const pickUp = (pig: Pig, scenery: Scenery, skill: number, amount: number): void => {
  scenery.handOut(skill, amount, pig.position, 0)
  expect(scenery.collect(pig), `the crate of ${skill} is taken`).toBe(skill)
}

test('Repro: a GRUNT that picked up two new skills and dies on land leaves two crates', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(1000, -2000, outfit(0))
  const scenery = field(heard, () => grunt)
  pickUp(grunt, scenery, SKILL.BAZOOKA, 2)
  pickUp(grunt, scenery, SKILL.TNT, 1)
  const death = die(grunt, scenery, heard)
  // exe: damage/remains.md, 0x468477 (byte +8 is 1), 0x464150 at 0x4684F7 —
  // the slot's skill and amount; 0x84 out at bearing 0 then 0x400 (0x468504),
  // cos into x and sin into z (0x44E620). The kit's 3, 7 and 19 stay behind.
  expect(death.spilled).toEqual([
    { skill: SKILL.BAZOOKA, amount: 2, x: 1000 + 0x84, z: -2000 },
    { skill: SKILL.TNT, amount: 1, x: 1000, z: -2000 + QUARTER_OUT }
  ])
  // UNCHANGED: the boots and the land's own blast.
  expect(heard.find((one) => one.kind === 'remains')).toMatchObject({ boots: { x: 1000, z: -2000 }, death: DeathKind.Land })
  expect(death.charges).toEqual([DEATH_CHARGES[DeathKind.Land]])
})

test('R4: a land death in a death match spills its crates and leaves no boots, then the pig comes back', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(1000, -2000, outfit(0))
  const scenery = field(heard, () => grunt)
  pickUp(grunt, scenery, SKILL.BAZOOKA, 2)
  const order: string[] = []
  const death = die(grunt, scenery, heard, terrain(() => 0), { target: 5 }, order)
  // exe: damage/remains.md — the crates' loop runs first (0x46846B..
  // 0x46851F), and only then does `[game+0x33D]` jump past the boots
  // (0x468525..0x468533 → 0x468837).
  expect(death.spilled).toEqual([{ skill: SKILL.BAZOOKA, amount: 2, x: 1000 + 0x84, z: -2000 }])
  expect(heard.find((one) => one.kind === 'remains')).toMatchObject({ boots: null, death: DeathKind.Land })
  expect(death.charges).toEqual([DEATH_CHARGES[DeathKind.Land]])
  // exe: the shared tail runs the pig's command (0x468AE5) and then, in the
  // score game, the respawn (0x468B0A..0x468B29).
  expect(order).toEqual(['command', 'respawn'])
})

test('R1 a kit of 3 and 7 and a crate of 19 × 3: one crate at bearing 0, nothing of the kit', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(0, 0, [
    { skill: SKILL.BAYONET, amount: UNLIMITED },
    { skill: SKILL.RIFLE, amount: UNLIMITED }
  ])
  const scenery = field(heard, () => grunt)
  pickUp(grunt, scenery, SKILL.GRENADE, 3)
  // exe: damage/remains.md, 0x468477, 0x4684A1 — only the crate's slot spills,
  // 0x84 out at bearing 0.
  expect(die(grunt, scenery, heard).spilled).toEqual([{ skill: SKILL.GRENADE, amount: 3, x: 0x84, z: 0 }])
})

test('R1 six new slots: the first four in rising skill order, at the four bearings', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(0, 0, outfit(0))
  const scenery = field(heard, () => grunt)
  // Picked up out of skill order; the exe's slots are always in rising skill
  // order (the re-sort 0x468F80 after every new slot, 0x4657CE), and the byte
  // goes with its slot (0x46906D..0x469070).
  for (const skill of [SKILL.TNT, 20, SKILL.JETPACK, SKILL.POISON_GAS, 31, 9]) pickUp(grunt, scenery, skill, 1)
  // exe: damage/remains.md, 0x46846B (bearing under 0x1000) and 0x468504 (the
  // bearing moves 0x400 only after a crate): 9, 20, 26, 31 come out; 37 and 50
  // are gone with the pig.
  expect(die(grunt, scenery, heard).spilled).toEqual([
    { skill: 9, amount: 1, x: 0x84, z: 0 },
    { skill: 20, amount: 1, x: 0, z: QUARTER_OUT },
    { skill: SKILL.POISON_GAS, amount: 1, x: -QUARTER_OUT, z: 0 },
    { skill: 31, amount: 1, x: 0, z: -QUARTER_OUT }
  ])
})

test('R1 a crate of a skill the kit already holds does not spill', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(0, 0, outfit(0))
  const scenery = field(heard, () => grunt)
  // The grunt's kit holds three grenades: two more stack onto that slot.
  pickUp(grunt, scenery, SKILL.GRENADE, 2)
  // exe: skills/shockwave-held.md — GiveSkill adds to a held slot and leaves
  // its byte as the kit copy wrote it, 0 (0x465649..0x46575A, 0x466CD7).
  expect(die(grunt, scenery, heard).spilled).toEqual([])
})

test('R1 a skill stolen by PICK POCKET spills', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const thief = pigAt(0, 0, [{ skill: SKILL.PICK_POCKET, amount: 2 }], 1)
  thief.holding = SKILL.PICK_POCKET
  const victim = pigAt(0, 500, [{ skill: SKILL.GRENADE, amount: 3 }], 2)
  const pockets = createPockets({ pigs: () => [thief, victim], clips: [], random: () => 0 }, (event) =>
    heard.push(event)
  )
  expect(pockets.begin(thief)).toBe(true)
  pockets.update(FIRE_FUSE)
  const scenery = field(heard, () => thief)
  // exe: skills/shockwave-held.md — the thief's new slot has its byte written
  // 1 (0x47C63A), so it spills (0x468477); its own PICK POCKET does not.
  expect(die(thief, scenery, heard).spilled).toEqual([{ skill: SKILL.GRENADE, amount: 3, x: 0x84, z: 0 }])
})

test('R2 a pig that drowns drops no crate', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(0, 0, outfit(0))
  const scenery = field(heard, () => grunt)
  pickUp(grunt, scenery, SKILL.BAZOOKA, 2)
  // Type 4 under the water bit, flat at the waterline: the wet death.
  const water = terrain(
    () => 0,
    () => ({ type: 0x24 })
  )
  const death = die(grunt, scenery, heard, water)
  // exe: damage/remains.md, 0x468335 — every kind but 0 jumps over the crates.
  expect(heard.find((one) => one.kind === 'remains')).toMatchObject({ death: DeathKind.Water })
  expect(death.spilled).toEqual([])
})

test('R2 a body on or past ±0x3000 drops nothing; one just inside spills', { tag: '@nodata' }, () => {
  const spillAt = (x: number, z: number): number => {
    const heard: BattleEvent[] = []
    const grunt = pigAt(x, z, outfit(0))
    const scenery = field(heard, () => grunt)
    pickUp(grunt, scenery, SKILL.BAZOOKA, 2)
    return die(grunt, scenery, heard).spilled.length
  }
  // exe: damage/remains.md, 0x468362..0x4683DD — x and z strictly inside
  // (−0x3000, 0x3000), or the whole block is skipped.
  expect(spillAt(0x3000, 0), 'x on the line').toBe(0)
  expect(spillAt(0, -0x3000), 'z on the line').toBe(0)
  expect(spillAt(-0x3100, 0), 'x past it').toBe(0)
  expect(spillAt(0x2fff, -0x2fff), 'just inside').toBe(1)
})

test('a spilled crate is walked into and hands over its skill and amount', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const grunt = pigAt(0, 0, outfit(0))
  const scenery = field(heard, () => grunt)
  pickUp(grunt, scenery, SKILL.BAZOOKA, 2)
  const [crate] = die(grunt, scenery, heard).spilled
  // Another pig walks onto it.
  const taker = pigAt(crate.x, crate.z, outfit(0), 2)
  expect(scenery.collect(taker)).toBe(SKILL.BAZOOKA)
  expect(heard.filter((one) => one.kind === 'collected').at(-1)).toMatchObject({
    skill: SKILL.BAZOOKA,
    amount: 2,
    given: 2,
    pig: 2
  })
  // …into a new slot of its own, which it would spill in turn
  // (exe: skills/shockwave-held.md, 0x4657B6).
  expect(taker.carrying.find((slot) => slot.skill === SKILL.BAZOOKA)).toEqual({
    skill: SKILL.BAZOOKA,
    amount: 2,
    gained: true
  })
  expect(scenery.remaining().some((one) => one.x === crate.x && one.z === crate.z)).toBe(false)
})

test('the byte: a new slot from GiveSkill is marked, the kit and a stacked slot are not', { tag: '@nodata' }, () => {
  const slots = outfit(0)
  // exe: skills/shockwave-held.md — the kit copy writes the byte 0 (0x466CD7).
  expect(slots.every((slot) => slot.gained !== true)).toBe(true)
  // exe: 0x4657B6 — a new slot from a crate is written 1…
  expect(give(slots, SKILL.TNT, 1)).toBe('taken')
  expect(slots.find((slot) => slot.skill === SKILL.TNT)?.gained).toBe(true)
  // …and adding to one already held leaves it alone (0x465649..0x46575A).
  expect(give(slots, SKILL.GRENADE, 1)).toBe('stacked')
  expect(slots.find((slot) => slot.skill === SKILL.GRENADE)?.gained).not.toBe(true)
})
