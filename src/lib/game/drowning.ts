// Water HURTS, and the longer a pig is in it the faster.
//
// The tail of the pig's own ground update, read at 0x46ff97-0x470133
// (water/notes.md). A pig out of the water — the masked tile type not 4 or 11
// (0x46ff9b..0x46ffa3), or `IsInWater` saying dry (0x46fff3), the two
// questions `TerrainQuery.isWater` asks — has its count of frames in it
// cleared and nothing more happens (0x47013b); in it, the count goes
// up by one each frame (0x470000). A pig riding, in the air or dead is left
// there (0x470012). After more than 5 frames, with no status timer running and
// either not the acting pig or the mode being 13, it makes for the shore
// (0x47004a). Then the class decides (0x470087): class 4 and classes 14..16,
// while the global at 0x5206F0 is at most 1 (0x47008d), take nothing above
// 0x7f of health (0x4700bc), and at it or under one `TakeDamage(1, 1)`, after
// which the tick returns (0x4700c6..0x4700d8); every other class takes the frame count, capped at 0x40 (0x4700e5), and the
// acting pig takes that same amount AGAIN when the mode is not 13 (0x470101,
// 0x47011c).
//
// Three things fall out of that and all three are here:
//
// * the bite RAMPS. It is the frame counter itself, in the 128ths the exe's
//   health counts, so it climbs from a hundred-and-twenty-eighth of a point to
//   half a point a frame over 64 frames and stays there;
// * **the pig whose turn it is takes it TWICE** — unless the mode is 13, the wait
//   for a still world, where nobody is driving (`turns/mode-machine.md`);
// * one class GROUP does not drown, and `drowns()` below is it: class 4 and
//   classes 14..16 are spared in a one-player game. The one
//   `TakeDamage(1, 1)` at 0x7f or under is that pig's death, paid once
//   (water/notes.md, damage/dying-body.md): it meets a pig a blow left under a
//   point (`DEAD_BELOW`, lib/game/health.ts);
// * **a pig a blow brought to nothing dies here**, on its first bite with its
//   feet down: no blow killed it, and cause 1 does (`Cause.Water`).
//
// The bite is kind 1, and `Pig::TakeDamage` shows its floating number only
// above 0x7f (0x467b4b), which a cap of 0x40 never reaches. Water is silent and
// invisible; the health bar is the only thing that says it.
//
// And one thing more, on the SWAMP. Where the masked tile type under the pig is
// 11 the tick skips the class test altogether (0x470082 jumps past it, to
// 0x4700de) and puts the POISON bit on the pig before the bite
// (`water/notes.md`, `movement/clips.md`): a bog poisons whoever wades in it,
// and drowns the swimmers' group too. The bit is lib/game/poison.ts's.
//
// Pure, like the rest of lib/game: pigs and a terrain query in, damage out.

import { FRAME_SECONDS } from './ballistics'
import { Cause, DEAD_BELOW, hurtPig, isDead, kill } from './health'
import { inWater } from './locomotion'
import type { Emit } from './events'
import type { Game, Pig } from './game'
import type { Poison } from './poison'
import { SWAMP_TILE } from './terrain'
import type { TerrainQuery } from './terrain'

/**
 * The ramp's ceiling, in the 128ths of a point the exe's health counts:
 * `cmp eax,40h` at 0x4700eb, so half a point a frame at the top.
 */
export const SOAK_CAP = 64

/** A point, in those 128ths (lib/game/health.ts counts POINTS). */
const HEALTH_UNIT = 1 / 128

/** How long the ramp takes to reach the cap — 64 of the exe's frames. */
export const SOAK_FULL = SOAK_CAP * FRAME_SECONDS

/**
 * The classes water does not touch: **4, and 14 through 16**.
 *
 * They are exactly the group the class table collapses into one record for a
 * multiplayer game (0x467284: 1-3 → 18, 5-7 → 19, 8-10 → 20, 11-13 → 21, and
 * `eax == 4 || eax >= 0x0E` → 22), and by the spawn markers those are CO_ME,
 * LE_ME and AC_ME — the commando and the top of the tree (three/soldiers.ts).
 */
export const SWIMMERS = new Set([4, 14, 15, 16])

