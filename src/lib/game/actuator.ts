// The machine's HANDS: one order in, the player's own inputs out, frame by
// frame, until the order is finished or stuck.
//
// The rig below is the honesty boundary. Everything the actuator may WRITE
// is an input the player's keys write — the walk/turn intent, the aim keys,
// the fire button, the skill in hand — and everything it may READ is what a
// player watching the screen knows about their own pig. It never moves a
// pig, never sets an angle, never fires a shot: it asks, and the battle's
// ordinary driving code answers under the ordinary speeds and clamps
// (docs/ai.md). If the world refuses — a wall, a clamp, a wedge — the order
// finishes `blocked` and it is the BRAIN's problem, exactly as it would be a
// player's.
//
// Deterministic like everything in lib/game: pure state stepped in the
// battle's own quanta, no wall clock, no chance at all.

import type { DoorSkill, DoorWatch, Order } from './orders'
import { TURN_SPEED } from './locomotion'
import { FRAME_SECONDS } from './ballistics'
import { startWalk, stepWalk } from './computerWalk'
import type { WalkState } from './computerWalk'
import { faceTurn } from './faceStep'
import { ROOM, fireStep, TURN_UNITS } from './fireStep'
import type { FireMemory } from './fireStep'
import { GAUGE_FULL } from './gauge'
import type { MapCells } from './mapCells'
import type { MountClass } from './mounts'
import { WALK_REQUEST } from './movement'
import { TurnBit, stepBack } from './stepBack'
import { exeDistance } from './targetPick'
import { exeBodyY } from './aiGround'
import type { HomingAim } from './homingAim'
import { HOMING_SKILL } from './targeting'
import { freshTargetingMemory, targetingStep } from './targetingArm'

/**
 * **The fire's own answers for the arm** (lib/game/fireStep.ts), which end a
 * `shoot` order for the brain to carry on:
 *
 * - `getOut`: the gun or the hull did not turn, and the get-out arm runs with
 *   the shot's record (0x448C72..0x448CA0);
 * - `rethink`: the step back found the pig's own tile water, a wall or a
 *   mine, and re-thinks with the blows (0x44A9F5..0x44AACC);
 * - `reaim`: out past 300 after stepping back (0x448E18..0x448E39), or the
 *   first frame out of the water after the swim to the shore
 *   (0x448AE4..0x448AFF): the aimed flag cleared, so the arm aims again from
 *   there.
 */
export type FireEnd = 'getOut' | 'rethink' | 'reaim'

/** How an order ended: carried out, the world refused it, or the fire handed
 * the arm a step of its own. */
export type Outcome = 'done' | 'blocked' | FireEnd

/**
 * WHAT refused it — telemetry's half of `blocked`. The brain deliberately
 * never reads this: to it every refusal is the same "think of something
 * else". But to a person watching for stupidity they are two different
 * stories — a wall (or a body, or the wedge) under a walk, and the water
 * guard — and a log that collapses them says only "stuck".
 */
export type Refusal = 'stuck' | 'water'

/** What the actuator holds — the player's own controls, and the readings a
 * player has anyway. Handed in by the battle (lib/game/battle.ts). */
