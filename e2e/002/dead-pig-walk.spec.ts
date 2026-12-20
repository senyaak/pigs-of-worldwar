// PHASE 002 (domain) — A WALKING PIG MEETS A DEAD ONE ONLY WHILE ITS BODY IS IN
// THE PHYSICS. Headless on ESTU's own ground, engine-headless style: no app, no
// renderer.
//
// The exe's walk is `Pig::TryMove`'s sweep, and its candidates are the bodies on
// the map's grid around the mover, less every body with bit 0 of `[body+0x44]`
// up (`movement/sweep.md` § The candidates, 0x406A3C..0x406A42). A death sets
// that bit twice: the state-6 arm on its way to state 7, the dying clip
// (`damage/dying-body.md` § State 6 ends with the body out of the sweeps,
// 0x46F6EF..0x46F6F9), and the dispatcher on its way to state 8, gone
// (`damage/remains.md`, 0x4682D5). So a corpse whose dying clip plays, or whose
// death is over, is nothing a walker meets; a living pig on the same spot is.
//
// What is left on the spot of a land death in the exe is the BOOTS, a breakable
// prop with a box of its own (`damage/remains.md` § The boots' body). This
// engine keeps no box for the boots yet (#1192); when it does, the walk across a
// finished land death below meets the boots and not the pig, and moves its line
// off them.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { bodyExtent } from '../../src/lib/game/body'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { Emit } from '../../src/lib/game/events'
import type { Game, Pig } from '../../src/lib/game/game'
import { die } from '../../src/lib/game/health'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { nations } from '../../src/lib/game/teams'
import type { TerrainQuery } from '../../src/lib/game/terrain'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

const EAST = Math.PI / 2
/** How long each walk is held: long enough to cross the spot with room to spare. */
const WALK_STEPS = 180
/** Where the acting pig waits out a death: far past the corpse's own bang. */
const AWAY = 4000

interface Loaded {
  terrain: Awaited<ReturnType<typeof loadTerrain>>
  objects: ReturnType<typeof fielded>
  clips: Awaited<ReturnType<typeof loadClips>>
  teams: ReturnType<typeof nations>
  art: Awaited<ReturnType<typeof loadModel>>
  query: TerrainQuery
}

let loaded: Loaded

test.beforeAll(async () => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) return
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, 'ESTU.PMG'))
  const read = await loadMapObjects(path.join(maps, 'ESTU.POG'))
  loaded = {
    terrain,
    objects: fielded(read.objects),
    clips: await loadClips(chars),
    teams: nations(await loadGameText(GAME_DIR, 'fetext')),
    art: await loadModel(path.join(chars, 'british.mad'), 'pcgru_me'),
    query: buildQuery(terrain.blocks, terrain.textures)
  }
})

interface Battle {
  engine: Engine
  game: Game
  emit: Emit
  acting: Pig
  other: Pig
}

const battle = (): Battle => {
  const game = musterGame({
    squads: mapSquads(loaded.objects, loaded.teams, []),
    map: 'ESTU',
    ground: loaded.query,
    bodyOf: () => bodyExtent(loaded.art.model.positions)
  })
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: loaded.terrain.blocks,
      terrainArt: loaded.terrain.textures,
      objects: loaded.objects,
      clips: loaded.clips,
      skeleton: loaded.art.skeleton,
      map: 'ESTU',
      parachutes: false
    },
    query: loaded.query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()
  const acting = game.currentPig
  const other = game.players.flatMap((player) => player.pigs).find((pig) => pig !== acting)
  if (other === undefined) throw new Error('ESTU fields one pig')
  return { engine, game, emit: bus.emit, acting, other }
}

const place = (pig: Pig, x: number, z: number): void => {
  pig.position = { x, y: loaded.query.height(x, z), z }
}

interface Walked {
  /** How far east of the start it got at most. */
  furthest: number
  /** How near, across the ground, it came to `spot`. */
  closest: number
}

/** Walk the acting pig east from `from` for WALK_STEPS, or until `until` says so. */
const walkEast = (
  one: Battle,
  from: { x: number; z: number },
  spot: { x: number; z: number },
  until: () => boolean = () => false
): Walked => {
  one.engine.battle.warp(from.x, from.z, EAST)
  one.engine.battle.setIntent(1, 0, true)
  let furthest = 0
  let closest = Infinity
  for (let step = 0; step < WALK_STEPS && !until(); step++) {
    one.engine.update(STEP_SECONDS)
    const { x, z } = one.acting.position
    furthest = Math.max(furthest, x - from.x)
    closest = Math.min(closest, Math.hypot(x - spot.x, z - spot.z))
  }
  one.engine.battle.setIntent(0, 0, false)
  return { furthest, closest }
}


