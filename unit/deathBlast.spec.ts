// PHASE 002 (domain) — WHAT A DEATH'S BLAST LOOKS LIKE (#1696 R2, R3), and the outhouse's
// break (R4): each in the parameter row its effect id reads, off a whole headless battle.
//
// exe: `effects/rows.md` § Row 7, § Row 8 and § Row 13, `damage/remains.md` (the disasm
// repo). The rows' bytes are at 0x4D65D1, 0x4D6660 and 0x4D692B, and
// `python effects/row4.py 7 8 13` prints them. The forces, the ranges and the damage:
// unit/corpses.spec.ts, unit/suicide.spec.ts, unit/shockwave.spec.ts.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import type { BattleEvent } from '../src/lib/game/events'
import { kill } from '../src/lib/game/health'
import { seeded } from '../src/lib/game/random'
import { SKILL } from '../src/lib/game/skills'
import { carried } from './loneEffect'
import { record } from './looseField'
import { INLAND, enemyOf, scene, throwIn } from './waterScene'
import type { Scene } from './waterScene'

const AT = { x: 0, y: -100_000, z: 0 }

const blast = (id: number): EffectField => {
  const field = createEffectField(seeded(3))
  field.blast(AT, id)
  return field
}

const frames = (field: EffectField, n: number): void => {
  for (let i = 0; i < n; i++) field.update(FRAME_SECONDS)
}

/** The effect ids of the rows let go so far, each once. */
const rowsOf = (one: Scene): { seen: () => number[]; step: () => void } => {
  const ids: number[] = []
  const met = new Set<object>()
  return {
    seen: () => ids,
    step: () => {
      one.step()
      for (const effect of one.engine.effects.all()) {
        if (effect.row === null || met.has(effect)) continue
        met.add(effect)
        ids.push(effect.row.kind)
      }
    }
  }
}

/** Every row let go from `act` up to the blast of `id`, that blast's included. */
const rowsToBlast = (one: Scene, id: number, act: () => void): number[] => {
  const heard: BattleEvent[] = []
  one.bus.on((event) => void heard.push(event))
  const rows = rowsOf(one)
  act()
  one.until(() => {
    rows.step()
    return heard.some((event) => event.kind === 'blasted' && event.effect === id)
  }, `a blast 0x${id.toString(16)}`)
  return rows.seen()
}

test('#1696 R2: a 0x56 is two brown clouds of a hundred and two bursts, all on the first frame', { tag: '@nodata' }, () => {
  const field = blast(0x56)
  frames(field, 1)
  const { clouds, rings, smoke, jets } = carried(field.all())
  // exe: row 7's A (0x4D65D1) and B (0x4D65DB): a hundred each in (6,2,0), sizes 5 and 4,
  // gravities 6 and 7; 0x489861, the filler lays the colour as it is asked.
  expect(clouds.map(({ blobs, size, gravity }) => [blobs.length, size, gravity])).toEqual([
    [100, 5, 6],
    [100, 4, 7]
  ])
  for (const { colours } of clouds) expect(colours).toEqual(Array(100).fill([6, 2, 0]))
  // exe: row 7's K (0x4D6642) and L (0x4D6651).
  expect(smoke.map(({ kind }) => kind)).toEqual([
    ...Array(8).fill({ type: 3, size: 16, growth: -8, ageStep: 7, jitter: 25, gravity: 2, colour: [10, 12, 14], brightness: 16 }),
    ...Array(4).fill({ type: 3, size: 16, growth: -7, ageStep: 7, jitter: 25, gravity: 4, colour: [17, 6, 0], brightness: 16 })
  ])
  expect([...rings, ...jets]).toEqual([])
  // …and nothing later: D and I are written there, switched off (0x4D660C, 0x4D662C).
  const made = field.all().length
  frames(field, 4)
  expect(field.all()).toHaveLength(made)
})

