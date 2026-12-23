// THE AMBIENT AIRSHIP'S WRECK — what its update's wreck arm does on the frame
// after the hit downs it: its bang, its blast, its streamer and its crate.
//
// `[exe]` `objects/airship.md` § The wreck and `objects/airship-crate-fall.md`
// (the disasm repo). Every road through the vehicle's update ends at one test
// of the wreck state (0x49ABB9); at 3 the arm plays `E_1` (0x49AC56), raises a
// blast of id 0x43 (0x49ACC3) and a streamer, effect 2 (0x49ACFD), and for kind
// 5, off the training ground and with fewer than five pickups alive, makes a
// skill crate of 57, 58 or 59 under the hull (0x49AD4A..0x49AFE0) — then marks
// itself finished (0x49AFE5), and the world walk deletes it right after this
// update (0x4A8985). The blast and the streamer are effects, which sweep on
// their own first update, the hull gone by then; so the wreck's own blast never
// meets the airship, nor its box hides anybody from it.
//
// The flight and the hit are lib/game/ambientAirships.ts, which calls this
// once its airship is off every list; how the crate falls is
// lib/game/wokenCrates.ts.
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { announceBurst, sweepBurst } from './blast'
import type { BlastWorld, Charge } from './blast'
import type { Emit } from './events'
import { blastReach } from './grenade'
import type { Point } from './pose'
import type { Rand } from './random'
import { SKILL } from './skills'
import type { Wrecks } from './wreck'

/**
 * **THE BLAST AN AIRSHIP GOES UP IN**: `[exe]` 0x49ACC3, 0x487AD0 with id 0x43,
 * radius 0x800 and force 0x5DC — a ground hull's blast (lib/game/hullWreck.ts)
 * but for its damage, 0x80 for kinds 5 and 6: ONE point at the core
 * (`effects/streamers.md` § A broken building and a wrecked hull,
 * 0x49AC5B..0x49ACC3). Nobody's weapon.
 *
 * `quiet`: the bang is the arm's own `E_1` (`ambientWrecked`); id 0x43 plays
 * nothing of its own (`effects/system.md`).
 */
export const AMBIENT_WRECK: Charge = {
  damage: 0x80,
  reach: blastReach(0x800),
  effect: 0x43,
  force: 0x5dc,
  quiet: true
}

/**
 * **What the crate holds**, by `rand() % 3`: `[exe]` 0 → 58 AIR STRIKE
 * (0x49AF0A), 1 → 59 F-RAIN AIRSTRIKE (0x49AE4A), 2 → 57 SPECIAL OPS (0x49AD93);
 * one of it, the amount the three arms push (`objects/airship-crate-fall.md`
 * § Born in the wreck). `rand` is 0..0x7FFF, so the fourth arm is never taken.
 */
export const WRECK_CRATE_SKILLS: readonly number[] = [SKILL.AIR_STRIKE, SKILL.CLUSTER_AIR_STRIKE, SKILL.SPECIAL_OPS]

/** …one of it (0x464150's fourth argument, 1). */
export const WRECK_CRATE_AMOUNT = 1

/** No crate while this many pickups are alive: `[0x51ED94] < 5` (0x49AD4A,
 * `objects/airship.md` § The wreck). */
export const PICKUPS_FULL = 5

/**
 * **How far under the hull its crate's centre is born**: `[exe]` 0x400 for 58
 * and 59 (`sub eax, 0x400` at 0x49AF9F and 0x49AEDF), and none for 57, whose
 * arm has no `sub` (0x49AE11..0x49AE2A). Taken whole, as the airship's own
 * height is (lib/game/ambientAirship.ts, `AMBIENT_HEIGHT`).
 */
export const crateDrop = (skill: number): number => (skill === SKILL.SPECIAL_OPS ? 0 : 0x400)

/** What the wreck arm needs of the battle. */
export interface AmbientWreckWorld extends BlastWorld {
  /** The ground vehicles and buildings, for the blast's sweep. */
  buildings: Wrecks
  /** The training ground, `[game+0x329]`: no crate there (0x49AD4A). */
  training: boolean
  /** How many pickups are alive, `[0x51ED94]` (lib/game/scenery.ts, `alive`). */
  alive(): number
  /** The battle's stream as the exe's `rand()` (lib/game/random.ts). */
  rand: Rand
  /** Make the crate holding `amount` of `skill`, its centre at `at`, and let it
   * fall (lib/game/scenery.ts, `fallFrom`; lib/game/wokenCrates.ts). */
  fall(skill: number, amount: number, at: Point): void
}

/**
 * **The wreck arm**, at the airship's body `at` (0x49ABC6..0x49AC3A), in the
 * exe's order: the bang, the blast made, the streamer, then the crate's roll —
 * so the streams draw as the exe's do, the blast's and the streamer's Inits
 * before `rand() % 3` (0x49AD6F) — and only then the blast's sweep, which the
 * exe runs on the blast's own first update, after the walk has deleted the
 * hull (0x4A8985; lib/game/blast.ts, `announceBurst` and `sweepBurst`, the
 * split `goUp` makes for a building or a ground hull). The sweep's own draws,
 * the spin coin of each pig it throws, so come after the crate's.
 *
 * The camera call between the streamer and the crate (0x49AD06) never runs
 * (`objects/vehicle-wreck.md` § The camera on a hull).
 */
export function wreckAmbient(at: Point, world: AmbientWreckWorld, emit: Emit): void {
  const body = { ...at }
  emit({ kind: 'ambientWrecked', at: body })
  announceBurst(body, AMBIENT_WRECK, emit)
  emit({ kind: 'streamerThrown', at: { ...body } })
  if (!world.training && world.alive() < PICKUPS_FULL) {
    const skill = WRECK_CRATE_SKILLS[world.rand() % WRECK_CRATE_SKILLS.length]
    world.fall(skill, WRECK_CRATE_AMOUNT, { x: body.x, y: body.y + crateDrop(skill), z: body.z })
  }
  sweepBurst(body, AMBIENT_WRECK, world, emit)
}
