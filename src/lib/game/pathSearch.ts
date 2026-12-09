// THE COMPUTER'S PATH SEARCH — what the exe's path object finds once its
// bounds test lets it run (`ai/path-search.md`, `ai/walk.md` § The path
// search, § The refusal).
//
// First the straight line from the pig to the goal; when a blocked cell lies
// on it, a depth-first search from the pig's tile, once for each waypoint
// count n from 2 up to the limit (4, then 3 on the retry). A path of n
// waypoints has at most n − 2 legs along the map's axes and the last always
// a clear straight line to the goal. Steps of two tiles (one beside a deck
// run), at most 31 cells deep, the cheapest path of every depth kept. With
// none, the nearest point the search came is what is left.
//
// The exe never gets here: its bounds test 0x461AD8..0x461B0F is written the
// wrong way round and refuses every goal inside the map, and the core builds
// it as the exe has it (`exeBounds`; docs/facts/exe-fixes.md). The search
// below runs only under the walk's patch, which hands `findPath` that test
// the right way round (lib/game/walkPatch.ts).
//
// The search stops once 8 hundredths of the battle clock have passed, and
// every cell it enters moves that clock by the real time the cell took: 71 to
// 80 ms of the machine's real time (`ai/path-search.md` § The budget). So how
// far it gets depends on the machine. The clock is injected
// (lib/game/searchClock.ts); on the still one the search runs to its end, as
// the exe's does on a fast enough machine and as the port it is checked
// against does (`ai/path-search.py`).
//
// Pure: a grid in, waypoints out — and the grid changed the way the exe's
// search changes it, because the next search on the same grid (the retry,
// the walk's own search after a chooser's) sees what this one left.

import type { MapObject } from '../formats/pog'
import type { Pig } from './game'
import type { SearchGrid } from './searchGrid'
import { SEARCH_BUDGET } from './searchClock'
import type { Hundredths, SearchClock } from './searchClock'
import { GRID_OFFSET, ON_PATH, REACHED, WADE, blocked, ring, wordOf } from './searchGrid'

/** A point in the exe's grid coordinates: world x, z + 0x4000. */
export interface GridPoint {
  x: number
  z: number
}

/** What a search leaves (the path object's fields, `ai/path-search.md`). */
export interface PathFound {
  /** `[path]`: a path was found. */
  found: boolean
  /** The waypoints from the START to the goal — the order the walk takes
   * them (0x444A4C, 0x444B5A): the pig's own x, z (a straight line) or its
   * tile's centre, each corner at its tile's centre, the goal. Empty with
   * none. */
  waypoints: GridPoint[]
  /** `[path+0xC]`: the best path's cost, −1 with none. */
  cost: number
  /** `[path+0x38]`: its legs, the last line counted. */
  legs: number
  /** `[path+0x18]`, `[path+0x1C]`: the last cell entered whose line to the
   * goal cost less than the straight line from the start. */
  near: GridPoint
  /** Cells the depths entered (the port's own count). */
  nodes: number
}

/**
 * **The line 0x4633E0** (`ai/path-search.md` § The line): Bresenham along
 * the longer axis one world unit a step, the ends swapped so it runs upward.
 * Each tile entered, the first included, costs 1 — 4 on a `WADE` cell — and
 * a blocked cell on it makes the answer negative.
 */
export function line(grid: SearchGrid, x0: number, z0: number, x1: number, z1: number): number {
  const { words } = grid
  let bad = false
  const cell = (tx: number, tz: number): number => {
    const word = words[wordOf(tx, tz)]
    if (blocked(word)) bad = true
    return word & WADE ? 4 : 1
  }
  const adx = Math.abs(x1 - x0)
  const adz = Math.abs(z1 - z0)
  let cost: number
  if (adx > adz) {
    if (x1 - x0 < 0) [x0, z0, x1, z1] = [x1, z1, x0, z0]
    const step = z1 <= z0 ? -1 : 1
    let err = 2 * adz - adx
    let x = x0
    let z = z0
    let ct = x >> 9
    let rt = z >> 9
    cost = cell(ct, rt)
    while (x < x1) {
      if (err < 0) err += 2 * adz
      else {
        err += 2 * (adz - adx)
        z += step
      }
      x += 1
      if (x >> 9 !== ct || z >> 9 !== rt) {
        ct = x >> 9
        rt = z >> 9
        cost += cell(ct, rt)
      }
    }
  } else {
    if (z1 - z0 < 0) [x0, z0, x1, z1] = [x1, z1, x0, z0]
    const step = x1 <= x0 ? -1 : 1
    let err = 2 * adx - adz
    let x = x0
    let z = z0
    let ct = x >> 9
    let rt = z >> 9
    cost = cell(ct, rt)
    while (z < z1) {
      if (err > 0) {
        err += 2 * (adx - adz)
        x += step
      } else err += 2 * adx
      z += 1
      if (x >> 9 !== ct || z >> 9 !== rt) {
        ct = x >> 9
        rt = z >> 9
        cost += cell(ct, rt)
      }
    }
  }
  return bad ? -cost : cost
}

