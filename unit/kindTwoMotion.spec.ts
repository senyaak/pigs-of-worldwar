// SELECT TEAM's MACHINERY in motion, tick by tick (ui/kindTwoMotion.ts).
//
// Every row below is a line of what `frontend/select-team-motion.py` (disasm
// repo) prints: that script runs the exe's own spring 0x41FD30 and launcher
// 0x41FE20 with the arguments the kind-2 arms push, and its columns are the
// draw code's folds — the rack `scaleX(x)` and `2·scaleY(y)`, the console
// `2·⌊scaleY(E)/2⌋`, the selection pieces `2·scaleY(E)`, the carriage
// `selcog` + 1, the arms `scaleY`, the right-hand group `scaleX`, the pig
// `scaleY − 351` (`frontend/select-team-machinery.md`).
import { test, expect } from '@playwright/test'

import {
  PIG_HOME,
  SEEDS,
  carriageFrame,
  consoleDrop,
  kindTwoDrive,
  pigDrop,
  scaleX,
  scaleY,
  selectionDrop
} from '../src/renderer/src/ui/kindTwoMotion'
import type { KindTwoDrive } from '../src/renderer/src/ui/kindTwoMotion'
import { spring, springSilent, still } from '../src/renderer/src/ui/springs'

/** One printed row: rack x, rack y, console, selection, carriage, arms,
 * group, pig — in screen pixels, the carriage as its `selcog` number. */
type Row = [number, number, number, number, number, number, number, number]

/** A half pixel above truncates to −0, which prints as 0. */
const row = (drive: KindTwoDrive): Row => {
  const at = drive.cells()
  const folded: Row = [
    scaleX(at.trackX),
    2 * scaleY(at.trackY),
    consoleDrop(at.console),
    selectionDrop(at.console),
    carriageFrame(at.console) + 1,
    scaleY(at.arms),
    scaleX(at.group),
    pigDrop(at.pig)
  ]
  return folded.map((v) => v + 0) as Row
}

/** Every tick's row and whether the cog played on it, ticks 1..n. */
const run = (drive: KindTwoDrive, ticks: number): { rows: Row[]; cogs: number[] } => {
  const rows: Row[] = []
  const cogs: number[] = []
  for (let tick = 1; tick <= ticks; tick++) {
    drive.tick()
    rows.push(row(drive))
    if (drive.rumbled()) cogs.push(tick)
  }
  return { rows, cogs }
}

/** A screen come in and settled, as the leave starts from. */
const settled = (pigShown: boolean): KindTwoDrive => {
  const drive = kindTwoDrive(pigShown)
  drive.restart()
  run(drive, 60)
  return drive
}

test('the seeds: from outside the family everything starts off the screen', { tag: '@nodata' }, () => {
  const drive = kindTwoDrive(true)
  drive.restart()
  // exe: the generic enter seeds the console from kind 2's 0x4C0A18 entry,
  // 546 (0x41B3DC); the family's enter arm the arms −150 (0x41B7C1), the
  // group 1224 (0x41B75B), the rack (1044, 1640) (0x41B7F5, 0x41B809) and the
  // pig 1500 (0x41B6C1); the pig comes to rest at 600 (0x424369).
  expect(drive.cells()).toEqual({ console: 546, arms: -150, group: 1224, trackX: 1044, trackY: 1640, pig: 1500 })
  expect(SEEDS.console).toBe(546)
  expect(PIG_HOME).toBe(600)
  expect(drive.phase()).toBe('arriving')
})

