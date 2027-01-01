// PHASE 002 (domain) — WHAT A HIT ON SCENERY SHOWS: the number over it (#1341) and a
// blade's rings (#1469). A whole headless engine on fixture ground; no installation.
//
// `[exe]` `damage/dummy.md` (the disasm repo): the breakable's TakeDamage floats the number
// of a hit of a whole point or more (0x48D9B6) over the kinds 0x43..0x4B alone, TARGET to
// TARGET5, T_SUP to T_SUP3 and DUMMY (0x48D9C2..0x48D9D4). The melee's pass over the
// dummies plays the weapon's impact sound and takes ten points, and has no effect in it
// (0x4762E0..0x476769): the rings are the pig loop's (0x476187).

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { burst } from '../src/lib/game/blast'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { give } from '../src/lib/game/inventory'
import { DAMAGE_UNIT, damageOf } from '../src/lib/game/projectile'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain, terrainBlocks } from './fixture'
import { earsThat } from './listening'

const BAYONET = 3
const RIFLE = 7
const ID = 9

/** The pieces that print a hit, and some of every sort that does not. */
const PRINTS = ['TARGET', 'TARGET2', 'TARGET3', 'TARGET4', 'TARGET5', 'T_SUP', 'T_SUP2', 'T_SUP3', 'DUMMY']
const SILENT = ['STW04PPP', 'BRF01PPP', 'M1R03PPP', 'S1S_ST01', 'TREEB', 'BRIDGE_S']