export interface Rig {
  /** Where the acting pig stands and faces. */
  at(): { x: number; y: number; z: number; heading: number }
  /** Whether that point is WATER — what a player sees at a glance, and what
   * the hands refuse to march into (the walk guard below). */
  wet(x: number, z: number): boolean
  /** Whether THIS pig crosses water alive — its class swims
   * (lib/game/drowning.ts). The water guard stands down for one that does:
   * for a swimmer the water is a road (docs/ai.md). */
  swims(): boolean
  /** How fast THIS pig walks, world units a second — its record's grant
   * (lib/game/movement.ts, `walkSpeed`), what a player learns from watching
   * their own pig. The arc a walking turn rides is as wide as it
   * (`turnRadius`). */
  walkSpeed(): number
  /** The weapon's pitch, aim units (lib/game/sights.ts). */
  aim(): number
  /** The barrel of the vehicle the acting pig sits in, its world heading
   * (radians, as `at`'s) and elevation (aim units), the lean of the hull in
   * both (lib/game/barrel.ts, `barrelBearing`); null on foot or in a
   * building. */
  barrel(): { heading: number; aim: number } | null
  /** What the pig holds — the skill menu's own record. */
  holding(): number | null
  /** `Pig::MayAct` on the acting pig (lib/game/mayAct.ts): whether a press
   * would be taken now — the weapon drawn, the pig out of the water. */
  mayAct(): boolean
  /** Whether the acting pig wears a swimming clip, 5, 6 or 0x4A — 0x470160,
   * what the fire tests first (`ai/fire.md` § 1; lib/game/locomotion.ts,
   * `swimClip`). */
  swimming(): boolean
  /** The power gauge, 0..1 while one is filling, null otherwise. */
  gauge(): number | null
  /** Tank controls: walk -1|0|1, turn -1|0|1 — `Battle.setIntent`. */
  intent(walk: number, turn: number): void
  /** The aim keys: -1 down, 0 nothing, +1 up — `Battle.setAim`. */
  aimStep(direction: number): void
  /** The analogue aim byte for one frame: `ChangeAimAngle` by exactly
   * `units`, under the same clamps (lib/game/sights.ts, `nudge`). */
  aimBy(units: number): void
  /** The fire button — `Battle.setFiring`, the same press and the same gate
   * (lib/game/battle/firing.ts). */
  fire(held: boolean, pressed: boolean): void
  /** The skill menu's write: what the pig holds. */
  hold(skill: number | null): void
  /** The targeting view while it is up (lib/game/homingAim.ts): where it looks
   * and the strike's bearing, the cursor moved, and whether the view steps a
   * frame of its own this engine step. */
  view: Pick<HomingAim, 'sight' | 'slide' | 'due'>
  /** The map's cells, what the computer's step back looks at behind the pig
   * and under it (lib/game/stepBack.ts): the ground a player sees. */
  cells(): MapCells
  /** The computer's door request, 60 or 61 (lib/game/battle/doors.ts,
   * `askDoor`). */
  door(skill: DoorSkill): void
  /** `Pig::MakeForShore` on the acting pig, the computer's own call: the
   * charge arm's (0x446300) and the fire's (0x448ACC; lib/game/walkHome.ts,
   * `makeForShore`). */
  shore(): void
  /** Whether the acting pig's door scan names this mount — the door the HUD
   * offers a player standing there (lib/game/indoors.ts, `doorScan`). */
  doorNamed(watch: DoorWatch): boolean
}

export interface Actuator {
  /** Nothing in the hands: time to ask the brain. */
  idle(): boolean
  /** Take an order. Only when idle — a new order replaces nothing. */
  take(order: Order): void
  /** One engine step of carrying it out. */
  step(delta: number): void
  /** How the LAST order ended, until the next one finishes. */
  outcome(): Outcome | null
  /** …and what refused it, when that was `blocked`. Null after a `done`. */
  refusal(): Refusal | null
  /** Whether the last order taken has come to FIRE, held or let go: from then on
   * the exe's `[ai+0x458]` or `[ai+0x45C]` is set (0x448EA0, 0x448E69,
   * 0x446849). */
  fired(): boolean
  /** A new turn: drop everything, still the controls. */
  reset(): void
}

/**
 * Close enough to a walk target to call it arrival when the order names no
 * zone of its own — over one 60 Hz stride (~13 units), so the last step
 * cannot step across it.
 *
 * **It is a FLOOR, not the rule.** An order carries its own zone
 * (`Order.walkTo.within`) and the brain sets it by how exactly the pig has to
 * stand: a route corner is a waypoint, a crate has to be walked over. This
 * number alone was what play watched twice — "третий свин опять бегал вокруг
 * точки" — because a pig steering onto a point can only ever pass NEAR it: at
 * 780 units a second and 42° a second the tightest arc it can fly is 1060
 * across, so an approach that comes in at an angle sails past twenty-four
 * units by a hundred, turns, and comes back round for another pass.
 */
export const ARRIVE_WITHIN = 24

/** A walk that improves its distance by less than this is not progressing. */
const PROGRESS = 1

/** How long a walk may fail to progress before it is `blocked`. */
export const STUCK_SECONDS = 1.5

/**
 * How far ahead of the feet the walk looks for WATER — a stride and a half.
 *
 * The guard of last resort under every walk order, whatever planned it:
 * the pathfinder's grid samples cell CENTRES a quarter-tile apart, and a
 * water margin thinner than that let a route's straight leg march a pig
 * into the bay (measured: a grunt crossed 4300 units of ESTU and drowned
 * holding a grenade). The hands see the water the way a player does and
 * STOP — `blocked`, the brain thinks again. Only from DRY ground: a pig
 * already swimming is walking OUT, and stopping it would drown it.
 */
