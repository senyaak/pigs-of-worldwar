// PHASE 002 (domain) — A LAID MINE PUFFS AS IT BEDS INTO THE GROUND (#1696 R6): effect 6
// at its middle, at the turn's end, and only if it is taken. A whole headless battle of two
// sappers, no Electron.
//
// exe: the plant pass 0x436E40 (`weapons/mines/plant-pass.md`, the disasm repo): the sound
// 0x43730B, effect 6 at 0x437385 → 0x4373B9, then the tile's bit. The height is the body's
// own (0x4385C0).

import { expect, test } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { CAP, pressFire, twoSappers } from './twoSappers'
import type { TwoSappers } from './twoSappers'

const MINE = 35
const ANTI_PERSONNEL = 36

/** Effect 6's entries so far made, by where: each once. */
const puffs = (one: TwoSappers, done: () => boolean): { x: number; y: number; z: number }[] => {
  const made: { x: number; y: number; z: number }[] = []
  const met = new Set<object>()
  for (let steps = 0; !done(); steps++) {
    if (steps > CAP) throw new Error('not within a minute')
    one.engine.update(STEP_SECONDS)
    for (const effect of one.engine.effects.all()) {
      if (effect.dark.length === 0 || met.has(effect)) continue
      met.add(effect)
      // exe: 0x4885A7 — five of them.
      expect(effect.dark).toHaveLength(5)
      made.push({ ...effect.at })
    }
  }
  return made
}

for (const skill of [MINE, ANTI_PERSONNEL]) {
  test(`#1696 R6: ${skill} puffs where it lies as the turn's end plants it, and not before`, { tag: '@nodata' }, () => {
    const one = twoSappers()
    const { engine, able, game } = one
    pressFire(one, skill)
    expect(puffs(one, () => engine.mines.laid().length > 0)).toEqual([])
    const [{ x, y, z }] = engine.mines.laid()
    // Clear of it, or the pass turns it down.
    able.position = { x: 5000, y: 0, z: 5000 }
    expect(puffs(one, () => game.timeLeft < 1), 'while the turn runs').toEqual([])
    // exe: 0x4385C0 — its centre, 32 over its underside (0x432226).
    expect(puffs(one, () => engine.mines.buried(x, z))).toEqual([{ x, y: y - 32, z }])
  })
}

test('#1696 R6: a mine the pass turns down makes none', { tag: '@nodata' }, () => {
  const one = twoSappers()
  const { engine, heard } = one
  pressFire(one, MINE)
  // The layer stays by it (0x4370C5). exe: 0x4374E4 — the click alone.
  expect(puffs(one, () => heard.some(({ kind }) => kind === 'mineTripped'))).toEqual([])
  expect(engine.mines.live()).toBe(1)
})
