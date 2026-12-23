// THE GAME THIS MACHINE HOLDS, as the front end keeps it: the players, the
// lamps, this machine's own army, and the poll that runs every second while
// the game is held (`frontend/network-lobby.md`, in the disasm repo; the rules
// are lib/game/network/).
//
// - On NETWORK: PLAYERS, each second: the players asked for, the nation kept
//   apart from the others', the team record set as this machine's data, READY
//   sent and its own lamp lit (0x42EF05..0x42F002, 0x42F0AE..0x42F0D8). The
//   record holds the army's sound with its side.
// - On any other record of the front end with the game held: the players asked
//   for and NOT READY sent (0x42EEEC..0x42EEFA, 0x42F0E9..0x42F100).
// - A READY heard lights the sender's slot, a NOT READY puts it out
//   (0x461006..0x46103A); the first start heard starts the battle and the
//   repeats do nothing (0x46103F..0x46106B); the game lost goes to the caller
//   (0x4613D6..0x4613DF).
// - The chat's log is kept here, so a line heard while the player is on
//   another menu is there on NETWORK: PLAYERS (0x460FD0..0x461001). A line
//   sent goes to every other machine and into this one's own log
//   (0x42ED4D..0x42ED8A); one that reaches a battle is dropped (0x46106D). The
//   log empties with the lamps (0x42E7A0).
// - In the battle, what the battle says and hears goes through its channel
//   (`BattleChannel`, ui/network/battleLink.ts): HERE, the records, LEFT and a
//   player gone. What arrives before the battle listens is kept for it, from
//   the start on.

import { DARK_LAMPS, MOST_PLAYERS, PLAYERS_EVERY_MS, bySlot, setLamp, startable } from '../../../../lib/game/network/lobby'
import type { Lamps } from '../../../../lib/game/network/lobby'
import { EMPTY_LOG, addMessage, heardName } from '../../../../lib/game/network/chatLog'
import type { ChatLog } from '../../../../lib/game/network/chatLog'
import { readStart } from '../../../../lib/game/network/startBlock'
import { SaidKind } from '../../../../lib/game/network/wire'
import type { NetEvent, NetPlayer, PlayerId, Said, StartBlock, TeamRecord } from '../../../../lib/game/network/wire'
import { keepApart } from '../../../../lib/game/network/side'
import type { SetUpSide } from '../../../../lib/game/multiPlayerSetup'
import type { Team } from '../../../../lib/game/teams'
import type { VolumeSettings } from '../../../../lib/game/volumeControl'
import type { Random } from '../../../../lib/game/random'
import { reportFailure } from '../../failures/report'

/** Where the front end stands, for the poll. */
export enum PollAt {
  /** Off the front end, or no game held: no poll. */
  Nowhere,
  /** NETWORK: PLAYERS. */
  Players,
  /** Any other record of the front end. */
  Elsewhere
}

/** What a battle hears from the others. */
export type BattleNews = { kind: 'heard'; from: PlayerId; said: Said } | { kind: 'gone'; id: PlayerId }

/** The battle's way to the other machines. */
export interface BattleChannel {
  /** The players' ids in slot order, which is the sides' order. */
  readonly ids: readonly PlayerId[]
  /** This machine's own. */
  readonly own: PlayerId
  /** The sound of the first player's army, which every machine's battle starts
   * on (`startBattleSound`, audio/armySound.ts). */
  readonly firstSound: VolumeSettings
  say(said: Said): void
  /** Hear the battle's messages, the ones kept since the start first; answers
   * the stop. */
  listen(hear: (news: BattleNews) => void): () => void
}

/** The battle a start opens: the block, and the sides in slot order with this
 * machine's own slot, and its channel. */
export interface Started {
  start: StartBlock
  sides: SetUpSide[]
  ownSlot: number
  channel: BattleChannel
}

