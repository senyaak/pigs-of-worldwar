// PHASE 002 (domain) — THE LAST HOLD OF THE WAITS (#908): a pig left on nothing
// drops, pigs pressed deep into a pig or an object hop out of it, and the battle
// waits for them (lib/game/battle/dropAndShove.ts). In a whole headless engine on
// fixture ground; the pigs are put where the scene wants them, as a blast, a broken
// deck or a hull driven off leaves them.
//
// `[exe]`, the disasm repo: `turns/drop-and-shove.md` (0x47D800..0x47DE39, whole),
// `turns/run-away-modes.md` § The settle beat, `objects/climb-thrown.md`.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { TILE_MINE } from '../src/lib/formats/pmg'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { NO_BODY } from '../src/lib/game/body'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { decoyBox } from '../src/lib/game/decoyBox'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { answerDropped, answerPlain } from '../src/lib/game/landing'
import { MAX_SLOTS } from '../src/lib/game/inventory'
import { ANIM, copyLocomotion } from '../src/lib/game/locomotion'
import { PIG_HEIGHT } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
const clipOf = (frameCount: number): ClipFrames => ({ frameCount, rotations: new Float32Array(frameCount * BONE_FLOATS) })
/** The doorway's clip 7 is 54 frames, the get-up's 11 (`anim/moment-sounds.md`). */
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, index) =>
  clipOf(index === INOUT_CLIP ? 54 : index === ANIM.LAND ? 11 : 20)
)

const BUILDING = 1
const CRATE = 2
/** A thing with its middle at (x, 0, z), standing on the flat ground. */
const thing = (id: number, name: string, x: number, size: { x: number; y: number; z: number }): MapObject =>
  ({
    id,
    name,
    x,
    y: size.y / 2,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: size,
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject
const mount = (name: string): MapObject => thing(BUILDING, name, 0, { x: 640, y: 352, z: 640 })
/** A crate with nothing in it: a wall like any other prop. */
const crate = thing(CRATE, 'CRATE4', 4000, { x: 256, y: 256, z: 256 })

interface Scene {
  game: Game
  engine: Engine
  acting: Pig
  friend: Pig
  enemy: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean, limit?: number) => void
  /** The clock run out, up to the frame the turn's end has begun. */
  endTurn: () => void
}

const scene = ({ objects = [crate], mined = false }: { objects?: MapObject[]; mined?: boolean } = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 600, z: 0, heading: -Math.PI / 2, body: NO_BODY },
      { x: 0, z: 3000, heading: 0, body: NO_BODY },
      { x: 0, z: -3000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [acting, friend] = game.players[0].pigs
  const [enemy] = game.players[1].pigs
  const flat = (): number => 0
  const tiles = (x: number, z: number): { type?: number } => (mined && x === 0 && z === 0 ? { type: TILE_MINE } : {})
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tiles),
      terrainArt: [],
      objects,
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tiles),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let at = 0; at < count; at++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean, limit = 3000): void => {
    for (let at = 0; at < limit && !done(); at++) step()
    expect(done(), what).toBe(true)
  }
  step(2)
  return {
    game,
    engine,
    acting,
    friend,
    enemy,
    heard,
    emit: bus.emit,
    step,
    until,
    endTurn: () => {
      game.hurryTurn(STEP_SECONDS)
      step(3)
    }
  }
}

const put = (pig: Pig, x: number, y: number, z: number): void => {
  pig.position = { x, y, z }
}
const flings = (heard: readonly BattleEvent[], pig: Pig): Extract<BattleEvent, { kind: 'flung' }>[] =>
  heard.flatMap((event) => (event.kind === 'flung' && event.pig === pig.id ? [event] : []))
const squeals = (heard: readonly BattleEvent[]): Extract<BattleEvent, { kind: 'pressedOut' }>[] =>
  heard.flatMap((event) => (event.kind === 'pressedOut' ? [event] : []))
const land = ({ emit }: Scene, pig: Pig): void => answerPlain(pig, { flying: false, speed: 10, surface: 0 } as never, emit)
/** 32 a frame at 45 degrees: that much along the ground, and that much up. */
const HOP = fromExeSpeed(32) * Math.SQRT1_2

