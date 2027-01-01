// PHASE 002 (domain) — A GENERATED LEVEL'S PIGS as the battle opens (#1896): all
// of them facing +x, landed by the first steps, what START OF GAME waits for, and
// where a death match's dead pig comes back. Whole headless engines on made
// ground; no installation.
//
// The source is `parachute/generated-drop.md` in the disasm repo, with
// `objects/gen-objects.md` § The pigs for the drop and `damage/respawn.md` for
// the comeback. lib/game/generated/fielding.ts, lib/game/dropIn.ts,
// lib/game/battle/openingWait.ts.

import { expect, test } from '@playwright/test'

import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { createDropIn } from '../src/lib/game/dropIn'
import { LANDING_DUST_EFFECT } from '../src/lib/game/effects'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import { fieldGenerated } from '../src/lib/game/generated/fielding'
import type { GeneratedFielding } from '../src/lib/game/generated/fielding'
import { dropPigs } from '../src/lib/game/generated/pigDrop'
import { kill } from '../src/lib/game/health'
import { ANIM, GET_UP_FRAMES, restingY } from '../src/lib/game/locomotion'
import { cellsOf } from '../src/lib/game/mapCells'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { newSides } from '../src/lib/game/multiPlayerSetup'
import { musterGame } from '../src/lib/game/muster'
import { DropLift } from '../src/lib/game/parachute'
import { EMPTY_WORD } from '../src/lib/game/pregameCard'
import { seeded } from '../src/lib/game/random'
import { headingOfYaw } from '../src/lib/game/targeting'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { canopyOver } from './canopyFixture'
import { terrain, terrainBlocks } from './fixture'

/** Ground whose vertices differ by up to 600: steep, and still dropped on
 * (700, 0x453B32). */
const rough = (x: number, z: number): number => {
  const wave = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return 1000 + Math.floor((wave - Math.floor(wave)) * 600)
}
const ROUGH = terrain(rough)

const TEAMS = Array.from({ length: 6 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_row, row) => `N${nation}P${row}`)
}))

const fieldedOn = (ground: TerrainQuery, mirrored: boolean, seed: number): GeneratedFielding =>
  fieldGenerated(
    cellsOf(ground),
    [],
    { sides: newSides([SlotState.Player, SlotState.Player], TEAMS, seeded(1)), pigs: FIRST_FIELD_STATES[FieldRow.Pigs] },
    { mirrored, pickUps: 0 },
    new CrtRand(seed)
  )

/** The engine's own steps in so many of the exe's. */
const steps = (frames: number): number => Math.round((frames * FRAME_SECONDS) / STEP_SECONDS)
/** The landing's step and the five still ones after it. */
const HELD = 1 + steps(5)

interface Bench {
  bus: BattleBus
  game: Game
  engine: Engine
  fielding: GeneratedFielding
  heard: BattleEvent[]
  pigs: Pig[]
  kinds(): BattleEvent['kind'][]
  step(count?: number): void
}

/** A generated level's battle of two sides, opening on the card (one machine) or
 * straight at START OF GAME (a network game). */
const bench = ({
  pregame,
  scoreGame = null,
  fielding = fieldedOn(ROUGH, false, 7)
}: {
  pregame: boolean
  scoreGame?: ScoreGame | null
  fielding?: GeneratedFielding
}): Bench => {
  const game = musterGame({ squads: fielding.squads, map: 'GENMUD', ground: ROUGH, bodyOf: () => NO_BODY }, 2, false, scoreGame)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(rough),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 128 }, () => ({ frameCount: GET_UP_FRAMES, rotations: new Float32Array(GET_UP_FRAMES * 45) })),
      skeleton: [],
      map: 'GENMUD',
      parachutes: true
    },
    bus,
    onChanged: () => {},
    query: ROUGH,
    pregame,
    respawnStores: fielding.stores
  })
  return {
    bus,
    game,
    engine,
    fielding,
    heard,
    pigs: game.players.flatMap((player) => player.pigs),
    kinds: () => heard.map((event) => event.kind),
    step(count = 1) {
      for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
    }
  }
}

const FIRE = { acting: { ...EMPTY_WORD, freshFire: true }, waiting: EMPTY_WORD }

