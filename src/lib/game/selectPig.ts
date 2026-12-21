// SELECT PIG — the custom game's option under which a side picks which of its
// pigs plays each turn: mode 5, PIG SELECTION, the cursor over the side's pigs
// and what moves it, what takes the pig, and the clock that takes it anyway.
//
// `[game+0x321]` is the option in the battle: zeroed by the game record's
// constructor (0x48F050) and set only by the battle setup's arm for more than
// one side, from the FIELD CONDITIONS row's byte (0x43093A..0x430943;
// `frontend/custom-level-options.md` § SELECT PIG in the disasm repo). With it
// set (`turns/notes.md` § The cursor):
//
// - `Game::NextTurn` keeps the side's last pig and moves the cursor only off a
//   pig that is dead or cannot act (0x48F870..0x48F8BB, `nextAble` below), and
//   `NextPlayer` seats the head of a side whose cursor is still empty
//   (0x49662A..0x49664F);
// - the new turn goes to mode 5 instead of NORMAL once START OF TURN is over
//   (0x48FE4B..0x48FE61);
// - in mode 5 (0x4913B1..0x49152D) and its input (0x492660..0x492812) ANGLE
//   DOWN and ANGLE UP move the cursor back and on (`pigBefore`, `pigAfter`),
//   a walk key held, the stick past 64 or a fresh FIRE take the cursor's pig,
//   and the turn's elapsed time past 998 hundredths takes it too
//   (`selectionPass` below).
//
// Pure, like the rest of lib/game. The battle's beat is
// lib/game/battle/selection.ts.

import type { Pig } from './game'
import type { StickBytes } from './stick'

/**
 * How long mode 5 waits before it takes the cursor's pig itself: `[game+0x48C]`,
 * 0x3E6 = 998 hundredths (the constructor's block at 0x48F1C0,
 * `turns/notes.md` § The start-of-turn timeout), against the turn's elapsed
 * time `[game+0x4CC]` (`cmp ecx, eax` / `jg` at 0x4913F3). The turn clock runs
 * in mode 5 — it holds only in modes 0..4, 8 and 9 (`turns/clock-hold.md`) —
 * so the selection is paid out of the turn.
 */
export const SELECTION_SECONDS = 998 / 100

/**
 * How often a cursor resting on a pig that cannot act is moved off it: past
 * 0xC8 hundredths since `[game+0x4C8]` (0x49145B), stamped again by every move
 * of the cursor (0x4926CF, 0x49271E) and by the move itself (0x491463).
 */
export const PASS_SECONDS = 0xc8 / 100

/** The stick's pick: a byte past 0x40 either way, X or −Y
 * (0x492746..0x49275C; `frontend/analog-input.md`). */
export const STICK_PICK = 0x40

/** A pig the cursor may rest on: `Team::NextPig`'s and `Team::PrevPig`'s test
 * (0x4993CB..0x4993ED, 0x499342..0x499359), neither dead nor off the field —
 * the remake's `Game` asks it the same way of its turn order. */
export type Standing = (pig: Pig) => boolean

/**
 * The pig BEFORE the cursor, round the head to the tail, past every pig that
 * is not standing — `Team::PrevPig` 0x499300, which ANGLE DOWN steps by
 * (0x4926A3). A frozen pig is not passed over: the cursor may rest on it, and
 * mode 5 moves it off after `PASS_SECONDS` or when the pig is taken.
 * `cursor` −1 is an empty cursor, which starts from the first standing pig
 * (0x499317, `FirstAlive` 0x4992D0). Answers −1 for a side with nobody
 * standing.
 */
export function pigBefore(side: readonly Pig[], cursor: number, standing: Standing): number {
  return walk(side, cursor, -1, standing)
}

/**
 * The pig AFTER the cursor, round the tail to the head, past every pig that is
 * not standing — `Team::NextPig` 0x499370, which ANGLE UP steps by
 * (0x4926F2). The same pass over a frozen pig as `pigBefore`.
 */
