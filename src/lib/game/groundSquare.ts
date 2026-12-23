// A SQUARE OF ART LYING ON THE GROUND: cut where it crosses a tile edge, every
// piece seated on the terrain under its corners.
//
// Two of the exe's routines lay one with the same arithmetic: the shadow
// 0x44EBA0 (`library/shadow.md` § The cut at the tile edges, § The pieces on
// the ground; lib/game/shadow.ts) and the builders of the ground marks
// 0x44B2B0 (`effects/hoof-print.md` § Type 3, `effects/hull-splodge.md` § The
// builder; lib/game/groundMarks.ts). A blast's scorch, which spans many tiles,
// is cut at every line it crosses (`effects/blast-scorch.md` § The builder). This
// file is that arithmetic and nothing of what is painted on it;
// `three/groundPieces.ts` is its mesh.
//
// Pure. Game space, Y-down.

/** How far above the ground every corner of a shadow's or a print's piece is
 * seated (0x44EE97, 0x44BEDE). */
export const SQUARE_LIFT = 5

/** A tile's side: the cut falls on its multiples (`terrain/height.md`). */
const TILE = 512

/** One corner of a piece: game space, and where the square's image is there. */
export interface SquareCorner {
  x: number
  y: number
  z: number
  /** Along world +x, 0..1 over the whole square. */
  u: number
  /** Along world +z, 0..1 over the whole square. */
  v: number
}

/** One piece: four corners, `(Xa, Za)`, `(Xa, Zb)`, `(Xb, Zb)`, `(Xb, Za)` — the
 * order the library fans them in, from the first (0x44EF7E.., 0x100042D6). */
export type SquarePiece = [SquareCorner, SquareCorner, SquareCorner, SquareCorner]

/** A laid square: its centre, its half-side, and the pieces it is drawn as. */
export interface LaidSquare {
  x: number
  z: number
  r: number
  pieces: SquarePiece[]
}

/** The ground at (x, z), game space, Y-down — `Map::SampleHeight`'s answer,
 * which is the TERRAIN: no bridge deck, roof or hull is in it
 * (lib/game/terrain.ts `height`). */
export type GroundAt = (x: number, z: number) => number

/**
 * Where one axis of the square is cut: its two ends, and between them the tile
 * line it crosses, if it crosses one (0x44EC4D..0x44ED76, 0x44BD31..0x44BE04).
 * `r` is never 256 or more for a mark, or for the shadow of anything above the
 * ground, so one cut is all an axis can need.
 */
export function squareCuts(centre: number, r: number): number[] {
  const low = centre - r
  const high = centre + r
  // The two ends in different 512-blocks: a bit above the ninth differs.
  if (((low ^ high) & ~(TILE - 1)) === 0) return [low, high]
  const cut = centre > 0 ? high - (high % TILE) : low + ((r - centre) % TILE)
  return [low, cut, high]
}

/**
 * Where one axis of a square of any size is cut: its near end, every tile line
 * past it, and its far end — `most` points and no more, so a square that needs
 * more stops at the last line it had room for (0x44C0EB..0x44C1AF). An end that
 * lies on a line is one point, with no piece of no width beside it.
 */
export function everyCut(low: number, high: number, most: number): number[] {
  const cuts = [low]
  while (cuts.length < most && cuts[cuts.length - 1] < high) {
    const line = (Math.floor(cuts[cuts.length - 1] / TILE) + 1) * TILE
    cuts.push(Math.min(line, high))
  }
  return cuts
}

/**
 * The pieces between the cuts, every corner seated on the ground under it and
 * lifted, so a piece tilts with its own tile and the square folds where two meet.
 * The image is over the whole square, `2r` from the first cut, however far the
 * last one gets.
 */
function seated(xs: readonly number[], zs: readonly number[], r: number, lift: number, ground: GroundAt): SquarePiece[] {
  const corner = (i: number, j: number): SquareCorner => ({
    x: xs[i],
    y: ground(xs[i], zs[j]) - lift,
    z: zs[j],
    u: (xs[i] - xs[0]) / (2 * r),
    v: (zs[j] - zs[0]) / (2 * r)
  })
  const pieces: SquarePiece[] = []
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < zs.length; j++) {
      pieces.push([corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j)])
    }
  }
  return pieces
}

/** Lay the square `x ± r` by `z ± r` on the ground, a shadow's or a print's
 * (0x44ED78..0x44EF44, 0x44BE16..0x44C001). */
export function laySquare(x: number, z: number, r: number, ground: GroundAt): LaidSquare {
  return { x, z, r, pieces: seated(squareCuts(x, r), squareCuts(z, r), r, SQUARE_LIFT, ground) }
}

/** …and one that spans many tiles, `lift` over the ground, with room for `most`
 * points a side (0x44C20C..0x44C325). */
export function layWideSquare(x: number, z: number, r: number, lift: number, most: number, ground: GroundAt): LaidSquare {
  return { x, z, r, pieces: seated(everyCut(x - r, x + r, most), everyCut(z - r, z + r, most), r, lift, ground) }
}
