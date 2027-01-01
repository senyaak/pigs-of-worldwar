// PHASE 002 (domain) — THE TURN CLOCK'S TICK: S_CLOCK looping over a turn's
// last fifteen seconds, what stops it, what brings it back, and the bounce at
// the run-out (lib/game/battle/clockTick.ts, audio/clockTick.ts).
//
// The source is `anim/clock-tick.md` in the disasm repo, the block
// 0x4907E6..0x490960 read whole, and `turns/clock-hold.md` for the hold. A
// headless engine plays the turn and the sound half reads its snapshot once a
// step, as the scene does once a frame (three/battle/show.ts); what is
// asserted is what the bank is asked to play.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import type { BrainPort } from '../src/lib/game/brainPort'
import { tickAt } from '../src/lib/game/clockTick'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { kill } from '../src/lib/game/health'
import { SKILL } from '../src/lib/game/skills'
import { BATTLE_SOUNDS, DRONE } from '../src/renderer/src/audio/battle'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Pool } from '../src/renderer/src/audio/channels'
import { createClockTick } from '../src/renderer/src/audio/clockTick'
import type { ClockTick } from '../src/renderer/src/audio/clockTick'
import { createEars } from '../src/renderer/src/audio/ears'
import type { Ears } from '../src/renderer/src/audio/ears'
import { loudness } from '../src/renderer/src/audio/placing'
import { asksFor } from './askingBrain'
import { terrain, terrainBlocks } from './fixture'
import { tellingBank } from './listening'
import type { Told } from './listening'

/** A MINE, the sapper's (lib/game/mines.ts). */
const MINE = 35

/** One loop the bank was asked for, and what it was last set to. */
interface Heard extends Pick<Told, 'name' | 'first' | 'now' | 'stopped'> {
  /** What was left on the clock when it started, seconds. */
  from: number
}

/** What it is heard at now: the mixer's curve over the volume it was last set
 * to, the knobs at the top (audio/mixer.ts). */
const level = (one: Heard): number => loudness(Math.round((one.now.gain ?? 1) * 100))

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  events: BattleEvent[]
  clock: ClockTick
  ears: Ears
  loops: Heard[]
  /** The one-shots, in order. */
  played: { name: string; gain: number; rate: number; pan: number | undefined }[]
  /** Somebody is talking. */
  speak: (up: boolean) => void
  step: () => void
  /** Steps until `done`. */
  until: (what: string, done: () => boolean, seconds?: number) => void
}

/** A building or a vehicle standing 400 ahead, its box 640 by 640, as
 * unit/doorway.spec.ts stands one. */
const inFront = (name: string): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 176,
    z: 400,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject

/**
 * A turn of `seconds` begun by a pig holding `skill`, the second side's one pig
 * 200 in front of it — near enough to heal or rob — and every sound asked for
 * kept. With a `mount` that thing stands in front of the acting pig instead.
 */
const scene = (
  seconds: number,
  {
    skill = null,
    brain = null,
    computer = brain !== null,
    mount = null
  }: { skill?: number | null; brain?: BrainPort | null; computer?: boolean; mount?: string | null } = {}
): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 0, z: mount === null ? 200 : 3000, heading: 0 }
    ],
    turnSeconds: seconds
  })
  const [pig, other] = game.players.flatMap((player) => player.pigs)
  other.health = 10
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: mount === null ? [] : [inFront(mount)],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 28 })) as never,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => computer,
    ...(brain === null ? {} : { brain })
  })
  const loops: Heard[] = []
  const played: Scene['played'] = []
  const { bank, told } = tellingBank()
  let speaking = false
  const ears = createEars(
    () => ({
      ...bank,
      play(name, options = {}) {
        const voice = bank.play(name, options)
        const { gain = 1, rate = 1, pan } = options
        if (options.loop === true) {
          // The ambient airship drones over every battle (lib/game/ambientAirships.ts,
          // #670): a loop of its own, not the clock's, and left out of what is heard.
          if (name !== DRONE.sound) loops.push(Object.assign(told[told.length - 1], { from: game.timeLeft }))
        } else played.push({ name, gain, rate, pan })
        return voice
      }
    }),
    { speaking: () => speaking }
  )
  // Everything stands where the camera does: nothing here is about where.
  const here = { x: 0, y: 0, z: 0 }
  ears.attend({ listener: () => ({ at: here, yaw: 0 }), acting: () => game.currentPig.id, where: () => here, shake: () => {} })
  const clock = createClockTick(ears)
  bus.on(clock.listen)
  bus.on(createBattleAudio(ears).listen)
  const step = (): void => {
    engine.update(STEP_SECONDS)
    clock.update(engine.snapshot().clockTick)
  }
  // The opening's frame puts the first card up; the card is cut.
  step()
  game.cutTurnStart()
  if (skill !== null) {
    pig.carrying.push({ skill, amount: 2 })
    pig.holding = skill
  }
  return {
    game,
    engine,
    pig,
    events,
    clock,
    ears,
    loops,
    played,
    speak: (up) => void (speaking = up),
    step,
    until(what, done, limit = 60) {
      for (let spent = 0; spent < limit; spent += STEP_SECONDS) {
        if (done()) return
        step()
      }
      throw new Error(`${what}: not in ${limit} s`)
    }
  }
}

