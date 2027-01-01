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

import type { Bone } from '../src/lib/formats/hir'
import type { MapObject } from '../src/lib/formats/pog'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { PlayerId, Said } from '../src/lib/game/network/wire'
import type { SoundFlags } from '../src/lib/game/network/frameRecord'
import { give } from '../src/lib/game/inventory'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { STILL_STICK } from '../src/lib/game/stick'
import { createPigLines } from '../src/renderer/src/audio/pigLines'
import { tapedBattle } from '../src/renderer/src/input/commandTape'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { Role, createBattleLink } from '../src/renderer/src/ui/network/battleLink'
import type { BattleLink } from '../src/renderer/src/ui/network/battleLink'
import type { StepWork } from '../src/renderer/src/three/battle'
import type { BattleChannel, BattleNews } from '../src/renderer/src/ui/network/session'
import { terrain, terrainBlocks } from './fixture'
import { carrier } from './scriptCarrier'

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
  refill: () => {},
  close: () => {},
  cursorMoves: () => false,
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

/** What a machine's sound tells the rules, given the battle's events. */
interface MachineSound {
  flags(): SoundFlags
  hear(event: BattleEvent): void
}

/** Nobody says anything, SPEECH on. */
const silence = (): MachineSound => ({
  flags: () => ({ speaking: false, sargeSpeaking: false, speechOn: true }),
  hear: () => {}
})

/** A machine with its own SPEECH setting, whose pigs' attack lines go through
 * the exe's gate (audio/pigLines.ts) and play for `line` of its frames. */
function speaking(speechOn: boolean, line: number): MachineSound & { asked(): number; started(): number } {
  const lines = createPigLines({ sergeant: () => false, speechOn: () => speechOn })
  let left = 0
  let asked = 0
  let started = 0
  return {
    flags() {
      if (left > 0 && --left === 0) lines.cut()
      return { speaking: lines.speaker() !== null, sargeSpeaking: false, speechOn }
    },
    hear(event) {
      if (event.kind !== 'bark') return
      asked++
      if (lines.ask(event.pig) === null) return
      started++
      left = line
    },
    asked: () => asked,
    started: () => started
  }
}

interface Machine {
  engine: Engine
  link: BattleLink
  bus: BattleBus
  heard: BattleEvent[]
  /** The battle's step the first event of a kind came on, −1 before it. */
  firstAt(kind: BattleEvent['kind']): number
  /** How many times the start's wait ran out. */
  gaveUp: () => number
  /** One frame: held, or the controls (`drive`, on this machine's own turns)
   * and the steps. Answers whether it was held. */
  frame(drive: (battle: Engine['battle']) => void): boolean
}