/** −1 when a ≤ b, else +1 (0x463798..0x4637B1). */
const toward = (a: number, b: number): number => (a <= b ? -1 : 1)

/** One frame of a depth's own stack (0x4637F5..0x463855). */
interface Frame {
  x: number
  z: number
  dx: number
  dz: number
  tries: number
  legs: number
}

/** A cell's move on its k-th try: x step, z step, whether it is a turn
 * (`ai/path-search.md` § The moves). */
const move = (
  dx: number,
  dz: number,
  nx: number,
  nz: number,
  k: number
): [number, number, boolean] | null => {
  let order: [number, number, boolean][]
  if (dx !== 0) {
    order =
      dx === nx
        ? [[nx, 0, false], [0, nz, true], [0, -nz, true]]
        : [[0, nz, true], [-nx, 0, false], [0, -nz, true]]
  } else if (dz !== 0) {
    order =
      dz === nz
        ? [[0, nz, false], [nx, 0, true], [-nx, 0, true]]
        : [[nx, 0, true], [0, -nz, false], [-nx, 0, true]]
  } else {
    order = [[nx, 0, true], [0, nz, true], [-nx, 0, true], [0, -nz, true]]
  }
  return k >= 1 && k <= order.length ? order[k - 1] : null
}

/** The search's own state between its depths. */
interface Search {
  start: GridPoint
  goal: GridPoint
  near: GridPoint
  /** `[path+0x14]`: the straight line's cost, made positive. */
  line0: number
  nodes: number
  /** The last line test's start — frame −1's bytes when the stack empties. */
  lastCentre: GridPoint | null
  /** What the last depth to find a path wrote (0x51EB50), goal first. */
  raw: GridPoint[]
  rawLegs: number
  /** The clock the cells move (0x481140). */
  clock: SearchClock
  /** `[path+0x3C]`: the clock + 8 when the search began (0x461B1E..0x461B27). */
  until: Hundredths
}

/** A clear line from the last cell: the waypoints into 0x51EB50, goal first,
 * then each frame whose legs differ from the frame above it (0x463B27). One
 * pass more than there are frames reads the locals below frame 0 — the cost's
 * two low bytes — and ANDs that word too. */
const copyOut = (grid: SearchGrid, s: Search, stack: Frame[], cost: number): number => {
  const last = stack.length - 1
  const finalLegs = stack[last].legs + 1
  const total = cost + 2 * (last + 1)
  s.raw = [s.goal]
  let prev = finalLegs
  for (let i = last; i >= -1; i--) {
    const [x, z, legs] = i >= 0 ? [stack[i].x, stack[i].z, stack[i].legs] : [total & 0xff, (total >> 8) & 0xff, 0]
    const at = wordOf(x, z)
    grid.words[at] &= 0xe00
    if (legs !== prev) s.raw.push({ x: (x << 9) + 0x100, z: (z << 9) + 0x100 })
    prev = legs
  }
  s.rawLegs = finalLegs
  return total
}

/** **One depth: 0x463790** (`ai/path-search.md` § One depth). Answers the
 * path's cost, or 0 with none. */
