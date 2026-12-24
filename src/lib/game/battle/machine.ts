// THE COMPUTER'S TURN: the brain asked while the hands are free, its answer
// picked up when it comes back, and the hands working the order into the same
// inputs the player's keys write (lib/game/ai.ts, lib/game/brainPort.ts).

import { AI_FUSE_SECONDS, AI_MULL_SECONDS, AI_START_SECONDS, lateInTurn } from '../ai'
import type { Pig } from '../game'
import { isDead } from '../health'
import type { Outcome } from '../actuator'
import { passOrder } from '../orders'
import { SKILL } from '../skills'
import type { Order } from '../orders'
import type { BattleCore } from './core'
import { bodyPoint } from '../aiGround'
import { executorCall, offWords } from '../replan'
import { onField } from '../targetPick'
import { detonatorShot, factsFor } from './machineFacts'
import { offerTurnStart } from './turnStart'

/**
 * **PICK UP A DECISION THAT HAS COME BACK** — the second half of the ask
 * (lib/game/brainPort.ts).
 *
 * A local brain answers on the step it was asked; a brain in another
 * process answers whenever it is done, and this runs on every step of
 * the machine's turn until it does. What was true at the ask is re-read
 * HERE — the outcome and the refusal — because the seat only ever waits
 * with the hands idle, so neither can have changed, and one reading is
 * one story for the brain and the telemetry both.
 *
 * True when a decision was taken.
 */
export const takeAnswer = (core: BattleCore, pig: Pig, step: number): boolean => {
  const { emit, actuator, brain, state } = core
  const decision = brain.answer()
  if (decision === null) return false
  const decided = decision.order
  const previous = actuator.outcome()
  const refusal = actuator.refusal()
  // THE DECISION, ANNOUNCED — telemetry first, the same road `flung`
  // took (lib/game/events.ts): the session log is what a "he's acting
  // stupid" report gets settled against. Nothing in the engine listens.
  emit({
    kind: 'aiDecided',
    pig: pig.id,
    name: pig.name,
    at: { ...pig.position },
    heading: pig.heading,
    health: pig.health,
    previous,
    refusal,
    order: decided,
    thought: decision.thought
  })
  // **THE EXE CRASHES HERE** (lib/game/exeFault.ts): no order to carry out, and
  // no battle after this step (`BattleState.faulted`).
  if (decided.kind === 'exeFault') {
    state.faulted = true
    emit({ kind: 'exeFaulted', pig: pig.id, name: pig.name, fault: decided.fault })
    return true
  }
  if (typeof process !== 'undefined' && process.env?.AI_LOG === '1') {
    console.log(
      `[ai] ${pig.name} @${Math.round(pig.position.x)},${Math.round(pig.position.z)} y=${Math.round(pig.position.y)} h=${pig.heading.toFixed(2)} hp=${pig.health} prev=${previous}${refusal ? `(${refusal})` : ''} -> ${JSON.stringify(decided)}`
    )
  }
  actuator.take(decided)
  state.lastOrder = decided.kind
  state.lateDroppable = decision.lateDroppable
  state.replan = decision.replan
  if (decided.kind !== 'watch') state.armOwed = false
  // …and the mull starts OVER: without this an instant order (watch,
  // hold) left the counter full and the brain re-decided every frame —
  // 904 decisions in a 185-second battle, measured before the reset.
  state.mullSeconds = 0
  actuator.step(step)
  return true
}

/**
 * **How long the seat mulls before the next ask**, after the last order.
 *
 * - None while the machine's own grenade is live (`AI_FUSE_SECONDS`): a
 *   shot parked on its pig that its second press can set off
 *   (lib/game/battle/machineFacts.ts, `detonatorShot`).
 * - None after a walk that ended well: a route is ONE plan, and it chains
 *   into the next corner with no mull at all.
 * - None after a frame of the step back: the exe's arm answers its word once
 *   an exe frame (`ai/executor-arms.md` § The arms, the step back, 0x44A9E0),
 *   and the next frame's word is owed on the next step (lib/game/stepBack.ts).
 *   The same after a frame of an arm's keys.
 * - None while the machine's own JETPACK is going, from its press through the
 *   ride and the canopy (`jetGoing`): the arm 0x446860 answers its word on
 *   every exe frame of it, the let-go and the steering included
 *   (`ai/jetpack-arm.md`; lib/game/jetpackArm.ts).
 * - None after a fire that handed its arm a step of its own — the get-out,
 *   the step back's re-think, the aim again past 300 (lib/game/actuator.ts,
 *   `FireEnd`): the fire answers its word on every exe frame
 *   (`ai/fire.md`, 0x448A60), and the arm's is owed on the next.
 * - `AI_MULL_SECONDS` after anything else.
 */
