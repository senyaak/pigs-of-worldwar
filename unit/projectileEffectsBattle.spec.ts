// PHASE 002 (domain) — WHAT HANGS ON A PROJECTILE, IN A BATTLE (#807): the fuse, the
// fire-rain flame, the jetpack's exhaust and the trails as entries of the battle's one
// list, made, moved and ended by the real rounds, lobs and pack. A whole headless engine
// on fixture ground, no Electron. The rules alone: unit/projectileEffects.spec.ts.

import { expect, test } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainTile } from '../src/lib/formats/pmg'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import type { Effect } from '../src/lib/game/effects'
import { createBus } from '../src/lib/game/events'

import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DROPLET, MINE_LAYER } from '../src/lib/game/grenade'
import type { Point } from '../src/lib/game/pose'
import { hungId, trailMotes } from '../src/lib/game/hungEffect'
import type { HungEffect } from '../src/lib/game/hungEffect'
import { PuffId } from '../src/lib/game/hurtPuff'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * BONE_FLOATS)
}))

/** Out over open ground, far from either pig. */
const SPOT = { x: -4000, y: -600, z: 0 }

interface Scene {
  engine: Engine
  pig: Pig
  hung: () => HungEffect[]
  ids: () => number[]
  step: () => void
}

const scene = (tile: Partial<TerrainTile> = {}, seed = 7): Scene => {
  const flat = (): number => 0
  const tiles = (): Partial<TerrainTile> => tile
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pig'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 3000, z: 3000, heading: 0, body: { footOffset: 160 } },
      { x: 9000, z: 9000, heading: 0, body: { footOffset: 160 } }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tiles),
      terrainArt: [],
      objects: [],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tiles),
    computer: () => false,
    seed
  })
  const hung = (): HungEffect[] => engine.snapshot().effects.flatMap((one) => (one.hung === null ? [] : [one.hung]))
  return {
    engine,
    pig: game.players[0].pigs[0],
    hung,
    ids: () => hung().map((one) => hungId(one.art)),
    step: () => engine.update(STEP_SECONDS)
  }
}

/** The steps in which this many of the exe's frames end (docs/facts/time.md). */
const stepsOf = (frames: number): number => Math.ceil((frames * FRAME_SECONDS) / STEP_SECONDS - 1e-6)

/** Step until `done`, and how many steps it took. */
const stepUntil = (step: () => void, done: () => boolean): number => {
  for (let n = 1; n <= 1000; n++) {
    step()
    if (done()) return n
  }
  throw new Error('it never came')
}

test('#807: a laid charge\'s fuse stands 0x3C over its body for as long as it does, and nine frames more', { tag: '@nodata' }, () => {
  // exe: weapons/laid-charge-rest.md — at rest the body is its box's half height over
  // the ground: 64 for TNT (kind 53, 0x4322A2), 96 for 38 SUPER TNT (kind 52,
  // 0x432296); effects/fuse.md, 0x432447 — the fuse 0x3C over that.
  const charges: [number, number][] = [
    [SKILL.TNT, 64],
    [38, 96]
  ]
  for (const [skill, half] of charges) {
    const { engine, hung, ids, step } = scene()
    engine.grenades.drop(skill, { x: SPOT.x, y: -40, z: SPOT.z }, 0, 0, 0)
    expect(ids()).toEqual([0x1d])
    for (let n = 0; n < 40; n++) step()
    expect(engine.grenades.all()).toHaveLength(1)
    const [{ seat }] = hung()
    if (seat === null) throw new Error('the charge still stands')
    expect(seat.at.x).toBe(SPOT.x)
    expect(seat.at.y).toBeCloseTo(-half - 60, 6)
    stepUntil(step, () => engine.grenades.all().length === 0)
    // exe: effects/fuse.md § The frame, 0x486C2F — its particle, 91 when the charge was
    // last there, goes to 100 in nine frames, the first in the step the charge went.
    expect(stepUntil(step, () => ids().length === 0)).toBe(stepsOf(8))
  }
})

test('#807: a warp drops the effects, and leaves what hangs on a charge that still lies', { tag: '@nodata' }, () => {
  // The remake's own: a warp is the debug surface's, and moves the acting pig alone.
  // exe: 0x48A5E1, effects/system.md — an effect is on its projectile while there is one.
  const { engine, pig, ids, step } = scene()
  engine.grenades.drop(SKILL.TNT, { ...SPOT }, 0, 0, 0)
  engine.effects.puff(PuffId.Hurt, SPOT, SPOT)
  expect(engine.effects.all()).toHaveLength(2)
  engine.battle.warp(pig.position.x + 500, pig.position.z, 0)
  expect(engine.effects.all()).toHaveLength(1)
  for (let n = 0; n < 40; n++) step()
  expect(ids()).toEqual([0x1d])
})

