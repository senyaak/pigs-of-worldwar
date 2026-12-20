// WHERE EACH NAME PLATE STANDS, and how one that would cover another pig or
// another plate is put beside its own pig instead, with an arrow back to it.
//
// The exe's own two passes (0x459E35..0x45A307, `scanner/plate-spread.md` in the
// disasm repo), in the 640 × 480 units its screen is laid out in: the first takes
// a plate off the other pigs, the second off the other plates. Nothing is kept
// from one picture to the next.
//
// Pure: the scene says where each pig's body is on the screen and how far off.

/** A plate's box, and the taller one that has room for the arrow (0x459DC0,
 * 0x459DC6, 0x459EEF). */
export const PLATE_WIDTH = 70
export const PLATE_HEIGHT = 48
const MOVED_HEIGHT = 78
/** The arrow's own box (0x45A35D, 0x45A364). */
export const POINTER_WIDTH = 44
export const POINTER_HEIGHT = MOVED_HEIGHT - PLATE_HEIGHT

/** The side of the square a pig takes up on the screen, at a depth of one
 * (0x459D6D). */
const PIG_SIZE = 0x2c880
/** How far beside the pig's square a moved plate stands, and how far over and
 * under its centre (0x459EDD, 0x459EE5, 0x459F34). */
const ASIDE = 5
const RAISED = 73
const LOWERED = 5
/** The second pass weighs no place that covers this much (0x45A10D). */
const TOO_MUCH = 0x270f

/** Where a plate stands by its pig. */
export enum PlatePlace {
  /** Over it. */
  Home,
  RightUp,
  LeftUp,
  LeftDown,
  RightDown
}

/** The four places beside the pig, in the order they are tried. */
const ASIDE_PLACES = [PlatePlace.RightUp, PlatePlace.LeftUp, PlatePlace.LeftDown, PlatePlace.RightDown] as const

/** A pig's body centre on the screen, and how far before the camera it is, in
 * world units. */
export interface PlatedPig {
  x: number
  y: number
  depth: number
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface PlacedPlate {
  /** Which of the pigs handed in. */
  pig: number
  place: PlatePlace
  /** The top left of the two lines' box, `PLATE_WIDTH` × `PLATE_HEIGHT`. */
  x: number
  y: number
  /** The arrow back to the pig, null for a plate at home: its top left, and which
   * way the picture is turned. As it ships its head is at the lower left. */
  pointer: { x: number; y: number; mirrored: boolean; flipped: boolean } | null
}

/** The area two boxes share (0x45A510). */
const shared = (a: Box, b: Box): number => {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return width > 0 && height > 0 ? width * height : 0
}

interface Standing {
  pig: number
  at: PlatedPig
  /** The square the pig takes up. */
  body: Box
  place: PlatePlace
  plate: Box
}

const boxAt = ({ at, body }: Pick<Standing, 'at' | 'body'>, place: PlatePlace): Box => {
  const half = body.width / 2
  if (place === PlatePlace.Home) {
    return { x: at.x - PLATE_WIDTH / 2, y: at.y - half - PLATE_HEIGHT, width: PLATE_WIDTH, height: PLATE_HEIGHT }
  }
  const right = place === PlatePlace.RightUp || place === PlatePlace.RightDown
  const up = place === PlatePlace.RightUp || place === PlatePlace.LeftUp
  return {
    x: right ? at.x + half + ASIDE : at.x - half - ASIDE - PLATE_WIDTH,
    y: at.y - (up ? RAISED : LOWERED),
    width: PLATE_WIDTH,
    height: MOVED_HEIGHT
  }
}

const recordOf = (at: PlatedPig, pig: number): Standing => {
  const side = Math.trunc(PIG_SIZE / at.depth)
  const body = { x: at.x - side / 2, y: at.y - side / 2, width: side, height: side }
  return { pig, at, body, place: PlatePlace.Home, plate: boxAt({ at, body }, PlatePlace.Home) }
}

const put = (one: Standing, place: PlatePlace): void => {
  one.place = place
  one.plate = boxAt(one, place)
}

const placed = ({ pig, place, plate }: Standing): PlacedPlate => {
  if (place === PlatePlace.Home) return { pig, place, x: plate.x, y: plate.y, pointer: null }
  const up = place === PlatePlace.RightUp || place === PlatePlace.LeftUp
  const left = place === PlatePlace.LeftUp || place === PlatePlace.LeftDown
  return {
    pig,
    place,
    x: plate.x,
    // The arrow is on the pig's side of the words: under them for a plate put
    // up, over them for one put down (0x45A36B, 0x45A3A1).
    y: up ? plate.y : plate.y + POINTER_HEIGHT,
    pointer: {
      x: left ? plate.x + PLATE_WIDTH - POINTER_WIDTH : plate.x,
      y: up ? plate.y + PLATE_HEIGHT : plate.y,
      mirrored: left,
      flipped: !up
    }
  }
}

/**
 * Stand every plate, in the order they are painted: the nearest pig's first and
 * the farthest's last, on top (0x45A30D). `spread` is whether any is moved, which
 * none is in MAP VIEW and in the targeting view (lib/game/platesUp.ts).
 */
export function placePlates(
  pigs: readonly PlatedPig[],
  screen: { width: number; height: number },
  spread: boolean
): PlacedPlate[] {
  // The farthest first, pigs as far as each other in the order given (0x459D3E).
  const records = pigs.map(recordOf).sort((a, b) => b.at.depth - a.at.depth)
  const off = ({ x, y, width, height }: Box): boolean =>
    x < 0 || x + width > screen.width || y < 0 || y + height > screen.height

  if (spread) {
    // Off the other pigs: to the first place clear of every one, or home.
    for (const one of records) {
      const others = records.filter((other) => other !== one)
      const bad = (): boolean => others.some(({ body }) => shared(one.plate, body) > 0) || off(one.plate)
      // A plate with no other on the screen is never moved, off it or not.
      if (others.length === 0 || !bad()) continue
      const clear = ASIDE_PLACES.find((place) => {
        put(one, place)
        return !bad()
      })
      if (clear === undefined) put(one, PlatePlace.Home)
    }
    // …and off the other plates, where each now stands: to the first place that
    // covers nothing, or to the one that covers least, on the screen or not.
    for (const one of records) {
      const others = records.filter((other) => other !== one)
      if (others.length === 0) continue
      if (!others.some(({ plate }) => shared(one.plate, plate) > 0) && !off(one.plate)) continue
      let least = { place: PlatePlace.Home, covers: TOO_MUCH }
      let clear = false
      for (const place of [PlatePlace.Home, ...ASIDE_PLACES]) {
        put(one, place)
        const covers = others.reduce(
          (sum, { body, plate }) => sum + shared(one.plate, body) + shared(one.plate, plate),
          0
        )
        clear = covers === 0 && !off(one.plate)
        if (clear) break
        if (covers < least.covers) least = { place, covers }
      }
      if (!clear) put(one, least.place)
    }
  }
  return records.reverse().map(placed)
}