test('#1696 R3: a 0x5B boils first, then throws a grey cloud, then two rings', { tag: '@nodata' }, () => {
  const field = blast(0x5b)
  frames(field, 1)
  // exe: row 8's K (0x4D66D1) and L (0x4D66E0), `when` 0.
  expect(carried(field.all()).smoke.map(({ kind }) => kind)).toEqual([
    ...Array(20).fill({ type: 3, size: 18, growth: -10, ageStep: 6, jitter: 30, gravity: -10, colour: [12, 12, 12], brightness: 20 }),
    ...Array(8).fill({ type: 3, size: 13, growth: 0, ageStep: 7, jitter: 25, gravity: 0, colour: [16, 16, 16], brightness: 16 })
  ])
  expect(carried(field.all()).clouds).toEqual([])
  frames(field, 3)
  expect(carried(field.all()).clouds).toEqual([])
  frames(field, 1)
  // exe: row 8's B (0x4D666A), `when` 4: (16,16,16), which is no flame (0x48974E).
  const [cloud, ...more] = carried(field.all()).clouds
  expect(more).toEqual([])
  expect(cloud).toMatchObject({ size: 4, gravity: 0 })
  expect(cloud.colours).toEqual(Array(100).fill([16, 16, 16]))
  // exe: row 8's F (0x4D6674) and G (0x4D6681), `when` 12 and 13, 600 up.
  frames(field, 7)
  expect(carried(field.all()).rings).toEqual([])
  frames(field, 1)
  expect(carried(field.all()).rings.map(({ growth, y }) => [growth, y])).toEqual([[200, AT.y - 600]])
  frames(field, 1)
  const { rings } = carried(field.all())
  expect(rings.map(({ growth, spread, step, colour }) => [growth, spread, step, colour])).toEqual([
    [200, 10, 9, [14, 14, 15]],
    [150, 10, 9, [14, 14, 15]]
  ])
})

test('#1696 R2: a pig that dies on land goes up in row 7', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  // exe: 0x468876, 0x4688AD — id 0x56.
  expect(rowsToBlast(one, 0x56, () => kill(enemyOf(one), one.bus.emit))).toEqual([7])
})

test('#1696 R2: …and a gibbed one too', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  // exe: 0x468A28, 0x468A5F — id 0x56 again.
  expect(rowsToBlast(one, 0x56, () => kill(enemyOf(one), one.bus.emit, { gibbed: true }))).toEqual([7])
})

for (const [name, skill] of [
  ['51 SUICIDE', SKILL.SUICIDE],
  ['56 SHOCKWAVE', SKILL.SHOCKWAVE]
] as const) {
  test(`#1696 R2: ${name} goes off in row 7`, { tag: '@nodata' }, () => {
    const one = scene(INLAND)
    one.take(skill)
    one.until(() => one.engine.battle.view().mayAct, 'it may act')
    // exe: 0x47CC0B, 0x47CCDA — id 0x56.
    expect(rowsToBlast(one, 0x56, one.press)).toEqual([7])
  })
}

test('#1696 R3: a pig that dies in the water goes off in row 8', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const pig = enemyOf(one)
  throwIn(one, pig)
  // exe: 0x4688F4, 0x468927 — id 0x5B.
  expect(rowsToBlast(one, 0x5b, () => kill(pig, one.bus.emit, { drowned: true }))).toContain(8)
})

/** A breakable of the map's at a distance from everybody, one point left in it. */
const standing = (name: string): MapObject => record(1, 5000, 64, 5000, { name }, 1)

for (const [name, kind] of [
  ['BOG', 13],
  ['DUMMY', 0]
] as const) {
  test(`#1696 R4: a ${name} breaks in row ${kind}`, { tag: '@nodata' }, () => {
    const one = scene(INLAND, { objects: [standing(name)] })
    const broke: BattleEvent[] = []
    one.bus.on((event) => void (event.kind === 'broke' && broke.push(event)))
    const rows = rowsOf(one)
    one.engine.grenades.drop(SKILL.GRENADE, { x: 5000, y: -300, z: 5200 }, 0, 0, 0)
    one.until(() => {
      rows.step()
      return broke.length > 0
    }, 'broken')
    // exe: the switch at 0x48D842 — 0x4B for the outhouse alone (0x48D850, 0x48D887),
    // and 0x3E for the rest (0x48D909). The grenade's own blast is row 0 (0x432E75).
    expect(rows.seen()).toEqual([0, kind])
  })
}
