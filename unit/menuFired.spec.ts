// PHASE 002 (domain) — 53 MEDIC and 55 HIDE, FIRED BY THE SKILL MENU: SELECT
// itself starts them, no press of FIRE is made, and so nothing holds the turn
// clock through them (issue #959).
//
// The source is `turns/clock-hold.md` § 53 MEDIC and 55 HIDE in the disasm
// repo. The player's half goes through the real skill menu and the battle's own
// input pass (ui/skillMenu.ts, input/battleInput.ts), and the battle is stepped
// one engine step at a time.

import { expect, test } from '@playwright/test'

import type { BrainPort } from '../src/lib/game/brainPort'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { FIRST_AID_POINTS } from '../src/lib/game/firstAid'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig, kill, maxHealthFor } from '../src/lib/game/health'
import { give } from '../src/lib/game/inventory'
import { Command } from '../src/lib/game/network/frameRecord'
import type { BattleCommand } from '../src/lib/game/network/frameRecord'
import { SARGE_CLOCK } from '../src/lib/game/sargeMultiplayer'
import { SKILL } from '../src/lib/game/skills'
import { createCommandTape, playCommands, tapedBattle, tapedSkills } from '../src/renderer/src/input/commandTape'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import { listed, walkTo } from './menuWalk'
import { asksFor } from './askingBrain'
import { terrain, terrainBlocks } from './fixture'

/** The HERO, whose kit carries both (lib/game/kits.ts). */
const HERO = 14
/** Clip 81's length in the install's art, frames (`weapons/fire/press-camera.md`
 * § How long it lasts). */
const CLIP_FRAMES = 53

/** The two skills the SELECT tail fires that a menu ever holds. */
const FIRED = [
  ['53 MEDIC', SKILL.MEDIC],
  ['55 HIDE', SKILL.HIDE]
] as const

/** The app's input layer hangs its controller on `window.pow` as it is
 * imported (input/controller.ts): Node is handed a window first. */
const withWindow = (): void => {
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
}

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  other: Pig
  heard: BattleEvent[]
  step(count?: number): void
  /** Steps until `done`; how many. */
  until(what: string, done: () => boolean): number
  /** The skill menu opened, the cursor put on `skill` and SELECT pressed, all
   * by the keys. Answers the frame's record, as a network battle sends it. */
  choose(skill: number): Promise<BattleCommand[]>
}

interface Options {
  /** The turn's length, seconds. */
  seconds: number
  /** The computer's brain on the acting side, or null for a player's. */
  brain: BrainPort | null
  /** How many players the game is for. */
  players: number
}

/** A HERO forty points short of its health, its turn begun and its hands
 * empty; the other side's two pigs stand well away. */
const scene = ({ seconds = 60, brain = null, players = 1 }: Partial<Options> = {}): Scene => {
  const game = new Game(
    {
      players: [
        { name: 'A', pigNames: ['acting'] },
        { name: 'B', pigNames: ['other', 'another'] }
      ],
      spawns: [
        { x: 0, z: 0, heading: 0, pigClass: HERO },
        { x: 0, z: 5000, heading: 0 },
        { x: 3000, z: 5000, heading: 0 }
      ],
      turnSeconds: seconds
    },
    players
  )
  const [pig, other] = game.players.flatMap((player) => player.pigs)
  for (const [, skill] of FIRED) give(pig.carrying, skill, 1)
  pig.health = maxHealthFor(pig.record) - 40
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, () => ({ frameCount: CLIP_FRAMES })) as never,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => brain !== null && side === 0,
    ...(brain === null ? {} : { brain })
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  // The opening's frame puts the first card up; the card is cut.
  step()
  game.cutTurnStart()
  return {
    game,
    engine,
    pig,
    other,
    heard,
    step,
    until(what, done) {
      for (let k = 0; k < 3600; k++) {
        if (done()) return k
        step()
      }
      throw new Error(`not in a minute: ${what}`)
    },
    async choose(skill) {
      withWindow()
      const { createBattleInput } = await import('../src/renderer/src/input/battleInput')
      const { controller } = await import('../src/renderer/src/input/controller')
      controller.releaseAll()
      const tape = createCommandTape()
      const menu = tapedSkills(createSkillMenu(), () => tape)
      const driven = tapedBattle(engine.battle, tape)
      const input = createBattleInput({
        battle: () => driven,
        game: () => game,
        // As the battle's screen hands them over (ui/battle.ts).
        emit: (event) => {
          tape.put({ c: Command.Announce, event })
          engine.battle.announce(event)
        },
        skills: menu,
        hold: (held) => {
          tape.put({ c: Command.Hold, skill: held })
          game.currentPig.holding = held
        },
        up: () => true,
        drives: () => true,
        chatKey: () => {},
        paused: () => false,
        togglePause: () => {},
        pauseVerb: () => {}
      })
      input.poll()
      controller.tap('skills')
      input.poll()
      expect(menu.open(), 'the skill menu opened').toBe(true)
      const cell = listed(menu).indexOf(skill)
      if (cell < 0) throw new Error(`${skill} is not in the menu`)
      walkTo(menu, cell)
      // SELECT, which is FIRE's key in the menu.
      controller.tap('fire')
      input.poll()
      controller.releaseAll()
      return tape.take()
    }
  }
}