test.describe('R1, R2 the facing', () => {
  for (const mirrored of [false, true]) {
    test(`every pig of every side faces +x${mirrored ? ', on a mirrored level too' : ''}, the turn drawn all the same`, { tag: '@nodata' }, () => {
      const { squads, drop } = fieldedOn(ROUGH, mirrored, 7)
      for (const { heading } of squads.flatMap((squad) => squad.spawns)) {
        // exe: parachute/generated-drop.md § The facing, 0x4A6946 — made with yaw 0, and
        // 0x46AF38..0x46AF41 leaves a pig under its canopy unturned. Yaw 0 is +x.
        expect(Math.sin(heading ?? NaN)).toBeCloseTo(1)
        expect(Math.cos(heading ?? NaN)).toBeCloseTo(0)
      }
      // exe: 0x453EDA..0x453EE5 — `rand % 0xFFF` for each. Not mirrored, every pig draws
      // its tile and then its turn, so the same stream gives the same drop.
      const stream = new CrtRand(7)
      const sides = squads.flatMap((squad, side) => squad.spawns.map(() => side))
      expect(dropPigs(cellsOf(ROUGH), [], sides, { mirrored, teams: 2 }, stream).pigs).toEqual(drop.pigs)
      expect(new Set(drop.pigs.map((pig) => pig.turn)).size).toBeGreaterThan(1)
      // …and after it the stream stands where the crates' draws have always begun.
      if (!mirrored) return
      const check = new CrtRand(7)
      const half = sides.length / 2
      for (let pig = 0; pig < half; pig++) for (let draw = 0; draw < 3; draw++) check.next()
      for (let pig = 0; pig < half; pig++) check.next()
      expect(stream.state).toBe(check.state)
    })
  }
})

test.describe('R3 the landing', () => {
  test('the first step lands every pig where it stands, whatever the slope', { tag: '@nodata' }, () => {
    const count = 400
    const { pigs: spots } = dropPigs(cellsOf(ROUGH), [], Array.from({ length: count }, () => 0), { mirrored: false, teams: 2 }, new CrtRand(3))
    const game = new Game({
      players: [{ name: 'A', pigNames: spots.map((_, n) => `P${n}`) }],
      spawns: spots.map(({ x, z }) => ({ x, z, y: restingY(ROUGH, x, z), drop: DropLift.Placed }))
    })
    const { pigs } = game.players[0]
    const heard: BattleEvent[] = []
    const dropIn = createDropIn(pigs, canopyOver(ROUGH), (event) => heard.push(event))
    dropIn.update(STEP_SECONDS, false)
    // exe: parachute/generated-drop.md § The landing — 399 of 400 in the first step on
    // such ground, the last in the third: the whole-number cuts of 0x4A5140.
    expect(dropIn.live().length).toBeLessThanOrEqual(1)
    dropIn.update(STEP_SECONDS, false)
    dropIn.update(STEP_SECONDS, false)
    expect(dropIn.running()).toBe(false)
    expect(heard.filter((event) => event.kind === 'dropLanded')).toHaveLength(count)
    pigs.forEach((pig, n) => {
      // exe: 0x47188F..0x4718AA — the standing height again, x and z not written.
      expect(pig.position).toEqual({ x: spots[n].x, y: restingY(ROUGH, spots[n].x, spots[n].z), z: spots[n].z })
    })
  })

  test('with no canopy drawn and no health lost: the dust, the landing\'s sound, and the get-up once', { tag: '@nodata' }, () => {
    const { engine, heard, pigs, kinds, step } = bench({ pregame: true })
    const health = pigs.map((pig) => pig.health)
    // exe: 0x47FBD4 ahead of 0x47FC3E — the world steps before the first picture, so none
    // has a canopy, nor a pig hanging under one (clip 0x52).
    expect(pigs.map((pig) => engine.anim.wornBy(pig).index)).not.toContain(ANIM.PARACHUTE)
    step()
    expect(engine.dropIn.running()).toBe(false)
    expect(kinds()).not.toContain('dropOpened')
    // exe: 0x4719CB..0x4719E9 — I_PICKUP at 40/150 and a footstep at 60 are this event's
    // (unit/parachuteSounds.spec.ts, R3).
    expect(heard.filter((event) => event.kind === 'dropLanded').map((event) => event.pig)).toEqual(pigs.map((pig) => pig.id))
    expect(heard.filter((event) => event.kind === 'dropLanded').every((event) => !event.wet)).toBe(true)
    // exe: 0x4719B4..0x4719B9 — effect 0x1E, one at each pig.
    for (const pig of pigs) {
      const there = engine.effects.all().filter(({ at }) => at.x === pig.position.x && at.z === pig.position.z)
      expect(there.filter(({ row }) => row?.id === LANDING_DUST_EFFECT.id)).toHaveLength(1)
    }
    // exe: 0x4717EE..0x471804, 0x46EDA2..0x46EE04 — clip 10, once, 11 updates, the landing
    // step's own the first; the acting pig's as anybody's.
    expect(ANIM.LAND).toBe(10)
    const over = steps(11)
    for (let update = 1; update <= over + 1; update++) {
      for (const pig of pigs) {
        const worn = engine.anim.wornBy(pig)
        if (update <= over) expect([worn.index, worn.once, worn.elapsed]).toEqual([ANIM.LAND, true, expect.closeTo(update * STEP_SECONDS)])
        expect(engine.anim.animating(pig)).toBe(update * STEP_SECONDS < 11 * FRAME_SECONDS)
      }
      step()
    }
    expect(heard.filter((event) => event.kind === 'clip' && event.index === ANIM.LAND)).toHaveLength(pigs.length)
    // exe: 0x4717D0 takes none.
    expect(pigs.map((pig) => pig.health)).toEqual(health)
  })

  test('a move cuts the get-up', { tag: '@nodata' }, () => {
    const { engine, game, step } = bench({ pregame: false })
    step(HELD + 1)
    game.cutTurnStart()
    step()
    const pig = game.currentPig
    engine.anim.playOnce(pig, ANIM.LAND)
    step()
    expect(engine.anim.wornBy(pig).index).toBe(ANIM.LAND)
    // exe: 0x46EDAB..0x46EDF0.
    engine.battle.setIntent(1, 0, true)
    step()
    expect(engine.anim.wornBy(pig).index).not.toBe(ANIM.LAND)
  })
})

