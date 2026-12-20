// PHASE 002 — the health on a name plate: whose, and the one battle that shows
// nobody's. `scanner/name-plate.md` in the disasm repo. Pure.

import { test, expect } from '@playwright/test'

import { mapAt } from '../src/lib/game/missions'
import { plateHealth, platedInside, platesShowHealth } from '../src/lib/game/plateHealth'
import { PROVING_GROUND } from '../src/lib/game/provingGround'

test('the campaign\'s BOOT CAMP shows the name alone, and every other battle the health too', { tag: '@nodata' }, () => {
  // exe: 0x45A805..0x45A815 — the number of sides [0x5206F0] is 1 and the
  // campaign position [0x51F17B] is 0.
  expect(mapAt(0)).toBe('CAMP')
  expect(platesShowHealth(1, 'CAMP')).toBe(false)
  // The next mission, and a game of more sides on the same ground.
  expect(platesShowHealth(1, mapAt(1)!)).toBe(true)
  expect(platesShowHealth(2, 'CAMP')).toBe(true)
  // The remake's own proving ground is no campaign position.
  expect(platesShowHealth(1, PROVING_GROUND)).toBe(true)
})

test('a pig reads its own health, and its mount\'s inside one, in whole points dropped downward', { tag: '@nodata' }, () => {
  // exe: 0x45A761, 0x45A769 — [pig+0x4C] >> 7.
  expect(plateHealth({ health: 43.7265625 }, null)).toBe(43)
  expect(plateHealth({ health: -0.5 }, null)).toBe(-1)
  // exe: 0x45A7AC..0x45A7BF, 0x45A7CC..0x45A7DF — [[pig+0x170]+0x4C] >> 7.
  expect(plateHealth({ health: 43 }, { health: 75 * 128 + 127, first: true })).toBe(75)
})

test('of the pigs in one mount only the first has a plate', { tag: '@nodata' }, () => {
  // exe: 0x459BC9..0x459C0F — the pig of the list's first node.
  expect(platedInside({ health: 128, first: true })).toBe(true)
  expect(platedInside({ health: 128, first: false })).toBe(false)
  expect(platedInside(null)).toBe(true)
})