test.describe('R1, R4 a pig left on nothing at a turn\'s end', () => {
  test('WHEN the turn ends THEN it tumbles down from rest onto what is below, and only then does the next turn come', { tag: '@nodata' }, () => {
    const one = scene()
    const { game, engine, acting, friend, heard } = one
    put(friend, 0, -900, 3000)
    one.endTurn()
    // exe: 0x4952D3 before 0x49530B — asked once the world has been quiet for fifteen
    // frames, not at once.
    one.step(Math.floor((14 * FRAME_SECONDS) / STEP_SECONDS) - 3)
    expect(flings(heard, friend)).toHaveLength(0)
    one.until('thrown', () => flings(heard, friend).length > 0, 10)
    // exe: 0x47D9E6 → 0x470C70, which writes no velocity.
    expect(flings(heard, friend)[0]).toMatchObject({ vx: 0, vy: 0, vz: 0 })
    one.step()
    // exe: 0x470CF5 — clip 0x26.
    expect(engine.anim.wornBy(friend).index).toBe(ANIM.EJECTED)
    // exe: no sound in the throw's arm, 0x47D9BD..0x47D9EB.
    expect(squeals(heard)).toHaveLength(0)
    one.until('down', () => friend.position.y === 0)
    expect(friend.position.x).toBeCloseTo(0, 0)
    expect(game.currentPig, 'the wait stays').toBe(acting)
    const down = heard.length
    one.until('the next turn', () => game.currentPig !== acting)
    // exe: 0x495329 — the quiet starts from nought: no pig moved again.
    expect(heard.slice(down).filter((event) => event.kind === 'flung')).toHaveLength(0)
  })

  test('…32 over the ground it is held, 34 over it is not', { tag: '@nodata' }, () => {
    // exe: 0x47D9A1..0x47D9CD — the second sweep is the box 32.0 lower (0x4BD340), and a
    // corner exactly on the ground counts (0x40E80C).
    for (const [up, thrown] of [
      [32, 0],
      [34, 1]
    ] as const) {
      const one = scene()
      put(one.friend, 0, -up, 3000)
      one.endTurn()
      one.until('the next turn', () => one.game.currentPig !== one.acting)
      expect(flings(one.heard, one.friend), `${up} over it`).toHaveLength(thrown)
    }
  })

  /** A crate whose bottom is `deep` below the top of the box of a pig with its feet
   * 900 over the ground at (0, 3000): over its head, and reaching nowhere near the
   * box 32 lower while `deep` is no more than 32. */
  const overhead = (deep: number): MapObject => ({ ...crate, x: 0, y: 900 + PIG_HEIGHT - deep + 128, z: 3000 })

  test('…a body that meets the top of its box alone holds it where it is', { tag: '@nodata' }, () => {
    // exe: 0x47D96A, 0x47D975 — the sweep where it stands finds it, so the one 32 lower
    // is never made; the third (0x47DA8D) finds nothing 32 or less into the box.
    for (const [deep, thrown, squealed] of [
      [-10, true, false],
      [16, false, false],
      [40, true, true]
    ] as const) {
      const one = scene({ objects: [overhead(deep)] })
      put(one.friend, 0, -900, 3000)
      one.endTurn()
      one.until('the next turn', () => one.game.currentPig !== one.acting)
      expect(flings(one.heard, one.friend).length > 0, `${deep} into it`).toBe(thrown)
      expect(squeals(one.heard).length > 0, `${deep} into it`).toBe(squealed)
      expect(one.friend.position.y, `${deep} into it`).toBeCloseTo(thrown ? 0 : -900)
    }
  })

  test('…and another pig there holds it just so', { tag: '@nodata' }, () => {
    // exe: 0x47D96A — the upper pig is in the lower one's box where it stands, and the
    // lower one in the upper one's: neither is on nothing.
    const one = scene()
    put(one.friend, 0, -900, 3000)
    put(one.enemy, 0, -900 - PIG_HEIGHT + 16, 3000)
    one.endTurn()
    one.until('the next turn', () => one.game.currentPig !== one.acting)
    expect(one.heard.some(({ kind }) => kind === 'flung')).toBe(false)
  })

  for (const whose of ['friend', 'acting'] as const) {
    test(`…on top of the decoy of the ${whose === 'acting' ? 'first' : 'second'} pig of the list it is held`, { tag: '@nodata' }, () => {
      // exe: 0x47D96A, 0x47D9CD — the two sweeps leave no body out. The decoy of the pig
      // the walk is asked for, in the waits the first of the list (0x495305), is passed
      // over in the third sweep's answers alone (0x47DC7C..0x47DC86).
      const one = scene()
      const { game, engine, enemy, heard } = one
      const hidden = one[whose]
      expect(game.pigList.indexOf(hidden.id)).toBe(whose === 'acting' ? 0 : 1)
      put(hidden, 0, 0, 1500)
      expect(engine.hides.concealNow(hidden)).toBe(true)
      const { top } = decoyBox(engine.hides.decoys()[0])
      put(enemy, 0, top, 1500)
      one.endTurn()
      one.until('the next turn', () => game.currentPig !== one.acting)
      expect(flings(heard, enemy)).toHaveLength(0)
      expect(enemy.position.y).toBe(top)
    })

    test(`…and pressed into that decoy it ${whose === 'acting' ? 'stays' : 'hops out'}`, { tag: '@nodata' }, () => {
      // exe: 0x47DC7C..0x47DC86 — [this+0x3B4], the caller's decoy and no other.
      const one = scene()
      const { game, engine, enemy, heard } = one
      const hidden = one[whose]
      put(hidden, 0, 0, 1500)
      expect(engine.hides.concealNow(hidden)).toBe(true)
      put(enemy, 20, 0, 1500)
      one.endTurn()
      one.until('the next turn', () => game.currentPig !== one.acting)
      expect(flings(heard, enemy).length > 0).toBe(whose === 'friend')
    })
  }

  test('…and the acting pig itself is no exception', { tag: '@nodata' }, () => {
    const one = scene()
    const { game, acting, heard } = one
    one.endTurn()
    put(acting, 600, -900, 0)
    one.until('thrown', () => flings(heard, acting).length > 0)
    one.until('down', () => acting.position.y === 0)
    expect(game.currentPig).toBe(acting)
    one.until('the next turn', () => game.currentPig !== acting)
  })
})

