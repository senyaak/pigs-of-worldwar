// A NETWORK BATTLE'S LINK to the other machines: the start's wait, this
// machine's turns recorded and sent, the others' played here, the waits on a
// slow link, and who leaves (`frontend/network-battle-sync.md`, in the disasm
// repo; docs/facts/network-battle.md).
//
// Each frame it says which of five things the battle is doing:
//
// - WAITING at the start, held whole until every other machine has said HERE,
//   and given up after 61 seconds (lib/game/network/startWait.ts);
// - this machine's own turn, LOCAL: the controls drive the battle and every
//   call they make is put on a tape, sent as one record a frame with the sound
//   flags and the steps it ran (lib/game/network/records.ts), the held
//   records flushed when the turn leaves;
// - another machine's turn, REMOTE: its records played here in order, as many
//   as have come; with none, the frame held, the leavers handled past 5
//   seconds and the acting side taken as departed past 15
//   (lib/game/network/stall.ts);
// - FREE, the acting side departed and the turn ended (`[game+0x541]`): the
//   steps run on this machine's clock with nobody's controls until the turn
//   passes;
// - OVER, the END OF GAME beat: each machine on its own.
//
// And it holds the battle's chat line, which is this machine's alone: nothing
// of it is taped, sent or read by the rules (lib/game/network/battleLine.ts).

import { Acting, flushRecords, putRecord } from '../../../../lib/game/network/records'
import type { RecordBlock } from '../../../../lib/game/network/records'
import { SHUT, battleLineShown, pageUp, typeBattleLine } from '../../../../lib/game/network/battleLine'
import type { BattleLine } from '../../../../lib/game/network/battleLine'
import { createNetBattle, heardHere, heardLeft, heardRecords, leavePortOf } from '../../../../lib/game/network/netBattle'
import type { LeavePort } from '../../../../lib/game/network/netBattle'
import { ringEmpty, ringTake } from '../../../../lib/game/network/ring'
import { startGivenUp } from '../../../../lib/game/network/startWait'
import type { Millis, Position } from '../../../../lib/game/network/startWait'
import { StallStep, freshStall, stallStep } from '../../../../lib/game/network/stall'
import type { Stall } from '../../../../lib/game/network/stall'
import type { FrameRecord } from '../../../../lib/game/network/frameRecord'
import { SaidKind } from '../../../../lib/game/network/wire'
import type { Battle } from '../../../../lib/game/battle'
import type { Game } from '../../../../lib/game/game'
import type { Patches } from '../../../../lib/game/patches'
import { createCommandTape, playCommands } from '../../input/commandTape'
import type { CommandTape, TapeTarget } from '../../input/commandTape'
import type { BattleSteps } from '../../three/battle'
import type { BattleChannel, BattleNews } from './session'

/** What the battle is doing this frame. */
export enum Role {
  Waiting,
  Local,
  Remote,
  Free,
  Over
}

export interface BattleLinkParts {
  channel: BattleChannel
  /** The battle and its game, while one is open. */
  battle(): Battle | null
  game(): Game | null
  /** Where another machine's calls land (input/commandTape.ts). */
  target(): TapeTarget | null
  /** Whether the battle is the view on screen: the start's wait counts from
   * the first frame it is. */
  up(): boolean
  /** `timeGetTime`, in milliseconds. */
  now(): Millis
  patches: Patches
  /** The start's wait ran out: the battle ends here (0x47F9D9). */
  gaveUp(): void
}

export interface BattleLink {
  /** This machine's place among the players, which is its side's
   * (`[net+0x2FC]`, 0x460D70). */
  readonly slot: Position
  /** What a departure reads of the network object, for the engine. */
  readonly network: LeavePort
  /** How each frame's steps are run (three/battle.ts). */
  readonly steps: BattleSteps
  /** Asked first every frame (three/scene.ts, `holds`): whether the frame is
   * held whole. */
  hold(): boolean
  /** …and what it answered last, for what draws over the battle. */
  holding(): boolean
  /** Whether this machine's controls drive the battle this frame. */
  drives(): boolean
  /** The tape this frame's calls go on, on this machine's own turns. */
  tape(): CommandTape | null
  role(): Role
  /** Page Up, pressed on a pass the controls do not drive
   * (input/battleInput.ts): the chat line opens, or shuts. */
  chatKey(): void
  /** A character typed into the chat line; a shut one takes none. */
  chatType(char: string): void
  /** The chat line as it is printed, or null while it is shut. */
  chatShown(): string | null
  /** The battle over here: LEFT said to the others (0x4614C0 at 0x47E494),
   * and nothing heard any more. */
  left(): void
}