export const WATER_PROBE = 150

/**
 * A walk is TURN FIRST, THEN GO — play's own spec ("надо сделать повороты и
 * хождение полностью отдельными") — but the band that decides WHICH turns
 * get a full stop has now been set twice by play, in opposite directions,
 * and the second reading is the one that stands.
 *
 * It began strict, and every small elbow of a grid route became a full stop
 * ("повернулся — шаг — повернулся — шаг… тупил, пока время не кончилось").
 * It was softened to an eighth of a turn, and play watched a pig stop dead
 * at every corner of its route anyway. The correction, 2026-08-25: "поиск
 * пути ищет путь по точкам — но надо чтобы по дороге можно было выворачивать
 * на них; то что я говорил про повороты во время ходьбы касалось тупого
 * чередования и зависания." So the complaint was never about STEERING while
 * walking — it was about the alternation, one step then one turn then one
 * step, which is a route rebuilt under the pig rather than a bend taken on
 * the move (that half was fixed by holding the turn's plan, lib/game/plan.ts).
 *
 * So the band goes to SIXTY DEGREES, and no further, and the geometry is
 * what sets the ceiling rather than taste: a grunt's legs cover 780 units a
 * second and the turn rate is 32/4096 of a circle a frame, which is 42° a
 * second, so a bend taken on the move carves an arc about 1060 units
 * across. At 60° that is a wide corner; at 90° it is a loop that would miss
 * whatever the corner was there to avoid. Sharper than 60° is a reversal
 * and is still taken on the spot. The brain hands the next corner over a
 * stride early (lib/game/grunt.ts, `TURN_IN`) so the swing begins before the
 * corner rather than at it.
 */
const REALIGN = Math.PI / 3

/**
 * The circle a pig walking flat out and turning flat out travels: the legs
 * over the swing, `walk / TURN_SPEED` — about 1060 units for a grunt, the
 * same arc the band above is reasoned from, written down instead of quoted,
 * and wider for a pig whose record walks it faster.
 */
/** The keys' turn, 4096ths of a circle a frame (`TURN_SPEED`). */
const TURN_STEP = 0x20

/**
 * **The turn key's accumulator**, `[game+0x304]`: 4 on a fresh bit and 4 more
 * each frame the same bit is held, to 0x20 (0x4929DE, 0x492BF5; `ai/fire.md`
 * § 2). A frame without the bit, or with the other one, starts it again.
 */
const TURN_RAMP = 4

/** One exe frame of the battle clock `[0x520878]`, hundredths
 * (`scale/frame-rate.md`). */
const FRAME_HUNDREDTHS = 4

export const turnRadius = (walk: number): number => walk / TURN_SPEED



/** An engine heading as an exe yaw, 0..4096 and not rounded: the same
 * direction, a quarter turn the other way round (lib/game/targeting.ts,
 * `yawOfHeading`). */
const yawOf = (heading: number): number => {
  const yaw = ((Math.PI / 2 - heading) * TURN_UNITS) / (2 * Math.PI)
  return ((yaw % TURN_UNITS) + TURN_UNITS) % TURN_UNITS
}

/** The shortest way round: (-π, π]. */
const shortest = (angle: number): number => {
  const turn = 2 * Math.PI
  const wound = ((angle % turn) + turn) % turn
  return wound > Math.PI ? wound - turn : wound
}