export const mullBefore = (
  lastOrder: Order['kind'] | null,
  outcome: Outcome | null,
  thrown: boolean,
  flying: boolean
): number => {
  if (thrown || flying) return AI_FUSE_SECONDS
  if (outcome === 'getOut' || outcome === 'rethink' || outcome === 'reaim') return 0
  const chained = lastOrder === 'walkTo' || lastOrder === 'walkPath' || lastOrder === 'stepBack' || lastOrder === 'keys'
  return chained && outcome === 'done' ? 0 : AI_MULL_SECONDS
}

/** **The acting pig's own jetpack is going**: 50's press in its fuse, or the
 * jetpack has the pig, on the pack or under its canopy (lib/game/jetpack.ts). */
export const jetGoing = (core: Pick<BattleCore, 'attack' | 'jetpack'>, acting: Pig): boolean =>
  core.jetpack.holds(acting) || (acting.holding === SKILL.JETPACK && core.attack.firing() !== null)

/**
 * **The target has moved since the brain last stored its place**, with FIRE not
 * pressed for the plan: the executor's re-plan is owed on this call
 * (`ai/kind-10000-inside.md` § The re-plan 0x444237, 0x444110..0x4441B0). A pig
 * no longer on the field lies still, as the exe's does from state 8 on
 * (`ai/dying-target.md` § The executor and its arms). Nor is anything owed while
 * the ACTING pig is on its way home, the shore a fire or a charge sent it to
 * included: in state 2 the executor is not called (0x44153D..0x441554).
 */
const targetMoved = (core: Pick<BattleCore, 'state' | 'actuator' | 'game' | 'walkHome'>, acting: Pig): boolean => {
  const { state, actuator, game } = core
  const watched = state.replan
  if (watched === null || actuator.fired() || core.walkHome.walking(acting)) return false
  const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === watched.id)
  if (pig === undefined) {
    console.warn(`machine: the computer's target ${watched.id} is no pig of this battle`)
    return false
  }
  return onField(pig, game.waiting(pig)) && offWords(watched.at, bodyPoint(pig.position))
}

