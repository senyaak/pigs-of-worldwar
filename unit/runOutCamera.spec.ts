// PHASE 002 (domain) — THE TURN CLOCK RUNNING OUT: where the camera goes, how
// a turn with a TNT still lying is ended, and what a gesture's tail does to it
// (lib/game/battle/runOut.ts, lib/game/chargeCamera.ts, lib/game/blastCamera.ts).
//
// The source is the disasm repo's `turns/run-out-camera.md` — the run-out's arm
// 0x48FFF9..0x4900A2, its deferral 0x4900FF..0x4901E3 and `Game::EndTurn`
// 0x494430 — with `weapons/fire/press-camera.md` for the view of the charge. A
// headless engine plays each turn, and what is asserted is what its snapshot
// tells the screen.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createChargeCamera } from '../src/lib/game/chargeCamera'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Lobbed } from '../src/lib/game/grenade'
import { HAND_LOOK } from '../src/lib/game/handLook'
import { HandRow } from '../src/lib/game/handRow'
import { hurtPig, kill } from '../src/lib/game/health'
import type { TargetPose } from '../src/lib/game/homingAim'
import type { Point } from '../src/lib/game/pose'
import { SKILL } from '../src/lib/game/skills'
import type { BattleSnapshot } from '../src/lib/game/snapshot'
import { terrain, terrainBlocks } from './fixture'

const MINE = 35
const BIG_MINE = 36
const SUPER_TNT = 38
const HOMING_MISSILE = 34

/** What a mine or a charge leaves the pig, seconds: 400 hundredths, the skill
 * record's wait (exe: 0x4945C9..0x4945F7). */
const FOUR = 4

/** Where the screen's camera is told to stand, in the follow camera's frame:
 * x and z the ground, y height up; 4096ths. Anywhere the engine could not have
 * worked out for itself. */
const LENS: TargetPose = { camera: { x: -900, y: 1111, z: -1300 }, yaw: 800, pitch: 4000 }

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  other: Pig
  events: BattleEvent[]
  now: () => BattleSnapshot
  step: () => void
  until: (what: string, done: () => boolean, seconds?: number) => void
  /** How often this has been announced. */
  told: (kind: BattleEvent['kind']) => number
}

/** How long the clips the skills here play are, exe frames at 25 a second
 * (exe: weapons/fire/press-camera.md § How long it lasts): the mines' and the
 * charges' 77, the healing hands' 78, the pickpocket's 79. */
const CLIPS = new Map([
  [77, 28],
  [78, 74],
  [79, 51]
])

/** A turn of `seconds` begun by a pig holding `skill` on flat ground, the other
 * side's one pig `ahead` in front of it: near enough to heal or rob at 200, and
 * clear of a charge laid between them at 3000. */
const scene = (seconds: number, skill: number | null = null, ahead = 200): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0.7 },
      { x: ahead * Math.sin(0.7), z: ahead * Math.cos(0.7), heading: 0 }
    ],
    turnSeconds: seconds
  })
  const [pig, other] = game.players.flatMap((player) => player.pigs)
  other.health = 40
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, (_, clip) => ({ frameCount: CLIPS.get(clip) ?? 28 })) as never,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false
  })
  const step = (): void => {
    engine.update(STEP_SECONDS)
  }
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
    other,
    events,
    now: engine.snapshot,
    step,
    until(what, done, limit = 60) {
      for (let spent = 0; spent < limit; spent += STEP_SECONDS) {
        if (done()) return
        step()
      }
      throw new Error(`${what}: not in ${limit} s`)
    },
    told: (kind) => events.filter((event) => event.kind === kind).length
  }
}

/** Press FIRE once the weapon is out, and let it go a step later. */
const fire = (one: Scene): void => {
  one.step()
  one.until('the weapon drawn', () => one.engine.battle.view().mayAct, 5)
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
  one.step()
}

/** To the step the clock ran out on. */
const runOut = (one: Scene): void => one.until('the run-out', () => one.told('clockRanOut') > 0)

const nextTurn = (one: Scene): void => one.until('the next turn', () => one.game.currentPig !== one.pig)

// R1 — A CHARGE STILL LYING.

