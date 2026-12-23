// The GRUNT: the computer's brain, carrying out the exe's plans.
//
// THE CHOOSING IS THE EXE'S. A think lists every deed the pig could do and
// prices each as the exe's scorer does, and the plan is the head of that
// sorted list (lib/game/plan.ts; lib/game/lister.ts, lib/game/shotPrice.ts,
// lib/game/planList.ts). Whom the turn is for is the exe's pick
// (lib/game/targetPick.ts). What is left here is the CARRYING OUT:
//
//   1. no plan — think: list on the target and take the head. An empty list
//      is the exe's answer (`ai/walk.md` § The think, 0x4418B5..0x441929): a
//      friend as the target gives way to the nearest enemy, anything else is
//      the give-up's SKIP TURN, or HIDE for classes 8..10 on foot
//      (lib/game/giveUpStep.ts).
//   2. the walk the exe's arm for the plan takes — a shot's
//      (lib/game/shotWalk.ts), a blow's (lib/game/blowWalk.ts), a crate's
//      (lib/game/crateWalk.ts), a building's or a vehicle's, door and all
//      (lib/game/boardArm.ts), the way out of one and the walk after it
//      (lib/game/leaveArm.ts, lib/game/leaveWalk.ts), the walk toward the
//      target once more and the re-think after it (lib/game/targetArm.ts) —
//      and a blow's own end,
//      its face, strike;
//      after a heal by hand, the step back and the re-think
//      (lib/game/healArm.ts); a mine or a charge, its walk, its press and the
//      step back after it (lib/game/chargeArm.ts); the jetpack, its walk to
//      the take-off, the flight, the let-go and the canopy's steering
//      (lib/game/jetpackArm.ts); 34 and 57..59, the targeting view worked to
//      the press, one order of the hands (lib/game/targetingArm.ts).
//   3. on foot, a friend on a GUN's firing line — step aside instead of
//      shooting through him.
//   4. the aim, once a plan, from the pig's body or its mount's barrel
//      (lib/game/shotAim.ts): a GUN's line tested (lib/game/gunLine.ts), a
//      throw searched (lib/game/lobSolver.ts). An AIMED weapon's bearing, pitch
//      and charge each carry the exe's aim error on top, and a gun's fired
//      inside a mount its smaller one (lib/game/aimError.ts).
//   5. the exe's fire, one order the hands carry out frame by frame
//      (lib/game/fireStep.ts): the turn onto the bearing, the weapon taken
//      facing it, the second's wait, the pitch, and FIRE let go on the gauge.
//
// **A PLAN ITS ARM GIVES UP is followed by the next one in the list**; with
// the list run out, the first time in a turn the pig thinks again on its
// target, the second time it gives the target up for the next
// (`ai/walk.md` § The turn, 0x4416E4..0x441798).
//
// **LATE IN THE TURN ANY PLAN IS DROPPED** for a re-think on what can be used
// from where the pig stands, kind 0x20000 (`ai/late-drop.md`): a shot at an
// enemy, a heal for a friend, carried out without a walk.
//
// A `blocked` walk twice over flips the one bit of memory: a friend on the
// firing line with nowhere to step is a pass. Better a pass than a pig
// grinding a wall until the clock takes the turn away.

import type { AiWorld, Brain, FieldPig, Thought } from './ai'
import { lateInTurn } from './ai'
import { passOrder } from './orders'
import type { Order } from './orders'
import { AIM_UNITS } from './aim'
import { FRAME_SECONDS } from './ballistics'
import { aimDivisor, aimPushes, cutInBuilding, exeRange, isAimed, lightPushes, pushedCharge } from './aimError'
import type { AimPush } from './aimError'
import { blowTooHigh, blowWalk, blowWalks } from './blowWalk'
import { faceTurn } from './faceStep'
import { boardArm } from './boardArm'
import { OUT_MASK, leaveArm } from './leaveArm'
import { leaveWalk } from './leaveWalk'
import { AGAIN_MASK, targetWalk } from './targetArm'
import { CRATE_THERE_MASK, crateWalk } from './crateWalk'
import { copySlots, gainedSkill } from './crateGain'
import { chargeGoal, chargeStep } from './chargeArm'
import { JET_PITCH, LANDED_MASK, freshJetMemory, jetStep, keysOf } from './jetpackArm'
import type { JetAsk, JetMemory } from './jetpackArm'
import { pigKeep } from './pathSearch'
import { isCharge } from './specialPrice'
import { ROOM, TURN_UNITS } from './fireStep'
import type { FireAim } from './fireStep'
import { BLAST_CORE, lobOf } from './grenade'
import type { ExePoint, GunAim } from './aimFlight'
import { gunAim, gunLineClear } from './gunLine'
import { guidedPitch } from './guidedPatch'
import { pillboxPitch } from './pillboxPatch'
import { GIVE_UP_MASK, Kind, RETRY_MASK, THINK_MASK } from './lister'
import { lobFrom } from './lobSolver'
import type { LobSolution } from './lobSolver'
import { BLOWS_MASK, HEALED_MASK, afterHeal } from './healArm'
import type { Plan } from './plan'
import { candidatesOf, planEntry, thinkList } from './plan'
import { hasPlan, nextPlan } from './planList'
import type { Entry } from './planList'
import { shotWalk, walksToShoot } from './shotWalk'
import type { ShotWalk } from './shotWalk'
import { FailedAim, afterFailedAim } from './heavyFamily'
import { TARGET_SCRIPT_MASK, shotRethinkMask } from './scriptPoint'
import { walkOrder } from './walkOrder'
import { SKILL } from './skills'
import { bodyPoint, exeBodyY } from './aiGround'
import { NO_WORDS, offWords } from './replan'
import { RETHINK_NO_TARGET } from './exeFault'
import type { ExeFault } from './exeFault'
import { sampleHeight } from './mapCells'
import { TARGETED } from './targeting'
import type { TargetPoint } from './targetingArm'
import { shotGoal, shotStart } from './shotAim'
import { TurnBit, turnCoin } from './stepBack'
import { asideOf, createWalkMemory, dealtBy, fallbackNow, thought as rethought } from './walkMemory'
import type { RethinkCount } from './walkMemory'
import { enemyList, exeDistance, giveUp, pickTarget } from './targetPick'
import { giveUpSkill, giveUpStep } from './giveUpStep'
import type { EnemyList } from './targetPick'

/** A friend within this of the firing line is IN THE WAY (a pig's body is
 * ~32 across; the lane is wider because the grunt is careful, not precise). */
export const FRIEND_CLEARANCE = 60

/** How far aside the grunt steps to clear a friend off the line. */
export const SIDE_STEP = 150

/** How long past the PLANNED landing the press waits, seconds — the search's
 * flight stops where it comes down past the target's height or onto the
 * ground (lib/game/aimFlight.ts) and the real throw's charge is wobbled,
 * so pressing dead on the plan can burst in the air short of the spot. A
 * beat late is a landed grenade; early is a wasted one. `[deliberate]`. */
export const PRESS_GRACE = 0.2

/** How many refusals in a row before the grunt stops trying to close in. A
 * body steps aside, a wall does not, and one re-plan is what tells them
 * apart (play: "он не обходит свина, а толкается в него"). `[deliberate]`. */
export const REFUSALS_BEFORE_GROUNDED = 2

/** The nearest DRY ground, by ring search off the crow line: what a pig
 * with no business in the water swims for. An ocean with no shore in reach
 * is watched to its end. */
const shore = (world: AiWorld): Order => {
  const me = world.acting
  for (const radius of [250, 450, 700, 1000, 1400]) {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * 2 * Math.PI
      const x = me.x + Math.sin(angle) * radius
      const z = me.z + Math.cos(angle) * radius
      if (!world.wet(x, z)) return { kind: 'walkTo', x, z }
    }
  }
  return { kind: 'watch' }
}

/** The friend most in the way of a shot from `at` toward `target`, or null
 * for a clear lane. Flat geometry: distance from the segment, 2D. */
const inTheWay = (
  at: { x: number; z: number },
  target: { x: number; z: number },
  friends: readonly { x: number; z: number }[]
): { across: number } | null => {
  const dx = target.x - at.x
  const dz = target.z - at.z
  const span = Math.hypot(dx, dz)
  if (span === 0) return null
  const ux = dx / span
  const uz = dz / span
  for (const friend of friends) {
    const along = (friend.x - at.x) * ux + (friend.z - at.z) * uz
    if (along <= 0 || along >= span) continue
    const across = (friend.x - at.x) * uz - (friend.z - at.z) * ux
    if (Math.abs(across) < FRIEND_CLEARANCE) return { across }
  }
  return null
}

/** The pig a plan is about, or the error a plan without one is: every kind
 * this brain carries out but a crate names a pig. It is the pig as the think
 * copied it: the exe's record holds the pig itself (`+8`), so an arm asks
 * `bodyOf` of it for where it stands. */
const pigOf = (entry: Entry): FieldPig => {
  if (entry.deed.target === null) throw new Error(`a kind-${entry.deed.kind} plan names no pig`)
  return entry.deed.target
}

