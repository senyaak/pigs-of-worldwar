// THE NETWORK OBJECT over a real socket on the loopback (main/net/; issue #701
// R3, R4, R6, R7, R8). The transport is the remake's (docs/netplay.md
// § Transport); what each test asserts is what the exe's screens rely on of
// DirectPlay, cited beside it (`frontend/network-connect.md`,
// `frontend/network-lobby.md` in the disasm repo).

import { test, expect } from '@playwright/test'

import { createNetwork } from '../src/main/net/network'
import type { Network } from '../src/main/net/network'
import { Provider, SaidKind } from '../src/lib/game/network/wire'
import type { NetEvent } from '../src/lib/game/network/wire'
import { DEFAULT_STATES } from '../src/lib/game/generated/customLevel'
import { LevelSource } from '../src/lib/game/generated/launch'
import { freshSide } from '../src/lib/game/network/side'
import { seeded } from '../src/lib/game/random'

/** A port of its own for each test, clear of the app's 47650. */
let nextPort = 47700 + Math.floor(Math.random() * 200)

interface Machine {
  network: Network
  /** What it has heard, but for the player lists (unit/networkStart.spec.ts). */
  heard: NetEvent[]
  reports: string[]
}

const machine = (user: string, port: number): Machine => {
  const heard: NetEvent[] = []
  const reports: string[] = []
  const network = createNetwork({
    port,
    bind: '127.0.0.1',
    broadcast: '127.0.0.1',
    waitMs: 400,
    user,
    onEvent: (event) => {
      if (event.kind !== 'players') heard.push(event)
    },
    report: (what) => reports.push(what)
  })
  return { network, heard, reports }
}

/** `count` machines on one port, the first hosting and the rest joined by address. */
async function game(count: number): Promise<Machine[]> {
  const port = nextPort++
  const machines = Array.from({ length: count }, (_, at) => machine(`P${at + 1}`, port))
  expect(await machines[0].network.host()).toBe(true)
  for (const guest of machines.slice(1)) {
    guest.network.connect(Provider.TcpIp, '127.0.0.1')
    const [found] = await guest.network.search()
    expect(await guest.network.join(found)).toBe(true)
  }
  return machines
}

const leaveAll = (machines: Machine[]): void => machines.forEach((one) => one.network.leave())

test("R3, R4: a hosted game is found by its address and by the local search, as %s's Game", { tag: '@nodata' }, async () => {
  // exe: 0x460824..0x46082F names the session `%s's Game` with the user name;
  // EnumSessions (0x4605C0) lists it on the games screen.
  const port = nextPort++
  const host = machine('Pat', port)
  const guest = machine('Sam', port)
  expect(await host.network.host()).toBe(true)
  guest.network.connect(Provider.TcpIp, '127.0.0.1')
  expect((await guest.network.search()).map((one) => one.name)).toEqual(["Pat's Game"])
  guest.network.connect(Provider.Ipx, '')
  expect((await guest.network.search()).map((one) => one.name)).toEqual(["Pat's Game"])
  host.network.leave()
})

test('R3: a search where no game is answers an empty list', { tag: '@nodata' }, async () => {
  // exe: a failed EnumSessions answers 0 sessions (0x46061E..0x460629).
  const lone = machine('Sam', nextPort++)
  lone.network.connect(Provider.TcpIp, '127.0.0.1')
  expect(await lone.network.search()).toEqual([])
})

test('R4: a host that cannot open its game fails', { tag: '@nodata' }, async () => {
  // exe: 0x4607A0 answers 0 on any failure (0x4608DF, 0x46092C, 0x460955),
  // which buzzes (0x42E878..0x42E890).
  const [host] = await game(1)
  const other = machine('Sam', nextPort - 1)
  expect(await other.network.host()).toBe(false)
  expect(other.reports).toEqual(['hosting a network game'])
  host.network.leave()
})

test('R4, R6: the players are listed in id order on every machine, the host first', { tag: '@nodata' }, async () => {
  // exe: 0x460E40 sorts EnumPlayers' list by DirectPlay player id on every
  // machine, so the slots agree.
  const machines = await game(3)
  for (const one of machines) {
    await expect.poll(() => one.network.players().map((player) => player.name)).toEqual(['P1', 'P2', 'P3'])
  }
  expect(machines.map((one) => one.network.ownId())).toEqual([1, 2, 3])
  expect(machines.map((one) => one.network.hosting())).toEqual([true, false, false])
  leaveAll(machines)
})

test('R4: at most four players; a fifth is refused and its game is not listed', { tag: '@nodata' }, async () => {
  // exe: the session is opened with at most 4 players (0x4608B4); EnumSessions
  // with DPENUMSESSIONS_AVAILABLE lists only a game that can be joined.
  const machines = await game(4)
  const fifth = machine('P5', nextPort - 1)
  fifth.network.connect(Provider.TcpIp, '127.0.0.1')
  expect(await fifth.network.search()).toEqual([])
  expect(await fifth.network.join({ name: "P1's Game", players: 4, open: true, address: '127.0.0.1', port: nextPort - 1 })).toBe(false)
  leaveAll(machines)
})

