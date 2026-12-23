// A KIND-0 screen's motion, tick by tick (ui/nameMotion.ts): where NAME ENTRY
// starts, when anything of it is drawn, and how it leaves
// (`frontend/name-entry-motion.md`, disasm repo).
import { test, expect } from '@playwright/test'

import { NamePhase, nameMotion } from '../src/renderer/src/ui/nameMotion'

test('on its start pair the screen is not drawn; one tick moves it off and it is', { tag: '@nodata' }, () => {
  const motion = nameMotion()
  motion.restart()
  // exe: kind 0's start pair is (−800, −250) (0x4C09B8, 0x4C0A18; the enter
  // arm's own literals, 0x41BAA0, 0x41BAAA).
  expect(motion.cells()).toMatchObject({ x: -800, y: -250 })
  // exe: 0x4278A0..0x4278BB — while the record's origin equals its kind's
  // pair, the per-frame function goes past the words and the arm both.
  expect(motion.drawn()).toBe(false)

  motion.tick()
  // exe: the spring 0x41FD30 with kind 0's 15 / 30 / 30 (0x424EBF..0x424EE1):
  // x pulls 1200 for a speed of 200, y 480 for 80, and each moves by twice it.
  expect(motion.cells()).toMatchObject({ x: -400, y: -90 })
  expect(motion.drawn()).toBe(true)
})

test('it is drawn on every tick after the first, to the last of the leave', { tag: '@nodata' }, () => {
  const motion = nameMotion()
  motion.restart()
  const drawn: boolean[] = []
  const run = (until: NamePhase): void => {
    for (let tick = 0; tick < 200 && motion.phase() !== until; tick++) {
      motion.tick()
      drawn.push(motion.drawn())
    }
    expect(motion.phase()).toBe(until)
  }
  run(NamePhase.Here)
  motion.leave()
  run(NamePhase.Gone)
  // exe: the leave is done on y alone, −250 (0x4261AC..0x4261B8), and x and y
  // launch together at 12 a tick under a cap of 30 (0x42614A..0x426189, the
  // launcher 0x41FE20): y's 320 take seven ticks, in which x covers 372 of its
  // 800. The test wants BOTH on the pair, so the flight out is drawn whole.
  expect(motion.cells()).toMatchObject({ x: -372, y: -250 })
  expect(drawn).not.toContain(false)

  // The next visit starts on the pair again, and hidden.
  motion.restart()
  expect(motion.drawn()).toBe(false)
})

test('the line and the letters come one tick after the panel is open, and go on the first of the leave', { tag: '@nodata' }, () => {
  const motion = nameMotion()
  motion.restart()
  const seen: { gate: number; lettered: boolean }[] = []
  for (let tick = 0; tick < 200 && motion.phase() !== NamePhase.Here; tick++) {
    motion.tick()
    seen.push({ gate: motion.cells().gate, lettered: motion.lettered() })
  }
  // exe: 0x424F94 tests the panel's widget for 6 in the record's update, ahead
  // of the walker that puts it there (0x42788C, 0x42791C → 0x41FB1B): the tick
  // that opens it draws it empty (`frontend/name-entry-motion.md` § When the
  // line and the grid show).
  const open = seen.findIndex((one) => one.gate === 6)
  expect(open).toBeGreaterThan(0)
  expect(seen.map((one) => one.lettered)).toEqual(seen.map((_, i) => i > open))

  // exe: 0x4260B5..0x4260C3 — the leave's first instructions hide them.
  motion.leave()
  expect(motion.lettered()).toBe(true)
  motion.tick()
  expect(motion.lettered()).toBe(false)
})
