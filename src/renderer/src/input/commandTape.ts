// WHAT THE BATTLE'S CONTROLS DID, KEPT AND PLAYED AGAIN: the remake's record of
// one frame of a network battle (lib/game/network/frameRecord.ts).
//
// The acting machine's poll (input/battleInput.ts) drives the battle through
// the battle itself, the skill menu, the bus and the hand. Here each of those
// is given to the poll with every call it makes written down as well; on
// every other machine the calls are made again, in order, on the same battle.

import { Command } from '../../../lib/game/network/frameRecord'
import type { BattleCommand } from '../../../lib/game/network/frameRecord'
import type { Battle } from '../../../lib/game/battle'
import type { Emit } from '../../../lib/game/events'
import type { SkillMenu } from '../ui/skillMenu'

/** The calls of the frame so far. */
export interface CommandTape {
  put(command: BattleCommand): void
  /** The calls since the last take, and the tape empty again. */
  take(): BattleCommand[]
}

export function createCommandTape(): CommandTape {
  let commands: BattleCommand[] = []
  return {
    put(command) {
      commands.push(command)
    },
    take() {
      const taken = commands
      commands = []
      return taken
    }
  }
}

/** The battle as the poll sees it: every call that drives it written on the
 * tape while it is made. */
export const tapedBattle = (battle: Battle, tape: CommandTape): Battle => ({
  ...battle,
  setIntent(walk, turn, walkKeys) {
    tape.put({ c: Command.Intent, walk, turn, walkKeys })
    battle.setIntent(walk, turn, walkKeys)
  },
  setPairs(pairs) {
    tape.put({ c: Command.Pairs, pairs })
    battle.setPairs(pairs)
  },
  setStick(bytes) {
    tape.put({ c: Command.Stick, bytes })
    battle.setStick(bytes)
  },
  setAim(direction) {
    tape.put({ c: Command.Aim, direction })
    battle.setAim(direction)
  },
  setSighting(held) {
    tape.put({ c: Command.Sighting, held })
    battle.setSighting(held)
  },
  setFiring(held, pressed) {
    tape.put({ c: Command.Firing, held, pressed })
    battle.setFiring(held, pressed)
  },
  setSkillMenu(up) {
    tape.put({ c: Command.SkillMenu, up })
    battle.setSkillMenu(up)
  },
  beginTurn() {
    tape.put({ c: Command.BeginTurn })
    battle.beginTurn()
  },
  leaveMission() {
    tape.put({ c: Command.LeaveMission })
    battle.leaveMission()
  },
  cutMissedTurn() {
    tape.put({ c: Command.CutMissedTurn })
    battle.cutMissedTurn()
  },
  cutHurtWatch() {
    tape.put({ c: Command.CutHurtWatch })
    battle.cutHurtWatch()
  },
  selectPass(input) {
    tape.put({ c: Command.SelectPass, input })
    battle.selectPass(input)
  },
  action(press) {
    tape.put({ c: Command.Action, press })
    battle.action(press)
  },
  jump() {
    tape.put({ c: Command.Jump })
    battle.jump()
  },
  cutCanopies() {
    tape.put({ c: Command.CutCanopies })
    battle.cutCanopies()
  },
  drawAgain() {
    tape.put({ c: Command.DrawAgain })
    battle.drawAgain()
  }
})

/** A call written on the tape, when there is one: none outside a network
 * battle's own turns. */
const note = (tape: () => CommandTape | null, command: BattleCommand): void => {
  const on = tape()
  if (on !== null) on.put(command)
}

/** The skill menu as the poll sees it, its changes written on the tape while
 * there is one. */
export const tapedSkills = (skills: SkillMenu, tape: () => CommandTape | null): SkillMenu => ({
  ...skills,
  open: () => skills.open(),
  chosen: () => skills.chosen(),
  selectable: () => skills.selectable(),
  cursorMoves: () => skills.cursorMoves(),
  toggle(carrying) {
    note(tape, { c: Command.MenuToggle, carrying })
    return skills.toggle(carrying)
  },
  move(dx, dy) {
    note(tape, { c: Command.MenuMove, dx, dy })
    skills.move(dx, dy)
  },
  close() {
    note(tape, { c: Command.MenuClose })
    skills.close()
  }
})

/** Where a played tape's calls land. */
export interface TapeTarget {
  battle: Battle
  skills: SkillMenu
  emit: Emit
  hold(skill: number | null): void
}

/** A frame's calls made again, in order (on a machine whose turn it is not). */
export function playCommands(commands: readonly BattleCommand[], { battle, skills, emit, hold }: TapeTarget): void {
  for (const one of commands) {
    switch (one.c) {
      case Command.Intent:
        battle.setIntent(one.walk, one.turn, one.walkKeys)
        break
      case Command.Pairs:
        battle.setPairs(one.pairs)
        break
      case Command.Stick:
        battle.setStick(one.bytes)
        break
      case Command.Aim:
        battle.setAim(one.direction)
        break
      case Command.Sighting:
        battle.setSighting(one.held)
        break
      case Command.Firing:
        battle.setFiring(one.held, one.pressed)
        break
      case Command.SkillMenu:
        battle.setSkillMenu(one.up)
        break
      case Command.BeginTurn:
        battle.beginTurn()
        break
      case Command.LeaveMission:
        battle.leaveMission()
        break
      case Command.CutMissedTurn:
        battle.cutMissedTurn()
        break
      case Command.CutHurtWatch:
        battle.cutHurtWatch()
        break
      case Command.SelectPass:
        battle.selectPass(one.input)
        break
      case Command.Action:
        battle.action(one.press)
        break
      case Command.Jump:
        battle.jump()
        break
      case Command.CutCanopies:
        battle.cutCanopies()
        break
      case Command.DrawAgain:
        battle.drawAgain()
        break
      case Command.Hold:
        hold(one.skill)
        break
      case Command.Announce:
        emit(one.event)
        break
      case Command.MenuToggle:
        skills.toggle(one.carrying)
        break
      case Command.MenuMove:
        skills.move(one.dx, one.dy)
        break
      case Command.MenuClose:
        skills.close()
        break
    }
  }
}
