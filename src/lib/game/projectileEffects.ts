// WHAT HANGS ON EACH PROJECTILE: who makes the fuse 0x1D, the droplet's flame 0x23, the
// jetpack's exhaust 0x21 and 0x22 and the trails 0x14..0x17 and 0x1B, when, and what ends
// them. What one of them lays is lib/game/hungEffect.ts's.
//
// `[exe]` Three places make one (the disasm repo):
//
// - the projectile's CONSTRUCTOR, last thing it does (0x4323F3,
//   `weapons/fire/constructor-other-switch.md`, `effects/fuse.md` § The spawn): the
//   fuse on kinds 52 and 53, the flame on 21 and 22, 0x15 on the grenade family, and the
//   exhaust on 47, 0x21 and, out of its own Init (0x488D58), 0x22. A destructor's children get theirs the same way, the mine shell's 0x14 as it makes
//   each (0x434A99, 0x434BBD);
// - the projectile's UPDATE, once, on its second counted frame (0x43674D; the map is
//   lib/game/trailMap.ts, the frame and the place lib/game/trailHang.ts);
// - the jetpack's LET-GO, 0x14 on the pack (0x435E1B).
//
// And four END one: the FIRST effect of the chain whose parent the projectile is, in the
// order they were made, gets `[+0x31]` (0x48CC80), and goes with every puff it has after
// its next update.
//
// - WATER, on every kind it douses (0x437E0B..0x437E29);
// - the LET-GO, before it hangs the trail (0x435DF8..0x435E16): the jet 0x21, whose
//   smoke 0x22 stays on the pack. So the water finishes 0x21 on a ridden pack, 0x22
//   on one let go, and never the trail 0x14 (`weapons/jetpack-doused.md`);
// - the LANDING of kinds 38..41, on the ground (0x437F82..0x437FA0) or on a body
//   (0x43850A..0x438530). A laid charge's arm goes past that (0x437FA5): its fuse
//   burns on as it lies there.
//
// Otherwise the effect outlives its projectile: it finds no parent and what is up ages
// out (lib/game/hungEffect.ts).
//
// The WALK. The effect stands in the exe's one list behind its projectile, so it is
// updated after it each frame, off where the projectile then is. Here a projectile's
// frames end on steps of its own, so what hangs on it takes its updates on them
// (`HungEffect.due`). One the constructor made has its first with the projectile's
// first. One the projectile's own update made has it in that very frame when anything
// stands behind the projectile, whose next was saved before the update (0x4A896B,
// `effects/child-first-update.md`), and otherwise a frame later: the walk ended with
// the projectile. What is behind one here is every projectile and every effect made
// after it.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { drawsNothing } from './droplet'
import { FLAME_CAPACITY, beginDropletFlame } from './dropletFlame'
import type { Berth, Effect } from './effects'
import { TRAIL_1B, flameDirection, hangFlameTrail } from './flameTrail'
import { beginFuse, fuseSeat } from './fuse'
import type { HungArt, HungEffect, Seat } from './hungEffect'
import { JETPACK_KIND } from './jetpack'
import { ExhaustId, exhaustAt, exhaustRoom, hangExhaust } from './packSmoke'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'
import { TrailId, hangTrail, trailEffect } from './trail'
import type { TrailEffect } from './trail'
import { TRAIL_BIRTH_AGE, exeDirection, hangPoint } from './trailHang'
import type { ExeDirection } from './trailHang'
import { PACK_TRAIL } from './trailMap'
import type { TrailHang } from './trailMap'
import type { ProjectileKind } from './waterContact'

/** One projectile, as its last frame's end left it. */
export interface Carrier {
  /** What it is across steps: the same object, or a kind's one slot. */
  key: object | string
  kind: ProjectileKind
  /** The trail it lays, or null for none (lib/game/trailMap.ts). */
  trail: TrailHang | null
  /** Its body's centre. */
  at: Point
  /** A distance a frame. */
  velocity: Point
  /** How many frames it has ended since it was made. */
  frames: number
  /** Its row's `+0x14`: how many frames it stays in state 0, which count no age. */
  arming: number
  /** Doused, and going down. */
  sinking: boolean
}

export interface ProjectileEffects {
  /** A projectile was made: what its constructor hangs on it is hung. */
  made(carrier: Carrier): void
  /** A pig let go of the pack, which now stands and moves so. */
  letGo(pack: Carrier): void
  /** It came down on the ground or on a body. */
  landed(carrier: Carrier): void
  /** Whether anything stands behind it in the list, so that what its update makes now
   * takes its own first in the same step (0x4A896B): a canister's cloud. */
  behind(key: Carrier['key']): boolean
  /** Every projectile there is, after all of them have had this step. Before the
   * effects are walked. */
  update(carriers: readonly Carrier[]): void
}

