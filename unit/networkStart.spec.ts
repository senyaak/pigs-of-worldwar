// WHAT THE HOST'S START HANDS EVERY MACHINE (ui/network/session.ts): the
// players' team records as they stand when it arrives, and in them the first
// player's sound, which each machine's battle starts on (#886 R5).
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
import { Provider, SaidKind } from '../src/lib/game/network/wire'
import type { NetEvent, Said } from '../src/lib/game/network/wire'
import { seeded } from '../src/lib/game/random'
import type { VolumeSettings } from '../src/lib/game/volumeControl'
import type { NetSession, Started } from '../src/renderer/src/ui/network/session'

const LOOPBACK = '127.0.0.1'
/** A port of its own for each test, clear of unit/networkTransport.spec.ts's. */
let nextPort = 48000 + Math.floor(Math.random() * 200)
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
async function machine(user: string, port: number, sound: () => VolumeSettings): Promise<Machine> {
  let hear: (event: NetEvent) => void = () => {}
  const network = createNetwork({
    port,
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

const FIRST: VolumeSettings = { mode: 2, master: 4, sfx: 6, voices: 1 }
const OWN: VolumeSettings = { mode: 0, master: 9, sfx: 3, voices: 1 }

/** A game of two, each side dressed and neither on NETWORK: PLAYERS yet;
 * `sound` is the host's army's, read as it stands. */
async function game(sound: () => VolumeSettings): Promise<{ host: Machine; guest: Machine; leave: () => void }> {
  const port = nextPort++
  const host = await machine('HOST', port, sound)
  const guest = await machine('GUEST', port, () => OWN)
  expect(await host.network.host()).toBe(true)
  guest.network.connect(Provider.TcpIp, LOOPBACK)
  const [found] = await guest.network.search()
  expect(await guest.network.join(found)).toBe(true)
  await expect.poll(() => host.network.players().length).toBe(2)
  await expect.poll(() => guest.network.players().length).toBe(2)
  for (const [nation, one] of [host, guest].entries()) {
    await one.session.begin()
    one.session.setSide({ ...freshSide(NATIONS, seeded(nation)), nation })
  }
  return {
    host,
    guest,
    leave: () => {
      guest.session.leave()
      host.session.leave()
    }
  }
}

const bothLit = (one: Machine): Promise<void> =>
  expect.poll(() => one.session.lamps().slice(0, 2)).toEqual([true, true])

test('R5 every machine is handed the first player\'s sound, its own by its own, at a TAB in the host\'s first second too', { tag: '@nodata' }, async () => {
  const { PollAt } = await import('../src/renderer/src/ui/network/session')
  let hostSound: VolumeSettings = { mode: 1, master: 8, sfx: 8, voices: 1 }
  const { host, guest, leave } = await game(() => hostSound)
  try {
    // VOLUME CONTROL worked after the side was dressed: the record is set on
    // NETWORK: PLAYERS with what the army holds then (0x460D80).
    hostSound = FIRST
    // The joiner stands ready before the host has set any record at all.
    guest.session.pollAt(PollAt.Players)
    await expect.poll(() => host.session.lamps()[1]).toBe(true)
    // …and stays between two of its polls until the start is there.
    guest.session.pollAt(PollAt.Nowhere)
    expect(guest.session.players()[0].side).toBeNull()
    host.session.pollAt(PollAt.Players)
    await bothLit(host)
    expect(await host.session.tab(7, 'PLAY1', false)).toBe(true)
    // exe: 0x42EC67 — the joiner fills its teams as the start arrives, and
    // the host's record was sent before it (0x42D50C..0x42D519).
    await expect.poll(() => guest.started.length).toBe(1)
    // exe: 0x42ECA6..0x42ECB4 — each machine copies the players' records in by
    // their places; 0x4307B0 reads the first.
    expect(host.started[0].ownSlot).toBe(0)
    expect(host.started[0].channel.firstSound).toEqual(FIRST)
    expect(guest.started[0].ownSlot).toBe(1)
    expect(guest.started[0].channel.firstSound).toEqual(FIRST)
  } finally {
    leave()
  }
})

test('R5 a joiner standing ready has what the host changed since: its sound and its army', { tag: '@nodata' }, async () => {
  const { PollAt } = await import('../src/renderer/src/ui/network/session')
  let hostSound = FIRST
  const { host, guest, leave } = await game(() => hostSound)
  try {
    host.session.pollAt(PollAt.Players)
    guest.session.pollAt(PollAt.Players)
    await bothLit(host)
    await expect.poll(() => guest.session.players()[0].side?.sound).toEqual(FIRST)
    // The joiner between two of its polls until the start is there.
    guest.session.pollAt(PollAt.Nowhere)

    // The host goes back, changes both, comes again and presses TAB at once.
    host.session.leftPlayers()
    host.session.pollAt(PollAt.Elsewhere)
    hostSound = { mode: 0, master: 5, sfx: 5, voices: 0 }
    const side = host.session.side()
    if (side === null) throw new Error('the host has no side')
    host.session.setSide({ ...side, name: 'RENAMED' })
    host.session.pollAt(PollAt.Players)
    await bothLit(host)
    expect(guest.session.players()[0].side?.sound).toEqual(FIRST)
    expect(await host.session.tab(7, 'PLAY1', false)).toBe(true)
    await expect.poll(() => guest.started.length).toBe(1)
    // exe: 0x42ECA6..0x42ECB4 through 0x460DC0 — read afresh at the start.
    for (const one of [host, guest]) {
      expect(one.started[0].channel.firstSound).toEqual({ mode: 0, master: 5, sfx: 5, voices: 0 })
      expect(one.started[0].sides[0].name).toBe('RENAMED')
    }
  } finally {
    leave()
  }
})

test('the start\'s repeats do nothing, and what comes right behind it is kept for the battle', { tag: '@nodata' }, async () => {
  const { host, guest, leave } = await game(() => FIRST)
  try {
    host.network.setSide({ ...freshSide(NATIONS, seeded(1)), sound: FIRST })
    // exe: 0x461405..0x46141C — the start is sent five times; 0x46103F..
    // 0x46106B — the first is taken and the rest do nothing.
    const start: Said = { kind: SaidKind.Start, start: { map: 'PLAY1', deathMatch: false, seed: 7 } }
    for (let time = 0; time < 5; time++) host.network.say(start)
    host.network.say({ kind: SaidKind.Here })
    host.network.say(start)
    // Said last, so all before it is heard once its lamp is lit.
    host.network.say({ kind: SaidKind.Ready })
    await expect.poll(() => guest.session.lamps()[0]).toBe(true)
    expect(guest.started).toHaveLength(1)
    const news: unknown[] = []
    guest.started[0].channel.listen((one) => news.push(one))
    expect(news).toEqual([{ kind: 'heard', from: 1, said: { kind: SaidKind.Here } }])
  } finally {
    leave()
  }
})
