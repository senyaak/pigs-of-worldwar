// WHAT THE HOST'S START HANDS EVERY MACHINE (ui/network/session.ts): the
// players' team records as they stand when it arrives, and in them the first
// player's sound, which each machine's battle starts on (#886 R5).
//
// Two sessions, each on a network object of its own (main/net/network.ts), over
// real sockets on the loopback. What the battle does with it, and what each army
// has after it, is unit/armySound.spec.ts.
//
// And the level (#925 R5): what the block carries of a generated one, the same
// level built out of it on both machines, and a block that is none.
//
// Source, in the disasm repo: `army/header-fields.md` § In a network game;
// `frontend/network-lobby.md` § The start.

import { test, expect } from '@playwright/test'

import { createNetwork } from '../src/main/net/network'
import type { Network } from '../src/main/net/network'
import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import { CustomRow, DEFAULT_STATES } from '../src/lib/game/generated/customLevel'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import { fieldGenerated } from '../src/lib/game/generated/fielding'
import { generateGround } from '../src/lib/game/generated/ground'
import { largeObjects } from '../src/lib/game/generated/largeObjects'
import { LevelSource, launchFromStart } from '../src/lib/game/generated/launch'
import { GroundSet, levelFromCode, seedFromCode } from '../src/lib/game/generated/levelCode'
import { cellsOf } from '../src/lib/game/mapCells'
import { freshSide } from '../src/lib/game/network/side'
import { Provider, SaidKind } from '../src/lib/game/network/wire'
import type { NetEvent, Said, StartBlock } from '../src/lib/game/network/wire'
import { seeded } from '../src/lib/game/random'
import type { VolumeSettings } from '../src/lib/game/volumeControl'
import type { NetSession, Started } from '../src/renderer/src/ui/network/session'
import { buildQuery } from '../src/lib/game/engine'
import { PIGS_ON_FIELD, SETS } from './generatedSets'

const LOOPBACK = '127.0.0.1'
/** A port of its own for each test, clear of unit/networkTransport.spec.ts's. */
let nextPort = 48000 + Math.floor(Math.random() * 200)
/** PLAY PEN picked off the list. */
const LISTED: StartBlock = {
  map: 'PLAY1',
  deathMatch: false,
  seed: 7,
  level: { source: LevelSource.Listed, code: '', states: DEFAULT_STATES }
}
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
    expect(await host.session.tab(LISTED)).toBe(true)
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
    expect(await host.session.tab(LISTED)).toBe(true)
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
    const start: Said = { kind: SaidKind.Start, start: LISTED }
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

/** Every machine standing on NETWORK: PLAYERS, and the host's TAB on `block`:
 * the block each machine started from, the host's own first. */
async function started(block: StartBlock): Promise<Started[]> {
  const { PollAt } = await import('../src/renderer/src/ui/network/session')
  const { host, guest, leave } = await game(() => FIRST)
  try {
    host.session.pollAt(PollAt.Players)
    guest.session.pollAt(PollAt.Players)
    await bothLit(host)
    expect(await host.session.tab(block)).toBe(true)
    await expect.poll(() => guest.started.length).toBe(1)
    return [host.started[0], guest.started[0]]
  } finally {
    leave()
  }
}

/** The template POG's large records, by their names. */
const TEMPLATE = ['TANK', 'AM_TANK', 'PILLBOX', 'BIG_GUN'].map((name) => objectFromFields(name, new Int16Array(FIELD_COUNT)))

/** The level one machine builds from the start it was handed, to its last
 * draw: the ground's bytes, the large objects, and the pigs and the crates off
 * the generator's stream, as a network game drops them (0x45398A..0x4539A2). */
