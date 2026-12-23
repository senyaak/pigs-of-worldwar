// PHASE 002 (domain) — WHAT ACTION // CANCEL DOES ON THE FIELD: a door in or
// out of a building or a vehicle, and away from any door the weapon put back
// (lib/game/battle/actionKey.ts). In a whole headless engine on fixture
// ground, the key pressed the way the input layer presses it
// (`Battle.action`).
//
// `[exe]`, the disasm repo: the door 0x49293C..0x4929D9 and 0x492EF6..0x492FC6
// (`turns/clock-hold.md`, `weapons/skill-in-hand.md`), the put-away
// 0x493694..0x4936CF and 0x4936D1..0x49372B (`weapons/targeting.md` § what
// closes the view), the menu's cancel 0x4934B7..0x4934F3
// (`turns/kept-turn.md` § Choosing from the menu).

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { terrain, terrainBlocks } from './fixture'

/** Every clip this long, and not a frame of it moving a bone. */
const CLIP_FRAMES = 20
const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * BONE_FLOATS)
}))

/** A shelter with its middle at (0, 0), the corner of the field the pig is
 * facing. */
const SHELTER = {
  id: 1,
  name: 'SHELTER',
  x: 0,
  y: 176,
  z: 0,
  yaw: 0,
  shape: 1,
  flags: 0,
  box: { x: 640, y: 352, z: 640 },
  contents: null,
  fields: []
} as unknown as MapObject

interface Scene {
  engine: Engine
  pig: Pig
  step: (count?: number) => void
  /** Whether the pig is on its way through the door, or inside. */
  through: () => boolean
  /** How many times a weapon was heard put away. */
  stows: () => number
  /** The clips played so far. */
  clips: () => readonly number[]
}

/** A pig with `skill` in hand, its turn begun: at the shelter's door, or with
 * nothing on the field. */
const scene = (skill: number | null, atDoor: boolean): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      // Facing the shelter from 600 off, which the scan takes
      // (objects/door-scan.md, 0x46CB09); forward is (sin h, cos h).
      { x: 600, z: 0, heading: -Math.PI / 2, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const bus = createBus()
  let stowed = 0
  const played: number[] = []
  bus.on((event) => {
    if (event.kind === 'clip') played.push(event.index)
    if (event.kind === 'holstered') stowed++
  })
  const flat = (): number => 0
  const none = (): Record<string, never> => ({})
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, none),
      terrainArt: [],
      objects: atDoor ? [SHELTER] : [],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, none),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  if (skill !== null) give(pig.carrying, skill, 1)
  pig.holding = skill
  step(2)
  return { engine, pig, step, through: () => engine.battle.situation().locked, stows: () => stowed, clips: () => played }
}

test('away from any door ACTION puts the weapon back', { tag: '@nodata' }, () => {
  const { engine, pig, step, through } = scene(SKILL.RIFLE, false)
  expect(engine.battle.view().holding).toBe(SKILL.RIFLE)
  engine.battle.action(ActionPress.DoorOrPutAway)
  step()
  // exe: 0x49372B — 0x4944F0 empties the hands.
  expect(pig.holding).toBeNull()
  expect(engine.battle.view().holding).toBeNull()
  expect(through()).toBe(false)
})

test('…and so does the aim view\'s, where the door is not answered', { tag: '@nodata' }, () => {
  const { engine, pig, step } = scene(SKILL.RIFLE, false)
  // exe: 0x491580 — the press handler runs in the aim view's mode too.
  engine.battle.action(ActionPress.PutAway)
  step()
  expect(pig.holding).toBeNull()

  const door = scene(SKILL.RIFLE, true)
  door.engine.battle.action(ActionPress.PutAway)
  door.step()
  // exe: 0x493694..0x4936CF — with a mount in the door scan the press handler
  // puts only 57..59 away, and the walking handler, whose the door is
  // (0x49293C), does not run down the sights.
  expect(door.pig.holding).toBe(SKILL.RIFLE)
  expect(door.through()).toBe(false)
})

test('at a door ACTION goes in, the hands emptied first', { tag: '@nodata' }, () => {
  for (const skill of [SKILL.RIFLE, null]) {
    const { engine, pig, step, through } = scene(skill, true)
    engine.battle.action(ActionPress.DoorOrPutAway)
    step()
    // exe: 0x492F3D..0x492FC6 — the scan's mount, and 0x492F61 empties the
    // hands before the pig is handed the door.
    expect(through(), `with ${skill} in hand`).toBe(true)
    expect(pig.holding).toBeNull()
  }
})