for (const [name, skill, half] of [
  // exe: turns/run-out-camera.md § What is still open, 0x437FC0 — a landed
  // charge's centre is on the ground plus its box's half-height: 64 for TNT's,
  // 96 for SUPER TNT's.
  ['37 TNT', SKILL.TNT, 64],
  ['38 SUPER TNT', SUPER_TNT, 96]
] as const) {
  test(`R1 ${name} lying as the clock runs out has the camera until it goes off, and then its blast has`, { tag: '@nodata' }, () => {
    const one = scene(60, skill, 3000)
    fire(one)
    one.until('the charge laid', () => one.now().lobs.length === 1)
    one.engine.battle.setLens(LENS)
    // exe: turns/run-out-camera.md § The TNT's four seconds — the four seconds
    // themselves are watched from mode 4, on the pig (0x494598..0x494631).
    one.until('the run-out', () => {
      if (one.told('clockRanOut') > 0) return true
      expect(one.now().charge).toBeNull()
      return false
    })
    const [charge] = one.now().lobs
    // exe: 0x49008F, 0x49009D — the camera's subject is the pig's parked shot,
    // in mode 0x10 on the step the time ran out.
    // exe: 0x4A0A99..0x4A0AB5 — looked at where its body is; 0x4A3965..0x4A3976
    // with 0x437FBD — a landed charge's turn is none, so the view comes to the
    // same side of it whichever way the pig that laid it faced: a yaw of 0,
    // this engine's quarter turn.
    expect(one.now().charge).toEqual({
      lob: charge.id,
      at: { x: charge.x, y: -half, z: charge.z },
      heading: Math.PI / 2
    })
    // exe: 0x494456 — `EndTurn` finds the charge and not the pig, and leaves the
    // view up; no other camera of the wait's is.
    expect(one.now().blast).toBeNull()
    expect(one.now().aftermath).toBeNull()
    // exe: turns/run-out-camera.md § The TNT's four seconds, 0x436DD0 — mode 13
    // waits for it, so the view stays for the rest of the fuse, about 55 to 62
    // exe frames.
    let held = 0
    one.until('the charge gone off', () => {
      if (one.now().lobs.length === 0) return true
      expect(one.now().charge?.lob).toBe(charge.id)
      expect(one.game.currentPig).toBe(one.pig)
      held += STEP_SECONDS / FRAME_SECONDS
      return false
    })
    expect(held).toBeGreaterThan(50)
    expect(held).toBeLessThan(66)
    // exe: 0x4357F9..0x435886 — the camera takes a marker at the blast in mode
    // 2, which stands where the view of the charge stood.
    expect(one.now().charge).toBeNull()
    expect(one.now().blast?.camera).toEqual(LENS.camera)
    nextTurn(one)
    expect(one.now().blast).toBeNull()
  })
}

/** A lob as the charge camera reads one. */
const lying = (at: Point): Lobbed => ({ id: 9, skill: SKILL.TNT, ...at, unturned: true, heading: 0.7, aim: 0 }) as unknown as Lobbed

/** Whoever laid it: the camera only hands it on. */
const LAYER = { id: 1 } as Pig

test('R1 a charge that ends under the camera, burst or doused, hands it on from where the screen has it', { tag: '@nodata' }, () => {
  const handed: Pig[] = []
  const camera = createChargeCamera({ blast: { burst: (pig) => void handed.push(pig) } })
  const charge = lying({ x: 10, y: -20, z: 30 })
  camera.take(charge, LAYER)
  camera.update({ all: () => [charge] })
  expect(camera.view()?.lob).toBe(charge.id)
  expect(handed).toEqual([])
  // exe: 0x4328C1..0x4357F9 — a doused one leaves its destructor through the
  // same join as one that went off, so nothing here asks which it was.
  camera.update({ all: () => [] })
  expect(camera.view()).toBeNull()
  expect(handed).toEqual([LAYER])
  // …once.
  camera.update({ all: () => [] })
  expect(handed).toHaveLength(1)
})

test('R1 a charge going off on the very step the time runs out still has the camera first', { tag: '@nodata' }, () => {
  const handed: Pig[] = []
  const camera = createChargeCamera({ blast: { burst: (pig) => void handed.push(pig) } })
  // exe: 0x47FB35 before 0x47FBD4 — the mode machine, whose head is the clock,
  // runs before the world step that sets the charge off.
  camera.take(lying({ x: 1, y: 2, z: 3 }), LAYER)
  camera.update({ all: () => [] })
  expect(handed).toEqual([LAYER])
  expect(camera.view()).toBeNull()
})

