// PHASE 002 (domain) — the marks on the ground: how long one lies, how it fades,
// and what a turn's change does to it. Pure, no Electron.
//
// Every number is the exe's, read in `effects/hoof-print.md` (the object
// 0x44B2B0, its draw 0x44B400 and the frame's walk 0x44E50E) in the disasm repo.
// The fade's top and the life are the print's; the scorch's are unit/scorch.spec.ts's.

import { test, expect } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { createGroundMarks } from '../src/lib/game/groundMarks'
import type { GroundMark, GroundMarks } from '../src/lib/game/groundMarks'
import { laySquare } from '../src/lib/game/groundSquare'

/** A print's life and top (0x4752D8, 0x44B333), on flat ground. */
const MARK: GroundMark = {
  image: 'pcfx003',
  laid: laySquare(0, 0, 40, () => 0),
  ground: 0,
  life: 1000,
  top: 0x80
}

/** Run the battle on by this long, a step at a time, as the engine does. */
const run = (marks: GroundMarks, seconds: number): void => {
  for (let step = 0; step < Math.round(seconds / STEP_SECONDS); step++) {
    marks.advance(STEP_SECONDS)
    marks.walk()
  }
}

const alphas = (marks: GroundMarks): number[] => marks.all().map((one) => one.alpha)

test('R2 a mark lies at half strength for 8.72 s, fades over 1.28 s and is gone at 10', { tag: '@nodata' }, () => {
  const marks = createGroundMarks()
  marks.lay(MARK)
  // exe: effects/hoof-print.md § The draw and the end, 0x44B440..0x44B448 — the
  // alpha is min(birth + 1000 − clock, 0x80), 0x80 of 255 being half.
  expect(alphas(marks)).toEqual([0x80])
  run(marks, 8.7)
  expect(alphas(marks)).toEqual([0x80])
  run(marks, 0.3)
  expect(alphas(marks)).toEqual([100])
  run(marks, 0.5)
  expect(alphas(marks)).toEqual([50])
  // The last hundredth but one is still drawn, and at 1000 the mark is dead and
  // the walk frees it (0x44B448, 0x44E526..0x44E538).
  run(marks, 0.48)
  expect(alphas(marks)[0]).toBeGreaterThan(0)
  run(marks, 0.02)
  expect(marks.all()).toEqual([])
})

test('R2 the exe\'s defect: a mark still down when the turn changes gains that turn\'s length', { tag: '@nodata' }, () => {
  const marks = createGroundMarks()
  // One laid with more than its ten seconds of the turn left…
  run(marks, 45)
  marks.lay(MARK)
  run(marks, 10)
  expect(marks.all(), 'its own ten seconds are out').toEqual([])
  // …and one laid at 55 s of a turn of sixty.
  marks.lay(MARK)
  run(marks, 5)
  expect(alphas(marks)).toEqual([0x80])
  // exe: effects/hoof-print.md § A print outlives its turn — `Game::NextTurn` puts
  // the clock to 0 (0x48F4E5) and the birth stays, so its life left jumps by the
  // turn's length: full strength until 63.72 s into the next turn, gone at 65.
  marks.nextTurn()
  run(marks, 63.7)
  expect(alphas(marks)).toEqual([0x80])
  run(marks, 1)
  expect(alphas(marks)).toEqual([30])
  run(marks, 0.3)
  expect(marks.all()).toEqual([])
})

test('R2 a mark is carried through every turn that changes before its end, with no upper limit', { tag: '@nodata' }, () => {
  const marks = createGroundMarks()
  run(marks, 55)
  marks.lay(MARK)
  // exe: effects/hoof-print.md § A print outlives its turn — it dies when a turn's
  // clock gets to its birth plus 1000 (0x44B440..0x44B44E), 65 s here, and each
  // change before that puts the clock back to 0 (0x48F4E5). Two turns of 60 s
  // after its own, and it lies at half strength 125 s after it was laid.
  run(marks, 5)
  for (const turn of ['first', 'second']) {
    marks.nextTurn()
    run(marks, 60)
    expect(alphas(marks), `at the end of the ${turn} turn after its own`).toEqual([0x80])
  }
  // The first turn to run to 65 s is the end of it.
  marks.nextTurn()
  run(marks, 64.9)
  expect(alphas(marks)).toEqual([10])
  run(marks, 0.1)
  expect(marks.all()).toEqual([])
})

test('R2 marks pile up without a cap', { tag: '@nodata' }, () => {
  const marks = createGroundMarks()
  // exe: effects/hoof-print.md § The object — the count [0x51BCE4] is written by
  // the constructor and the unlink and read by nothing (0x44B38A, 0x44B3CD,
  // 0x44B3EE), so no number of marks takes an old one off.
  for (let laid = 0; laid < 2000; laid++) marks.lay(MARK)
  run(marks, 5)
  expect(marks.all()).toHaveLength(2000)
  expect(new Set(marks.all().map((one) => one.id)).size).toBe(2000)
})
