// A NETWORK BATTLE BETWEEN TWO MACHINES (#718 R1, R2, R3), each a whole
// headless engine with its own link (ui/network/battleLink.ts), the two joined
// by an in-memory channel in place of the transport, on a clock the spec turns.
//
// Source, in the disasm repo: `frontend/network-battle-sync.md` — § The start
// (type 2, 0x47F986..0x47F9D9), § The acting side's input (one record a step,
// every third sent, replayed at the other machine: 0x45DC12, 0x4614F0,
// 0x48CEF0; the flush, 0x48F4C9), § The remote clock (0x48CF5F, 0x48CF7B) and
// § What the player sees 1..3; and `frontend/network-chat.md` § The battle, for
// the chat line (#719 R3, R4), which no machine but its own ever hears of.

import { test, expect } from '@playwright/test'

import { createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { PlayerId, Said } from '../src/lib/game/network/wire'
import { STILL_STICK } from '../src/lib/game/stick'
import { tapedBattle } from '../src/renderer/src/input/commandTape'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { Role, createBattleLink } from '../src/renderer/src/ui/network/battleLink'
import type { BattleLink } from '../src/renderer/src/ui/network/battleLink'
import type { StepWork } from '../src/renderer/src/three/battle'
import type { BattleChannel, BattleNews } from '../src/renderer/src/ui/network/session'
import { terrain, terrainBlocks } from './fixture'

const GRUNT = 0
/** A frame of the spec's clock: a sixtieth, in milliseconds and seconds. */
const FRAME_MS = 1000 / 60
const FRAME = FRAME_MS / 1000
/** The players' ids, the host's first. */
const IDS: PlayerId[] = [1, 2]

const shutMenu: SkillMenu = {
  load: async () => {},
  open: () => false,
  toggle: () => false,
  close: () => {},
  move: () => {},
  chosen: () => null,
  selectable: () => false,
  icon: () => null,
  draw: () => {}
}

/** The transport, in memory: what one machine says reaches the others, kept
 * until each listens, as the session keeps it (ui/network/session.ts), and
 * everything each said. */
function transport(): {
  channel: (own: PlayerId) => BattleChannel
  cut: (id: PlayerId) => void
  said: { from: PlayerId; said: Said }[]
} {
  const spoken: { from: PlayerId; said: Said }[] = []
  const ears = new Map<PlayerId, ((news: BattleNews) => void) | null>()
  const kept = new Map<PlayerId, BattleNews[]>()
  const cut = new Set<PlayerId>()
  const deliver = (to: PlayerId, news: BattleNews): void => {
    const ear = ears.get(to)
    if (ear === undefined || ear === null) kept.set(to, [...(kept.get(to) ?? []), news])
    else ear(news)
  }
  return {
    channel: (own) => ({
      ids: IDS,
      own,
      firstSound: { mode: 1, master: 8, sfx: 8, voices: 1 },
      say(said: Said) {
        if (cut.has(own)) return
        spoken.push({ from: own, said })
        for (const id of IDS) if (id !== own) deliver(id, { kind: 'heard', from: own, said })
      },
      listen(hear) {
        ears.set(own, hear)
        for (const news of kept.get(own) ?? []) hear(news)
        kept.set(own, [])
        return () => ears.set(own, null)
      }
    }),
    cut: (id) => cut.add(id),
    said: spoken
  }
}

interface Machine {
  engine: Engine
  link: BattleLink
  heard: BattleEvent[]
  /** How many times the start's wait ran out. */
  gaveUp: () => number
  /** One frame: held, or the controls (`drive`, on this machine's own turns)
   * and the steps. Answers whether it was held. */
  frame(drive: (battle: Engine['battle']) => void): boolean
}

/** One machine of the battle: the same two sides of two pigs on both. */
function machine(channel: BattleChannel, clock: { now: number }): Machine {
  const game = new Game({
    players: IDS.map((id) => ({ name: `TEAM ${id}`, pigNames: [`a${id}`, `b${id}`] })),
    spawns: IDS.flatMap((_, side) => [
      { x: 4096 * side, z: 0, heading: 0, pigClass: GRUNT },
      { x: 4096 * side, z: 4096, heading: 0, pigClass: GRUNT }
    ])
  })
  game.cutTurnStart()
  // A short turn, the same on both, so the spec sees it pass.
  game.hurryTurn(2)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  let built: Engine | null = null
  let gaveUp = 0
  const link = createBattleLink({
    channel,
    battle: () => (built === null ? null : built.battle),
    game: () => game,
    target: () =>
      built === null
        ? null
        : {
            battle: built.battle,
            skills: shutMenu,
            emit: (event) => bus.emit(event),
            hold: (skill) => {
              game.currentPig.holding = skill
            }
          },
    up: () => true,
    now: () => clock.now,
    patches: SHIPPED_PATCHES,
    gaveUp: () => {
      gaveUp++
    }
  })
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    networkGame: true,
    network: link.network
  })
  built = engine
  const work: StepWork = {
    sound: () => ({ speaking: false, sargeSpeaking: false, speechOn: true }),
    setSound(flags) {
      engine.battle.setSpeaking(flags.speaking)
      engine.battle.setSargeSpeaking(flags.sargeSpeaking)
      engine.battle.setSpeechOn(flags.speechOn)
    },
    update: (delta, stop) => engine.update(delta, undefined, stop),
    advance: (steps, stop) => engine.advance(steps, undefined, stop)
  }
  return {
    engine,
    link,
    heard,
    gaveUp: () => gaveUp,
    frame(drive) {
      if (link.hold()) return true
      const tape = link.tape()
      if (tape !== null) drive(tapedBattle(engine.battle, tape))
      link.steps.run(FRAME, work)
      return false
    }
  }
}

