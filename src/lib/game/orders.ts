// What a brain may ask for — the whole vocabulary of the machine's hands.
//
// An order is a WISH, not a write: the brain never touches the world. The
// actuator (lib/game/actuator.ts) works each order out through the same
// verbs the player's keys write — the same walk speed, the same turn rate,
// the same gauge-by-held-time — so the machine physically cannot do anything
// a player could not (docs/ai.md). Orders are macro-sized on purpose: "walk
// THERE", not "stick forward this frame", so a brain reads as tactics and
// the frame-by-frame steering stays the actuator's business.

// There is no "wait" and no "begin" here on purpose: pacing is THEATRE, not
// thought. The seat itself reads the GET READY card out and mulls between
// decisions (lib/game/battle.ts, AI_START_SECONDS / AI_MULL_SECONDS) — a
// brain only ever says what it WANTS.

import type { BUILDING_DOOR, VEHICLE_DOOR } from './boardArm'
import type { ExeFault } from './exeFault'
import type { FireAim } from './fireStep'
import type { Pig } from './game'
import type { Building } from './indoors'
import type { Slot } from './inventory'
import type { MountClass } from './mounts'
import { SKILL } from './skills'
import type { TurnBit } from './stepBack'
import type { TargetPoint } from './targetingArm'

/** The two door requests (lib/game/boardArm.ts). */
export type DoorSkill = typeof BUILDING_DOOR | typeof VEHICLE_DOOR

/**
 * **The door a computer walk watches for**: the arms of kinds 0x80 and 0x200
 * test the pig's door scan before the walk on every exe frame
 * (0x445065..0x445070, 0x445200..0x44520B), so the walk ends the frame the scan
 * names the mount, and the arm asks for the door from there.
 */
export interface DoorWatch {
  mount: MountClass
  id: Building['id']
}

