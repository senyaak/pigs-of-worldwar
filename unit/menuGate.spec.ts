// PHASE 002 (domain) — THE SKILL MENU'S GATE, 0x468B90 (lib/game/menuGate.ts):
// what keeps the menu from opening, and what shuts one that is open. A pig
// really jumps, is thrown, stands in a wall and is hurt in a whole headless
// engine on fixture ground, and the menu is asked for and told of the way the
// input layer does it (`Battle.situation`, `setSkillMenu`).
//
// `[exe]`: `skills/menu.md` § The builder and `turns/kept-turn.md` § The skill
// menu opens again. The water's half is unit/keptTurn.spec.ts and the planted
// charge's unit/keptTurnLimits.spec.ts.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { menuBeat, pigMayHaveMenu } from '../src/lib/game/battle/menuGate'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { modeOf, verbOf } from '../src/lib/game/controls'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { give, spend } from '../src/lib/game/inventory'
import { MenuShut, mayHaveMenu, rebuildDue } from '../src/lib/game/menuGate'
import type { MenuGateReadings } from '../src/lib/game/menuGate'
import { SKILL } from '../src/lib/game/skills'
import { TILE_WALL } from '../src/lib/formats/pmg'
import type { TerrainTile } from '../src/lib/formats/pmg'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { listenMenu } from '../src/renderer/src/ui/battle/menu'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { terrain, terrainBlocks } from './fixture'
import { quietGate, standing } from './quietGate'

/** Every clip this long, and not a frame of it moving a bone. */
const CLIP_FRAMES = 20
const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * BONE_FLOATS)
}))

/** A throw straight up that keeps a pig in the air past an open menu's build. */
const UP = { vx: 0, vy: -1500, vz: 0 }

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  heard: BattleEvent[]
  bus: BattleBus
  step: (count?: number) => void
  /** Step until `done`, within a minute; how many steps it took. */
  until: (done: () => boolean, what: string) => number
  /** Whether a press of the menu's button is refused now. */
  refused: () => boolean
  /** Every `menuShut` so far, by what did it. */
  shuts: () => MenuShut[]
}

/** A pig alone on flat ground with a rifle drawn, its turn begun. */
const scene = (tile: Partial<TerrainTile> = {}, turnSeconds = 30): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ],
    turnSeconds
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const flat = (): number => 0
  const ground = (x: number, z: number): Partial<TerrainTile> => (Math.abs(x) < 2000 && Math.abs(z) < 2000 ? tile : {})
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, ground),
      terrainArt: [],
      objects: [],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, ground),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, what: string): number => {
    let steps = 0
    while (!done()) {
      if (steps >= 3600) throw new Error(`not in a minute: ${what}`)
      step()
      steps++
    }
    return steps
  }
  give(pig.carrying, SKILL.RIFLE, 9)
  pig.holding = SKILL.RIFLE
  return {
    game,
    engine,
    pig,
    heard,
    bus,
    step,
    until,
    refused: () => engine.battle.situation().menuShut,
    shuts: () => heard.flatMap((event) => (event.kind === 'menuShut' ? [event.by] : []))
  }
}

/** …the rifle out, and the menu up. */
const opened = (turnSeconds?: number): Scene => {
  const one = scene({}, turnSeconds)
  one.step(2)
  one.until(() => one.engine.battle.view().readying <= 0, 'the rifle is out')
  expect(one.refused()).toBe(false)
  one.engine.battle.setSkillMenu(true)
  return one
}

/** …and the screen's own menu up with it, hung on the battle as the battle's
 * screen hangs it (ui/battle/menu.ts). The pig has a rifle and a mortar, and no more. */
const shown = (): { one: Scene; menu: SkillMenu } => {
  const one = opened()
  one.pig.carrying = [
    { skill: SKILL.RIFLE, amount: 9 },
    { skill: SKILL.MORTAR, amount: 2 }
  ]
  const menu = createSkillMenu()
  listenMenu({ hud: { skills: menu } } as unknown as UiCore, one.bus)
  menu.toggle(one.pig.carrying)
  return { one, menu }
}