function depth(grid: SearchGrid, s: Search, n: number): number {
  const { words, deckRows, deckCols } = grid
  const { goal } = s
  let sx = toward(goal.x, s.start.x)
  let sz = toward(goal.z, s.start.z)
  const t0x = s.start.x >> 9
  const t0z = s.start.z >> 9
  if (!deckCols[t0x + sx]) sx *= 2
  if (!deckRows[t0z + sz]) sz *= 2
  const stack: Frame[] = [{ x: t0x, z: t0z, dx: 0, dz: 0, tries: 1, legs: 0 }]
  for (;;) {
    const top = stack[stack.length - 1]
    const { x, z, dx, dz, tries, legs } = top
    // Every cell entered moves the clock first (0x46389F), and the clock at
    // or past the budget refuses it, unsigned, after the depth and the legs
    // (0x4638C6..0x4638D3): once it runs out every cell is refused, the stack
    // unwinds and each depth after answers 0 at its first cell.
    const now = s.clock.tick() >>> 0
    s.nodes++
    let ok = stack.length < 32 && legs < n - 1 && now < s.until
    let word = 0
    if (ok) {
      word = words[wordOf(x, z)]
      ok = !blocked(word)
    }
    if (ok) ok = !blocked(words[wordOf(x - Math.trunc(dx / 2), z - Math.trunc(dz / 2))])
    if (ok) ok = !(word & ON_PATH)
    if (ok && word & WADE) {
      // No new leg may start on a wading cell (0x463955..0x463965).
      const parentLegs = stack.length > 1 ? stack[stack.length - 2].legs : 0
      ok = legs === parentLegs
    }
    if (ok) {
      words[wordOf(x, z)] = word | ON_PATH
      const cx = (x << 9) + 0x100
      const cz = (z << 9) + 0x100
      s.lastCentre = { x: cx, z: cz }
      const c = line(grid, cx, cz, goal.x, goal.z)
      if (Math.abs(c) < s.line0) s.near = { x: cx, z: cz }
      if (c > 0) return copyOut(grid, s, stack, c)
      let nx = toward(goal.x >> 9, x)
      let nz = toward(goal.z >> 9, z)
      if (!deckCols[x + nx]) nx *= 2
      if (!deckRows[z + nz]) nz *= 2
      const next = move(dx, dz, nx, nz, tries)
      if (next !== null) {
        const [mx, mz, turn] = next
        stack.push({ x: x + mx, z: z + mz, dx: mx, dz: mz, tries: 1, legs: legs + (turn ? 1 : 0) })
        continue
      }
      words[wordOf(x, z)] &= 0xe00
    }
    // Given up or refused: pop, and the frame below tries its next move with
    // its own cell cleared (0x463A7D..0x463B02).
    stack.pop()
    if (stack.length === 0) {
      // The pop that empties the stack reads the frame below frame 0: the z
      // of the last line test's start, its two low bytes (0x463AF9..0x463B02).
      if (s.lastCentre !== null) {
        const at = ((s.lastCentre.z >> 8) & 0xff) * 50 + (s.lastCentre.z & 0xff)
        words[at] &= 0xe00
      }
      return 0
    }
    const below = stack[stack.length - 1]
    below.tries++
    words[wordOf(below.x, below.z)] &= 0xe00
  }
}

/**
 * **The straight line, then the depths: 0x463640** (`ai/path-search.md`
 * § The straight line, and the depths). `limit` is the waypoint limit
 * `[path+0x30]`.
 */
export function searchFrom(
  grid: SearchGrid,
  start: GridPoint,
  goal: GridPoint,
  limit: number,
  clock: SearchClock
): PathFound {
  const s: Search = {
    start,
    goal,
    near: start,
    line0: 0,
    nodes: 0,
    lastCentre: null,
    raw: [],
    rawLegs: 0,
    clock,
    // The budget is set just before 0x463640 is called, and nothing between
    // moves the clock (0x461B1E..0x461B2A).
    until: (clock.begin() + SEARCH_BUDGET) >>> 0
  }
  const c = line(grid, start.x, start.z, goal.x, goal.z)
  s.line0 = Math.abs(c)
  if (c > 0) {
    return { found: true, waypoints: [start, goal], cost: c, legs: 1, near: start, nodes: 0 }
  }
  let best = 99999
  let found: GridPoint[] = []
  let legs = 0
  for (let n = 2; n <= limit; n++) {
    const r = depth(grid, s, n)
    // Every depth runs, and the cheapest wins (0x463710..0x463738).
    if (r > 0 && r < best) {
      best = r
      found = s.raw
      legs = s.rawLegs
    }
  }
  // A budget run out answers what it had: the cheapest path a depth found
  // before it, or none, with the nearest point (0x463640).
  if (best === 99999) {
    return { found: false, waypoints: [], cost: -1, legs: 0, near: s.near, nodes: s.nodes }
  }
  return { found: true, waypoints: [...found].reverse(), cost: best, legs, near: s.near, nodes: s.nodes }
}

/** A bounds test: whether a goal in grid coordinates (x, z + 0x4000) is
 * searched. False answers "no path" without searching. */
export type BoundsTest = (x: number, z: number) => boolean

/**
 * **The bounds test 0x461AD8..0x461B0F, as the exe has it.** The goal masked
 * to its tile is searched only when x <= 0xC00 or >= 0x7000, or z <= 0xE00 or
 * >= 0x7000 (the jle/jge pairs 0x461AE5..0x461B01), and every other goal is
 * refused. After the clamp 0x44A170 every goal there is lies inside, so every
 * goal is refused: the computer never walks (`ai/walk.md` § The refusal,
 * `ai/walk-goals.py`). A defect of the exe, built as it has it
 * (docs/facts/exe-fixes.md).
 */
// exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F
export const exeBounds: BoundsTest = (x, z) => {
  const tx = x & ~0x1ff
  const tz = z & ~0x1ff
  return tx <= 0xc00 || tx >= 0x7000 || tz <= 0xe00 || tz >= 0x7000
}

/** The clamp 0x44A170: a world coordinate kept to ±0x2DFF and put into the
 * grid's coordinates (0x44A175..0x44A1C9). */
export const clampToGrid = (v: number): number => Math.max(-0x2dff, Math.min(0x2dff, Math.trunc(v))) + GRID_OFFSET

/** A ring to put on the grid for the length of one search: every other pig,
 * vehicle and building, every PROPOINT and drum (0x462530, 0x462640). */
export interface SearchRing {
  x: number
  z: number
  radius: number
}

/** Why a search answered no path without searching. */
export enum Refused {
  /** The goal's cell was never reached by the fill (0x461AB3..0x461AD5). */
  Unreached = 'unreached',
  /** The bounds test (`exeBounds`, or the walk patch's). */
  Bounds = 'bounds'
}

/**
 * **The search, from its one way in: 0x44A170 → 0x461A80** (`ai/walk.md`
 * § The path search). The goal is clamped; the waypoint limit is held to 10;
 * with `reach` set a goal the fill never reached is answered at once; the
 * other pigs and things are ringed for the search and taken off after.
 *
 * `rings` are the 0x462530 marks with the acting pig, what it is inside, the
 * search's keep (`[ai+0x108]`, `SearchKeep`) and the flying vehicles already left out.
 * `clock` is the battle clock the search's budget runs on; `bounds` the
 * bounds test, `exeBounds` in the core (lib/game/walkPatch.ts, `boundsFor`).
 */
export function findPath(
  grid: SearchGrid,
  start: GridPoint,
  world: { x: number; z: number },
  nodes: number,
  reach: boolean,
  rings: readonly SearchRing[],
  clock: SearchClock,
  bounds: BoundsTest
): PathFound | Refused {
  const goal = { x: clampToGrid(world.x), z: clampToGrid(world.z) }
  const limit = Math.min(nodes, 10)
  if (reach && !(grid.words[wordOf(goal.x >> 9, goal.z >> 9)] & REACHED)) return Refused.Unreached
  if (!bounds(goal.x, goal.z)) return Refused.Bounds
  for (const one of rings) ring(grid, one.x, one.z, one.radius, true)
  const found = searchFrom(grid, start, goal, limit, clock)
  for (const one of rings) ring(grid, one.x, one.z, one.radius, false)
  return found
}

/** A grid point back in world units. */
export const toWorld = (point: GridPoint): { x: number; z: number } => ({
  x: point.x - GRID_OFFSET,
  z: point.z - GRID_OFFSET
})

/**
 * **The path object** (0x461A40 and its search): one grid, built on the
 * acting pig where it stands, and every search of one decision run on it —
 * the advance's two and the walk's own (`ai/walk.md` § The choosers, "every
 * chooser ends with the path's found byte cleared, so the walk below searches
 * again"). Each search leaves the grid as the exe's leaves it.
 */
export interface PathObject {
  /** `[path+0x20]`, `[path+0x24]`: the pig's x, z + 0x4000. */
  readonly start: GridPoint
  /** 0x44A170(x, z, keep, nodes, reach): `keep` is `[ai+0x108]`, never
   * ringed. */
  find(to: { x: number; z: number }, nodes: number, reach: boolean, keep: SearchKeep): PathFound | Refused
}

/**
 * **`[ai+0x108]`, what a search leaves unringed** besides the acting pig and
 * what it is inside (0x4625FA, `ai/path-search.md` § The other pigs): the pig
 * a walk goes to, or the building or vehicle a walk goes to or leaves
 * (`ai/executor-arms.md` § The arms: 0x445080, 0x445230; 0x445145,
 * 0x4452D5), or nothing. The field holds an object pointer, so a pig and a
 * mount are told apart here: the battle numbers its pigs and its map's
 * objects each from its own count.
 */
export type SearchKeep = { pig: Pig['id'] } | { mount: MapObject['id'] } | null

/** A pig as the search's keep, or none for a pig the brain names no id. */
export const pigKeep = (pig: { id?: Pig['id'] }): SearchKeep => (pig.id === undefined ? null : { pig: pig.id })

export function createPathObject(
  grid: SearchGrid,
  start: GridPoint,
  rings: (keep: SearchKeep) => SearchRing[],
  clock: SearchClock,
  bounds: BoundsTest
): PathObject {
  return {
    start,
    find: (to, nodes, reach, keep) => findPath(grid, start, to, nodes, reach, rings(keep), clock, bounds)
  }
}