export function createGruntBrain(): Brain {
  /** Walking has been refused for good: stop trying to close in. */
  let grounded = false
  /** …and how many refusals it has taken so far this turn. */
  let refusals = 0
  /** `[ai+0x44C]` set: the fire's second's wait has been stamped since the
   * last think's reset (0x4443FD), so it is waited once a decision
   * (`ai/fire.md` § 3). */
  let stamped = false
  /** The fire the hands were last given, and whether its weapon is AIMED:
   * carried out to its end it has counted the press (`[ai+0x45C]`,
   * 0x448E5A), which only an aimed weapon's does. */
  let shooting: { aimed: boolean } | null = null
  /** The PLANNED press: seconds after the release the solved throw comes
   * down (the dry run's own clock, wobble applied), or null for a throw
   * fired without one. */
  let press: number | null = null
  /** The last decision explained — telemetry's copy, never read back. */
  let thought: Thought | null = null
  /** This turn's AIM ERROR (lib/game/aimError.ts): the exe's pushes on the
   * charge, the pitch and the bearing, rolled once for the skill they were
   * rolled for and held. Null pushes on the second lap, for the light
   * branch's draw with none, and for an unaimed weapon on foot. */
  let error: { skill: number; push: AimPush | null } | null = null
  /** **THE TURN'S PLAN** (lib/game/plan.ts): the list and its cursor. */
  let plan: Plan | null = null
  /** The plan entry whose gun shot the aim has solved and tested, and the aim
   * solved: once a plan (lib/game/gunLine.ts). Held, `[ai+0x111]`: a mount
   * turns onto the bearing and takes its barrel's hinge along, and the aim is
   * not taken again from there. */
  let lined: { entry: Entry; aim: GunAim } | null = null
  /** The plan entry whose throw is solved, and the solve. */
  let thrown: { entry: Entry; solved: LobSolution } | null = null
  /** The arm's walk is behind this plan: the walk answers "there" at once
   * from then on (`[ai+0x43C]` below 0, `ai/walk.md` § The walk, step 1). */
  let armWalked = false
  /** …and the decision after it is the call the walk answered "there" on,
   * which a blow strikes on without facing first (0x444EF9). */
  let arrived = false
  /** The slots as kind 0x40's arm copied them on its first call (0x449D90 at
   * 0x4453D8; lib/game/crateGain.ts), or null before it: the plan entry's
   * own, as the record's flag 8 that marks the first call is (0x4453D1). */
  let crateCopy: ReturnType<typeof copySlots> | null = null
  /** `[ai+0x4E4]`, the skill just picked up, which the scorer prices: written
   * by the crate's arm on arriving (0x445478), zeroed only by a fresh reset
   * (0x444552) — the turn's first think, or a re-think with no target. */
  let picked: ReturnType<typeof gainedSkill> = null
  /** **The side has been handed a crate** this turn: the brain's
   * `[ai+0x4E0]`, which the exe's crate code sets (0x4653F8, 0x4659F7). Set
   * in `decide` when a crate is gone from what the brain saw the decision
   * before, whichever pig has it: the exe marks the side whose turn it is
   * (0x4659E0..0x4659F7). One that goes up counts the same, a drum too, whoever
   * set it off: the blast's own tail asks only whose turn it is
   * (0x4653E1..0x465409, lib/game/pickupBlow.ts). Cleared by `reset()` at the
   * handover. */
  let handed = false
  /** The crates and the drums gone up when it last looked, or null. */
  let lastBursts: number | null = null
  let lastCrates: { x: number; z: number }[] | null = null
  /** The shot's walk has been walked, `[ai+0x47C]` (`ai/walk.md` § The shot's
   * walk): cleared only by the turn's first think (0x444546, on the reset's
   * fresh path), so it walks once a turn, whatever plan comes after. */
  let shotWalked = false
  /** `[ai+0x4F8]`, the map script's point taken (lib/game/scriptPoint.ts):
   * written by every walk of 0x447A50 that asks the chooser (0x447BDB),
   * cleared by the two re-thinks that test it (0x4448E5, 0x445BA1) and by a
   * fresh reset (0x44456A). Kind 0x80's price reads it. */
  let scriptPoint = false
  /** The shot's walk is out: the arm's next step is that walk's end, its −1
   * or −2 (0x445B7F..0x445B87). The plan entry's own. */
  let shotWalkOut = false
  /** **The heavy family's walk after a failed aim is behind this plan**
   * (lib/game/heavyFamily.ts): `[ai+0x111]` set by 0x445D0A with the aim's
   * failed answer still in `[ai+0x480]`, so the arm's next step answers −2
   * without aiming (0x445BE5 → 0x445C7A → 0x445CFA → 0x445C8F..0x445C9A).
   * The plan entry's own: the next entry after a −2 clears `[ai+0x111]`
   * (0x445C93). */
  let triedAgain = false
  /** `[ai+0x4E8]`, the crates priced since the turn's think: the scorer
   * prices eight at most (lib/game/cratePrice.ts). Zeroed only by the turn's
   * first think, as `shotWalked` is (the reset 0x444380(0) at 0x444558). */
  let cratesCounted = 0
  /** **The late drop's latch**, `[ai+0x494]`: set by the drop (0x4416C4) and
   * cleared by every re-think's reset (0x44444D), so the drop re-arms after
   * each re-think, not once a turn (`ai/late-drop.md` § The latch). */
  let dropped = false
  /** FIRE has been pressed for the plan, `[ai+0x45C]` and `[ai+0x460]`: the
   * late drop's gate stays shut (0x441693, 0x44152E) until a re-think's reset
   * clears them (0x444409, 0x444710..0x444722). */
  let fired = false
  /** Byte `[ai+0x458]` left set by a press that nothing lets go: an unaimed
   * weapon's (0x448EA0) and the jetpack's take-off, which is one. With `fired`
   * and `called` it shuts the re-plan's gate (0x444118). Cleared by a re-think's
   * reset (0x4443F0). */
  let fireHeld = false
  /** The last order was the brain's own walk out of the water (`swimOut`), a walk
   * by the hands and not the walk home, so `goingHome` does not say it. It
   * stands for the exe's, a pig in state 2 on whose steps the executor is not
   * called (0x44153D..0x441554), and is not watched either. */
  let ashoreBound = false
  /** `[ai+0x45C]`, the presses counted for the plan: by the heal's arm on
   * 52's FIRE (0x446C84..0x446C8D), from then on stepping back or re-thinking
   * (lib/game/healArm.ts), and by the charge arm's press (0x44638C;
   * lib/game/chargeArm.ts). Cleared by a re-think's reset (0x444409), as
   * `fired` is. */
  let presses = 0
  /** Bit 2 of the plan record's flags, set with the charge arm's press
   * (0x446392, 0x4463C9): the charge is laid. The record's own, so a fresh
   * entry starts without it. */
  let laid = false
  /** `[ai+0x500]`, the shore's latch the charge arm sets with
   * `Pig::MakeForShore` (0x446305) and clears once the pig faces again
   * (0x44632D); every reset clears it (0x4446E7). The fire raises and lowers
   * the same byte (0x448AD1, 0x448AE8), kept by the hands with the rest of the
   * fire's fields (lib/game/fireStep.ts, `FireMemory`). The two never meet:
   * each arm answers 0 in the water while it is up, so the plan does not pass
   * from one to the other until the arm that raised it has let it down, and
   * a reset clears both. */
  let ashore = false
  /** `[ai+0x504]`, the turn bit the step back adds when the tile behind is
   * shut (lib/game/stepBack.ts). The exe tosses it at every reset
   * (0x444481..0x4444A0); the brain tosses it on the first step back after
   * one, off its own stream, and holds it to the next: the same coin for the
   * same span, with no draw where nothing reads it. */
  let coin: TurnBit | null = null
  /** `[ai+0x4EC]`: the jetpack's walk is behind its take-off, there or with no
   * path (0x4468E8, 0x446901); `[ai+0x51C]`: the pig has flown this think
   * (0x446BD1). Both cleared only by a fresh reset (0x44455E, 0x444564): the
   * turn's first think, or a re-think with no target. */
  let jetTook = false
  let flown = false
  /** The jetpack arm's stamp, distance and height, which every reset puts back
   * (lib/game/jetpackArm.ts, `freshJetMemory`). */
  let jet: JetMemory = freshJetMemory()
  /** The take-off's fire handed to the hands: carried out to its end it has
   * pressed FIRE, `[ai+0x45C]` = 1 and `[ai+0x51C]` = 1 (0x446BC6..0x446BD1). */
  let launching = false
  /** The targeting view handed to the hands since the last reset: from then on
   * the same order is taken up again, not started over
   * (lib/game/targetingArm.ts). */
  let viewed = false
  /** …carried out to its end, the arm's press is made, byte `[ai+0x458]`, and
   * it answers nothing more (0x44654D → 0x446824). */
  let called = false
  /** …and out with the hands now. */
  let viewing = false
  /** **WHOM THE TURN IS FOR** (lib/game/targetPick.ts): the enemy list built
   * at the turn's first think, and the target `[ai+0x3C4]`. Held to the
   * handover; the give-up moves it down the list. */
  let list: EnemyList | null = null
  let chosen: FieldPig | null = null
  /** **Where the target was last seen**, `[ai+0x474..0x478]`, its body's x, y
   * and z made whole (0x4AE390, a cut toward zero): stored by the picker
   * 0x448F70 wherever it answers (0x449178, 0x4492CF, 0x4493E5, 0x4494BF), by
   * the give-up's next target (0x44A91E..0x44A972) and by the re-plan
   * (0x4441D3..0x444227). A re-think stores nothing but by that picker, on a
   * friend whose list comes out empty (0x4447C2), nor does the give-up when it
   * takes the head of its list back (0x44A0AF): the words stay those of the last
   * listed pig that is not the target the give-up began with (0x44A8C7), and
   * the next call re-plans unless that pig is the head. */
  let words: ExePoint = NO_WORDS
  /** **The last body the field showed of each pig** this turn. A pig that
   * dies leaves the field (lib/game/battle/machineFacts.ts), but the exe
   * keeps a dead target `[ai+0x3C4]` and reads its body on
   * (`ai/dying-target.md` § The dead pig keeps its body, 0x468232): the
   * brain holds the last one it saw. */
  const bodies = new Map<FieldPig['id'], FieldPig>()
  /** The turn has run out of plans: nothing more is thought, and every step
   * is the give-up's last (lib/game/giveUpStep.ts). */
  let spent = false
  /** …and what ran it out answered the give-up's request: a list empty on a
   * target that is not a friend (0x4447CE, 0x441914) or the give-up's own last
   * step (0x44A09C → 0x44A0C1), not a friend's empty list, which answers 0
   * and leaves the SKIP TURN to the think after it (0x4447C7). Only an arm
   * hands that answer to the turn's tail, which writes `[pig+0x80]`
   * (`armAnswer` below). */
  let gaveUp = false
  /** **The exe has faulted in this turn** (lib/game/exeFault.ts), and every
   * answer from then on says so: the program has ended there, and an answer the
   * seat dropped unread (lib/game/brainPort.ts, `drop`) must not play it on. */
  let fault: ExeFault | null = null
  /** `[ai+0x498]`, the clock the give-up's last step stamped when it asked
   * for its skill (0x44A0F2, 0x44A109), or null before it has asked. */
  let giveUpStamp: number | null = null
  /** `[ai+0x490]`, how many times this turn the list has run out
   * (0x441738..0x441741). */
  let exhausted = 0
  /** `[ai+0x4FC]`, the turn's re-think count, and where it last started
   * (lib/game/walkMemory.ts): null before the turn's first think. */
  let rethinks: RethinkCount | null = null
  /** **What the shot's walk remembers across turns** (lib/game/
   * walkMemory.ts): each side's last aimed bearing, the pig each pig last
   * dealt with, and the fallback spots taken. The battle's, so `reset` leaves
   * it. */
  const memory = createWalkMemory()

  // SKIP TURN is fired like any skill, and FIRE is refused in the water
  // (0x467A88, lib/game/mayAct.ts), so a pass decided there becomes the
  // swim out of it.
  const pass = (world: AiWorld): Order =>
    world.swimming ? shore(world) : passOrder(world.acting.holding)

  return {
    decide(world) {
      // The account of THIS decision, filled as the ladder runs: `say` stamps
      // which rung answered, a think pours its list in below.
      const told: Thought = { rung: '?', candidates: [], chose: null, held: false }
      thought = told
      ashoreBound = false
      const say = (rung: string, order: Order): Order => {
        told.rung = rung
        return fault === null ? order : { kind: 'exeFault', fault }
      }
      /** FIRE pressed for the plan: the late drop's gate shuts (`fired`). */
      const pressFire = (rung: string, order: Order): Order => {
        fired = true
        return say(rung, order)
      }

      /** Out of the water before anything else (`ashoreBound`). */
      const swimOut = (): Order => {
        ashoreBound = true
        return say('shore', shore(world))
      }

      // `[ai+0x4E0]`: a crate gone since the last decision was handed to
      // this side (`handed` above).
      const now = world.crates.map((crate) => ({ x: crate.x, z: crate.z }))
      if (lastCrates !== null && lastCrates.some((one) => !now.some((crate) => crate.x === one.x && crate.z === one.z))) {
        handed = true
      }
      lastCrates = now
      if (lastBursts !== null && world.bursts > lastBursts) handed = true
      lastBursts = world.bursts

      // Every pig's body as the field now shows it; a pig gone from the field
      // keeps the last (`bodies` above).
      for (const pig of world.field) bodies.set(pig.id, pig)
      /** A pig's body as the brain now knows it: the field's, or the last the
       * field showed of a pig that has died. */
      const bodyOf = (pig: FieldPig): FieldPig => bodies.get(pig.id) ?? pig

      // A REFUSAL is the world saying no. The first one drops the plan — the
      // ground is not what the route thought it was, or a body is standing
      // in it — and the second gives up on closing in altogether.
      if (world.previous === 'blocked') {
        refusals++
        plan = null
        if (refusals >= REFUSALS_BEFORE_GROUNDED) grounded = true
      }

      // **The fire carried out to its end** (lib/game/fireStep.ts): an aimed
      // weapon's press is counted on its release, `[ai+0x45C]` + 1
      // (0x448E5A..0x448E69), and the late drop's gate shuts. A fire cut short
      // reads no outcome and counts nothing.
      if (shooting !== null) {
        if (world.previous === 'done' && shooting.aimed) {
          presses++
          fired = true
        }
        if (world.previous === 'done' && !shooting.aimed) fireHeld = true
        // Out past 300 after the step back: the aimed flag `[ai+0x111]` is
        // cleared (0x448E29), and the shot's arm aims again from where the
        // pig now stands (0x445BE5, 0x445CFA): the gun's test flights fly
        // once more. Kind 0x20000's arm aims again too (0x445710..0x44574A):
        // a throw it searched is searched again from there.
        if (world.previous === 'reaim') {
          lined = null
          thrown = null
        }
        shooting = null
      }
      // …and the jetpack's take-off carried out to its end: its FIRE
      // (0x446BC6..0x446BD1). A fire cut short pressed nothing.
      if (launching) {
        if (world.previous === 'done') {
          presses = 1
          flown = true
          fired = true
          fireHeld = true
        }
        launching = false
      }
      if (viewing) {
        if (world.previous === 'done') called = true
        viewing = false
      }

      // IN THE WATER a non-swimmer has exactly one thought: THE SHORE.
      if (world.swimming && !world.swims) return swimOut()

      // A grenade of OURS is in the air or rolling: the fire key is the
      // detonator now, and timing it is the whole decision.
      if (world.thrown !== null) {
        const thrown = world.thrown
        // **THE DETONATION WINDOW IS THE WITS DIAL.** Play's spec, whole:
        // "нажимать взрыв — тупёж это плохо, надо в радиусе свина нажимать;
        // тупняк только насколько далеко — на самом краю, что единичку
        // снесёт, или в центре; чем тупее, тем ближе к краю."
        const trigger = BLAST_CORE + (thrown.rim - BLAST_CORE) * (1 - world.wits)
        const near = world.foes.some(
          (foe) => Math.hypot(foe.x - thrown.x, foe.z - thrown.z) <= trigger
        )
        // THE PLAN, not the sensors: the search that aimed the throw
        // already flew it (lib/game/lobSolver.ts), so the press is a CLOCK —
        // the planned flight, wobble applied, plus PRESS_GRACE. A throw that never carried a plan
        // has no "it is down" to wait for: nothing stills a grenade, it bobs
        // until its fuse (`weapons/fire/blast-push-projectile.md` § A grenade
        // lying on the ground, 0x4322C7), and the exe's own wait holds on the
        // projectile list while one is live — state 1, on its fuse
        // (`turns/aftermath.md` § `0x436DD0`, 0x436DE5..0x436E00). So it is
        // watched until it leaves the list, pressed only on a foe.
        const due = press !== null && thrown.age >= press + PRESS_GRACE
        return due || near
          ? pressFire('detonate', { kind: 'fire' })
          : say('fuse', { kind: 'watch' })
      }

      const me = world.acting
      /** 0x448860 handed `at`, as the hands carry it out
       * (lib/game/faceStep.ts): the turn on the spot, the hull's in a vehicle. */
      const faceOrder = (at: { x: number; z: number }): Order => ({
        kind: 'face',
        at: { x: at.x, z: at.z },
        mount: me.inside === null ? null : me.inside.mount
      })

      // **THE TARGET, the exe's pick at the turn's first think** (lib/game/
      // targetPick.ts; `ai/walk-choice.md` § The opening target).
      const self = world.field.find((pig) => pig.id === me.id)
      if (self === undefined) return say('pass-unlisted', pass(world))
      /** The picker 0x448F70(pig, head) on the turn's list. */
      const pickOff = (enemies: EnemyList, head: boolean): FieldPig | null => {
        const pick = pickTarget({
          field: world.field,
          me: self,
          list: enemies,
          carrying: me.carrying,
          players: world.players,
          head,
          aside: asideOf(memory, self.side)
        })
        const found = pick === null ? null : bodyOf(pick.target)
        words = found === null ? NO_WORDS : bodyPoint(found)
        return found
      }
      /** The fresh reset's enemy list (0x4444BA), built with the side's
       * set-aside pig, which the reset clears only after it (0x444582). */
      const freshList = (): EnemyList => {
        const built = enemyList(world.field, self, asideOf(memory, self.side))
        memory.aside.delete(self.side)
        return built
      }
      if (list === null) {
        list = freshList()
        chosen = pickOff(list, false)
      }
      let enemies = list

      /** A think's list on the target with `mask` (lib/game/plan.ts): every
       * think is the turn's first or a re-think (`[ai+0x4FC]`,
       * lib/game/walkMemory.ts). */
      const listOn = (mask: number): Plan | null => {
        rethinks = rethought(rethinks, me)
        // The reset 0x444380 inside it clears the late drop's latch
        // (0x44444D) and the press (0x444409; 0x444700 clears `[ai+0x460]`).
        dropped = false
        fired = false
        fireHeld = false
        presses = 0
        ashore = false
        coin = null
        stamped = false
        jet = freshJetMemory()
        viewed = false
        called = false
        return listed(mask)
      }
      /** The list-and-sort alone, with no reset and no count: the think
       * 0x441860 with `[ai+0x110]` already set (0x441874..0x44187C). */
      const listed = (mask: number): Plan | null => {
        const thinking = thinkList({
          world,
          me: self,
          target: chosen,
          mask,
          picked,
          cratesCounted,
          aside: asideOf(memory, self.side),
          flown,
          scriptPoint
        })
        cratesCounted = thinking.cratesCounted
        const sorted = thinking.list
        told.candidates = candidatesOf(sorted)
        return hasPlan(sorted) ? { list: sorted, cursor: 0 } : null
      }
      /** A friend as the target, as the think and the re-think test it
       * (0x4418CD..0x4418FF, 0x444774..0x4447AC): not in state 8, of this
       * side, not the pig itself, not inside. A dead friend whose corpse
       * still lies, 6 or 7, passes (`ai/dying-target.md` § Empty list on a
       * dead target). */
      const friendTarget = (): boolean =>
        chosen !== null &&
        !world.gone.includes(chosen.id) &&
        chosen.side === self.side &&
        chosen.id !== self.id &&
        chosen.inside === null
      /** The turn runs out of plans: `spent`, and whether the answer that ran
       * it out is the give-up's request (`gaveUp`). */
      const runOut = (request: boolean): null => {
        spent = true
        gaveUp = request
        return null
      }
      /**
       * **A list that came out empty** (0x4418B5..0x441929, the re-think's
       * 0x444774..0x4447D9): a friend as the target gives way to the head of
       * the enemy list, `0x448F70(pig, 1)`, and the think runs again with the
       * full mask; any other target ends the turn in SKIP TURN, the give-up
       * 0x449FC0(1). Only that first answer is the request: after a friend
       * the SKIP TURN is the think's (0x441914). An empty enemy list has 0 for
       * its head, stored all the same (0x44948E..0x449496): the think answers
       * nothing this step, and the next step's think lists on no target, its
       * lister running the picker 0x448F70(pig, 0) first (0x441A62..0x441A70;
       * `ai/plan-list.md` 4).
       */
      const emptied = (): Plan | null => {
        const enemy = !friendTarget()
        while (friendTarget()) {
          chosen = pickOff(enemies, true)
          if (chosen === null) return null
          const again = listOn(THINK_MASK)
          if (again !== null) return again
        }
        return runOut(enemy)
      }
      /**
       * **The re-think 0x444740** with `mask` on the target (`ai/late-drop.md`
       * § The re-think). An empty list (0x444774..0x4447D9) on a friend takes
       * the head of the enemy list, `[ai+0x4FC]` one back, and the think after
       * it lists with the full mask with no reset of its own, so a late
       * drop's latch set after it stays set; none found there is SKIP TURN
       * (0x441914). On anything else it is the give-up 0x449FC0(1): SKIP TURN.
       * A head of 0 answers nothing, as the think's does (`emptied`), and the
       * next step's think lists on no target (0x4447B0..0x4447CB). A re-think
       * on the target 0 is the fresh one (`rethinkFresh`, 0x4444AA).
       */
      const rethink = (mask: number): Plan | null => {
        if (chosen === null) return rethinkFresh(mask)
        const found = listOn(mask)
        if (found !== null) return found
        if (!friendTarget()) return runOut(true)
        if (rethinks !== null) rethinks = { count: rethinks.count - 1, from: rethinks.from }
        chosen = pickOff(enemies, true)
        if (chosen === null) return null
        const again = listed(THINK_MASK)
        return again === null ? runOut(false) : again
      }
      /** **The re-think with kind 0x20000**: what can be used from where the
       * pig stands, on the target. */
      const standRethink = (): Plan | null => rethink(Kind.Stand)
      /**
       * **A re-think that starts with the target 0** (`ai/rethink-no-target.md`
       * § A re-think that starts with 0): the reset takes its fresh arm, as the
       * turn's first think does (0x4444AA → 0x4444B8..0x444588) — the enemy
       * list built again from the pigs as they now are, the set-aside pig
       * cleared, the re-think count started again where the pig stands, the
       * shot's walk flag, the crate handed, the skill just picked up
       * (0x444552), the crates priced and the run-outs cleared — and the lister's picker 0x448F70(pig, 0) takes the
       * target before anything is listed (0x441A62..0x441A70). With no one to
       * pick the lister answers 0 and the re-think reads its target's state
       * through 0, where the exe faults and the program ends (0x44477C;
       * lib/game/exeFault.ts). The patch `rethinkTarget` tests the target first,
       * as the think does (0x4418C9), and gives up as the re-think does on any
       * other empty list, 0x449FC0(1) (0x4447CE): SKIP TURN.
       *
       * **The ways in**, each the exe's own (docs/facts/exe-fixes.md): the
       * re-think after a heal by hand (0x446C54), a PILLBOX's (0x445047), a
       * crate's (0x445489) and the give-up's two (0x44A06F and 0x44A086 to get
       * out, 0x44A0B5 on the head of its list). A laid charge's (0x4462AD) takes
       * the head too, of a list that holds the enemy the charge was for. A THINK
       * on no target is none: it tests for it (0x4418C9 → 0x441914), below.
       */
      const rethinkFresh = (mask: number): Plan | null => {
        list = freshList()
        enemies = list
        rethinks = null
        shotWalked = false
        scriptPoint = false
        handed = false
        picked = null
        cratesCounted = 0
        exhausted = 0
        jetTook = false
        flown = false
        chosen = pickOff(enemies, false)
        if (chosen === null) {
          // exe: 0x44477C — no request, the exe faults before it answers.
          if (!world.patches.rethinkTarget) fault = RETHINK_NO_TARGET
          // exe-fix: 0x4418C9 → 0x441914, here 0x4447CE.
          return runOut(world.patches.rethinkTarget)
        }
        return rethink(mask)
      }
      /**
       * **The give-up 0x449FC0(0)** (`ai/inside.md` § A failed plan, and the
       * give-up): the next target off the list, and a re-think on it with
       * 0x2043. With the list spent, the target is 0 (0x44A023), and a pig
       * inside with a slot of 19..34 that has an amount (0x44A990) re-thinks
       * with that target to get out, 0x100 in a building and 0x400 in a
       * vehicle (0x44A042..0x44A086), the mask alone pricing a getting out of
       * 0 at 10000 (lib/game/leavePrice.ts); any other takes the head of the
       * enemy list, `[ai+0x3CC]`, for a re-think with 0x20000 — unless the
       * plan last dropped, `dropping`, was of that kind already — and only
       * then skips (0x44A092..0x44A0B5).
       */
      const giveUpTarget = (dropping: Kind): Plan | null => {
        const next = giveUp(enemies, chosen === null ? null : chosen.id)
        chosen = next === null ? null : bodyOf(next)
        if (chosen !== null) {
          words = bodyPoint(chosen)
          return listOn(GIVE_UP_MASK) ?? emptied()
        }
        const lobs = me.carrying.some((slot) => slot.skill >= 19 && slot.skill <= 34 && slot.amount !== 0)
        if (me.inside !== null && lobs) {
          return rethinkFresh(me.inside.mount === 'building' ? Kind.OutOfBuilding : Kind.OutOfVehicle)
        }
        // The give-up's last step: its request (0x44A09C → 0x44A0C1).
        if (dropping === Kind.Stand) return runOut(true)
        const head = enemies.entries[0] ?? null
        chosen = head === null ? null : bodyOf(head)
        return standRethink()
      }
      /**
       * **An arm's answer through the turn's tail** (`ai/skip-turn-dealt.md`;
       * 0x441817..0x44183F). The executor hands back every arm's answer as
       * it is (0x444244..0x44437A), and each arm the answer of its re-think or
       * its give-up (all but a charge's, which answers the record's address,
       * 0x4462B2). When that answer is the request for 65 SKIP TURN — not 55
       * HIDE, 0x441817 — the turn runs the give-up once more, which with the
       * request made changes no target (0x449FEA), and writes `[pig+0x80]`:
       * the target as it is, no one when the list is spent (0x44183F;
       * lib/game/walkMemory.ts). The think's own empty list answers the turn
       * directly (0x4415F3), and the turn's own re-think and give-up
       * likewise (0x4417A5, 0x441783, 0x4417B1): none of them writes it.
       */
      const armAnswer = (answer: Plan | null): Plan | null => {
        if (answer === null && gaveUp && giveUpSkill(me.rank, me.inside === null) === SKILL.SKIP_TURN) {
          memory.dealt.set(me.id, chosen === null ? null : chosen.id)
        }
        return answer
      }

      // **A TARGET THAT DIES IS KEPT** (`ai/dying-target.md`): nothing of the
      // computer's turn reads its target's state but the friend test on an
      // empty list (`friendTarget`) and the tests for a pig inside, so the
      // plan it holds goes on against the body (`bodyOf`), and it never turns
      // to a new target because the old one died.
      if (chosen !== null) chosen = bodyOf(chosen)

      /** The arm's state for a fresh plan entry. */
      const freshEntry = (): void => {
        armWalked = false
        arrived = false
        laid = false
        shotWalkOut = false
        triedAgain = false
        crateCopy = null
      }

      // **THE LATE DROP** (`ai/late-drop.md` § The gate, 0x44165C..0x4416CB),
      // on a step with a plan, before its arm runs: with 500 hundredths or
      // less left (800 inside a building or a vehicle), no late drop since
      // the last re-think, FIRE not pressed for the plan, nothing in hand and
      // the pig not swimming, ANY plan is dropped for the re-think with kind
      // 0x20000, the latch is set, and the step does nothing more. The seat
      // cuts an order still going at the same moment (lib/game/battle/
      // machine.ts, `lateDroppable`).
      if (
        plan !== null &&
        !dropped &&
        !fired &&
        me.holding === null &&
        !world.swimming &&
        lateInTurn(world.timeLeft, me.inside !== null)
      ) {
        plan = standRethink()
        dropped = true
        freshEntry()
        return say('late', { kind: 'watch' })
      }

      if (plan === null && !spent) {
        // **THE THINK** (0x441860): the list-and-sort with the full mask
        // 0x27D3 on the target, and the plan its head. On no target the
        // lister runs the picker 0x448F70(pig, 0) on the turn's list first
        // (0x441A62..0x441A70), and lists nothing when it finds nobody
        // (0x441A83..0x441A97): the empty list on no target, SKIP TURN
        // (0x4418C9 → 0x441914).
        if (chosen === null) chosen = pickOff(enemies, false)
        plan = chosen === null ? null : listOn(THINK_MASK)
        if (plan === null) plan = emptied()
        freshEntry()
        // A friend's empty list whose enemy head was 0: nothing this step,
        // the think again on the next (`emptied`).
        if (plan === null && !spent) return say('think-again', { kind: 'watch' })
      } else if (plan !== null) {
        // The plan HOLDS, and `candidates` stays EMPTY on purpose: the list
        // was told the decision it was made.
        told.held = true
      }
      if (plan === null) {
        // SKIP TURN. `[pig+0x80]` is written only where an arm handed the
        // request to the turn (`armAnswer`), never here.
        if (world.swimming) return say('pass-nothing', pass(world))
        // **The give-up's last step** (lib/game/giveUpStep.ts): 65 SKIP TURN,
        // or 55 HIDE for classes 8..10 on foot, asked for; in hand, FIRE once
        // more than a second has passed and `Pig::MayAct` agrees.
        const last = giveUpStep({
          rank: me.rank,
          onFoot: me.inside === null,
          holding: me.holding,
          clock: world.clock,
          stamp: giveUpStamp,
          mayAct: world.mayAct
        })
        if (last.kind === 'hold') {
          giveUpStamp = last.stamp
          return say('pass-nothing', { kind: 'hold', skill: last.skill })
        }
        if (last.kind === 'wait') return say('pass-wait', { kind: 'watch' })
        return say('pass-nothing', { kind: 'fire' })
      }
      const held: Plan = plan
      const entry = planEntry(held)
      told.chose = told.candidates[held.cursor] ?? candidatesOf([entry])[0]

      /**
       * **The computer's fire for `aim`** (lib/game/fireStep.ts): the room
       * test measures to the controller's target `[ai+0x3C4]`
       * (0x448DEC), and the step back it may lead to reads the coin
       * `[ai+0x504]` (lib/game/stepBack.ts), tossed here when an unaimed
       * weapon stands under 300 from it.
       */
      const fireOrder = (aim: FireAim, wait: boolean): Order => {
        const near = !aim.aimed && chosen !== null && exeDistance(me, chosen) < ROOM
        if (near && coin === null) coin = turnCoin(world.roll())
        return {
          kind: 'shoot',
          aim,
          wait,
          target: chosen === null ? null : { x: chosen.x, y: chosen.y, z: chosen.z },
          coin
        }
      }

      // **The fire's own steps, handed back by the arm that ran it**
      // (lib/game/actuator.ts, `FireEnd`). The step back found the pig's own
      // tile water, a wall or a mine: its re-think with the blows, on the
      // target (0x44AAC7..0x44AACC through 0x448E09 and the arm's call).
      if (world.previous === 'rethink') {
        plan = armAnswer(rethink(BLOWS_MASK))
        freshEntry()
        return say('fire-step-back-rethink', { kind: 'watch' })
      }
      // The gun or the hull did not turn: the get-out arm with the shot's
      // record, 0x445130 from a building or 0x4452C0 from a vehicle
      // (0x448C72..0x448CA0; lib/game/leaveArm.ts): the door with nothing in
      // hand, else nothing this step and the fire again on the next.
      if (world.previous === 'getOut') {
        const seat = me.inside
        if (seat === null) throw new Error('the fire got out of a mount the pig is not in')
        const answer = leaveArm({
          kind: seat.mount === 'building' ? Kind.OutOfBuilding : Kind.OutOfVehicle,
          seat: { mount: seat.mount },
          holding: me.holding !== null
        })
        if (answer.kind === 'door') return say('fire-get-out', { kind: 'door', skill: answer.skill })
        if (answer.kind === 'wait') return say('fire-get-out-wait', { kind: 'watch' })
        throw new Error('the fire’s get-out found the pig out of its mount')
      }

      // **THE RE-PLAN** (`ai/kind-10000-inside.md` § The re-plan 0x444237): with
      // FIRE not pressed for the plan and its target's body off the words, the
      // executor stores the new place, re-thinks on the plan's own kind alone
      // and runs no arm on this call (0x44410A..0x444243), whatever the kind.
      // The words are stored first, so the re-think is not repeated by a list
      // that comes out empty: on a friend the whole think is made, here on this
      // same call, on an enemy the turn is given up (`rethink`), its answer the
      // arm's.
      // Not while the pig is on its way home, where the executor is not called.
      if (chosen !== null && !fired && !fireHeld && !called && !world.goingHome && offWords(words, bodyPoint(chosen))) {
        words = bodyPoint(chosen)
        // A walk to shoot that was still out never ended, so `[ai+0x47C]` is not
        // set yet (0x447D7A) and the next plan may walk.
        if (shotWalkOut) shotWalked = false
        shotWalkOut = false
        // The reset clears the aimed flag (0x4443EA): the next arm aims again and
        // draws its error again (0x446D8B; 0x446DD3 for a kind-0x20000 plan with
        // no solution).
        error = null
        plan = armAnswer(rethink(entry.deed.kind))
        freshEntry()
        return say('replan', { kind: 'watch' })
      }

      /**
       * **−2 from an arm**: the plan is dropped for the next in the list
       * (0x4416E4..0x441729). With none left (`[ai+0x490]`): the second time
       * in a turn `[pig+0x80]` is the target and the target is given up
       * (0x44174F..0x4417B1); the first time a pig in a building gives it up
       * at once (0x44178F) and any other thinks again on it with kind 0x10000
       * alone (0x441798), the target once more at 10000 (lib/game/
       * targetArm.ts).
       */
      const dropPlan = (rung: string): Order => {
        const next = nextPlan(held.list, held.cursor)
        if (next !== null) {
          plan = { list: held.list, cursor: next }
          freshEntry()
          return say(rung, { kind: 'watch' })
        }
        exhausted++
        if (exhausted >= 2) {
          memory.dealt.set(me.id, chosen === null ? null : chosen.id)
          plan = giveUpTarget(entry.deed.kind)
        } else if (me.inside !== null && me.inside.mount === 'building') {
          plan = giveUpTarget(entry.deed.kind)
        } else {
          plan = listOn(RETRY_MASK) ?? emptied()
        }
        freshEntry()
        return say(rung, { kind: 'watch' })
      }

      // **A CRATE, kind 0x40** (lib/game/crateWalk.ts): the walk to it with
      // radius 20 (0x445434) and the pickup on the way (lib/game/scenery.ts).
      // With the side already handed a crate it is there without walking
      // (`[ai+0x4E0]`, 0x4453DD); past its walk the walk answers "there" at
      // once (`[ai+0x43C]` below 0). No path is −2.
      if (entry.deed.kind === Kind.Crate) {
        const crate = entry.deed.crate
        if (crate === null) throw new Error('a crate plan names no crate')
        // The first call copies the slots (0x449D90 at 0x4453D8).
        if (crateCopy === null) crateCopy = copySlots(me.carrying)
        if (handed || armWalked) {
          // **AT THE CRATE**: a new target off the picker 0x448F70(pig, 0)
          // (0x44544B); `[pig+0x7C]` = 1 and `[pig+0x80]` that target
          // (0x445454, 0x445464; lib/game/walkMemory.ts); the shot's walk
          // flag `[ai+0x47C]` cleared, so a shot after it may walk again
          // (0x44546C); the skill the slots gained since the copy,
          // `[ai+0x4E4]` (0x449DE0 at 0x445473..0x445478), which this
          // re-think already prices; and the re-think with every kind but
          // the crates, 0xFFBF, its answer the arm's (0x445481..0x445489).
          chosen = pickOff(enemies, false)
          memory.dealt.set(me.id, chosen === null ? null : chosen.id)
          shotWalked = false
          picked = gainedSkill(crateCopy, me.carrying)
          plan = armAnswer(rethink(CRATE_THERE_MASK))
          freshEntry()
          return say('crate-there', { kind: 'watch' })
        }
        armWalked = true
        const order = crateWalk(world, crate)
        if (order !== null) return say('walk-to-crate', order)
        return dropPlan('crate-no-path')
      }

      // **INTO A BUILDING OR A VEHICLE, kinds 0x80 and 0x200**
      // (lib/game/boardArm.ts; `ai/executor-arms.md` § The arms, 0x444FE0 and
      // 0x4451C0).
      if (entry.deed.kind === Kind.IntoBuilding || entry.deed.kind === Kind.IntoVehicle) {
        const kind = entry.deed.kind
        const named = entry.deed.mount
        if (named === null) throw new Error(`a kind-${kind} plan names no mount`)
        // Null: destroyed since the think, the record's pointer left to a freed
        // object (`ai/plan-mount-freed.md`).
        const spot = world.mounts.find((one) => one.id === named.id) ?? null
        const inside = me.inside
        const answer = boardArm({
          kind,
          named: named.id,
          mount: spot,
          seat: inside === null ? null : { mount: inside.mount, id: inside.id },
          doorBuilding: world.doors.building,
          doorVehicle: world.doors.vehicle,
          holding: me.holding !== null
        })
        if (answer.kind === 'giveUp') {
          // 0x449FC0(0) (0x445057): the next target, and its re-think.
          plan = armAnswer(giveUpTarget(kind))
          freshEntry()
          return say('board-give-up', { kind: 'watch' })
        }
        if (answer.kind === 'face') {
          // 0x448860(record, 0): facing the target `[ai+0x3C4]`.
          if (chosen === null) throw new Error(`a kind-${kind} plan held with no target`)
          if (faceTurn(me, chosen) !== null) return say('board-face', faceOrder(chosen))
          if (answer.head) chosen = pickOff(enemies, true)
          plan = armAnswer(rethink(answer.mask))
          freshEntry()
          return say('board-rethink', { kind: 'watch' })
        }
        if (answer.kind === 'door') return say('door', { kind: 'door', skill: answer.skill })
        if (answer.kind === 'wait') return say('board-wait', { kind: 'watch' })
        // The walk to a destroyed mount: −2 on the PC whatever it reads, the plan
        // dropped for the next (0x4416E4; `ai/plan-mount-freed.md`). The walk
        // patch drops it the same (docs/facts/exe-fixes.md).
        if (answer.kind === 'freed') return dropPlan('board-freed')
        // The walk: past it, it answers "there" at once (`[ai+0x43C]` below 0,
        // `ai/walk.md` § The walk, step 1) — −2 for a building, the plan kept
        // and nothing done for a vehicle.
        if (armWalked) return answer.thereDrops ? dropPlan('board-there') : say('board-there', { kind: 'watch' })
        armWalked = true
        const order = walkOrder(world, answer.to, answer.radius, { mount: answer.keep }, {
          mount: kind === Kind.IntoBuilding ? 'building' : 'vehicle',
          id: answer.keep
        })
        if (order !== null) return say('walk-to-board', order)
        return dropPlan('board-no-path')
      }

      // **OUT OF A BUILDING OR A VEHICLE, kinds 0x100 and 0x400**
      // (lib/game/leaveArm.ts; `ai/executor-arms.md` § The arms, 0x445130 and
      // 0x4452C0): the door from where it sits, then the walk of 0x447A50 for
      // the mount it left (lib/game/leaveWalk.ts), and on its −1 the re-think
      // with 0x2043.
      if (entry.deed.kind === Kind.OutOfBuilding || entry.deed.kind === Kind.OutOfVehicle) {
        const kind = entry.deed.kind
        const named = entry.deed.mount
        if (named === null) throw new Error(`a kind-${kind} plan names no mount`)
        const answer = leaveArm({
          kind,
          seat: me.inside === null ? null : { mount: me.inside.mount },
          holding: me.holding !== null
        })
        if (answer.kind === 'door') return say('leave-door', { kind: 'door', skill: answer.skill })
        if (answer.kind === 'wait') return say('leave-wait', { kind: 'watch' })
        // The range test reads `[ai+0x3C4]` (0x447BF8); a plan is never made
        // with none (plan.ts).
        if (chosen === null) throw new Error(`a kind-${kind} plan held with no target`)
        // Null: destroyed since the think (lib/game/leaveWalk.ts).
        const spot = world.mounts.find((one) => one.id === named.id) ?? null
        if (!armWalked) {
          armWalked = true
          const engine = me.fallback
          const walk = leaveWalk(world, chosen, named.id, spot, {
            aimed: memory.aimed.get(self.side) ?? null,
            count: rethinks === null ? 0 : rethinks.count,
            dealt: dealtBy(memory, me.id),
            fallback: fallbackNow(engine, memory.taken.get(me.id))
          })
          // The map script's chooser took the spot (0x44851C..0x448525), and
          // its answer is `[ai+0x4F8]` (0x447BDB), which this arm does not
          // test (0x44519D..0x4451AD).
          if (walk.fallback.ended === -1) memory.taken.set(me.id, engine.ended)
          scriptPoint = walk.scriptPoint
          if (walk.order !== null) return say('walk-out', walk.order)
          // A point with no path to it: the walk's −2 made −1, `[ai+0x47C]`
          // set (0x447D48..0x447D7A). No point at all is −1 with the flag left
          // as it was (0x447D07 → 0x447AB2).
          if (walk.point !== null) shotWalked = true
        } else {
          // The walk there: 0x448860(record, the mount) turns the pig to face
          // what it left before the walk answers −1, `[ai+0x47C]` set
          // (0x447D57..0x447D7A).
          if (spot !== null && faceTurn(me, spot) !== null) return say('leave-face', faceOrder(spot))
          shotWalked = true
        }
        // −1: the arm re-thinks as a pig on foot (0x44519D..0x4451AD,
        // 0x44532D..0x44533D).
        plan = armAnswer(rethink(OUT_MASK))
        freshEntry()
        return say('leave-rethink', { kind: 'watch' })
      }

      // **THE TARGET ONCE MORE, kind 0x10000** (lib/game/targetArm.ts;
      // `ai/executor-arms.md` § The arms, 0x4448A0): in a building the
      // give-up, otherwise the walk of a shot toward the target, and on its −1
      // the re-think with 0x2003.
      if (entry.deed.kind === Kind.Target) {
        if (me.inside !== null && me.inside.mount === 'building') {
          // 0x449FC0(0) (0x4448A8..0x4448BF). The plan last dropped,
          // `[ai+0x3A4]`, is the one whose list ran out into this plan: a
          // think's, never of kind 0x20000 (`ai/kind-10000-inside.md`).
          plan = armAnswer(giveUpTarget(Kind.Target))
          freshEntry()
          return say('target-give-up', { kind: 'watch' })
        }
        // The record's `+8` is the target the re-think listed on, which only
        // a re-think, making a new plan, changes.
        if (chosen === null) throw new Error('a kind-0x10000 plan held with no target')
        if (!armWalked) {
          armWalked = true
          const engine = me.fallback
          const walk = targetWalk(world, chosen, {
            aimed: memory.aimed.get(self.side) ?? null,
            count: rethinks === null ? 0 : rethinks.count,
            dealt: dealtBy(memory, me.id),
            fallback: fallbackNow(engine, memory.taken.get(me.id))
          })
          // The map script's chooser took the spot (0x44851C..0x448525), and
          // its answer is `[ai+0x4F8]` (0x447BDB).
          if (walk.fallback.ended === -1) memory.taken.set(me.id, engine.ended)
          scriptPoint = walk.scriptPoint
          if (walk.order !== null) return say('walk-to-target', walk.order)
        } else {
          // The walk there: 0x448860(record, 0) turns the pig to face the
          // target before the walk answers −1 (0x447D57..0x447D5F).
          if (faceTurn(me, chosen) !== null) return say('target-face', faceOrder(chosen))
        }
        // −1 with the map script's point taken, `[ai+0x4F8]`: the byte
        // cleared and a re-think with the buildings alone, 0x80
        // (0x4448DB..0x4448F7; lib/game/scriptPoint.ts).
        if (scriptPoint) {
          scriptPoint = false
          plan = armAnswer(rethink(TARGET_SCRIPT_MASK))
          freshEntry()
          return say('target-script-rethink', { kind: 'watch' })
        }
        // −1 otherwise: `[ai+0x47C]` = 0, a shot may walk again, and the
        // re-think with 0x2003 (0x444901..0x444913).
        shotWalked = false
        plan = armAnswer(rethink(AGAIN_MASK))
        freshEntry()
        return say('target-rethink', { kind: 'watch' })
      }

      // **50 JETPACK, kind 0x2000** (lib/game/jetpackArm.ts;
      // `ai/jetpack-arm.md`): the walk to the point the scorer chose, radius
      // 20 — on the PC refused, so the take-off from where the pig stands —
      // the turn onto it and FIRE, the let-go, the canopy steered toward the
      // point, and on landing the plan dropped or a re-think with 0xC3.
      if (entry.deed.kind === Kind.Special && entry.deed.skill === SKILL.JETPACK) {
        const point = entry.deed.point
        // The scorer keeps a jetpack only with a spot, which writes the point
        // (lib/game/specialPrice.ts, `priceSpecial`).
        if (point === null) throw new Error('a jetpack plan carries no point')
        const ask = (): JetAsk => ({
          took: jetTook,
          handed,
          walked: armWalked,
          presses,
          flown,
          me,
          point,
          ride: world.jet !== null,
          aloft: world.jet !== null,
          clock: world.clock,
          holding: me.holding,
          cells: world.cells()
        })
        let step = jetStep(ask(), jet)
        if (step.kind === 'walk') {
          armWalked = true
          // The record's `+8` is the walk's `keep` (0x44688F): the target, or
          // a crate the search rings nothing for (lib/game/crateWalk.ts).
          const keep = entry.deed.target === null ? null : pigKeep(entry.deed.target)
          const order = walkOrder(world, step.to, step.radius, keep, null)
          if (order !== null) return say('walk-to-take-off', order)
          // No path: straight on to the take-off, the same frame (0x4468DA).
          jetTook = true
          step = jetStep(ask(), jet)
        }
        if (step.kind === 'walk') throw new Error('the jetpack arm walks again past its walk')
        if (step.kind === 'there') {
          jetTook = true
          return dropPlan('jet-there')
        }
        if (step.kind === 'drop') return dropPlan('jet-flown')
        if (step.kind === 'launch') {
          launching = true
          const wait = !stamped
          stamped = true
          return say(
            'take-off',
            fireOrder({ bearing: step.bearing, pitch: JET_PITCH, charge: 0, skill: SKILL.JETPACK, aimed: false, mount: null }, wait)
          )
        }
        if (step.kind === 'fly') return say('jet-fly', { kind: 'keys', walk: 0, turn: 0 })
        if (step.kind === 'letGo') {
          presses = 2
          return pressFire('jet-let-go', { kind: 'fire' })
        }
        if (step.kind === 'steer') return say('jet-steer', { kind: 'keys', ...keysOf(step.bit) })
        if (step.kind === 'down') {
          presses = 0
          return say('jet-down', { kind: 'watch' })
        }
        // Down with the hand changed: a re-think with 0xC3 on the target. The
        // skill just picked up it writes first, `[ai+0x4E4]` (0x446B16), is
        // not: 0x449DE0 compares against the crate arm's last copy,
        // `[ai+0x49C]`, which no reading follows outside a crate plan
        // (docs/facts/computer-jetpack.md).
        plan = armAnswer(rethink(LANDED_MASK))
        freshEntry()
        return say('jet-rethink', { kind: 'watch' })
      }

      // **34, 57, 58 and 59, kind 0x2000** (lib/game/targetingArm.ts;
      // `ai/targeting-arm.md`): the targeting view worked as a player works
      // it, whatever the pig sits in, one order of the hands from the taking
      // of the weapon to the press, or to 34's gauge let go. It never gives the
      // plan up, and answers nothing after it.
      if (entry.deed.kind === Kind.Special && TARGETED.has(entry.deed.skill)) {
        if (called) return say('view-called', { kind: 'watch' })
        // FIRE is refused in the water (0x467A88).
        if (world.swimming) return swimOut()
        // G (0x44646C..0x44652F): the record's packed point, on the ground
        // there, or the target's own body.
        const spot = entry.deed.point
        let point: TargetPoint
        if (spot !== null) point = { x: spot.x, z: spot.z, height: sampleHeight(world.cells(), spot.x, spot.z) }
        else {
          const body = bodyOf(pigOf(entry))
          point = { x: Math.trunc(body.x), z: Math.trunc(body.z), height: exeBodyY(body.y) }
        }
        const fresh = !viewed
        viewed = true
        viewing = true
        return say('target-view', { kind: 'target', skill: entry.deed.skill, point, fresh })
      }

      // The target's body on this step, not the think's copy: the shot's arm
      // reads it there (0x445A34..0x445ADF), and so do the late drop's
      // (0x4455F9..0x4456A0), the blow's (0x444D16..0x444D66) and the
      // charge's (0x4460EF..0x446165).
      const target = bodyOf(pigOf(entry))
      const skill = entry.deed.skill
      const dx = target.x - me.x
      const dz = target.z - me.z
      const distance = Math.hypot(dx, dz)

      // **A HEAL, kind 0x10** (0x446BF0; `ai/executor-arms.md` § The arms):
      // 17 MEDIC DART and 33 MEDICINE BALL run the shot's arm 0x445820
      // (0x446C5E..0x446CA7), 52 HEALING HANDS the blow's 0x444CF0
      // (0x446C6B..0x446C7A), and once its FIRE is counted the arm steps
      // back or thinks again (lib/game/healArm.ts).
      const heal = entry.deed.kind === Kind.Heal
      const byHand = heal && skill === SKILL.HEALING_HANDS

      if (byHand && presses > 0) {
        const tossed = (): TurnBit => {
          if (coin === null) coin = turnCoin(world.roll())
          return coin
        }
        const next = afterHeal({ mayAct: world.mayAct, me, friend: target, cells: world.cells(), coin: tossed })
        if (next.kind === 'stand') return say('heal-stand', { kind: 'watch' })
        if (next.kind === 'back') {
          return say('heal-step-back', {
            kind: 'stepBack',
            turn: next.turn === null ? 0 : next.turn === TurnBit.Left ? -1 : 1
          })
        }
        // Far enough: the head of the enemy list (0x448F70(pig, 1)) and a
        // re-think with 0x2053; on a shut tile of its own, the step back's
        // re-think with the blows on the friend.
        if (next.kind === 'rethinkHead') chosen = pickOff(enemies, true)
        plan = armAnswer(rethink(next.kind === 'rethinkHead' ? HEALED_MASK : BLOWS_MASK))
        freshEntry()
        return say(next.kind === 'rethinkHead' ? 'heal-rethink' : 'heal-step-back-rethink', { kind: 'watch' })
      }

      // **A BLOW, kind 2** (lib/game/blowWalk.ts): 300 or more off the target
      // the arm walks to it, radius 200, once a plan (0x444EB7..0x444EDD).
      if (entry.deed.kind === Kind.Blow || byHand) {
        if (!armWalked && blowWalks(me, target)) {
          armWalked = true
          arrived = true
          const order = blowWalk(world, target)
          if (order !== null) return say('walk-to-strike', order)
          return dropPlan('blow-no-path')
        }
        if (world.swimming) return swimOut()
        // Nearer than 300 it turns to face the target, and facing is there
        // (0x448860, 0x444EEB); farther, past its walk, the walk answers
        // "there" at once, and on the call the walk answered it the arm is
        // there without facing (0x444EF9).
        const there = arrived || blowWalks(me, target)
        arrived = false
        if (!there && faceTurn(me, target) !== null) return say('face', faceOrder(target))
        // There: a target more than 300 apart in height is given up for the
        // next plan (0x444F65..0x444F73); otherwise the skill in hand
        // (0x444F82..0x444F96), then the blow (0x444FA5..0x444FB8).
        if (blowTooHigh(me, target, world.mounts)) return dropPlan('blow-too-high')
        if (me.holding !== skill) return say('hold', { kind: 'hold', skill })
        // No `Pig::MayAct`, no FIRE this step (0x444FA8 → 0x444FC7).
        if (!world.mayAct) return say('strike-wait', { kind: 'watch' })
        // 52's FIRE counts `[ai+0x45C]` (0x446C7F..0x446C8D).
        if (byHand) presses++
        return pressFire('strike', { kind: 'fire' })
      }

      // **A MINE OR A CHARGE, kind 0x2000 with 35..38** (lib/game/chargeArm.ts;
      // `ai/executor-arms.md` § The arms, 0x446010): the walk to the target
      // with radius 340, there the skill in hand and FIRE, and after it the
      // step back within 3072, a stand while the charge's wait runs, or the
      // head of the enemy list and a re-think with 0x2043.
      if (entry.deed.kind === Kind.Special && isCharge(skill)) {
        const tossed = (): TurnBit => {
          if (coin === null) coin = turnCoin(world.roll())
          return coin
        }
        const step = chargeStep({
          skill,
          laid,
          presses,
          ashore,
          walked: armWalked,
          me,
          // No charge record carries a point: the scorer packs one only for
          // 50, 57 and 34 (`ai/executor-arms.md` § What was searched).
          goal: chargeGoal(null, target),
          swimming: self.swimming,
          holding: me.holding,
          mayAct: world.mayAct,
          waiting: world.chargeWait,
          cells: world.cells(),
          coin: tossed
        })
        if (step.kind === 'walk') {
          armWalked = true
          const order = walkOrder(world, step.to, step.radius, pigKeep(target), null)
          if (order !== null) return say('walk-to-lay', order)
          return dropPlan('lay-no-path')
        }
        if (step.kind === 'stand') return say('lay-stand', { kind: 'watch' })
        if (step.kind === 'hold') return say('hold', { kind: 'hold', skill: step.skill })
        if (step.kind === 'press') {
          presses = step.presses
          laid = true
          return pressFire('lay', { kind: 'fire' })
        }
        if (step.kind === 'count') {
          presses = 2
          return say('lay-count', { kind: 'watch' })
        }
        if (step.kind === 'back') {
          return say('lay-step-back', {
            kind: 'stepBack',
            turn: step.turn === null ? 0 : step.turn === TurnBit.Left ? -1 : 1
          })
        }
        if (step.kind === 'face') {
          // 0x448860(record, 0): facing the target `[ai+0x3C4]`; faced, the
          // latch cleared and 0 (0x446325..0x44633F).
          if (faceTurn(me, target) !== null) return say('lay-face', faceOrder(target))
          ashore = false
          return say('lay-faced', { kind: 'watch' })
        }
        if (step.kind === 'shore') {
          // `Pig::MakeForShore` 0x472DD0 on the acting pig while its turn
          // runs, the latch up and 0 (0x4462FD..0x44630C): the pig's own walk
          // to the nearest dry tile, which the battle runs (lib/game/walkHome.ts,
          // `makeForShore`). The arm stands while it swims
          // (0x4462F5 → 0x4463B9) and faces the target once it is out.
          ashore = true
          return say('lay-shore', { kind: 'shore' })
        }
        // Far from a charge laid with no wait running: the target set aside
        // (`[ai+0x3C8]`, 0x446297), the head of the enemy list
        // (0x448F70(pig, 1)) and a re-think with 0x2043 (0x44629D..0x4462AD).
        // The exe's word for this step is the record's address (0x4462B2),
        // a heap address; the brain presses nothing for it (the read:
        // senyaak/pigs-disasm#883). The re-think's own answer is dropped, so
        // an empty list here writes no `[pig+0x80]` (`armAnswer`).
        if (chosen !== null) memory.aside.set(self.side, chosen.id)
        chosen = pickOff(enemies, true)
        plan = rethink(GIVE_UP_MASK)
        freshEntry()
        return say('lay-rethink', { kind: 'watch' })
      }

      /** **Kind 0x20000, the late drop's plan** (`ai/late-drop.md` § A list:
       * the plan that runs, the arm 0x4454A0): a shot or a heal from where
       * the pig stands. It never walks. */
      const stand = entry.deed.kind === Kind.Stand
      if (!stand && !heal && entry.deed.kind !== Kind.Shot) throw new Error(`no arm carries out a kind-${entry.deed.kind} plan`)
      if (stand) {
        // On foot with a round of 39..49 — a mount's, the pig no longer
        // inside — it re-thinks with 0x20000 again (0x445578..0x445592).
        if (me.inside === null && skill >= 39 && skill <= 49) {
          plan = armAnswer(standRethink())
          freshEntry()
          return say('stand-again', { kind: 'watch' })
        }
      }

      /** **The walk of 0x447A50 for this shot** (lib/game/shotWalk.ts): the
       * first of the exe's choosers to answer, and the walk's own search to
       * its point. */
      const walkForShot = (): ShotWalk => {
        const engine = me.fallback
        const walk = shotWalk(world, target, skill, {
          aimed: memory.aimed.get(self.side) ?? null,
          count: rethinks === null ? 0 : rethinks.count,
          dealt: dealtBy(memory, me.id),
          fallback: fallbackNow(engine, memory.taken.get(me.id))
        })
        // The map script's chooser took the spot (0x44851C..0x448525), and
        // its answer is `[ai+0x4F8]` (0x447BDB).
        if (walk.fallback.ended === -1) memory.taken.set(me.id, engine.ended)
        scriptPoint = walk.scriptPoint
        return walk
      }

      // **The heavy family's walk after a failed aim is behind it**: −2 on
      // this step, no aim run again (lib/game/heavyFamily.ts, 0x445BE5 →
      // 0x445C7A → 0x445CEE → 0x445CFA → 0x445C8F..0x445C9A).
      if (!stand && triedAgain) return dropPlan('heavy-walked')

      // **A SHOT, kind 1, WALKS THE EXE'S WAY** (lib/game/shotWalk.ts): to the
      // first of the exe's choosers to answer, then it fires from wherever
      // the walk ended. The walk comes first, wet or dry. Not from inside a
      // building and not by the heavy family, which leave `[ai+0x47C]` as it
      // is (0x445B53..0x445B70).
      /** The walk's −1 or −2 reaches the arm on this step: at once when it
       * walks nowhere, else on the step after the walk (0x445B7F..0x445B87). */
      let walkEnded = false
      if (!stand && !shotWalked && walksToShoot(world)) {
        shotWalked = true
        const walk = walkForShot()
        if (walk.order !== null) {
          shotWalkOut = true
          return say('walk-to-shoot', walk.order)
        }
        walkEnded = true
      } else if (shotWalkOut) {
        shotWalkOut = false
        walkEnded = true
      }
      // **The walk ended with the map script's point taken**, `[ai+0x4F8]`:
      // the byte cleared, and instead of the aim a re-think, with the
      // buildings alone when one stands within 1536, else with 0x2043
      // (0x445B8D..0x445BD6; lib/game/scriptPoint.ts).
      if (walkEnded && scriptPoint) {
        scriptPoint = false
        plan = armAnswer(rethink(shotRethinkMask(self, world.mounts)))
        freshEntry()
        return say('shot-script-rethink', { kind: 'watch' })
      }

      // A pig in the water aims from there like anywhere: the arms test no
      // clip before the aim (`ai/shot-arm.md` § The walk, and the aim), and
      // the fire's first step sends it for the shore and aims again once it
      // is out (lib/game/fireStep.ts; `ai/fire.md` § 1).

      /**
       * **The kind-1 arm's aim found no solution** (lib/game/heavyFamily.ts):
       * the shot dropped for the next plan, −2 (0x445C93..0x445C9A) — but the
       * heavy family's second try first. Kind 0x20000's own arm has none.
       */
      const aimFailed = (rung: string): Order => {
        const next = stand ? FailedAim.Drop : afterFailedAim(world, shotWalked)
        if (next === FailedAim.Drop) return dropPlan(rung)
        // Walked already: the same aim from the same start to the same point,
        // the same answer, −2 (0x445D37..0x445D88).
        if (next === FailedAim.AimAgain) return dropPlan(`${rung}-again`)
        // Not walked yet: `[ai+0x111]` set and the walk called once, its
        // answer the arm's (0x445D0A..0x445D28).
        const walk = walkForShot()
        if (walk.order !== null) {
          // A path: one exe frame of the walk's keys, the walk answering 0
          // and leaving `[ai+0x47C]` clear; −2 on the next step.
          triedAgain = true
          return say(`${rung}-heavy-walk`, { ...walk.order, frames: 1 })
        }
        // No path (every search on the PC, docs/facts/exe-fixes.md): −1 with
        // `[ai+0x47C]` set (0x447D48..0x447D7A); no point chosen: −1 with the
        // flag left as it was (0x447D07 → 0x447AB2). The −1 is a step with no
        // input, and the next step's is −2: the shot dropped.
        if (walk.point !== null) shotWalked = true
        return dropPlan(`${rung}-heavy-no-walk`)
      }

      // What the remake's engine throws is a lob; the rest it shoots.
      const lobbed = lobOf(skill) !== null
      // Where it is aimed: the target, or the point its record carries
      // (lib/game/shotAim.ts), which only a lob's does.
      const goal = shotGoal(entry.deed, target)
      // **What the throw search flies**: a lob its own row. 52 HEALING HANDS
      // from where the pig stands is aimed by the same search on the
      // grenade's row, its record's projectile id 412 (`ai/late-drop.md` § 52
      // HEALING HANDS through the aim, 0x445724..0x445731, 0x446CF5..0x446D66;
      // `dwords 4D8350 1`), and kept only when that throw lands.
      const searched = lobbed ? skill : stand && skill === SKILL.HEALING_HANDS ? SKILL.GRENADE : null

      // Only a GUN's shot travels the flat line a friend can stand in; a lob
      // clears heads. Kind 0x20000 never steps aside: its arm has no walk.
      // Nor does a pig inside a mount: what stands in its line is the second
      // test flight's to find, from the barrel's hinge (0x41588A).
      // A heal's own friend is the target, not in the way.
      const friend =
        lobbed || stand || me.inside !== null
          ? null
          : inTheWay(
              me,
              target,
              world.friends.filter((one) => one.id !== target.id)
            )

      // A friend in the way with nowhere to step is a pass — asked BEFORE the
      // hands, or a grounded pig flip-flops between the weapon and SKIP TURN.
      if (friend !== null && grounded) return say('pass-hopeless', pass(world))

      if (friend !== null) {
        // Step off the line the OTHER way from where the friend leans.
        const ux = dx / distance
        const uz = dz / distance
        const side = -Math.sign(friend.across) * SIDE_STEP
        return say('sidestep', { kind: 'walkTo', x: me.x + uz * side, z: me.z - ux * side })
      }

      // **THE AIM'S TEST OF A GUN SHOT** (lib/game/gunLine.ts;
      // `ai/aim-solver.md`): when either test flight fails, the kind-1 arm
      // answers −2 (0x445C93..0x445C9A) and the plan is dropped for the next.
      // Once a plan, from where the walk left the pig, before the fire asks
      // for the weapon (`ai/fire.md` § 3).
      const start = shotStart(me)
      if (searched === null && (lined === null || lined.entry !== entry)) {
        const straight = gunAim(start, bodyPoint(target))
        // On foot the pitch is the line's between the soles, rounded: within
        // one unit of the exe's, which cuts it.
        const onFoot = Math.round((Math.atan2(me.y - target.y, distance) / (2 * Math.PI)) * AIM_UNITS)
        lined = { entry, aim: me.inside === null ? { ...straight, pitch: onFoot } : straight }
        if (gunLineClear(world, skill, start, target) === false) return aimFailed('gun-no-line')
      }

      // **A THROW IS SEARCHED** by the aim solver's lobbed branch, once a
      // plan, from where the pig stands (lib/game/lobSolver.ts;
      // `ai/aim-solver.md` § The lobbed branch). With no landing the aim step
      // answers a distance: the kind-1 arm gives the shot up, −2
      // (0x445C7A..0x445C9A), and the plan is dropped for the next; kind
      // 0x20000's arm takes any answer of a lobbed skill as aimed and throws
      // the held aim (0x445766..0x445797; `ai/late-drop.md` § A list: the
      // plan that runs); for 52, not lobbed, it answers −2 too
      // (0x44576A..0x44577E), and the plan gives way to the next.
      const inBuilding = me.inside !== null && me.inside.mount === 'building'
      if (searched !== null && (thrown === null || thrown.entry !== entry)) {
        const solved = lobFrom(world, searched, start, goal, inBuilding)
        if (solved === null) throw new Error(`skill ${searched} has no throw to solve`)
        thrown = { entry, solved }
        if (!solved.landed && !stand) return aimFailed('lob-no-landing')
        if (!solved.landed && !lobbed) return dropPlan('hands-no-landing')
      }
      const throwAim = searched !== null && thrown !== null ? thrown.solved : null
      // The aim solved and held for the plan: `[ai+0x116]`, `[ai+0x114]` and
      // `[ai+0x112]` before the error.
      const taken = throwAim !== null ? throwAim.aim : lined === null ? null : lined.aim
      if (taken === null) throw new Error(`skill ${skill} reached the fire with no aim solved`)

      // Kind 0x20000 aimed: until FIRE is pressed `[pig+0x80]` is the target
      // (0x4457F3..0x44580F; lib/game/walkMemory.ts).
      if (stand) memory.dealt.set(me.id, target.id)

      // THE AIM ERROR, the exe's (lib/game/aimError.ts; `ai/aim-error.md`
      // § 0x446DF0). Rolled once for the skill. On the campaign's second lap
      // there is none at all: the flag returns before anything is drawn
      // (0x446DF5, § The second lap).
      if (error === null || error.skill !== skill) {
        const divisor = aimDivisor({
          skill,
          rank: me.rank,
          players: world.players,
          // From the aim's start to its point (0x446D7F..0x446D88, 0x446E21).
          range: exeRange(start, bodyPoint(goal)),
          mapId: world.mapId
        })
        const push = world.secondLap
          ? null
          : isAimed(skill)
            ? aimPushes(divisor, world.roll)
            : // The light branch, built inside a mount alone
              // (docs/facts/computer-aim.md, the gap on foot).
              me.inside === null
              ? null
              : lightPushes(divisor, me.rank, world.roll)
        error = { skill, push }
      }
      const push = error.push
      // The bearing the aim leaves in `[ai+0x116]`, in the solver's measure,
      // masked (0x41585F, 0x446D6B, 0x446F85..0x4470E0) — the side's, too
      // (lib/game/walkMemory.ts).
      const bearing = taken.bearing - (push === null ? 0 : push.bearing)
      memory.aimed.set(self.side, bearing)

      // The press counted for this plan: the arm calls the second press
      // instead of the fire (0x4457D2, 0x445CA9), which with nothing parked
      // on the pig answers nothing (docs/facts/computer-aim.md § The second
      // press). A shot in the air is the detonation's, above.
      if (presses > 0) return say('second-press', { kind: 'watch' })

      // The pitch `[ai+0x114]`: a gun's line or a throw's searched one, the
      // error's push on top. In a building the error cuts it at 0x200, but not
      // where it returned with no push: the second lap and the light branch's
      // draw with none (0x446DFD, 0x44706F). Kind 0x20000's arm cuts it
      // whatever the error did (0x4457BB). Nothing holds a pillbox's at its
      // barrel's −0x200: a line solved under −0x205, from the hinge as the
      // pillbox faced when the aim was taken, is aimed down at on every step and
      // not pressed for (`ai/mount-pitch.md`, the exe's defect;
      // lib/game/pillboxPatch.ts, its patch, off in the shipped game).
      // Nothing raises it for 16 GUIDED MISSILE, whose aim is floored at 45°,
      // so under about 44.6° the fire never presses (`ai/guided-missile-aim.md`,
      // the exe's defect; lib/game/guidedPatch.ts, its patch, off too).
      const pushed = taken.pitch + (push === null ? 0 : push.pitch)
      const cut = inBuilding && (push !== null || stand) ? cutInBuilding(pushed) : pushed
      const pitch = pillboxPitch(world.patches, me.inside, guidedPitch(world.patches, skill, cut))
      // The charge `[ai+0x112]`: the throw's searched one, or the aim step's
      // preset full charge (0x446D3D), pushed — in the gauge's own units of
      // 0xFFF, where the exe's clamp works (lib/game/aimError.ts,
      // `pushedCharge`).
      const solvedCharge = taken.charge
      const charge = push === null ? Math.round(solvedCharge) : pushedCharge(Math.round(solvedCharge), push.charge)
      // A throw's press is PLANNED here, before the button goes down: the
      // search's last flight, stretched as the charge was.
      if (throwAim !== null && lobbed)
        press =throwAim.last.frames * FRAME_SECONDS * (solvedCharge > 0 ? charge / solvedCharge : 1)
      const aimed = isAimed(skill)
      const wait = !stamped
      stamped = true
      shooting = { aimed }
      return say(
        'shoot',
        fireOrder(
          {
            bearing: bearing & (TURN_UNITS - 1),
            pitch,
            charge,
            skill,
            aimed,
            mount: me.inside === null ? null : me.inside.mount
          },
          wait
        )
      )
    },
    explain: () => thought,
    lateDroppable: () => plan !== null && !dropped && !fired,
    replan: () =>
      plan === null || chosen === null || fired || fireHeld || called || ashoreBound ? null : { id: chosen.id, at: words },
    reset() {
      grounded = false
      refusals = 0
      stamped = false
      shooting = null
      press = null
      thought = null
      error = null
      plan = null
      lined = null
      thrown = null
      armWalked = false
      arrived = false
      crateCopy = null
      picked = null
      handed = false
      lastCrates = null
      lastBursts = null
      shotWalked = false
      scriptPoint = false
      shotWalkOut = false
      triedAgain = false
      cratesCounted = 0
      dropped = false
      fired = false
      fireHeld = false
      ashoreBound = false
      presses = 0
      laid = false
      ashore = false
      coin = null
      jetTook = false
      flown = false
      jet = freshJetMemory()
      launching = false
      viewed = false
      called = false
      viewing = false
      list = null
      chosen = null
      words = NO_WORDS
      bodies.clear()
      spent = false
      gaveUp = false
      fault = null
      giveUpStamp = null
      exhausted = 0
      rethinks = null
    }
  }
}