/** Every skill on the menu, read by walking the cursor round it from where it
 * stands, back to there. */
const listed = (menu: SkillMenu): Array<number | null> => {
  const skills = [menu.chosen()]
  for (menu.move(1, 0); menu.chosen() !== skills[0]; menu.move(1, 0)) {
    if (skills.length > 16) throw new Error('the cursor never came round')
    skills.push(menu.chosen())
  }
  return skills
}

/** A pig on its feet: every test passes. */
const ready: MenuGateReadings = { airborne: false, dead: false, wedged: false, soaked: false, attacking: false }

test('each of the gate\'s tests refuses by itself, and with none the pig may have the menu', { tag: '@nodata' }, () => {
  // exe: turns/kept-turn.md § The skill menu opens again, 0x468B90..0x468BCA —
  // state 5 (0x468B96), 6 and up (0x468B9E), the wedge (0x468BA8), the water
  // (0x468BB2), a shot pending (0x468BBE) and an attack running (0x468BC6).
  expect(mayHaveMenu(ready)).toBe(true)
  for (const test of ['airborne', 'dead', 'wedged', 'soaked', 'attacking'] as const) {
    expect(mayHaveMenu({ ...ready, [test]: true }), test).toBe(false)
  }
})

test('R1 WHEN the pig is off the ground THEN no menu opens, from a jump\'s crouch to its landing', { tag: '@nodata' }, () => {
  const one = scene()
  one.step(2)
  expect(one.refused()).toBe(false)
  one.engine.battle.jump()
  one.step()
  // exe: 0x46C243 — a standing jump is state 5 from its crouch's first frame,
  // which 0x468B96 refuses.
  expect(one.engine.battle.view().loco.airborne).toBeNull()
  expect(one.refused()).toBe(true)
  one.until(() => one.engine.battle.view().loco.airborne !== null, 'the pig leaves the ground')
  expect(one.refused()).toBe(true)
  one.until(() => one.engine.battle.view().loco.airborne === null, 'the pig is down')
  // exe: the landing's clip is state 0 with `[pig+0x1FE]` up (0x470944), which
  // the press asks (0x467A35) and the menu's gate does not.
  expect(one.engine.battle.view().loco.getUp).toBeGreaterThan(0)
  expect(one.engine.battle.view().mayAct).toBe(false)
  expect(one.refused()).toBe(false)
})

test('R1 WHEN the pig is thrown THEN no menu opens until it is down', { tag: '@nodata' }, () => {
  const one = scene()
  one.step(2)
  one.engine.battle.fling(one.pig, UP)
  one.step()
  // exe: 0x470C88 — FLYING is state 5 too.
  expect(one.refused()).toBe(true)
  one.until(() => one.engine.battle.view().loco.airborne === null, 'the pig is down')
  expect(one.refused()).toBe(false)
})

test('R2 WHEN the pig has been in a wall for a frame THEN no menu opens', { tag: '@nodata' }, () => {
  const one = scene({ type: TILE_WALL })
  // exe: 0x468BA8 — `[pig+0x388]` above 0, and it counts one a frame with the
  // pig's own point in a wall (0x46FE99).
  const steps = one.until(() => one.refused(), 'the wall refuses the menu')
  expect(steps).toBeLessThanOrEqual(Math.ceil(FRAME_SECONDS / STEP_SECONDS) + 1)
  expect(one.engine.battle.view().loco.wedgedFrames).toBeGreaterThan(0)
  expect(one.engine.battle.view().loco.airborne).toBeNull()
})

