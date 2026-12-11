// THE STREAMERS of a swamp death: effect 0x03 and the id-0x02 children it
// throws (`effects/streamers.md` in the disasm repo, with `effects/streamers.py`).
//
// The death dispatcher's kind-2 arm sets off blast 0x42 and then effect 0x03 at
// the same point (0x4689A3, 0x4689DD; `damage/remains.md`). Effect 0x03 draws
// nothing and is gone on its first update: all it does is throw three to seven
// id-0x02 children from where it stands (Init 0x48831D). Each child is a
// STREAMER — three grey particles thrown up and out together under a heavy
// gravity (the HEAD), and behind it two grey puffs a step that stay where they
// are laid, swell and fade (the TRAIL, the update arm 0x48A9D8).
//
// A smoke jet is the same id-0x02 child (0x48C49C), re-headed by its spawner
// (lib/game/smokeJets.ts): the same arm, the same pass, its own head and the
// row's colour on its trail.
//
// Built on the setter particle every effect shares (lib/game/motes.ts): the
// particles are `Mote`s, stepped by the same loop and drawn by the same law. A
// child keeps them in the exe's thirty fixed slots, because WHICH slot a puff
// takes, and which one is "particle 0", decide when the trail stops.
//
// Pure, game space (Y-down), stepped in whole exe frames. A vertical length out
// of the exe goes through `fromExeY`, as lib/game/motes.ts has it.

