// THE BRAIN'S GROUND — the questions a brain asks, answered against one
// copy of the map.
//
// This file exists because the brain does not have to be in the tick any
// more. `AiFacts` (lib/game/ai.ts) is data and crosses a pipe; `AiOracles`
// is four terrain lookups and a random stream, and the searches behind them
// ask the map tens of thousands of times per plan — which is a model to keep,
// never a message to send. So each side keeps its own model and builds its
// oracles HERE, from the same function, and they cannot drift apart: the
// engine's seat calls it (lib/game/battle.ts) and so does the brain process
// (src/brain/index.ts).
//
// Nothing in here decides anything. It is the world answering.
//
// Pure, game space, Y-DOWN — like the rest of lib/game.

import { route } from './pathfind'
import type { RouteAsk, WaterMemo } from './pathgrid'
import type { TerrainQuery } from './terrain'
import { isPickup, pickupBox } from './obstacles'
import type { Obstacle, ObstacleField } from './obstacles'
import type { AiFacts, AiOracles } from './ai'
import type { MapObject } from '../formats/pog'
import { GRID_OFFSET, buildGrid } from './searchGrid'
import { cellsOf, tileOf } from './mapCells'
import { createPathObject } from './pathSearch'
import { boundsFor } from './walkPatch'
import type { PathObject } from './pathSearch'
import type { SearchClock } from './searchClock'
import { PIG_CORNER, decoyMarks, gridMarks, searchRings } from './searchMarks'
import type { PathField } from './pathField'

/**
 * One battle's world model, as the searches need it.
 *
 * The obstacles are BOTH the walls and the walkways — a bridge deck is stood
 * on the way the walk stands on it — and the water memo is battle-long on
 * purpose: its thirteen texel probes a cell are what made a turn's first
 * decision a 130 ms hitch before it existed (lib/game/pathgrid.ts).
 */
export interface AiGround {
  query: TerrainQuery
  obstacles: ObstacleField
  water: WaterMemo
  /** The map's records — what the computer's path grid is built from
   * (lib/game/searchMarks.ts). The collision world's changes say which are
   * gone and which have moved. */
  objects: readonly MapObject[]
}

/** A standing pig's body centre over the ground under it: `Pig::GetGroundY`
 * adds its box's half-height, 160 (0x479878; the box resized to 160 × 320 ×
 * 160 at 0x466F19), to `Map::SampleHeight` (`movement/collision-box.md`
 * § Where the box stands). */
export const BODY_OVER_FEET = 160

/**
 * **A pig's height as the exe holds it**: its body's, in the records'
 * up-positive units. The remake's soles are half the exe's height and count
 * down (lib/game/terrain.ts, `fromExeY`), and the body's centre is
 * `BODY_OVER_FEET` above them.
 */
export const exeBodyY = (soles: number): number => -2 * Math.trunc(soles) + BODY_OVER_FEET

/** Bit 6 of the tile flag byte: a mine (`terrain/notes.md`). */
const MINE_BIT = 0x40

/**
 * **The tile flags as the battle has left them** — the file's, with the mine
 * bit of every tile `Map::SetMine` has written since put as it now stands
 * (`ai/path-search.md` § A mine that has gone off: the grid reads the live
 * byte, 0x461F5A..0x461F80).
 */
export function liveFlags(
  flags: (tx: number, tz: number) => number,
  mines: PathField['mines']
): (tx: number, tz: number) => number {
  const live = new Map(mines.map((one) => [tileOf(Math.trunc(one.z)) * 64 + tileOf(Math.trunc(one.x)), one.live]))
  return (tx, tz) => {
    const flag = flags(tx, tz)
    const now = live.get(tz * 64 + tx)
    if (now === undefined) return flag
    return now ? flag | MINE_BIT : flag & ~MINE_BIT
  }
}

/**
 * **The computer's path object, built round the acting pig** (0x461A40,
 * `ai/path-search.md` § Building it): the records still on the map, where
 * they now stand, the floors and roofs knocked loose and HIDE's decoys; the
 * map's tile flags with the mines as they now are; the pig's rank, the player
 * count and the vehicle it sits in. Every other pig drawn is ringed for the
 * length of each search (`facts.pathField.pigs`, lib/game/pathField.ts).
 *
 * The pig's height is its body's (`exeBodyY`): the y 0x461B80 reads through
 * 0x4AE390 is the body's position, which `GetGroundY` put 160 over the ground
 * (`ai/path-search.md` § Building it).
 *
 * Every search of it runs on `clock`, the battle clock its budget is held to
 * (lib/game/searchClock.ts).
 */