/**
 * Whether water hurts this class at all, in a game of `players` — the exe's
 * `[0x5206F0]`, which the pig constructor reads the same way (0x4669de).
 *
 * The exemption above holds only while that count is at most 1 (0x47008d): the
 * campaign and the training ground. In a MULTI-PLAYER battle NOBODY is exempt —
 * a COMMANDO in the water drowns like a grunt. The count is the battle's own
 * (lib/game/game.ts, `playerCount`), never `SIDES_FIELDED`
 * (lib/game/muster.ts): that counts the sides standing on the map, and a
 * campaign map has two of them for one player.
 */
export const drowns = (pigClass: Pig['pigClass'], players: Game['playerCount']): boolean =>
  players > 1 || !SWIMMERS.has(pigClass)

/** What one step of water costs `pig`, in points. */
export function soakDamage(seconds: number, doubled: boolean, delta: number): number {
  // The counter is incremented BEFORE the bite, so the first frame in the water
  // already costs one 128th. Held as time and turned back into frames, because
  // this engine steps four times an exe frame (lib/game/engine.ts).
  const frames = Math.min(SOAK_CAP, Math.ceil(seconds / FRAME_SECONDS))
  const perFrame = frames * HEALTH_UNIT
  return (perFrame / FRAME_SECONDS) * delta * (doubled ? 2 : 1)
}

export interface Drowning {
  /**
   * One step of it, over every pig on the map.
   *
   * `acting` is the pig whose turn it is — it pays double — and `walkAway` is
   * the ONE thing that takes the doubling off: the exe's mode 13, the beat at
   * the end of a turn where nobody is driving. Every other mode, the beat at
   * the top of a turn and the one after a blow included, pays it.
   * `aloft` is whether a pig is in the air (state 5, 0x47003F), and `attacking`
   * whether it is mid-attack, `[pig+0x2FC]`, a door's clip included: either way
   * the ground update puts the count to nothing before it asks for water
   * (0x46FE0B, 0x46FE18 → 0x470149). `riding` is whether it sits in a mount,
   * states 3 and 4: that update is not run at all (`objects/inside-update.md`,
   * 0x46D74F..0x46D761), so the water neither bites it nor counts, on the
   * nothing the clip in left (`objects/climb-hit.md`).
   */
  update(
    delta: number,
    where: {
      acting: Pig | null
      walkAway: boolean
      aloft: (pig: Pig) => boolean
      attacking: (pig: Pig) => boolean
      riding: (pig: Pig) => boolean
    }
  ): void
  /** How long this pig has been in the water — the exe's `[pig+0x384]`, as
   * time. What the shore swim waits on. */
  soaked(pig: Pig): number
  /** Drop every counter — a new battle. */
  clear(): void
}

export function createDrowning(
  world: {
    pigs: () => Pig[]
    query: TerrainQuery
    training: boolean
    /** The swamp's bit goes on through this (lib/game/poison.ts). */
    poison: Pick<Poison, 'afflict'>
    /** How many PLAYERS the battle is for, which decides whether the
     * swimmers' group is spared (`drowns`). */
    players: Game['playerCount']
  },
  emit: Emit
): Drowning {
  /** Seconds in the water, per pig id. Gone the moment one is out of it. */
  const wet = new Map<number, number>()

  /** The bite: cause 1, which kills a pig it leaves under a point. */
  const bite = (pig: Pig, damage: number): void => {
    if (hurtPig(pig, damage, world.training, emit, Cause.Water) === 'died') kill(pig, emit, { drowned: true })
  }

  return {
    update(delta, { acting, walkAway, aloft, attacking, riding }) {
      for (const pig of world.pigs()) {
        if (riding(pig)) continue
        const dry =
          isDead(pig) ||
          aloft(pig) ||
          attacking(pig) ||
          !inWater(world.query, pig.position.x, pig.position.z, pig.position.y)
        if (dry) {
          wet.delete(pig.id)
          continue
        }
        const seconds = (wet.get(pig.id) ?? 0) + delta
        wet.set(pig.id, seconds)
        // The swamp: the bit, and no exemption (0x470082 -> 0x4700de). Masked,
        // because a shipped swamp tile stores 0x2b, never a bare 0x0b.
        if (world.query.tileType(pig.position.x, pig.position.z) === SWAMP_TILE) world.poison.afflict(pig)
        else if (!drowns(pig.pigClass, world.players)) {
          // The token bite, and only under a point (0x4700BC..0x4700CE).
          if (pig.health >= DEAD_BELOW) continue
          bite(pig, HEALTH_UNIT)
          continue
        }
        bite(pig, soakDamage(seconds, pig === acting && !walkAway, delta))
      }
    },
    soaked: (pig) => wet.get(pig.id) ?? 0,
    clear: () => wet.clear()
  }
}
