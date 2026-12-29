// PHASE 002 (domain) — A WEAPON WHOSE RECORD DOES NOT AIM HOLDS ITS AIM AT 0.
//
// `[exe]` `ai/late-drop.md` § The fire's pitch step: on foot the draw's end
// copies the record's `+0x15` and asks `Pig::ChangeAimAngle` for a change of
// nothing (0x46E7E0..0x46E7EE), and that routine puts the aim of a weapon
// whose byte is not 1 to 0, there and on every aim key (0x46A8E0, 0x46A942).
// A pig in a vehicle or a building is handed to the mount before it gets
// there (0x46A8A4..0x46A8D5).
//
// A whole headless engine on flat ground, the weapon taken in hand and the
// keys pressed the way the player and the computer press them.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import type { BrainPort } from '../src/lib/game/brainPort'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import type { FireAim } from '../src/lib/game/fireStep'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { createLocomotion } from '../src/lib/game/locomotion'
import { NOTHING_HIT } from '../src/lib/game/scopeRay'
import { NO_PAIRS } from '../src/lib/game/controls'
import { createSights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import { STILL_STICK } from '../src/lib/game/stick'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { Bone } from '../src/lib/formats/hir'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'

/** Every skill whose record's `+0x15` is 0, the byte at 0x4D7315 + 80·skill
 * (exe: the 67 records at 0x4D7300); 0 is the empty hand. */
const AIMLESS = [1, 2, 4, 35, 36, 37, 38, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 65, 66]

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  heard: BattleEvent[]
  step: (count?: number) => void
  /** `skill` in the hand, its draw clip over. */
  drawn: (skill: number) => void
  aim: () => number
}

