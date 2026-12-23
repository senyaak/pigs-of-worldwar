// THE FIRST PLAYER'S SOUND ON EVERY MACHINE (#886 R5): a machine's team record
// carries its army's sound (lib/game/network/wire.ts, `TeamRecord`), and the
// start hands each machine's battle the first player's (ui/network/session.ts).
//
// Two sessions, each on a network object of its own (main/net/network.ts), over
// real sockets on the loopback. What the battle does with it, and what each army
// has after it, is unit/armySound.spec.ts.
//
// Source, in the disasm repo: `army/header-fields.md` § In a network game;
// `frontend/network-lobby.md` § The start.

import { test, expect } from '@playwright/test'

import { createNetwork } from '../src/main/net/network'
import type { Network } from '../src/main/net/network'
import { freshSide } from '../src/lib/game/network/side'
import { Provider } from '../src/lib/game/network/wire'
import type { NetEvent } from '../src/lib/game/network/wire'
import { seeded } from '../src/lib/game/random'
import type { VolumeSettings } from '../src/lib/game/volumeControl'
import type { NetSession, Started } from '../src/renderer/src/ui/network/session'

const LOOPBACK = '127.0.0.1'
/** A port of the spec's own, clear of unit/networkTransport.spec.ts's. */
const PORT = 48000 + Math.floor(Math.random() * 200)
const NATIONS = [0, 1].map((nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `P${nation}${row}`)
}))

interface Machine {
  network: Network
  session: NetSession
  started: Started[]
}

/** One machine: its network object, and its front end's session on it. */
async function machine(user: string, sound: () => VolumeSettings): Promise<Machine> {
  let hear: (event: NetEvent) => void = () => {}
  const network = createNetwork({
    port: PORT,
    bind: LOOPBACK,
    broadcast: LOOPBACK,
    waitMs: 1500,
    user,
    onEvent: (event) => hear(event),
    report: (what, error) => {
      throw new Error(`${user} failed ${what}: ${String(error)}`)
    }
  })
  const net = {
    state: async () => ({ held: network.held(), hosting: network.hosting(), ownId: network.ownId(), players: network.players() }),
    setSide: async (side: Parameters<Network['setSide']>[0]) => network.setSide(side),
    say: async (said: Parameters<Network['say']>[0]) => network.say(said),
    setOpen: async (open: boolean) => network.setOpen(open),
    leave: async () => network.leave(),
    onEvent: (listener: (event: NetEvent) => void) => {
      hear = listener
    }
  }
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
  // The session takes its own network object as it is made.
  Object.assign(window, { api: { net } })
  const { createNetSession } = await import('../src/renderer/src/ui/network/session')
  const started: Started[] = []
  const session = createNetSession({
    teams: () => NATIONS,
    random: seeded(1),
    sound,
    onStart: (one) => started.push(one),
    onLost: () => {}
  })
  return { network, session, started }
}

test('R5 the start hands every machine the first player\'s sound as it stands, not its own', { tag: '@nodata' }, async () => {
  const { PollAt } = await import('../src/renderer/src/ui/network/session')
  let hostSound: VolumeSettings = { mode: 1, master: 8, sfx: 8, voices: 1 }
  const host = await machine('HOST', () => hostSound)
  const guest = await machine('GUEST', () => ({ mode: 0, master: 9, sfx: 3, voices: 1 }))
  try {
    expect(await host.network.host()).toBe(true)
    guest.network.connect(Provider.TcpIp, LOOPBACK)
    const [found] = await guest.network.search()
    expect(await guest.network.join(found)).toBe(true)
    await expect.poll(() => host.network.players().length).toBe(2)

    for (const [nation, one] of [host, guest].entries()) {
      await one.session.begin()
      one.session.setSide({ ...freshSide(NATIONS, seeded(nation)), nation })
    }
    // VOLUME CONTROL worked after the side was dressed: the record is set each
    // second on NETWORK: PLAYERS with what the army holds then (0x460D80 from
    // 0x42EF05..0x42F002).
    hostSound = { mode: 2, master: 4, sfx: 6, voices: 1 }
    host.session.pollAt(PollAt.Players)
    guest.session.pollAt(PollAt.Players)
    await expect.poll(() => host.session.lamps().slice(0, 2)).toEqual([true, true])
    await expect.poll(() => guest.session.players().map((player) => player.side !== null)).toEqual([true, true])

    expect(await host.session.tab(7, 'PLAY1', false)).toBe(true)
    await expect.poll(() => guest.started.length).toBe(1)
    // exe: 0x42ECA6..0x42ECB4 — each machine copies the players' records in by
    // their places, its own by its own; 0x4307B0 reads the first.
    expect(host.started[0].ownSlot).toBe(0)
    expect(host.started[0].channel.firstSound).toEqual({ mode: 2, master: 4, sfx: 6, voices: 1 })
    expect(guest.started[0].ownSlot).toBe(1)
    expect(guest.started[0].channel.firstSound).toEqual({ mode: 2, master: 4, sfx: 6, voices: 1 })
  } finally {
    guest.session.leave()
    host.session.leave()
  }
})
