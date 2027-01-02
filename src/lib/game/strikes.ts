// The acting pig's hand-to-hand swing, resolved.
//
// `melee.ts` is one weapon's reach and one swing's timeline; this is the swing
// happening — the blade sampled off the hand, everyone it sweeps over, the
// damage, the once-per-swing guard and the round it spends. It lived in
// `three/swing.ts`, which held a `Set<Soldier>` and played clips directly, so
// a blow could not land without meshes to land on.
//
// Nothing here draws or makes a noise. The clip a swing puts on, the rings it
// throws and the number that floats off a hit are ANNOUNCED (`StrikeEvents`).
//
// Game space (Y-down) throughout.

import { fromExeSpeed } from './ballistics'
import { flingVelocity } from './tumble'
import type { Velocity } from './tumble'
import { STRIKE_FRAMES, advanceSwing, beginSwing, caught, meleeOf, strikeGap, strikeOffsets } from './melee'
import type { StrikeGap, SwingState } from './melee'
import { amountOf, spend } from './inventory'
import { hurtPig, isDead } from './health'
import { exert } from './exertion'
import { PieceHit, takeDamage } from './pieceDamage'
import { originY } from './body'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import { HAND_BONE } from './pose'
import type { ClipFrame, Point, Pose } from './pose'
import { reached } from './targets'
import type { Target } from './targets'
import type { Pig } from './game'
import type { Emit } from './events'
import { HitBy } from './face/hit'
import type { BlastCamera } from './blastCamera'
import type { Revival } from './revival'

/**
 * What the last strike actually measured — the ONE thing a miss cannot be
 * diagnosed without. The blade is three points off a bone that is halfway
 * through an animation, so "it did not hit" has four separate ways of being
 * true and no way to tell them apart by eye.
 */
export interface StrikeReport {
  /** The blade's sample points, game space: tip, middle, hand. */
  blade: Point[]
  attacker: { name: string; x: number; z: number; heading: number }
  /** Every other pig, whether or not it was caught. */
  candidates: {
    name: string
    /** Nearest approach per axis, against STRIKE_SPREAD / STRIKE_RISE. */
    gap: StrikeGap
    /** How far round the target stands, in degrees — against 67.5. */
    degrees: number
    hit: boolean
  }[]
  /** Every dummy still standing, measured the same way. Empty anywhere but
   * the training ground, where alone the blade's scenery pass runs
   * (0x4762E0). */
  dummies: { id: number; gap: StrikeGap; hit: boolean }[]
}

/** What a blade takes off a dummy, in points: 0x500 in 128ths, ten, whatever
 * the weapon (0x47671A..0x476723; `damage/dummy.md` § What reaches it). */
const BLADE_ON_SCENERY = 0x500 / 128

export interface StrikeWorld {
  /** Everyone a blade can catch, the attacker included — it is skipped by
   * identity. */
  pigs: () => Pig[]
  /** The map's dummies — the SAME array the bullets and the blast splice from
   * (lib/game/targets.ts). */
  targets: Target[]
  /** Whether the map SCRIPT has put this one on the ground yet: the exe's own
   * strike tests `[obj+0x30]`, the placed flag, before it will hit one
   * (0x476319). */
  present: (id: number) => boolean
  /** Whether this is the training ground, the exe's flag `[0x5207A8]`, which
   * only CAMP sets (0x41A63D; lib/game/tutorial.ts `isTrainingGround`). A PIG
   * cannot be killed there — the exe floors it at one point
   * (lib/game/health.ts) — and it is the one map where a blade strikes a
   * dummy at all (0x4762E0). A dummy has no mercy: 0x48d990 has no training
   * test in it. */
  training: boolean
  /** Where the blade is (lib/game/pose.ts). */
  pose: Pose
  /** How long each clip runs — indexed as the exe indexes them
   * (lib/game/locomotion.ts, ANIM). */
  clips: ClipTiming[]
  /**
   * Throw a struck pig — the same seam the blast's own toss goes through
   * (lib/game/battle.ts), and the thrower builds the velocity: the melee's
   * is the exe's own 45° along the bearing (`flingVelocity`). OPTIONAL for
   * the same reason `BlastWorld.fling` is: a spec about damage alone needs
   * no bodies to move.
   */
  fling?: (pig: Pig, velocity: Velocity, ejected?: boolean) => void
  /** Get a dead pig up for the throw (lib/game/revival.ts). OPTIONAL as `fling`
   * is, which it goes with. */
  revive?: Revival['revive']
  /** The follow camera, which a hit puts on the pig struck
   * (lib/game/blastCamera.ts). OPTIONAL: a spec about the blow has no view. */
  camera?: Pick<BlastCamera, 'open' | 'follow'>
}