/**
 * A line on ESTU's open ground, measured, not written down: dry and walkable for
 * the length of a walk, well away from every pig the map fields, and one a walk
 * with nobody on it covers straight and far enough to cross a spot halfway
 * along. Answers the start and how far the open walk got.
 */
const openLine = (): { from: { x: number; z: number }; reach: number } => {
  const { query } = loaded
  const probe = battle()
  const pigs = probe.game.players.flatMap((player) => player.pigs)
  for (let z = -12000; z <= 12000; z += 1024) {
    for (let x = -12000; x <= 10000; x += 1024) {
      let open = true
      for (let along = -256; along <= 2048 && open; along += 32) {
        if (query.isWater(x + along, z) || !query.walkable(x + along, z)) open = false
      }
      if (!open) continue
      if (pigs.some((pig) => Math.hypot(pig.position.x - x, pig.position.z - z) < 3000)) continue
      const from = { x, z }
      const walked = walkEast(probe, from, from)
      if (walked.furthest > 8 * PIG_SIDE && Math.abs(probe.acting.position.z - z) < PIG_SIDE / 4) {
        return { from, reach: walked.furthest }
      }
    }
  }
  throw new Error('ESTU has no open line to walk')
}

/** Kill `other` where it stands, by the engine's own death: what the turn-end
 * pass does to a pig under a point, its mark included (lib/game/health.ts
 * `bleedOut`, lib/game/battle/hurtWatch.ts), with no turn ended. */
const kill = (one: Battle): void => {
  die(one.other)
  one.emit({ kind: 'killed', pig: one.other.id })
  one.engine.corpses.mark(one.other)
}

/** Park the walker far from `spot`, kill `other` on it, and step until `until`. */
const dieOn = (one: Battle, spot: { x: number; z: number }, until: () => boolean): void => {
  one.engine.battle.warp(spot.x, spot.z + AWAY, EAST)
  place(one.other, spot.x, spot.z)
  kill(one)
  for (let frames = 0; !until() && frames < 60 * 60; frames++) one.engine.update(STEP_SECONDS)
}

test('a dead pig is in no walk once its dying is on or over, and a living one is', async () => {
  test.skip(!existsSync(path.join(GAME_DIR, 'warhogs_.exe')), `no game install at ${GAME_DIR}`)
  const { from, reach } = openLine()
  // The spot halfway along the open walk: a walk that keeps to the line goes
  // straight over it.
  const spot = { x: from.x + reach / 2, z: from.z }

  // A LIVING pig on the spot is in the walker's way: `TryMove` steps aside round
  // it, and the two bodies never stand in each other.
  // exe: movement/sweep.md § The candidates, 0x406A5C — a body without bit 0 of
  // `[body+0x44]` is a candidate.
  {
    const one = battle()
    place(one.other, spot.x, spot.z)
    const { closest } = walkEast(one, from, spot)
    expect(closest, `the walker came ${closest} from a living pig`).toBeGreaterThan(PIG_SIDE)
  }

  // While the DYING CLIP PLAYS (state 7) nobody walks: the battle watches the
  // dying pig, the exe's mode 15 (lib/game/battle/aftermathBeat.ts), so that half
  // of the read is not a walk this spec can take.
  //
  // A pig whose death is OVER is nothing at all.
  // exe: damage/remains.md, 0x4682D5 — the dispatcher sets bit 0 of `[body+0x44]`
  // on its way to state 8.
  {
    const one = battle()
    dieOn(one, spot, () => one.other.gone)
    expect(one.other.gone, 'its death played out').toBe(true)
    expect(one.game.currentPig, 'the turn is still the walker’s').toBe(one.acting)
    const { closest, furthest } = walkEast(one, from, spot)
    expect(closest, `the walker came ${closest} from where it died`).toBeLessThan(PIG_SIDE / 4)
    expect(furthest, 'and walked on past it').toBeGreaterThan(reach / 2 + 2 * PIG_SIDE)
  }
})
