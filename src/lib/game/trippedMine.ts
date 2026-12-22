// A MINE THAT IS GOING OFF: the projectile a buried mine becomes when it is set
// off (rows 40 and 41 of 0x4C2030), and a laid one the ground refused (rows 38
// and 39), from there to its blast. `weapons/tripped-mine.md`.
//
// What lies in the ground, who finds it and what a sapper lays is
// lib/game/mines.ts.
//
// Pure, seconds and game space (Y-DOWN), like the rest of lib/game.

import { blastReach } from './grenade'
import { MINE_EFFECT_ID, burst } from './blast'
import type { BlastWorld } from './blast'
import { burstPoint } from './burstPoint'
import { chargeCentre } from './laidCharge'
import type { ProjectileKind } from './waterContact'
import type { Laid } from './mines'
import type { Point } from './pose'
import type { Emit } from './events'

/**
 * The blast a tripped mine throws — projectile row 40/41 at 0x4c2030, read out
 * of the shipped exe.
 *
 * `damage` is 128ths of a point, so 2560 is twenty against a grunt's fifty
 * (lib/game/projectile.ts), and `blast` is the row's +0x04 the falloff is
 * measured from — the same 1024 a plain grenade carries.
 */
export const MINE_DAMAGE = 2560
export const MINE_BLAST = 1024
/** …and its FORCE, row +0x08: **3900** on row 40, the plain tile's
 * (0x4C2678, `weapons/mines/tripped-rows.md`), and on rows 38 and 39, a laid
 * mine refused its tile (0x4C2628, 0x4C2650, `weapons/mines/laying.md`). Half
 * again the grenade's 2600, which is why a mine throws harder than a grenade
 * while hurting less (lib/game/blast.ts, `flingSpeed`). */
export const MINE_FORCE = 3900
/** …and row 41's, the ANTI-PERSONNEL tile's: **2600**, a grenade's figure
 * (0x4C26A0, `weapons/mines/tripped-rows.md`). Its destructor arm, 0x433D1F,
 * reads the force off the row by the projectile's kind (0x433D52), so a
 * trodden anti-personnel tile throws two-thirds as hard as a plain one and
 * hurts as much. */
export const TRODDEN_AP_FORCE = 2600
/**
 * Row +0x18, in engine frames — and it is a FUSE rather than a delay before
 * anything is decided.
 *
 * The row's arming count (+0x14) is zero, which is what sends the constructor
 * straight past state 0 into the fuse (0x43200c dispatches on +0x1C only when
 * the arming count is nil), so twelve frames is the whole of it: about four
 * tenths of a second between the trigger and the bang.
 */
export const MINE_FUSE_FRAMES = 12

/** A mine that could NOT plant runs its own row's fuse, +0x18 = 25 frames,
 * against the trodden tile's twelve. */
export const LAID_FUSE_FRAMES = 25

/**
 * …and its own row's DAMAGE, +0x0C: 2560 for the MINE and **3200 for the
 * ANTI-PERSONNEL**, where a trodden tile is 2560 either way. So the
 * anti-personnel hurts more when it is refused than when it is stepped on.
 */
export const laidDamage = (skill: number): number => (skill === 36 ? 3200 : MINE_DAMAGE)

/** The kind a laid mine's projectile is: 38 for the MINE, 39 for the
 * ANTI-PERSONNEL (`weapons/laid-mine-draw.md`, 0x431F8A). */
const laidKind = (skill: number): ProjectileKind => (skill === 36 ? 39 : 38)

/**
 * Where a laid mine goes off: on its projectile's own centre, made whole
 * (lib/game/burstPoint.ts, 0x432862..0x4328A8) — its box's centre, half its
 * height over the underside it lies on (lib/game/laidCharge.ts), 32 of the
 * exe's height over the ground where it rests
 * (`weapons/fire/blast-push-projectile.md` § Where the blast is centred).
 */
export const laidBurst = (mine: Pick<Laid, 'x' | 'y' | 'z' | 'skill'>): Point =>
  burstPoint(chargeCentre(mine, laidKind(mine.skill)))

/** One mine counting down: trodden on, or laid and REFUSED its tile. */
export interface Tripped {
  x: number
  y: number
  z: number
  /** Seconds left. */
  fuse: number
  /** What it will take off — the tile's own 2560, or a refused mine's own
   * row (`laidDamage`). */
  damage: number
  /** How hard it throws — the tile's row by its flavour, 3900 or 2600
   * (`TRODDEN_AP_FORCE`), or a refused mine's 3900 (`MINE_FORCE`). */
  force: number
}

/** A mine's destructor: the blast where it is, on its row — the mine's
 * effect 0x4c, which reads parameter row 14 (lib/game/effects.ts), not a
 * grenade's. */
export function blow(at: Point, damage: number, force: number, world: BlastWorld, emit: Emit): void {
  burst(
    at,
    { damage, reach: blastReach(MINE_BLAST), effect: MINE_EFFECT_ID, force },
    world,
    emit
  )
}
