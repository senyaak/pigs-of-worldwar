// THE GAME THIS MACHINE HOLDS, as the front end keeps it: the players, the
// lamps, this machine's own army, and the poll that runs every second while
// the game is held (`frontend/network-lobby.md`, in the disasm repo; the rules
// are lib/game/network/).
//
// - On NETWORK: PLAYERS, each second: the players asked for, the nation kept
//   apart from the others', the team record set as this machine's data, READY
//   sent and its own lamp lit (0x42EF05..0x42F002, 0x42F0AE..0x42F0D8).
// - On any other record of the front end with the game held: the players asked
//   for and NOT READY sent (0x42EEEC..0x42EEFA, 0x42F0E9..0x42F100).
// - A READY heard lights the sender's slot, a NOT READY puts it out
//   (0x461006..0x46103A); the first start heard starts the battle and the
//   repeats do nothing (0x46103F..0x46106B); the game lost goes to the caller
//   (0x4613D6..0x4613DF).

import { DARK_LAMPS, MOST_PLAYERS, PLAYERS_EVERY_MS, bySlot, setLamp, startable } from '../../../../lib/game/network/lobby'
import type { Lamps } from '../../../../lib/game/network/lobby'
import { SaidKind } from '../../../../lib/game/network/wire'
import type { NetEvent, NetPlayer, PlayerId, StartBlock } from '../../../../lib/game/network/wire'
import { keepApart } from '../../../../lib/game/network/side'
import type { SetUpSide } from '../../../../lib/game/multiPlayerSetup'
import type { Team } from '../../../../lib/game/teams'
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

/** The battle a start opens: the block, and the sides in slot order with this
 * machine's own slot. */
export interface Started {
  start: StartBlock
  sides: SetUpSide[]
  ownSlot: number
}

export interface NetSession {
  held(): boolean
  hosting(): boolean
  /** The players by slot, as last asked for. */
  players(): NetPlayer[]
  lamps(): Lamps
  /** This machine's own slot, or −1 while the players do not list it. */
  ownSlot(): number
  /** This machine's own army, or null before its PLAYER screen dressed it. */
  side(): SetUpSide | null
  setSide(side: SetUpSide): void
  /** A game hosted or joined: the lamps cleared (0x42E7A0), and what the
   * network object holds read. */
  begin(): Promise<void>
  /** The game left (0x460B20): the lamps cleared. */
  leave(): void
  /** Where the front end stands; the poll runs at once on arriving. */
  pollAt(at: PollAt): void
  /** BACK off NETWORK: PLAYERS: NOT READY sent and the own lamp out
   * (0x42D903..0x42D938). */
  leftPlayers(): void
  /** The host's TAB (0x42EAF0): the players asked for, then the start, or
   * nothing. */
  tab(seed: number, map: string, deathMatch: boolean): Promise<boolean>
  /** The battle over: the next start is taken again (0x461920), and the host
   * opens the game to joiners (0x47E49F..0x47E4A1). */
  afterBattle(): void
}

export function createNetSession(handlers: {
  teams: () => Team[]
  random: Random
  onStart: (started: Started) => void
  onLost: () => void
}): NetSession {
  const api = window.api.net
  let held = false
  let hosting = false
  let ownId: PlayerId | null = null
  let players: NetPlayer[] = []
  let lamps: Lamps = DARK_LAMPS
  let side: SetUpSide | null = null
  let started = false
  let at = PollAt.Nowhere
  let timer: ReturnType<typeof setTimeout> | null = null

  const slotOf = (id: PlayerId | null): number => players.findIndex((player) => player.id === id)

  const refresh = async (): Promise<void> => {
    const state = await api.state()
    held = state.held
    hosting = state.hosting
    ownId = state.ownId
    players = bySlot(state.players)
  }

  /** The sides in slot order, this machine's own its own, or null while one
   * has set none. */
  const sidesNow = (): SetUpSide[] | null => {
    const sides = players.map((player) => (player.id === ownId ? side : player.side))
    return sides.every((one): one is SetUpSide => one !== null) ? sides : null
  }

  const start = (block: StartBlock): void => {
    const sides = sidesNow()
    if (sides === null) {
      console.warn('a network start with a player who set no army: not started')
      return
    }
    started = true
    handlers.onStart({ start: block, sides, ownSlot: slotOf(ownId) })
  }

  api.onEvent((event: NetEvent) => {
    if (event.kind === 'lost') {
      handlers.onLost()
      return
    }
    const slot = slotOf(event.from)
    if (event.said.kind === SaidKind.Ready) lamps = setLamp(lamps, slot, true)
    else if (event.said.kind === SaidKind.NotReady) lamps = setLamp(lamps, slot, false)
    else if (!started) start(event.said.start)
  })

  /** One pass of the poll (0x42EDF0). */
  const poll = async (): Promise<void> => {
    if (!held || at === PollAt.Nowhere) return
    await refresh()
    if (at === PollAt.Players) {
      if (side !== null) {
        const others = players.filter((player) => player.id !== ownId && player.side !== null)
        side = keepApart(side, others.map((player) => (player.side === null ? -1 : player.side.nation)), handlers.teams(), handlers.random)
        await api.setSide(side)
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
    ownSlot: () => slotOf(ownId),
    side: () => side,
    setSide(next) {
      side = next
    },
    async begin() {
      lamps = DARK_LAMPS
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
      lamps = DARK_LAMPS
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
    async tab(seed, map, deathMatch) {
      if (!hosting) return false
      // The players are asked for first (0x42EAFE..0x42EB16): the army a
      // joiner set a moment ago is in the start.
      await refresh()
      if (!startable(Math.min(players.length, MOST_PLAYERS), lamps) || sidesNow() === null) return false
      const block: StartBlock = { map, deathMatch, seed }
      // Closed to joiners, then the block to every machine (0x4613F0), then
      // this machine's own start (0x42EBCA..0x42EBD1).
      void api.setOpen(false)
      void api.say({ kind: SaidKind.Start, start: block })
      start(block)
      return true
    },
    afterBattle() {
      started = false
      if (hosting) void api.setOpen(true)
    }
  }
}