test('R1 a turn that ends another way leaves a lying charge alone', { tag: '@nodata' }, () => {
  const one = scene(60, SKILL.TNT, 3000)
  fire(one)
  one.until('the charge laid', () => one.now().lobs.length === 1)
  one.until('the pig handed back', () => one.engine.battle.view().mayAct || one.engine.battle.view().holding === null, 5)
  kill(one.pig, one.engine.battle.announce)
  // exe: 0x467D4F — a death ends the turn through `Game::EndTurn`, which knows
  // nothing of the parked shot: the one arm that reads it is the clock's,
  // 0x48FFF9..0x4900A2.
  let watched = 0
  one.until('the charge gone off', () => {
    if (one.now().lobs.length === 0) return true
    if (one.now().charge !== null || one.now().aftermath !== null) watched++
    return false
  })
  expect(one.told('clockRanOut')).toBe(0)
  expect(watched).toBe(0)
})

// R2 — NOTHING LYING.

test('R2 with empty hands the follow camera takes the pig from where the view stood, with no cut', { tag: '@nodata' }, () => {
  const one = scene(2)
  one.engine.battle.setLens(LENS)
  const resets = one.told('cameraReset')
  runOut(one)
  // exe: 0x49445E — mode 2, on the pig, from where the camera is: the handler's
  // opening moves nothing within 7000 of its subject (0x4A1538).
  const opened = one.now().blast
  expect(opened?.camera).toEqual(LENS.camera)
  expect(one.told('cameraReset')).toBe(resets)
  // exe: 0x4A1668..0x4A1682, 0x4A17DB — it turns onto the pig a sixth of what is
  // left a frame, and stands. The pig is at the origin, 1300 on and 900 across
  // from the lens: a yaw of 629 of 4096ths, 171 round from where it looked, and
  // the wait is fifteen frames at the least.
  let last = opened
  one.until('the next turn', () => {
    if (one.game.currentPig !== one.pig) return true
    last = one.now().blast
    expect(last?.camera).toEqual(LENS.camera)
    return false
  })
  expect(Math.abs((last?.yaw ?? 0) - 629)).toBeLessThan(171 * (5 / 6) ** 10)
  expect(one.now().blast).toBeNull()
})

for (const [name, skill] of [
  ['7 RIFLE', SKILL.RIFLE],
  ['11 SNIPER RIFLE', SKILL.SNIPER_RIFLE],
  ['19 GRENADE', SKILL.GRENADE]
] as const) {
  test(`R2 with ${name} in hand the weapon is put away and the view cuts to behind the pig, the aim key held or not`, { tag: '@nodata' }, () => {
    const one = scene(4, skill)
    one.engine.battle.setLens(LENS)
    one.step()
    one.until('the weapon drawn', () => one.engine.battle.view().mayAct, 3)
    one.engine.battle.setSighting(true)
    for (let at = 0; at < 20; at++) one.step()
    expect(one.now().sighting).toBe(true)
    const resets = one.told('cameraReset')
    runOut(one)
    // exe: 0x494466 → 0x493D2A..0x493D38 — the put-away stamps mode 4's blade
    // row and asks for mode 4 with the snap, after 0x49445E asked for mode 2.
    expect(one.now().blast).toBeNull()
    expect(one.now().handRow).toBe(HandRow.Blade)
    expect(one.told('cameraReset')).toBe(resets + 1)
    // …and the sight, and what it magnified, are the mode's that was left.
    for (let at = 0; at < 10; at++) {
      const { scoped, sighting, magnify } = one.now()
      expect({ scoped, sighting, magnify }).toEqual({ scoped: false, sighting: false, magnify: 1 })
      one.engine.battle.setSighting(true)
      one.step()
    }
    nextTurn(one)
  })
}

test('R2 with 34\'s targeting view up the turn ends at once, and the view goes back without a cut', { tag: '@nodata' }, () => {
  const one = scene(4, HOMING_MISSILE)
  one.until('the targeting view', () => one.now().target !== null, 3)
  const resets = one.told('cameraReset')
  runOut(one)
  // exe: 0x4900FF..0x49015A — mode 6 with no charge and no press puts nothing
  // off; 0x493CFC..0x493D0F — the view closed and mode 4 asked for with the glide.
  expect(one.now().target).toBeNull()
  expect(one.now().blast).toBeNull()
  expect(one.told('cameraReset')).toBe(resets)
  nextTurn(one)
})

test('R2 the look above the pig the put-away leaves goes on to the pig the turn\'s end looks at', { tag: '@nodata' }, () => {
  for (const [skill, look] of [
    // exe: 0x49FCED with 0x49F78C — mode 4's 0xAC is what mode 3 starts from…
    [SKILL.RIFLE, HAND_LOOK],
    // …and mode 2 has none to leave (0x49F794).
    [null, 0]
  ] as const) {
    const one = scene(3, skill)
    one.step()
    one.other.health = 5
    hurtPig(one.other, 1, false, one.engine.battle.announce)
    one.engine.battle.announce({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, pig: one.other.id, amount: 1, blow: true })
    runOut(one)
    one.until('the hurt pig looked at', () => one.now().visited !== null)
    expect(one.now().visited?.look).toBe(look)
  }
})