test.describe('R2 pigs pressed into each other', () => {
  test('WHEN one is more than 32 into another at the turn\'s end THEN they hop apart at 32 a frame, 45 degrees up, each with a squeal where it stood', { tag: '@nodata' }, () => {
    const one = scene()
    const { game, acting, friend, enemy, heard } = one
    put(friend, 0, 0, 3000)
    put(enemy, 100, 0, 3000)
    one.endTurn()
    one.until('the hop', () => squeals(heard).length > 0)
    // exe: 0x47DC38 — 0x4A9100(32, 0x200, the bearing from the one to the other, 0);
    // each is the other pig in its own turn of the walk (0x47D83B..0x47DE12), the box
    // 48 against the box 80 either way round (0x47DA73).
    const [mine] = flings(heard, friend)
    const [theirs] = flings(heard, enemy)
    expect(mine.vx).toBeCloseTo(-HOP, 0)
    expect(theirs.vx).toBeCloseTo(HOP, 0)
    for (const { vy, vz } of [mine, theirs]) {
      expect(vy).toBeCloseTo(-HOP, 0)
      expect(vz).toBeCloseTo(0, 0)
    }
    // exe: 0x47DC5F — the sound at the pig sent off.
    expect(squeals(heard).map(({ at }) => at.x).sort((a, b) => a - b)).toEqual([0, 100])
    // exe: no TakeDamage in the routine.
    expect(heard.some(({ kind }) => kind === 'hurt')).toBe(false)
    one.until('the next turn', () => game.currentPig !== acting)
    expect(Math.abs(enemy.position.x - friend.position.x)).toBeGreaterThan(128)
  })

  test('…128 apart they are left alone', { tag: '@nodata' }, () => {
    // exe: 0x47DA73 — half 48 against half 80.
    const one = scene()
    put(one.friend, 0, 0, 3000)
    put(one.enemy, 128, 0, 3000)
    one.endTurn()
    one.until('the next turn', () => one.game.currentPig !== one.acting)
    expect(squeals(one.heard)).toHaveLength(0)
  })

  test('…in the very same spot each goes any way at all, and they part', { tag: '@nodata' }, () => {
    // exe: 0x47DBF9 — `rand & 0xFFF` for the bearing.
    const one = scene()
    const { friend, enemy } = one
    put(friend, 0, 0, 3000)
    put(enemy, 0, 0, 3000)
    one.endTurn()
    one.until('the next turn', () => one.game.currentPig !== one.acting)
    expect(Math.max(Math.abs(enemy.position.x - friend.position.x), Math.abs(enemy.position.z - friend.position.z))).toBeGreaterThanOrEqual(128)
  })
})

