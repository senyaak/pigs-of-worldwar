// THE STRIKE AIRSHIP'S CAMERA: what the view is on from the moment a skill's
// airship is sent until the turn is handed over.
//
// Read in `objects/airship-camera.md` (the disasm repo):
//
// - the sender 0x470430, which 57 SPECIAL OPS and 58 AIR STRIKE share, ends by
//   handing the camera the airship (`0x49EC20`, 0x4705D1) in mode 1
//   (`0x49F740(1, 1)`, 0x4705E0) and writing its position once: 4096 from the
//   aimed point along `(−bearing) & 0xFFF`, level with the airship
//   (0x4705AB..0x47064E). Mode 1 writes no position and turns to look at its
//   subject every frame (0x4A11E0..0x4A1318) — the camera stands at that seat;
// - 58's cargo arm, after making its THIRD bomb (`[veh+0x14C] == 2`,
//   0x49B5E1), hands the camera that bomb if the camera is still on the
//   airship (0x49B5F8..0x49B616), the mode untouched: it follows the bomb
//   down from the seat;
// - that bomb's destructor (0x434115), the camera being on it, puts the camera
//   on a marker at the burst in mode 2 (0x4341A5..0x434221) — and a bomb the
//   water took, through the destructor's common tail, on a marker where it
//   ended, the same way (0x4328C9, 0x4357F9..0x435886). With no pig moving
//   mode 2 holds where it stands, looking at the burst (0x4A166D); a pig
//   walking home or thrown is swung onto, which is camera mode 2's own build,
//   #54 — until it lands, the view holds on the burst;
// - 57's cargo arm, letting its pig go, hands the camera the PIG in mode 0x0A
//   (0x49B1B6..0x49B1C5, `objects/airship.md`) — the rig the jetpack's pilot
//   is watched from (lib/game/jetCamera.ts).
//
// Nothing in the turn's wait moves the camera before the strike is over
// (`objects/airship-camera.md` § When it hands back), so it lasts until the
// turn is handed over. Pure, game space (Y-down), like the rest of lib/game.

import { STRIKE_HEIGHT } from './airship'
import type { AirshipView } from './airships'
import type { Pig } from './game'
import type { Lobbed } from './grenade'
import type { Point } from './pose'
import { ANGLE_UNITS } from './targeting'
import { along } from './targetView'

/** How far from the aimed point the camera stands: `0x44E620(0x1000, …)`
 * (0x4705AB). */
export const SEAT_RANGE = 0x1000

/** Which bomb of the five the camera goes down with: the one made with
 * `[veh+0x14C] == 2` (0x49B5E1), the third, dropped straight down. */
export const FOLLOWED_BOMB = 2

/** What the camera is on. */
export enum StrikeLook {
  /** Mode 1 at the seat, turned on the airship (0x4705D1, 0x4705E0). */
  Ship = 'ship',
  /** Mode 1 at the seat, turned on the third bomb (0x49B616). */
  Bomb = 'bomb',
  /** Mode 2 at the seat, on where the third bomb burst (0x434221) or the
   * water took it (0x435886). */
  Burst = 'burst',
  /** Mode 0x0A on the pig 57's airship let go (0x49B1B6..0x49B1C5). */
  Pig = 'pig'
}

/** The camera as whoever draws it needs it. `seat` is where it stands, game
 * space (Y-down). */
export type StrikeView =
  | { look: StrikeLook.Ship; seat: Point; ship: AirshipView['id'] }
  | { look: StrikeLook.Bomb; seat: Point; bomb: Lobbed['id'] }
  | { look: StrikeLook.Burst; seat: Point; at: Point }
  | { look: StrikeLook.Pig; pig: Pig['id'] }

/**
 * Where 0x470430 puts the camera for an airship sent at `target` on
 * `bearing` (4096ths): `SEAT_RANGE` along `(−bearing) & 0xFFF` from the
 * aimed point (0x4705AB..0x4705C7) — a quarter turn round from where the
 * airship comes in, `(−0x400 − bearing)` (lib/game/airship.ts) — and at the
 * airship's own height, the ceiling + 0x800 for kind 5 (0x4705EB..0x470612).
 * `ceiling` is the map's highest ground, game Y-down.
 */