export function createBattleLink(parts: BattleLinkParts): BattleLink {
  const { channel } = parts
  const net = createNetBattle<FrameRecord>(channel.ids, channel.own)
  const network = leavePortOf(net)
  const tape = createCommandTape()
  /** When the start's wait began: the first frame the battle was up. */
  let since: Millis | null = null
  /** The wait of a step with nothing to run on, or null while records come. */
  let stall: Stall | null = null
  let gaveUp = false
  let line: BattleLine = SHUT

  const actingSide = (): number => {
    const game = parts.game()
    return game === null ? -1 : game.players.indexOf(game.currentPlayer)
  }
  const ending = (): boolean => {
    const battle = parts.battle()
    return battle !== null && battle.situation().ending
  }
  const role = (): Role => {
    if (!net.start.everyoneIn) return Role.Waiting
    if (ending()) return Role.Over
    if (net.released) return Role.Free
    return actingSide() === net.own ? Role.Local : Role.Remote
  }
  /** Whom the receiver takes to be acting (0x461523..0x461533, 0x4615F8):
   * nobody without a game, a side of another machine, or this machine's. */
  const acting = (): Acting => {
    const side = actingSide()
    if (side < 0) return Acting.Nobody
    return side === net.own ? Acting.Other : Acting.Remote
  }
  const send = (block: RecordBlock<FrameRecord> | null): void => {
    if (block !== null) channel.say({ kind: SaidKind.Records, block })
  }

  const hear = (news: BattleNews): void => {
    if (news.kind === 'gone') {
      heardLeft(net, news.id, ending())
      return
    }
    const { from, said } = news
    if (said.kind === SaidKind.Here) heardHere(net, from)
    else if (said.kind === SaidKind.Left) heardLeft(net, from, ending())
    else if (said.kind === SaidKind.Records) {
      // More than fifteen missed: the acting side is taken as departed
      // (0x46155A, 0x4615DF).
      if (heardRecords(net, said.block, acting())) departActing()
    }
  }
  const departActing = (): void => {
    const battle = parts.battle()
    if (battle === null) return
    battle.depart(actingSide())
  }

  const stop = channel.listen(hear)
  // Type 2, at the battle driver's first pass (0x461490 at 0x47F974). The
  // remake's transport delivers it, so once is enough where the exe sends it
  // five times.
  channel.say({ kind: SaidKind.Here })

  /** Where a turn's steps stop: the turn passed on, or the game over. */
  const stopper = (): (() => boolean) => {
    const side = actingSide()
    return () => actingSide() !== side || ending()
  }

  /** The frame's steps, by what the battle is doing. */
  const runSteps: BattleSteps['run'] = (delta, work) => {
    const now = role()
    if (now === Role.Local) {
      const sound = work.sound()
      work.setSound(sound)
      const ran = work.update(delta, stopper())
      send(putRecord(net.sender, net.own, { commands: tape.take(), sound, steps: ran }))
      // The flush, when the turn that ends was this machine's (0x48F4C9).
      if (role() !== Role.Local) send(flushRecords(net.sender, parts.patches.flushSlot))
      return ran
    }
    if (now === Role.Remote) {
      const side = actingSide()
      const target = parts.target()
      let ran = 0
      while (target !== null && role() === Role.Remote && actingSide() === side) {
        const entry = ringTake(net.rings[side])
        if (entry === null) break
        playCommands(entry.commands, target)
        work.setSound(entry.sound)
        ran += work.advance(entry.steps, stopper())
      }
      return ran
    }
    if (now === Role.Free) {
      const free = (): boolean => role() !== Role.Free
      return work.update(delta, free)
    }
    if (now === Role.Over) {
      work.setSound(work.sound())
      return work.update(delta)
    }
    return 0
  }

  const steps: BattleSteps = {
    run(delta, work) {
      const ran = runSteps(delta, work)
      // The turn that starts is this machine's: the chat line shuts, and what
      // was typed goes with it (`Game::NextTurn`, 0x48FB88).
      if (role() === Role.Local) line = SHUT
      return ran
    }
  }

  /** One pass of the waits: the start's, and a step's with nothing to run on.
   * Answers whether the frame is held. */
  let held = false
  const waits = (): boolean => {
    if (gaveUp || !parts.up()) return false
    const now = parts.now()
    if (!net.start.everyoneIn) {
      if (since === null) since = now
      if (startGivenUp(since, now)) {
        gaveUp = true
        parts.gaveUp()
      }
      return true
    }
    if (role() !== Role.Remote) {
      stall = null
      return false
    }
    const side = actingSide()
    if (!ringEmpty(net.rings[side])) {
      stall = null
      return false
    }
    if (stall === null) stall = freshStall(now)
    const battle = parts.battle()
    const step = stallStep(stall, now)
    if (battle !== null && step === StallStep.Leavers) battle.handleLeavers()
    if (battle !== null && step === StallStep.Depart) battle.depart(side)
    // A departure that ended the turn lets the step go on (0x48CFC5).
    return role() === Role.Remote
  }

  return {
    slot: net.own,
    network,
    steps,
    hold() {
      held = waits()
      return held
    },
    holding: () => held,
    drives: () => {
      const now = role()
      return now === Role.Local || now === Role.Over
    },
    tape: () => (role() === Role.Local ? tape : null),
    role,
    chatKey() {
      // The start's wait reads no key: the driver spins and never comes to the
      // poll (0x47F986..0x47F9D9, 0x490220).
      if (role() === Role.Waiting) return
      line = pageUp(line)
    },
    chatType(char) {
      line = typeBattleLine(line, char)
    },
    chatShown: () => battleLineShown(line),
    left() {
      stop()
      channel.say({ kind: SaidKind.Left })
    }
  }
}
