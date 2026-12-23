// PHASE 002 (domain) — A PIG THAT DIES INSIDE A VEHICLE OR A BUILDING (#851): it
// is gone from the picture for good, and its death plays out at the mount's
// middle. A whole headless engine on flat fixture ground; no installation. What
// the canvas shows is e2e/002/dying-inside.spec.ts.
//
// `[exe]`, the disasm repo: `damage/dying-inside.md`. The poison at the top of
// the pig's own turn is what kills one in there (0x470413..0x47041E). Its body
// stays where the mount's last seat put it, the mount's own middle
// (0x440124..0x44018D, 0x49A5F2..0x49A64D), out of the physics, and the draw loop
// passes it by, its shadow with it (0x44E43E..0x44E4FC).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { DEATH_EFFECT, DeathKind, WET_DEATH_DEPTH, WET_DEATH_EFFECT } from '../src/lib/game/corpses'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { isDead, kill } from '../src/lib/game/health'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { unseen } from '../src/lib/game/snapshot'
import type { PigShot } from '../src/lib/game/snapshot'
import { terrain, terrainBlocks } from './fixture'

/** How far a drawn pig's model origin is over its feet (measured in the battle;
 * lib/game/body.ts): NOT where the exe has its body. */
const BODY = { footOffset: 133.5 }
const CLIPS = Array.from({ length: 128 }, () => ({ frameCount: 40, rotations: new Float32Array(40 * 15 * 3) }))

const MOUNT = 1
/** The mount's middle, over ground at 0. */
const AT = { x: 6000, z: -3000 }
/** Every shipped SHELTER's box, 832 by 384 by 640, and every vehicle's 384 high
 * (measured over the 61 POGs' records). */
const HIGH = 384
const WATER = 0x24

type Name = 'SHELTER' | 'TENT_S' | 'TANK' | 'AMLAUNCH'

/** The body of a mount on ground at 0, Y-down. exe: objects/vehicle-collision.md,
 * 0x49E720 — a set-down hull's stands 96 over the ground; a building's is its
 * record's stored centre, damage/dying-inside.md, 0x440124..0x44018D. */
const middle = (name: Name) => ({ ...AT, y: name === 'TANK' || name === 'AMLAUNCH' ? -96 : -HIGH / 2 })

const mount = (name: Name): MapObject =>
  ({
    id: MOUNT,
    name,
    x: AT.x,
    y: HIGH / 2,
    z: AT.z,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: HIGH, z: 640 },
    contents: null,
    // Field 12, 0: the class's own health (0x4A6179..0x4A61AA).
    fields: new Int16Array(31)
  }) as unknown as MapObject

interface Scene {
  game: Game
  engine: Engine
  /** Ours, whose turn it is. */
  able: Pig
  /** Theirs: the one the poison takes at its turn's start, and another inside. */
  dier: Pig
  mate: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean) => void
}

/** Two sides of two. Both of THEIRS sit in the mount, unless `outside`. The
 * other side's first turn falls on its second pig (0x499370). */
const scene = (name: Name, { wet = false, outside = false } = {}): Scene => {
  const spot = (x: number, z: number) => ({ x, z, heading: 0, body: BODY })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(-9000, 9000), spot(-7000, 9000), spot(-9000, -3000), spot(-3000, 3000)]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  // The water only round the mount: everybody else stands dry.
  const tile = (x: number, z: number): { type?: number } =>
    wet && Math.abs(x - AT.x) < 1024 && Math.abs(z - AT.z) < 1024 ? { type: WATER } : {}
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tile),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tile),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(2)
  const [mate, dier] = game.players[1].pigs
  if (!outside) {
    for (const pig of [mate, dier]) {
      const footing = createLocomotion(engine.query, pig.position.x, pig.position.z, pig.heading)
      engine.indoors.seat(pig, engine.indoors.all()[0], footing)
    }
  }
  return {
    game,
    engine,
    able: game.players[0].pigs[0],
    dier,
    mate,
    heard,
    emit: bus.emit,
    step,
    until: (what, done) => {
      for (let k = 0; k < 30 / STEP_SECONDS && !done(); k++) step()
      expect(done(), what).toBe(true)
    }
  }
}