export interface NetSession {
  held(): boolean
  hosting(): boolean
  /** The players by slot, as last asked for. */
  players(): NetPlayer[]
  lamps(): Lamps
  /** The chat's log, the oldest line first. */
  log(): ChatLog
  /** ENTER on NETWORK: PLAYERS: a line to everyone, this machine's own log
   * included, under its own name (0x42ED4D..0x42ED8A). */
  chat(text: string): void
  /** This machine's own slot, or −1 while the players do not list it. */
  ownSlot(): number
  /** This machine's own army, or null before its PLAYER screen dressed it. */
  side(): SetUpSide | null
  setSide(side: SetUpSide): void
  /** A game hosted or joined: the lamps and the log cleared (0x42E7A0), and what the
   * network object holds read. */
  begin(): Promise<void>
  /** The game left (0x460B20): the lamps and the log cleared. */
  leave(): void
  /** Where the front end stands; the poll runs at once on arriving. */
  pollAt(at: PollAt): void
  /** BACK off NETWORK: PLAYERS: NOT READY sent and the own lamp out
   * (0x42D903..0x42D938). */
  leftPlayers(): void
  /** The host's TAB (0x42EAF0): the players asked for, then the start, or
   * nothing. */
  tab(block: StartBlock): Promise<boolean>
  /** The battle over: the next start is taken again (0x461920), and the host
   * opens the game to joiners (0x47E49F..0x47E4A1). */
  afterBattle(): void
}