export function pathObjectFor(ground: AiGround, facts: AiFacts, clock: SearchClock): PathObject {
  const { gone, moved } = ground.obstacles.changes()
  const away = new Set(gone)
  const now = new Map(moved.map((one) => [one.id, one]))
  const objects = ground.objects
    .filter((one) => !away.has(one.id))
    .map((one) => {
      const pose = now.get(one.id)
      return pose === undefined ? one : { ...one, x: Math.trunc(pose.x), z: Math.trunc(pose.z) }
    })
  const me = facts.acting
  const start = { x: Math.trunc(me.x) + GRID_OFFSET, z: Math.trunc(me.z) + GRID_OFFSET }
  const field = facts.pathField
  const grid = buildGrid(
    liveFlags(cellsOf(ground.query).flags, field.mines),
    [...gridMarks(objects, new Set(field.loose)), ...decoyMarks(field.decoys)],
    {
      ...start,
      y: exeBodyY(me.y),
      size: PIG_CORNER,
      rank: me.rank,
      inVehicle: me.inside !== null && me.inside.mount === 'vehicle'
    },
    facts.players
  )
  const inside = me.inside === null ? null : me.inside.id
  return createPathObject(grid, start, (keep) =>
    searchRings(
      objects,
      field.pigs.filter((pig) => keep === null || !('pig' in keep) || pig.id !== keep.pig),
      inside,
      keep !== null && 'mount' in keep ? keep.mount : null
    ),
    clock,
    boundsFor(facts.patches)
  )
}

/**
 * Whether a pig HERE would be IN the water — the tile's word, overruled by a
 * DECK it could stand on.
 *
 * The path grid already walks bridges (lib/game/pathgrid.ts asks `standOn`
 * before the water probes), and the machine's hands must not
 * veto what its own legs can do: a foe mid-bridge had every melee mark round
 * it discarded as "wet" and the last pig passed its turn on the spot (play,
 * 2026-08-28). The reach is unbounded because the question is "is there
 * ANYTHING standable here", not "can these feet climb to it" — the flood
 * prices the climb.
 */
export function swimAtOn(ground: AiGround, x: number, z: number): boolean {
  if (!ground.query.isWater(x, z)) return false
  return ground.obstacles.standOn(x, z, ground.query.surface(x, z), Number.POSITIVE_INFINITY) === null
}

/**
 * The five oracles for ONE decision, over `ground`, for the pig `facts` is
 * about. `clock` is the one the path search's budget runs on
 * (lib/game/searchClock.ts).
 *
 * The ask is rebuilt per call rather than held, exactly as the seat used to
 * build it: `bodies` and the start move between one search and the next.
 *
 * **THE SQUAD IS IN THE ASK.** Play watched what leaving it out costs: "он не
 * обходит свина, а толкается в него". Only OUR OWN pigs, though — a foe is
 * what the walk is aimed AT, and a body you mean to reach cannot be a wall —
 * and the actuator's `blocked` still guards the difference between the plan
 * and the ground truth. `friends` IS that list: everybody alive on this side
 * bar the actor, which is what the seat filtered twice before.
 */
export function oraclesFor(
  ground: AiGround,
  facts: AiFacts,
  roll: () => number,
  clock: SearchClock
): AiOracles {
  const here = (): { x: number; z: number; y: number } => ({
    x: facts.acting.x,
    z: facts.acting.z,
    y: facts.acting.y
  })
  const ask = (): RouteAsk => ({
    ground: ground.query,
    obstruction: ground.obstacles,
    // The pig's CLASS (lib/game/drowning.ts): a swimmer's route may cross
    // water, priced at the swim's own slowness, where a grunt's never does.
    swims: facts.swims,
    water: ground.water,
    bodies: facts.friends.map((one) => ({ x: one.x, z: one.z }))
  })
  let paths: PathObject | null = null
  const cells = cellsOf(ground.query)
  return {
    roll,
    route: (to) => route(ask(), here(), to),
    // What a dry-run throw lands against: over water that is the SURFACE,
    // not the seabed under it — the engine douses a lob at the waterline
    // (lib/game/grenade.ts), and a dry run that flew on to the basin floor
    // once priced an 8700-unit "arc" off a clifftop and threw grenades into
    // the bay every turn for a simulated hour.
    groundAt: (x, z) =>
      ground.query.isWater(x, z) ? ground.query.surface(x, z) : ground.query.height(x, z),
    wet: (x, z) => swimAtOn(ground, x, z),
    // Built once a decision, on the first ask: every search of the decision
    // shares its grid, as the exe's do (lib/game/pathSearch.ts).
    pathObject: () => {
      if (paths === null) paths = pathObjectFor(ground, facts, clock)
      return paths
    },
    cells: () => cells,
    solids: () => solidsOf(ground)
  }
}

/** The boxes still in the collision world, and the crates still lying as the
 * exe's pickup cubes (`AiOracles.solids`). */
export function solidsOf(ground: AiGround): Obstacle[] {
  const { gone } = ground.obstacles.changes()
  const away = new Set(gone)
  const crates = ground.objects.filter((one) => isPickup(one) && !away.has(one.id)).map(pickupBox)
  return [...ground.obstacles.live(), ...crates]
}
