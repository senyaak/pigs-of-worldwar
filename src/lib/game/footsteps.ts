// The hoof, and the moment it lands.
//
// A footstep is not a timer and never was: it is a **key-frame event on the
// clip**, the same channel the bayonet's four strikes and the charge's
// bent-over placing come off (lib/game/melee.ts, grenade.ts). Each clip carries
// up to six `(phase, id, id)` rows out of `afGetKeyFrameList` (`_d3d.dll`
// 0x1002c778 + clip*88), the exe's pump fires every row the cursor has passed
// this frame (0x4733d0) and a 74-way switch (0x4736a0) turns the id into a
// call. **Ids 1..6, and 9/10 as aliases of 4/5, are all one function** —
// 0x475010, the footstep — and so are 11 and 12 (0x47381F, 0x473842,
// `anim/clip-event-sounds.md`); what the arm pushes is which hoof and how loud:
//
// | ids | hoof | volume |
// | --- | ---- | ------ |
// | 1, 4, 9 | 1 | 45, 30 |
// | 2, 5, 10 | 2 | 45, 30 |
// | 3, 6 | 0 | 45, 30 |
// | 12, 11 | 2, 1 | 45, with no sand under it |
//
// So the run cycle steps twice a lap, the swim kicks four times quietly, and a
// pig laying a charge scuffs once on the way down and once on the way up — all
// of it authored, none of it guessed. `anim/key-events.js` in the disasm repo
// dumps the table this file holds.
//
// WHICH sound a step makes is the ground's business and is decoded beside the
// table: `stepCue` in `audio/battle.ts` takes the tile's terrain type. This
// module says only that a hoof landed, whose it was, and how hard — the bus
// carries data, never a file name (lib/game/events.ts).
//
// The ground is the TILE's and nothing else's: the routine reads the pig's
// tile and its feet-down flag, and nothing between its switch and the puff
// asks the surface again (`effects/hoof-puff.md` § The call, 0x475421). Feet
// held off the landscape — a bridge's deck, a roof, the air — take the
// switch's default arm, stone's sound and no puff (0x4750e0). So a bridge has
// no sound of its own: low over its bank it steps as the tile under it, and up
// on its span as stone.
//
// And not every step is made. A pig that is not the acting one, turning on the
// spot in clip 4, leaves the routine at its first test: no sound and no puff
// (0x47503d..0x475049).
//
// WHERE the hoof is goes on the event too, because the exe puts the sound, the
// puff (lib/game/hoofPuff.ts) and the print (lib/game/hoofprint.ts) there: hoof
// 1 is bone 11 and hoof 2 bone 14, each at the bone's own origin (0x475293,
// 0x475311), and a whole-body scuff is the feet (0x4751da..0x475270).
//
// Pure, like the rest of lib/game: clips and a terrain query in, events out.

import type { Anim } from './anim'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import type { Pig } from './game'
import { createKeyCursor } from './keyFrames'
import { ANIM, feetDownAt, inWater } from './locomotion'
import type { Point, Pose } from './pose'
import type { TerrainQuery } from './terrain'

/** One authored footfall: where in the clip, which hoof, and how hard. */
export interface Footfall {
  /** 0..4095 through the clip, the exe's own phase. */
  phase: number
  /**
   * WHICH hoof — 0, 1 or 2, and it is heard: the handler writes a pitch of
   * 100, 92 and 108 into the slot it plays with (0x475275, 0x4752f6,
   * 0x475374), so the two feet sit 8% either side of nominal and a "foot 0"
   * step — a scuff the whole body makes, and what the door and the parachute
   * carry — plays flat.
   */
  foot: number
  /** The quiet arm: volume 30 against 45 for the loud one. */
  soft: boolean
  /**
   * Ids 11 and 12, `Pig::Footstep(foot, 45, 0, 1)` (0x47381F, 0x473842): the
   * fourth argument set, so the ground's sound alone, with no `FT_SAND` under
   * it (0x4753C5..0x4753CB jumps past the second play to the puff, 0x475404;
   * `anim/audio-events.md` § The mix). Every other footstep id passes 0.
   */
  bare: boolean
}

/**
 * Every clip that carries a footstep, straight out of the library — phases in
 * the exe's 0..4095, both id slots of every row read (clip 6 keeps two of its
 * three in the SECOND one).
 *
 * The clips the battle actually plays are the first handful: 0 run, 3 walking
 * backwards, 4 turning on the spot, 5 swimming, 7 the doorway's leap, 19 the
 * grenade, 20/21/22 the blade, 77 laying a charge. The rest are here because
 * reading them cost nothing and a clip that gets wired later arrives with its
 * steps already on it.
 */
