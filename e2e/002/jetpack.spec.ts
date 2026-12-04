// PHASE 002 — 50 JETPACK through the whole battle: the press, the fuse, the
// ride, and either the landing or the canopy, and the turn ending behind it.
//
// Headless on the real map data, engine-headless style: no app, no renderer.
// unit/jetpack.spec.ts pins the pack's own arithmetic; this pins that the
// BATTLE gives the acting pig to it, follows it, and takes it back — the
// seams a pure spec cannot see (lib/game/battle/ride.ts). Read in
// `weapons/jetpack.md` (the disasm repo).

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { give } from '../../src/lib/game/inventory'
import { JETPACK_EFFECT_ID } from '../../src/lib/game/blast'
import { PilotPhase } from '../../src/lib/game/jetpack'
import { restingY } from '../../src/lib/game/locomotion'
import { SKILL } from '../../src/lib/game/skills'
import type { Game, Pig } from '../../src/lib/game/game'

/** ESTU's hillside, the knockback spec's own spot — open ground. */
const FROM = { x: 6400, z: -8600 }

const battle = async (): Promise<{ engine: Engine; game: Game; heard: BattleEvent[]; pilot: Pig }> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, 'ESTU.PMG'))
  const read = await loadMapObjects(path.join(maps, 'ESTU.POG'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const objects = fielded(read.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, nations(await loadGameText(GAME_DIR, 'fetext')), []),
    map: 'ESTU',
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips: await loadClips(chars),
      skeleton: art.skeleton,
      map: 'ESTU',
      parachutes: false
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()
  const pilot = game.currentPig
  give(pilot.carrying, SKILL.JETPACK, 1)
  pilot.holding = SKILL.JETPACK
  engine.battle.warp(FROM.x, FROM.z, 0)
  // The getting-it-out clip, and the pig settled where it was put.
  for (let frame = 0; frame < 60; frame++) engine.update(STEP_SECONDS)
  return { engine, game, heard, pilot }
}

/** Step until `done`, no more than `limit` steps; how many it took. */
const stepUntil = (engine: Engine, done: () => boolean, limit: number): number => {
  let steps = 0
  while (!done() && steps < limit) {
    engine.update(STEP_SECONDS)
    steps++
  }
  return steps
}

/** One press of FIRE, the way the input layer hands it over. */
const press = (engine: Engine): void => {
  engine.battle.setFiring(true, true)
  engine.update(STEP_SECONDS)
  engine.battle.setFiring(false, false)
}

/** The press, the fuse, and the take-off. */
const takeOff = (engine: Engine): void => {
  press(engine)
  stepUntil(engine, () => engine.jetpack.state().pilot !== null, 120)
  expect(engine.jetpack.state().pilot?.phase, 'the fuse never ended in a take-off').toBe(PilotPhase.Riding)
}

test.beforeEach(() => {
  test.skip(!existsSync(path.join(GAME_DIR, 'warhogs_.exe')), `no game install at ${GAME_DIR}`)
})

test('ridden down: the battle follows the pilot up, throws it off the burst, and ends the turn', async () => {
  const { engine, heard, pilot } = await battle()
  takeOff(engine)
  // The ride: the battle's own copy of the pig — what the scene draws — goes
  // up with it, out of the walk (0x47C872: the body out of the physics).
  stepUntil(engine, () => false, 90)
  const loco = engine.battle.view().loco
  expect(loco.airborne, 'the ride is not the walk\'s flight').toBeNull()
  expect(Math.hypot(loco.x - pilot.position.x, loco.z - pilot.position.z), 'the drawn pig lags the pilot').toBeLessThan(100)
  expect(engine.query.height(loco.x, loco.z) - loco.y, 'the pilot is not up in the air').toBeGreaterThan(500)
  // …and down: the pack bursts with effect 0x52 (0x434F91), the pilot is
  // thrown off it (0x434F4E), and the turn ends behind it (0x434F81).
  stepUntil(engine, () => !engine.jetpack.live(), 60 * 30)
  expect(engine.jetpack.live(), 'the pack never came down').toBe(false)
  expect(heard.filter((event) => event.kind === 'blasted' && event.effect === JETPACK_EFFECT_ID)).toHaveLength(1)
  expect(heard.some((event) => event.kind === 'flung' && event.pig === pilot.id), 'the pilot was not thrown').toBe(true)
  stepUntil(engine, () => engine.battle.view().walkAway !== null, 60 * 20)
  expect(engine.battle.view().walkAway, 'the turn never ended').not.toBeNull()
})

test('let go: the pad steers the canopy down, the pack bursts on its own, and the pilot keeps the turn', async () => {
  const { engine, game, heard, pilot } = await battle()
  give(pilot.carrying, SKILL.JETPACK, 1)
  takeOff(engine)
  // exe: weapons/jetpack.md, 0x435BB3 — nothing until the pack has armed.
  stepUntil(engine, () => engine.jetpack.bailable(), 60)
  expect(engine.jetpack.bailable(), 'the pack never armed').toBe(true)
  stepUntil(engine, () => false, 30)
  press(engine)
  expect(engine.jetpack.state().pilot?.phase, 'the press did not let go').toBe(PilotPhase.Canopy)
  const where = { x: pilot.position.x, z: pilot.position.z }
  expect(heard.some((event) => event.kind === 'dropOpened' && event.pig === pilot.id)).toBe(true)
  // exe: weapons/jetpack-let-go.md, 0x494945..0x495187 — UP drifts the pilot
  // forward under the canopy, +z for a pig warped facing 0, and turns nothing.
  expect(engine.battle.situation().steering, 'the pad does not steer the canopy').toBe(true)
  engine.battle.setIntent(1, 0, true)
  stepUntil(engine, () => false, 60)
  engine.battle.setIntent(0, 0, false)
  expect(pilot.position.x).toBe(Math.trunc(where.x))
  expect(pilot.position.z).toBeGreaterThan(where.z + 100)
  expect(pilot.heading).toBe(0)
  const drifted = { x: pilot.position.x, z: pilot.position.z }
  stepUntil(engine, () => heard.some((event) => event.kind === 'pilotLanded'), 60 * 60)
  // Straight down from there once the keys are off, and on its own feet.
  expect([pilot.position.x, pilot.position.z]).toEqual([drifted.x, drifted.z])
  expect(heard).toContainEqual({ kind: 'pilotLanded', pig: pilot.id, wet: false })
  // exe: 0x495288..0x49531C — mode 13 waits for everything to be still, the
  // pack's own flight and burst included, and then 0x494729 hands the pig back.
  stepUntil(engine, () => !engine.jetpack.live() && !engine.battle.situation().locked, 60 * 60)
  expect(engine.jetpack.live(), 'the pack never came down').toBe(false)
  expect(heard.filter((event) => event.kind === 'blasted' && event.effect === JETPACK_EFFECT_ID)).toHaveLength(1)
  expect(heard.some((event) => event.kind === 'pilotThrown'), 'somebody was thrown off the pack').toBe(false)
  const loco = engine.battle.view().loco
  expect(loco.airborne).toBeNull()
  expect(Math.abs(loco.y - restingY(engine.query, drifted.x, drifted.z)), 'not on the ground').toBeLessThan(2)
  // The turn goes on with the pilot: no end of turn, the same pig, its
  // controls back.
  stepUntil(engine, () => false, 120)
  expect(engine.battle.view().walkAway, 'the turn ended').toBeNull()
  expect(game.currentPig).toBe(pilot)
  expect(engine.battle.situation().locked, 'the controls never came back').toBe(false)
  // exe: 0x471835 — down on dry ground the pack is gone from its back, and
  // FIRE does nothing (`Pig::MayAct`, 0x467A49) until 50 is chosen again.
  expect(pilot.holding).toBe(SKILL.JETPACK)
  press(engine)
  stepUntil(engine, () => false, 60)
  expect(engine.jetpack.live(), 'it flew without its pack').toBe(false)
  engine.battle.announce({ kind: 'chose', skill: SKILL.JETPACK })
  takeOff(engine)
})