export interface Strikes {
  /**
   * Swing what the pig is holding. Refused — and says so — when it holds
   * nothing that swings or is already mid-swing, which is the exe's own fire
   * gate (0x467a10 returns false on both).
   */
  begin(pig: Pig): boolean
  /** Whether a swing is under way at all, wind-up included. The pig cannot be
   * WALKED for any of it (0x46afd5 refuses on both flags). */
  running(): boolean
  /** Whether the clip itself is playing. The pig cannot be TURNED during it
   * (0x46af43), and it owns the animation while it lasts. */
  swinging(): boolean
  /** One frame of it, for the pig doing the swinging. */
  update(delta: number, actor: Pig): void
  /** What the last strike measured, or null before there has been one. */
  lastStrike(): StrikeReport | null
  /** The pig swinging was hurt, for any amount but none: a swing still in its
   * wind-up, or waiting for the pig's shout after it, never starts
   * (`Attack.hurt`, lib/game/attack.ts). One that has goes on: its blows are the
   * clip's own events. */
  hurt(): void
  /** The pig swinging was thrown: the flight's clip took the swing's place
   * (0x470CF5), and no blow still to come does. */
  thrown(actor: Pig): void
  /** Whether the pig is still saying a line, which the swing waits out
   * (0x46DBD6, lib/game/melee.ts `advanceSwing`). */
  setSpeaking(saying: boolean): void
  /** Forget any swing — a new turn, or a warp. */
  reset(): void
}