test.describe('R3 a pig pressed into an object', () => {
  test('WHEN it is more than 32 into a crate THEN it hops out, away from the crate\'s middle, with a squeal there', { tag: '@nodata' }, () => {
    const one = scene()
    const { game, acting, friend, heard } = one
    // 48 into the crate's face: 128 + 80 is a bare touch.
    put(friend, 4160, 0, 0)
    one.endTurn()
    one.until('the hop', () => squeals(heard).length > 0)
    const [hop] = flings(heard, friend)
    // exe: 0x47DDBC — along the line from the thing's middle, 128 up, to the pig's,
    // 160 up: 160 across and 32 up.
    const line = Math.hypot(160, 32)
    // …the pitch cut to a whole 4096th of a turn (0x44E8E0).
    const cut = (fromExeSpeed(32) * 2 * Math.PI) / 4096
    expect(Math.abs(hop.vx - (fromExeSpeed(32) * 160) / line)).toBeLessThan(cut)
    expect(Math.abs(hop.vy + (fromExeSpeed(32) * 32) / line)).toBeLessThan(cut)
    // exe: 0x47DDE3 — the sound at the object.
    expect(squeals(heard)[0].at).toEqual({ x: 4000, y: -128, z: 0 })
    one.until('the next turn', () => game.currentPig !== acting)
    expect(friend.position.x, 'out of it').toBeGreaterThan(4000 + 128 + 48)
  })

  test('…and out of a building or a vehicle just so', { tag: '@nodata' }, () => {
    for (const name of ['SHELTER', 'TANK']) {
      const one = scene({ objects: [mount(name)] })
      const { game, acting, friend, heard } = one
      put(friend, 0, 0, 320)
      one.endTurn()
      one.until('the hop', () => squeals(heard).length > 0)
      one.until('the next turn', () => game.currentPig !== acting)
      expect(friend.position.z, name).toBeGreaterThan(320)
    }
  })
})

