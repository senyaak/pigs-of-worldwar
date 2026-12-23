// PHASE 002 (domain) — THE SERGEANT's end-of-turn remark. Pure, no Electron.
//
// Play asked for it off their own memory of the original — "именно убить надо и
// тебя похвалят типо" — and the arm turned out to be fully decoded: 0x43B850
// builds `Speech/Sku1/Sarge/SGEN{CC}{VV}.wav`, and 0x498310 decides which
// section at the end of a turn. This pins the two things that are easy to get
// subtly wrong: the file arithmetic's SPILL, and the gate being about the
// SCORE and not only about the kill.

import { test, expect } from '@playwright/test'

import {
  SARGE_AHEAD,
  SARGE_BEHIND,
  SARGE_GOAD_ODDS,
  SARGE_HINT_ODDS,
  SARGE_LINES,
  SARGE_LOST,
  SARGE_LYING_ABOUT,
  SARGE_PROMOTION,
  SARGE_SECTIONS,
  SARGE_WON,
  noHints,
  noTally,
  sargeAfterTurn,
  sargeAtTurnStart,
  sargeFile,
  sargeHint,
  winOrLose
} from '../src/lib/game/sergeant'
import type { HintField, TurnStartField, TurnTally } from '../src/lib/game/sergeant'

test('a section and a line make a file, spill and all', { tag: '@nodata' }, () => {
  // CC is the section PLUS ONE — the exe increments after the spill test
  // (0x43b920) — and both halves are padded to two digits.
  expect(sargeFile(SARGE_LOST, 1)).toBe('Speech/Sku1/Sarge/SGEN0101.wav')
  expect(sargeFile(SARGE_WON, 1)).toBe('Speech/Sku1/Sarge/SGEN0301.wav')
  expect(sargeFile(SARGE_WON, 8)).toBe('Speech/Sku1/Sarge/SGEN0308.wav')

  // **A LINE PAST EIGHT SPILLS INTO THE NEXT CATEGORY** (0x43b90d), which is
  // how the "hurry up" pool of sixteen spans files 13 and 14 — section 12,
  // lines 1..16.
  expect(sargeFile(12, 8)).toBe('Speech/Sku1/Sarge/SGEN1308.wav')
  expect(sargeFile(12, 9)).toBe('Speech/Sku1/Sarge/SGEN1401.wav')
  expect(sargeFile(12, 16)).toBe('Speech/Sku1/Sarge/SGEN1408.wav')

  // The front end's own is the last category, and the only one the install
  // ships seven of rather than eight.
  expect(sargeFile(21, 1)).toBe('Speech/Sku1/Sarge/SGEN2201.wav')

  // Out of range is CLAMPED to nought rather than refused — the exe complains
  // in its own words ("eSpeechSection is wrong = %d") and carries on.
  expect(sargeFile(SARGE_SECTIONS, 1)).toBe('Speech/Sku1/Sarge/SGEN0101.wav')
  expect(sargeFile(99, 1)).toBe('Speech/Sku1/Sarge/SGEN0101.wav')
})

test('the win-or-lose value is about HEALTH, not about kills', { tag: '@nodata' }, () => {
  // 0x498620, and its own debug line says so: "Current player health = %d.
  // Min, Max Other Players' health = %d, %d".
  expect(winOrLose(100, [50, 60])).toBe(1)
  expect(winOrLose(40, [50, 60])).toBe(-1)
  expect(winOrLose(55, [50, 60])).toBe(0)
  // Level with both ends is its own answer, 2 — neither best nor worst.
  expect(winOrLose(50, [50, 50])).toBe(2)
  // …and a battle with nobody else in it is never behind.
  expect(winOrLose(50, [])).toBe(2)
})

/** A turn's kills, each found by the turn-end pass (0x537F08). */
const kills = (foes: number): TurnTally => ({ ...noTally(), found: { foes, own: 0 } })
/** …and one of the acting side's own lost, at a death site (0x537F18). */
const LOSS: TurnTally = { ...noTally(), sites: { foes: 0, own: 1 } }

test('either kind of death will do for the one-player remark', { tag: '@nodata' }, () => {
  // exe: 0x4983D1..0x4983E1 — `[0x537F14]` or `[0x537F08]`; 0x498442..0x498452 —
  // `[0x537F18]` or `[0x537F0C]`. And neither side's count answers for the other's.
  for (const where of ['sites', 'found'] as const) {
    const foe = { ...noTally(), [where]: { foes: 1, own: 0 } }
    const own = { ...noTally(), [where]: { foes: 0, own: 1 } }
    expect(sargeAfterTurn(foe, 1, new Map())?.section, where).toBe(SARGE_WON)
    expect(sargeAfterTurn(own, 1, new Map()), where).toBe(null)
    expect(sargeAfterTurn(own, -1, new Map())?.section, where).toBe(SARGE_LOST)
    expect(sargeAfterTurn(foe, -1, new Map()), where).toBe(null)
  }
})