export function createStrikes(world: StrikeWorld, emit: Emit): Strikes {
  let state: SwingState | null = null
  /** Whether the pig is still saying its line, as of this frame. */
  let speaking = false
  /** Who this swing has already caught: the exe sets `[pig+0x1b0]` on a
   * struck pig and clears it on every pig at the last strike (event id 70),
   * so one swing lands on a body once however many frames it sweeps over it. */
  let already = new Set<Pig>()
  /** The last strike's measurements, for `pow.debug.strike()`. */
  let report: StrikeReport | null = null
  const standing = world.targets

  /** The three points the blade is sampled at, in game space, `on` the frame this
   * strike is measured by. */
  const points = (attacker: Pig, skill: number, on: ClipFrame): Point[] => {
    const weapon = meleeOf(skill)
    if (!weapon) return []
    // The bone carries the whole of it: where the pig stands, which way it
    // faces, and what that frame of the swing has done to its arm. The aim
    // angle is NOT in it, and that is the exe's behaviour, not a gap
    // (lib/game/melee.ts).
    const blade: Point[] = []
    for (const offset of strikeOffsets(weapon)) {
      const at = world.pose.boneToWorld(attacker, HAND_BONE, offset, on)
      if (at) blade.push(at)
    }
    return blade
  }

  /** Resolve the blade against everyone standing about, once. */
  const strike = (attacker: Pig, skill: number, on: ClipFrame): void => {
    const weapon = meleeOf(skill)
    if (!weapon) return
    const blade = points(attacker, skill, on)
    const from = { x: attacker.position.x, z: attacker.position.z, heading: attacker.heading }
    report = { blade, attacker: { name: attacker.name, ...from }, candidates: [], dummies: [] }
    for (const target of world.pigs()) {
      if (target === attacker) continue
      // A pig's body sits at the model's origin — the hip — which is exactly
      // the position the exe compares (lib/game/body.ts).
      const body = {
        x: target.position.x,
        y: originY(target.position.y, target.body),
        z: target.position.z
      }
      const gap = strikeGap(blade, from, body)
      // A DISGUISED pig turns the blade away whole: the exe diverts the
      // strike to a KNOCK ON WOOD — FT_WOOD, no damage, no throw — and it is
      // NOT a reveal: only damage or a knockdown sheds the disguise, and a
      // parried knock is neither (0x4760F1, `weapons/espionage.md` in the
      // disasm repo).
      if (target.hidden) {
        if (caught(gap) && !already.has(target)) {
          already.add(target)
          emit({ kind: 'struckWood', at: body, pig: target.id })
        }
        report.candidates.push({
          name: target.name,
          gap,
          degrees: (gap.off * 180) / Math.PI,
          hit: false
        })
        continue
      }
      // Not one this swing has caught already, `[pig+0x1b0]`, nor one whose body
      // is gone, state 8 (0x475C05). A DEAD one is struck like the living, lying
      // (6) or with its dying clip on (7): the skip list is states 8, 1, 4 and 3
      // (0x475C05..0x475C29, `damage/blade-on-corpse.md`).
      const hit = caught(gap) && !already.has(target) && !target.gone
      report.candidates.push({ name: target.name, gap, degrees: (gap.off * 180) / Math.PI, hit })
      if (!hit) continue
      already.add(target)
      // The follow camera takes it, unless it is up already (0x4760A2..0x4760BB).
      if (world.camera !== undefined && !world.camera.open()) world.camera.follow(target)
      // `TakeDamage` refuses the dead before anything else, the number included
      // (0x467AC9..0x467AE4); the squeal is the blade's own arm's (0x476097).
      const corpse = isDead(target)
      const outcome = corpse ? null : hurtPig(target, weapon.damage, world.training, emit)
      if (corpse) emit({ kind: 'squealed', at: body, pig: target.id, blade: true })
      else emit({ kind: 'damaged', at: body, amount: weapon.damage, pig: target.id, blow: true, blade: true })
      // …and it WINDS the body by the weapon's knockback, 75 to 200, added
      // right after `HitByHandToHand`'s `TakeDamage` (0x478621..0x478631;
      // lib/game/exertion.ts).
      exert(target, weapon.knockback)
      // The exe throws the weapon's own effect on every body it catches
      // (0x476187, inside the same loop). WHERE exactly is not pinned — it
      // spawns off a point 0x44e8e0 writes into a stack local, which has not
      // been read — so this puts it on the body, which is where the damage
      // number goes too.
      emit({ kind: 'struck', skill, at: body, pig: target.id })
      // …AND IT THROWS THE BODY. Play: a bayonet moved nothing at all.
      //
      // The exe's melee arm ends on two calls the blast's does not have:
      // `0x4a9100(knockback, 0x200, bearing, 0)` at 0x4786c1, which SETS the
      // velocity — the blast's own toss is not in the exe's damage arm at all
      // and is the physics contact instead (lib/game/blast.ts) — and then
      // 0x470c70, which puts the pig in movement state 5 and calls for clip 38
      // (0x470cf5). So the body flies rather than bounces, and is not driven
      // or turned until it lands. `ejected` is that clip.
      //
      // The bearing is the ATTACKER'S line to the body, which is the same
      // local the 67.5° cone test measures the swing by, so a pig is pushed
      // straight away from whoever hit it — and the same convention the blast
      // uses, atan2 on the difference with the target's own heading as the
      // fallback for a body standing exactly on the point.
      const dx = body.x - from.x
      const dz = body.z - from.z
      const away = Math.hypot(dx, dz) < 1 ? target.heading : Math.atan2(dx, dz)
      // …and a dead one gets up by it: `HitByHandToHand` tests no state
      // (0x4785C0), and the throw writes state 5 over a 6 or a 7 (0x470C88).
      if (corpse) world.revive?.(target)
      world.fling?.(target, flingVelocity(fromExeSpeed(weapon.knockback), away), true)
      // …and the routine's tail sets the face: shut eyes, a yelp's mouth
      // (0x4786D1, 0x4786E9; lib/game/face/hit.ts).
      emit({ kind: 'hit', pig: target.id, by: HitBy.HandToHand })
      if (outcome === 'gibbed') emit({ kind: 'killed', pig: target.id, by: attacker.id, gibbed: true })
    }

    // …and the dummies, through the identical test. The exe runs it as a
    // second pass over its own scenery after the pigs (0x4762e0), and gives
    // the target the same impact noise — but ON THE TRAINING GROUND ALONE:
    // the pass returns at once unless the training flag `[0x5207A8]` is set
    // (0x4762E0..0x4762E7), which only CAMP sets (0x41A63D). So on ARTGUN, the
    // one other map with dummies, a blade does not touch them
    // (`damage/dummy.md` § What reaches it).
    if (!world.training) return
    for (let i = standing.length - 1; i >= 0; i--) {
      const dummy = standing[i]
      if (!world.present(dummy.id)) continue
      // …and only the dummies' own kinds, 0x43, 0x44, 0x45 and 0x4B
      // (0x4762FB..0x476313): a tree, a wall or a dead pig's boots (kind 1,
      // `damage/remains.md`, 0x48D070) the blade passes through.
      if (!dummy.bladed) continue
      report.dummies.push({
        id: dummy.id,
        gap: strikeGap(blade, from, dummy),
        hit: reached(blade, from, dummy)
      })
      if (!reached(blade, from, dummy)) continue
      // Through the breakable's own TakeDamage (lib/game/pieceDamage.ts), for
      // TEN points whatever the blade — the pass hands 0x500 (0x47671A..
      // 0x476723) and never reads the weapon's own damage. A dummy's one
      // point goes to anything at all (lib/game/targets.ts), and a fixed piece
      // refuses the blow before its number is made (0x48D999).
      const hit = takeDamage(dummy, BLADE_ON_SCENERY)
      if (hit !== PieceHit.Refused) {
        // …and the number floats: TakeDamage prints a hit of a point or more
        // over every kind 0x43..0x4B (0x48D9B6, 0x48D9C2..0x48D9D4), which
        // takes in every kind this pass answers. `structure` is the flag the
        // engine floats a scenery number by (lib/game/engine.ts).
        emit({ kind: 'damaged', at: dummy, amount: BLADE_ON_SCENERY, structure: true, metal: dummy.metal })
      }
      // …and the weapon's impact sound (0x476713), with none of its rings.
      emit({ kind: 'struck', skill, at: dummy })
      if (hit === PieceHit.Broke) {
        standing.splice(i, 1)
        emit({ kind: 'broke', target: dummy.id, at: { x: dummy.x, y: dummy.y, z: dummy.z }, bog: dummy.bog })
      }
    }
  }

  /** The swing is over. The last bayonet puts the rifle away: the exe calls
   * `ReadyWeapon(0)` where the rounds in hand have run out (0x46e404). */
  const over = (actor: Pig, skill: number): void => {
    state = null
    if (amountOf(actor.carrying, skill) === 0) actor.holding = null
  }

  return {
    begin(pig) {
      if (state) return false
      const skill = pig.holding
      const weapon = meleeOf(skill)
      if (!weapon || skill === null) return false
      state = beginSwing(skill, clipSeconds(world.clips[weapon.clip]))
      return state !== null
    },
    running: () => state !== null,
    swinging: () => state !== null && state.started,
    lastStrike: () => report,
    hurt() {
      if (state !== null && !state.started) state = null
    },
    thrown(actor) {
      if (state !== null && state.started) over(actor, state.skill)
    },
    setSpeaking(saying) {
      speaking = saying
    },
    reset() {
      state = null
      speaking = false
      already = new Set()
    },
    update(delta, actor) {
      const swing = state
      if (!swing) return
      const { skill, clip } = swing
      let blow = swing.resolved
      for (const event of advanceSwing(swing, delta, speaking)) {
        if (event === 'start') {
          // `Pig::Attack` spends the round as the clip goes on, not when the
          // button went down (0x46975e) — and unlimited slots, which is the
          // whole training ground, never run down.
          spend(actor.carrying, skill)
          already = new Set()
          emit({ kind: 'clip', pig: actor.id, index: swing.clip, once: true })
        } else if (event === 'whoosh') {
          emit({ kind: 'whoosh' })
        } else if (event === 'strike') {
          strike(actor, skill, { clip, frame: STRIKE_FRAMES[clip][blow++] })
        } else if (event === 'release') {
          already = new Set()
        } else if (event === 'done') {
          over(actor, skill)
        }
      }
    }
  }
}
