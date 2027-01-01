// The pictures CONTROLLER SETUP's poster unrolls through
// (ui/controllerPoster.ts).

import { test, expect } from '@playwright/test'

import { POSTER, UNROLLED } from '../src/renderer/src/ui/controllerPoster'

test('the poster unrolls 000..004, 006, and rests on 005', { tag: '@nodata' }, () => {
  // exe: 0x4236F5, 0x4236FA — the loader stores the last two pictures swapped
  // (`frontend/loader-tables.md`); 0x41FA83 — the builder takes them by frame.
  expect(POSTER).toEqual(['pckey000', 'pckey001', 'pckey002', 'pckey003', 'pckey004', 'pckey006', 'pckey005'])
  // exe: 0x42515A — the update walks the poster to frame 6.
  expect(UNROLLED).toBe(6)
  expect(POSTER[UNROLLED]).toBe('pckey005')
})