export function pigAfter(side: readonly Pig[], cursor: number, standing: Standing): number {
  return walk(side, cursor, 1, standing)
}

/**
 * The next pig after the cursor that CAN ACT, round the tail to the head —
 * 0x499400, which skips the dead (state 8, 0x49945D) and every pig
 * `Pig::CanTakeTurn` refuses (0x499468: frozen, or off the field). It is how
 * the cursor leaves a pig that cannot play: `NextTurn` under the option
 * (0x48F8AA), mode 5's dead cursor (0x491414), its two-second pass
 * (0x49146F), the time running out on one (0x4914B3) and a pick of one
 * (0x49278C). −1 for a side nobody of which can act, which `NextTurn` never
 * hands a turn under the option (0x499120 at 0x48F830 sends it to mode 3).
 */
export function nextAble(side: readonly Pig[], cursor: number, able: Standing): number {
  return walk(side, cursor, 1, able)
}

/** One way round the side from `cursor`, the first pig that passes `ok`. */
function walk(side: readonly Pig[], cursor: number, by: 1 | -1, ok: Standing): number {
  const count = side.length
  if (count === 0) return -1
  // An empty cursor starts from the first standing pig (0x4992D0) and the
  // walk goes on from it.
  const from = cursor >= 0 ? cursor : side.findIndex((pig) => ok(pig))
  if (from < 0) return -1
  for (let step = 1; step <= count; step++) {
    const at = (((from + by * step) % count) + count) % count
    if (ok(side[at])) return at
  }
  return -1
}

/** One pass of the side's input in mode 5, as 0x492660 reads it: this pass's
 * word against last pass's, and the stick's bytes. */
export interface SelectionInput {
  /** AIM // LOOK held (bit 0x100, or 0x1000): the camera input and nothing
   * else of mode 5 that pass (0x492684 → 0x49280C). */
  look: boolean
  /** ANGLE DOWN went down this pass (bit 0x400 fresh, 0x49268D..0x49269B). */
  before: boolean
  /** ANGLE UP went down this pass (bit 0x800 fresh, 0x4926D5..0x4926EA). */
  after: boolean
  /** Any of the four walk keys held, fresh or not (`test dl, 0xF`,
   * 0x492741). */
  walkKeys: boolean
  /** The stick's bytes (0x492724..0x49273F). */
  stick: StickBytes
  /** FIRE went down this pass (bit 0x20 fresh, 0x49275E..0x49276E). */
  fire: boolean
}

/** What a pass does: the cursor's moves in the order they are made, and
 * whether the cursor's pig is then taken. */
export interface SelectionPass {
  moves: (-1 | 1)[]
  pick: boolean
}

/**
 * What one pass of mode 5's input does (0x492660..0x492812). AIM held is the
 * camera and nothing else. Otherwise ANGLE DOWN steps the cursor back and
 * then ANGLE UP on (both in one pass when both went down), and the pig the
 * cursor is then on is taken by a walk key held, the stick past `STICK_PICK`
 * on X or −Y, or a fresh FIRE. The pause bit, tested ahead of all of it
 * (0x492663..0x49267D), is the pause's own and not here.
 */
export function selectionPass(input: SelectionInput): SelectionPass {
  if (input.look) return { moves: [], pick: false }
  const moves: (-1 | 1)[] = []
  if (input.before) moves.push(-1)
  if (input.after) moves.push(1)
  const [x, y] = input.stick
  const stickPast = x > STICK_PICK || x < -STICK_PICK || -y > STICK_PICK || -y < -STICK_PICK
  return { moves, pick: input.walkKeys || stickPast || input.fire }
}

/** PIG SELECTION while it stands: how long since the cursor last moved
 * (`[game+0x4C8]`'s stamp, `PASS_SECONDS`), and the side's last input pass,
 * read by the mode's next step. */
export interface Selection {
  sincePass: number
  input: SelectionInput | null
}

/** A turn going into PIG SELECTION (0x48FE61). */
export const openSelection = (): Selection => ({ sincePass: 0, input: null })