/** What a battle looks like from outside, as data (lib/game/snapshot.ts). */
const looks = (one: Machine): string => JSON.stringify(one.engine.snapshot())

/** The acting machine's controls: walk on, turning now and then, and jump. */
const walker =
  (frame: number) =>
  (battle: Engine['battle']): void => {
    battle.setIntent(1, frame % 40 < 10 ? 1 : 0, true)
    battle.setStick(STILL_STICK)
    battle.setAim(frame % 30 < 5 ? 1 : 0)
    battle.setSighting(false)
    battle.setFiring(false, false)
    if (frame === 20) battle.jump()
  }

const idle = (): void => {}

test.describe('two machines', () => {
  test('R1: each battle stands still until the other has said HERE', { tag: '@nodata' }, () => {
    const clock = { now: 0 }
    const wire = transport()
    const host = machine(wire.channel(1), clock)
    // exe: 0x47F986..0x47F9D9 — the driver spins while `[net+0x438]` is 0.
    expect(host.frame(idle)).toBe(true)
    expect(host.link.role()).toBe(Role.Waiting)
    expect(host.engine.snapshot().step).toBe(0)
    // …so the poll that reads Page Up (0x490220) is not reached, and the chat
    // line stays shut.
    host.link.chatKey()
    expect(host.link.chatShown()).toBeNull()
    // The other machine's battle opens and says HERE (0x461490 at 0x47F974);
    // it has heard the host's, kept for it.
    const guest = machine(wire.channel(2), clock)
    expect(guest.link.role()).not.toBe(Role.Waiting)
    expect(host.link.role()).not.toBe(Role.Waiting)
    expect(host.frame(walker(0))).toBe(false)
  })

  test('R1: a machine that hears nobody ends its battle after 61 seconds', { tag: '@nodata' }, () => {
    const clock = { now: 0 }
    const alone = machine(transport().channel(1), clock)
    alone.frame(idle)
    clock.now = 60_999
    // exe: 0x47F9C9 — `(now − start) / 1000` = 60 is not more than 60.
    expect(alone.frame(idle)).toBe(true)
    expect(alone.gaveUp()).toBe(0)
    clock.now = 61_000
    alone.frame(idle)
    // exe: 0x47F9D9, 0x47FC6C..0x47FC80 — the battle loop ends.
    expect(alone.gaveUp()).toBe(1)
  })

  test('R2: the acting machine\'s turn plays on the other as it was played, to the same battle', { tag: '@nodata' }, () => {
    const clock = { now: 0 }
    const wire = transport()
    const host = machine(wire.channel(1), clock)
    const guest = machine(wire.channel(2), clock)
    // Side 0, the host's, acts first.
    expect(host.link.role()).toBe(Role.Local)
    expect(guest.link.role()).toBe(Role.Remote)
    let frames = 0
    while (host.link.role() === Role.Local && frames < 60 * 30) {
      host.frame(walker(frames))
      clock.now += FRAME_MS
      frames++
      // The other machine runs what has come, a frame behind.
      guest.frame(idle)
    }
    // The turn passed to side 1, the guest's (exe: 0x48F4C9, the flush, sends
    // what was held).
    expect(host.link.role()).toBe(Role.Remote)
    for (let more = 0; more < 10 && guest.link.role() === Role.Remote; more++) guest.frame(idle)
    expect(guest.link.role()).toBe(Role.Local)
    // exe: 0x4614F0, 0x48CEF0 — every record replayed: the same battle.
    expect(looks(guest)).toBe(looks(host))
    const walked = host.engine.snapshot().pigs[0]
    expect(Math.hypot(walked.x, walked.z)).toBeGreaterThan(100)
  })

  test('#719 R3, R4: the chat line is its machine\'s alone, and shuts as that machine\'s turn starts', { tag: '@nodata' }, () => {
    const clock = { now: 0 }
    const wire = transport()
    const host = machine(wire.channel(1), clock)
    const guest = machine(wire.channel(2), clock)
    const type = (text: string): void => {
      for (const char of text) guest.link.chatType(char)
    }
    const guestSaid = (): Said[] => wire.said.filter((one) => one.from === 2).map((one) => one.said)
    const opened = guestSaid().length
    // The host acts; at the guest's machine a message is typed and "sent".
    guest.link.chatKey()
    type('hello\r')
    // exe: 0x497AD0..0x497B38 — the line shut, and nothing gone out.
    expect(guest.link.chatShown()).toBeNull()
    expect(guestSaid()).toHaveLength(opened)
    // …and another is left open while the turn runs to its end.
    guest.link.chatKey()
    type('wait')
    let frames = 0
    while (host.link.role() === Role.Local && frames < 60 * 30) {
      host.frame(walker(frames))
      clock.now += FRAME_MS
      frames++
      guest.frame(idle)
      if (guest.link.role() === Role.Remote) expect(guest.link.chatShown()).toBe('wait...')
    }
    for (let more = 0; more < 10 && guest.link.role() === Role.Remote; more++) guest.frame(idle)
    expect(guest.link.role()).toBe(Role.Local)
    // exe: 0x48FB88 — `Game::NextTurn` shuts it when the side whose turn starts
    // is this machine's.
    expect(guest.link.chatShown()).toBeNull()
    // The machines kept in step throughout, and nothing of it was said.
    expect(looks(guest)).toBe(looks(host))
    expect(guestSaid()).toHaveLength(opened)
    expect(host.link.chatShown()).toBeNull()
  })

  test('R3: with nothing coming, the frame is held; leavers past 5 seconds, the acting side gone past 15', { tag: '@nodata' }, () => {
    const clock = { now: 0 }
    const wire = transport()
    const host = machine(wire.channel(1), clock)
    const guest = machine(wire.channel(2), clock)
    // The host acts and its records stop: the guest waits.
    wire.cut(1)
    const before = looks(guest)
    expect(guest.frame(idle)).toBe(true)
    clock.now = 5000
    // exe: 0x48CF5F — `jbe`: 5000 is not past. No movement, no step.
    expect(guest.frame(idle)).toBe(true)
    expect(looks(guest)).toBe(before)
    clock.now = 5001
    expect(guest.frame(idle)).toBe(true)
    // exe: 0x48CF6C..0x48CF71 — the leavers handled, the wait taken again.
    clock.now = 15_001
    expect(guest.frame(idle)).toBe(true)
    expect(guest.heard.some((event) => event.kind === 'sideLeft')).toBe(false)
    clock.now = 15_002
    // exe: 0x48CFBB — 0x4616B0 on the acting side: its line, its pigs off,
    // the turn ended, and the step goes on (0x48CFC5).
    expect(guest.frame(idle)).toBe(false)
    expect(guest.heard.filter((event) => event.kind === 'sideLeft')).toMatchObject([{ side: 0 }])
    expect(guest.engine.snapshot().pigs.filter((pig) => pig.dead)).toHaveLength(2)
    expect(guest.link.role()).toBe(Role.Free)
    void host
  })
})
