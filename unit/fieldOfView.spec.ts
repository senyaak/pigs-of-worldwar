// PHASE 002 (domain) — the battle's field of view, three/fieldOfView.ts.
//
// `[exe]` `library/projection.md` (the disasm repo, read for
// senyaak/pigs-disasm#36): `Data/_d3d.dll` projects the world itself, and on a
// 4:3 screen at rest its focal length is the screen's height on both axes —
// the models' `⌊2·cy/15⌋·live` with `live` 15 (dll 0x10006709..0x10006731),
// the ground's two factors (dll 0x100076A5..0x100076C7). The π/4 matrix it
// hands Direct3D places no vertex (`scale/notes.md`). What the canvas shows is
// e2e/002/battle-view.spec.ts.

import { test, expect } from '@playwright/test'

import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'

const radians = (degrees: number): number => (degrees * Math.PI) / 180
const degrees = (radians: number): number => (radians * 180) / Math.PI

test('the battle view is 53.13° tall: the focal length is the screen height', { tag: '@nodata' }, () => {
  // exe: library/projection.md § The two agree on a 4:3 screen, dll 0x10006709 —
  // at 640x480 the focal is 480, so half the height over it is 240/480.
  const halfHeight = 240
  const focal = 480
  expect(Math.tan(radians(FIELD_OF_VIEW / 2))).toBeCloseTo(halfHeight / focal, 12)
  // exe: library/projection.md — "2·atan(1/2) = 53.13° tall".
  expect(FIELD_OF_VIEW).toBeCloseTo(53.13, 2)
  // …and not the π/4 of the matrix that draws nothing (scale/notes.md, dll 0x100096FC).
  expect(Math.abs(FIELD_OF_VIEW - 45)).toBeGreaterThan(8)
})

test('at 4:3 the battle view is 67.38° wide', { tag: '@nodata' }, () => {
  // exe: library/projection.md — the half-width is two thirds of the focal,
  // "2·atan(2/3) = 67.38° wide"; the ground's across factor is 0.75·W
  // (dll 0x100076A5), H on a 4:3 screen.
  const wide = 2 * degrees(Math.atan(Math.tan(radians(FIELD_OF_VIEW / 2)) * (4 / 3)))
  expect(wide).toBeCloseTo(67.38, 2)
})