export function createActuator(rig: Rig): Actuator {
  let order: Order | null = null
  let ended: Outcome | null = null
  let refused: Refusal | null = null
  /** The walk's best distance so far, and how long since it
   * improved. */
  let best = Infinity
  let stalled = 0
  /** The walk's phase: facing the bearing yet? Turn first, then go. */
  let aligned = false
  /** The fire button: pressed yet? */
  let pressed = false
  /** The order has come to FIRE (`Actuator.fired`): up until the next one. */
  let fired = false
  /** The computer's own walk, and how far into the exe frame the hands are:
   * the walk is stepped once an exe frame, its request held between
   * (`ai/walk.md` § The turn: the input routine is asked once a fixed step). */
  let walk: WalkState | null = null
  let frame = 0
  /** The exe frames of the walk stepped so far, against its `frames`. */
  let walked = 0
  /** The step back's keys, or a `keys` order's, are down for this order. */
  let backing = false
  /** The fire's own fields (lib/game/fireStep.ts), its exe frames counted,
   * and the turn key held and its accumulator. The stamp, the still count and
   * the yaw it compares, and the shore's latch outlive the order: only a
   * think's reset clears them (0x4443FD, 0x44446B, 0x444475, 0x4446E7), so
   * they go with `wait`. Before the first fire with `wait` the hands have no
   * stamp of their own and take the order's word that the second is spent. */
  const fire: FireMemory = { stamp: -Infinity, held: false, lastYaw: null, still: 0, backing: false, ashore: false }
  let fireFrames = 0
  /** The targeting arm's own fields and its exe frames counted
   * (lib/game/targetingArm.ts). They outlive the order: only a think's reset
   * clears them (0x4443F0, 0x4443FD). */
  let targeting = freshTargetingMemory()
  let targetingFrames = 0
  /** The arm's press is down, to come up on the next engine step. */
  let tapped = false
  let turnKey: TurnBit | null = null
  let turnRate = 0

  const finish = (how: Outcome, why: Refusal | null = null): void => {
    order = null
    ended = how
    refused = why
  }

  /** Turn toward `heading`: -1|0|1, or 0 when one step's sweep covers it —
   * the deadband is the step itself, so it cannot oscillate. */
  const turnToward = (heading: number, delta: number): number => {
    const off = shortest(heading - rig.at().heading)
    return Math.abs(off) <= TURN_SPEED * delta ? 0 : Math.sign(off)
  }

  /** The turn key held this exe frame, or none: the accumulator steps or
   * starts again (`TURN_RAMP`), and the frame's turn comes out as a share of
   * the keys' 32 a frame. A positive share lowers the yaw, as bit 8 and
   * `Pig::Turn` do (0x46AFA2..0x46AFB4). */
  const keyShare = (bit: TurnBit | null): number => {
    if (bit === null) {
      turnKey = null
      turnRate = 0
      return 0
    }
    turnRate = turnKey === bit ? Math.min(TURN_STEP, turnRate + TURN_RAMP) : TURN_RAMP
    turnKey = bit
    return (bit === TurnBit.Left ? -turnRate : turnRate) / TURN_STEP
  }

  /** The frame's turn as the intent's. On its feet the pig turns at the
   * share's rate for as long as the word is held, so the share is stretched
   * over the engine steps this exe frame takes and the frame's turn is whole.
   * A gun or a hull cuts the share to its own whole step (lib/game/gunTurn.ts,
   * lib/game/drive.ts), and takes it as the keys give it. */
  const turnIntent = (share: number, mount: MountClass | null, delta: number): number => {
    const steps = Math.max(1, Math.ceil(frame / delta - 1e-9))
    return mount === null ? (share * FRAME_SECONDS) / (steps * delta) : share
  }

  const step = (delta: number): void => {
    if (order === null) return
    switch (order.kind) {
      case 'watch':
        // Nothing to do with the hands: done at once, and the seat's mull
        // spaces the next ask (lib/game/ai.ts).
        finish('done')
        return
      case 'exeFault':
        throw new Error('an exe fault was handed to the hands: the seat takes it')
      case 'hold':
        rig.hold(order.skill)
        finish('done')
        return
      case 'door':
        rig.door(order.skill)
        finish('done')
        return
      case 'shore':
        rig.shore()
        finish('done')
        return
      case 'walkPath': {
        if (walk === null) walk = startWalk(order.points)
        frame -= delta
        if (frame > 0) return
        frame += FRAME_SECONDS
        // The arm called the walk for its frames and no more: the next frame
        // is the arm's own again (lib/game/heavyFamily.ts, 0x445D28).
        if (order.frames !== null && walked >= order.frames) {
          rig.intent(0, 0)
          finish('done')
          return
        }
        walked++
        // The arms of kinds 0x80 and 0x200 ask the door scan before the walk on
        // every exe frame (0x445065..0x445070, 0x445200..0x44520B): named, the
        // walk is over and the brain asks for the door.
        if (order.door !== null && rig.doorNamed(order.door)) {
          rig.intent(0, 0)
          finish('done')
          return
        }
        const answer = stepWalk(walk, rig.at(), order.radius, order.step)
        if (answer.there) {
          rig.intent(0, 0)
          finish('done')
          return
        }
        // The request word, unpacked (lib/game/computerWalk.ts): the walk as a
        // share of the keys' 64, the turn as a share of the keys' 32 a frame.
        // A positive turn lowers the yaw, which is the heading here.
        rig.intent(answer.walk / WALK_REQUEST, -answer.turn / TURN_STEP)
        return
      }
      case 'stepBack': {
        // The step back's word for one exe frame (lib/game/stepBack.ts): BACK,
        // and the turn key when the tile behind is shut. The keys stay down
        // past the order's end, so the next frame's word follows with no gap.
        if (!backing) {
          backing = true
          frame = FRAME_SECONDS
          rig.intent(-1, order.turn)
        }
        frame -= delta
        if (frame <= 0) finish('done')
        return
      }
      case 'keys': {
        // The arm's word for one exe frame, held to its end, as the step back's.
        if (!backing) {
          backing = true
          frame = FRAME_SECONDS
          rig.intent(order.walk, order.turn)
        }
        frame -= delta
        if (frame <= 0) finish('done')
        return
      }
      case 'face': {
        // Once an exe frame, as the arm asks 0x448860 (lib/game/faceStep.ts),
        // the key held to the next; facing, the keys let go and the order done.
        frame -= delta
        if (frame > 0) return
        frame += FRAME_SECONDS
        const bit = faceTurn(rig.at(), order.at)
        if (bit === null) {
          keyShare(null)
          rig.intent(0, 0)
          finish('done')
          return
        }
        rig.intent(0, turnIntent(keyShare(bit), order.mount, delta))
        return
      }
      case 'walkTo': {
        const { x, z } = rig.at()
        const dx = order.x - x
        const dz = order.z - z
        const distance = Math.hypot(dx, dz)
        // The ZONE this walk was ordered into (`Order.walkTo.within`), never
        // tighter than one stride.
        const within = Math.max(ARRIVE_WITHIN, order.within ?? 0)
        if (distance <= within) {
          rig.intent(0, 0)
          finish('done')
          return
        }
        // The engine's own frame: heading 0 walks +z, positive swings to +x
        // (lib/game/movement.ts `step`), which is exactly atan2(dx, dz).
        const bearing = Math.atan2(dx, dz)
        const { heading } = rig.at()
        const off = shortest(bearing - heading)
        // TURN FIRST, THEN GO (see REALIGN above) — with one softening play
        // asked for after watching the strict version: a BIG turn happens on
        // the spot, but a bend inside the band is steered THROUGH while
        // walking ("повернулся — шаг — повернулся — шаг" was the strict
        // version taking every small elbow as a full stop).
        // …and the SECOND question, which is the one that had a pig walking in
        // circles: CAN THE ARC GET THERE? Play again, and the model is play's
        // own: "ведь по сути промоделировать мы можем, как дойти, не прикладывая
        // много усилий — а мы это не используем."
        //
        // We can, in closed form. A pig that walks and steers at once rides a
        // circle of `turnRadius` whose centre C sits R off the beam on the
        // side it is turning to, so the distance from C to the target is
        // `√(d² + R² − 2dR·sin|off|)` and the nearest the arc EVER passes the
        // target is `| |CT| − R |`. The arc therefore reaches the order's own
        // zone exactly when `|CT| ≥ R − within` — which is the "target outside
        // the turning circle" rule, softened by the zone. Anything tighter is
        // an orbit: the bearing runs away as fast as the pig can swing onto
        // it, so it circles for ever without closing.
        //
        // Asked BEFORE the stride, so too-tight means turn on the spot exactly
        // as a big bend does, and the walk resumes the moment the arc fits. A
        // stall would end the order eventually, but the brain would order the
        // same leg again and the circle would start over — which is what was
        // on the screen, twice.
        const radius = turnRadius(rig.walkSpeed())
        const centre = Math.sqrt(
          distance * distance + radius * radius - 2 * distance * radius * Math.abs(Math.sin(off))
        )
        const reaches = centre >= radius - within
        if (Math.abs(off) <= REALIGN && reaches) aligned = true
        else if (aligned) aligned = false
        if (!aligned) {
          const turn = turnToward(bearing, delta)
          if (turn !== 0) {
            // Turning on the spot is never a stall: a half-turn takes over
            // four seconds and the engine never refuses one.
            rig.intent(0, turn)
            return
          }
          aligned = true
        }
        // THE WATER GUARD: about to stride, from dry ground, onto water —
        // stop where a player would. The probe looks along the HEADING,
        // because that is the way the legs actually carry the pig. A pig
        // whose class SWIMS is waved through: for it the water is a road,
        // and the brain's own transit rule keeps it from stopping there.
        if (
          !rig.swims() &&
          !rig.wet(x, z) &&
          rig.wet(x + Math.sin(heading) * WATER_PROBE, z + Math.cos(heading) * WATER_PROBE)
        ) {
          rig.intent(0, 0)
          finish('blocked', 'water')
          return
        }
        // Walking, with the small correction the band allows — the deadband
        // in `turnToward` keeps it from sawing about the bearing.
        rig.intent(1, turnToward(bearing, delta))
        // No progress WHILE WALKING is the world saying no — a wall, a body,
        // the wedge counter — and the brain hears `blocked`.
        if (distance < best - PROGRESS) {
          best = distance
          stalled = 0
        } else if ((stalled += delta) >= STUCK_SECONDS) {
          rig.intent(0, 0)
          finish('blocked', 'stuck')
        }
        return
      }
      case 'fire': {
        if (!pressed) {
          pressed = true
          fired = true
          rig.fire(true, true)
          return
        }
        rig.fire(false, false)
        finish('done')
        return
      }
      case 'target': {
        // The press answered: the key comes up, and for 57..59 that is the arm
        // done (0x44654D → 0x446824).
        if (tapped) {
          tapped = false
          rig.fire(false, false)
          if (order.skill !== HOMING_SKILL) {
            finish('done')
            return
          }
        }
        // Once an exe frame: the view's own while it is up, so that each of
        // its frames reads one word of the arm's.
        frame -= delta
        const view = rig.view.sight()
        if (view === null ? frame > 0 : !rig.view.due(delta)) return
        frame = view === null ? frame + FRAME_SECONDS : FRAME_SECONDS
        targetingFrames++
        const reading = rig.gauge()
        const me = rig.at()
        const word = targetingStep(
          order.skill,
          order.point,
          {
            holding: rig.holding(),
            view,
            clock: targetingFrames * FRAME_HUNDREDTHS,
            me: { x: me.x, z: me.z, height: exeBodyY(me.y) },
            aim: rig.aim(),
            gauge: reading === null ? 0 : Math.round(reading * GAUGE_FULL),
            mayAct: rig.mayAct()
          },
          targeting
        )
        rig.intent(0, 0)
        rig.aimStep(word.kind === 'page' ? word.key : 0)
        switch (word.kind) {
          case 'take':
            rig.hold(order.skill)
            return
          case 'slide':
            rig.view.slide(word.x, word.z)
            return
          case 'press':
            fired = true
            rig.fire(true, true)
            tapped = true
            return
          case 'charge':
            fired = true
            rig.fire(true, !pressed || reading === null)
            pressed = true
            return
          case 'release':
            // A charge that was never to be pressed leaves the arm answering
            // nothing until the turn runs out (0x446638 → 0x446656).
            if (!pressed) return
            rig.fire(false, false)
            finish('done')
            return
          case 'wait':
          case 'page':
            // `Pig::MayAct` refused in the middle of a charge, or an aim that
            // drifted: FIRE is up, and the next one is a fresh press.
            if (pressed) rig.fire(false, false)
            pressed = false
            return
        }
        return
      }
      case 'shoot': {
        // Once an exe frame, as the exe asks its input routine (`ai/walk.md`
        // § The turn), the word held to the next.
        frame -= delta
        if (frame > 0) return
        frame += FRAME_SECONDS
        const stop = (): void => {
          rig.intent(0, 0)
          rig.aimStep(0)
          finish('done')
        }
        // Pressed, and no gauge: the shot went on the press.
        const reading = rig.gauge()
        if (pressed && reading === null) {
          rig.fire(false, false)
          stop()
          return
        }
        const { aim, target, coin } = order
        const barrel = aim.mount === 'vehicle' ? rig.barrel() : null
        const me = rig.at()
        const word = fireStep(
          aim,
          {
            yaw: yawOf(barrel === null ? me.heading : barrel.heading),
            aim: barrel === null ? rig.aim() : barrel.aim,
            holding: rig.holding(),
            // The gauge is whole in the exe, 0x50 a frame (lib/game/gauge.ts).
            gauge: reading === null ? 0 : Math.round(reading * GAUGE_FULL),
            frame: fireFrames,
            pigYaw: me.heading,
            near: target !== null && exeDistance(me, target) < ROOM,
            mayAct: rig.mayAct(),
            swimming: rig.swimming()
          },
          fire
        )
        fireFrames++
        if (word.kind === 'fire' || word.kind === 'release') fired = true
        // The swim to the shore: the pig's own walk, state 2, which no key
        // drives (lib/game/walkHome.ts); the frame's word is 0, so the keys
        // below are all let go.
        if (word.kind === 'shore') rig.shore()
        // The fire's answers for the arm end the order, the controls stilled.
        const end = (how: FireEnd): void => {
          rig.intent(0, 0)
          rig.aimStep(0)
          finish(how)
        }
        if (word.kind === 'getOut' || word.kind === 'reaim') {
          end(word.kind)
          return
        }
        // The step back's word for this frame, 0x44A9E0(record, 0): the pig's
        // own tile tested first (lib/game/stepBack.ts).
        let backBit: TurnBit | null = null
        if (word.kind === 'back') {
          const answer = stepBack(rig.cells(), me, true, () => {
            if (coin === null) throw new Error('the fire steps back with no coin tossed for it')
            return coin
          })
          if (answer.kind === 'rethink') {
            end('rethink')
            return
          }
          backBit = answer.turn
        }
        // The turn: the key's accumulator, or the analogue byte's exact
        // step, as a share of the keys' 32 a frame. A positive share lowers
        // the yaw, as bit 8 and `Pig::Turn` do (0x46AFA2..0x46AFB4). The step
        // back's turn bit is the same key (0x44ABFE..0x44AC04).
        const bit = word.kind === 'turn' ? word.bit : backBit
        const keyed = keyShare(bit)
        const share = bit === null && word.kind === 'turnBy' ? word.units / TURN_STEP : keyed
        // The step back is BACK, 2, held for the frame (lib/game/stepBack.ts).
        rig.intent(word.kind === 'back' ? -1 : 0, turnIntent(share, aim.mount, delta))
        rig.aimStep(word.kind === 'aim' ? (word.up ? 1 : -1) : 0)
        if (word.kind === 'aimBy') rig.aimBy(word.units)
        if (word.kind === 'take') rig.hold(word.skill)
        if (word.kind === 'fire') {
          rig.fire(true, !pressed)
          pressed = true
          return
        }
        // FIRE let go — on the gauge, or by a frame that turned or aimed
        // instead — looses the gauge as it stands (0x4937A5..0x4937B7).
        if (pressed) {
          rig.fire(false, false)
          stop()
          return
        }
        // Let go before it was pressed: a charge of 0x4F or less is never
        // pressed at all (0x448E44..0x448E91).
        if (word.kind === 'release') stop()
        return
      }
    }
  }

  const clear = (): void => {
    best = Infinity
    stalled = 0
    pressed = false
    fired = false
    aligned = false
    walk = null
    frame = 0
    walked = 0
    backing = false
    fire.held = false
    fire.backing = false
    fireFrames = 0
    tapped = false
    turnKey = null
    turnRate = 0
  }

  return {
    idle: () => order === null,
    take(next) {
      order = next
      clear()
      // A think's reset since the last fire: the stamp, the still count and
      // its yaw, and the shore's latch go (0x4443FD, 0x44446B, 0x444475,
      // 0x4446E7). Without one, a stamp an earlier fire of the decision set
      // is long past; a fire that never reached the wait — a swim, a mount
      // that did not turn — set none, and the next one stamps and waits.
      if (next.kind === 'shoot') {
        if (next.wait) {
          fire.stamp = null
          fire.lastYaw = null
          fire.still = 0
          fire.ashore = false
        } else if (fire.stamp !== null) fire.stamp = -Infinity
      }
      // The same reset clears the targeting arm's two (0x4443F0, 0x4443FD).
      if (next.kind === 'target' && next.fresh) targeting = freshTargetingMemory()
      // Every order starts from still legs: the one that leaves them moving,
      // the step back's, is let go here (the next order's own step, the same
      // engine step, sets them again when it walks).
      rig.intent(0, 0)
    },
    step,
    outcome: () => ended,
    refusal: () => refused,
    fired: () => fired,
    reset() {
      order = null
      ended = null
      refused = null
      clear()
      fire.lastYaw = null
      fire.still = 0
      rig.intent(0, 0)
      rig.aimStep(0)
      rig.fire(false, false)
    }
  }
}