test('he praises a kill only from IN FRONT, and rotates his eight', { tag: '@nodata' }, () => {
  const counters = new Map<number, number>()

  // A kill while ahead: well done, and the first line of section 2.
  expect(sargeAfterTurn(kills(1), 1, counters)).toEqual({
    section: SARGE_WON,
    line: 1
  })
  // …and the NEXT one is the next line, in order rather than at random
  // (0x498402 steps the byte after the call).
  expect(sargeAfterTurn(kills(2), 1, counters)?.line).toBe(2)
  for (let i = 3; i <= SARGE_LINES; i++) {
    expect(sargeAfterTurn(kills(1), 1, counters)?.line).toBe(i)
  }
  // Past the eighth it comes round to the first.
  expect(sargeAfterTurn(kills(1), 1, counters)?.line).toBe(1)

  // **A KILL FROM BEHIND IS MET WITH SILENCE**, and that is the arm rather than
  // a taste: 0x4983CD tests the health value BEFORE it looks at the tally.
  expect(sargeAfterTurn(kills(3), -1, counters)).toBe(null)
  expect(sargeAfterTurn(kills(3), 0, counters)).toBe(null)
  // …and so is a quiet turn from in front.
  expect(sargeAfterTurn(noTally(), 1, counters)).toBe(null)
})

test('…and commiserates a loss only from BEHIND', { tag: '@nodata' }, () => {
  const counters = new Map<number, number>()
  expect(sargeAfterTurn(LOSS, -1, counters)).toEqual({
    section: SARGE_LOST,
    line: 1
  })
  expect(sargeAfterTurn(LOSS, 1, counters)).toBe(null)
  // The two sections count SEPARATELY — one byte each in the exe.
  expect(sargeAfterTurn(LOSS, -1, counters)?.line).toBe(2)
  expect(sargeAfterTurn(kills(1), 1, counters)?.line).toBe(1)
})

/** The player's own turn in a one-player battle, the enemy at two pigs with
 * three gone. */
const goaded = (over: Partial<TurnStartField> = {}): TurnStartField => ({
  ours: true,
  players: 1,
  training: false,
  computer: { standing: 2, gone: 3 },
  ...over
})

test('…and he GOADS you at the top of YOUR OWN turn', { tag: '@nodata' }, () => {
  const always = (): number => 0
  // exe: turns/sarge-turn-start.md, 0x4981CC and 0x498241 — ahead is section 3,
  // behind section 1; the file is one higher (0x43B920).
  expect(sargeAtTurnStart(goaded(), 0, 1, always, new Map())).toEqual({ section: SARGE_AHEAD, line: 1 })
  expect(sargeAtTurnStart(goaded(), 3, -1, always, new Map())).toEqual({ section: SARGE_BEHIND, line: 1 })
  expect(sargeFile(SARGE_AHEAD, 1)).toBe('Speech/Sku1/Sarge/SGEN0401.wav')
  expect(sargeFile(SARGE_BEHIND, 1)).toBe('Speech/Sku1/Sarge/SGEN0201.wav')

  // exe: 0x498174 and 0x498201 — between (0) and level (2) are neither, and
  // nothing is rolled.
  const never = (): number => {
    throw new Error('a goad outside its gate touches no roll')
  }
  expect(sargeAtTurnStart(goaded(), 3, 0, never, new Map())).toBe(null)
  expect(sargeAtTurnStart(goaded(), 3, 2, never, new Map())).toBe(null)

  // exe: 0x4981A0 — two on the map with nobody gone is not enough. The other
  // counts are walked through the battle in unit/sargeGoad.spec.ts.
  expect(sargeAtTurnStart(goaded({ computer: { standing: 2, gone: 0 } }), 0, 1, never, new Map())).toBe(null)
  expect(sargeAtTurnStart(goaded({ computer: { standing: 2, gone: 1 } }), 0, 1, always, new Map())?.section).toBe(
    SARGE_AHEAD
  )

  // exe: 0x4981AE — `rand() & 3`, spoken on nought: a quarter.
  expect(sargeAtTurnStart(goaded(), 0, 1, () => 1 / SARGE_GOAD_ODDS, new Map())).toBe(null)
})

/** The player's own turn in a one-player battle, the enemy down to its last
 * pig with one gone, a medal command live and a PROPOINT on the map. */
const hinted = (over: Partial<HintField> = {}): HintField => ({
  ours: true,
  players: 1,
  training: false,
  computer: { standing: 1, gone: 4 },
  medalCommand: true,
  point: true,
  ...over
})

