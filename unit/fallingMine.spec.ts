// PHASE 002 (domain) — THE PLANT PASS AND A MINE STILL IN THE AIR (#790): what a
// MINE SHELL's younger mines do when the oldest lies still and the turn's wait
// plants the mines. A whole headless battle on flat ground, a lake in one
// quarter of it, no Electron.
//
// exe: `turns/aftermath.md` § `0x436DD0` and `weapons/mine-shell-child-doused.md`
// § The plant pass can reach a child before its douse. The gate asks every
// projectile for state 3, but only the oldest's body whether it is at rest
// (0x436E02), so the pass meets the others where they are and refuses one over
// 0x20 off the ground (0x436F25..0x436F4D): state 1, its count at nought, and
// the click (0x437596..0x4375A7).

import { expect, test } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { MINE_LAYER } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { projectileMarks } from '../src/lib/game/projectileMark'
import { CAP, pressFire, twoSappers } from './twoSappers'
import type { TwoSappers } from './twoSappers'

/** A blow, whose clip is all there is of it. */
const TROTTER = 1

/** Far from both pigs: on dry ground, and over the lake. */
const DRY = { x: 5000, z: 5000 }
const FAR = { x: 9000, z: 5000 }
const LAKE = { x: 5000, z: -9000 }

const battle = (): TwoSappers =>
  twoSappers((x, z) => (x > 2000 && z < -4000 ? { type: TILE_WATER | 4 } : {}))

