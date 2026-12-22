// EFFECT 0x23: the fire-rain droplet's FLAME, all there is of a droplet on
// screen (lib/game/droplet.ts says the droplet itself is drawn as nothing).
//
// `[exe]` `effects/fire-rain-flame.md` in the disasm repo. The constructor's
// arm 0x4324BB hangs effect 0x23 on the droplet, kind 21, at offset zero
// (0x4324ED); its byte map sends kind 22 there too, which the exe never builds
// (0x431F00, `weapons/fire/projectile-builders.md`). The id reads no parameter
// row, so no stage runs (0x4881DC, 0x48BC65); it is two arms and one particle
// type:
//
// - Init 0x488DA1 → 0x48912E lays ONE particle of type 0x1C where it is born;
// - the update arm 0x48B0CF lays TWO a frame where the droplet now is: the
//   effect is put on the droplet's centre every step before the arm runs
//   (0x48A3D0), and the particles are laid still, with no velocity;
// - type 0x1C (the setter's arm 0x486FDC) is a grey puff, size 0 growing 12,
//   jitter 30, no gravity, an age step of `rand() % 20 + 8` rolled for each.
//
// A particle never moves with the droplet once laid: only its jitter shifts
// it. So in flight the puffs string out along the path, and on the ground they
// heap on one spot.
//
// Its end: once the droplet is gone — its fuse out, or a pig touched — the
// effect finds no parent, lays no more, and its puffs live out (0x48A5FB,
// 0x48A607, 0x48A99E). On WATER the douse arm finishes the flame with all its
// particles in the same world step (0x437E0B..0x437E29): it is gone at once.
//
// Pure, game space (Y-down), stepped in whole exe frames. A renderer draws the
// particles by the setter's law, added to what is behind them
// (three/dropletFlames.ts).

import { drawsNothing } from './droplet'
import { lobOf } from './grenade'
import { advanceMotes } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import type { LobShot } from './snapshot'

/** The effect's id (0x4324E8, `push 23h`). */
export const DROPLET_FLAME_ID = 0x23

/** Type 0x1C (the setter's arm 0x486FDC, `[0x4871D0 + 0x1C·4]`), its pushes
 * read whole: brightness 22 (0x486FDC), the grey 0x4210 (0x486FDE), no gravity
 * (0x486FE3..0x486FE6), jitter 30 (0x486FE7), growth 12 (0x486FFA), size 0 and
 * texture 0, `ptp0` (0x486FFC, 0x486FFD). The age step here is the least of
 * the roll; each particle carries its own (`flamePuffStep`). */
export const FLAME_PUFF: MoteKind = {
  type: 0x1c,
  size: 0,
  growth: 12,
  ageStep: 8,
  jitter: 30,
  gravity: 0,
  colour: [16, 16, 16],
  brightness: 22
}

/** The age step's roll, `rand() % 20 + 8` (0x486FE9..0x486FF9): 8..27. */
export const FLAME_STEP_LEAST = 8
export const FLAME_STEP_SPREAD = 20

/** The update arm's count: two a frame (0x48B0E7). */
export const FLAME_PUFFS_A_FRAME = 2

/** The particles the effect has room for: id 0x23's count, 40 (0x487DDE); the
 * spawner lays one only while the live count is under it (0x48A91C..0x48A923).
 * Two a frame against twelve frames at most never reach it. */
export const FLAME_CAPACITY = 40

/** One particle's age step, rolled. */
export const flamePuffStep = (random: Random): number =>
  FLAME_STEP_LEAST + Math.floor(random() * FLAME_STEP_SPREAD)

/** A flame on one droplet: the particles it has up. */
export interface DropletFlame {
  motes: Mote[]
}

const puff = (at: Point, random: Random): Mote => ({
  x: at.x,
  y: at.y,
  z: at.z,
  dx: 0,
  dy: 0,
  dz: 0,
  age: 0,
  kind: { ...FLAME_PUFF, ageStep: flamePuffStep(random) }
})

/** The flame built on a droplet at `at`: Init's one particle (0x48912E). */
export const beginDropletFlame = (at: Point, random: Random): DropletFlame => ({ motes: [puff(at, random)] })

/**
 * One exe frame of the flame. `at` is where the droplet's centre is now, or
 * null once it has gone: the arm lays two there, up to the effect's room, and
 * then every particle is jittered and aged (0x48A68F, then 0x48A694), so a new
 * one is first drawn at its own age step. Gone, nothing more is laid and what is
 * up ages out.
 */
export function advanceDropletFlame(flame: DropletFlame, at: Point | null, random: Random): void {
  if (at !== null) {
    for (let i = 0; i < FLAME_PUFFS_A_FRAME && flame.motes.length < FLAME_CAPACITY; i++) {
      flame.motes.push(puff(at, random))
    }
  }
  flame.motes = advanceMotes(flame.motes, random)
}

/** Whether nothing of it is left: with no particle alive the effect finishes
 * itself (0x48A796 → 0x48CC80). */
export const dropletFlameSpent = (flame: DropletFlame): boolean => flame.motes.length === 0

/** What a lob's flame does this frame: none hangs on it, it BURNS on the lob,
 * or water has DOUSED the lob and the flame is finished at once. The kinds
 * that carry one are the kinds the constructor's arm 0x4324BB takes, the ones
 * it leaves undrawn (lib/game/droplet.ts, `drawsNothing`). */
export enum FlameCue {
  None,
  Burns,
  Doused
}

export function flameCue(shot: Pick<LobShot, 'skill' | 'sinking'>): FlameCue {
  const row = lobOf(shot.skill)
  if (row === null || !drawsNothing(row.kind)) return FlameCue.None
  return shot.sinking ? FlameCue.Doused : FlameCue.Burns
}