test.describe('a pig dead in the middle of a crate (#1799)', () => {
  /** A CRATE1 as the exe builds one, 192 by 192 by 256 (`objects/pickup-box.md`), with
   * a weapon in it, under the friend. */
  const under: MapObject = {
    ...thing(CRATE, 'CRATE1', 0, { x: 192, y: 192, z: 256 }),
    type: 67,
    z: 3000,
    contents: { weapon: 1, amount: 2 }
  }

  test('WHEN the crate has something for it THEN it hops once, straight up, and has it on the way', { tag: '@nodata' }, () => {
    const one = scene({ objects: [under] })
    const { game, engine, acting, friend, heard } = one
    one.endTurn()
    one.until('the next turn', () => game.currentPig !== acting)
    const hops = flings(heard, friend)
    expect(hops).toHaveLength(1)
    // exe: 0x47DDBC — 32 a frame along the line between the two middles, which is plumb:
    // the pitch 0x400 (`turns/drop-and-shove.md` § A pig dead in the middle).
    expect(hops[0].vy).toBeCloseTo(-fromExeSpeed(32), 6)
    expect(hops[0].vx).toBeCloseTo(0, 6)
    expect(hops[0].vz).toBeCloseTo(0, 6)
    // exe: 0x466825, 0x4668AD — on the first step of the hop, whoever's turn it is.
    expect(heard.filter(({ kind }) => kind === 'collected')).toEqual([expect.objectContaining({ pig: friend.id })])
    expect(engine.scenery.remaining()).toEqual([])
  })

  for (const whose of ['another pig', 'the acting one'] as const) {
    test(`WHEN its kit is full THEN ${whose} hops once and is put on top, the crate still there`, { tag: '@nodata' }, () => {
      const one = scene({ objects: [under] })
      const { game, engine, acting, heard } = one
      const pig = whose === 'the acting one' ? acting : one.friend
      pig.carrying.length = 0
      for (let skill = 100; pig.carrying.length < MAX_SLOTS; skill++) pig.carrying.push({ skill, amount: 1 })
      if (pig === acting) {
        put(one.friend, 2000, 0, 3000)
        engine.battle.warp(0, 3000, 0)
        one.step(1)
      }
      one.endTurn()
      one.until('its hop', () => engine.battle.aloft(pig))
      engine.battle.spin(pig, 81)
      one.until('it is down', () => !engine.battle.aloft(pig))
      if (pig === acting) {
        // What the camera follows and the pig wears: exe: 0x4714E7..0x47150C, clip 10 once,
        // and 0x471600, the spin gone.
        const { loco } = engine.battle.view()
        expect(loco).toMatchObject({ y: pig.position.y, clip: ANIM.LAND, commit: true, spin: 0 })
      }
      one.until('the next turn', () => game.currentPig !== acting)
      expect(flings(heard, pig)).toHaveLength(1)
      // exe: 0x4711D8, 0x47123A: 52.3 up after the second step it moves at 9.9, under 25,
      // and settles. 0x4798B0: the lift in steps of 32 clears the crate's 192 with the
      // fourth, 128 (`turns/hop-in-crate.py`).
      expect(-pig.position.y).toBeCloseTo(52.3 + 128, 1)
      expect(pig.position.x).toBeCloseTo(0, 6)
      expect(pig.position.z).toBeCloseTo(3000, 6)
      expect(engine.battle.aloft(pig)).toBe(false)
      expect(engine.scenery.remaining().map(({ id }) => id)).toEqual([CRATE])
      // …and there it stays through the enemy's turn. Its own ends too, wherever that one
      // leaves it.
      for (let turn = 0; turn < 4; turn++) {
        const now = game.currentPig
        game.cutTurnStart()
        one.step(2)
        one.endTurn()
        one.until(`turn ${turn + 2} over`, () => game.currentPig !== now)
        // …and is seen up there at its own card, whose picture is the walk's own.
        if (game.currentPig === pig) expect(engine.battle.view().loco.y).toBeCloseTo(pig.position.y, 6)
        if (turn === 0) expect(flings(heard, pig)).toHaveLength(1)
        expect(-pig.position.y).toBeCloseTo(52.3 + 128, 1)
      }
    })
  }
})

test('R5 WHEN they are dead, hidden, inside or off the field THEN the wait moves none of them', { tag: '@nodata' }, () => {
  // exe: 0x47D857..0x47D88D (states 1, 3, 4, 6, 7, 8), 0x47D893 (hidden).
  const inside = scene({ objects: [mount('SHELTER')] })
  inside.engine.indoors.goIn(inside.friend, inside.engine.indoors.all()[0], copyLocomotion(inside.engine.battle.view().loco))
  const hidden = scene()
  put(hidden.friend, 0, -900, 3000)
  hidden.friend.hidden = true
  const gone = scene()
  put(gone.friend, 0, -900, 3000)
  Object.assign(gone.friend, { gone: true, health: 0 })
  for (const one of [inside, hidden, gone]) {
    one.endTurn()
    one.until('the next turn', () => one.game.currentPig !== one.acting)
    expect(flings(one.heard, one.friend)).toHaveLength(0)
  }
})