export const FOOTFALLS: Readonly<Record<number, readonly Footfall[]>> = {
  0: [
    { phase: 0, foot: 2, soft: false, bare: false },
    { phase: 1920, foot: 1, soft: false, bare: false }
  ],
  1: [
    { phase: 1020, foot: 1, soft: true, bare: false },
    { phase: 3672, foot: 2, soft: false, bare: false }
  ],
  2: [
    { phase: 720, foot: 1, soft: true, bare: false },
    { phase: 2160, foot: 2, soft: false, bare: false }
  ],
  3: [
    { phase: 1224, foot: 1, soft: false, bare: false },
    { phase: 3264, foot: 2, soft: false, bare: false }
  ],
  4: [
    { phase: 1890, foot: 2, soft: false, bare: false },
    { phase: 3780, foot: 1, soft: false, bare: false }
  ],
  5: [
    { phase: 0, foot: 1, soft: true, bare: false },
    { phase: 1020, foot: 2, soft: true, bare: false },
    { phase: 2040, foot: 1, soft: true, bare: false },
    { phase: 3060, foot: 2, soft: true, bare: false }
  ],
  6: [
    { phase: 816, foot: 2, soft: true, bare: false },
    { phase: 2244, foot: 1, soft: true, bare: false },
    { phase: 3060, foot: 2, soft: true, bare: false }
  ],
  7: [{ phase: 3300, foot: 0, soft: false, bare: false }],
  // 11 SCRAMBLE, events 12 and 11 at frames 2 and 6 of 8, each in the row of a
  // hand's scrape (events 52 and 53, lib/game/clipNoises.ts).
  11: [
    { phase: 1024, foot: 2, soft: false, bare: true },
    { phase: 3072, foot: 1, soft: false, bare: true }
  ],
  19: [
    { phase: 1638, foot: 2, soft: false, bare: false },
    { phase: 3159, foot: 2, soft: true, bare: false },
    { phase: 3627, foot: 1, soft: false, bare: false },
    { phase: 3978, foot: 2, soft: true, bare: false }
  ],
  20: [
    { phase: 1692, foot: 1, soft: false, bare: false },
    { phase: 3807, foot: 1, soft: false, bare: false }
  ],
  21: [
    { phase: 2975, foot: 1, soft: true, bare: false },
    { phase: 3400, foot: 2, soft: false, bare: false }
  ],
  22: [{ phase: 3164, foot: 1, soft: false, bare: false }],
  28: [
    { phase: 2376, foot: 2, soft: false, bare: true },
    { phase: 3465, foot: 2, soft: false, bare: false }
  ],
  35: [{ phase: 1130, foot: 2, soft: false, bare: false }],
  40: [
    { phase: 240, foot: 1, soft: false, bare: false },
    { phase: 640, foot: 2, soft: false, bare: false },
    { phase: 2640, foot: 2, soft: false, bare: false },
    { phase: 4000, foot: 2, soft: false, bare: false }
  ],
  42: [{ phase: 2772, foot: 0, soft: false, bare: false }],
  43: [{ phase: 2640, foot: 0, soft: false, bare: false }],
  54: [
    { phase: 1358, foot: 2, soft: false, bare: false },
    { phase: 1843, foot: 1, soft: false, bare: false },
    { phase: 3977, foot: 2, soft: false, bare: false }
  ],
  // 55, the human pig's turn opening: events 12 and 11 at frames 5 and 8 of 45.
  55: [
    { phase: 455, foot: 2, soft: false, bare: true },
    { phase: 728, foot: 1, soft: false, bare: true }
  ],
  57: [
    { phase: 3696, foot: 1, soft: false, bare: false },
    { phase: 3920, foot: 2, soft: false, bare: false }
  ],
  58: [
    { phase: 990, foot: 0, soft: false, bare: false },
    { phase: 2871, foot: 0, soft: true, bare: false }
  ],
  77: [
    { phase: 584, foot: 2, soft: false, bare: false },
    { phase: 3796, foot: 2, soft: false, bare: false }
  ],
  79: [
    { phase: 560, foot: 1, soft: true, bare: false },
    { phase: 4000, foot: 1, soft: true, bare: false }
  ]
}

/** What a clip's footfalls are, or nothing at all — most clips have none. */
export const footfallsOf = (clip: number | null): readonly Footfall[] =>
  clip === null ? [] : (FOOTFALLS[clip] ?? [])