test("R6: a machine's team record reaches the others as its player data", { tag: '@nodata' }, async () => {
  // exe: entering record 49 sets the team record as this machine's DirectPlay
  // player data (SetPlayerData, 0x460D80; 0x42D50C..0x42D519), and the others
  // read it with GetPlayerData (0x460DC0).
  const machines = await game(2)
  const side = {
    ...freshSide([{ name: 'TEAM 0', pigNames: Array.from({ length: 9 }, (_, row) => `P${row}`) }], seeded(1)),
    name: 'GUESTS',
    sound: { mode: 1, master: 8, sfx: 8, voices: 1 }
  }
  machines[1].network.setSide(side)
  await expect.poll(() => machines[0].network.players().map((player) => (player.side === null ? null : player.side.name))).toEqual([null, 'GUESTS'])
  leaveAll(machines)
})

test('R6, R7: what one machine says reaches every other, not itself', { tag: '@nodata' }, async () => {
  // exe: READY, NOT READY and the start are sent to all players (0x461450,
  // 0x4613F0), which DirectPlay does not deliver back to the sender.
  const machines = await game(3)
  machines[1].network.say({ kind: SaidKind.Ready })
  await expect.poll(() => machines[0].heard).toEqual([{ kind: 'heard', from: 2, said: { kind: SaidKind.Ready } }])
  await expect.poll(() => machines[2].heard).toEqual([{ kind: 'heard', from: 2, said: { kind: SaidKind.Ready } }])
  const start = { kind: SaidKind.Start as const, start: { map: 'ICE', deathMatch: false, seed: 77, level: { source: LevelSource.Listed, code: '', states: DEFAULT_STATES } } }
  machines[0].network.say(start)
  await expect.poll(() => machines[1].heard.length).toBe(1)
  expect(machines[1].heard[0]).toEqual({ kind: 'heard', from: 1, said: start })
  await expect.poll(() => machines[2].heard.length).toBe(2)
  expect(machines[1].heard.length).toBe(1)
  leaveAll(machines)
})

test('R7, R9: a game closed to joiners is not listed and refuses a join, and opens again', { tag: '@nodata' }, async () => {
  // exe: the start sets DPSESSION_JOINDISABLED (0x4619D0 with 0,
  // 0x4619D4..0x461A27), which the games list skips (0x460659); after the
  // battle 0x4619D0 with 1 opens it again (0x47E49F..0x47E4A1).
  const machines = await game(1)
  const port = nextPort - 1
  machines[0].network.setOpen(false)
  const late = machine('Late', port)
  late.network.connect(Provider.TcpIp, '127.0.0.1')
  expect(await late.network.search()).toEqual([])
  expect(await late.network.join({ name: "P1's Game", players: 1, open: true, address: '127.0.0.1', port })).toBe(false)
  machines[0].network.setOpen(true)
  expect((await late.network.search()).length).toBe(1)
  leaveAll(machines)
})

test('R8: a leaver disappears with no message; the host gone is the game lost', { tag: '@nodata' }, async () => {
  // exe: a guest's DestroyPlayer and Close (0x460B20) show as its row gone at
  // the next refresh, the frontend taking no message for it (0x4613AD); a lost
  // session (DPSYS_SESSIONLOST, 0x4613AB) puts the player on MULTI-PLAYER.
  // Which message a guest's DirectPlay gives when the host leaves was not
  // measured (`frontend/network-lobby.md` § Still open): here the line to the
  // host is the game, so it is the game lost.
  //
  // The leaver's DestroyPlayer itself reaches every machine still in, as
  // DirectPlay's system message does (the host's `gone`): the battle lists the
  // leaver off it (0x4613B2..0x4613CE, `frontend/network-battle-sync.md`), and
  // outside a battle the session drops it, which is the no message.
  const machines = await game(3)
  const leaver = machines[1].network.players().find((player) => player.name === 'P2')
  if (leaver === undefined) throw new Error('P2 is not among the players')
  machines[1].network.leave()
  await expect.poll(() => machines[0].network.players().map((player) => player.name)).toEqual(['P1', 'P3'])
  await expect.poll(() => machines[2].network.players().map((player) => player.name)).toEqual(['P1', 'P3'])
  const gone = { kind: 'gone', id: leaver.id }
  expect(machines[0].heard).toEqual([gone])
  await expect.poll(() => machines[2].heard).toEqual([gone])
  machines[0].network.leave()
  await expect.poll(() => machines[2].heard).toEqual([gone, { kind: 'lost' }])
  expect(machines[1].heard).toEqual([])
  leaveAll(machines)
})
