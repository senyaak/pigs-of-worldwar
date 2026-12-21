// PHASE 002 (domain) — SELECT PIG, the pure half: the FIELD CONDITIONS row and
// what the battle makes of it, the cursor's three walks over a side's pigs,
// and what one pass of PIG SELECTION's input does (lib/game/selectPigOption.ts,
// lib/game/selectPig.ts).
//
// The source is `turns/notes.md` § The cursor and
// `frontend/custom-level-options.md` § SELECT PIG in the disasm repo, with the
// routines re-read whole: 0x499300, 0x499370, 0x499400 and 0x492660..0x492812.
// The battle's half is unit/selectPigTurn.spec.ts.

import { test, expect } from '@playwright/test'

import { Game, NO_CURSOR } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import {
  PASS_SECONDS,
  SELECTION_SECONDS,
  STICK_PICK,
  nextAble,
  pigAfter,
  pigBefore,
  selectionPass
} from '../src/lib/game/selectPig'
import type { SelectionInput } from '../src/lib/game/selectPig'
import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import { SelectPigRow, selectPigInBattle } from '../src/lib/game/selectPigOption'
import { STILL_STICK } from '../src/lib/game/stick'

/** Five pigs by name; `down` lie dead, `cold` are frozen. */
const side = (down: number[] = [], cold: number[] = []) => {
  const pigs = [0, 1, 2, 3, 4].map((at) => ({ id: at, name: `p${at}` }) as unknown as Pig)
  return {
    pigs,
    standing: (pig: Pig): boolean => !down.includes(pig.id),
    able: (pig: Pig): boolean => !down.includes(pig.id) && !cold.includes(pig.id)
  }
}

const QUIET: SelectionInput = {
  look: false,
  before: false,
  after: false,
  walkKeys: false,
  stick: STILL_STICK,
  fire: false
}

test('R2: the row is OFF from the start, and the battle has the option only for more than one side', { tag: '@nodata' }, () => {
  // exe: frontend/custom-level-options.md, 0x41AAC1 — the program's start
  // writes 0 into the row's byte `[0x52077E]`; 306 OFF and 307 ON are its two
  // states (0x429BDF).
  expect(FIRST_FIELD_STATES[FieldRow.SelectPig]).toBe(SelectPigRow.Off)
  expect([SelectPigRow.Off, SelectPigRow.On]).toEqual([0, 1])
  // exe: 0x48F050 zeroes `[game+0x321]`; 0x430862 `cmp [0x5206f0],1` / `jle`
  // skips the copy 0x43093A..0x430943 for a game of one side.
  expect(selectPigInBattle(SelectPigRow.On, 1)).toBe(false)
  expect(selectPigInBattle(SelectPigRow.Off, 2)).toBe(false)
  expect(selectPigInBattle(SelectPigRow.On, 2)).toBe(true)
  expect(selectPigInBattle(SelectPigRow.On, 4)).toBe(true)
})

test('R1: ANGLE DOWN steps back round the head to the tail, ANGLE UP on round the tail to the head, past the dead', { tag: '@nodata' }, () => {
  const { pigs, standing } = side([1, 4])
  // exe: 0x499300 `Team::PrevPig` — the node before the cursor, the tail
  // after the head, past state 8.
  expect(pigBefore(pigs, 2, standing)).toBe(0)
  expect(pigBefore(pigs, 0, standing)).toBe(3)
  // exe: 0x499370 `Team::NextPig` — the node after, the head after the tail.
  expect(pigAfter(pigs, 0, standing)).toBe(2)
  expect(pigAfter(pigs, 3, standing)).toBe(0)
  // exe: 0x499317 — an empty cursor starts from `FirstAlive` 0x4992D0.
  expect(pigAfter(pigs, NO_CURSOR, standing)).toBe(2)
  // A side with one pig standing comes round to it; nobody standing, nothing.
  expect(pigAfter(pigs, 0, (pig) => pig.id === 0)).toBe(0)
  expect(pigBefore(pigs, 0, () => false)).toBe(-1)
})

test('R3: the cursor may rest on a frozen pig, and the move off one that cannot act passes it', { tag: '@nodata' }, () => {
  const { pigs, standing, able } = side([4], [1, 2])
  // exe: 0x499370 rejects state 8 only (0x4993CB..0x4993ED): a frozen pig is
  // a place for the cursor.
  expect(pigAfter(pigs, 0, standing)).toBe(1)
  // exe: 0x499400 — past state 8 and every pig `Pig::CanTakeTurn` refuses
  // (0x499468), the frozen bit among them (0x46A7C0).
  expect(nextAble(pigs, 0, able)).toBe(3)
  expect(nextAble(pigs, 3, able)).toBe(0)
  expect(nextAble(pigs, 0, () => false)).toBe(-1)
})