test.describe('R4, R5 what it holds up', () => {
  test('one machine: it is over under the card, and PLAY THIS LEVEL starts the first turn at once', { tag: '@nodata' }, () => {
    const { engine, kinds, step } = bench({ pregame: true })
    step()
    engine.battle.pregamePass(FIRE)
    // exe: 0x49694E..0x496956 — no canopy up as the card closes: nothing to wait for.
    expect(engine.snapshot().pigs.some((pig) => pig.underCanopy)).toBe(false)
    expect(engine.battle.situation()).toMatchObject({ pregame: false, dropping: false })
    step()
    expect(kinds()).toContain('turnBegan')
  })

  test('a FIRE already held takes the card ahead of the first step, and START OF GAME waits then', { tag: '@nodata' }, () => {
    const { engine, kinds, step } = bench({ pregame: true })
    engine.battle.pregamePass(FIRE)
    expect(engine.battle.situation()).toMatchObject({ pregame: false, dropping: true })
    step(HELD - 1)
    expect(kinds()).not.toContain('turnBegan')
    step()
    expect(kinds()).toContain('turnBegan')
  })

  test('a network game: five still steps after the landing, the camera on the pig to act', { tag: '@nodata' }, () => {
    const { engine, game, kinds, step } = bench({ pregame: false })
    const opening = game.players[0].pigs[0].id
    // exe: 0x490C35..0x490C4E — the landing is in the first step, then five with nothing awake.
    for (let count = 1; count <= HELD - 1; count++) {
      step()
      expect(engine.dropIn.running()).toBe(false)
      // exe: 0x4969A4 — `[game+0x535]` up; 0x4969B5 — the acting pig the camera's, no other.
      const now = engine.snapshot()
      expect(now).toMatchObject({ dropping: true, acting: opening, visited: null })
      expect(kinds()).not.toContain('turnBegan')
    }
    // exe: 0x490C50..0x490C83 — down again on the sixth pass, a quarter of a second in.
    expect(HELD * STEP_SECONDS).toBeLessThan(0.25)
    step()
    expect(kinds()).toContain('turnBegan')
    expect(engine.battle.situation().dropping).toBe(false)
  })
})

test('R6 a death match\'s dead pig comes back at one of its side\'s drop spots, facing the turn drawn there', { tag: '@nodata' }, () => {
  const { bus, engine, game, fielding, step } = bench({ pregame: false, scoreGame: { target: 5 } })
  step(HELD)
  game.cutTurnStart()
  const dead = game.players[1].pigs[2]
  kill(dead, bus.emit)
  engine.corpses.mark(dead)
  for (let n = 0; n < 500 && !game.waiting(dead); n++) step()
  expect(game.waiting(dead)).toBe(true)
  // exe: 0x453F1C..0x453F64 — its side's points are its side's spots, the turn the yaw;
  // 0x4676D0..0x4676E0 — which the pig is given as it stands. The other four of the side
  // stand on theirs, so the picker hands out the dead pig's own, or nudges off one (0x180).
  const each = game.players[1].pigs.length
  const spots = fielding.drop.pigs.slice(each, 2 * each)
  const near = spots.find((spot) => Math.hypot(spot.x - dead.position.x, spot.z - dead.position.z) <= 0x180 + 1)
  if (near === undefined) throw new Error('it came back away from every spot of its side')
  expect(dead.heading).toBeCloseTo(headingOfYaw(near.turn))
})

test('unchanged: a listed level\'s drop opens its canopies, and its first turn begins as the last one is down', { tag: '@nodata' }, () => {
  const fielding = fieldedOn(ROUGH, false, 7)
  for (const squad of fielding.squads) for (const spawn of squad.spawns) spawn.drop = DropLift.Pass
  const { engine, kinds, step } = bench({ pregame: false, fielding })
  expect(kinds()).toContain('dropOpened')
  step(HELD)
  // exe: 0x4A6704, `parachute/drop-heights.md` — lifted, so not down in a few steps.
  expect(engine.dropIn.running()).toBe(true)
  for (let n = 0; n < 2000 && engine.dropIn.running(); n++) step()
  expect(kinds()).not.toContain('turnBegan')
  step()
  expect(kinds()).toContain('turnBegan')
})