const shotOf = ({ engine }: Scene, pig: Pig): PigShot => {
  const shot = engine.snapshot().pigs.find((one) => one.id === pig.id)
  if (shot === undefined) throw new Error(`no picture of ${pig.name}`)
  return shot
}

const of = <K extends BattleEvent['kind']>({ heard }: Scene, kind: K) =>
  heard.filter((event): event is Extract<BattleEvent, { kind: K }> => event.kind === kind)
/** Where in what was heard the first of this kind is. */
const when = ({ heard }: Scene, kind: BattleEvent['kind']): number => heard.findIndex((event) => event.kind === kind)

/** The dier poisoned on its last points, ABLE's turn run out, and the handover
 * reached: the poison takes it there. */
const poisoned = (one: Scene): void => {
  const { engine, game, dier, heard } = one
  engine.poison.afflict(dier)
  dier.health = 10
  heard.length = 0
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  one.until('the poison taking it', () => isDead(dier))
  expect(game.currentPig).toBe(dier)
}

for (const name of ['SHELTER', 'TANK'] as const) {
  test.describe(`inside a ${name}`, () => {
    test('R1 WHEN the poison kills it THEN it is never in the picture again, and the other pig in there is untouched', { tag: '@nodata' }, () => {
      const one = scene(name)
      const { engine, dier, mate } = one
      const before = { ...shotOf(one, mate) }
      poisoned(one)
      // exe: 0x44E43E..0x44E4FC — states 6, 7 and 8 alike: not drawn, no shadow.
      let steps = 0
      one.until('its body gone', () => {
        steps++
        expect(unseen(shotOf(one, dier)), `drawn ${steps} steps after`).toBe(true)
        // exe: 0x459B92..0x459BA1 — and no name plate.
        expect(shotOf(one, dier).housing?.first).toBe(false)
        return dier.gone
      })
      expect(unseen(shotOf(one, dier))).toBe(true)
      // exe: 0x467D54..0x467D7E — off the mount's list, inside nothing; the mount
      // keeps the other (0x43F880, 0x49A3D0).
      expect(engine.indoors.aboard(MOUNT)).toEqual([mate.id])
      expect(engine.indoors.inside(dier)).toBeNull()
      expect(engine.indoors.inside(mate)?.id).toBe(MOUNT)
      // …its own death's bang going off at the same middle: out of the sweep
      // (0x406A3F).
      expect(mate.health).toBe(before.health)
      expect(isDead(mate)).toBe(false)
      expect(shotOf(one, mate)).toMatchObject({ x: before.x, z: before.z, sheltered: true, housing: { first: true } })
    })

    test('R2 WHEN it dies on land THEN the turn ends at once, and then the camera, the line, the bang, the boots and the crates come at the middle', { tag: '@nodata' }, () => {
      const one = scene(name)
      const { engine, game, dier } = one
      // A slot filled in the battle: what a land death spills (0x468477).
      dier.carrying.push({ skill: SKILL.TNT, amount: 1, gained: true })
      poisoned(one)
      const body = middle(name)
      // exe: 0x467D4F, 0x4944DA — `Game::EndTurn` there and then: mode 13, no card.
      expect(game.starting, 'no card').toBe(false)
      expect(engine.battle.view().walkAway, 'mode 13').not.toBeNull()
      expect(of(one, 'dying'), 'waits for the pass').toHaveLength(0)
      // exe: 0x497798, 0x4977A7 — the pass makes it camera mode 3's subject…
      one.until('the camera on it', () => engine.snapshot().visited !== null)
      const visited = engine.snapshot().visited
      expect(visited).toMatchObject({ pig: dier.id, fallen: true })
      // exe: 0x4A1AB9..0x4A1C7F — …aimed at its body, the mount's middle.
      expect(visited?.body).toEqual({ x: body.x, y: -body.y, z: body.z })
      // exe: 0x4A0991 — the turn's pig in no mount, the spring's distance is not
      // doubled: `[pig+0x170]` is cleared (0x467D7E).
      expect(visited?.inside).toBe(false)
      expect(engine.corpses.live(), 'and its clip has not run').toBe(1)
      one.until('its body gone', () => dier.gone)
      // exe: 0x46F87B..0x46F920 — the dry arm, a poisoned pig's groan for its line.
      expect(of(one, 'dying')).toMatchObject([{ pig: dier.id, wet: false, poisoned: true }])
      expect(of(one, 'dying')[0].unwatched).toBeUndefined()
      const [bang] = of(one, 'blasted')
      // exe: 0x46824B..0x4682BB, 0x4688AD — at `P`, 5 under the body.
      expect(bang).toMatchObject({ effect: DEATH_EFFECT, at: { ...body, y: body.y + 5 } })
      const [left] = of(one, 'remains')
      expect(left).toMatchObject({ pig: dier.id, death: DeathKind.Land })
      // exe: 0x4685FD..0x4686AA — the boots on the GROUND under the middle, their
      // box's centre 64 over it.
      expect(left.boots).toMatchObject({ x: body.x, y: -64, z: body.z })
      // exe: 0x468492..0x4684F7 — the crate 0x84 out at bearing 0, at the middle's
      // own height.
      expect(of(one, 'crateMade')).toMatchObject([{ at: { x: body.x + 0x84, y: body.y, z: body.z } }])
      // exe: 0x4684F7 before 0x4688AD, both before the body is off (0x468AA8).
      expect(when(one, 'dying')).toBeLessThan(when(one, 'crateMade'))
      expect(when(one, 'crateMade')).toBeLessThan(when(one, 'blasted'))
      expect(when(one, 'blasted')).toBeLessThan(when(one, 'remains'))
    })
  })
}