const last = <T>(list: readonly T[]): T => list[list.length - 1]

/** The loops of the tick still sounding. */
const sounding = (one: Scene): Heard[] => one.loops.filter((loop) => !loop.stopped)

/** Press FIRE, and let it go a step later: once the pig may act, since a press
 * made while the weapon is being drawn is lost (exe: weapons/fire/may-act.md,
 * 0x467A92..0x467AA2). */
const fire = (one: Scene): void => {
  one.step()
  one.until('the weapon drawn', () => one.engine.battle.view().mayAct, 5)
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
  one.step()
}

/** The skill taken out of the menu, which fires 53 and 55 (0x4935E3): the hand
 * and the word for it, as the battle's input gives them (ui/battle.ts). */
const choose = (one: Scene, skill: number): void => {
  one.pig.holding = skill
  one.engine.battle.announce({ kind: 'chose', skill })
  one.step()
}

test('R1, R2 the tick\'s volume and pitch by the time left', { tag: '@nodata' }, () => {
  // exe: anim/clock-tick.md § Every second from 15 down — none above 1500
  // hundredths (0x4908F2) and none at nought (0x490827); the volume
  // max(0, 1500 − L) / 5, at most 100 (0x49082D..0x490875); the pitch
  // 100 + max(0, 500 − L) / 10 (0x49087E..0x4908A9).
  expect(tickAt(15.01)).toBeNull()
  expect(tickAt(15)).toEqual({ volume: 0, pitch: 100 })
  expect(tickAt(14.5)).toEqual({ volume: 10, pitch: 100 })
  expect(tickAt(12)).toEqual({ volume: 60, pitch: 100 })
  expect(tickAt(10)).toEqual({ volume: 100, pitch: 100 })
  expect(tickAt(5)).toEqual({ volume: 100, pitch: 100 })
  // …both rounded down.
  expect(tickAt(14.46)).toEqual({ volume: 10, pitch: 100 })
  expect(tickAt(4.91)).toEqual({ volume: 100, pitch: 100 })
  expect(tickAt(4.9)).toEqual({ volume: 100, pitch: 101 })
  expect(tickAt(1)).toEqual({ volume: 100, pitch: 140 })
  expect(tickAt(0.01)).toEqual({ volume: 100, pitch: 149 })
  expect(tickAt(0)).toBeNull()
})

test('R1 the mixer: silent under 10, then 35 hundredths of a decibel a point', { tag: '@nodata' }, () => {
  // exe: 0x43DFBE..0x43DFDA — −31.5 dB at 10, −14 dB at 60, 0 dB at 100.
  expect(loudness(9)).toBe(0)
  expect(20 * Math.log10(loudness(10))).toBeCloseTo(-31.5, 9)
  expect(20 * Math.log10(loudness(60))).toBeCloseTo(-14, 9)
  expect(loudness(100)).toBe(1)
})