export function createNetSession(handlers: {
  teams: () => Team[]
  random: Random
  /** The sound of this machine's army as it stands. */
  sound: () => VolumeSettings
  onStart: (started: Started) => void
  onLost: () => void
}): NetSession {
  const api = window.api.net
  let held = false
  let hosting = false
  let ownId: PlayerId | null = null
  let players: NetPlayer[] = []
  /** A joiner's: the host's list as it last came, in order with what is heard,
   * which the lobby shows only at its next poll. Null before the first. */
  let listed: NetPlayer[] | null = null
  let lamps: Lamps = DARK_LAMPS
  let log: ChatLog = EMPTY_LOG
  let side: SetUpSide | null = null
  let started = false
  let at = PollAt.Nowhere
  let timer: ReturnType<typeof setTimeout> | null = null
  /** The battle's messages not yet heard, and who hears them now. */
  let kept: BattleNews[] = []
  let hearing: ((news: BattleNews) => void) | null = null
  const toBattle = (news: BattleNews): void => {
    if (!started) return
    if (hearing === null) kept.push(news)
    else hearing(news)
  }

  const slotOf = (id: PlayerId | null): number => players.findIndex((player) => player.id === id)

  const refresh = async (): Promise<void> => {
    const state = await api.state()
    held = state.held
    hosting = state.hosting
    ownId = state.ownId
    players = bySlot(state.players)
  }

  /** This machine's team record: its side, and its army's sound. */
  const recordOf = (own: SetUpSide): TeamRecord => ({ ...own, sound: { ...handlers.sound() } })

  /** The sides in slot order, this machine's own its own, or null while one
   * has set none. */
  const sidesNow = (): TeamRecord[] | null => {
    const sides = players.map((player) => (player.id === ownId ? (side === null ? null : recordOf(side)) : player.side))
    return sides.every((one): one is TeamRecord => one !== null) ? sides : null
  }

  const start = (block: StartBlock): void => {
    const sides = sidesNow()
    if (sides === null || sides.length === 0) {
      console.warn('a network start with no player listed, or one who set no army: not started')
      return
    }
    const own = ownId
    if (own === null) {
      console.warn('a network start on a machine the players do not list: not started')
      return
    }
    started = true
    kept = []
    hearing = null
    const channel: BattleChannel = {
      ids: players.map((player) => player.id),
      own,
      firstSound: sides[0].sound,
      say: (said) => void api.say(said),
      listen(hear) {
        hearing = hear
        for (const news of kept.splice(0, kept.length)) hear(news)
        return () => {
          if (hearing === hear) hearing = null
        }
      }
    }
    handlers.onStart({ start: block, sides, ownSlot: slotOf(own), channel })
  }

  /** The host's start, at a joiner. Every player's record is read afresh as it
   * arrives (0x42EC67, 0x42ECA6..0x42ECB4), not as the last poll left it: the
   * host's own, set as it came to NETWORK: PLAYERS, may be younger. */
  const heardStart = (said: unknown): void => {
    const block = readStart(said)
    if (block === null) {
      console.warn('a network start whose block is none this machine can read: not started')
      return
    }
    if (listed === null) {
      console.warn('a network start with no game joined, or left meanwhile: not started')
      return
    }
    players = bySlot(listed)
    start(block)
  }

  const heardChat = (slot: number, text: string): void => {
    const sender = players[slot]
    if (sender === undefined) {
      console.warn('a chat line from a player this machine has not listed yet: not shown')
      return
    }
    log = addMessage(log, heardName(sender.name), text)
  }

  api.onEvent((event: NetEvent) => {
    if (event.kind === 'lost') {
      handlers.onLost()
      return
    }
    if (event.kind === 'players') {
      listed = event.players
      return
    }
    if (event.kind === 'gone') {
      toBattle(event)
      return
    }
    const slot = slotOf(event.from)
    const said = event.said
    if (said.kind === SaidKind.Ready) lamps = setLamp(lamps, slot, true)
    else if (said.kind === SaidKind.NotReady) lamps = setLamp(lamps, slot, false)
    else if (said.kind === SaidKind.Start) {
      if (!started) heardStart(said.start)
    } else if (said.kind === SaidKind.Chat) {
      if (!started) heardChat(slot, said.text)
    } else toBattle(event)
  })

  /** One pass of the poll (0x42EDF0). */
  const poll = async (): Promise<void> => {
    if (!held || at === PollAt.Nowhere) return
    await refresh()
    if (at === PollAt.Players) {
      if (side !== null) {
        const others = players.filter((player) => player.id !== ownId && player.side !== null)
        side = keepApart(side, others.map((player) => (player.side === null ? -1 : player.side.nation)), handlers.teams(), handlers.random)
        await api.setSide(recordOf(side))
      }
      await api.say({ kind: SaidKind.Ready })
      lamps = setLamp(lamps, slotOf(ownId), true)
    } else {
      await api.say({ kind: SaidKind.NotReady })
    }
  }

  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (!held || at === PollAt.Nowhere) return
    timer = setTimeout(() => {
      void poll().then(schedule, (error: unknown) => reportFailure('polling the network game', error))
    }, PLAYERS_EVERY_MS)
  }

  return {
    held: () => held,
    hosting: () => hosting,
    players: () => players,
    lamps: () => lamps,
    log: () => log,
    chat(text) {
      const own = players[slotOf(ownId)]
      if (own === undefined) {
        console.warn('a chat line typed on a machine the players do not list: not sent')
        return
      }
      void api.say({ kind: SaidKind.Chat, text })
      log = addMessage(log, own.name, text)
    },
    ownSlot: () => slotOf(ownId),
    side: () => side,
    setSide(next) {
      side = next
    },
    async begin() {
      lamps = DARK_LAMPS
      log = EMPTY_LOG
      started = false
      side = null
      await refresh()
    },
    leave() {
      void api.leave()
      held = false
      hosting = false
      ownId = null
      players = []
      listed = null
      lamps = DARK_LAMPS
      log = EMPTY_LOG
      at = PollAt.Nowhere
      schedule()
    },
    pollAt(next) {
      at = next
      void poll().then(schedule, (error: unknown) => reportFailure('polling the network game', error))
    },
    leftPlayers() {
      if (!held) return
      void api.say({ kind: SaidKind.NotReady })
      lamps = setLamp(lamps, slotOf(ownId), false)
    },
    async tab(block) {
      if (!hosting) return false
      // The players are asked for first (0x42EAFE..0x42EB16): the army a
      // joiner set a moment ago is in the start.
      await refresh()
      if (!startable(Math.min(players.length, MOST_PLAYERS), lamps) || sidesNow() === null) return false
      // Closed to joiners, then the block to every machine (0x4613F0), then
      // this machine's own start (0x42EBCA..0x42EBD1).
      void api.setOpen(false)
      void api.say({ kind: SaidKind.Start, start: block })
      start(block)
      return true
    },
    afterBattle() {
      started = false
      kept = []
      hearing = null
      if (hosting) void api.setOpen(true)
    }
  }
}