test('R3 WHEN it dies in an AMLAUNCH on the water THEN it drowns unseen at once, the camera not going to it, and the bang is under the bed', { tag: '@nodata' }, () => {
  const one = scene('AMLAUNCH', { wet: true })
  const { engine, game, dier, mate } = one
  poisoned(one)
  one.step(2)
  // exe: 0x46F5C7..0x46F614 — feet down on a wet tile it marks itself: no pass.
  // 0x46F73C..0x46F856 — clip 74 and sound 0x3C, a drowning's, poisoned or not.
  expect(of(one, 'dying')).toMatchObject([{ pig: dier.id, wet: true, unwatched: true }])
  expect(shotOf(one, dier).clip).toBe(ANIM.DROWNING)
  one.until('its body gone', () => {
    const now = engine.snapshot()
    // exe: damage/dying-body.md § The camera on a dying pig — a corpse in the water
    // is not sent for.
    expect(now.visited, 'mode 3').toBeNull()
    expect(now.aftermath, 'the blow\'s camera').toBeNull()
    expect(unseen(shotOf(one, dier))).toBe(true)
    return dier.gone
  })
  // exe: 0x4688E0..0x4688EF, 0x468927 — 1000 under the bed at the body's x and z.
  expect(of(one, 'blasted')).toMatchObject([{ effect: WET_DEATH_EFFECT, at: { ...AT, y: WET_DEATH_DEPTH } }])
  expect(WET_DEATH_DEPTH).toBe(1000)
  // exe: 0x468335 — no boots.
  expect(of(one, 'remains')).toMatchObject([{ death: DeathKind.Water, boots: null }])
  expect(engine.snapshot().aftermath, 'nor to the bang').toBeNull()
  expect(engine.indoors.aboard(MOUNT)).toEqual([mate.id])
  one.until('the turn handed on', () => game.currentPlayer === game.players[0])
})