test('a shot pending or an attack running refuses, and at the press the controls are already another set\'s', { tag: '@nodata' }, () => {
  const core = (striking: boolean, healing: boolean): BattleCore =>
    ({
      ...quietGate(),
      heals: { running: () => healing },
      attack: { striking: () => striking },
      game: { currentPig: { dead: false, gone: false } },
      state: standing()
    }) as unknown as BattleCore
  // exe: 0x468BBE, 0x468BC6.
  expect(pigMayHaveMenu(core(false, false))).toBe(true)
  expect(pigMayHaveMenu(core(true, false))).toBe(false)
  expect(pigMayHaveMenu(core(false, true))).toBe(false)

  const one = scene()
  one.step(2)
  one.until(() => one.engine.battle.view().readying <= 0, 'the rifle is out')
  one.engine.battle.setFiring(true, true)
  one.step()
  const { sights, ...situation } = one.engine.battle.situation()
  const mode = modeOf({ ...situation, inventory: false, sighting: false })
  expect(sights).toBe(true)
  expect(situation.menuShut).toBe(true)
  expect(mode).toBe('locked')
  expect(verbOf(mode, 'skills')).toBeNull()
})

test('an open menu is built anew once more than fifty hundredths have gone', { tag: '@nodata' }, () => {
  // exe: skills/menu.md § The builder, 0x49170E..0x491711 — `cmp ecx, 0x32`
  // and `jbe` past the build.
  expect(rebuildDue(150, 100)).toBe(false)
  expect(rebuildDue(151, 100)).toBe(true)
})

test('#1446 R3 WHEN the pig gains a skill under its open menu THEN the menu shows it at the next build', { tag: '@nodata' }, () => {
  const { one, menu } = shown()
  one.step()
  give(one.pig.carrying, SKILL.TNT, 1)
  // exe: 0x491706..0x491725 — the builder runs once more than fifty hundredths
  // have gone, the thirty-first step, and nothing shows before.
  one.step(29)
  expect(listed(menu)).toEqual([SKILL.RIFLE, SKILL.MORTAR, SKILL.SKIP_TURN])
  one.step()
  expect(listed(menu)).toEqual([SKILL.RIFLE, SKILL.MORTAR, SKILL.TNT, SKILL.SKIP_TURN])
})

test('#1446 R3 WHEN a skill\'s number changes under the open menu THEN it changes there at the next build', { tag: '@nodata' }, () => {
  const { one, menu } = shown()
  const rifle = one.pig.carrying[0]
  one.step()
  rifle.amount = 0
  // exe: 0x468D46..0x468D5A copies the amount into the cell, and a cell of 0 is
  // one SELECT refuses (0x493333).
  one.step(29)
  expect(menu.selectable()).toBe(true)
  one.step()
  expect(menu.chosen()).toBe(SKILL.RIFLE)
  expect(menu.selectable()).toBe(false)
})

test('#1446 R4 WHEN a skill leaves the kit under the open menu THEN the next one moves up under the cursor, which stays', { tag: '@nodata' }, () => {
  const { one, menu } = shown()
  one.step()
  while (one.pig.carrying[0].skill === SKILL.RIFLE) spend(one.pig.carrying, SKILL.RIFLE)
  one.step(29)
  expect(menu.chosen()).toBe(SKILL.RIFLE)
  one.step()
  // exe: 0x468BD0..0x468F43 writes the cells and never the cursor.
  expect(menu.chosen(), 'cell 0 holds the mortar now').toBe(SKILL.MORTAR)
  expect(listed(menu)).toEqual([SKILL.MORTAR, SKILL.SKIP_TURN])
})

test('#1446 in a carrier the open menu is built anew on the carrier\'s own list', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const core = {
    ...quietGate(),
    heals: { running: () => false },
    attack: { striking: () => false },
    game: { currentPig: { dead: false, gone: false, carrying: [{ skill: SKILL.RIFLE, amount: 9 }] } },
    indoors: {
      inside: () => ({ id: 1, magazine: [{ skill: SKILL.EJECT_PIG, amount: 0 }] }),
      occupants: () => 3
    },
    state: { ...standing(), skillMenu: true, spent: false, walkAway: null, clock: 51, menuBuilt: 0 },
    emit: (event: BattleEvent) => heard.push(event)
  } as unknown as BattleCore
  menuBeat(core)
  // exe: skills/menu.md § The builder, 0x468C26 — the vehicle's list, and EJECT's
  // amount the pigs aboard besides the first.
  expect(heard).toEqual([{ kind: 'menuRebuilt', offered: [{ skill: SKILL.EJECT_PIG, amount: 2 }] }])
})