/** A mount beside the pig's ground. */
const record = (id: number, name: string): MapObject =>
  ({
    id,
    name,
    type: 0,
    x: 4000 * id,
    y: 176,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject

/** A pig alone on flat ground, its turn begun; `brain` plays its side, and
 * `mount` is what it sits in, null on foot. */
const scene = (brain: BrainPort | null = null, mount: string | null = null): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const flat = (): number => 0
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: mount === null ? [] : [record(1, mount)], clips: CLIPS, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => brain !== null && side === 0,
    ...(brain === null ? {} : { brain })
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  if (mount !== null) {
    step()
    const [carrier] = engine.indoors.all()
    engine.indoors.seat(pig, carrier, createLocomotion(terrain(flat), pig.position.x, pig.position.z, pig.heading))
  }
  return {
    game,
    engine,
    pig,
    heard,
    step,
    drawn: (skill) => {
      give(pig.carrying, skill, 9)
      pig.holding = skill
      step()
      for (let k = 0; engine.battle.view().readying > 0; k++) {
        if (k > 600) throw new Error(`skill ${skill} never came out`)
        step()
      }
      step()
    },
    aim: () => engine.battle.view().aimAngle
  }
}

/** An aim key held for `steps`, the pig free to act. */
const hold = (one: Scene, direction: -1 | 1, steps = 5): void => {
  one.engine.battle.setAim(direction)
  one.step(steps)
  one.engine.battle.setAim(0)
}

for (const skill of AIMLESS) {
  test(`#1148 R1 skill ${skill}: its aim is 0 once it is drawn, and stays 0 under the aim keys`, { tag: '@nodata' }, () => {
    const one = scene()
    // A grenade first, raised off its 45°, so 0 is not a leftover.
    one.drawn(SKILL.GRENADE)
    hold(one, 1)
    expect(one.aim()).toBeGreaterThan(0x200)
    one.drawn(skill)
    // exe: 0x46E7E0..0x46E7EE → 0x46A942, the draw's end. The seven that play
    // no draw (53, 55, 56, 60, 61, 63, 66: 0x493BC8) keep the 0 the put-away
    // left (0x4691A5).
    expect(one.aim(), 'drawn').toBe(0)
    // exe: 0x46A8E0, 0x46A942 — every change of it, either way.
    hold(one, 1)
    expect(one.aim(), 'aim up').toBe(0)
    hold(one, -1)
    expect(one.aim(), 'aim down').toBe(0)
    // The next weapon comes up on its own terms: 0x200 for a grenade, 0 for a
    // rifle (exe: weapons/notes.md, 0x469146, 0x4691A5).
    one.drawn(SKILL.GRENADE)
    expect(one.aim(), 'a grenade after it').toBe(0x200)
    one.drawn(SKILL.RIFLE)
    expect(one.aim(), 'a rifle after it').toBe(0)
  })
}

test('#1148 R1: a pig got out of its mount with such a weapon in hand has its aim at 0 on the first aim key', { tag: '@nodata' }, () => {
  const frame = { holding: SKILL.EJECT_PIG, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: 1 / 25, ray: NOTHING_HIT }
  const sights = createSights()
  sights.rearm(SKILL.EJECT_PIG, null, true)
  const inside = sights.angle()
  expect(inside).not.toBe(0)
  // exe: 0x46A8A4..0x46A8D5 — in a vehicle or a building the change goes to
  // the mount, and the routine is left before the store at 0x46A942.
  sights.push(1)
  sights.advance({ ...frame, inside: true })
  expect(sights.angle(), 'in a mount').toBe(inside)
  // exe: 0x46A803..0x46A80A — a pig that may not act is not asked.
  sights.advance({ ...frame, mayAct: false })
  expect(sights.angle(), 'may not act').toBe(inside)
  // exe: 0x46A942.
  sights.advance(frame)
  expect(sights.angle(), 'on foot').toBe(0)
})

for (const mount of ['BIG_GUN', 'TANK', 'M_TENT1']) {
  test(`#1148 UNCHANGED: in a ${mount} the rule does not reach the aim`, { tag: '@nodata' }, () => {
    const one = scene(null, mount)
    one.drawn(SKILL.SKIP_TURN)
    // exe: 0x4690D5 → 0x4691FF, a draw inside returns before any change of the
    // aim, and 0x46A8A4..0x46A8D5, a change goes to the mount: the store at
    // 0x46A942 is on neither way. What the aim stands at inside is the
    // remake's, 0x200, and the mount's barrel goes by its own rule
    // (lib/game/barrel.ts, `barrelTilt`).
    expect(one.engine.indoors.inside(one.pig), 'seated').not.toBeNull()
    expect(one.aim(), 'drawn').toBe(0x200)
    hold(one, 1)
    expect(one.aim(), 'aim up').toBe(0x200)
  })
}

/** A brain that gives the computer's fire once and then watches. */
const firesOnce = (aim: FireAim): BrainPort => {
  let given = false
  return {
    ask: () => {},
    thinking: () => false,
    answer: () => {
      if (given) return { order: { kind: 'watch' }, thought: null, lateDroppable: false, replan: null }
      given = true
      return { order: { kind: 'shoot', aim, wait: true, target: null, coin: null }, thought: null, lateDroppable: false, replan: null }
    },
    drop: () => {},
    reset: () => {},
    close: () => {}
  }
}

// exe: ai/fire.md § 4 — within 5 of the pitch the fire goes on to its press
// (0x448DBA), so these are the pitches an aim of 0x200 would have pressed at;
// ai/aim-solver.md § The lobbed branch — 0x200 is the longest reach's.
for (const pitch of [0x1fb, 0x200, 0x205]) {
  test(`#1148 R2: the computer never presses 52 HEALING HANDS on a throw's pitch of 0x${pitch.toString(16)}`, { tag: '@nodata' }, () => {
    // The pig faces yaw 1024 (heading 0) already.
    const one = scene(firesOnce({ bearing: 1024, pitch, charge: 0x870, skill: SKILL.HEALING_HANDS, aimed: false, mount: null }))
    give(one.pig.carrying, SKILL.HEALING_HANDS, 9)
    let taken = false
    for (let k = 0; k < 20 / STEP_SECONDS; k++) {
      one.step()
      taken ||= one.pig.holding === SKILL.HEALING_HANDS
    }
    // exe: ai/late-drop.md § The fire's pitch step — the aim is 0, the fire
    // answers aim up (0x448D9E) and each key puts it back to 0: the pig
    // stands with 52 in hand and nothing is pressed.
    expect(taken, '52 comes to hand').toBe(true)
    expect(one.heard.filter((event) => event.kind === 'skillUsed' || event.kind === 'shot').map((event) => event.kind), 'pressed').toEqual([])
    expect(one.game.currentPig, 'its turn is still its own').toBe(one.pig)
    expect(one.pig.holding).toBe(SKILL.HEALING_HANDS)
    expect(one.aim()).toBe(0)
  })
}