test('57, 58 and 59 are put away even at a door, and the door is left alone', { tag: '@nodata' }, () => {
  for (const skill of [SKILL.SPECIAL_OPS, SKILL.AIR_STRIKE, SKILL.CLUSTER_AIR_STRIKE]) {
    const { engine, pig, step, through } = scene(skill, true)
    engine.battle.action(ActionPress.DoorOrPutAway)
    step()
    // exe: 0x492968..0x492970 — the door's arm passes 57..59 over;
    // 0x4936C7..0x4936CF — the put-away takes them where the pig stands.
    expect(pig.holding, `skill ${skill}`).toBeNull()
    expect(through(), `skill ${skill}`).toBe(false)
  }
})

test('a menu shut by ACTION leaves the skill in hand and draws it again', { tag: '@nodata' }, () => {
  const { engine, pig, step } = scene(SKILL.RIFLE, false)
  while (engine.battle.view().readying > 0) step()
  engine.battle.drawAgain()
  step()
  // exe: 0x4934F3 — the old skill handed back through 0x493BB0(1), which
  // draws it (0x493C05).
  expect(pig.holding).toBe(SKILL.RIFLE)
  expect(engine.battle.view().readying).toBeGreaterThan(0)
})

test('the put-away is heard once', { tag: '@nodata' }, () => {
  const rifle = scene(SKILL.RIFLE, false)
  rifle.engine.battle.action(ActionPress.DoorOrPutAway)
  rifle.step()
  // exe: 0x4936FD, 0x469194 — the draw clip backward, whose event 45 is the
  // stow's sound (0x4746AC).
  expect(rifle.stows()).toBe(1)
  rifle.engine.battle.action(ActionPress.DoorOrPutAway)
  rifle.step()
  // exe: 0x46915C..0x469163 — with nothing out there is nothing to put away.
  expect(rifle.stows(), 'empty hands').toBe(1)
})

test('ACTION leaves a skill that is not drawn in the hand, and it can still be fired', { tag: '@nodata' }, () => {
  const { engine, pig, step, stows, clips } = scene(SKILL.SHOCKWAVE, false)
  engine.battle.action(ActionPress.DoorOrPutAway)
  step()
  // exe: 0x4936EF..0x4936F7 — nothing is put away unless `[game+0x45C]` is up,
  // and choosing 56 never raised it: its byte +8 is clear (0x493BC8..0x493BD0,
  // ahead of 0x493BFB).
  expect(pig.holding).toBe(SKILL.SHOCKWAVE)
  expect(engine.battle.view().holding).toBe(SKILL.SHOCKWAVE)
  expect(stows()).toBe(0)
  const { attackClip } = weaponOf(SKILL.SHOCKWAVE)
  expect(clips()).not.toContain(attackClip)
  // exe: 0x49378E..0x4937CB — FIRE asks such a skill for no draw.
  engine.battle.setFiring(true, true)
  step()
  engine.battle.setFiring(false, false)
  for (let k = 0; k < 100 && !clips().includes(attackClip); k++) step()
  expect(clips()).toContain(attackClip)
})

test('…and at a door, or inside one, nothing is heard', { tag: '@nodata' }, () => {
  const { engine, pig, step, stows, through } = scene(SKILL.RIFLE, true)
  engine.battle.action(ActionPress.DoorOrPutAway)
  step()
  expect(pig.holding).toBeNull()
  // exe: 0x492F57 — the pig's state is the door's before its hands are emptied
  // (0x492F61), and no clip is put on such a pig (0x4690D5..0x4690DB).
  expect(stows()).toBe(0)
  while (through()) step()
  expect(engine.battle.view().inside).not.toBeNull()
  pig.holding = SKILL.AIR_STRIKE
  engine.battle.action(ActionPress.DoorOrPutAway)
  step()
  expect(pig.holding).toBeNull()
  // exe: 0x4690D5..0x4690DB — the same, for a call put away inside.
  expect(stows()).toBe(0)
})

test('the turn\'s end is heard putting a rifle away, and not 56', { tag: '@nodata' }, () => {
  for (const [skill, times] of [[SKILL.RIFLE, 1], [SKILL.SHOCKWAVE, 0]] as const) {
    const { pig, step, stows } = scene(skill, false)
    for (let k = 0; k < 5000 && pig.holding !== null; k++) step()
    // exe: 0x494466 — `Game::EndTurn` puts it away through 0x493BB0, which plays
    // no clip for a byte +8 that is clear (0x493BC8).
    expect(pig.holding).toBeNull()
    expect(stows(), `skill ${skill}`).toBe(times)
  }
})
