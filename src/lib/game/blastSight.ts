// A BLAST'S TWO SIGHT LINES: whether its sweep reaches a body or the body is
// hidden from it.
//
// Read in `weapons/fire/blast-sight-rays.md` (the disasm repo; the sweep is
// `weapons/fire/phantom-sweep.md`). Before the sweep 0x409EF0 hurts or throws a
// body it found, it casts two rays to the body's centre, one from the burst and
// one from 128 above it (0x40A125..0x40A274, −128.0 at 0x4BC130). What the
// player sees:
//
// - an explosion hurts and throws whatever it reaches unless that thing is
//   hidden from it twice over, from the burst and from the point 128 above it:
//   both lines cut, and it is neither hurt nor thrown (0x40A272);
// - a line is cut by the ground where it rises over it — a hill, a ridge, a
//   wall of the landscape, which is raised ground and nothing else, the tile's
//   wall flag never read — when the blast's sphere reaches the ground at all;
// - …and by a solid box the blast's sphere reaches: a building, a ground
//   vehicle, a wall piece, a fence, a tree;
// - never by a pig, a crate, a projectile's box, the airship or its sister
//   flyer, or the turning parts — the windmill's sails, the swill arms, the
//   piston, the radar dish — whose owner's `[+0x29]` is 0 (read only at
//   0x40A19E and 0x40A233; `CLEAR_MODELS`);
// - …and by a ball the blast's sphere reaches: a grenade, a gas canister or
//   the medicine ball lying about or in the air, or the pillbox's flame
//   round, through the sphere's own slot 0x408FC0 and its table root, defect
//   and all (lib/game/spherePoint.ts) — but never by the one going off, nor
//   by a fire-rain droplet or a bomblet, which no sweep finds (`[body+0x44]
//   & 2`, lib/game/blastSweep.ts `sightSphere`);
// - a gas or healing cloud looks no further: its phantom skips the rays
//   (`[ph+0x52]`, 0x40A12B; `looks`).
//
// The landscape is asked by the exe's own walk
// (`surfaceCrossing`), quirks and all: it looks at the ground only at the 512
// cells' edges and the line's end, so a line from a burst on or under the
// ground is cut over the burst's own cell, or by ground it meets after it has
// been seen above the surface at an edge, and the upper line decides
// otherwise; a line dipping under a crest between two edges is not cut.
//
// Pure, game space (Y-down). The sphere's reach is measured in the exe's own
// space, where heights are doubled (`exeSpace`), as lib/game/blastSweep.ts
// measures it; whether a line crosses a box or the ground is the same in both.

import { TILE_STEP } from '../formats/pmg'
import type { MapObject } from '../formats/pog'
import type { Sweep } from './blastSweep'
import { surfaceCrossing } from './groundSegment'
import { cellsOf } from './mapCells'
import { orientedOf } from './obstacles'
import type { Obstacle, ObstacleField } from './obstacles'
import { contains, segmentMeets, sphereTouches } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'
import type { Point } from './pose'
import { exeSpace } from './projectileBody'
import { nearestOnTriangle } from './sphereGround'
import { sphereCutsTravel } from './spherePoint'
import { fromExeY, toExeY } from './terrain'
import type { TerrainQuery } from './terrain'

/** How far above the burst the second line starts, in the exe's units: the
 * centre's `y − [0x4BC130]`, which holds −128.0 (0x409F7E..0x409FA8). */
export const SIGHT_LIFT = 128

/**
 * The models whose owner's `[obj+0x29]` is 0, so their box never cuts a line
 * (0x40A188..0x40A1A1): the breakable's kinds 0x33, 0x34, 0x37, 0x38, 0x3D,
 * 0x39, 0x3B and 0x42 (0x48D228..0x48D25D) and the vehicle kinds 5 and 6
 * (0x499A93..0x499AD4). Every other object keeps the base constructor's 1
 * (0x4A7E39). The pigs, the crates and the projectiles carry 0 too, and none
 * of them is a box of this world.
 */