test('R1 with 15 s left the tick loops right of centre, heard from 14.5 s and full at 10', { tag: '@nodata' }, () => {
  const one = scene(16)
  one.until('the last fifteen seconds', () => one.game.timeLeft <= 15.02)
  expect(one.loops).toEqual([])
  let firstHeard: number | null = null
  let full: number | null = null
  one.until('ten seconds left', () => {
    const gain = one.loops.length === 0 ? 0 : level(one.loops[0])
    if (firstHeard === null && gain > 0) firstHeard = one.game.timeLeft
    if (full === null && gain === 1) full = one.game.timeLeft
    return one.game.timeLeft < 9.9
  })
  // exe: 0x4908F2..0x490924 — S_CLOCK (0x5F) started at 1500 left, pan 50,
  // looping, and one play for the whole of it: the handle is kept.
  expect(one.loops).toHaveLength(1)
  const [tick] = one.loops
  expect(tick.name).toBe('S_CLOCK')
  expect(tick.first.pan).toBe(50)
  // exe: 0x490924 — argument 7 is −1: one of the four kept channels.
  expect(tick.first.pool).toBe(Pool.Kept)
  expect(tick.from).toBeCloseTo(15, 1)
  expect([tick.first.gain, tick.first.rate]).toEqual([0, 1])
  // exe: 0x49082D — a volume of 10, the first the mixer lets through, at 14.5 s
  // left, and 100 at 10 s.
  expect(firstHeard).not.toBeNull()
  expect(firstHeard!).toBeCloseTo(14.5, 1)
  expect(full!).toBeCloseTo(10, 1)
  expect(tick.stopped).toBe(false)
})

test('R2 from 5 s left the same loop runs faster and higher, to nearly half as fast again', { tag: '@nodata' }, () => {
  const one = scene(6)
  const at = (seconds: number): number | undefined => {
    one.until(`${seconds} s left`, () => one.game.timeLeft <= seconds)
    return last(one.loops).now.rate
  }
  expect(at(5)).toBe(1)
  // exe: 0x49087E..0x4908A9 — a point of pitch every tenth of a second.
  expect(at(4)).toBeCloseTo(1.1, 2)
  expect(at(2)).toBeCloseTo(1.3, 2)
  expect(at(0.05)).toBeCloseTo(1.49, 2)
  expect(one.loops).toHaveLength(1)
})

test('R3 the run-out stops the tick and plays one P_BOUNCE, a little high, on the same side', { tag: '@nodata' }, () => {
  const one = scene(3)
  one.until('the run-out', () => one.events.some((event) => event.kind === 'clockRanOut'))
  expect(sounding(one)).toEqual([])
  // exe: 0x490033..0x490049 — 0x2E P_BOUNCE, volume 100, pan 50, pitch 130.
  const bounce = { name: 'P_BOUNCE', gain: 1, rate: 1.3, pan: 50 }
  expect(one.played.filter((play) => play.name === 'P_BOUNCE')).toEqual([bounce])
  // exe: 0x48FFFF — once a turn: the beat the turn ends through adds none, and
  // no tick comes back in it.
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.played.filter((play) => play.name === 'P_BOUNCE')).toEqual([bounce])
  expect(one.loops).toHaveLength(1)
})

test('R4 FIRE stops the tick for the rest of the turn', { tag: '@nodata' }, () => {
  const one = scene(9, { skill: SKILL.RIFLE })
  fire(one)
  // exe: 0x493B50, 0x490807, 0x4942A2 — the press raises the hold and the fire
  // stops the tick; 7 RIFLE's record never lets the hold go.
  expect(one.loops.map((loop) => loop.stopped)).toEqual([true])
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.loops).toHaveLength(1)
  // …and the turn ended by the shot has no run-out, so no bounce (0x48FFF9).
  expect(one.played.some((play) => play.name === 'P_BOUNCE')).toBe(false)
})

for (const [name, skill] of [
  ['35 MINE', MINE],
  ['52 HEALING HANDS', SKILL.HEALING_HANDS],
  ['54 PICK POCKET', SKILL.PICK_POCKET],
  ['50 JETPACK', SKILL.JETPACK]
] as const) {
  test(`R4 ${name} gives the turn back, and the tick starts over at the level of the time left`, { tag: '@nodata' }, () => {
    const one = scene(9, { skill })
    fire(one)
    expect(sounding(one)).toEqual([])
    const heldAt = one.game.timeLeft
    one.until('the tick again', () => sounding(one).length === 1, 5)
    // exe: 0x479FAF lets the hold go at the shot, and 0x4908E8..0x490929 starts
    // a tick from the top of the file at that step's volume and pitch.
    expect(one.loops).toHaveLength(2)
    expect(one.loops[1].from).toBeCloseTo(heldAt, 1)
    expect([one.loops[1].first.gain, one.loops[1].first.rate]).toEqual([1, 1])
  })
}