// **THE COMPUTER'S TURN.** The machine plays this side, so nothing the
// player holds is read past here — input is muted at the source too
// (input/battleInput.ts). The brain is asked what it wants only while
// the hands are FREE — think when idle, so an order is thought about
// once, not sixty times a second — and the actuator then works the order
// into the same inputs the player's keys write. **NO RETURN**: the
// driving code below carries those inputs out exactly as it would a
// player's, so every clamp and speed holds, the pass is SKIP TURN fired
// like any skill (`attack.begin` answers 'skip' and the one road through
// `endTurnBeat` stays one road), and a pig with SKIP TURN in hand stands
// about like any other (battle/dress.ts). If the brain ever stalls, the clock
// above still runs the turn out.
export const machineStep = (core: BattleCore, acting: Pig, delta: number): void => {
  const { game, grenades, tumbles, actuator, brain, state } = core
  // **The late drop's gate** on an order still going (`ai/late-drop.md` § The
  // gate, 0x44165C..0x4416B2): the clock at 500 hundredths or less (800
  // inside), nothing in hand, the pig not swimming, and the brain's half —
  // a plan held, no late drop since its last re-think, FIRE not pressed.
  const lateDrop = (): boolean =>
    state.lateDroppable &&
    acting.holding === null &&
    !state.loco.swimming &&
    lateInTurn(game.timeLeft, core.indoors.inside(acting) !== null)
  /** The brain asked on this exe frame, for a re-plan or for its next order. */
  const ask = (replan: boolean): void => {
    state.askedOn = executorCall(state.clock)
    state.armOwed = replan
    brain.ask(factsFor(core, acting))
    takeAnswer(core, acting, delta)
  }
  /** The executor's next call has come: one an exe frame, however many of the
   * engine's steps that is. */
  const called = (): boolean => state.askedOn === null || executorCall(state.clock) > state.askedOn
  if (game.starting) {
    // The card is read out by the SEAT, not decided by the brain —
    // pacing is theatre (lib/game/ai.ts). It only OFFERS the
    // press, same as a player's key.
    if ((state.cardSeconds += delta) >= AI_START_SECONDS) offerTurnStart(core)
  } else if (state.blowAnswered) {
    // **Its blow from a vehicle is pressed: the computer answers nothing more
    // this turn** (`[ai+0x460]`, 0x44152E; lib/game/battle/vehicleBlow.ts).
    return
  } else if (
    state.loco.airborne !== null ||
    state.loco.getUp > 0 ||
    tumbles.has(acting) ||
    isDead(acting) ||
    // …and a door's clip, IN or OUT: the game is in mode 11 for it and the
    // computer's request cannot come twice (`objects/ai-vehicle-out.md`;
    // `ai/executor-arms.md` § The arms, kinds 0x100 and 0x400, step 3).
    state.climbing !== null ||
    state.leaving !== null
  ) {
    // **NO CONTROL, NO THINKING.** Play, after the mine: "при потере
    // контроля — никаких думаний!" A pig in the air, getting up or dead
    // is not a pig whose hands can take an order, and the walk it was
    // carrying out is not something to go on pressing keys for from
    // inside a flight — it is dropped, the controls stilled, and the
    // mull starts over when the pig is its own again. The exe's own
    // shape: `Pig::MayAct` is false through a fall and the AI's step
    // never reaches its think from there (0x467a10).
    if (!actuator.idle()) actuator.reset()
    // …and a thought STILL IN THE POST is dropped with the order it
    // would have become: a walk decided from where this pig stood
    // before the blast is an order about a world that is gone
    // (lib/game/brainPort.ts, `drop`).
    brain.drop()
    state.mullSeconds = 0
  } else if (!actuator.idle()) {
    // **LATE IN THE TURN ANY PLAN IS DROPPED.** The exe's input routine
    // tests the gate on every step a plan is being carried out, and drops
    // the plan, a walk still going included, for a re-think on what can be
    // used from where the pig stands (`lateDrop` above). The hands let go
    // here; the brain drops the plan at the next ask (lib/game/grunt.ts,
    // the late drop).
    if (lateDrop()) {
      actuator.reset()
      return
    }
    // **THE TARGET HAS MOVED**: no arm runs on this call, and the plan is
    // thought again on its own kind (`targetMoved` above; lib/game/grunt.ts).
    if (called() && targetMoved(core, acting)) {
      actuator.reset()
      ask(true)
      return
    }
    actuator.step(delta)
    state.mullSeconds = 0
  } else if (core.proving) {
    // **A DUMMY ONLY EVER PASSES.** `[play]`, 2026-11-02: "real enemy pigs that
    // skip their turns" (docs/facts/proving-ground.md). Nothing is thought, so
    // the brain is not asked; the choice to pass is the only thing that is the
    // map's, and the pass itself is the ordinary one, through the same hands.
    actuator.take(passOrder(acting.holding))
    actuator.step(delta)
  } else if (brain.thinking()) {
    // **THE BRAIN IS OUT, AND THE BATTLE IS NOT WAITING FOR IT.** With a
    // brain in another process the ask and the answer are different
    // steps, and every step between them lands here: the hands stay
    // still — which is the mull, and looks like one — while the clock
    // runs, the world moves and the frame draws. A local brain never
    // reaches this branch at all; it answers on the step it was asked.
    takeAnswer(core, acting, delta)
  } else if (state.spent && detonatorShot(grenades, acting) === null) {
    // **THE WEAPON HAS SPENT THE TURN: the seat is DONE.** Without this
    // the mull ran on through the blow's own beat and the brain started
    // a plan it could never finish — telemetry caught NOBBY, throw
    // detonated, deciding a turn on the spot a second later and spinning on the
    // spot until the handover ("крутился на месте"). The one exception
    // is a shot PARKED on the pig that its second press can set off: the
    // decision to press it is still owed (0x449E40, `detonatorShot`) —
    // and only that one, not whatever is in the air.
    state.mullSeconds = 0
  } else {
    state.mullSeconds += delta
    // A target that moved is a re-plan on the next exe frame, and after one the
    // arm runs on the frame after it, its mull none: the exe has none.
    const moved = targetMoved(core, acting)
    const due =
      moved || state.armOwed
        ? called()
        : state.mullSeconds >=
          mullBefore(state.lastOrder, actuator.outcome(), detonatorShot(grenades, acting) !== null, jetGoing(core, acting))
    if (!due) return
    // An answer already in the post — a far brain's, landed since the last
    // step — is TAKEN before anything is asked: an ask now would carry how
    // the order before it ended, and its answer would be taken after the
    // answer's own order had ended, a decision about a world one order old.
    // The next ask waits for that order's end, as a near brain's does.
    if (takeAnswer(core, acting, delta)) return
    ask(moved)
  }
}