test('#807: a grenade\'s 0x15 comes with it and is laid at its body\'s centre', { tag: '@nodata' }, () => {
  const { engine, hung, ids, step } = scene()
  engine.grenades.drop(SKILL.GRENADE, SPOT, 0, 0, 0)
  // exe: weapons/fire/grenade-trail-and-friction.md — 0x43247B, in the constructor;
  // Init's one particle, and six on its first frame.
  expect(ids()).toEqual([0x15])
  for (let n = 1; n < stepsOf(1); n++) step()
  expect(trailMotes(hung()[0].art)).toHaveLength(1)
  step()
  expect(trailMotes(hung()[0].art)).toHaveLength(7)
  // exe: weapons/fire/grenade-centre.md — the effect stands on the body, a sphere of 64
  // the ground seats 63 over it (0x40ABFF..0x40AC2B). Asked on every fifth frame, which
  // ends on a step.
  let asked = 0
  for (let n = stepsOf(1) + 1; engine.grenades.all().length > 0; n++) {
    step()
    const [shot] = engine.grenades.all()
    if (shot === undefined || n % stepsOf(5) !== 0) continue
    expect(hung()[0].seat?.at.y).toBeCloseTo(shot.y - 63, 6)
    asked++
  }
  expect(asked).toBeGreaterThan(20)
  expect(hung()[0].seat).toBeNull()
})

test('#807: a gun\'s round gets its 0x15 on its second frame and leaves it to fade', { tag: '@nodata' }, () => {
  const { engine, hung, ids, step } = scene()
  expect(engine.shots.release(SKILL.RIFLE, SPOT, 0, 0, undefined)).toBe(true)
  for (let n = 1; n < stepsOf(2); n++) {
    step()
    expect(ids()).toEqual([])
  }
  step()
  // exe: weapons/fire/round-trails.md — made by the update the age reaches 2 in
  // (0x43674D), at the round.
  expect(ids()).toEqual([0x15])
  // The remake's own, not the exe's place (docs/facts/weapons/trails.md, the trail's
  // [gap]): two moves out at its second update, where the exe's round has made one. What
  // the exe gives is the length of a move, 299 for a row of 300 (0x432159), and that an
  // effect is put at a frame's end, though the round is drawn further on.
  const out = ({ x, y, z }: Point): number => Math.hypot(x - SPOT.x, y - SPOT.y, z - SPOT.z)
  expect(hung().map((one) => (one.seat === null ? null : Math.round(out(one.seat.at))))).toEqual([598])
  expect(out(engine.shots.live()[0])).toBeGreaterThan(600)
  for (let n = stepsOf(2); n < stepsOf(5); n++) step()
  const [round] = engine.shots.live()
  const { seat } = hung()[0]
  if (seat === null) throw new Error('the round still flies')
  expect(Math.hypot(seat.at.x - round.x, seat.at.y - round.y, seat.at.z - round.z)).toBeLessThan(1e-3)
  stepUntil(step, () => engine.shots.live().length === 0)
  // exe: 0x48A607 — and four frames later its last puffs are out, the first of them the
  // one the round went in: age step 20, one taken in the frame that laid them.
  expect(stepUntil(step, () => ids().length === 0)).toBeLessThanOrEqual(stepsOf(3))
})

test('#807: a round behind another in the list is what steps the first one\'s new trail at once', { tag: '@nodata' }, () => {
  const { engine, hung, step } = scene()
  engine.shots.release(SKILL.RIFLE, SPOT, 0, 0, undefined)
  engine.shots.release(SKILL.RIFLE, { ...SPOT, z: 400 }, 0, 0, undefined)
  for (let n = 0; n < stepsOf(2); n++) step()
  // exe: effects/child-first-update.md — the first round has the second behind it; the
  // second has the first one's trail by then.
  expect(hung().map((one) => trailMotes(one.art).length)).toEqual([7, 7])
})

test('#807: a droplet burns until it goes, and the water takes its flame in the step it douses it', { tag: '@nodata' }, () => {
  const dry = scene()
  dry.engine.grenades.drop(DROPLET, SPOT, 0, 0, 0)
  expect(dry.ids()).toEqual([0x23])
  stepUntil(dry.step, () => dry.engine.grenades.all().length === 0)
  // exe: effects/fire-rain-flame.md § Its end — gone, its puffs live out (0x48A607).
  expect(dry.ids()).toEqual([0x23])
  expect(dry.hung()[0].seat).toBeNull()
  // …at most twelve frames, the longest-lived puff's.
  expect(stepUntil(dry.step, () => dry.ids().length === 0)).toBeLessThanOrEqual(stepsOf(12))
  // exe: 0x437E0B..0x437E29.
  const wet = scene({ type: TILE_WATER | 4 })
  wet.engine.grenades.drop(DROPLET, SPOT, 0, 0, 0)
  stepUntil(wet.step, () => wet.engine.grenades.all().some((one) => one.sink !== null))
  expect(wet.ids()).toEqual([])
})