export function seatOf(target: Point, bearing: number, ceiling: number): Point {
  const to = { x: Math.trunc(target.x), z: Math.trunc(target.z) }
  const off = along(SEAT_RANGE, -bearing & (ANGLE_UNITS - 1))
  return { x: to.x + off.x, y: ceiling - STRIKE_HEIGHT, z: to.z + off.z }
}

/** A copy of `view` for a snapshot, which is data where the camera is live. */
export const strikeShot = (view: StrikeView | null): StrikeView | null => {
  if (view === null) return null
  switch (view.look) {
    case StrikeLook.Ship:
      return { ...view, seat: { ...view.seat } }
    case StrikeLook.Bomb:
      return { ...view, seat: { ...view.seat } }
    case StrikeLook.Burst:
      return { ...view, seat: { ...view.seat }, at: { ...view.at } }
    case StrikeLook.Pig:
      return { ...view }
  }
}

export interface StrikeCamera {
  /** 0x470430's tail: airship `ship`, sent at `target` on `bearing`, takes the
   * camera at its seat. */
  seat(ship: AirshipView['id'], target: Point, bearing: number, ceiling: number): void
  /** 58's cargo arm made bomb number `n` (0 the first) of airship `ship`. */
  bombAway(ship: AirshipView['id'], n: number, bomb: Lobbed): void
  /** 57's cargo arm let airship `ship`'s pig go. */
  pigAway(ship: AirshipView['id'], pig: Pig['id']): void
  /** Once a step, after the lobs have moved: `live` is every lob still in the
   * battle. The bomb the camera is on having gone off, the burst takes it. */
  update(live: readonly Lobbed[]): void
  /** What the camera is on, or null when no strike has it. */
  view(): StrikeView | null
  /** The turn is handed over, or the battle warped: the camera is the turn's
   * again. */
  clear(): void
}

export function createStrikeCamera(): StrikeCamera {
  let now: StrikeView | null = null
  /** The bomb itself while the camera is on it: where it went off is where it
   * last was. */
  let riding: Lobbed | null = null

  return {
    seat(ship, target, bearing, ceiling) {
      now = { look: StrikeLook.Ship, seat: seatOf(target, bearing, ceiling), ship }
      riding = null
    },
    bombAway(ship, n, bomb) {
      // The re-seat is gated on the camera still being on this airship
      // (0x49B611).
      if (n !== FOLLOWED_BOMB || now === null || now.look !== StrikeLook.Ship || now.ship !== ship) return
      now = { look: StrikeLook.Bomb, seat: now.seat, bomb: bomb.id }
      riding = bomb
    },
    pigAway(ship, pig) {
      // 0x49B1B6 hands the camera the pig whatever it was on; only an airship
      // this camera seated is one of the skills'.
      if (now === null || now.look !== StrikeLook.Ship || now.ship !== ship) {
        console.warn(`strikeCamera: airship ${ship} let a pig go with the camera not on it`)
      }
      now = { look: StrikeLook.Pig, pig }
      riding = null
    },
    update(live) {
      if (riding === null || now === null || now.look !== StrikeLook.Bomb) return
      if (live.includes(riding)) return
      const bomb = riding
      riding = null
      // Burst or doused, the same: a bomb the water took leaves the destructor
      // through the quiet flag's test (0x4328C9) to its common tail, which
      // does the kind-2 arm's hand-over for every arm that has not moved the
      // camera itself — a marker at the bomb's place, mode 2
      // (0x4357F9..0x435886; its gate set at 0x4327FE, cleared at 0x434226).
      now = { look: StrikeLook.Burst, seat: now.seat, at: { x: bomb.x, y: bomb.y, z: bomb.z } }
    },
    view: () => now,
    clear() {
      now = null
      riding = null
    }
  }
}
