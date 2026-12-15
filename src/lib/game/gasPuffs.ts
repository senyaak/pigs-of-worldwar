// THE PUFFS OF A GAS CLOUD: effects 0x5D (FREEZE), 0x5E (POISON) and 0x5F
// (MADNESS), which draw nothing else (`effects/gas-cloud.md` in the disasm repo).
//
// The three share one Init arm (0x489083) and one update arm (0x48B392), read no
// parameter row (0x4881DC, 0x48BC65) and differ only in their particle's colour:
//
// - Init lays FIVE puffs where the cloud is made;
// - the update lays ONE more there each step while its tick is under 20, so 24
//   in all;
// - every puff shivers in place up to 40 a step on each axis. It has no velocity
//   and no gravity: a cloud neither rises nor drifts.
//
// What a gas does to a pig is lib/game/gas.ts; which cloud a canister lets go is
// lib/game/gasCloud.ts.
//
// The particles are the setter's `Mote`s (lib/game/motes.ts), and how big and how
// bright one is drawn is the setter's law. They are stepped here and not by
// `stepMote`, because that one takes a vertical nudge through `fromExeY`, which
// halves it (senyaak/pigs-of-worldwar#811); the exe's height unit is the map
// file's own (`terrain/height.md`), so a puff shivers as far up as it does along.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { GasCloud } from './gasCloud'
import { MOTE_DEAD, moteSpent, particleJitter } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'

/** Init's count (0x489098). */
export const GAS_PUFFS_AT_BIRTH = 5

/** The update lays its one while the cloud's tick is under this (0x48B392); the
 * tick reads 1 on the first update (0x48A5CA..0x48A5D9). */
export const GAS_LAYS_UNTIL = 20

/** What the one setter arm gives all three particle types (0x48706D): size 4
 * (0x4870E1) growing 10 (0x4870DF), an age step of 8 (0x4870DD), jitter 40
 * (0x4870DB), no gravity (0x4870D7..0x4870DA), brightness 15 (0x4870B1). */
const GAS_PUFF: Omit<MoteKind, 'type' | 'colour'> = {
  size: 4,
  growth: 10,
  ageStep: 8,
  jitter: 40,
  gravity: 0,
  brightness: 15
}

/** The particle each cloud lays, its effect's id less 0x3E (0x48B3B4), in the
 * colour the arm's table gives that type (0x487077..0x4870D2). */
export const GAS_PUFFS: Record<GasCloud, MoteKind> = {
  [GasCloud.Freeze]: { ...GAS_PUFF, type: 0x1f, colour: [0, 15, 20] },
  [GasCloud.Poison]: { ...GAS_PUFF, type: 0x20, colour: [2, 22, 0] },
  [GasCloud.Madness]: { ...GAS_PUFF, type: 0x21, colour: [22, 3, 0] }
}

/** One cloud's puffs in flight. */
export interface GasPuffs {
  kind: MoteKind
  motes: Mote[]
}

const still = (kind: MoteKind, at: Point): Mote => ({ x: at.x, y: at.y, z: at.z, dx: 0, dy: 0, dz: 0, age: 0, kind })

/** A cloud as Init leaves it: five puffs on one point, not yet stepped. */
export const beginGasPuffs = (kind: MoteKind, at: Point): GasPuffs => ({
  kind,
  motes: Array.from({ length: GAS_PUFFS_AT_BIRTH }, () => still(kind, at))
})

/**
 * One exe frame, `tick` being the cloud's own counter after it has gone up: the
 * arm first, one more puff on the birth point, then the particle pass
 * (0x48A68F, 0x48A694), which the new puff takes as well. The nudge is three
 * draws of the stream a puff, the step it is retired in too
 * (0x48A6D6..0x48A735, then the age's test at 0x48A783).
 */
export function advanceGasPuffs(one: GasPuffs, tick: number, at: Point, random: Random): void {
  if (tick < GAS_LAYS_UNTIL) one.motes.push(still(one.kind, at))
  for (const mote of one.motes) {
    mote.x += particleJitter(random, one.kind.jitter)
    // The exe's y is up.
    mote.y -= particleJitter(random, one.kind.jitter)
    mote.z += particleJitter(random, one.kind.jitter)
    mote.age = Math.min(MOTE_DEAD, mote.age + one.kind.ageStep)
  }
  one.motes = one.motes.filter((mote) => !moteSpent(mote))
}

/** Whether the last puff has gone, and the cloud with it (0x48A796). */
export const gasPuffsSpent = (one: GasPuffs): boolean => one.motes.length === 0