const BONES = 15
const CLIP_FRAMES = 69
const CLIPS: ClipFrames[] = Array.from({ length: 128 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * BONES * 3)
}))
/** Every bone at the hip, so the hand is where the pig is. */
const SKELETON: Bone[] = Array.from({ length: BONES }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
const BODY = { footOffset: 100 }

/** A record of `name`, 256 each way, standing on flat ground `z` ahead of the acting pig. */
const record = (name: string, z: number): MapObject => {
  const fields = new Int16Array(31)
  fields[1] = 128
  fields[2] = z
  fields[3] = ID
  fields[8] = 4
  fields[9] = 4
  fields[10] = 4
  // 255: the table's health, not the record's own.
  fields[12] = 0xff
  return objectFromFields(name, fields)
}

interface Scene {
  engine: Engine
  able: Pig
  heard: BattleEvent[]
  sounds: string[]
  emit: (event: BattleEvent) => void
  /** The numbers floating over the battle. */
  shown: () => number[]
  step: () => void
  until: (what: string, done: () => boolean) => void
}

/** ABLE at the origin faces +z with `objects` on the map, and CHARLIE stands at `charlie`. */
const scene = (map: string, objects: MapObject[], charlie = { x: -9000, z: -9000 }): Scene => {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE'] },
      { name: 'THEIRS', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: BODY },
      { ...charlie, heading: 0, body: BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const sounds: string[] = []
  bus.on(createBattleAudio(earsThat(({ sound }) => void sounds.push(sound))).listen)
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: CLIPS, skeleton: SKELETON, map, parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (): void => void engine.update(STEP_SECONDS)
  step()
  return {
    engine,
    able: game.players[0].pigs[0],
    heard,
    sounds,
    emit: bus.emit,
    shown: () => engine.numbers.all().map(({ value }) => value),
    step,
    until: (what, done) => {
      for (let k = 0; k < 60 / STEP_SECONDS && !done(); k++) step()
      expect(done(), what).toBe(true)
    }
  }
}

/** A blast of `points` on the piece's own spot, as every thrown, fired and dropped thing
 * goes off. */
const blasted = (one: Scene, points: number): void => {
  const { x, y, z } = one.engine.targets[0]
  burst(
    { x, y, z },
    { damage: points * DAMAGE_UNIT, reach: blastReach(1024) },
    { pigs: () => [], targets: one.engine.targets, present: () => true, training: false },
    one.emit
  )
}

/** ABLE fires the rifle level at the piece, until the round is over. */
const shot = (one: Scene): void => {
  give(one.able.carrying, RIFLE, 5)
  one.able.holding = RIFLE
  expect(one.engine.shots.fire(one.able, 0)).toBe(true)
  one.until('the round lands', () => one.heard.some(({ kind }) => kind === 'damaged'))
}

/** ABLE presses FIRE with the bayonet in hand, up to the blow landing. */
const stabbed = (one: Scene): void => {
  give(one.able.carrying, BAYONET, 5)
  one.able.holding = BAYONET
  one.step()
  one.until('in hand', () => one.engine.battle.view().mayAct)
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
  one.sounds.length = 0
  one.until('the blade lands', () => one.heard.some(({ kind }) => kind === 'struck'))
}

/** The most rings seen at once while the blow's effects play out, a second. */
const ringsAfter = (one: Scene): number => {
  let most = 0
  for (let at = 0; at < 1; at += STEP_SECONDS) {
    one.step()
    most = Math.max(most, one.engine.effects.rings())
  }
  return most
}

test('#1341 R1: WHEN a blast or a round hurts a wall, a floor, a roof, a stair, a tree or a bridge THEN no number floats over it', { tag: '@nodata' }, () => {
  for (const name of SILENT) {
    for (const hit of [(one: Scene) => blasted(one, 30), shot]) {
      const one = scene('SPEC', [record(name, 1024)])
      const whole = one.engine.targets[0].health
      hit(one)
      // exe: 0x48D9C2..0x48D9D4 — none of these is a kind 0x43..0x4B.
      expect(one.shown(), name).toEqual([])
      // …and the points are gone all the same (0x48D9B9).
      expect(one.engine.targets[0]?.health ?? 0, name).toBeLessThan(whole)
    }
  }
})

test('#1341 R2: WHEN a blast or a round hurts a target, a stand or the dummy THEN its number floats', { tag: '@nodata' }, () => {
  for (const name of PRINTS) {
    const caught = scene('SPEC', [record(name, 1024)])
    blasted(caught, 30)
    // exe: 0x48D9C2..0x48D9D4, 0x48DA5C — the amount in whole points, whatever the piece
    // had left: each of them has one (0x4D6E24..0x4D6E44).
    expect(caught.shown(), name).toEqual([30])
    const hit = scene('SPEC', [record(name, 1024)])
    shot(hit)
    // exe: 0x43831E..0x43832D — the round's row whole.
    expect(hit.shown(), name).toEqual([damageOf(RIFLE)])
  }
})

test('#1341 R3: WHEN the hit is under a point THEN no number floats, even over the dummy', { tag: '@nodata' }, () => {
  for (const name of ['DUMMY', 'STW04PPP']) {
    const under = scene('SPEC', [record(name, 1024)])
    const whole = under.engine.targets[0].health
    blasted(under, 0x7f / DAMAGE_UNIT)
    // exe: 0x48D9B6 — 0x7F or less is past the number, and taken already (0x48D9B9).
    expect(under.shown(), name).toEqual([])
    expect(under.engine.targets[0]?.health ?? 0, name).toBeLessThan(whole)
  }
  const at = scene('SPEC', [record('DUMMY', 1024)])
  blasted(at, 0x80 / DAMAGE_UNIT)
  expect(at.shown(), 'a whole point').toEqual([1])
})

test('#1469 R1: WHEN a blade strikes a training dummy THEN its impact sound plays, ten points go and no ring is thrown', { tag: '@nodata' }, () => {
  const one = scene('CAMP', [record('DUMMY', 150)])
  stabbed(one)
  // exe: 0x476713 — the weapon's impact sound, the bayonet's here.
  expect(one.sounds).toContain('I_STAB')
  // exe: 0x47671A..0x476723 — 0x500, ten points.
  expect(one.heard.flatMap((event) => (event.kind === 'damaged' ? [event.amount] : []))).toEqual([10])
  expect(one.heard.filter(({ kind }) => kind === 'broke')).toHaveLength(1)
  // exe: 0x4762E0..0x476769 — nothing else: the break's own picture has no ring.
  expect(ringsAfter(one)).toBe(0)
})

test('#1469 UNCHANGED: a blade on a pig throws its rings', { tag: '@nodata' }, () => {
  const one = scene('CAMP', [], { x: 0, z: 150 })
  stabbed(one)
  // exe: 0x476187 — in the pig loop; the bayonet's row 0x0A has two (effects/melee-and-breaking.md).
  expect(ringsAfter(one)).toBe(2)
})
