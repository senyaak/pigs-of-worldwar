// The PRYING PIGS show (`pigmap/films.md` § 3, 0x4821C0): the flag the team's
// name raises, what lowers it, when the host plays the show instead of the
// mission, and which films it plays. Every expected value is the exe's,
// cited beside it.

import { test, expect } from '@playwright/test'

import {
  CAMPAIGN_SIDES,
  FrontendVisit,
  PRYING_FLAG_AT_START,
  PRYING_PIGS_TEXT,
  PryingEvent,
  SHOW,
  afterShowFilm,
  pryingFlag,
  showInsteadOfMission
} from '../src/lib/game/pryingPigs'
import type { PryingFlag, ShowIndex, SideCount } from '../src/lib/game/pryingPigs'
import { Film } from '../src/lib/game/filmNames'

/** fetext 751 as the install's `Language/Text` holds it: the eleven letters
 * the compare's string decodes to (`pigmap/films.md` § 3). */
const PRYING = 'PRYING PIGS'

const compare = (flag: PryingFlag, team: string, sides: SideCount = CAMPAIGN_SIDES): PryingFlag =>
  pryingFlag(flag, { kind: PryingEvent.Compare, team, prying: PRYING, sides })

test('the name is fetext 751, and a launch starts with the flag down', { tag: '@nodata' }, () => {
  // exe: `push 0x2EF` at 0x42B305 — fetext 751.
  expect(PRYING_PIGS_TEXT).toBe(0x2ef)
  // exe: 0x41AA63, the start-up's frontend reset, stores 0.
  expect(PRYING_FLAG_AT_START).toBe(false)
  // exe: 0x426FA4, 0x42CE2E — a one-player game has one team.
  expect(CAMPAIGN_SIDES).toBe(1)
})

test('the squad entered with the name PRYING PIGS raises the flag; no other name does', { tag: '@nodata' }, () => {
  // exe: 0x42B305..0x42B346 — a strcmp of the name against fetext 751, a
  // match storing 1 into [0x5207AA].
  expect(compare(false, PRYING)).toBe(true)
  expect(compare(false, 'PRYING PIG')).toBe(false)
  expect(compare(false, 'PRYING  PIGS')).toBe(false)
  expect(compare(false, 'NAUGHTY PIGS')).toBe(false)
  expect(compare(false, 'MARDY PIGS')).toBe(false)
  // The words not yet read match nothing.
  expect(pryingFlag(false, { kind: PryingEvent.Compare, team: '', prying: '', sides: 1 })).toBe(false)
})

test('another name leaves a raised flag up: the compare never lowers it on a miss', { tag: '@nodata' }, () => {
  // exe: 0x42B342..0x42B344 — a miss jumps past the store; the only clear in
  // the compare is the sides test (0x42B362..0x42B36B).
  expect(compare(true, 'TEST')).toBe(true)
})

test('more than one side lowers the flag, a match or not', { tag: '@nodata' }, () => {
  // exe: `cmp byte [0x51C568], 1; jbe` at 0x42B362..0x42B369, then
  // `mov byte [0x5207AA], 0` at 0x42B36B.
  expect(compare(false, PRYING, 2)).toBe(false)
  expect(compare(true, 'TEST', 2)).toBe(false)
  expect(compare(true, PRYING, 4)).toBe(false)
  expect(compare(true, PRYING, 1)).toBe(true)
})

test('the main menu lowers the flag', { tag: '@nodata' }, () => {
  // exe: 0x42CE48, the MAIN MENU record's enter action, stores 0.
  expect(pryingFlag(true, { kind: PryingEvent.MainMenu })).toBe(false)
  expect(pryingFlag(false, { kind: PryingEvent.MainMenu })).toBe(false)
})

test('only a between-missions visit with the flag up plays the show', { tag: '@nodata' }, () => {
  // exe: 0x47E88B..0x47E894 — the host's return after a between-missions
  // visit tests [0x5207AA] and calls 0x4821C0; the cold return
  // 0x47E009..0x47E0F7 does not test it.
  expect(showInsteadOfMission(true, FrontendVisit.BetweenMissions)).toBe(true)
  expect(showInsteadOfMission(true, FrontendVisit.Cold)).toBe(false)
  expect(showInsteadOfMission(false, FrontendVisit.BetweenMissions)).toBe(false)
  expect(showInsteadOfMission(false, FrontendVisit.Cold)).toBe(false)
  // Nothing in the show lowers the flag (0x4821C0..0x482207 writes only
  // [0x520848]), so START from the squad it comes back to plays it again.
  expect(showInsteadOfMission(compare(true, PRYING), FrontendVisit.BetweenMissions)).toBe(true)
})

/** The films the show runs, with ESC raised during film `escAt` (or never). */
const run = (escAt: ShowIndex | null): Film[] => {
  const ran: Film[] = []
  let skip = false
  let at: ShowIndex | null = 0
  while (at !== null) {
    ran.push(SHOW[at])
    if (at === escAt) skip = true
    const step = afterShowFilm(at, skip)
    skip = step.skip
    at = step.next
  }
  return ran
}

test('the show: fmv 01, fmv 02, then fmv 03 … fmv 09', { tag: '@nodata' }, () => {
  // exe: 0x4821C1/0x4821C6 fmv 01.bik (0x4D20C8), 0x4821CE/0x4821D3 fmv 02.bik
  // (0x4D20AC), then the table 0x4D18D0 walked to 0x4D18EC (0x4821E2,
  // 0x4821FE) — fmv 03 … fmv 09.
  expect(SHOW).toEqual([
    Film.Fmv01,
    Film.Fmv02,
    Film.Fmv03,
    Film.Fmv04,
    Film.Fmv05,
    Film.Fmv06,
    Film.Fmv07,
    Film.Fmv08,
    Film.Fmv09
  ])
  expect(run(null)).toEqual(SHOW)
})

test('ESC from fmv 03 on ends the show after the film on the screen', { tag: '@nodata' }, () => {
  // exe: 0x4821E7..0x4821EE — [0x520848] tested before each film of the
  // table, raised → 0x482206, the end.
  expect(run(3)).toEqual([Film.Fmv01, Film.Fmv02, Film.Fmv03, Film.Fmv04])
  expect(run(2)).toEqual([Film.Fmv01, Film.Fmv02, Film.Fmv03])
  expect(run(7)).toEqual([...SHOW.slice(0, 8)])
})

test('ESC during fmv 01 does not end the show: the flag is wiped before it is tested', { tag: '@nodata' }, () => {
  // exe: 0x4821DB — `mov byte [0x520848], 0` after fmv 02, before the first test.
  expect(run(0)).toEqual(SHOW)
  expect(run(1)).toEqual(SHOW)
  expect(afterShowFilm(1, true)).toEqual({ next: 2, skip: false })
})