export interface Footsteps {
  /** Advance every pig's cursor and announce what it crossed. Once a frame,
   * AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
  query: TerrainQuery
  /** The pig whose turn it is, `[[game+0x4FC]+0x10]`: the one a turn on the
   * spot still steps for. */
  acting: () => Pig
  /** Where the hooves are (lib/game/pose.ts). */
  pose: Pose
}

/**
 * The bone each hoof is: the footstep routine hands bone 11 for foot 1
 * (0x475293) and bone 14 for foot 2 (0x475311) to the bone-to-world call
 * 0x440fb0, with an offset of nothing (the words zeroed at 0x4750b3..0x4750bd).
 * Foot 0 has no bone: it is the whole body.
 */
export const HOOF_BONES: Readonly<Record<Footfall['foot'], number>> = { 1: 11, 2: 14 }

/**
 * WHERE a hoof landed: its bone's origin as the pig is posed now, or the pig's
 * own position for foot 0 — the routine's body position less the shape's foot
 * offset (0x4751da..0x475270), which is the feet, and the feet are where the
 * remake stands a pig. A pig with no posed body to ask (`NO_POSE`, a battle
 * nobody draws) answers with its feet as well.
 */
export const hoofAt = (pose: Pose, pig: Pig, foot: Footfall['foot']): Point => {
  const bone = HOOF_BONES[foot]
  const feet = { ...pig.position }
  if (bone === undefined) return feet
  return pose.boneToWorld(pig, bone, { x: 0, y: 0, z: 0 }) ?? feet
}

/**
 * The switch's DEFAULT arm: no tile type of its own, so stone's sound
 * (`SURFACE_DEFAULT`) and effect 0x2D, which throws no cloud
 * (`effects/hoof-puff.md` § Which id each ground gives). It is what the
 * routine takes with the feet up (0x4750e0) and past type 11 (0x4750e9) —
 * and what `tileType` answers off the map.
 */
export const DEFAULT_ARM = -1

/**
 * Whether a pig's feet are DOWN: within 32 of the landscape, the flag
 * `[pig+0x382]` (`movement/walls.md`, 0x479B30). A deck, a roof or the air holds
 * them up.
 *
 * A SWIMMER's feet are down: the exe's swimming is the feet down on a wet tile
 * (`anim/standing-arm.md`, 0x46F268..0x46F338). The remake floats a swimmer off
 * the water's surface (`restingY`), so the feet are asked of the water first.
 */
export const feetDown = (query: TerrainQuery, pig: Pig): boolean => {
  const { x, y, z } = pig.position
  return inWater(query, x, z, y) || feetDownAt(query, x, y, z)
}

/**
 * WHAT this hoof landed on, in the tile's own alphabet: the tile the pig is
 * over, read only with its feet down, the flag the routine tests before its
 * switch (0x4750cd..0x4750e0, `anim/audio-events.md`). With them up the step
 * takes the default arm.
 *
 * Positional, so it answers for every pig on the map and not only the one
 * being driven: a footfall can come off a clip any pig is wearing.
 */
export const surfaceUnder = (query: TerrainQuery, pig: Pig): number =>
  feetDown(query, pig) ? query.tileType(pig.position.x, pig.position.z) : DEFAULT_ARM

/**
 * Whether the routine makes this pig's step at all: not for a pig that is not
 * the acting one while it wears clip 4, turning on the spot (`[pig+0x36C] == 4`,
 * 0x47503d..0x475049 → 0x4754a0, `effects/hoof-puff.md` § The call).
 */
export const stepsFor = (pig: Pig, acting: Pig, clip: number | null): boolean =>
  pig.id === acting.id || clip !== ANIM.TURN

export function createFootsteps(
  { pigs, anim, clips, query, acting, pose }: Parts,
  emit: Emit
): Footsteps {
  const cursor = createKeyCursor(anim, clips, footfallsOf)

  const step = (pig: Pig): void => {
    const falls = cursor.crossed(pig)
    if (!falls.length) return
    if (!stepsFor(pig, acting(), anim.wornBy(pig).index)) return
    const surface = surfaceUnder(query, pig)
    for (const fall of falls) {
      emit({
        kind: 'stepped',
        pig: pig.id,
        at: hoofAt(pose, pig, fall.foot),
        surface,
        foot: fall.foot,
        soft: fall.soft,
        bare: fall.bare
      })
    }
  }

  return {
    update() {
      for (const pig of pigs()) step(pig)
    }
  }
}
