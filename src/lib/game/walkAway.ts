// The beat at the END of a turn — and the swim that happens in it.
//
// A turn does not hand over the moment the clock stops. `Game::EndTurn`
// (0x494430) takes the camera off the pig, plays a sound, remembers the mode it
// came from and goes to **mode 13** (0x4944DA), the wait for everything to stop
// moving (0x4918EA, 0x495240). Nobody is driving in it, and the turn clock
// stands because `Game::EndTurn` raises its hold, `[game+0x4D8]` (0x4944B0):
// the mode holds nothing by its number. What 0x4900FF does for modes 11..16 is
// put off a run-out, so that a clock running out in one of them does not end
// the turn on the spot (`turns/clock-hold.md`).
//
// **THE MODES A TURN ENDS THROUGH**, `[game+0x510]`, in the exe's own words: the
// line each one's arm prints (`turns/mode-machine.md`; the exe's table of names,
// 0x4D72B0, is one off from the machine from 11 on).
//
// | mode | the exe's words | entered |
// | ---- | --------------- | ------- |
// | 11 | "Waiting for an animation to finish" (0x491838) | by a press whose clip runs (0x494584) |
// | 12 | "RUN AWAY!!! %d" (0x491879), WALK AWAY MODE in the table | never: nothing writes a 12 |
// | 13 | "Waiting for all objects to stop moving" (0x4918EA) | at the turn's end (0x4944DA), after a spent press's clip (0x494641), and by two beats of its own (0x495450, 0x4978CD) |
// | 14 | the same (0x4919BF) | after a dying pig was watched (0x4919B0) |
// | 15 | "Pig DYING" (0x491908) | by the pass over the hurt, on a dead pig (0x4977FC) |
// | 16 | "Pig damaged" (0x4919DD) | by the same pass, on a living one (0x497868) |
//
// The two beats are the settle beat of a drop point or a vehicle's way out
// (lib/game/battle/settleBeat.ts) and the sergeant's remark (lib/game/battle/sargeBeat.ts).
//
// No turn has a run-away phase: a pig that planted TNT runs in NORMAL MODE, on
// four seconds of the turn clock (lib/game/spend.ts). **`walkAway` in this code
// is the remake's own name for mode 13's wait**, not the exe's mode 12.
//
// What the mode is FOR is the pig that is in the water. The water block of the
// per-pig ground update calls `Pig::MakeForShore` (0x472DD0) for every pig that
// has been in it more than five frames — but for the ACTING pig only when the
// mode is 13 (0x47006d..0x470077). So the pig you were driving heads for dry
// land exactly when you stop driving it, which is what play remembers:
// "когда кончается ход — управление отключается и все кто в воде плывут к берегу
// ближайшим путём."
//
// `Pig::MakeForShore` itself (water/notes.md) casts EIGHT rays, the compass
// directions off the table at 0x4D1010 (0x472e44), and walks each a TILE at a
// time, up to 16 tiles (0x472e8b, 0x4730a3). A ray ends off the map (0x472ea9)
// and at a WALL tile (0x472f3e, 0x473092). A tile outside tiles 8..55 is
// skipped and the ray goes on, so a pig thrown past the line and into the
// water out there still finds its way in (0x472ec9) — that one is the walk
// home's here, in every mode (lib/game/walkHome.ts). A water tile, type 4 or
// 11 with the water bit, is still water and the ray goes on (0x472f6f); any
// other tile is offered to the pig's own placement test, and the first one it
// accepts is that ray's candidate (0x473007, 0x473031). Of the eight, the one
// nearest by squared distance in tiles wins (0x47321f); the pig is sent to that
// tile's centre and walks there, in its walk-to-a-target state, keeping the
// state it was in (0x4732c4..0x473302). With nothing found at all the pig
// is removed on the spot, no dying clip, its kind off the wrong tile
// (lib/game/noShore.ts), and the turn is handed on if it was the acting one
// (0x4731f5).
//
// Pure: pigs, a terrain query and a clock in, positions out.

import { FRAME_SECONDS, fromExeFrames } from './ballistics'
import { BEAT_QUIET_FRAMES } from './aftermath'
import { ANIM, SWIM_SPEED, TURN_SPEED, inWater, restingY } from './locomotion'
import { isDead } from './health'
import { noShoreDeath } from './noShore'
import { WORLD_LIMIT } from './terrain'
import { TILE_STEP } from '../formats/pmg'
import type { TerrainQuery } from './terrain'
import type { Pig } from './game'
import type { Emit } from './events'

/** The eight compass steps, in TILES — the pair table at 0x4D1010 read in
 * order, `(dx at +0, dz at +4)` every 8 bytes. */