/** The part of the battle's list this needs (lib/game/effectField.ts). */
export interface HungField {
  hang(room: ParticleArray['room'], art: (berth: Berth) => HungArt, seat: Seat): HungEffect | null
  all(): readonly Effect[]
}

/** The kinds the constructor lights a fuse on (0x432414). */
export const FUSED_KINDS: ReadonlySet<ProjectileKind> = new Set([52, 53])

/** The kinds whose landing finishes what hangs on them (0x437F82, 0x43850A). */
export const LANDING_FINISHES: ReadonlySet<ProjectileKind> = new Set([38, 39, 40, 41])

/**
 * The age `[proj+0xA4]` of one that has ended `frames`: counted in states 2, 4 and 5
 * alone (0x436727..0x436747), and before the state machine runs. A row that arms holds
 * its projectile in state 0 until the state's timer is PAST the row's count (0x436961),
 * one frame more than that, and the count starts the frame after.
 */
const ageOf = ({ frames, arming }: Pick<Carrier, 'frames' | 'arming'>): number =>
  arming === 0 ? frames : frames - arming - 1

/** One to be made: how many particles it asks for, and the building of it. */
interface Hanging {
  room: ParticleArray['room']
  art: (berth: Berth) => HungArt
}

/** One effect on a projectile's chain. */
interface Link {
  hung: HungEffect
  /** Where it stands for a projectile at `at`. */
  seat: (at: Point) => Point
}

interface Followed {
  key: Carrier['key']
  /** What the update's map has still to hang on it. */
  due: TrailHang | null
  /** Its chain: what hangs on it and is still in the list, in the order it was made. */
  chain: Link[]
  /** The frames it had ended when last seen. */
  frames: number
  /** The way it was sent: the flame's trail lies along it (`flameDirection`), and the
   * pack's exhaust stands off it (`exhaustAt`). */
  launch: Point
  was: Point
  /** The way it moved over the last frame it moved, its matrix's +y. */
  heading: ExeDirection | null
  /** The effects that were in the list when it was made: they stand before it. */
  before: ReadonlySet<Effect>
  /** Whether the water has put it out, which finishes one effect and once. */
  doused: boolean
}