/** Steps to the handover, with what `each` saw on every one of them. */
const toTheHandover = (one: Scene, each: () => void = () => {}): number =>
  one.until('the next turn', () => {
    if (one.game.currentPig !== one.pig) return true
    each()
    return false
  })

/** What the pig's gesture comes to: the kit's points put on, or the bush. */
const acted = (one: Scene): boolean => one.heard.some((event) => event.kind === 'healed' || event.kind === 'hid')

/** How many times the turn's clock has been heard to run out. */
const bounces = (one: Scene): number => one.heard.filter((event) => event.kind === 'clockRanOut').length

for (const [name, skill] of FIRED) {
  test(`R0 WHEN ${name} is chosen in the skill menu THEN it goes off at once, with no FIRE, and there is no going back`, { tag: '@nodata' }, async () => {
    const one = scene()
    await one.choose(skill)
    // exe: mode 11 comes at the end of the fire routine the choice itself calls
    // (0x494377, 0x494584): nothing can be done between it and the step.
    expect(one.engine.battle.situation().locked, 'the pig given up on the choice').toBe(true)
    one.step()
    // exe: turns/clock-hold.md § 53 MEDIC and 55 HIDE — the SELECT tail
    // 0x493580 sends both (the byte map 0x493604) to 0x4935E3, whose call
    // 0x4935E5 is the fire routine: `Pig::Fire` puts the press view up
    // (0x469501, 0x469518) and the game goes to mode 11.
    expect(one.engine.battle.view().pressing, 'the press view').toBe(true)
    // …53's with its mutter (0x469518), 55's silent (0x469501).
    expect(one.heard.filter((event) => event.kind === 'muttered')).toHaveLength(skill === SKILL.MEDIC ? 1 : 0)
    // FIRE then finds the pig in its gesture (`Pig::MayAct`, 0x467AA4), and adds
    // nothing.
    one.engine.battle.setFiring(true, true)
    one.step()
    one.engine.battle.setFiring(false, false)
    // exe: mode 11, then 13, and never 6 again in the turn (0x494632..0x494641):
    // no menu opens and nothing else is taken in hand.
    toTheHandover(one, () => expect(one.engine.battle.situation().locked).toBe(true))
    expect(one.heard.filter((event) => event.kind === 'clip' && event.index === 81)).toHaveLength(1)
    if (skill === SKILL.HIDE) expect(one.pig.hidden).toBe(true)
    // exe: 0x47BF8A — fifty points at most, here the forty missing.
    else expect(one.pig.health).toBe(maxHealthFor(one.pig.record))
    expect(FIRST_AID_POINTS).toBeGreaterThanOrEqual(40)
  })

  test(`R1 WHEN ${name} is chosen THEN the turn clock runs on, step by step, to the next turn`, { tag: '@nodata' }, async () => {
    const one = scene()
    await one.choose(skill)
    // A foe left under twenty points this turn, which the camera goes to once
    // all is still: mode 16 (0x49780B..0x497868).
    one.other.health = 10
    hurtPig(one.other, 5, false, one.engine.battle.announce)
    one.engine.battle.announce({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, pig: one.other.id, amount: 5, blow: true })
    const seen = { gesture: 0, wait: 0, watch: 0 }
    let left = one.game.timeLeft
    // exe: turns/clock-hold.md § 53 MEDIC and 55 HIDE — the press that raises
    // the hold, 0x493B50, is never run, `Game::EndTurn` neither (mode 13 comes
    // from 0x494641), and none of modes 11, 13, 15 and 16 holds the clock by
    // its number (0x48FECD..0x48FEFA).
    one.step()
    toTheHandover(one, () => {
      expect(left - one.game.timeLeft, 'one step off the clock').toBeCloseTo(STEP_SECONDS, 9)
      left = one.game.timeLeft
      const { walkAway, hurtWatch } = one.engine.battle.view()
      if (hurtWatch !== null) seen.watch++
      else if (walkAway !== null) seen.wait++
      else seen.gesture++
    })
    expect(seen.gesture, 'steps in the gesture').toBeGreaterThan(60)
    expect(seen.wait, 'steps in the wait after it').toBeGreaterThan(20)
    expect(seen.watch, 'steps watching the hurt pig').toBeGreaterThan(60)
  })

  test(`R1 the clock runs through the look at a dying pig and the sergeant's word on it too, after ${name}`, { tag: '@nodata' }, async () => {
    const one = scene()
    await one.choose(skill)
    one.step()
    kill(one.other, one.engine.battle.announce)
    // The acting side ahead on health, or he says nothing (0x4983CD).
    for (const pig of one.game.players[1].pigs) pig.health = Math.min(pig.health, 10)
    let left = one.game.timeLeft
    let watched = 0
    let remarked = 0
    // exe: 0x4977FC, mode 15, and the remark's mode 13 (0x4978CD); neither
    // holds it (0x48FECD..0x48FEFA).
    one.step()
    toTheHandover(one, () => {
      expect(left - one.game.timeLeft).toBeCloseTo(STEP_SECONDS, 9)
      left = one.game.timeLeft
      if (one.engine.battle.view().hurtWatch !== null) watched++
      if (one.engine.battle.view().sergeant) remarked++
    })
    expect(watched, 'steps watching the body').toBeGreaterThan(60)
    // No line plays here to hold it past its floor (lib/game/sergeant.ts).
    expect(remarked, 'steps of the remark').toBeGreaterThan(0)
  })

  // A run-out in each of the two. Both have ten frames of fuse and 53's wait is
  // longer than 55's, the heal's number rising for a second.
  for (const [where, seconds] of [
    ['the gesture', 1],
    ['the wait after it', skill === SKILL.MEDIC ? 3.8 : 2.8]
  ] as const) {
    test(`R2 WHEN the clock runs out in ${where} of ${name} THEN it bounces once and changes nothing else`, { tag: '@nodata' }, async () => {
      const long = scene()
      await long.choose(skill)
      const whole = toTheHandover(long)

      const one = scene({ seconds: 20 })
      one.game.hurryTurn(seconds)
      await one.choose(skill)
      let waitingAtRunOut: boolean | null = null
      const steps = toTheHandover(one, () => {
        if (bounces(one) === 0) return
        if (waitingAtRunOut === null) waitingAtRunOut = one.engine.battle.view().walkAway !== null
        // exe: 0x4901A4..0x4901D2 — the clock held at its end.
        expect(Math.max(0, one.game.timeLeft)).toBe(0)
      })
      // exe: 0x48FFF9..0x490049 — P_BOUNCE, once a turn (`[game+0x4F9]`).
      expect(bounces(one)).toBe(1)
      expect(waitingAtRunOut, 'where the run-out came').toBe(where !== 'the gesture')
      // exe: 0x4901E3, 0x494334, 0x494340 — both bytes it would raise are up
      // already: the heal or the bush still comes at the clip's end…
      expect(acted(one)).toBe(true)
      // …and the turn passes after the same fifteen quiet frames (0x4952BC).
      expect(steps).toBe(whole)
    })
  }

  test(`${name} fires the same on every machine of a network battle, off the frame's record`, { tag: '@nodata' }, async () => {
    const here = scene()
    const there = scene()
    const record = await here.choose(skill)
    const { controller } = await import('../src/renderer/src/input/controller')
    controller.releaseAll()
    playCommands(record, {
      battle: there.engine.battle,
      skills: createSkillMenu(),
      emit: there.engine.battle.announce,
      hold: (held) => {
        there.game.currentPig.holding = held
      }
    })
    for (let k = 0; k < 300; k++) {
      here.step()
      there.step()
      expect(JSON.stringify(there.engine.snapshot())).toBe(JSON.stringify(here.engine.snapshot()))
    }
    expect(acted(there)).toBe(true)
  })
}

