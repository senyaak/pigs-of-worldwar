// A burst that lets BULLETS go rather than lobs: 27 SUPER GRENADE's.
//
// Kind 32's destructor arm (0x432E7C, `weapons/missiles.md` § Which shots one
// press reaches, in the disasm repo) draws its own blast and then makes its
// children in a loop: `ebx` from 0, up by 0x199 while it is under 0xFFA
// (0x433021..0x43302D) — ten passes. Each pass makes id 0x190, a gun's round
// (kind 12, 6 PISTOL's row), where the shot burst — its centre, made whole
// (lib/game/burstPoint.ts) — with yaw
// `ebx & 0xFFF` (0x432FAD), aim 0 (0x432FBF) and charge 0xFFF (0x432F59), and
// the burst shot's owner (0x432FE9). So ten bullets go out flat, evenly all
// the way round, world-aligned: nothing of the shot's own yaw is added.
//
// A lob's children are `Scatter` (lib/game/grenade.ts); these are a gun's, and
// fly and hit as lib/game/bullets.ts flies and hits that gun's rounds.
//
// Pure, like the rest of lib/game.

import { AIM_UNITS } from './aim'

/** What a fanning burst lets go: one gun's rounds, round the clock. */
export interface Fan {
  /** The gun whose row each round flies on, by skill — `projectileOf` takes it. */
  round: number
  /** The yaw between two rounds, in the engine's 4096 to a turn. */
  step: number
  /** The loop runs while the yaw is under this — the exe's own bound, so the
   * count is the loop's, not a number of its own. */
  end: number
  /** The pitch every round leaves at, in the same units; 0 is level. */
  aim: number
}

/** One round of a fan: the way it leaves and the pitch, in the order made. */
export interface FanRound {
  /** Radians, the engine's own heading: forward is (sin h, cos h). */
  heading: number
  aim: number
}

/** The rounds of `fan`, in the order the exe makes them. */
export function fanRounds(fan: Fan): FanRound[] {
  const rounds: FanRound[] = []
  for (let yaw = 0; yaw < fan.end; yaw += fan.step) {
    rounds.push({ heading: ((yaw & (AIM_UNITS - 1)) / AIM_UNITS) * 2 * Math.PI, aim: fan.aim })
  }
  return rounds
}