test.describe('R6 a plain landing, and a way out of a building', () => {
  test('WHEN a jump lands THEN a pig left on nothing drops there and then, and the jumper waits for it', { tag: '@nodata' }, () => {
    const one = scene()
    const { game, engine, acting, friend, heard } = one
    put(friend, 0, -900, 3000)
    engine.battle.jump()
    one.until('up', () => engine.battle.view().loco.airborne !== null)
    expect(flings(heard, friend)).toHaveLength(0)
    one.until('landed', () => heard.some(({ kind }) => kind === 'landed'))
    // exe: 0x470B20 at the end of `Pig::Land`, 0x495420 on its answer (0x470B25..0x470B2F).
    expect(flings(heard, friend)).toHaveLength(1)
    one.step()
    expect(engine.battle.situation().locked, 'nobody drives').toBe(true)
    const left = game.timeLeft
    one.until('down', () => friend.position.y === 0)
    // exe: 0x48FEE1 — mode 13 holds the clock only while `[game+0x4D8]` is up.
    expect(game.timeLeft, 'the clock runs').toBeLessThan(left)
    one.until('given back', () => !engine.battle.situation().locked, 120)
    expect(game.currentPig).toBe(acting)
  })

  test('…and with every pig where it belongs the jumper goes on at once', { tag: '@nodata' }, () => {
    const one = scene()
    one.engine.battle.jump()
    one.until('landed', () => one.heard.some(({ kind }) => kind === 'landed'))
    one.step(2)
    expect(one.engine.battle.situation().locked).toBe(false)
    expect(one.heard.some(({ kind }) => kind === 'flung')).toBe(false)
  })

  test('…a canopy lost on something, or an airship\'s drop touching down, asks after nobody', { tag: '@nodata' }, () => {
    // exe: `callers 47D800` — 0x470B20, 0x47CA95, 0x47CB3E, 0x49530B, 0x4953D5: 0x471A10
    // is none of them.
    const one = scene()
    put(one.friend, 0, -900, 3000)
    answerDropped(one.enemy, 0, one.emit)
    expect(flings(one.heard, one.friend)).toHaveLength(0)
  })

  for (const [name, itself] of [
    // The box is 352 tall and the way out a multiple of 128 (0x47975F), so it comes
    // out more than 32 over the roof: on nothing itself.
    ['SHELTER', 1],
    ['TANK', 0]
  ] as const) {
    test(`WHEN a pig gets out of a ${name} THEN a pig on nothing drops, and the wait opens`, { tag: '@nodata' }, () => {
      const one = scene({ objects: [mount(name)] })
      const { engine, acting, friend, heard } = one
      engine.indoors.goIn(acting, engine.indoors.all()[0], copyLocomotion(engine.battle.view().loco))
      put(friend, 0, -900, 3000)
      engine.battle.action(ActionPress.DoorOrPutAway)
      one.until('out', () => engine.indoors.inside(acting) === null)
      expect(flings(heard, friend)).toHaveLength(0)
      one.until('the clip has run', () => heard.some(({ kind }) => kind === 'shot'))
      // exe: 0x47CB3E, 0x47CA95 — in the toggle, at the clip's end.
      expect(flings(heard, friend)).toHaveLength(1)
      expect(flings(heard, acting)).toHaveLength(itself)
      one.step(2)
      expect(engine.battle.situation().locked).toBe(true)
      one.until('down', () => friend.position.y === 0)
      one.until('given back', () => !engine.battle.situation().locked)
      expect(one.game.currentPig).toBe(acting)
    })
  }
})

