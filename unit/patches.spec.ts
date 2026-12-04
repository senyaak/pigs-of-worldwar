// Which patches over the core are on (lib/game/patches.ts, issue #539 R3).
// Pure, no Electron.
//
// docs/roadmap.md, the owner's order of 2026-12-04: rc1 is the PC exe one to
// one, its defects included; a fix already written stays in the code
// switched off until patches load as mods. The engine left without patches
// plays the shipped set (lib/game/engine.ts); e2e/002/computer-walk.spec.ts
// plays a battle with it and sees no computer pig walk.

import { test, expect } from '@playwright/test'

import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { boundsFor, passesBounds } from '../src/lib/game/walkPatch'
import { exeBounds } from '../src/lib/game/pathSearch'

test('R3: every patch is off in the shipped game', { tag: '@nodata' }, () => {
  // docs/roadmap.md — "the core runs without it".
  const on = Object.entries(SHIPPED_PATCHES).filter(([, value]) => value !== false)
  expect(on).toEqual([])
  expect(Object.keys(SHIPPED_PATCHES).length).toBeGreaterThan(0)
})

test('R3: the walk’s patch decides which bounds test the search runs', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F — the core's is the
  // exe's; the patch's is it the right way round (docs/facts/exe-fixes.md).
  expect(boundsFor(SHIPPED_PATCHES)).toBe(exeBounds)
  expect(boundsFor({ ...SHIPPED_PATCHES, walk: true })).toBe(passesBounds)
})