for (const mount of ['TANK', 'SHELTER'] as const) {
  test(`R4 going into a ${mount} does not stop the tick`, { tag: '@nodata' }, () => {
    const one = scene(9, { mount })
    one.step()
    expect(sounding(one)).toHaveLength(1)
    one.engine.battle.action(ActionPress.DoorOrPutAway)
    one.until('inside', () => one.engine.battle.view().inside !== null, 5)
    one.step()
    // exe: anim/clock-tick.md § What stops it — the door's 60 and 61 never pass
    // the press, and their records (+0x1D = 0) pass the fire routine's stop.
    expect(one.loops).toHaveLength(1)
    expect(one.loops[0].stopped).toBe(false)
    expect(one.events).toContainEqual(expect.objectContaining({ kind: 'shot', skill: mount === 'TANK' ? 60 : 61 }))
  })
}

for (const [name, skill] of [
  ['53 MEDIC', SKILL.MEDIC],
  ['55 HIDE', SKILL.HIDE]
] as const) {
  test(`${name} cuts the tick for one step, and it starts over and goes on to the next turn`, { tag: '@nodata' }, () => {
    const one = scene(6)
    one.pig.carrying.push({ skill, amount: 2 })
    one.step()
    choose(one, skill)
    // exe: 0x4942A2..0x4942C9 — the fire routine stops it (record +0x1D = 1)…
    expect(one.loops.map((loop) => loop.stopped)).toEqual([true])
    let silent = 1
    while (sounding(one).length === 0 && silent < 60) {
      one.step()
      silent++
    }
    // exe: 0x4908E8..0x490929, turns/clock-hold.md § 53 MEDIC and 55 HIDE — …and
    // the next step, 40 ms on, starts a new one: no press raised the hold.
    expect(silent * STEP_SECONDS).toBeGreaterThan(0.03)
    expect(silent * STEP_SECONDS).toBeLessThan(0.07)
    expect(one.loops).toHaveLength(2)
    // …which sounds on through the gesture and the wait after it, at the pitch
    // of a clock still running (0x49087E..0x4908A9), until `Game::NextTurn`
    // (0x48F53F).
    let through = 0
    one.until('the next turn', () => {
      if (one.game.currentPig !== one.pig) return true
      expect(sounding(one), 'the tick, all the way to the handover').toHaveLength(1)
      through++
      return false
    })
    expect(through * STEP_SECONDS).toBeGreaterThan(1)
    expect(one.loops[1].now.rate, 'under five seconds, and falling').toBeGreaterThan(1.05)
    expect(one.loops).toHaveLength(2)
    expect(one.loops[1].stopped).toBe(true)
  })
}

test('the computer\'s 55 HIDE starts the tick over on the step that cuts it', { tag: '@nodata' }, () => {
  const one = scene(9, { brain: asksFor(SKILL.HIDE) })
  one.until('55 asked for', () => one.pig.holding === SKILL.HIDE, 5)
  // exe: 0x4906A7 — the computer fires ahead of the step's own tick block, so
  // the stop and the new tick are the same step's.
  expect(one.loops.map((loop) => loop.stopped)).toEqual([true, false])
})

test('a blow on a pig in its MEDIC stops the tick for good: the turn is ending', { tag: '@nodata' }, () => {
  const one = scene(9)
  one.step()
  choose(one, SKILL.MEDIC)
  one.until('the tick again', () => sounding(one).length === 1, 1)
  one.engine.battle.announce({
    kind: 'damaged',
    at: { x: 0, y: 0, z: 0 },
    pig: one.pig.id,
    amount: 1,
    blow: true
  })
  one.step()
  // exe: 0x467C56 → `Game::EndTurn`, which raises the hold (0x4944B0, 0x490807).
  expect(sounding(one)).toEqual([])
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.loops).toHaveLength(2)
})