test('the two HINTS: files 11 and 12, each the first time once a battle', { tag: '@nodata' }, () => {
  // exe: turns/sarge-turn-start.md, 0x4980E2 and 0x498114 — sections 10 and
  // 11, files 11 and 12.
  expect(sargeFile(SARGE_LYING_ABOUT, 1)).toBe('Speech/Sku1/Sarge/SGEN1101.wav')
  expect(sargeFile(SARGE_PROMOTION, 8)).toBe('Speech/Sku1/Sarge/SGEN1208.wav')

  const latches = noHints()
  const draws: number[] = []
  const roll = (): number => {
    draws.push(0.5)
    return 0.5
  }
  // exe: 0x4980C3..0x4980ED — the medal command first, with no odds: only the
  // line is rolled, from 1..8 inside the builder (0x4980DC, 0x43B8EE).
  expect(sargeHint(hinted(), latches, roll)).toEqual({ section: SARGE_LYING_ABOUT, line: 5 })
  expect(draws.length).toBe(1)
  expect(latches).toEqual({ lyingAbout: true, promotion: false })
  // exe: 0x4980F5..0x498120 — file 11 latched, the PROPOINT's file 12 is next.
  expect(sargeHint(hinted(), latches, roll)).toEqual({ section: SARGE_PROMOTION, line: 5 })
  expect(latches).toEqual({ lyingAbout: true, promotion: true })
  // exe: 0x498129..0x498130 — both latched: one turn in four, and a roll of a
  // half is not one of them. Back to the goad.
  draws.length = 0
  expect(sargeHint(hinted(), latches, roll)).toBe(null)
  expect(draws.length).toBe(1)
})

test('…and after its first time a hint comes back one turn in FOUR', { tag: '@nodata' }, () => {
  const latches = { lyingAbout: true, promotion: true }
  const lucky = (): number => 0
  // exe: 0x498132..0x498141 — the repeat says file 11 while its flag holds…
  expect(sargeHint(hinted(), latches, lucky)).toEqual({ section: SARGE_LYING_ABOUT, line: 1 })
  // exe: 0x498143..0x498152 — …else file 12 while its own does…
  expect(sargeHint(hinted({ medalCommand: false }), latches, lucky)).toEqual({ section: SARGE_PROMOTION, line: 1 })
  // exe: 0x498148 — …and neither up is nothing, the roll spent all the same.
  let draws = 0
  const counted = (): number => {
    draws++
    return 0
  }
  expect(sargeHint(hinted({ medalCommand: false, point: false }), latches, counted)).toBe(null)
  expect(draws).toBe(1)
  // exe: 0x49812E — `rand() & 3`, spoken on nought: a quarter.
  expect(sargeHint(hinted(), latches, () => 1 / SARGE_HINT_ODDS)).toBe(null)
  // A first time still owed beats the repeat: file 12 not yet said is said,
  // whatever the roll (0x4980F5 is ahead of 0x498129).
  expect(sargeHint(hinted({ medalCommand: false }), { lyingAbout: true, promotion: false }, () => 0.99)).toEqual({
    section: SARGE_PROMOTION,
    line: 8
  })
})

test('…and only under the gates of its arm', { tag: '@nodata' }, () => {
  const never = (): number => {
    throw new Error('a hint outside its gate touches no roll')
  }
  // exe: 0x498009 — the acting side's kind must be 0, the human at this
  // machine (army/team-kind.md): never over the computer's turn.
  expect(sargeHint(hinted({ ours: false }), noHints(), never)).toBe(null)
  // exe: 0x497FF6 — more than one player is another arm.
  expect(sargeHint(hinted({ players: 2 }), noHints(), never)).toBe(null)
  // exe: 0x497F96 — `[game+0x329]`, the training ground.
  expect(sargeHint(hinted({ training: true }), noHints(), never)).toBe(null)
  // exe: 0x498036 — no computer side at all.
  expect(sargeHint(hinted({ computer: null }), noHints(), never)).toBe(null)
  // exe: 0x498043 — the computer's first side down to exactly ONE on the map…
  expect(sargeHint(hinted({ computer: { standing: 2, gone: 3 } }), noHints(), never)).toBe(null)
  // exe: 0x498053 — …with at least one gone.
  expect(sargeHint(hinted({ computer: { standing: 1, gone: 0 } }), noHints(), never)).toBe(null)
  // Neither a medal command nor a PROPOINT: no first time, only the roll.
  const latches = noHints()
  expect(sargeHint(hinted({ medalCommand: false, point: false }), latches, () => 0)).toBe(null)
  expect(latches).toEqual(noHints())
})