test('R1: one pass of the input — AIM held is the camera alone, the ANGLE keys move, a walk key, the stick or FIRE takes', { tag: '@nodata' }, () => {
  // exe: 0x492684 — bit 0x100 or 0x1000 held goes to the camera input and
  // returns (0x49280C): no move and no pick that pass.
  expect(selectionPass({ ...QUIET, look: true, before: true, fire: true })).toEqual({ moves: [], pick: false })
  // exe: 0x49268D..0x4926C4 ANGLE DOWN (0x400 fresh) then 0x4926D5..0x49271E
  // ANGLE UP (0x800 fresh), both in one pass when both went down.
  expect(selectionPass({ ...QUIET, before: true })).toEqual({ moves: [-1], pick: false })
  expect(selectionPass({ ...QUIET, after: true })).toEqual({ moves: [1], pick: false })
  expect(selectionPass({ ...QUIET, before: true, after: true })).toEqual({ moves: [-1, 1], pick: false })
  // exe: 0x492741 `test dl, 0xF` — a walk key held takes the pig.
  expect(selectionPass({ ...QUIET, walkKeys: true }).pick).toBe(true)
  // exe: 0x49275E..0x49276E — a fresh FIRE takes it, after the moves.
  expect(selectionPass({ ...QUIET, after: true, fire: true })).toEqual({ moves: [1], pick: true })
  // exe: 0x492746..0x49275C — the stick's X or −Y byte past 0x40 either way.
  expect(STICK_PICK).toBe(0x40)
  expect(selectionPass({ ...QUIET, stick: [0x40, 0, 0, 0] }).pick).toBe(false)
  expect(selectionPass({ ...QUIET, stick: [0x41, 0, 0, 0] }).pick).toBe(true)
  expect(selectionPass({ ...QUIET, stick: [-0x41, 0, 0, 0] }).pick).toBe(true)
  expect(selectionPass({ ...QUIET, stick: [0, -0x41, 0, 0] }).pick).toBe(true)
  expect(selectionPass({ ...QUIET, stick: [0, 0x41, 0, 0] }).pick).toBe(true)
  expect(selectionPass(QUIET)).toEqual({ moves: [], pick: false })
})

test('R1: the mode takes the pig itself past 998 hundredths of the turn, and moves off one that cannot act every 200', { tag: '@nodata' }, () => {
  // exe: turns/notes.md § The start-of-turn timeout — `[game+0x48C]` = 0x3E6
  // against the turn's elapsed time, `jg` at 0x4913F3.
  expect(SELECTION_SECONDS).toBe(9.98)
  // exe: 0x49145B `cmp eax, 0xc8` against the stamp `[game+0x4C8]`.
  expect(PASS_SECONDS).toBe(2)
})

const twoSides = (selectPig: boolean): Game =>
  new Game(
    {
      players: [
        { name: 'A', pigNames: ['a0', 'a1', 'a2'] },
        { name: 'B', pigNames: ['b0', 'b1', 'b2'] }
      ],
      spawns: [0, 1, 2, 3, 4, 5].map((at) => ({ x: at * 1000, z: 0, heading: 0 })),
      selectPig
    },
    2
  )

test('R1: under the option a side never seated is handed its HEAD, and a side keeps the pig its last turn played', { tag: '@nodata' }, () => {
  const game = twoSides(true)
  expect(game.selectPig).toBe(true)
  game.endTurn()
  // exe: 0x49662A..0x49664F — `NextPlayer` under the option seats a side
  // whose cursor is empty on `[[team+8]]`, the head (0x498FA0).
  expect(game.currentPig.name).toBe('b0')
  game.seatPig(2)
  game.endTurn()
  // exe: 0x48F86E → 0x48F870 — the option's arm of `NextTurn` calls no
  // `NextPig`: side A's cursor is where its first turn left it.
  expect(game.currentPig.name).toBe('a0')
  game.endTurn()
  expect(game.currentPig.name).toBe('b2')
})

test('R1 (UNCHANGED): without the option the turns go in the usual order', { tag: '@nodata' }, () => {
  const game = twoSides(false)
  expect(game.selectPig).toBe(false)
  game.endTurn()
  // exe: 0x48F8C0 — the ordinary arm steps the ending side on (`NextPig`),
  // and an unseated side starts after its first standing pig.
  expect(game.currentPig.name).toBe('b1')
  game.endTurn()
  expect(game.currentPig.name).toBe('a1')
})