test('a death in its MEDIC stops it too', { tag: '@nodata' }, () => {
  const one = scene(9)
  one.step()
  choose(one, SKILL.MEDIC)
  one.until('the tick again', () => sounding(one).length === 1, 1)
  kill(one.pig, one.engine.battle.announce)
  // exe: turns/clock-hold.md — a death ends the turn through `Game::EndTurn`,
  // which raises the hold (0x4944B0).
  one.until('the tick stopped', () => sounding(one).length === 0, 5)
  expect(one.game.currentPig).toBe(one.pig)
  expect(one.loops).toHaveLength(2)
})

test('R5 a pause in a player\'s own turn stops the tick, and play starts a new one', { tag: '@nodata' }, () => {
  const one = scene(9)
  one.until('four seconds left', () => one.game.timeLeft <= 4)
  one.clock.pauseOpened()
  // exe: 0x4907F5 — mode 8 takes the stop arm.
  expect(sounding(one)).toEqual([])
  one.step()
  // exe: 0x4908E8..0x490929 — from the top of the file, at that moment's level.
  expect(one.loops).toHaveLength(2)
  expect(one.loops[1].first.gain).toBe(1)
  expect(one.loops[1].first.rate).toBeCloseTo(1.1, 2)
})

test('R5, R6 the tick plays on the computer\'s turn, and a pause there leaves it', { tag: '@nodata' }, () => {
  const one = scene(9, { computer: true })
  expect(one.events).toContainEqual(expect.objectContaining({ kind: 'turnBegan', computer: true }))
  one.step()
  // exe: anim/clock-tick.md § When the block runs — it reads nothing of sides.
  expect(sounding(one)).toHaveLength(1)
  one.clock.pauseOpened()
  // exe: 0x4903C1, 0x490402 — every step of that pause returns before the
  // block, so the handle is kept; the unmute gives the same tick back
  // (0x43A701). The silence itself is the ears' mute (audio/ears.ts).
  expect(sounding(one)).toHaveLength(1)
  one.clock.update(one.engine.snapshot().clockTick)
  expect(one.loops).toHaveLength(1)
})

test('R6 a quarter quieter while a pig or the sergeant speaks, the bounce too', { tag: '@nodata' }, () => {
  const one = scene(6)
  one.step()
  expect(level(one.loops[0])).toBe(1)
  one.speak(true)
  one.step()
  // exe: 0x43C48E..0x43C4B7 — three quarters of the volume, each step, before
  // the mixer.
  expect(level(one.loops[0])).toBe(loudness(75))
  one.speak(false)
  one.step()
  expect(level(one.loops[0])).toBe(1)
  one.speak(true)
  one.until('the run-out', () => one.events.some((event) => event.kind === 'clockRanOut'))
  // exe: 0x43A8B9..0x43A8E7 — the same cut at the play.
  expect(one.played.find((play) => play.name === 'P_BOUNCE')?.gain).toBe(0.75)
})

test('R7 a charge\'s fuse is silent: the only tick is the turn\'s own four seconds', { tag: '@nodata' }, () => {
  const one = scene(60, { skill: SKILL.TNT })
  const before = one.played.length
  fire(one)
  one.until('the clock run out', () => one.events.some((event) => event.kind === 'clockRanOut'))
  // The clock cut to four seconds (0x4945D9) ticks like any turn's last four.
  expect(one.loops.map((loop) => [loop.name, loop.stopped])).toEqual([['S_CLOCK', true]])
  expect(one.loops[0].from).toBeCloseTo(4, 1)
  expect(one.engine.snapshot().lobs.some((lob) => lob.fuse > 0)).toBe(true)
  one.until('the charge gone off', () => one.events.some((event) => event.kind === 'blasted'))
  // exe: weapons/laid-charge-rest.md, 0x4369E3, 0x436A62 — a laid charge waits
  // in states 0 and 1, and neither plays anything.
  const during = one.played.slice(before).map((play) => play.name)
  expect(during).not.toContain('S_CLOCK')
  expect(during).not.toContain('L_MINETR')
  expect(one.loops).toHaveLength(1)
  for (const cue of Object.values(BATTLE_SOUNDS)) expect(cue.sound).not.toBe('S_CLOCK')
})

test('the battle put away stops the tick', { tag: '@nodata' }, () => {
  const one = scene(9)
  one.step()
  one.ears.silence()
  // exe: 0x43C430 at 0x47E466 — the level loop's exit stops every channel.
  expect(sounding(one)).toEqual([])
})
