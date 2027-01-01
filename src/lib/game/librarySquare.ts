// THE SQUARE an effect's sprite is on the screen: how many pixels a side, when it is drawn
// among the others, and the one depth it stands at.
//
// `[exe]` The game hands the library every effect particle and every cloud's record as a
// point and a size (`afAdd2dPolyToSortList`, 0x489DA4 and 0x48A092, flags 0x5A), and the
// library makes the square (`effects/particle-sprite.md`, in the disasm repo). A ring goes
// another way, and a damage number's digits have a law of their own
// (lib/game/numberDigits.ts).
//
// Pure: numbers. The camera's part is three/squareList.ts.

/** How many pixels a side the square is on a screen `height` pixels tall: `width` world
 * units (lib/game/particleDraw.ts, lib/game/cloud.ts, both the exe's size over that same
 * height) at `depth` along the view. A whole number, cut (`_d3d.dll` 0x1000F1B4..0x1000F1CB),
 * of which the half, cut again, goes to either side of the centre
 * (0x1000F292..0x1000F2BE): so it is even, and under two pixels there is none of it. Behind
 * the eye there is none either (0x1000F102). */
export const squareSide = (width: number, height: number, depth: number): number =>
  depth > 0 ? 2 * Math.trunc(Math.trunc((width * height) / depth) / 2) : 0

/** World units of depth to a bucket of the library's sort list (`_d3d.dll` 0x10009198). */
const BUCKET_DEPTH = 8

/** …and how many buckets nearer an added square is filed than it stands
 * (0x1000919B..0x100091A7). */
const NEARER = 100

/** The bucket a square is filed in, 0 the nearest: the buckets are drawn far to near, and
 * within one the square filed last goes first (0x1000926A, 0x10009286). So all that stand
 * less than 808 from the eye are in one bucket, whichever is the nearer. */
export const squareBucket = (depth: number): number =>
  Math.max(0, Math.trunc(Math.trunc(Math.abs(depth)) / BUCKET_DEPTH) - NEARER)

/** What a unit of depth is in the buffer (`[0x100201F0]`), and the buffer's 16 bits
 * (`library/coplanar-faces.md` § Depth). */
const DEPTH_SCALE = 2e-6
const DEPTH_LEVELS = 0xffff

/** The depth the buffer has for a square whose centre is at `depth`: a whole number of its
 * steps, about 7.6 units each. The square has it from edge to edge (0x1000F405..0x1000F435),
 * is hidden where something nearer is drawn, and hides, image or no image, the squares on a
 * farther value of the buffer that are drawn after it (§ What a square hides). Two on one
 * value both show, and two nearer to each other than a step may be on one or on two. The
 * library adds nothing to the depth (0x1000F409..0x1000F428); that the device rounds to the
 * nearest value is taken, not read. */
export const squareDepth = (depth: number): number =>
  Math.round(depth * DEPTH_SCALE * DEPTH_LEVELS) / (DEPTH_SCALE * DEPTH_LEVELS)

/** A square as one view has it. */
export interface SquarePlace {
  /** The bucket it is filed in. */
  bucket: number
  /** Pixels a side. */
  side: number
  /** The depth it stands at, from edge to edge. */
  stand: number
  /** How many pixels right of its point's own, and down from it, its centre is. */
  right: number
  down: number
}

/** What a square comes to, `width` world units wide on a screen `height` pixels tall, its
 * point at `depth` along the view. */
export type SquareLaw = (width: number, height: number, depth: number) => SquarePlace

/** An effect's square, about its own point. */
export const squareAtPoint: SquareLaw = (width, height, depth) => ({
  bucket: squareBucket(depth),
  side: squareSide(width, height, depth),
  stand: squareDepth(depth),
  right: 0,
  down: 0
})