const count = (heard: readonly BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

const step = ({ engine }: TwoSappers): void => void engine.update(STEP_SECONDS)

const stepUntil = (one: TwoSappers, what: string, done: () => boolean): number => {
  for (let steps = 0; steps < CAP; steps++) {
    if (done()) return steps
    step(one)
  }
  throw new Error(`${what}: not within a minute`)
}

const drop = ({ engine }: TwoSappers, at: { x: number; z: number }, up: number): Lobbed => {
  const shot = engine.grenades.drop(MINE_LAYER, { ...at, y: -up }, 0, 0, 0)
  if (shot === null) throw new Error('the MINE SHELL\'s child has no row')
  return shot
}

/** What is over the one at (x, z), or null for nothing. */
const over = ({ engine }: TwoSappers, at: { x: number; z: number }): string | null =>
  projectileMarks(engine.grenades.all(), engine.mines.laid(), engine.mines.at()).find((one) => one.x === at.x && one.z === at.z)?.text ?? null

/** The turn run out on the clock, its wait begun. */
const turnOver = (): TwoSappers => {
  const one = battle()
  while (one.game.timeLeft > 3 * STEP_SECONDS) one.game.tick(STEP_SECONDS)
  stepUntil(one, 'the wait at the turn\'s end', () => one.engine.battle.view().walkAway !== null)
  return one
}

/** The figures a refused mine reads on its way, from the step it is refused. */
const FIGURES = ['2', '1']

test('R5 (#790): refused as it falls, a mine has a countdown in place of its "!", and the splash stops it', { tag: '@nodata' }, () => {
  const one = turnOver()
  const first = drop(one, DRY, 300)
  // Down in its 41st frame: 10·n(n−1)/2 from 8,000.
  const second = drop(one, LAKE, 8000)
  stepUntil(one, 'the first at rest', () => !one.engine.grenades.all().includes(first))
  // exe: 0x436DE5..0x436E00 — all of them in state 3 first: nothing is planted
  // while they arm.
  expect(one.engine.mines.laid()).toHaveLength(1)
  expect(over(one, LAKE)).toBeNull()
  stepUntil(one, 'the pass', () => count(one.heard, 'mineTripped') > 0)
  // exe: 0x4373CF — the one at rest is its tile's from the same pass.
  expect(one.engine.mines.buried(DRY.x, DRY.z)).toBe(true)
  // exe: 0x43759D, 0x45E2D5 — of its row's 25 frames, and up to 7 more, 25 and
  // more left read 2.
  expect(over(one, LAKE)).toBe('2')
  let last = over(one, LAKE)
  while (second.sink === null) {
    last = over(one, LAKE)
    step(one)
  }
  expect(last).toBe('1')
  // exe: 0x435F8E..0x435FEA — the sink never reaches the count: the same figure
  // to the 25th step, and never a "!".
  const read: (string | null)[] = []
  while (one.engine.grenades.all().includes(second)) {
    read.push(over(one, LAKE))
    step(one)
  }
  const shown = read.filter((text) => text !== null)
  expect(new Set(shown)).toEqual(new Set(['1']))
  expect(Math.abs(shown.length * STEP_SECONDS - 24 * FRAME_SECONDS)).toBeLessThanOrEqual(STEP_SECONDS + 1e-9)
  // exe: 0x4328C1..0x4328C9 → 0x4357F9 — and it goes with no blast.
  for (let i = 0; i < 60; i++) step(one)
  expect(count(one.heard, 'blasted')).toBe(0)
})

for (const [where, up] of [
  ['in the air', 30_000],
  ['where it has come down', 8000]
] as const) {
  test(`refused as it falls and over dry ground, it goes off ${where} 27 to 34 frames after`, { tag: '@nodata' }, () => {
    const one = turnOver()
    drop(one, DRY, 300)
    const second = drop(one, FAR, up)
    stepUntil(one, 'the pass', () => count(one.heard, 'mineTripped') > 0)
    const figures: (string | null)[] = []
    const steps = stepUntil(one, 'the blast', () => {
      const text = over(one, FAR)
      if (count(one.heard, 'blasted') === 0 && text !== null && text !== figures[figures.length - 1]) figures.push(text)
      return count(one.heard, 'blasted') > 0
    })
    expect(figures).toEqual(FIGURES)
    // exe: turns/aftermath.md § `0x436DD0` — "on its 27th to 34th update after
    // it goes off", in the frame the pass ran in or the next one's end.
    const frames = (steps * STEP_SECONDS) / FRAME_SECONDS
    expect(frames).toBeGreaterThan(26 - 1e-6)
    expect(frames).toBeLessThan(34.5)
    const blast = one.heard.find((event) => event.kind === 'blasted')
    if (blast?.kind !== 'blasted') throw new Error('nothing went off')
    // Its centre, 32 over its underside (0x432226): on the ground, or high up.
    if (up === 8000) expect(blast.at.y).toBeCloseTo(-32, 9)
    else expect(blast.at.y).toBeLessThan(-5000)
    expect(one.engine.grenades.all()).not.toContain(second)
    expect(one.engine.mines.buried(FAR.x, FAR.z)).toBe(false)
    expect(count(one.heard, 'blasted')).toBe(1)
  })
}

test('with the oldest still falling the pass waits, and both are planted', { tag: '@nodata' }, () => {
  const one = turnOver()
  drop(one, FAR, 8000)
  drop(one, DRY, 300)
  // exe: 0x436E02..0x436E2D — the head's body is awake.
  stepUntil(one, 'both down and planted', () => one.engine.mines.buried(FAR.x, FAR.z) && one.engine.mines.buried(DRY.x, DRY.z))
  expect(count(one.heard, 'mineTripped')).toBe(0)
})

test('a shot that spent the turn: the pass comes before the wait for quiet is over', { tag: '@nodata' }, () => {
  const one = battle()
  const { engine, heard } = one
  pressFire(one, TROTTER)
  drop(one, DRY, 300)
  drop(one, LAKE, 12_000)
  stepUntil(one, 'the pass', () => count(heard, 'mineTripped') > 0)
  // exe: 0x4951ED → 0x494570 → 0x494641 — in mode 13 since the clip's end; the
  // remake's own beat at the turn's end has not begun.
  expect(engine.battle.view().walkAway).toBeNull()
  expect(over(one, LAKE)).toBe('2')
  expect(engine.mines.buried(DRY.x, DRY.z)).toBe(true)
})
