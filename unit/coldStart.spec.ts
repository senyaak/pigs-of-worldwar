// The cold start (`pigmap/films.md` § 1, 0x47DF14..0x47DF92) and the timed
// hold that keeps its `bruno1` picture up (0x45D540). Every expected value
// is the exe's, cited beside it.

import { test, expect } from '@playwright/test'

import { COLD_START, ColdPicture, ColdStepKind, coldStepName, nextColdStep } from '../src/lib/game/coldStart'
import type { ColdStepIndex } from '../src/lib/game/coldStart'
import { BRUNO1_HOLD_MS, holdOver } from '../src/lib/game/timedHold'
import { Film } from '../src/lib/game/filmNames'

const NO_EXIT = { controlHeld: false, keyCounted: false }

/** The steps the chain runs from the first, with ESC raised after `escAt`
 * (or never). */
const run = (escAt: ColdStepIndex | null): (Film | ColdPicture)[] => {
  const ran: (Film | ColdPicture)[] = []
  let at: ColdStepIndex | null = 0
  while (at !== null) {
    ran.push(coldStepName(COLD_START[at]))
    at = nextColdStep(at, escAt !== null && at >= escAt)
  }
  return ran
}

test('the cold start: infologo, sheff, bruno1 for 3000 ms, fmv 01, fmv 02', { tag: '@nodata' }, () => {
  // exe: pigmap/films.md § 1 — 0x47DF2B infologo.bik (0x4D2100), 0x47DF41
  // sheff.bik (0x4D20E4), 0x47DF54 the page in mode 4, title\bruno1.bmp
  // (0x4CFB48), held by 0x45D540(0xBB8) at 0x47DF61, 0x47DF77 fmv 01.bik
  // (0x4D20C8), 0x47DF8D fmv 02.bik (0x4D20AC).
  expect(COLD_START).toEqual([
    { kind: ColdStepKind.Film, film: Film.InfoLogo },
    { kind: ColdStepKind.Film, film: Film.Sheff },
    { kind: ColdStepKind.Picture, picture: ColdPicture.Bruno1, ms: 3000 },
    { kind: ColdStepKind.Film, film: Film.Fmv01 },
    { kind: ColdStepKind.Film, film: Film.Fmv02 }
  ])
  // The strings the exe opens, less `language\streams\` and `.bik`.
  expect([Film.InfoLogo, Film.Sheff, Film.Fmv01, Film.Fmv02]).toEqual(['infologo', 'sheff', 'fmv 01', 'fmv 02'])
  // exe: `push 0xBB8`, 0x47DF5C.
  expect(BRUNO1_HOLD_MS).toBe(3000)
})

test('with no ESC every step runs, and the chain ends after fmv 02', { tag: '@nodata' }, () => {
  // exe: 0x47DF3A, 0x47DF50, 0x47DF70, 0x47DF86 fall through while
  // [0x520848] is clear; after 0x47DF8D the chain is done (0x47DF95).
  expect(run(null)).toEqual([Film.InfoLogo, Film.Sheff, ColdPicture.Bruno1, Film.Fmv01, Film.Fmv02])
})

test('ESC during any of the four skips the rest of the chain', { tag: '@nodata' }, () => {
  // exe: [0x520848] is tested after steps 1..4 (0x47DF3A, 0x47DF50,
  // 0x47DF70, 0x47DF86), each `jne 0x47DF95`, the end of the chain.
  expect(run(0)).toEqual([Film.InfoLogo])
  expect(run(1)).toEqual([Film.InfoLogo, Film.Sheff])
  expect(run(2)).toEqual([Film.InfoLogo, Film.Sheff, ColdPicture.Bruno1])
  expect(run(3)).toEqual([Film.InfoLogo, Film.Sheff, ColdPicture.Bruno1, Film.Fmv01])
})

test('another key ending sheff goes on to bruno1', { tag: '@nodata' }, () => {
  // exe: a key the latch counts clears the film's flag and nothing else
  // (0x47EB9E); [0x520848] stays clear, so 0x47DF50 falls through to the
  // page at 0x47DF52.
  expect(nextColdStep(1, false)).toBe(2)
  expect(coldStepName(COLD_START[2])).toBe(ColdPicture.Bruno1)
})

test('the hold stands until 3000 ms have passed, then ends', { tag: '@nodata' }, () => {
  // exe: 0x45D5B0..0x45D5B4 — `sub` the stamp, `cmp` 3000, `jae` out: the
  // round at exactly 3000 ms since the stamp ends it.
  expect(holdOver(3000, 0, NO_EXIT)).toBe(false)
  expect(holdOver(3000, 2999, NO_EXIT)).toBe(false)
  expect(holdOver(3000, 3000, NO_EXIT)).toBe(true)
})

test('a bound control or a counted key ends the hold at once', { tag: '@nodata' }, () => {
  // exe: 0x480870 nonzero (0x45D58B), or [0x520840] set (0x45D5A1) by a
  // counted key taking the battle's arm (0x47ED8B), both before the time.
  expect(holdOver(3000, 0, { controlHeld: true, keyCounted: false })).toBe(true)
  expect(holdOver(3000, 0, { controlHeld: false, keyCounted: true })).toBe(true)
})