test('#807: a mine shell\'s five children carry 0x14 from the step it bursts, and lose it as they lie down', { tag: '@nodata' }, () => {
  const { engine, hung, ids, step } = scene()
  engine.grenades.drop(SKILL.MINE_SHELL, { ...SPOT, y: -900 }, 0, 0, 0)
  const children = (): number => engine.grenades.all().filter((one) => one.skill === 0x103).length
  stepUntil(step, () => children() > 0)
  // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER, 0x434A99, 0x434BBD — five, each with
  // its own; the shell's 0x14 (kind 7, the update's map) is behind them, left to fade.
  expect(ids().filter((id) => id === 0x14)).toHaveLength(6)
  expect(hung().filter((one) => one.seat !== null)).toHaveLength(5)
  // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — the four round the shell first, a
  // quarter turn apart (0x43494A, 0x4349D7), the fifth pass's upright one last (0x434AF1),
  // and each gets its 0x14 before the next is made.
  const ways = hung().flatMap(({ seat }) => (seat === null ? [] : [seat.velocity]))
  const way = ({ x, z }: Point): string => (Math.hypot(x, z) < 1 ? 'up' : `${Math.round(x / Math.hypot(x, z))},${Math.round(z / Math.hypot(x, z))}`)
  expect(ways.map(way)).toEqual(['0,1', '1,0', '0,-1', '-1,0', 'up'])
  // exe: weapons/cluster.md — the arm draws its blast first and makes the children after,
  // so theirs are the last five of the list.
  expect(engine.snapshot().effects.slice(-5).map((one) => one.hung !== null && one.hung.seat !== null)).toEqual(Array(5).fill(true))
  // exe: 0x437F82..0x437FA0 — the landing finishes it.
  const down = (): number => 5 - children()
  while (down() < 5) {
    step()
    expect(hung().filter((one) => one.seat !== null)).toHaveLength(children())
  }
})

test('R7 (#790): a mine shell\'s child ends its trail at its first touch: ground, a pig and water', { tag: '@nodata' }, () => {
  // exe: weapons/cluster.md § The five children — the ground's arm 0x437F82..0x437FA0,
  // a body's 0x43850A..0x438530 and the douse 0x437E0B..0x437E29 each finish the first
  // effect on the child's chain, the 0x14 the shell hung on it (0x434A99, 0x434BBD).
  const wet = { type: TILE_WATER | 4 }
  for (const [what, tile, at] of [
    ['ground', {}, SPOT],
    // Onto the pig standing at (3000, 3000).
    ['a pig', {}, { x: 3000, y: -900, z: 3000 }],
    ['water', wet, SPOT]
  ] as const) {
    const { engine, hung, ids, step } = scene(tile)
    const child = engine.grenades.drop(MINE_LAYER, at, 0, 0, 0)
    if (child === null) throw new Error('the child has no row')
    const flying = (): boolean => engine.grenades.all().includes(child) && child.sink === null
    while (flying()) {
      expect(hung().filter((one) => one.seat !== null), `${what}: in the air`).toHaveLength(1)
      expect(ids()).toEqual([0x14])
      step()
    }
    expect(ids(), `${what}: the step it touches`).toEqual([])
    if (what === 'a pig') expect(engine.mines.laid()[0].y).toBeLessThan(-200)
    // …and nothing hangs a new one on it as it lies, or sinks.
    for (let i = 0; i < 90; i++) {
      step()
      expect(ids(), `${what}: after`).toEqual([])
    }
  }
})