/** One wish. The actuator carries it out over as many steps as it takes. */
export type Order =
  /** Take a skill in hand (or put it away with null) — what the player's
   * skill menu writes. */
  | { kind: 'hold'; skill: number | null }
  /**
   * Walk to a point, steering with the tank controls on the way. Finishes
   * `blocked` when the legs stop making progress — a wall, a pig, a wedge.
   *
   * `within` is the ZONE that counts as arrival, and it is the caller's to
   * set because only the caller knows how exactly the pig has to stand:
   * `[play]`, 2026-08-25 — "может сделать так, чтобы он бежал не в точку, а в
   * зону? чем точнее надо встать, тем меньше зона." A route CORNER is a
   * waypoint and wants a generous one; a crate has to be walked over and
   * wants a tight one. The zone is not only the arrival test — the hands
   * steer by it too (lib/game/actuator.ts): whether a bend can be taken on
   * the move is the question of whether the arc ENDS inside the zone.
   */
  | { kind: 'walkTo'; x: number; z: number; within?: number }
  /**
   * **The computer's own walk** (lib/game/computerWalk.ts): the waypoints its
   * path search found, start first, walked the exe's way — turned on the spot
   * when far off, slowed over the last `step` before each waypoint, given up
   * after five frames without headway. `radius` is how near a waypoint counts
   * (`ai/walk.md` § The walk: 0x444920). Always finishes `done`: the walk
   * answers "there" wherever it stopped. `frames` is how many exe frames the
   * arm calls the walk for: null to its end, as every arm that walks does but
   * one; the heavy family's second try calls it once (lib/game/heavyFamily.ts,
   * 0x445D28), and the hands stop when that frame is spent.
   */
  | {
      kind: 'walkPath'
      points: { x: number; z: number }[]
      radius: number
      step: number
      door: DoorWatch | null
      frames: number | null
    }
  /**
   * **Ask for a door**: 61 BUILDING INOUT or 60 VEHICLE INOUT, the request the
   * computer's arms of kinds 0x80 and 0x200 answer with no walk and no FIRE
   * (`ai/executor-arms.md` § The arms, 0x445072, 0x445222; lib/game/boardArm.ts)
   * — the same door the player's key opens (lib/game/battle/doors.ts). Done at
   * once; the door's clip is the battle's.
   */
  | { kind: 'door'; skill: DoorSkill }
  /**
   * **`Pig::MakeForShore` on the acting pig**, the call the arm of a mine or a
   * charge makes from a swimming clip instead of an input word
   * (`ai/executor-arms.md` § The arms, 0x446300; lib/game/chargeArm.ts): the
   * pig's own walk to the nearest dry tile, state 2, which no key drives
   * (lib/game/walkHome.ts, `makeForShore`). Done at once, no key pressed: the
   * walk steps the pig every frame of every mode, and the turn's own driving,
   * given no keys, follows it (lib/game/battle/driving.ts).
   */
  | { kind: 'shore' }
  /**
   * **One exe frame of the computer's step back** (lib/game/stepBack.ts): the
   * BACK key held, with the LEFT key (−1) or the RIGHT key (+1) or neither,
   * the input word the exe's arm answers for that frame (0x44A9E0). Done when
   * the frame is spent; the keys stay down until the next order takes the
   * hands, which for a brain in this process is the next step.
   */
  | { kind: 'stepBack'; turn: -1 | 0 | 1 }
  /**
   * **One exe frame of the walk keys**, the word an arm answers for that
   * frame: `walk` +1 FORWARD, −1 BACK; `turn` −1 the turn 4, LEFT, +1 the
   * turn 8, RIGHT; all 0 for no input. The computer's jetpack answers it in
   * flight and under the canopy, whose drift the keys are
   * (lib/game/jetpackArm.ts, lib/game/canopySteer.ts). Done when the frame is
   * spent.
   */
  | { kind: 'keys'; walk: -1 | 0 | 1; turn: -1 | 0 | 1 }
  /**
   * **Turn on the spot to face `at`** (lib/game/faceStep.ts, 0x448860): once
   * an exe frame the turn key the shorter way round while the pig's yaw is
   * more than 0x20 off the bearing to the point, ramped as a held key. Done
   * once it faces. `mount` is what the pig sits in, null on foot: in a
   * vehicle the key turns the hull, at half of it (lib/game/drive.ts).
   */
  | { kind: 'face'; at: { x: number; z: number }; mount: MountClass | null }
  /**
   * **The computer's fire** (lib/game/fireStep.ts; `ai/fire.md`): once an exe
   * frame the input word of 0x448A60 for this aim — the turn keys onto the
   * bearing, the weapon taken facing, the second's wait when `wait`, the aim
   * keys onto the pitch, an unaimed weapon's step back while it is under 300
   * from `target`, then FIRE, held until the gauge is within 79 of the charge
   * for an aimed weapon. Done when the shot is away or let go; ended with the
   * fire's own answer for the arm when the mount will not turn, the step back
   * re-thinks, or the pig is out past 300 and aims again
   * (lib/game/actuator.ts, `FireEnd`); never done while the bearing or the
   * pitch is out of reach, which the turn's clock ends.
   *
   * `target` is the controller's target `[ai+0x3C4]` as the brain sees it,
   * null with none; `coin` the step back's turn bit `[ai+0x504]`
   * (lib/game/stepBack.ts), tossed when the step back can be reached, else
   * null.
   */
  | {
      kind: 'shoot'
      aim: FireAim
      wait: boolean
      target: { x: number; y: number; z: number } | null
      coin: TurnBit | null
    }
  /**
   * **The computer works the targeting view** (lib/game/targetingArm.ts;
   * `ai/targeting-arm.md`) with 34, 57, 58 or 59: the weapon taken, the view
   * slid onto `point`, the strike's bearing turned, a second's wait and the
   * press; for 34, then, the launcher raised and the gauge let go. Done once
   * the strike is called, or 34's gauge is let go. `fresh` is whether a think's
   * reset came since the last one, which clears the arm's stamp and its press;
   * an order taken up again without one goes on from where it was.
   */
  | { kind: 'target'; skill: Slot['skill']; point: TargetPoint; fresh: boolean }
  /** Press fire and let go: a SKIP TURN, a blow, a laid charge, a
   * hand-detonation — none of them charges a gauge. Firing SKIP TURN is the
   * pass, and firing over a grenade ALREADY IN THE AIR is the
   * hand-detonator — both the player's own roads (lib/game/battle.ts). */
  | { kind: 'fire' }
  /** Nothing THIS beat — the brain is watching something develop (a thrown
   * grenade rolling home) and wants asking again after the seat's mull.
   * Tactical, not theatre: the wait has a subject. */
  | { kind: 'watch' }
  /** **No wish at all: the exe faults here and the program ends**
   * (lib/game/exeFault.ts). The seat takes it and the hands never do
   * (lib/game/battle/machine.ts). */
  | { kind: 'exeFault'; fault: ExeFault }

/** The computer's own walk (lib/game/walkOrder.ts). */
export type WalkPathOrder = Extract<Order, { kind: 'walkPath' }>

/** The next order of a PASS: SKIP TURN taken in hand, then fired like any
 * skill — the one road through `endTurnBeat` (lib/game/battle/firing.ts). */
export const passOrder = (holding: Pig['holding']): Order =>
  holding === SKILL.SKIP_TURN ? { kind: 'fire' } : { kind: 'hold', skill: SKILL.SKIP_TURN }