export const CLEAR_MODELS: ReadonlySet<MapObject['name']> = new Set([
  'WIN_SH',
  'WIN_SV',
  'WIND2H',
  'WIND2V',
  'PIST',
  'SWILL1',
  'SWILL2',
  'RADAR1',
  'AIRSHIP1',
  'PP1'
])

/** A ball that can cut a line: a projectile whose collider is a sphere
 * (lib/game/blastSweep.ts, `sightSphere`). */
export interface SightSphere {
  /** What it is, so that a projectile is never asked about its own line
   * (0x40A16E, 0x40A203): the lob or the round itself. */
  key: object
  /** Its body's centre, game space. */
  centre: Point
  /** Its sphere's radius, `[shape+0xC]`, the exe's units. */
  radius: number
}

/** What a blast's lines can be cut by. */
export interface SightWorld {
  /** The ground: its tiles' corners, and its stored height words for the
   * walk (lib/game/mapCells.ts `cellsOf`). */
  ground: Pick<TerrainQuery, 'tileCorners' | 'tileAddress' | 'storedHeight'>
  /** Every box still in the world that can cut a line (`sightWorld`). */
  boxes: () => readonly Obstacle[]
  /** Every ball in the world at the moment a blast goes off: the lobs' and
   * the rounds' (lib/game/lobs.ts and lib/game/bullets.ts, `spheres`). */
  spheres: () => readonly SightSphere[]
}

/** The sight world of a map: its ground, the collision world's live boxes
 * less the records whose model is in `CLEAR_MODELS`, and the balls in the
 * air or lying about. */
export function sightWorld(
  ground: SightWorld['ground'],
  field: Pick<ObstacleField, 'live'>,
  objects: readonly MapObject[],
  spheres: SightWorld['spheres']
): SightWorld {
  const clear = new Set(objects.filter((one) => CLEAR_MODELS.has(one.name.toUpperCase())).map((one) => one.id))
  return { ground, boxes: () => field.live().filter((box) => !clear.has(box.id)), spheres }
}

/** Whether a blast of this effect casts the lines at all: every phantom but
 * the gases' and the heal's, ids 0x5D..0x60, whose flags set `[ph+0x52]`
 * (0x489AAA..0x489AB3; read at 0x40A12B). */
export const looks = (effect: Sweep['effect']): boolean => !(effect >= 0x5d && effect <= 0x60)

/** A box taken into the exe's space, where heights are doubled: each axis
 * stretched and made a unit again, its half-extent stretched with it. Exact
 * for a box that stands upright; a leaning hull's comes out a hair off
 * square. */
function exeBox(box: Oriented): Oriented {
  const stretch = box.axes.map((axis) => ({ x: axis.x, y: toExeY(axis.y), z: axis.z }))
  const lengths = stretch.map((axis) => Math.hypot(axis.x, axis.y, axis.z))
  const unit = (i: number): Vec => ({
    x: stretch[i].x / lengths[i],
    y: stretch[i].y / lengths[i],
    z: stretch[i].z / lengths[i]
  })
  return {
    centre: exeSpace(box.centre),
    axes: [unit(0), unit(1), unit(2)],
    half: [box.half[0] * lengths[0], box.half[1] * lengths[1], box.half[2] * lengths[2]]
  }
}

/**
 * Whether the blast's sphere reaches the ground, so that the landscape is in
 * its list (0x406BB0's last phase, 0x4076D7..0x4076E6 → 0x40785D): the
 * heightfield's sphere slot asks every tile the sphere spans for the nearest
 * point of its two triangles and answers when one is nearer than the radius
 * (`movement/heightfield-sphere.md`, 0x40AB10, 0x40C420) — measured in the
 * exe's space.
 */