export function createProjectileEffects(field: HungField, random: Random): ProjectileEffects {
  /** In the order they were made. */
  const followed = new Map<Carrier['key'], Followed>()

  const standsBefore = (one: Followed): boolean => {
    let past = false
    for (const other of followed.values()) {
      if (past) return true
      past = other === one
    }
    return field.all().some((effect) => !one.before.has(effect))
  }

  const seatOf = ({ seat }: Pick<Link, 'seat'>, { at, velocity }: Carrier): Seat => ({ at: seat(at), velocity: { ...velocity } })

  /** An effect made on `one`: into the battle's list, and at its chain's end
   * (0x487CEF..0x487D0D). Null when the pool had no slot for it. */
  const link = (one: Followed, carrier: Carrier, { room, art }: Hanging, seat: Link['seat']): HungEffect | null => {
    const hung = field.hang(room, art, seatOf({ seat }, carrier))
    if (hung !== null) one.chain.push({ hung, seat })
    return hung
  }

  /** What hangs on it now: one that has ended, or been destroyed for its slot, is off. */
  const chainOf = (one: Followed): Link[] => {
    one.chain = one.chain.filter(({ hung }) => !hung.gone)
    return one.chain
  }

  /** A trail made on `one`. Its first position is taken unturned
   * (lib/game/trailHang.ts); its first update puts it where it belongs. */
  const hangOn = (one: Followed, carrier: Carrier, hang: TrailHang): HungEffect | null => {
    const first = hangPoint(carrier.at, hang.behind, null)
    const flame: Hanging = {
      room: TRAIL_1B.cap,
      art: ({ particles }) => ({ flameTrail: hangFlameTrail(first, flameDirection(one.launch), random, particles) })
    }
    const smoke = (effect: TrailEffect): Hanging => ({
      room: effect.room,
      art: ({ particles }) => ({ trail: hangTrail(effect, first, particles) })
    })
    const made = hang.effect === TrailId.Flame ? flame : smoke(trailEffect(hang.effect))
    one.due = null
    return link(one, carrier, made, (at) => hangPoint(at, hang.behind, one.heading))
  }

  /** The pack's exhaust: the jet, and the smoke its Init builds at the same offset. The
   * jet is kept by then, so the smoke is never given its slot (0x488CFD, 0x488D07), and
   * where there is no slot for the jet there is none for the smoke. */
  const hangExhausts = (one: Followed, carrier: Carrier): void => {
    const launched = Math.atan2(one.launch.x, one.launch.z)
    const seat = (at: Point): Point => exhaustAt(at, launched)
    for (const id of [ExhaustId.Jet, ExhaustId.Smoke]) {
      const art: Hanging['art'] = ({ particles }) => ({ exhaust: hangExhaust(id, seat(carrier.at), random, particles) })
      link(one, carrier, { room: exhaustRoom(id), art }, seat)
    }
  }

  const follow = (carrier: Carrier): Followed => {
    const { key, kind, trail: hang, at, velocity, frames } = carrier
    const one: Followed = {
      key,
      due: hang !== null && !hang.made ? hang : null,
      chain: [],
      frames,
      launch: { ...velocity },
      was: { ...at },
      heading: null,
      before: new Set(field.all()),
      doused: false
    }
    followed.set(key, one)
    const fuse: Hanging = {
      room: 1,
      art: ({ particles, records }) => ({ fuse: beginFuse(fuseSeat(at), random, particles, records) })
    }
    const flame: Hanging = {
      room: FLAME_CAPACITY,
      art: ({ particles }) => ({ flame: beginDropletFlame(at, random, particles) })
    }
    if (FUSED_KINDS.has(kind)) link(one, carrier, fuse, fuseSeat)
    else if (drawsNothing(kind)) link(one, carrier, flame, (where) => ({ ...where }))
    else if (kind === JETPACK_KIND) hangExhausts(one, carrier)
    else if (hang !== null && hang.made) hangOn(one, carrier, hang)
    return one
  }

  /** The first effect on its chain is finished: its next update is its last. One that is
   * already, and has not had that update, still stands first. `due` is whether that
   * update is this step's, for one finished in the frame its projectile is in. */
  const finishFirst = (one: Followed, due: boolean): void => {
    const [first] = chainOf(one)
    if (first === undefined) return
    const { hung } = first
    hung.finished = true
    if (due) hung.due = 1
  }

  /** The frame of the projectile's that has just ended is one for each effect on it: put
   * where it now is, and owed `ended` updates — a finished one only its last. */
  const carry = (one: Followed, now: Carrier, ended: number): void => {
    for (const { hung, seat } of chainOf(one)) {
      hung.seat = seatOf({ seat }, now)
      hung.due = hung.finished ? 1 : hung.due + ended
    }
  }

  /** What a projectile that is still there has done since it was last seen. */
  const step = (one: Followed, now: Carrier): void => {
    const ended = now.frames - one.frames
    one.frames = now.frames
    if (now.sinking && !one.doused) {
      one.doused = true
      finishFirst(one, true)
    }
    if (ended > 0) {
      one.heading = exeDirection(one.was, now.at) ?? one.heading
      one.was = { ...now.at }
      carry(one, now, ended)
    }
    // Its update goes no further than the sink (0x435F8E..0x43600C): no age, no map.
    if (now.sinking) return
    if (one.due !== null && ageOf(now) >= TRAIL_BIRTH_AGE) {
      const reached = standsBefore(one)
      const hung = hangOn(one, now, one.due)
      if (hung !== null && reached) hung.due = 1
    }
  }

  return {
    made: (carrier) => void follow(carrier),
    letGo(pack) {
      const one = followed.get(pack.key) ?? follow(pack)
      // The press comes ahead of the world's step (0x435B90 in the fire routine): the
      // update that ends the jet is the one of the pack's next frame.
      finishFirst(one, false)
      hangOn(one, pack, PACK_TRAIL)
    },
    landed(carrier) {
      const one = followed.get(carrier.key)
      if (!LANDING_FINISHES.has(carrier.kind) || one === undefined) return
      for (const { hung, seat } of chainOf(one)) hung.seat = seatOf({ seat }, carrier)
      finishFirst(one, true)
    },
    behind(key) {
      const one = followed.get(key)
      if (one !== undefined) return standsBefore(one)
      console.warn('projectileEffects: asked what stands behind a projectile it was never told of')
      return false
    },
    update(carriers) {
      for (const one of carriers) if (!followed.has(one.key)) follow(one)
      const now = new Map(carriers.map((one) => [one.key, one]))
      for (const one of followed.values()) {
        const carrier = now.get(one.key)
        if (carrier !== undefined) {
          step(one, carrier)
          continue
        }
        followed.delete(one.key)
        // Gone in this frame, and the parent is not found from it on (0x48A5FB) — but
        // one that landed was still there for the update that finishes its trail.
        for (const { hung } of chainOf(one)) {
          if (hung.finished && hung.due > 0) continue
          hung.seat = null
          hung.due = 1
        }
      }
    }
  }
}