test('R6 WHEN a pig comes out of a building within 32 of its roof THEN it drops onto it and is the player\'s at once', { tag: '@nodata' }, () => {
  // exe: 0x47D9A1..0x47D9CD — the roof is in the box 32 lower, so nobody is moved, and
  // 0x47CB43 leaves the beat alone. The roof is 380 up, the way out 384 and what its
  // steps overrun.
  const one = scene({ objects: [thing(BUILDING, 'SHELTER', 0, { x: 640, y: 380, z: 640 })] })
  const { engine, acting, heard } = one
  engine.indoors.goIn(acting, engine.indoors.all()[0], copyLocomotion(engine.battle.view().loco))
  engine.battle.action(ActionPress.DoorOrPutAway)
  one.until('the clip has run', () => heard.some(({ kind }) => kind === 'shot'))
  expect(acting.position.y).toBeLessThan(-384)
  expect(flings(heard, acting)).toHaveLength(0)
  one.step(2)
  expect(engine.battle.situation().locked).toBe(false)
})

test.describe('R7 a climb thrown by a plain landing, whoever climbs', () => {
  /** The friend a phantom on the carrier's list, picked by the driver's EJECT: it climbs
   * in again from where it stands (`objects/climb-hit.md` § EJECT on the phantom). */
  const climbing = (): Scene => {
    const one = scene({ objects: [mount('CARRY')] })
    const { engine, acting, friend } = one
    const carrier = engine.indoors.all()[0]
    engine.indoors.goIn(acting, carrier, copyLocomotion(engine.battle.view().loco))
    engine.indoors.list(friend, carrier)
    put(friend, 0, 0, 500)
    friend.heading = Math.PI
    one.step(2)
    acting.holding = SKILL.EJECT_PIG
    one.until('EJECT is up', () => engine.battle.view().mayAct)
    engine.battle.setFiring(true, true)
    one.step()
    engine.battle.setFiring(false, false)
    one.until('the friend climbs', () => engine.battle.climbingIn(friend), 60)
    one.step(70)
    expect(engine.battle.climbingIn(friend), 'gliding').toBe(true)
    return one
  }

  test('WHEN another pig lands THEN the phantom drops, gets up, and is in all the same, listed once', { tag: '@nodata' }, () => {
    const one = climbing()
    const { engine, friend, enemy, heard } = one
    const listed = engine.indoors.occupants(BUILDING)
    land(one, enemy)
    // exe: 0x47D96A, 0x47D9CD, 0x47D9E6 — bit 0 up, both sweeps find nothing, whoever
    // climbs (`objects/climb-thrown.md` § The throw); 0x470D09 clears the bit.
    expect(flings(heard, friend)).toHaveLength(1)
    expect(engine.battle.climbingIn(friend)).toBe(false)
    one.step()
    expect(engine.battle.aloft(friend)).toBe(true)
    one.until('down', () => !engine.battle.aloft(friend))
    expect(engine.indoors.inside(friend)).toBeNull()
    // exe: 0x46E5E6..0x46E5F4, 0x4714E7 — the climb goes on past the get-up.
    one.until('in after all', () => engine.indoors.inside(friend) !== null)
    expect(engine.indoors.occupants(BUILDING)).toBe(listed)
  })

  test('…and hurt while it drops, it stays outside and on the list', { tag: '@nodata' }, () => {
    const one = climbing()
    const { engine, friend, enemy, emit } = one
    const listed = engine.indoors.occupants(BUILDING)
    land(one, enemy)
    one.step()
    // exe: 0x467BAA..0x467BD1.
    hurtPig(friend, 1, false, emit)
    one.until('down', () => !engine.battle.aloft(friend))
    one.step(120)
    expect(engine.indoors.inside(friend)).toBeNull()
    expect(engine.indoors.occupants(BUILDING)).toBe(listed)
  })

  test('A mine under the way in is not trodden on by the pig the door carries over it', { tag: '@nodata' }, () => {
    // exe: 0x46D550..0x46D55C, 0x46D728..0x46D734 — the tread's arm (0x46BFD9) is in the
    // walk's update, run only for a pig asked to move, `[pig+0x318]`.
    const one = scene({ objects: [mount('SHELTER')], mined: true })
    const { engine, acting, heard } = one
    engine.battle.action(ActionPress.DoorOrPutAway)
    one.until('in', () => engine.indoors.inside(acting) !== null)
    expect(acting.position.x, 'over the mine\'s tile').toBeLessThan(512)
    expect(heard.some(({ kind }) => kind === 'mineTripped')).toBe(false)
  })
})