test('R0 WHEN any other skill is chosen THEN it is only taken in hand', { tag: '@nodata' }, async () => {
  // exe: 0x493604 — bytes 5 and the rest: the bare return 0x4935EA. Left out are
  // 63 MAP VIEW, which opens its view, and 60, 61 and 66, which no menu holds
  // (skills/menu.md).
  for (let skill = 1; skill <= SKILL.SKIP_TURN; skill++) {
    if (skill === SKILL.MEDIC || skill === SKILL.HIDE || skill === 60 || skill === 61 || skill === 63) continue
    const one = scene()
    if (skill !== SKILL.SKIP_TURN) give(one.pig.carrying, skill, 3)
    const slots = JSON.stringify(one.pig.carrying)
    await one.choose(skill)
    expect(one.engine.battle.situation().locked, `the pig given up for ${skill}`).toBe(false)
    one.step(120)
    expect(one.pig.holding, `skill ${skill} in hand`).toBe(skill)
    expect(one.game.currentPig, `the turn after skill ${skill}`).toBe(one.pig)
    expect(one.engine.battle.view().pressing, `the press view for ${skill}`).toBe(false)
    expect(one.engine.battle.view().firing, `a shot of ${skill}`).toBeNull()
    expect(one.engine.battle.view().walkAway).toBeNull()
    expect(JSON.stringify(one.pig.carrying), `what is left of ${skill}`).toBe(slots)
  }
})