function built({ start, sides }: Started) {
  const level = launchFromStart(start.level, start.seed)
  if (level === null) throw new Error('a start with no generated level')
  const settings = SETS[level.parameters.groundSet]
  const ground = generateGround(settings, level.parameters, level.seed, PIGS_ON_FIELD)
  const fielding = fieldGenerated(
    cellsOf(buildQuery(ground.blocks, [])),
    largeObjects(ground, settings, TEMPLATE),
    { sides, pigs: 0 },
    { mirrored: level.parameters.mirrored, pickUps: level.pickUps },
    ground.rand
  )
  return { level, pmg: ground.pmg, mines: ground.mines, ...fielding, after: ground.rand.state }
}

test.describe('#925 R5 a generated level over the network', () => {
  /** Rows none of which stands where the cold start puts it: LOTS of land,
   * CHALKY, LOTS of mines, LOW, LOTS of vehicles, MIRRORED, the third sky, LOTS
   * of pick-ups. */
  const ROWS = [1, 4, 2, 0, 2, 1, 2, 2]
  /** Past the signed half, as the remake's own seeds are. */
  const SEED = 0xfedcba98

  test('a code\'s level: the joiner has the code and the rows, and builds the host\'s level byte for byte', { tag: '@nodata' }, async () => {
    const level = { source: LevelSource.Code, code: 'MUDLEVELCDX', states: ROWS }
    const [host, guest] = await started({ map: 'GENMUD', deathMatch: true, seed: SEED, level })
    // exe: 0x42EB93..0x42EBAC, 0x42EBF6..0x42EC00 — the block copied whole,
    // [0x520744] and the code [0x520770] in it.
    expect(guest.start).toEqual({ map: 'GENMUD', deathMatch: true, seed: SEED, level })
    // exe: 0x41A4CF, 0x41A507 — the level is the code's alone, but PICK-UPS,
    // which no code sets.
    expect(launchFromStart(level, SEED)).toMatchObject({ ...levelFromCode('MUDLEVELCDX'), map: 'GENMUD', pickUps: 2 })
    const made = built(guest)
    expect(made).toStrictEqual(built(host))
    // exe: 0x4534C4..0x4534DA — the host's LOTS of pick-ups, off the one stream.
    expect(made.objects.filter(({ name }) => name === 'CRATE1')).toHaveLength(10)
  })

  test('after a code\'s level the THEME row is the code\'s set on both machines, the other seven the host\'s', { tag: '@nodata' }, async () => {
    const level = { source: LevelSource.Code, code: 'MUDLEVELCDX', states: ROWS }
    const both = await started({ map: 'GENMUD', deathMatch: true, seed: SEED, level })
    // exe: 0x41A756 — each machine's own launch writes the code's set into
    // `[0x520748]`, THEME's state; the host's rows came with the block
    // (0x42EC0D..0x42EC5C). MUDDY is 3, the host's row CHALKY 4.
    const after = both.map(({ start }) => launchFromStart(start.level, start.seed)?.states)
    expect(after).toEqual([[1, 3, 2, 0, 2, 1, 2, 2], [1, 3, 2, 0, 2, 1, 2, 2]])
  })

  test('a custom level: the hills off the block\'s seed, the code the host\'s, and the same level byte for byte', { tag: '@nodata' }, async () => {
    const level = { source: LevelSource.Custom, code: 'ABCDEFGHIJK', states: ROWS }
    const [host, guest] = await started({ map: 'GENCHALK', deathMatch: false, seed: SEED, level })
    // exe: frontend/custom-generated-level.md § The launch — the rows through
    // 0x41A7D0's tables: LOTS of land is water 5, LOW is height 3, LOTS of
    // mines and vehicles 10 each.
    // exe: 0x42EB52, 0x42EC08 — `srand` of the block's seed on each machine,
    // and the hills T / 2 the next draws (0x41A83A..0x41A854).
    const stream = new CrtRand(SEED)
    const hills = Math.trunc((Math.trunc((stream.below(10) + stream.below(10)) / 2) + 1) / 2)
    const launched = launchFromStart(level, SEED)
    expect(launched).toMatchObject({
      map: 'GENCHALK',
      parameters: { groundSet: GroundSet.Chalk, height: 3, water: 5, hills, mirrored: true, sky: 2, mines: 10, large: 10 },
      pickUps: 2,
      // exe: 0x41A878..0x41A89C — no fresh code in a network game: the host's
      // from its entry of CUSTOM LEVEL OPTIONS (0x42D2DC).
      code: 'ABCDEFGHIJK',
      // exe: 0x41A86A — `ecx` is the large objects' parameter when 0x41A507
      // hashes the code.
      seed: seedFromCode('ABCDEFGHIJK', 10)
    })
    expect(built(guest)).toStrictEqual(built(host))
    // …and the block decides it: another seed or another VEHICLES row is
    // another level, so equal ones are no accident of the builder's.
    const vehicles = ROWS.map((state, row) => (row === CustomRow.Vehicles ? 0 : state))
    expect(built({ ...guest, start: { ...guest.start, level: { ...level, states: vehicles } } })).not.toEqual(built(host))
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8]
    expect(new Set(seeds.map((seed) => launchFromStart(level, seed)?.parameters.hills)).size).toBeGreaterThan(1)
  })

  test('a listed level\'s start says so, and brings the rows with it', { tag: '@nodata' }, async () => {
    const level = { source: LevelSource.Listed, code: '', states: ROWS }
    const [, guest] = await started({ ...LISTED, level })
    // exe: 0x42EC0D..0x42EC5C — a joiner's rows are the host's whatever the source.
    expect(guest.start).toEqual({ ...LISTED, level })
    // exe: 0x41A4BC..0x41A4C4 — source 0 is the map picked.
    expect(launchFromStart(level, 7)).toBeNull()
  })

  test('a block this machine cannot read, an older remake\'s among them, is said and starts nothing; the next one starts', { tag: '@nodata' }, async () => {
    const { host, guest, leave } = await game(() => FIRST)
    const warned: unknown[] = []
    const { warn } = console
    console.warn = (...said: unknown[]) => void warned.push(said[0])
    try {
      host.network.setSide({ ...freshSide(NATIONS, seeded(1)), sound: FIRST })
      const level = { source: LevelSource.Custom, code: 'ABCDEFGHIJK', states: ROWS }
      const bad: unknown[] = [
        undefined,
        null,
        'PLAY1',
        { ...LISTED, map: undefined },
        { ...LISTED, map: '' },
        { ...LISTED, deathMatch: 1 },
        { ...LISTED, seed: 'seven' },
        { ...LISTED, seed: 0.5 },
        // Before the level was sent (#925).
        { ...LISTED, level: undefined },
        { ...LISTED, level: null },
        { ...LISTED, level: { ...level, source: 3 } },
        { ...LISTED, level: { ...level, code: '' } },
        { ...LISTED, level: { ...level, code: 'TWELVELETTER' } },
        { ...LISTED, level: { ...level, code: 7 } },
        { ...LISTED, level: { ...level, states: undefined } },
        { ...LISTED, level: { ...level, states: ROWS.slice(1) } },
        { ...LISTED, level: { ...level, states: [...ROWS.slice(1), 9] } }
      ]
      for (const start of bad) host.network.say({ kind: SaidKind.Start, start } as Said)
      // Said last, so all before it is heard once its lamp is lit.
      host.network.say({ kind: SaidKind.Ready })
      await expect.poll(() => guest.session.lamps()[0]).toBe(true)
      expect(guest.started).toEqual([])
      expect(warned).toEqual(bad.map(() => 'a network start whose block is none this machine can read: not started'))

      host.network.say({ kind: SaidKind.Start, start: LISTED })
      await expect.poll(() => guest.started.length).toBe(1)
      expect(guest.started[0].start).toEqual(LISTED)
    } finally {
      console.warn = warn
      leave()
    }
  })
})