test('arriving: the rack first, the group and the pig with it, then the console', { tag: '@nodata' }, () => {
  const drive = kindTwoDrive(true)
  drive.restart()
  const { rows, cogs } = run(drive, 40)
  // exe: select-team-motion.py, ARRIVAL — ticks 1, 2, 3, 7, 9.
  expect(rows[0]).toEqual([108, 1152, 318, 638, 6, -79, 433, 151])
  expect(rows[1]).toEqual([8, 682, 318, 638, 6, -71, 240, 43])
  expect(rows[2]).toEqual([-8, 402, 318, 638, 6, -63, 130, 13])
  expect(rows[6]).toEqual([1, 36, 318, 638, 6, -39, 5, 0])
  expect(rows[8]).toEqual([0, 4, 318, 638, 6, -31, 1, 0])
  // …the rack home on tick 10, and only then the console rises, its cog
  // turning selcog6 → 5 → 4 → 1 (0x4241D8, 0x4241FF, 0x41FC97).
  expect(rows[9]).toEqual([0, 0, 106, 212, 5, -28, 0, 0])
  expect(rows[10]).toEqual([0, 0, 30, 60, 4, -25, 0, 0])
  expect(rows[11]).toEqual([0, 0, 4, 8, 1, -23, 0, 0])
  expect(rows[12]).toEqual([0, 0, -2, -6, 1, -21, 0, 0])
  expect(rows[13]).toEqual([0, 0, -2, -4, 1, -18, 0, 0])
  expect(rows[14]).toEqual([0, 0, 0, -2, 1, -17, 0, 0])
  expect(rows[15]).toEqual([0, 0, 0, 0, 1, -16, 0, 0])
  // …and the arms, the slow one, home on tick 37.
  expect(rows[35]).toEqual([0, 0, 0, 0, 1, -1, 0, 0])
  expect(rows[36]).toEqual([0, 0, 0, 0, 1, 0, 0, 0])
  // Not one tick of the console before the rack is home.
  for (const one of rows.slice(0, 9)) expect(one[2]).toBe(318)
  // exe: the cog plays once the counter `[0x512A1C]` passes `max(1, 8 − |v|)`
  // with the console moving, and playing zeroes it (0x424209..0x42423E,
  // 0x420071): the counter starts parked at 1000 (0x41B449), so the console's
  // first tick sounds; at full speed every other tick.
  expect(cogs).toEqual([10, 12])
  expect(drive.phase()).toBe('here')
  expect(drive.settled()).toBe(true)
})

test('the console is up before the arms: here on tick 18, at rest on tick 38', { tag: '@nodata' }, () => {
  // exe: the console's spring lands on tick 17 and answers settled on 18; the
  // arms, whose last pixel goes on tick 37, reach 0 itself on tick 38 (the
  // spring 0x41FD30 with the arms' 3 / 30 / 6, 0x424135).
  const drive = kindTwoDrive(true)
  drive.restart()
  run(drive, 17)
  expect(drive.phase()).toBe('arriving')
  run(drive, 1)
  expect(drive.phase()).toBe('here')
  expect(drive.settled()).toBe(false)
  run(drive, 19)
  expect(drive.settled()).toBe(false)
  run(drive, 1)
  expect(drive.settled()).toBe(true)
})

/** The ticks of the next `ticks` on which the console throws its sparks. */
const sparked = (drive: KindTwoDrive, ticks: number): number[] => {
  const on: number[] = []
  for (let tick = 1; tick <= ticks; tick++) {
    drive.tick()
    if (drive.sparked()) on.push(tick)
  }
  return on
}

test('#840 R1: the console throws sparks on ticks 10 to 13, while it rises faster than 2', { tag: '@nodata' }, () => {
  // exe: select-team-motion.py, ARRIVAL, the ticks marked `sparks`: the cell
  // `[0x512C34]` below −2, signed, read after the tick's own spring (0x4241FF,
  // 0x424241). The same on record 16, whose pig display is off.
  for (const pigShown of [true, false]) {
    const drive = kindTwoDrive(pigShown)
    drive.restart()
    expect(sparked(drive, 60)).toEqual([10, 11, 12, 13])
    // Standing, and leaving from there: none.
    expect(sparked(drive, 60)).toEqual([])
    drive.leave()
    expect(sparked(drive, 90)).toEqual([])
    // Come in again, thrown again.
    drive.restart()
    expect(sparked(drive, 60)).toEqual([10, 11, 12, 13])
  }
})

test('#840: a screen left while its console still rises throws no more', { tag: '@nodata' }, () => {
  // exe: the update alone throws them (0x424241); the leave runs an arm of its
  // own (0x425663), though the console still carries its speed up into it.
  const drive = kindTwoDrive(true)
  drive.restart()
  expect(sparked(drive, 10)).toEqual([10])
  const at = drive.cells().console
  drive.leave()
  drive.tick()
  expect(drive.cells().console, 'still going up on the first tick of the leave').toBeLessThan(at)
  expect(drive.sparked()).toBe(false)
  expect(sparked(drive, 90)).toEqual([])
})

