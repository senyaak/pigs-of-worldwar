// 62 EJECT PIG — a troop carrier's own cell, and the passenger it puts out.
// Pure, on a flat map with one CARRY at the origin.
//
// The reading is `skills/menu.md` § 62 EJECT PIG and § A vehicle's magazine, in
// the disasm repo; the door it puts the passenger through is the vehicle OUT arm
// of `objects/getting-inside.md`, whose numbers `unit/doorway.spec.ts` pins.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import type { ClipTiming } from '../src/lib/game/clips'
import { DOOR_FRAMES, DOOR_FROM, DOOR_STEPS, VEHICLE_EXIT } from '../src/lib/game/doorway'
import { createEjects, ejectAmount, ejectWho } from '../src/lib/game/ejectPig'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Indoors } from '../src/lib/game/indoors'
import { UNLIMITED } from '../src/lib/game/inventory'
import { createLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { PHASE_UNITS } from '../src/lib/game/melee'
import { mountArmed, mountSkills } from '../src/lib/game/mounts'
import { ObstacleField } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'
import { press } from './weapons/kit'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'

const FRAME = 1 / 25
/** Clip 7's length at the remake's flat 25. */
const CLIP_SECONDS = 54 / 25

const AMLAUNCH = 0
const AM_TANK = 1
const TANK = 3
const CARRY = 4

const record = (name: string): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 176,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null
  }) as unknown as MapObject

interface Scene {
  pigs: Pig[]
  indoors: Indoors
  ejects: ReturnType<typeof createEjects>
  anim: ReturnType<typeof createAnim>
  heard: BattleEvent[]
  adopted: { pig: Pig; state: LocomotionState }[]
}

/** A CARRY at the origin with `aboard` of the squad in it, in squad order. */
const carrier = (aboard: number): Scene => {
  const objects = [record('CARRY')]
  const query = terrain(() => 0)
  const obstacles = new ObstacleField(objects)
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one', 'two', 'three', 'four'] }],
    spawns: [0, 1, 2, 3].map((i) => ({ x: 3000 + i * 300, z: 0, heading: 0 }))
  })
  const pigs = game.players[0].pigs
  const heard: BattleEvent[] = []
  const indoors = createIndoors(objects, () => {}, () => 0)
  const mount = indoors.all()[0]
  for (const pig of pigs.slice(0, aboard))
    expect(indoors.board(pig, mount, createLocomotion(query, pig.position.x, pig.position.z, 0))).toBe(true)
  const clips: ClipTiming[] = []
  clips[INOUT_CLIP] = { frameCount: 54 }
  const anim = createAnim(clips as never)
  const adopted: Scene['adopted'] = []
  const ejects = createEjects(
    {
      indoors,
      pigs: () => pigs,
      query,
      way: () => obstacles,
      anim,
      clips,
      tumbles: { adopt: (pig, state) => adopted.push({ pig, state }) }
    },
    (event) => heard.push(event)
  )
  return { pigs, indoors, ejects, anim, heard, adopted }
}

const run = ({ ejects, anim }: Scene, seconds: number): void => {
  for (let t = 0; t < seconds; t += FRAME) {
    ejects.update(FRAME)
    anim.update(FRAME)
  }
}