test('R3 WHEN a living pig sits in an AMLAUNCH on the water THEN the water takes nothing from it, nor moves it, nor holds the turn', { tag: '@nodata' }, () => {
  const one = scene('AMLAUNCH', { wet: true })
  const { engine, game, dier, mate } = one
  const before = { ...shotOf(one, mate) }
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  one.until('their turn', () => game.currentPlayer === game.players[1])
  one.step(100)
  // exe: objects/inside-update.md, 0x46D74F..0x46D761 — states 3 and 4 jump past
  // the ground update, the water's bite (0x470012) and its shore search with it.
  expect(mate.health).toBe(before.health)
  expect(dier.health).toBe(before.health)
  expect(shotOf(one, mate)).toMatchObject({ x: before.x, z: before.z })
  expect(engine.indoors.aboard(MOUNT)).toEqual([mate.id, dier.id])
})

test('R2 WHEN the AMLAUNCH stands on land THEN it dies a land death there', { tag: '@nodata' }, () => {
  const one = scene('AMLAUNCH')
  poisoned(one)
  one.until('the camera on it', () => one.engine.snapshot().visited !== null)
  one.until('its body gone', () => one.dier.gone)
  expect(of(one, 'remains')).toMatchObject([{ death: DeathKind.Land, boots: { x: AT.x, z: AT.z } }])
})

test('R4 WHEN the mount a corpse lies in breaks THEN the corpse is not drawn, not thrown, and dies there at the turn\'s end', { tag: '@nodata' }, () => {
  const one = scene('TENT_S')
  const { engine, dier, mate, heard, game } = one
  kill(dier, one.emit)
  const lay = { ...dier.position }
  const seat = engine.indoors.seatedAt(dier)
  // 47's kind of shell on the roof: forty points, a TENT_S holding twenty-five.
  const { box } = engine.indoors.all()[0]
  expect(engine.grenades.drop(47, { x: box.x, y: box.top - 60, z: box.z }, 0, 0, 0)).not.toBeNull()
  one.until('the tent broken', () => heard.some((event) => event.kind === 'wrecked'))
  one.step()
  // The living one is out and in the air (0x46A5B0)…
  expect(unseen(shotOf(one, mate)), 'the living one drawn').toBe(false)
  expect(engine.tumbles.has(mate), 'and thrown').toBe(true)
  // …the dead one, on no list, is as it was: bit 0 of `[body+0x44]` up, out of
  // the blast's sweep, and `[pig+0x30]` clear.
  // exe: damage/dying-inside.md § Where the body is, § It is not seen.
  expect(engine.tumbles.has(dier), 'thrown').toBe(false)
  expect(dier.position).toEqual(lay)
  expect(engine.corpses.wake(dier), 'still lying').toBe(true)
  expect(unseen(shotOf(one, dier)), 'unseen').toBe(true)
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  one.until('the camera on it', () => engine.snapshot().visited?.pig === dier.id)
  expect(engine.snapshot().visited?.body).toEqual({ x: seat?.x, y: -(seat?.y ?? 0), z: seat?.z })
  one.until('its body gone', () => {
    expect(unseen(shotOf(one, dier))).toBe(true)
    return dier.gone
  })
  expect(of(one, 'remains').find((event) => event.pig === dier.id)?.boots).toMatchObject({ x: AT.x, z: AT.z })
})

test('UNCHANGED: a pig the poison kills outside a mount is drawn as it dies, where it stands', { tag: '@nodata' }, () => {
  const one = scene('SHELTER', { outside: true })
  const { dier } = one
  const stood = { ...dier.position }
  poisoned(one)
  one.until('its body gone', () => {
    if (dier.gone) return true
    expect(unseen(shotOf(one, dier))).toBe(false)
    return false
  })
  expect(dier.position).toEqual(stood)
  expect(of(one, 'blasted')).toMatchObject([{ at: { x: stood.x, y: stood.y - BODY.footOffset, z: stood.z } }])
})
