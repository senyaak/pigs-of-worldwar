// A CRATE THAT HOLDS THE TURN CLOCK: the pickup's own flag `[pickup+0x90]`.
//
// The map script's move-to-objective commands (lib/game/moveObjective.ts) are
// the only makers that raise it: after a crate or a medal both arms of 0x4A7730
// raise the game's clock hold `[game+0x4D8]` and the pickup's `[+0x90]` beside
// it (0x4A7A5F with 0x4A7A66, 0x4A7CB1 with 0x4A7CB8;
// `script/move-to-objective.md`). The pickup constructor writes it 0
// (0x464233), so no other crate carries it (`objects/airship-crate-fall.md`).
//
// The pickup's two contact slots let it go, each lowering the game's hold and
// the pickup's own flag (`turns/clock-hold.md` § `[game+0x4D8]`):
//
// - the landing, its contact with the ground (slot +0x50, 0x466413..0x466421),
//   in water as on dry land, since the test comes before the splash;
// - any body touching it (slot +0x54, the head 0x46650E..0x46651C), before the
//   slot asks what the toucher is or whether the crate is still under its
//   canopy (`objects/vehicle-touch.md` § The head, for any toucher).
//
// So the clock holds from the command until its crate is down or touched,
// whatever else wrote the hold meanwhile. Pure: the set of pickups whose flag
// is up; the hold itself is the battle's (lib/game/clockHold.ts).

import type { MapObject } from '../formats/pog'

/** A pickup's id: its own record's, a made one's past every map record's. */
type PickupId = MapObject['id']

/** The made pickups whose `[+0x90]` is up. */
export interface CrateClock {
  /** A move-to-objective arm has just made this one and raised its flag. */
  hold(id: PickupId): void
  /** Whether this one's flag is up. */
  holding(id: PickupId): boolean
  /**
   * It landed, or something touched it: its flag goes down. True when it was
   * up — the moment the game's hold is let go too.
   */
  letGo(id: PickupId): boolean
}

export function createCrateClock(): CrateClock {
  const up = new Set<PickupId>()
  return {
    hold: (id) => {
      up.add(id)
    },
    holding: (id) => up.has(id),
    letGo: (id) => up.delete(id)
  }
}