test('#807: a jetpack carries its exhaust from the take-off, and let go of trails 0x14, down into the water too', { tag: '@nodata' }, () => {
  const { engine, pig, hung, ids, step } = scene({ type: TILE_WATER | 4 })
  const { jetpack } = engine
  pig.position = { ...SPOT }
  // 45° in the aim's own units.
  expect(jetpack.begin(pig, 512)).toBe(true)
  // exe: effects/jetpack-exhaust.md, 0x432515, 0x488D58 — both with the pack; it is in
  // no trail map, so ridden it trails nothing else.
  expect(ids()).toEqual([0x21, 0x22])
  stepUntil(step, () => jetpack.bailable() && pig.position.y < -2000)
  expect(ids()).toEqual([0x21, 0x22])
  expect(jetpack.bail()).toBe(true)
  expect(ids()).toEqual([0x21, 0x22, 0x14])
  const { pack } = jetpack.state()
  if (pack === null) throw new Error('no pack')
  // exe: 0x435E1B, after the let-go has moved the pack.
  expect(hung()[2].seat?.at).toEqual({ x: pack.x, y: pack.y, z: pack.z })
  // exe: 0x435DF8..0x435E16 — the jet goes with the pack's next frame.
  expect(stepUntil(step, () => ids().length === 2)).toBeLessThanOrEqual(stepsOf(1))
  expect(ids()).toEqual([0x22, 0x14])
  stepUntil(step, () => jetpack.state().pack?.doused === true)
  // exe: weapons/jetpack-doused.md § A pack let go, then doused — the dark smoke goes in
  // the douse's step, and 0x14 rides down with the pack for its 24 frames of sinking; its
  // last puffs, age step 8, are out twelve frames after those: S36, one step of the
  // battle over for the phase of the frames.
  expect(ids()).toEqual([0x14])
  const steps = stepUntil(step, () => ids().length === 0)
  expect(Math.abs(steps - stepsOf(36))).toBeLessThanOrEqual(1)
})

/** The step a canister's first cloud is let go in: the updates it has had by the step's
 * end, and what hangs in the list. The pigs' own puffs are taken off before every step,
 * and `made` is what is put in the list instead. */
const firstCloud = (skill: number, made: (engine: Engine) => void = () => {}): { frame: number; ids: number[] } => {
  const { engine, ids, step } = scene()
  engine.grenades.drop(skill, { ...SPOT, y: -4000 }, 0, 0, 0)
  const cloud = (): Effect | undefined => engine.snapshot().effects.find(({ gas }) => gas !== null)
  const alone = (): void => {
    engine.effects.clear()
    made(engine)
    step()
  }
  stepUntil(alone, () => cloud() !== undefined)
  return { frame: cloud()?.frame ?? -1, ids: ids() }
}

test('#807: a gas canister\'s own trail stands behind it, so its first cloud is stepped in the step it is made', { tag: '@nodata' }, () => {
  // exe: 0x43247B — the constructor hangs a 0x15 on kinds 26, 27 and 28; 0x4A896B,
  // effects/child-first-update.md § The two cases — with it behind the canister the walk
  // goes on to the cloud.
  // 24 FREEZE, 25 MADNESS and 26 POISON.
  for (const skill of [24, 25, SKILL.POISON_GAS]) {
    expect(firstCloud(skill), `skill ${skill}`).toEqual({ frame: 1, ids: [0x15] })
  }
})

test('#807: nothing of a gas shell\'s own stands behind it, so its first cloud waits a step, unless something was made since', { tag: '@nodata' }, () => {
  // exe: weapons/fire/constructor-other-switch.md, 0x436D68 — kind 4 gets no effect from
  // its constructor and none from the update's map; effects/gas-cloud.md § Its first
  // picture — so the cloud's five puffs are seen unstepped.
  expect(firstCloud(SKILL.GAS_SHELL)).toEqual({ frame: 0, ids: [] })
  // exe: 0x4A7DB0 — anything made after it is behind it, a pig's puff too.
  const puffed = firstCloud(SKILL.GAS_SHELL, ({ effects }) => effects.puff(PuffId.Hurt, SPOT, SPOT))
  expect(puffed).toEqual({ frame: 1, ids: [] })
})

test('#807: two battles of one seed have the same effects, step for step', { tag: '@nodata' }, () => {
  // Every roll is the battle's one stream, so two machines of a network game that step
  // the same inputs have the same list (docs/netplay.md).
  const run = (): string[] => {
    const { engine, pig, step } = scene()
    engine.grenades.drop(SKILL.TNT, { x: SPOT.x, y: -40, z: SPOT.z }, 0, 0, 0)
    engine.grenades.drop(DROPLET, SPOT, 0, 0, 0)
    engine.grenades.drop(SKILL.MINE_SHELL, { ...SPOT, z: 900, y: -900 }, 0, 0, 0)
    engine.shots.release(14, { ...SPOT, x: -6000 }, 0, 0, undefined)
    pig.position = { ...SPOT }
    engine.jetpack.begin(pig, 512)
    const each: string[] = []
    for (let n = 0; n < 150; n++) {
      step()
      each.push(JSON.stringify(engine.snapshot().effects))
    }
    return each
  }
  const [one, other] = [run(), run()]
  for (const mark of ['"fuse":{', '"flame":{', '"exhaust":{', '"trail":{', '"flameTrail":{']) {
    expect(one.some((list) => list.includes(mark)), mark).toBe(true)
  }
  expect(other).toEqual(one)
})
