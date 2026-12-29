// WHAT ONE FRAME OF THE ACTING MACHINE HANDS THE OTHERS: the remake's record
// (docs/netplay.md § The battle).
//
// The exe's record is the acting side's input word, its analogue dword and the
// battle clock, which the other machines feed through their own controls
// (`frontend/network-messages.md` § Type 4, in the disasm repo). The remake
// records one step further on: what the acting machine's controls DID to the
// battle that frame — every call its poll made (renderer/src/input/battleInput.ts)
// — with the three things the rules read off its sound, and how many steps the
// frame then ran. Replayed in that order over the same battle, they give the
// same battle, however the controls on either machine decided them.
//
// Pure: data that crosses the wire as JSON.

import type { ActionPress } from '../battle/actionKey'
import type { BattleEvent } from '../events'
import type { Intent } from '../controls'
import type { Slot } from '../inventory'
import type { SelectionInput } from '../selectPig'
import type { StickBytes } from '../stick'

/** The kinds of call a poll makes. */
export enum Command {
  Intent = 'intent',
  Pairs = 'pairs',
  Stick = 'stick',
  Aim = 'aim',
  Sighting = 'sighting',
  Firing = 'firing',
  SkillMenu = 'skillMenu',
  BeginTurn = 'beginTurn',
  LeaveMission = 'leaveMission',
  CutMissedTurn = 'cutMissedTurn',
  CutHurtWatch = 'cutHurtWatch',
  SelectPass = 'selectPass',
  Action = 'action',
  Jump = 'jump',
  CutCanopies = 'cutCanopies',
  DrawAgain = 'drawAgain',
  /** The skill taken in hand (`Pig.holding`). */
  Hold = 'hold',
  /** Something a control announced on the battle's bus. */
  Announce = 'announce',
  /** The skill menu opened on, or shut over, what the pig can choose. */
  MenuToggle = 'menuToggle',
  MenuMove = 'menuMove',
  MenuClose = 'menuClose'
}

/** One call, with what it was called with. */
export type BattleCommand =
  | { c: Command.Intent; walk: Intent['walk']; turn: Intent['turn']; walkKeys: Intent['walkKeys'] }
  | { c: Command.Pairs; pairs: Intent['pairs'] }
  | { c: Command.Stick; bytes: StickBytes }
  | { c: Command.Aim; direction: number }
  | { c: Command.Sighting; held: boolean }
  | { c: Command.Firing; held: boolean; pressed: boolean }
  | { c: Command.SkillMenu; up: boolean }
  | { c: Command.BeginTurn }
  | { c: Command.LeaveMission }
  | { c: Command.CutMissedTurn }
  | { c: Command.CutHurtWatch }
  | { c: Command.SelectPass; input: SelectionInput }
  | { c: Command.Action; press: ActionPress }
  | { c: Command.Jump }
  | { c: Command.CutCanopies }
  | { c: Command.DrawAgain }
  | { c: Command.Hold; skill: number | null }
  | { c: Command.Announce; event: BattleEvent }
  | { c: Command.MenuToggle; carrying: Slot[] }
  | { c: Command.MenuMove; dx: number; dy: number }
  | { c: Command.MenuClose }

/** What the rules read off the acting machine's sound that frame
 * (lib/game/battle.ts, `setSpeaking`, `setSargeSpeaking`, `setSpeechOn`). */
export interface SoundFlags {
  speaking: boolean
  sargeSpeaking: boolean
  speechOn: boolean
}

/** One frame of the acting machine's battle. */
export interface FrameRecord {
  commands: BattleCommand[]
  sound: SoundFlags
  /** The steps the frame ran after them (lib/game/engine.ts, `STEP_SECONDS`). */
  steps: number
}