test('leaving: the console drops, the pig sinks, and only then the rest go', { tag: '@nodata' }, () => {
  const drive = settled(true)
  expect(drive.cells()).toEqual({ console: 0, arms: 0, group: 0, trackX: 0, trackY: 0, pig: PIG_HOME })
  drive.leave()
  const { rows, cogs } = run(drive, 90)
  // exe: select-team-motion.py, LEAVING FOR A SCREEN OUTSIDE THE FAMILY.
  expect(rows[0]).toEqual([0, 0, 16, 32, 6, 0, 0, 11])
  expect(rows[3]).toEqual([0, 0, 162, 326, 4, 0, 0, 47])
  expect(rows[5]).toEqual([0, 0, 320, 640, 6, 0, 0, 70])
  // The pig takes 70 ticks, 20 units each (0x4256C6, its cell zeroed at
  // 0x42567A), and nothing else stirs meanwhile.
  for (const one of rows.slice(5, 70)) expect(one.slice(5, 7)).toEqual([0, 0])
  expect(rows[69]).toEqual([0, 0, 320, 640, 6, 0, 0, 819])
  // Then the arms, the group and the rack go together (0x4257D1 on).
  // The script prints the rack's y as 14, 294 and 772 on ticks 71, 76 and 80
  // because its leave starts every cell at rest. The exe's rack-y cell
  // `[0x512C48]` still holds the −2 it landed with — a silent spring keeps
  // its speed (0x41FDEC), and the arrival stops calling it once the rack is
  // home (0x424187..0x424192) — so the launcher starts against it, capped at
  // 5 (0x41FE20): 8, 266 and 724.
  expect(rows[70]).toEqual([7, 8, 320, 640, 6, -4, 18, 819])
  expect(rows[75]).toEqual([150, 266, 320, 640, 6, -87, 393, 819])
  // exe: tick 80, the last; the console is set back to 546 as it ends.
  expect(rows[79].slice(0, 2)).toEqual([300, 724])
  expect(rows[79].slice(4)).toEqual([6, -87, 765, 819])
  // exe: done on tick 80, the console then set back to 546 (0x4258D8).
  expect(drive.phase()).toBe('gone')
  expect(drive.cells().console).toBe(546)
  // exe: while the pig sinks the cog plays every `(30 − |v|)/10` ticks, a
  // negative period counted as one (0x4258FF..0x42593B): ticks 1 and 2 at
  // speed, then the period is one, and once the console is down (v 0) three
  // — every fourth tick until the rest go, when it stops.
  expect(cogs.slice(0, 4)).toEqual([1, 2, 4, 8])
  expect(cogs[cogs.length - 1]).toBeLessThanOrEqual(70)
  for (let i = 3; i < cogs.length; i++) expect(cogs[i] - cogs[i - 1]).toBe(4)
})

test('the leave ends on its 80th tick with the pig display on, its 79th without', { tag: '@nodata' }, () => {
  // exe: with the display on the pig is parked at 1999 on the tick it reaches
  // 2000 and the display switched off (0x4256D6..0x4256E3, 0x426743), so the
  // rest wait one tick more; record 16 never switches it on
  // (`frontend/multi-player-rows.md`).
  const shown = settled(true)
  shown.leave()
  let ticks = 0
  while (shown.phase() !== 'gone' && ticks < 200) {
    shown.tick()
    ticks++
  }
  expect(ticks).toBe(80)

  const none = settled(false)
  none.leave()
  ticks = 0
  while (none.phase() !== 'gone' && ticks < 200) {
    none.tick()
    ticks++
  }
  expect(ticks).toBe(79)
})

test('a silent spring keeps its speed on landing; a voiced one clears it', { tag: '@nodata' }, () => {
  // exe: 0x41FD30 clears the velocity cell on landing only when its sound
  // argument is not −1 (0x41FDEC..0x41FE04). From 2 toward 0 with gain 10
  // and damping 10 the speed is ⌊⌊10·(−2)/10⌋/2⌋ = −1, a step of −2 that
  // lands on 0 carrying −1.
  const tuning = { gain: 10, damping: 10, cap: 100 }
  const voiced = still(2)
  spring(voiced, 0, tuning)
  expect(voiced).toEqual({ value: 0, velocity: 0 })
  const silent = still(2)
  springSilent(silent, 0, tuning)
  expect(silent).toEqual({ value: 0, velocity: -1 })
})
