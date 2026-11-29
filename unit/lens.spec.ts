// The weapon port's red LENS, skill by skill. Pure.
//
// Read out of the exe (library/lens.md in the disasm repo): the lens is the
// `pcpie4` sprite the gauge routine 0x457FB0 draws, behind two gates — the
// gauge is on screen (0x457FF5), which it is only for a weapon whose record
// has the gauge byte +0x14 set, and the skill in hand is outside 19..26
// (0x458155..0x458168). There is no half state: off is the sprite absent.

import { test, expect } from '@playwright/test'

import { lensFor } from '../src/renderer/src/ui/battle/lines'

// exe: library/lens.md § Per skill — the gauge byte +0x14 (table 0x4D7300) is
// set on 19..27, 29..34, 39..44, 47 and 48; 19..26 are cut by 0x458168, which
// leaves these as the skills that show the whole red disc.
const LIT = [27, 29, 30, 31, 32, 33, 34, 39, 40, 41, 42, 43, 44, 47, 48]

test('the lens is whole for the gauge weapons outside the grenade family', { tag: '@nodata' }, () => {
  for (const skill of LIT) expect(lensFor(skill), `skill ${skill}`).toBe(1)
})

test('the grenade family 19..26 shows no lens', { tag: '@nodata' }, () => {
  // exe: library/lens.md, 0x458155..0x458168 — the skill in hand inside
  // 19..26 skips the sprite, gauge or no gauge.
  for (let skill = 19; skill <= 26; skill++) expect(lensFor(skill), `skill ${skill}`).toBeNull()
})

test('every other skill 0..65, and empty hands, show no lens', { tag: '@nodata' }, () => {
  // exe: library/lens.md, 0x457FF5 — no gauge on screen, so no sprite: the
  // blades, every gun, 28 MORTAR, 35..38, 45, 46, 49..65.
  for (let skill = 0; skill <= 65; skill++) {
    if (LIT.includes(skill)) continue
    expect(lensFor(skill), `skill ${skill}`).toBeNull()
  }
  expect(lensFor(null), 'empty hands').toBeNull()
})
