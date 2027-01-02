// PHASE 002 (domain) — A PIG SPLASHES AS IT CROSSES THE WATER'S EDGE (#1696 R1): effect
// 0x0E where it stands, once each time. A whole headless engine on a shore, and the watch
// alone over a pig set down by hand; no Electron.
//
// exe: `water/splash.md` § Who splashes and § Out of it (the disasm repo). The sound beside
// it is the renderer's (audio/battle.ts).

import { expect, test } from '@playwright/test'

import { SPLASH_EFFECT } from '../src/lib/game/effects'
import { die } from '../src/lib/game/health'
import type { BattleEvent } from '../src/lib/game/events'
import { createWaterCrossings } from '../src/lib/game/waterCrossings'
import { INLAND, SHORE, enemyOf, mount, scene, seat, swimming, throwIn, wet } from './waterScene'
import type { Scene } from './waterScene'

/** Where a 0x0E was made, in order, in every step from here on. */
const splashes = (one: Scene): { x: number; z: number }[] => {
  const made: { x: number; z: number }[] = []
  const met = new Set<object>()
  const { update } = one.engine
  one.engine.update = (...args) => {
    const steps = update(...args)
    for (const effect of one.engine.effects.all()) {
      if (effect.row !== SPLASH_EFFECT || met.has(effect)) continue
      met.add(effect)
      made.push({ x: effect.at.x, z: effect.at.z })
    }
    return steps
  }
  return made
}

test('#1696 R1: a pig that walks in splashes once, and once more as it walks out', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 300, { facing: 'water' })
  const { engine, pig } = one
  const made = splashes(one)
  engine.battle.setIntent(1, 0, true)
  one.until(() => wet(one, pig), 'it walks in')
  const inAt = { x: pig.position.x, z: pig.position.z }
  one.step(40)
  // exe: 0x46BCCA → 0x470223 — one, at the pig after the step that took it in.
  expect(made).toHaveLength(1)
  expect(made[0].x).toBeCloseTo(inAt.x, 6)
  expect(made[0].x).toBeLessThan(SHORE)
  engine.battle.setIntent(-1, 0, true)
  one.until(() => !wet(one, pig), 'it backs out')
  const outAt = pig.position.x
  one.step(40)
  // exe: 0x46BDB6 — and one on the ground it steps onto.
  expect(made).toHaveLength(2)
  expect(made[1].x).toBeCloseTo(outAt, 6)
  expect(made[1].x).toBeGreaterThanOrEqual(SHORE)
})

test('#1696 R1: a pig that jumps in, or is thrown in, splashes as it lands', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 60, { facing: 'water' })
  const { engine, pig } = one
  const made = splashes(one)
  engine.battle.setIntent(1, 0, true)
  engine.battle.jump()
  one.until(() => engine.battle.aloft(pig), 'it jumps')
  one.until(() => !engine.battle.aloft(pig), 'it lands')
  one.step(2)
  expect(wet(one, pig)).toBe(true)
  // exe: 0x470BA7, a fall that ends in the water.
  expect(made).toHaveLength(1)
  engine.battle.setIntent(0, 0, true)
  // exe: 0x4714AF, a flight that settles in it: whoever's turn it is.
  const other = enemyOf(one)
  throwIn(one, other)
  one.step(2)
  const thrown = made.filter(({ z }) => z > 600)
  expect(thrown).toEqual([{ x: other.position.x, z: other.position.z }])
})

test('#1696 R1: a pig in a mount on the water, or that began in it, splashes nothing', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 300, { objects: [mount('AMLAUNCH')] })
  const made = splashes(one)
  // exe: objects/inside-update.md, 0x46D74F..0x46D761.
  seat(one)
  one.step(60)
  expect(made).toEqual([])
  const swimmer = scene(SHORE - 600)
  const still = splashes(swimmer)
  swimmer.step(60)
  expect(swimming(swimmer)).toBe(true)
  expect(still).toEqual([])
})

/** The watch alone over the acting pig of a dry scene, put where the spec says. */
const watched = (): {
  put: (x: number, how?: { aloft?: boolean; inside?: boolean }) => number
  dies: () => void
} => {
  const { pig, engine } = scene(INLAND)
  const heard: BattleEvent[] = []
  let aloft = false
  let inside = false
  const watch = createWaterCrossings(
    { pigs: () => [pig], query: engine.query, offTheGround: () => aloft, inside: () => inside },
    (event) => void heard.push(event)
  )
  watch.update()
  return {
    put: (x, how = {}) => {
      aloft = how.aloft === true
      inside = how.inside === true
      pig.position = { x, y: 0, z: 0 }
      heard.length = 0
      watch.update()
      for (const event of heard) if (event.kind === 'waterCrossed') expect([event.at.x, event.at.z]).toEqual([x, 0])
      return heard.length
    },
    dies: () => die(pig)
  }
}

const SEA = SHORE - 500
const LAND = SHORE + 500

test('#1696 R1: a canopy and a way out of a vehicle end in a splash, a throw out of the water in none', { tag: '@nodata' }, () => {
  const { put } = watched()
  // exe: 0x471C19 — a canopy's landing in the water.
  expect([put(SEA, { aloft: true }), put(SEA), put(SEA)]).toEqual([0, 1, 0])
  // Thrown out of it: no arm of the step is run in the air (0x46B205), and it lands dry.
  expect([put(SEA, { aloft: true }), put(LAND, { aloft: true }), put(LAND)]).toEqual([0, 0, 0])
  // exe: 0x47CA84 — out of a vehicle that stands on the water.
  expect([put(SEA, { inside: true }), put(SEA)]).toEqual([0, 1])
  expect(put(LAND), 'and ashore').toBe(1)
})

test('#1696 R1: a dead pig splashes where its fall ends in the water, and one that drowns no more', { tag: '@nodata' }, () => {
  const flung = watched()
  flung.dies()
  // exe: 0x470B88..0x470BA7 — the splash is past the test that leaves a dead one's state.
  expect([flung.put(SEA, { aloft: true }), flung.put(SEA), flung.put(SEA)]).toEqual([0, 1, 0])
  const drowned = watched()
  expect(drowned.put(SEA)).toBe(1)
  drowned.dies()
  expect([drowned.put(SEA), drowned.put(LAND)]).toEqual([0, 0])
})