import { MOTE_DEAD, moteSpent, stepMote } from './motes'
import type { Mote, MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import { fromExeY } from './terrain'

/** The id the kind-2 arm pushes (0x4689DD), and the id of each child it throws
 * (0x48835B). */
export const STREAMERS_ID = 0x03
export const STREAMER_ID = 0x02

/** How many children: `rand() % 5 + 3`, three to seven (0x48831D..0x488326). */
export const STREAMERS_FEWEST = 3
export const STREAMERS_SPREAD = 5

/** A child's launch, rolled in its own Init (0x4882C1..0x4882F9): sideways
 * `rand() % 800 − 400` on x and on z, and up `rand() % 200 + 200`. Exe units a
 * frame. */
export const STREAMER_SIDEWAYS = 0x320
export const STREAMER_SIDEWAYS_OFF = 0x190
export const STREAMER_UP = 0xc8
export const STREAMER_UP_LEAST = 0xc8

/** The HEAD: three particles of type 6 at the child's position, all on the one
 * launch (0x48830A, `0x48A8B0(3, 6, …)`). */
export const STREAMER_HEADS = 3

/** The colour the child's Init gives it at `[+0xD2]`, 0x4210 (0x48830F): five
 * bits a channel, 16 each, a mid grey — the particle setter's own grey too
 * (`effects/particle-setter.md`, a9). */
export const GREY_4210: [number, number, number] = [16, 16, 16]

/**
 * Type 6, the head (setter 0x486CCD): size 4, no growth, an age step of 2 so
 * fifty frames, jitter 10, gravity 30 (0x1E), the 0x4210 grey at brightness 16.
 */
export const STREAMER_HEAD: MoteKind = {
  type: 6,
  size: 4,
  growth: 0,
  ageStep: 2,
  jitter: 0x0a,
  gravity: 0x1e,
  colour: GREY_4210,
  brightness: 16
}

/**
 * Type 0x1E, the trail (setter 0x487043): size 4 growing by 4, an age step of 7
 * so fifteen frames, jitter 40 (0x28), no gravity, at brightness 12. Its colour
 * is the global `[0x537DCC]`, which the arm sets from the child's `[+0xD2]`
 * just before it lays the two (0x48AA87): this is the one in Init's 0x4210, a
 * swamp death's; a smoke jet's child carries the row's colour instead
 * (`Streamer.trail`).
 */
export const STREAMER_TRAIL: MoteKind = {
  type: 0x1e,
  size: 4,
  growth: 4,
  ageStep: 7,
  jitter: 0x28,
  gravity: 0,
  colour: GREY_4210,
  brightness: 12
}

/** A child's particle slots: id 2's count in the particle table, 30
 * (`effects/system.md`). A spawn past them is refused (0x48A920). */
export const STREAMER_SLOTS = 30

/** The trail is laid while particle 0's age is under 90 (0x48A9D8). */
export const TRAIL_UNTIL = 0x5a

/**
 * The loop's floor: a particle whose exe y falls under −5000 (0xEC78, a signed
 * compare) has its age set to 100 and is gone (0x48A75A..0x48A762). An absolute
 * height, so in game space (Y-down) it is a y past this.
 */
export const STREAMER_FLOOR = -fromExeY(-5000)

/** One id-0x02 child in flight. */
export interface Streamer {
  /** The thirty slots, in the exe's order: a dead slot is null. */
  slots: (Mote | null)[]
  /** Particle 0, the first of the head, whose age keeps the trail going. Held
   * even once it has gone: its age is what the arm keeps reading. */
  lead: Mote
  /** The child's own position `[+0xA8]`: where its head stood after the step
   * before. */
  at: Point
  /** What the arm lays behind the head: type 0x1E in the child's colour
   * `[+0xD2]`, which the arm copies into the global `[0x537DCC]` the type's
   * setter reads (0x48AA87, setter 0x487043). Init's 0x4210 for a swamp death's
   * child (`STREAMER_TRAIL`); a smoke jet's spawner writes the row's own over it
   * (lib/game/smokeJets.ts). */
  trail: MoteKind
}

/** `rand() % n` the way `0x487290` takes it (`effects/streamers.md`, § The
 * random stream). */
const roll = (random: Random, n: number): number => Math.floor(random() * n)

/** A particle of `kind` standing at `at` with no speed. */
const still = (kind: MoteKind, at: Point): Mote => ({ x: at.x, y: at.y, z: at.z, dx: 0, dy: 0, dz: 0, age: 0, kind })

/** Put a particle in the first dead slot, or refuse it at the cap (0x48A890,
 * 0x48A920). */
export const layParticle = (one: Streamer, mote: Mote): void => {
  const free = one.slots.indexOf(null)
  if (free >= 0) one.slots[free] = mote
}

/** One child's Init (0x4882BC): its launch rolled x, up, z, and the head's three
 * particles on it at `at`. Up is negative here, the remake being Y-down. Every
 * id-2 child is built through it, a smoke jet's too (0x48C49C,
 * `effects/streamers.md` § Who makes them). */
export const throwStreamer = (at: Point, random: Random): Streamer => {
  const dx = roll(random, STREAMER_SIDEWAYS) - STREAMER_SIDEWAYS_OFF
  const up = roll(random, STREAMER_UP) + STREAMER_UP_LEAST
  const dz = roll(random, STREAMER_SIDEWAYS) - STREAMER_SIDEWAYS_OFF
  const slots: (Mote | null)[] = Array.from({ length: STREAMER_SLOTS }, () => null)
  for (let n = 0; n < STREAMER_HEADS; n++) {
    slots[n] = { ...still(STREAMER_HEAD, at), dx, dy: -fromExeY(up), dz }
  }
  const lead = slots[0]
  if (lead === null) throw new Error('streamers: the head was not laid')
  return { slots, lead, at: { ...at }, trail: STREAMER_TRAIL }
}

/**
 * Effect 0x03's Init (0x48831D): the count, then each child in turn, each
 * rolling its own launch — the order the exe draws them in.
 */
export function throwStreamers(at: Point, random: Random): Streamer[] {
  const count = roll(random, STREAMERS_SPREAD) + STREAMERS_FEWEST
  return Array.from({ length: count }, () => throwStreamer(at, random))
}

/**
 * One exe frame of a child, in `Effect::Update`'s order: the arm first
 * (0x48A68F), then the particle pass (0x48A694).
 *
 * The arm, while particle 0 is younger than 90: the child moves to where
 * particle 0 is, and lays one trail puff halfway back to where it stood and one
 * where it is now, both with no speed (0x48A9E3..0x48AAAF). So on the first
 * step both land on the point it was thrown from.
 *
 * The pass, slot by slot: the setter particle's step (lib/game/motes.ts), the
 * floor, and a particle at age 100 is gone (0x48A6AB..0x48A7B6).
 */
export function advanceStreamer(one: Streamer, random: Random): void {
  if (one.lead.age < TRAIL_UNTIL) {
    const was = one.at
    const now = { x: one.lead.x, y: one.lead.y, z: one.lead.z }
    one.at = now
    layParticle(one, still(one.trail, { x: (was.x + now.x) / 2, y: (was.y + now.y) / 2, z: (was.z + now.z) / 2 }))
    layParticle(one, still(one.trail, now))
  }
  for (let i = 0; i < one.slots.length; i++) {
    const mote = one.slots[i]
    if (mote === null) continue
    stepMote(mote, random)
    if (mote.y > STREAMER_FLOOR) mote.age = Math.max(mote.age, MOTE_DEAD)
    if (moteSpent(mote)) one.slots[i] = null
  }
}

/** Whether every slot is dead: the child is finished (0x48A796 → 0x48CC80). */
export const streamerSpent = (one: Streamer): boolean => one.slots.every((mote) => mote === null)

/** Its live particles, in slot order — what a renderer draws. */
export const streamerMotes = (one: Streamer): Mote[] => one.slots.filter((mote): mote is Mote => mote !== null)
