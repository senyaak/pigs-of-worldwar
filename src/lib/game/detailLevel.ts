// THE LAUNCHER'S DETAIL LEVEL, and what it does to a pig's body.
//
// `[exe]` `frontend/detail-level.md`. The level does two things and nothing
// else: it sets the two distances a pig's body is stepped down at, which is
// this file, and at High it swaps the map's trees (lib/game/treeSwap.ts).
//
// A whole pig is drawn off one of three models of its class, picked by how far
// in front of the camera the pig's own place lies: the library's one pick, used
// by the battle and by the front end's overlay alike (dll 0x10011F8A..0x10011FCA,
// 0x100123A2..0x100123E2). A hat and whatever the pig holds have no such pick
// (dll 0x1000DC03, 0x1000DC37, 0x1000DC6B).

/** The three items of the launcher's list, numbered as `launch.bin` keeps them
 * (0x481855, 0x481887, 0x4818B8). */
export enum DetailLevel {
  High = 0,
  Medium = 1,
  Low = 2
}

/** Which of a class's three models a body is drawn with. */
export enum BodyModel {
  Finest = 0,
  Middle = 1,
  Coarsest = 2
}

/** One of something for each of the three. */
export const threeBodies = <T>(make: (which: BodyModel) => T): Record<BodyModel, T> => ({
  [BodyModel.Finest]: make(BodyModel.Finest),
  [BodyModel.Middle]: make(BodyModel.Middle),
  [BodyModel.Coarsest]: make(BodyModel.Coarsest)
})

/** The two distances a body is stepped down at, world units in front of the
 * camera. */
export interface DetailDistances {
  /** Nearer than this, the finest model. */
  readonly near: number
  /** Nearer than this, the middle one; farther, the coarsest. */
  readonly far: number
}

/** What each level sets the two to (dll 0x1000FD2D..0x1000FD73). Nothing drawn
 * lies at −1, so a distance of −1 is a model the level never uses. */
export const DISTANCES: Readonly<Record<DetailLevel, DetailDistances>> = {
  [DetailLevel.High]: { near: 1500, far: 4500 },
  [DetailLevel.Medium]: { near: -1, far: 1500 },
  [DetailLevel.Low]: { near: -1, far: -1 }
}

/** The model a body `depth` in front of the camera is drawn with. Both tests
 * are strict: at the distance itself the next one down is drawn. */
export const bodyModel = (distances: DetailDistances, depth: number): BodyModel => {
  if (depth < distances.near) return BodyModel.Finest
  if (depth < distances.far) return BodyModel.Middle
  return BodyModel.Coarsest
}

/**
 * The level a BATTLE is drawn at: the player's own, and Low in a network game
 * whatever anybody chose (0x486155..0x48615E). The trees ask the same flag for
 * themselves (0x4A725E) and take Low's, the plain ones.
 */
export const battleLevel = (chosen: DetailLevel, networkGame: boolean): DetailLevel =>
  networkGame ? DetailLevel.Low : chosen

/**
 * The distances the library holds RIGHT NOW, which the front end's pigs are
 * drawn by: it is told them twice a battle and never otherwise.
 *
 * Until the first battle they are High's, whatever the launcher said: the two
 * values the library's own data starts with (dll `[0x1002ECA0]`, `[0x1002ECA4]`).
 */
export interface DetailInForce {
  readonly distances: DetailDistances
  /** A battle loads: its own level's, which it is drawn by (0x486188). */
  battleLoads(networkGame: boolean): DetailDistances
  /** The battle is over: the player's, with no word of a network game
   * (0x47E5F8). */
  battleEnded(): void
}

export function createDetailInForce(chosen: DetailLevel): DetailInForce {
  let distances = DISTANCES[DetailLevel.High]
  return {
    get distances() {
      return distances
    },
    battleLoads: (networkGame) => (distances = DISTANCES[battleLevel(chosen, networkGame)]),
    battleEnded: () => {
      distances = DISTANCES[chosen]
    }
  }
}
