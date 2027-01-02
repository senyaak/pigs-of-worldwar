// PHASE 002 (domain) — the colour of a grenade's first cloud: each of its seventy records
// rolls its own green (lib/game/cloud.ts, `recordColour`). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { cloudChannel, spawnCloud } from '../src/lib/game/cloud'
import type { CloudStage } from '../src/lib/game/cloud'
import { ROW_ZERO } from '../src/lib/game/effects'
import { seeded } from '../src/lib/game/random'

const AT = { x: 0, y: 0, z: 0 }

const stage = (n: number): CloudStage => {
  const { clouds } = ROW_ZERO
  if (clouds === undefined) throw new Error('row 0 throws no cloud')
  return clouds[n]
}

/** exe: effects/rows.md, § Row 0 — seventy records a cloud. */
const RECORDS = 70

test("R1 (#1649): each record of row 0's first cloud has its own orange", { tag: '@nodata' }, () => {
  const random = seeded(1)
  const clouds = Array.from({ length: 10 }, () => spawnCloud(stage(0), AT, random))
  for (const { blobs, colours } of clouds) {
    expect(blobs).toHaveLength(RECORDS)
    expect(colours).toHaveLength(RECORDS)
  }
  const worn = clouds.flatMap(({ colours }) => colours)
  // exe: effects/cloud.md, 0x489843..0x489855 — red 15 and blue 0 in every one…
  expect(worn.every(([red, , blue]) => red === 15 && blue === 0)).toBe(true)
  // …and the green a remainder by 15: 0 to 14, each of them met in seven hundred rolls.
  const greens = [...new Set(worn.map(([, green]) => green))].sort((a, b) => a - b)
  expect(greens).toEqual(Array.from({ length: 15 }, (_, n) => n))
  // exe: effects/cloud.md, 0x48A04A..0x48A086 — drawn, `c × 400 >> 6`: from (93,0,0), a
  // dark red, to (93,87,0), a yellow-brown.
  expect([15, 0, 14].map(cloudChannel)).toEqual([93, 0, 87])
})

test('R2 (#1649): a record takes two rolls for its colour, after the three that aim it', { tag: '@nodata' }, () => {
  // exe: effects/cloud.md, 0x489740 — the aim's three first (0x48979C, 0x489890), then one
  // of 5 that is thrown away (0x489839) and one of 15, the green (0x489843). Here the aim's
  // are 0, the one thrown away 0.99 and the green's 0.5: 7 of 15.
  const rolls = [0, 0, 0, 0.99, 0.5]
  let taken = 0
  const { blobs, colours } = spawnCloud(stage(0), AT, () => rolls[taken++ % rolls.length])
  expect(taken).toBe(RECORDS * 5)
  expect(colours).toEqual(Array(RECORDS).fill([15, 7, 0]))
  // exe: effects/cloud.md, 0x489890 — the lowest aim is straight up at the least speed,
  // 32 × up × 128 / 128 with row 0's up of 4. Y-down: up is −.
  expect(blobs.every(({ dx, dy, dz }) => dx === 0 && dy === -128 && dz === 0)).toBe(true)
})

test("#1649: row 0's near-black cloud is as authored, and rolls nothing for it", { tag: '@nodata' }, () => {
  let taken = 0
  const { colours } = spawnCloud(stage(1), AT, () => {
    taken++
    return 0.5
  })
  // exe: effects/rows.md, § Row 0 — A is (4,3,0), not the 0x4000 the filler looks for
  // (effects/cloud.md, 0x48974E), so its records take it as it is (0x4897B5) and roll only
  // their aim's three.
  expect(colours).toEqual(Array(RECORDS).fill([4, 3, 0]))
  expect(taken).toBe(RECORDS * 3)
})