test('#1446 R2 WHEN SKIP TURN is chosen from its cell and fired THEN the turn is over', { tag: '@nodata' }, async () => {
  const one = scene()
  await one.choose(SKILL.SKIP_TURN)
  one.until('SKIP TURN is out', () => one.engine.battle.view().readying <= 0 && one.engine.battle.view().holding === SKILL.SKIP_TURN)
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
  // exe: 0x468F13 — cell 15 is {65, -1, 2}, a state SELECT takes (0x493333).
  toTheHandover(one)
  expect(one.game.timeLeft, 'not by the clock').toBeGreaterThan(0)
  expect(bounces(one)).toBe(0)
})

test('a crate the map drops still holds the clock through them', { tag: '@nodata' }, async () => {
  const one = scene()
  one.engine.battle.announce({ kind: 'crateHeldClock', id: 7 })
  await one.choose(SKILL.HIDE)
  const at = one.game.timeLeft
  one.step(30)
  expect(one.engine.battle.view().pressing, '55 went off').toBe(true)
  // exe: turns/clock-hold.md § 53 MEDIC and 55 HIDE — the one hold that can
  // meet them is the script's crate, up (0x4A7A5F) until it is down (0x466421).
  expect(one.game.timeLeft).toBe(at)
  one.engine.battle.announce({ kind: 'crateFreedClock', id: 7 })
  one.step(30)
  expect(at - one.game.timeLeft).toBeCloseTo(30 * STEP_SECONDS, 6)
})

test('the sergeant says no "hurry up" over a gesture', { tag: '@nodata' }, async () => {
  const hurried = (one: Scene): number =>
    one.heard.filter((event) => event.kind === 'sergeant' && event.section === SARGE_CLOCK).length
  const free = scene({ players: 2 })
  free.game.hurryTurn(10.5)
  free.step(60)
  expect(hurried(free), 'the same clock in normal play').toBe(1)
  const one = scene({ players: 2 })
  one.game.hurryTurn(10.5)
  await one.choose(SKILL.HIDE)
  // exe: turns/sarge-multiplayer.md § The clock — the block is modes 6 and 10's
  // alone (0x4915CF, 0x491745), and the gesture is mode 11, then 13.
  toTheHandover(one)
  expect(hurried(one)).toBe(0)
})

test('R3 WHEN the computer asks for 55 HIDE THEN its request fires it, and the clock runs on', { tag: '@nodata' }, () => {
  const one = scene({ brain: asksFor(SKILL.HIDE) })
  // exe: 0x47D7D2 — a computer's pig that holds 55 starts the battle hidden,
  // and the per-turn pass that drops it runs only after the first handover
  // (0x470425): 55 goes off on this one all the same (0x47D0C3).
  expect(one.pig.hidden).toBe(true)
  one.until('55 in hand', () => one.pig.holding === SKILL.HIDE)
  // exe: 0x4906A7 — the request goes down the SELECT tail, on that same step:
  // no FIRE from the computer.
  expect(one.engine.battle.view().pressing).toBe(true)
  let left = one.game.timeLeft
  one.step()
  toTheHandover(one, () => {
    expect(left - one.game.timeLeft).toBeCloseTo(STEP_SECONDS, 9)
    left = one.game.timeLeft
  })
  expect(one.heard.filter((event) => event.kind === 'clip' && event.index === 81)).toHaveLength(1)
  expect(one.pig.hidden).toBe(true)
})

test('R3 WHEN the computer asks for another skill THEN it is only taken in hand', { tag: '@nodata' }, () => {
  const one = scene({ brain: asksFor(SKILL.SKIP_TURN) })
  one.until('65 in hand', () => one.pig.holding === SKILL.SKIP_TURN)
  one.step(120)
  // exe: 0x493604 — byte 5 of the map, the bare return.
  expect(one.game.currentPig).toBe(one.pig)
  expect(one.pig.holding).toBe(SKILL.SKIP_TURN)
})