test.describe('the carrier\'s cell', () => {
  test('both carriers offer 62 EJECT PIG, and no tank does', { tag: '@nodata' }, () => {
    // exe: skills/menu.md § A vehicle's magazine, 0x499C15 / 0x499C1F — kinds 0
    // and 4 fill their first cell with 62, and theirs is the only one (0x499C27).
    expect(mountSkills('vehicle', AMLAUNCH)).toEqual([SKILL.EJECT_PIG])
    expect(mountSkills('vehicle', CARRY)).toEqual([SKILL.EJECT_PIG])
    // exe: the same table — TANK and AM_TANK fill their cells with their guns.
    expect(mountSkills('vehicle', TANK)).not.toContain(SKILL.EJECT_PIG)
    expect(mountSkills('vehicle', AM_TANK)).not.toContain(SKILL.EJECT_PIG)
  })

  test('…and it is no weapon: a carrier is still unarmed', { tag: '@nodata' }, () => {
    // exe: skills/menu.md § 62 EJECT PIG — `Pig::Shoot`'s fire table (0x47CF8C)
    // stops at 61, and 62 has no barrel to aim.
    expect(mountArmed('vehicle', CARRY)).toBe(false)
    expect(mountArmed('vehicle', AMLAUNCH)).toBe(false)
    expect(mountArmed('vehicle', TANK)).toBe(true)
  })

  test('its amount is the pigs aboard besides the first', { tag: '@nodata' }, () => {
    // exe: skills/menu.md, 0x49A324..0x49A339 — the count is written BEFORE the
    // new pig is added; 0x49A3E3..0x49A3FD takes one off while it is above 0.
    expect(ejectAmount(1)).toBe(0)
    expect(ejectAmount(2)).toBe(1)
    expect(ejectAmount(10)).toBe(9)
  })

  test('the menu in a carrier is that one cell, counted', { tag: '@nodata' }, () => {
    const { indoors } = carrier(3)
    const mount = indoors.all()[0]
    const carrying = [{ skill: SKILL.GRENADE, amount: 3 }]
    // exe: skills/menu.md § The builder, 0x468C26 — in a vehicle the list is the
    // vehicle's own, and the pig's grenades are not on it.
    expect(choosableIn(carrying, mount, indoors.occupants(mount.id))).toEqual([
      { skill: SKILL.EJECT_PIG, amount: 2 }
    ])
    // exe: 0x468C74 / 0x493333 — alone at the wheel the cell is there with 0 in
    // it, which is listed and cannot be chosen (ui/skillMenu.ts `selectable`).
    expect(choosableIn(carrying, mount, 1)).toEqual([{ skill: SKILL.EJECT_PIG, amount: 0 }])
  })

  test('SELECT refuses the empty cell and takes a counted one', { tag: '@nodata' }, () => {
    // exe: weapons/skill-in-hand.md, writer 7 — SELECT takes a cell only when its
    // state is above 1 (0x493333), and the builder writes 1 for an amount of 0
    // (skills/menu.md, 0x468C74).
    const menu = createSkillMenu()
    menu.toggle([{ skill: SKILL.EJECT_PIG, amount: 0 }])
    expect(menu.chosen()).toBe(SKILL.EJECT_PIG)
    expect(menu.selectable()).toBe(false)
    menu.close()
    menu.toggle([{ skill: SKILL.EJECT_PIG, amount: 2 }])
    expect(menu.selectable()).toBe(true)
    // …and SKIP TURN, unlimited, is always taken (skills/menu.md, 0x468F13: state 2).
    menu.move(1, 0)
    expect(menu.chosen()).toBe(SKILL.SKIP_TURN)
    expect(menu.selectable()).toBe(true)
  })

  test('…where a tank\'s cells are its own rounds, with no EJECT among them', { tag: '@nodata' }, () => {
    const tank = createIndoors([record('TANK')], () => {}, () => 0).all()[0]
    const cells = choosableIn([], tank, 1)
    expect(cells.map((cell) => cell.skill)).not.toContain(SKILL.EJECT_PIG)
    // exe: skills/crate-makers.md § The vehicles' magazines, 0x499B09 — {47, 1},
    // {48, −1}; the passengers' count is the carriers' alone (unit/tankMagazine.spec.ts).
    expect(cells).toEqual([
      { skill: 47, amount: 1 },
      { skill: 48, amount: UNLIMITED }
    ])
  })

  test('FIRE with it in hand goes to EJECT, and to nothing else', { tag: '@nodata' }, () => {
    // exe: skills/menu.md § 62 EJECT PIG — the fire routine's byte map 0x4943EC
    // sends 62 down the doors' road to `Pig::Attack`'s arm 0x46A3FD, not to a
    // weapon.
    expect(press(0, SKILL.EJECT_PIG)).toBe('eject')
  })

  test('using it keeps the turn', { tag: '@nodata' }, () => {
    // measured: lib/game/spend.ts — record 62's +0x1c is 0, among the thirteen.
    expect(endsTurn(SKILL.EJECT_PIG)).toBe(false)
  })
})