/** Clips of one still frame, and a hand at the pig's feet: enough to draw a
 * rifle and to loose it. */
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 1, rotations: new Float32Array(45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** One machine of the battle: the same two sides of two pigs on both, each
 * with a rifle in hand where `sound` is given, and `objects` on the ground. */
function machine(channel: BattleChannel, clock: { now: number }, sound: MachineSound | null = null, objects: MapObject[] = []): Machine {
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
  if (sound !== null)
    for (const pig of game.players.flatMap((player) => player.pigs)) {
      give(pig.carrying, SKILL.RIFLE, 9)
      pig.holding = SKILL.RIFLE
    }
  const bus = createBus()
  const heard: BattleEvent[] = []
  const first = new Map<BattleEvent['kind'], number>()
  bus.on((event) => {
    heard.push(event)
    if (built !== null && !first.has(event.kind)) first.set(event.kind, built.snapshot().step)
  })
  const { flags, hear } = sound ?? silence()
  bus.on(hear)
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
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: CLIPS, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    networkGame: true,
    network: link.network
  })
  built = engine
  const work: StepWork = {
    sound: flags,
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
    bus,
    heard,
    firstAt: (kind) => first.get(kind) ?? -1,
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

  // Each player's SPEECH is its own setting, and a network battle is not played
  // on it: SPEECH starts off at every machine and the pause cannot turn it on
  // (exe: army/header-fields.md, 0x430802..0x430810; 0x4923AA..0x4923B2,
  // 0x4924F1..0x4924F9; ours, unit/armySound.spec.ts). Were the machines to
  // differ all the same, one holding its line and one refusing it, the shot
  // would still not part them: both run on the acting machine's flags.
  for (const [who, hostOn, guestOn] of [
    ['on at the acting machine alone', true, false],
    ['on at the other machine alone', false, true]
  ] as const) {
    test(`#1064: with SPEECH ${who}, a shot leaves on the same step at both`, { tag: '@nodata' }, () => {
      const LINE_FRAMES = 60
      const clock = { now: 0 }
      const wire = transport()
      const sounds = [speaking(hostOn, LINE_FRAMES), speaking(guestOn, LINE_FRAMES)]
      const host = machine(wire.channel(1), clock, sounds[0])
      const guest = machine(wire.channel(2), clock, sounds[1])
      const shooter =
        (frame: number) =>
        (battle: Engine['battle']): void => {
          battle.setIntent(0, 0, false)
          battle.setStick(STILL_STICK)
          battle.setAim(0)
          battle.setSighting(false)
          battle.setFiring(frame === 30, frame === 30)
        }
      let frames = 0
      while (host.link.role() === Role.Local && frames < 60 * 30) {
        host.frame(shooter(frames))
        clock.now += FRAME_MS
        frames++
        guest.frame(idle)
      }
      for (let more = 0; more < 10 && guest.link.role() === Role.Remote; more++) guest.frame(idle)
      // Both asked for the line, and each answered by its own SPEECH.
      expect(sounds.map((one) => one.asked())).toEqual([1, 1])
      expect(sounds.map((one) => one.started())).toEqual([hostOn ? 1 : 0, guestOn ? 1 : 0])
      // exe: speech/line-handle.md, 0x46DBD6 — held by the acting machine's line,
      // or gone at the fuse's end with none.
      const fuse = Math.ceil(FIRE_FUSE / FRAME)
      const waited = host.firstAt('fired') - host.firstAt('bark')
      if (hostOn) expect(waited).toBeGreaterThan(fuse + LINE_FRAMES / 4)
      else expect(Math.abs(waited - fuse)).toBeLessThanOrEqual(1)
      expect(guest.firstAt('bark')).toBe(host.firstAt('bark'))
      expect(guest.firstAt('fired')).toBe(host.firstAt('fired'))
      // The turn passed at both, to the same battle.
      expect(host.link.role()).toBe(Role.Remote)
      expect(guest.link.role()).toBe(Role.Local)
      expect(looks(guest)).toBe(looks(host))
    })
  }

  // The sergeant's line over a made crate is a roll of the battle's own stream, and
  // with SPEECH off none is taken (exe: 0x43B856, ahead of 0x43B8EE). Were the
  // machines' settings to differ, both would go by the acting one's.
  for (const [who, hostOn, guestOn] of [
    ['on at the acting machine alone', true, false],
    ['on at the other machine alone', false, true]
  ] as const) {
    test(`#1743: with SPEECH ${who}, a crate made is spoken of alike at both`, { tag: '@nodata' }, () => {
      const clock = { now: 0 }
      const wire = transport()
      const crate = (): MapObject[] => [carrier(1, 1, 0, 51, 1, { x: 3000, z: -3000 })]
      const host = machine(wire.channel(1), clock, speaking(hostOn, 1), crate())
      const guest = machine(wire.channel(2), clock, speaking(guestOn, 1), crate())
      // The record breaks on the step the host's pig pulls the trigger, at each.
      for (const one of [host, guest])
        one.bus.on((event) => {
          if (event.kind === 'bark') one.bus.emit({ kind: 'broke', target: 1, at: { x: 1000, y: 0, z: 0 }, bog: false })
        })
      const shooter =
        (frame: number) =>
        (battle: Engine['battle']): void => {
          battle.setIntent(0, 0, false)
          battle.setStick(STILL_STICK)
          battle.setAim(0)
          battle.setSighting(false)
          battle.setFiring(frame === 30, frame === 30)
        }
      for (let at = 0; host.link.role() === Role.Local && at < 60 * 30; at++) {
        host.frame(shooter(at))
        clock.now += FRAME_MS
        guest.frame(idle)
      }
      for (let more = 0; more < 10 && guest.link.role() === Role.Remote; more++) guest.frame(idle)
      const of = (one: Machine, kind: BattleEvent['kind']): BattleEvent[] => one.heard.filter((event) => event.kind === kind)
      expect(of(host, 'crateMade')).toHaveLength(1)
      expect(of(host, 'sergeant')).toHaveLength(hostOn ? 1 : 0)
      expect(of(guest, 'sergeant')).toEqual(of(host, 'sergeant'))
      expect(guest.link.role()).toBe(Role.Local)
      expect(looks(guest)).toBe(looks(host))
    })
  }

  // In the exe no line of the sergeant's plays in a network battle, SPEECH being
  // off at every machine for all of it (exe: turns/start-waits.md § The sergeant's
  // hold, 0x430810, 0x43B85F, 0x4924F9), so no machine's own sound holds the turn's
  // card. Were a line playing at one machine only, the card would still end on the
  // same step at both: the acting machine's flag holds it.
  for (const [who, actingSays, otherSays] of [
    ['at the acting machine alone', true, false],
    ['at the other machine alone', false, true]
  ] as const) {
    test(`#1768: with a line of the sergeant's ${who}, the turn's card ends on the same step at both`, { tag: '@nodata' }, () => {
      const LINE_FRAMES = 120
      const clock = { now: 0 }
      const wire = transport()
      /** His line up for so many of its machine's frames from the guest's card on. */
      const sergeant = (says: boolean): MachineSound => {
        let left = 0
        return {
          flags: () => ({ speaking: false, sargeSpeaking: left > 0 && left-- > 0, speechOn: true }),
          hear: (event) => {
            if (event.kind === 'turnBegan' && event.player === 1 && says) left = LINE_FRAMES
          }
        }
      }
      const host = machine(wire.channel(1), clock, sergeant(otherSays))
      const guest = machine(wire.channel(2), clock, sergeant(actingSays))
      const card = (one: Machine): boolean => one.engine.snapshot().starting
      const step = (one: Machine): number => one.engine.snapshot().step
      const frame = (drive: (battle: Engine['battle']) => void): void => {
        host.frame(idle)
        guest.frame(drive)
        clock.now += FRAME_MS
      }
      // The host's turn runs out, and the guest's card is up at both.
      for (let at = 0; at < 60 * 30 && !(card(host) && card(guest)); at++) frame(idle)
      expect(guest.link.role()).toBe(Role.Local)
      const up = guest.firstAt('turnBegan')
      expect(host.firstAt('turnBegan')).toBe(up)
      const cardUp = step(guest)
      // A key on every frame of the guest's, which is the acting one now.
      let stood = 0
      for (let at = 0; at < 60 * 30 && card(guest); at++) {
        frame((battle) => battle.beginTurn())
        stood = step(guest) - cardUp
      }
      // The turn begun plays its two seconds at both, so a card ended a step
      // apart leaves two battles.
      frame(idle)
      if (actingSays) expect(stood).toBeGreaterThan(LINE_FRAMES - 5)
      else expect(stood).toBeLessThan(LINE_FRAMES / 2)
      while (step(host) < step(guest)) expect(host.frame(idle)).toBe(false)
      expect(looks(host)).toBe(looks(guest))
    })
  }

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