export const RAYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1]
]

/** How far along one ray the search looks (`cmp eax,10h`, 0x4730a3). */
export const RAY_TILES = 16

/**
 * How long a pig is in the water before it makes for the shore: more than five
 * frames of `[pig+0x384]` (`cmp dword ptr [esi+384h],5`, 0x47004a).
 */
export const SOAK_BEFORE_SHORE = 5 * FRAME_SECONDS

/**
 * The quiet the beat wants before the turn is handed on.
 *
 * Mode 13's wait, 0x495240, ends on the fifteen QUIET frames of `0x415420`
 * (`n = 15` at 0x4952BC, with `[game+0x518]` up; turns/aftermath.md) and has no
 * countdown of its own. `[game+0x4F0]` is not one: it is the wait a skill's
 * record carries, 400 hundredths on the two TNTs and zero on everything else
 * (0x4D7318), and it is spent as turn clock in NORMAL MODE (0x494598..0x494607;
 * lib/game/spend.ts). Fifteen frames at the battle's step are 0.6 s
 * (`scale/frame-rate.md`, 0x48F02B).
 */
export const WALK_AWAY_QUIET = fromExeFrames(BEAT_QUIET_FRAMES)

/**
 * How nearly the pig has to be facing its shore before it swims at all: one of
 * the exe's OWN turning steps, 32/4096 of a circle — 2.8°.
 *
 * The rule behind it is play's — turn, then go — and the tolerance has to be at
 * least one step or the pig would stall a frame short of lined up.
 */
export const FACING = TURN_SPEED * FRAME_SECONDS

/**
 * The nearest dry land, or null if there is none within reach.
 *
 * Eight rays, a tile at a time: a wall ends a ray, water carries it on, and the
 * first dry walkable step is that ray's candidate. The nearest of the eight
 * wins, by squared distance, exactly as 0x47321f picks it.
 *
 * Two departures from the read, both deliberate. The exe aims at the tile's
 * CENTRE and this aims at the pig's own offset within that tile — the map grid's
 * origin is the query's business, and the point tested is then the point swum
 * to, so arriving there IS being out of the water. And dry is asked of
 * `isWater`, the per-texel verdict the rest of the engine uses, where the exe's
 * candidate test reads the tile's water FLAG and its masked type.
 */
export function shoreFrom(query: TerrainQuery, x: number, z: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null
  let nearest = Infinity
  for (const [dx, dz] of RAYS) {
    for (let step = 1; step <= RAY_TILES; step++) {
      const at = { x: x + dx * step * TILE_STEP, z: z + dz * step * TILE_STEP }
      // Skipped, not the end of the ray (0x472ec9): and before the wall test, so a
      // wall ring outside the line is never read.
      if (Math.abs(at.x) > WORLD_LIMIT || Math.abs(at.z) > WORLD_LIMIT) continue
      // A wall ends this ray; water is what the pig is already in, so it
      // carries on through it.
      if (!query.walkable(at.x, at.z)) break
      if (query.isWater(at.x, at.z)) continue
      const away = step * step
      if (away < nearest) {
        nearest = away
        best = at
      }
      break
    }
  }
  return best
}

export interface WalkAway {
  /**
   * One step of the beat. True when it is over and the turn may be handed on.
   *
   * `busy` is whatever else the battle is still waiting for — the same list the
   * beat after a blow waits on (lib/game/aftermath.ts).
   */
  update(delta: number, busy: boolean): boolean
  /** How many pigs were still in the water as of the last step — what the beat
   * is holding for, and what a spec can read. */
  swimming(): number
  /**
   * End on a different quiet from here on. The wait reads `[game+0x518]` on
   * every frame (0x4952BC), so a flag raised mid-beat lengthens the rest of it
   * — the turn clock running out in a doused pilot's wade does that
   * (`turns/clock-hold.md`, 0x49004E; lib/game/battle/wade.ts).
   */
  settleOn(settle: number): void
  /** The quiet starts again from nought, the wait staying: its last hold has moved a
   * pig (0x495329..0x49533D; lib/game/battle/dropAndShove.ts). */
  again(): void
}

/**
 * Begin the beat. `soaked` is how long each pig has been in the water — the
 * exe's `[pig+0x384]`, which the drowning already counts (lib/game/drowning.ts).
 *
 * `settle` is the quiet it ends on: the wait asks for fifteen quiet frames when
 * `[game+0x518]` is up and ONE when it is down (0x4952BC, `turns/aftermath.md`).
 * The end of a turn is the fifteen (`WALK_AWAY_QUIET`); the mode 13 a
 * jetpack's pilot is in with the turn kept is the one (lib/game/battle/wade.ts).
 */