// R3, R4 — ONCE, AND NOT INSIDE A GESTURE.

for (const [name, skill] of [
  ['35 MINE', MINE],
  ['36 ANTI-P MINE', BIG_MINE]
] as const) {
  test(`R3, R4 the clock running out in ${name}'s clip leaves the pig its four seconds, and their end is silent`, { tag: '@nodata' }, () => {
    const one = scene(60, skill)
    // …its last: with another in hand it lays that by itself (unit/secondMine.spec.ts).
    one.pig.carrying.forEach((slot) => (slot.amount = 1))
    // Under four seconds at the press, and gone before the clip is over: from
    // the fuse's ten frames and the clip's ninth, where the mine goes down, to
    // its twenty-eighth (turns/run-out-camera.md § Q2).
    one.until('the weapon drawn', () => one.engine.battle.view().mayAct, 5)
    one.game.hurryTurn(0.3)
    fire(one)
    runOut(one)
    expect(one.now().pressing).toBe(true)
    // exe: 0x4901A4..0x4901E3 — put off: the pig is still in its clip.
    one.until('the clip over', () => one.game.timeLeft > 1, 3)
    expect(one.game.timeLeft).toBeGreaterThan(FOUR - 2 * STEP_SECONDS)
    expect(one.game.timeLeft).toBeLessThanOrEqual(FOUR)
    // exe: 0x494598..0x494631 — normal mode, four seconds afresh, the menu shut.
    expect(one.engine.battle.situation().menuShut).toBe(true)
    expect(one.now().pressing).toBe(false)
    const began = one.game.timeLeft
    let spent = 0
    one.until('their end', () => {
      if (one.game.timeLeft <= 0) return true
      expect(one.now().charge).toBeNull()
      expect(one.now().blast).toBeNull()
      spent += STEP_SECONDS
      return false
    })
    expect(spent).toBeCloseTo(began, 1)
    // exe: 0x48FFFF — `[game+0x4F9]` is still up: no second sound, and the
    // run-out's camera arm is passed over.
    expect(one.told('clockRanOut')).toBe(1)
    expect(one.now().charge).toBeNull()
    nextTurn(one)
    expect(one.told('clockRanOut')).toBe(1)
  })
}

test('R3 the next turn\'s clock is heard again', { tag: '@nodata' }, () => {
  const one = scene(2)
  runOut(one)
  nextTurn(one)
  one.game.cutTurnStart()
  // exe: 0x48FE1F, 0x48F66A — `[game+0x4F9]` goes down with the turn.
  one.until('the second run-out', () => one.told('clockRanOut') === 2, 10)
})

for (const [name, skill, done] of [
  ['52 HEALING HANDS', SKILL.HEALING_HANDS, 'healed'],
  ['54 PICK POCKET', SKILL.PICK_POCKET, 'stole']
] as const) {
  test(`R4 the clock running out in the tail of ${name} ends the turn after it, its view kept`, { tag: '@nodata' }, () => {
    const one = scene(60, skill)
    one.other.carrying.push({ skill: SKILL.RIFLE, amount: 1 })
    fire(one)
    // The clock is held until the hands land (exe: 0x479FAF); then the turn has
    // one step left.
    one.until('the hold let go', () => one.engine.snapshot().clockTick !== null || one.told(done) > 0, 5)
    one.game.hurryTurn(STEP_SECONDS / 2)
    const resets = one.told('cameraReset')
    one.step()
    expect(one.told('clockRanOut')).toBe(1)
    // exe: 0x4900FF..0x4901E3 — mode 11: put off. 0x494641, no camera call: the
    // press view holds through the gesture and the wait, to the next turn.
    let waited = 0
    one.until('the next turn', () => {
      if (one.game.currentPig !== one.pig) return true
      expect(one.now().pressing, 'the press view').toBe(true)
      expect(one.now().blast).toBeNull()
      waited += STEP_SECONDS
      return false
    })
    // exe: turns/aftermath.md, 0x4952BC — fifteen quiet frames at the least.
    expect(waited).toBeGreaterThan(0.6)
    expect(one.told('clockRanOut')).toBe(1)
    expect(one.told('cameraReset')).toBe(resets + 1)
  })
}
