// WHICH OF ITS THREE MODELS A PIG IS DRAWN IN (lib/game/detailLevel.ts, issue
// #702 R3, R5 and R8). Pure; what the screen draws is
// e2e/002/detail-level.spec.ts.

import { test, expect } from '@playwright/test'

import {
  BodyModel,
  DISTANCES,
  DetailLevel,
  battleLevel,
  bodyModel,
  createDetailInForce
} from '../src/lib/game/detailLevel'
import type { DetailDistances } from '../src/lib/game/detailLevel'

const { Finest, Middle, Coarsest } = BodyModel

/** The models at a spread of depths, the two edges and their neighbours. */
const DEPTHS = [1, 1499.9, 1500, 4499.9, 4500, 20_000]
const drawn = (distances: DetailDistances): BodyModel[] => DEPTHS.map((depth) => bodyModel(distances, depth))

test('R3: High steps a pig down at 1500 and 4500', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § The two distances — dll 0x1000FD61 and
  // 0x1000FD6B set 1500 and 4500; `z < near` the finest (0x10011F9E), `z < far`
  // the middle (0x10011FBE), else the coarsest (0x10011FCA).
  expect(drawn(DISTANCES[DetailLevel.High])).toEqual([Finest, Finest, Middle, Middle, Coarsest, Coarsest])
})

test('R3: Medium never draws the finest, Low always the coarsest', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § The two distances — Medium −1 and 1500 (dll
  // 0x1000FD4B, 0x1000FD55), Low −1 and −1 (0x1000FD35, 0x1000FD3F).
  expect(drawn(DISTANCES[DetailLevel.Medium])).toEqual([Middle, Middle, Coarsest, Coarsest, Coarsest, Coarsest])
  expect(drawn(DISTANCES[DetailLevel.Low])).toEqual(DEPTHS.map(() => Coarsest))
})

test('R5: a network game is drawn at Low whatever was chosen', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md — the network flag [0x51ABC8] makes the
  // battle's level 2, 0x486155..0x48615E.
  for (const chosen of [DetailLevel.High, DetailLevel.Medium, DetailLevel.Low]) {
    expect(battleLevel(chosen, true)).toBe(DetailLevel.Low)
    expect(battleLevel(chosen, false)).toBe(chosen)
    expect(createDetailInForce(chosen).battleLoads(true)).toEqual(DISTANCES[DetailLevel.Low])
  }
})

test('R8: the front end draws at High until a battle has ended, then at the player’s level', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § The two distances — the library's own data
  // starts at 1500 and 4500 (dll 0x1002ECA0, 0x1002ECA4); the two calls that set
  // them are the battle's load (0x486188) and its end (0x47E5F8).
  const { near, far } = DISTANCES[DetailLevel.High]
  expect([near, far]).toEqual([1500, 4500])
  for (const [chosen, model] of [
    [DetailLevel.High, Finest],
    [DetailLevel.Medium, Middle],
    [DetailLevel.Low, Coarsest]
  ] as const) {
    const detail = createDetailInForce(chosen)
    // The grunt's crossing keeps between 112 and 1000 (frontend/display-overlay.md,
    // 0x47FF46..0x480734).
    const overlay = (): BodyModel[] => [112, 1000].map((depth) => bodyModel(detail.distances, depth))
    expect(overlay(), 'before any battle').toEqual([Finest, Finest])
    detail.battleLoads(false)
    detail.battleEnded()
    expect(overlay(), 'after the first').toEqual([model, model])
  }
})

test('R5: after a network game the front end is at the player’s own level again', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md — 0x47E5F8 passes [g+0x48C] with no network
  // test (0x47E5DC).
  const detail = createDetailInForce(DetailLevel.High)
  detail.battleLoads(true)
  expect(detail.distances).toEqual(DISTANCES[DetailLevel.Low])
  detail.battleEnded()
  expect(detail.distances).toEqual(DISTANCES[DetailLevel.High])
})