test.describe('who goes', () => {
  test('the last aboard, unless that is the pig asking', { tag: '@nodata' }, () => {
    // exe: skills/menu.md, 0x46A3FD..0x46A437 — the last node's pig, if it is
    // not the acting one.
    expect(ejectWho([1, 2, 3], 1)).toBe(3)
    expect(ejectWho([1, 2, 3], 2)).toBe(3)
    // exe: 0x46A43D..0x46A458 — then the one in the node just before the acting
    // pig's.
    expect(ejectWho([1, 2, 3], 3)).toBe(2)
  })

  test('nobody, with the pig asking alone', { tag: '@nodata' }, () => {
    expect(ejectWho([1], 1)).toBeNull()
    expect(carrier(1).ejects.begin(carrier(1).pigs[0])).toBe(false)
  })

  test('the occupants are in boarding order, and a pig back in is last again', { tag: '@nodata' }, () => {
    // exe: skills/menu.md, 0x49A382..0x49A3A8 — the list is appended at its tail.
    const { indoors, pigs } = carrier(3)
    const mount = indoors.all()[0]
    expect(indoors.aboard(mount.id)).toEqual([pigs[0].id, pigs[1].id, pigs[2].id])
    const footing = indoors.leave(pigs[1])!
    indoors.board(pigs[1], mount, footing)
    expect(indoors.aboard(mount.id)).toEqual([pigs[0].id, pigs[2].id, pigs[1].id])
  })
})

test.describe('the passenger goes out by the vehicle\'s own door', () => {
  test('the driver stays, the last in leaves, and the count goes down', { tag: '@nodata' }, () => {
    const scene = carrier(3)
    const [driver, second, third] = scene.pigs
    const mount = scene.indoors.all()[0]
    expect(scene.ejects.begin(driver)).toBe(true)
    // exe: skills/menu.md, 0x46A45A..0x46A46C — the chosen pig is handed 60 and
    // started, and its removal (0x469F10) takes one off the cell.
    expect(scene.indoors.inside(third)).toBeNull()
    expect(scene.indoors.inside(driver)).toBe(mount)
    expect(scene.indoors.inside(second)).toBe(mount)
    expect(choosableIn([], mount, scene.indoors.occupants(mount.id))).toEqual([
      { skill: SKILL.EJECT_PIG, amount: 1 }
    ])
    // exe: 0x46A4A3 — the arm's sound, bank index 46.
    expect(scene.heard).toContainEqual({ kind: 'pigEjected', pig: third.id, building: mount.id })
  })

  test('…on clip 7, from its first marker', { tag: '@nodata' }, () => {
    const scene = carrier(2)
    scene.ejects.begin(scene.pigs[0])
    // exe: objects/getting-inside.md, 0x469EFF — the vehicle OUT arm puts the
    // cursor on the clip's first marker; there is no crouch on the way out.
    const worn = scene.anim.wornBy(scene.pigs[1])
    expect(worn.index).toBe(INOUT_CLIP)
    expect(worn.elapsed).toBeCloseTo((CLIP_SECONDS * DOOR_FROM) / PHASE_UNITS, 9)
    expect(scene.ejects.live()).toBe(1)
  })

  test('1024 off the hull\'s side, a seventeenth over, and stood on the ground', { tag: '@nodata' }, () => {
    const scene = carrier(2)
    const out = scene.pigs[1]
    scene.ejects.begin(scene.pigs[0])
    run(scene, CLIP_SECONDS + FRAME)
    expect(scene.ejects.live()).toBe(0)
    // exe: objects/getting-inside.md, 0x469C9B and 0x469C8C — 1024 units along
    // +x for a hull at yaw zero; 0x46A2DA / 0x46E148 — eighteen steps of a
    // seventeenth each.
    expect(out.position.x).toBeCloseTo((VEHICLE_EXIT * DOOR_FRAMES) / DOOR_STEPS, 3)
    expect(out.position.z).toBeCloseTo(0, 3)
    // exe: objects/getting-inside.md, 0x47C94D..0x47C9C1 — he ends under the
    // ground's height and is stood on it, so nothing has to catch him.
    expect(out.position.y).toBeCloseTo(0, 9)
    expect(scene.adopted).toEqual([])
    // exe: objects/getting-inside.md, 0x469C23 — facing the arm's own way.
    expect(Math.sin(out.heading)).toBeCloseTo(1, 9)
  })

  test('the driver can put the next one out the same turn', { tag: '@nodata' }, () => {
    // exe: skills/menu.md, 0x46982B — the spend leaves 62's cell alone; the
    // occupant count is all that changes it.
    const scene = carrier(4)
    const [driver, second, third, fourth] = scene.pigs
    expect(scene.ejects.begin(driver)).toBe(true)
    expect(scene.ejects.begin(driver)).toBe(true)
    expect(scene.indoors.inside(fourth)).toBeNull()
    expect(scene.indoors.inside(third)).toBeNull()
    expect(scene.indoors.inside(second)).not.toBeNull()
  })
})