function groundWithin(ground: SightWorld['ground'], at: Point, radius: Sweep['radius']): boolean {
  const centre = exeSpace(at)
  const first = (v: number): number => Math.floor((v - radius) / TILE_STEP)
  const last = (v: number): number => Math.floor((v + radius) / TILE_STEP)
  for (let i = first(at.x); i <= last(at.x); i++) {
    for (let j = first(at.z); j <= last(at.z); j++) {
      const corners = ground.tileCorners((i + 0.5) * TILE_STEP, (j + 0.5) * TILE_STEP)
      if (corners === null) continue
      const low = exeSpace(corners.low)
      const far = exeSpace(corners.far)
      for (const third of [exeSpace(corners.alongX), exeSpace(corners.alongZ)]) {
        const near = nearestOnTriangle(centre, third, low, far).point
        if (Math.hypot(near.x - centre.x, near.y - centre.y, near.z - centre.z) < radius) return true
      }
    }
  }
  return false
}

/**
 * Whether a box cuts the line from `from` to `to`, by the box's slot against a
 * point (0x403ED0 → 0x405F00, measured by `blast-sight-rays.py`): a line
 * through it from outside, either way, or a target whose centre is inside it;
 * a line that starts inside it is not cut unless the target is inside too.
 */
const boxCuts = (box: Oriented, from: Point, to: Point): boolean =>
  contains(box, to) || (!contains(box, from) && segmentMeets(box, from, to))

/** A body's own record in this world: a box's id, or a ball's key. */
export type Own = Obstacle['id'] | SightSphere['key']

/** Whether a body centred at `target` is hidden from one blast; `own` is the
 * body's own record, never asked about its own line (0x40A16E, 0x40A203) — a
 * pig has none in this world. */
export type Seen = (target: Point, own?: Own) => boolean

/**
 * What hides a body from the blast `sweep`: true when both its lines to the
 * body's centre are cut (0x40A1E0, 0x40A272). Built once a blast, asked once a
 * body.
 *
 * What cuts a line is what the blast's sphere reaches, nothing farther: the
 * boxes it touches by the box-and-sphere test (`sphereTouches`, 0x404200),
 * the balls nearer than the two radii together, strictly (the sphere's slot +8
 * 0x408D60, `weapons/fire/blast-push-projectile.md` § 5), and the ground when
 * it reaches that (`groundWithin`). A ball cuts a line by its slot against a
 * point, 0x408FC0 (`sphereCutsTravel`). A gas's or the heal's hides nothing
 * (`looks`).
 */
export function hiddenFrom(sweep: Pick<Sweep, 'at' | 'effect' | 'radius'>, world: SightWorld): Seen {
  if (!looks(sweep.effect)) return () => false
  const centre = exeSpace(sweep.at)
  const blockers = world
    .boxes()
    .map((box) => ({ id: box.id, box: orientedOf(box) }))
    .filter((one) => sphereTouches(exeBox(one.box), centre, sweep.radius))
  const balls = world
    .spheres()
    .map((one) => ({ key: one.key, centre: exeSpace(one.centre), radius: one.radius }))
    .filter((one) => distance(one.centre, centre) < sweep.radius + one.radius)
  const ground = groundWithin(world.ground, sweep.at, sweep.radius)
  const cells = cellsOf(world.ground)
  // Y-down: 128 above in the exe's space is this far less y.
  const raised = { x: sweep.at.x, y: sweep.at.y - fromExeY(SIGHT_LIFT), z: sweep.at.z }
  return (target, own) => {
    const end = exeSpace(target)
    const cut = (from: Point): boolean =>
      blockers.some((one) => one.id !== own && boxCuts(one.box, from, target)) ||
      balls.some((one) => one.key !== own && sphereCutsTravel(exeSpace(from), end, one.centre, one.radius)) ||
      (ground && surfaceCrossing(cells, from, target) !== null)
    return cut(sweep.at) && cut(raised)
  }
}

/** …the same, for one body. */
export const hidden = (
  sweep: Pick<Sweep, 'at' | 'effect' | 'radius'>,
  target: Point,
  world: SightWorld,
  own?: Own
): boolean => hiddenFrom(sweep, world)(target, own)

const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
