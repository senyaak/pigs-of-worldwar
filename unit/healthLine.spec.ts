// PHASE 002 — the second line of a pig's plate (`scanner/name-plate.md` in the
// disasm repo). Pure.

import { test, expect } from '@playwright/test'

import { healthLine } from '../src/renderer/src/ui/healthLine'

test('a plate shows a heart and the number above nought, and one word at nought and under', { tag: '@nodata' }, () => {
  // exe: scanner/name-plate.md, 0x45A88E — gtext 0x10F, 271, the last of the 272.
  const strings = Array.from({ length: 272 }, (_, at) => (at === 271 ? 'RIP' : `line ${at}`))
  // exe: scanner/name-plate.md, 0x45A81B — the heart and the number only for a
  // number above 0.
  expect(healthLine(1, strings)).toEqual({ words: '1', heart: true })
  expect(healthLine(0, strings)).toEqual({ words: 'RIP', heart: false })
  expect(healthLine(-30, strings)).toEqual({ words: 'RIP', heart: false })
  // exe: 0x45A805..0x45A815 → 0x45A8C9 — where the plates are the name alone, the
  // heart, the number and RIP are all stepped over.
  expect(healthLine(null, strings)).toBeNull()
})