export function beginWalkAway(
  world: {
    pigs: () => Pig[]
    query: TerrainQuery
    soaked: (pig: Pig) => number
    /** Whether a pig is the line's to bring home: outside the box, or on its way
     * back from there. The water's own search starts its walk there, so it is not a
     * swimmer here (lib/game/walkHome.ts). */
    outside: (pig: Pig) => boolean
    /** Whether a pig sits in a mount: the water is nothing to it, so it neither
     * swims nor holds the wait (`objects/inside-update.md`, 0x46D74F..0x46D761). */
    riding: (pig: Pig) => boolean
    /** Put a clip on a pig — the swim, and standing about once it is out. */
    wear: (pig: Pig, clip: number) => void
    emit: Emit
  },
  settle: number
): WalkAway {
  /** Where each swimmer is going. A `null` is a pig that has already drowned
   * for want of anywhere to go, so the search is not run twice for it. */
  const going = new Map<number, { x: number; z: number } | null>()
  /** The quiet the beat ends on, which `settleOn` may change mid-beat. */
  let ending = settle
  let quiet = settle
  /** How many were in the water on the last step. */
  let wet = 0

  /** Nowhere to swim to: the exe removes the pig outright (0x4731F5) rather than
   * damaging it — no dying clip, its kind off the wrong tile, nobody's kill
   * (lib/game/noShore.ts). */
  const drown = (pig: Pig): void => {
    world.emit(noShoreDeath(world.query, pig))
  }

  const swim = (pig: Pig, target: { x: number; z: number }, delta: number): void => {
    const want = Math.atan2(target.x - pig.position.x, target.z - pig.position.z)
    // The SHORTER way round, always: the difference is brought into ±π before
    // anything turns by it.
    let turn = want - pig.heading
    while (turn > Math.PI) turn -= 2 * Math.PI
    while (turn < -Math.PI) turn += 2 * Math.PI
    const swept = Math.min(Math.abs(turn), TURN_SPEED * delta) * Math.sign(turn)
    pig.heading += swept
    world.wear(pig, ANIM.SWIM)
    // **TURN FIRST, THEN GO.** Play: "выплывает не по кратчайшему пути из-за
    // поворота — надо выбирать куда поворачиваться чтобы было короче, то есть
    // сначала поворот а потом вперёд, не одновременно плыть и поворачиваться."
    // Doing both at once curves the path, and a curve is longer than the
    // straight line the shore search measured — the search compares candidates
    // by dx²+dz², so the pig has to travel the distance it was picked for.
    if (Math.abs(turn) > FACING) return
    const stride = SWIM_SPEED * delta
    // No line here: this beat is mode 13, the one mode that does not hold a pig to it
    // (`terrain/boundary.md`).
    const x = pig.position.x + Math.sin(pig.heading) * stride
    const z = pig.position.z + Math.cos(pig.heading) * stride
    pig.position = { x, y: restingY(world.query, x, z), z }
  }

  return {
    update(delta, busy) {
      wet = 0
      for (const pig of world.pigs()) {
        if (isDead(pig)) {
          going.delete(pig.id)
          continue
        }
        if (world.outside(pig) || world.riding(pig)) continue
        // A pig on a BRIDGE is not in the water it crosses, whatever the tile
        // under it says (`inWater`). Without that test this beat took a pig
        // standing on CAMP's deck for a swimmer and dropped it to the waterline
        // — play: "кончился ход, я провалился на мосту в текстуры".
        if (!inWater(world.query, pig.position.x, pig.position.z, pig.position.y)) {
          // Out of it: the target is spent, and the pig stands about like every
          // other one the battle is not driving.
          if (going.delete(pig.id)) world.wear(pig, ANIM.IDLE)
          continue
        }
        wet++
        // The exe waits out the same five frames before it looks for a shore,
        // whether the pig fell in a moment ago or has been in all turn.
        if (world.soaked(pig) <= SOAK_BEFORE_SHORE) continue
        if (!going.has(pig.id)) {
          const shore = shoreFrom(world.query, pig.position.x, pig.position.z)
          going.set(pig.id, shore)
          if (shore === null) {
            drown(pig)
            continue
          }
        }
        const target = going.get(pig.id) ?? null
        if (target !== null) swim(pig, target, delta)
      }
      if (busy || wet > 0) {
        quiet = ending
        return false
      }
      quiet -= delta
      return quiet <= 0
    },
    swimming: () => wet,
    settleOn(next) {
      // The quiet already counted still counts, against the new length.
      quiet += next - ending
      ending = next
    },
    again() {
      quiet = ending
    }
  }
}
