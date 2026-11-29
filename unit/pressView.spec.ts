// PHASE 002 (domain) — HOW LONG THE PRESS VIEW HOLDS, skill by skill, and
// who can meet it. Pure, no Electron. lib/game/pressView.ts.
//
// The table is the disasm repo's `weapons/fire/press-camera.md` § How long it
// lasts (read for senyaak/pigs-disasm#145), counted by its `press-camera.py`
// from each skill record's attack clip, the library's frame step and the
// clip's event rows; what takes the camera after is § What each hands on to.

import { test, expect } from '@playwright/test'

import { fromExeFrames } from '../src/lib/game/ballistics'
import { CLASS_KIT } from '../src/lib/game/kits'
import {
  PRESS_HOLD,
  PressAfter,
  asksPressView,
  pressBegins,
  pressHoldSeconds,
  pressTicks
} from '../src/lib/game/pressView'
import type { PressView } from '../src/lib/game/pressView'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { weaponOf } from '../src/lib/game/weapons'

/** Run the view `seconds` in frames of `step`; the seconds it stayed up. */
const upFor = (view: PressView | null, seconds: number, step = 1 / 1000): number => {
  let up = 0
  let now = view
  for (let t = 0; t < seconds && now !== null; t += step) {
    now = pressTicks(now, step)
    if (now !== null) up += step
  }
  return up
}

test('35..38 and 51..56 ask for the press view, and nothing else does', { tag: '@nodata' }, () => {
  // exe: weapons/fire/press-camera.md § Who asks for it — `Pig::Fire`'s arms
  // 0x469501 (35..38, 54, 55, 56) and 0x469518 (51, 52, 53) call
  // SetMode(0x10, 0) at 0x46950B and 0x469522.
  const asking = Array.from({ length: 67 }, (_, skill) => skill).filter(asksPressView)
  expect(asking).toEqual([35, 36, 37, 38, 51, 52, 53, 54, 55, 56])
  expect(asksPressView(null)).toBe(false)
  expect(pressBegins(19)).toBeNull()
})

test('R2: each skill holds the view through the fuse and its clip, as the note’s table gives it', { tag: '@nodata' }, () => {
  // exe: § How long it lasts — the table: 35..38 clip 77, 28 frames; 51, 53,
  // 55, 56 clip 81, 53 frames; 52 clip 78, 74 frames; 54 clip 79, 51 frames.
  const table: [number, number, number][] = [
    [35, 77, 28],
    [36, 77, 28],
    [37, 77, 28],
    [38, 77, 28],
    [51, 81, 53],
    [52, 78, 74],
    [53, 81, 53],
    [54, 79, 51],
    [55, 81, 53],
    [56, 81, 53]
  ]
  for (const [skill, clip, frames] of table) {
    expect(PRESS_HOLD.get(skill), `skill ${skill}`).toMatchObject({ clip, frames })
    // The clip is the record's own attack clip, which the remake's weapon
    // table carries from the same record (0x4D7320 + skill·80).
    expect(weaponOf(skill).attackClip, `skill ${skill}'s attack clip`).toBe(clip)
    // exe: 0x46937B — the ten-frame fuse comes first, as the remake times it.
    expect(pressHoldSeconds(skill)).toBeCloseTo(FIRE_FUSE + fromExeFrames(frames), 9)
  }
})

test('R2: 52 HEALING HANDS holds for the fuse and clip 78’s 74 frames, then goes back to the weapon in hand', { tag: '@nodata' }, () => {
  // exe: § What each hands on to — 52's record has no flag and no wait
  // (0x4D835C), so at the clip's end the game goes back to normal mode and
  // mode 4 (0x49475E).
  const view = pressBegins(52)
  expect(view).toMatchObject({ skill: 52, after: PressAfter.Weapon })
  const hold = FIRE_FUSE + fromExeFrames(74)
  expect(upFor(view, hold + 1)).toBeCloseTo(hold, 2)
})

test('R2: 51 SUICIDE hands on to the blast camera after clip 81’s 53 frames', { tag: '@nodata' }, () => {
  // exe: § What each hands on to — its arm asks for mode 2 on the blast
  // (0x47CC58, 0x47CC67), on frame 53 after the fuse.
  const view = pressBegins(51)
  expect(view).toMatchObject({ after: PressAfter.Blast })
  const hold = FIRE_FUSE + fromExeFrames(53)
  expect(upFor(view, hold + 1)).toBeCloseTo(hold, 2)
  // …and 56 SHOCKWAVE asks for mode 2 the same way (0x47CD26).
  expect(pressBegins(56)).toMatchObject({ after: PressAfter.Blast })
})

test('R2: 53 MEDIC and 55 HIDE keep the view until everything has stopped', { tag: '@nodata' }, () => {
  // exe: § What each hands on to — both records carry +0x1C = +0x1D = 1 and
  // no wait (0x4D83AC, 0x4D844C), so the clip's end puts the game in mode 13
  // without touching the camera (0x494632..0x494641).
  for (const skill of [53, 55]) {
    const view = pressBegins(skill)
    expect(view).toMatchObject({ after: PressAfter.Still })
    expect(upFor(view, 30), `skill ${skill}`).toBeCloseTo(30, 1)
  }
})

test('the mines and charges, 54 and 52 go back to the weapon in hand', { tag: '@nodata' }, () => {
  // exe: § What each hands on to — 35..38 (0x494598..0x494622 for the two
  // charges' wait, 0x49475E otherwise), 52 and 54 (0x49475E): mode 4.
  for (const skill of [35, 36, 37, 38, 52, 54]) {
    expect(pressBegins(skill), `skill ${skill}`).toMatchObject({ after: PressAfter.Weapon })
  }
})

test('every skill the press view is built for is in a class kit or on a crate', { tag: '@nodata' }, () => {
  // The issue's reachability: 35 in classes 5..7, 37 in 4..7, 10, 14..16, 51
  // in 6, 7, 9, 52 in 11..13, 53 in 14..16, 54 in 8..10, 55 in 4, 8..10, 14,
  // 56 in 16 (lib/game/kits.ts, exe 0x4d02e0). 36 and 38 come off crates
  // (docs/facts/weapons/reachable.md, e2e/000/skill-sources.spec.ts).
  const holders = (skill: number): number[] =>
    CLASS_KIT.flatMap((kit, record) => (kit.some(([one]) => one === skill) ? [record] : []))
  expect(holders(35)).toEqual([5, 6, 7])
  expect(holders(37)).toEqual([4, 5, 6, 7, 10, 14, 15, 16])
  expect(holders(51)).toEqual([6, 7, 9])
  expect(holders(52)).toEqual([11, 12, 13])
  expect(holders(53)).toEqual([14, 15, 16])
  expect(holders(54)).toEqual([8, 9, 10])
  expect(holders(55)).toEqual([4, 8, 9, 10, 14])
  expect(holders(56)).toEqual([16])
})