test('R3 WHEN the pig is off the ground at an open menu\'s build THEN the menu shuts, and the old skill is drawn again', { tag: '@nodata' }, () => {
  const one = opened()
  one.step()
  one.engine.battle.fling(one.pig, UP)
  // exe: 0x491706..0x491716 — nothing asks before the build: fifty hundredths
  // are thirty steps, and the build is the first past them.
  one.step(29)
  expect(one.shuts()).toEqual([])
  one.step()
  // exe: 0x468BD6 → 0x493530.
  expect(one.engine.battle.view().loco.airborne).not.toBeNull()
  expect(one.shuts()).toEqual([MenuShut.Gate])
  // exe: 0x493574 — the skill the pig had, drawn again; off the ground it is
  // out at once, with no clip (0x4690D5..0x4690E7).
  one.step()
  expect(one.pig.holding).toBe(SKILL.RIFLE)
  expect(one.engine.battle.view().holding).toBe(SKILL.RIFLE)
  expect(one.engine.battle.view().readying).toBe(0)
  // Once: the menu is shut, and the turn goes on.
  one.step(120)
  expect(one.shuts()).toEqual([MenuShut.Gate])
  expect(one.game.currentPig).toBe(one.pig)
})

test('R3 WHEN the pig is down again before the build THEN the menu stays', { tag: '@nodata' }, () => {
  const one = opened()
  one.step()
  one.engine.battle.fling(one.pig, { vx: 0, vy: -200, vz: 0 })
  one.step()
  expect(one.refused()).toBe(true)
  expect(one.until(() => !one.refused(), 'the pig is down')).toBeLessThan(25)
  // exe: 0x491713 — the builds go on, fifty hundredths apart, each with a yes.
  one.step(300)
  expect(one.shuts()).toEqual([])
})

test('UNCHANGED: an open menu stays up on a pig that stands', { tag: '@nodata' }, () => {
  const one = opened()
  one.step(600)
  expect(one.shuts()).toEqual([])
})

test('a blow on the acting pig ends the turn and shuts its menu at once', { tag: '@nodata' }, () => {
  const one = opened()
  one.step()
  hurtPig(one.pig, 5, false, one.engine.battle.announce)
  one.engine.battle.announce({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, amount: 5, pig: one.pig.id, blow: true })
  one.engine.battle.fling(one.pig, UP)
  one.step()
  // exe: 0x467D4F → 0x494430, `Game::EndTurn`, which shuts an open menu itself
  // (0x494482..0x4944A2), no build waited for.
  expect(one.shuts()).toEqual([MenuShut.TurnEnd])
  one.step(60)
  expect(one.shuts()).toEqual([MenuShut.TurnEnd])
})

test('#1378 R1 WHEN the skill menu is up THEN the turn clock counts down as it does with the menu shut', { tag: '@nodata' }, () => {
  const up = opened()
  const shut = opened()
  shut.engine.battle.setSkillMenu(false)
  const from = up.game.timeLeft
  expect(shut.game.timeLeft).toBe(from)
  for (const one of [up, shut]) one.step(15 / STEP_SECONDS)
  // exe: turns/clock-hold.md § The turn clock is a start stamp, 0x48FECD..0x48FEFA
  // holds it in modes 0..4, 8 and 9 and under the flag `[game+0x4D8]`; the open
  // menu is mode 10 (0x491700), and raises no flag.
  expect(from - up.game.timeLeft, 'the seconds gone with the menu up').toBeCloseTo(15, 6)
  expect(up.game.timeLeft).toBe(shut.game.timeLeft)
  expect(up.shuts(), 'the menu stood open all along').toEqual([])
})

test('the clock running out shuts an open menu with the turn', { tag: '@nodata' }, () => {
  const one = opened(3)
  one.until(() => one.shuts().length > 0, 'the menu shuts')
  // exe: 0x49015A → 0x494430.
  expect(one.shuts()).toEqual([MenuShut.TurnEnd])
  expect(one.game.timeLeft).toBeLessThanOrEqual(0)
})
