// The computer's turn: the BRAIN's seat. The brain in it today is the GRUNT
// (lib/game/grunt.ts).
//
// The design is docs/ai.md and the shape is three parts. The brain (here)
// is asked what it wants ONLY when the hands are free — think when idle —
// and answers with one order (lib/game/orders.ts). The actuator
// (lib/game/actuator.ts) then works that order through the player's own
// inputs, and the battle's ordinary driving code carries them out. What the
// brain DECIDES and what the world RESOLVES are different things, and every
// honest miss lives in that gap.
//
// PACING IS NOT THINKING. The seat reads the GET READY card out and mulls
// between decisions (AI_START_SECONDS, AI_MULL_SECONDS — carried out in the
// battle's machine block); the brain is never asked to stall for effect, so
// there is no "wait" in the order vocabulary at all.
//
// Deterministic on purpose: a decision is a function of the world it is
// shown and nothing else — the wall clock once excepted, the path search's
// budget, which is the exe's (lib/game/searchClock.ts) — because a lockstep
// battle has to roll the same on both machines (CLAUDE.md, "the engine steps
// in fixed quanta"); peers agree by replaying the brain's orders. A real
// brain draws any chance from the battle's one
// random stream, and any trajectory it dry-runs takes a THROWAWAY rng
// (docs/ai.md) so the lookahead never eats the battle's own numbers.

import type { Order } from './orders'
import type { Outcome } from './actuator'
import type { Slot } from './inventory'
import type { Pig } from './game'
import type { Building, DoorScan } from './indoors'
import type { PilotPhase } from './jetpack'
import type { BuildingSpot } from './buildingPrice'
import type { MountClass } from './mounts'
import type { PathObject } from './pathSearch'
import type { Point } from './pose'
import type { Patches } from './patches'
import type { MapCells } from './mapCells'
import type { Fallback } from './fallbackSpot'
import type { Obstacle } from './obstacles'
import type { Kind } from './lister'
import type { PathField } from './pathField'
import type { WatchedTarget } from './replan'

/** A pig as the brain SEES one — a position and a health bar, which is what
 * the screen shows a player about anybody else's pig. `y` is the SOLES,
 * Y-DOWN like everything in the engine: higher ground is the smaller y.
 * `name` is the plate over its head — the brain never reads it, but the
 * TELEMETRY line is written for a person, and "Marcel" reads where
 * "1234,-567" does not. */
export interface Seen {
  x: number
  y: number
  z: number
  health: number
  /** WHICH pig — the battle's own id. The brain never compares one to
   * another; it holds ONE (lib/game/plan.ts, the turn's plan), and a plan
   * about "the pig at 7424,-8000" is a plan that quietly transfers to
   * whoever walks onto that spot. Absent only in the specs that do not
   * care. */
  id?: number
  name?: string
}

/**
 * **One pig of the PIG LIST** — the exe's `[0x51EE18]`, every pig on the map
 * in the order the map built them — as the computer's target pick reads it
 * (lib/game/targetPick.ts, `ai/walk-choice.md` § The opening target). The
 * picker walks the whole list, the acting pig and the hidden among it: a
 * hidden pig is never TARGETED, but it still stands in the crowd stage 3
 * counts round an enemy (0x447640 skips neither).
 */
export interface FieldPig {
  id: Pig['id']
  x: number
  y: number
  z: number
  /** Its side, the battle's player index. */
  side: number
  /** Whose uniform it wears, `[pig+0x1E4]`: what the price of a building
   * asks of the pig inside (lib/game/buildingPrice.ts). */
  nation: Pig['nation']
  /** `[pig+0x19C]`, 0..16. */
  rank: Pig['pigClass']
  /** `[pig+0x4C]`, in points. */
  health: number
  /** …and the ceiling its constructor worked out, `[pig+0x3B8]`
   * (lib/game/health.ts, `maxHealthFor`). */
  maxHealth: number
  /** The building or vehicle it sits in, or null on foot. */
  inside: { mount: MountClass; kind: Building['kind'] } | null
  /** `[pig+0x3B2]`, HIDE's flag (lib/game/hide.ts). */
  hidden: boolean
  /** Bit 3 of `[pig+0x3A4]`, the poison (lib/game/poison.ts). */
  poisoned: boolean
  /** The freeze's bit of `[pig+0x3A4]` (lib/game/freeze.ts). */
  frozen: boolean
  /** …and the madness's (lib/game/madness.ts). */
  mad: boolean
  /** `[pig+0x382]`, the feet DOWN: within 32 of the landscape
   * (lib/game/locomotion.ts, `FEET_DOWN`). */
  feetDown: boolean
  /** 0x470160 on its clip `[[pig+0x64]+0x10]`: 5, 6 or 0x4A, swimming
   * (`ai/fire.md` § 1. Swimming). A blow's price reads it (lib/game/blowPrice.ts). */
  swimming: boolean
  /** `[pig+0x1D0]`: the pigs of other sides it has killed this battle
   * (lib/game/scoreboard.ts). */
  kills: number
  /** `[pig+0x1C8]`: the points it has dealt to other sides this battle. */
  dealt: number
}

/**
 * One plan of the turn's list as the scorer priced it (lib/game/plan.ts) —
 * what the telemetry keeps, the plan and the ones after it, so a log shows
 * what the computer would have done next.
 */
export interface Candidate {
  /** The deed's kind (lib/game/lister.ts). */
  kind: Kind
  skill: number
  /** Whom or where it is about: the target pig or the crate. */
  at: { x: number; z: number } | null
  /** The scorer's price. */
  price: number
}

/**
 * One decision, explained — why the order is the order. Telemetry only:
 * nothing in the engine reads a thought back, so it can never steer play.
 */
export interface Thought {
  /** Which rung of the brain's ladder answered (lib/game/grunt.ts). */
  rung: string
  /** The turn's list as the think sorted it, the plan among them — written
   * the decision a list is made, empty while a plan is held. */
  candidates: Candidate[]
  /** The plan, by reference one of `candidates`, or null when there is none. */
  chose: Candidate | null
  /** True when the plan was not listed this decision but HELD from the turn's
   * list (lib/game/plan.ts); then `candidates` is empty. */
  held: boolean
}

/**
 * **What the brain is TOLD** — the half of its world that is plain data.
 *
 * The split is the process boundary, and it is the whole reason this
 * interface exists apart from `AiWorld`. Everything here survives a
 * structured clone: numbers, strings and bags of them, nothing live. So a
 * brain on the other side of a pipe is shown exactly what a brain in the
 * tick is (lib/game/brainPort.ts, src/brain/).
 *
 * The other half — `AiOracles` — is five QUESTIONS about a world model, and
 * a model is not something to send down a pipe forty thousand cells at a
 * time. The far side keeps its own copy of the map and answers them itself
 * (lib/game/aiGround.ts builds them, and both sides build them from THAT so
 * the two cannot drift).
 *
 * It GROWS with the brain — nothing goes on it until a decision reads it.
 */
export interface AiFacts {
  /** The turn clock, seconds. */
  timeLeft: number
  /** The campaign ramp's dial, 0..1 (lib/game/wits.ts). The choice is the
   * exe's and has no level; the dial still sets the brain's own detonation
   * window (lib/game/grunt.ts). */
  wits: number
  /** The map's id, `[0x520700]` — what the computer's aim error steps back
   * by, one step per four ids (lib/game/aimError.ts). */
  mapId: number
  /** `[ai+0x509]`, the campaign's second lap (`Game.secondLap`): no aim error
   * (lib/game/aimError.ts, 0x446DF5) and the air strikes priced from the
   * first round (lib/game/specialPrice.ts, 0x443864, 0x4438D0). */
  secondLap: boolean
  /** Which patches over the core are on (lib/game/patches.ts): the walk's
   * decides whether the path search runs (lib/game/walkPatch.ts). */
  patches: Patches
  /** How the last order ended — `blocked` is the world saying no, and the
   * cue to think of something else. Null before the first order finishes. */
  previous: Outcome | null
  /**
   * **`Pig::MayAct` 0x467A10**, the whole gate (lib/game/mayAct.ts): the
   * answer the player's press gets too. An arm that asks it stands while it is
   * false and asks again on a later step: the blow (0x444FA5), the mine and
   * the charge (0x446367), after a heal (0x446C08..0x446C18) and the give-up
   * (0x44A12E; lib/game/grunt.ts).
   */
  mayAct: boolean
  /** The pig being played: where it stands, what it holds, what it carries
   * — and where the weapon POINTS (aim units, lib/game/aim.ts), because a
   * brain that wants a different pitch has to know the one it has. */
  acting: {
    /** Which pig it is: its entry in `field`. */
    id: Pig['id']
    x: number
    y: number
    z: number
    heading: number
    aim: number
    /** Its own health bar, points. */
    health: number
    /** …and the ceiling its class starts at (lib/game/health.ts,
     * `maxHealthFor`), `[pig+0x3B8]`. */
    maxHealth: number
    /** `[ai+0x118]`, the pig's walk step: its stride in a frame, cut by
     * wounds (lib/game/computerWalk.ts, `walkStep`) — over which the
     * computer's walk slows before a waypoint. */
    walkStep: number
    /** Its rank, `[pig+0x19C]`, 0..16 — the class the record is built from
     * (`skills/class-records.md`). */
    rank: Pig['pigClass']
    /** The building or vehicle it sits in, its kind, its magazine
     * (lib/game/indoors.ts) and where its barrel is hung as it now stands
     * (lib/game/mountCentre.ts, `mountHinge`; null with no barrel), or null
     * on foot. */
    inside: {
      id: Building['id']
      mount: MountClass
      kind: Building['kind']
      magazine: Slot[]
      hinge: Point | null
    } | null
    holding: number | null
    carrying: Slot[]
    /** `[pig+0x1F0..0x1F8]` as `Map::Load` and `Game::NextTurn` write them:
     * the map script's fallback spot and the turns the pig has ended
     * (lib/game/fallbackSpot.ts). The chooser's own take is the brain's
     * (lib/game/walkMemory.ts). */
    fallback: Fallback
  }
  /** `[game+0x40C]`, the handovers the battle has had: 0 on its first turn,
   * one more at each (`Game::NextPlayer`, 0x496609; lib/game/game.ts). */
  handovers: number
  /** `[game+0x410]`, the round: the handovers divided by the number of sides
   * `[game+0x344]` (`turns/top-of-turn-pass.md`, 0x48F81B..0x48F82A). */
  round: number
  /**
   * **What the scorer's probe 0x447110 answers**, whatever it is asked: it is
   * handed a tile index where it wants a coordinate, so it always reads map
   * tile (32, 32), and finds when that tile is water, lava, a wall or a mine
   * (`ai/scorer.md` § The probe 0x447110 reads the map's centre; an exe
   * defect, docs/facts/exe-fixes.md). The mine is the live one: the map's,
   * less the one spent, and one planted there (lib/game/mines.ts, `buried`).
   */
  centre: boolean
  /** Everybody alive on the other sides. */
  foes: Seen[]
  /** Every pig on the map, in the pig list's order (`FieldPig`), a corpse
   * still lying (the exe's state 6 or 7) included: what the target pick walks
   * (lib/game/targetPick.ts, `onField`). */
  field: FieldPig[]
  /** The pigs of the pig list whose body is off the map (`Pig.gone`): the
   * exe's state 8, against a corpse still lying, 6 or 7, which is in
   * `field`. The friend test on the computer's target tells them apart
   * (0x4418D5, 0x444782; `ai/dying-target.md`; lib/game/grunt.ts). */
  gone: FieldPig['id'][]
  /** Everybody alive on this side, the acting pig excepted. */
  friends: Seen[]
  /** Whether the acting pig is IN the water right now. Water KILLS a
   * non-swimmer by degrees (docs/ai.md), so a swimming brain has exactly
   * one thought: the shore (lib/game/grunt.ts). */
  swimming: boolean
  /** The acting pig is on its way home, the exe's state 2 (lib/game/walkHome.ts,
   * `walking`): the turn step leaves before the executor there, whoever sent it
   * (0x44153D..0x441554), so nothing re-plans until it is out. */
  goingHome: boolean
  /** Whether the acting pig's CLASS crosses water alive — the commando
   * family (lib/game/drowning.ts, `SWIMMERS`). Play's rule on what that
   * buys: water is TRANSIT, never a destination — "в воде делать нечего,
   * максимум сократить путь". The route may cross it; nothing is ever done
   * in it, because no press is answered there (0x467A88, lib/game/mayAct.ts). */
  swims: boolean
  /** How many PLAYERS the game is for, the exe's `[0x5206F0]`: 1 in the
   * campaign and a one-player skirmish (lib/game/game.ts, `playerCount`). */
  players: number
  /** The machine's own grenade still in the air or rolling, or null. While
   * one is live the fire key is the DETONATOR (lib/game/lobs.ts), and the
   * brain's business is timing it. `rim` is the blast's own outer edge
   * (lib/game/grenade.ts, `blastRange` of the thrown skill) — the dumbest
   * brain presses the moment a foe is merely inside it
   * (lib/game/grunt.ts, the detonation window). */
  thrown: {
    x: number
    z: number
    rim: number
    /** Seconds since the throw left the hand — what the PLANNED press is
     * measured against (lib/game/grunt.ts). */
    age: number
  } | null
  /** The jetpack's hold on the acting pig (lib/game/jetpack.ts): on the pack,
   * under its canopy, or null. The computer's jetpack arm reads it as the
   * camera's mode 0x0A and as the pig still in the air (lib/game/jetpackArm.ts). */
  jet: PilotPhase | null
  /** The battle clock `[0x520878]`, whole hundredths of a second since the
   * battle began (`scale/frame-rate.md`): what the jetpack arm times its
   * let-go by (lib/game/jetpackArm.ts). */
  clock: number
  /** `[game+0x519]`: a planted charge's wait is running, from the plant to
   * the turn's end (lib/game/battle/state.ts, `chargeWait`). The computer's
   * charge arm stands while it is up (lib/game/chargeArm.ts). */
  chargeWait: boolean
  /** `[game+0x536]`: anybody has called 58 or 59 this battle (0x494208), or the
   * skip-turn ladder has handed out its air strikes (0x4972F9). The price of 58
   * and 59 reads it (lib/game/specialPrice.ts). */
  airCalled: boolean
  /** The crates still on the ground: what walking over one would hand out —
   * a skill and rounds, or health when `skill` is null. `y` is the record's
   * own place, which the scorer's distance measures to (lib/game/cratePrice.ts). */
  crates: { x: number; y: number; z: number; skill: number | null; amount: number }[]
  /** How many crates and drums have gone up this battle, by whatever means: each one in
   * its own turn counts to a side the machine plays as a crate handed over
   * (0x4653E1..0x465409, lib/game/grunt.ts). */
  bursts: number
  /** What the computer's path grid reads of the field as it now stands: the
   * other pigs drawn, the decoys, the mines the battle has changed and the
   * floors knocked loose (lib/game/pathField.ts). */
  pathField: PathField
  /** Every building and every ground vehicle on the map, in record order: what
   * kinds 0x80 and 0x200 list and price (lib/game/lister.ts,
   * lib/game/buildingPrice.ts, lib/game/vehiclePrice.ts) and walk to
   * (lib/game/boardArm.ts). */
  mounts: MountFact[]
  /** The acting pig's own door scan, `[pig+0x314]` and `[pig+0x310]`
   * (lib/game/indoors.ts, `doorScan`). */
  doors: DoorScan
}

/** A building or a ground vehicle as the computer reads it. */
export interface MountFact extends BuildingSpot {
  id: Building['id']
  mount: MountClass
  /** Its kind: a building's 1..6, a vehicle's 0..4. */
  kind: Building['kind']
}

/**
 * **What the brain ASKS** — five questions the world model answers, and the
 * half that does NOT cross a pipe.
 *
 * Four of them are terrain and collision lookups the searches make tens of
 * thousands of times a plan; one is a random stream. Both sides build these
 * from the same function (lib/game/aiGround.ts, `oraclesFor`) over their own
 * copy of the map, so a brain in another process asks the same map the
 * engine walks on.
 */
export interface AiOracles {
  /**
   * The brain's random stream — its misjudgment, its whim (lib/game/grunt.ts)
   * and the exe's aim error (lib/game/aimError.ts).
   *
   * **It is the BRAIN's own, not the battle's**, and that is the price of
   * the brain leaving the tick: a stream shared with the world can only be
   * drawn from in a fixed order, and a brain answering whenever it is done
   * has no fixed order. What keeps lockstep is one rung up — the brain's
   * ORDERS are inputs, the same as a player's keys, so peers agree because
   * they replay the same orders, not because they re-think the same
   * thoughts (docs/ai.md, "the brain is a PLAYER").
   */
  roll(): number
  /** Whether a point is WATER — a glance any player takes. */
  wet(x: number, z: number): boolean
  /**
   * **The computer's path object** for this decision (lib/game/pathSearch.ts):
   * the exe's grid built round the acting pig where it stands, every search
   * of the decision run on it (`ai/path-search.md`). Built on the first ask.
   */
  pathObject(): PathObject
  /**
   * **The map's cells** as the computer's choosers read them
   * (lib/game/mapCells.ts): each tile's flag byte and stored height. The lob's
   * spot and the high ground look round a point tile by tile
   * (`ai/walk-choice.md` § The shot's spots). The flag byte is the live one:
   * a mine that has gone off is open ground (lib/game/aiGround.ts,
   * `liveFlags`; `ai/path-search.md` § A mine that has gone off, 0x4A6F82).
   */
  cells(): MapCells
  /**
   * **The collision world's boxes** where they now stand, the ones taken out
   * left out: the map's solid records, the buildings and the vehicles, and
   * every crate still lying as the exe's pickup cube (lib/game/obstacles.ts,
   * `pickupBox`). What the computer's gun test meets on its line
   * (lib/game/gunLine.ts). Game space, Y-down.
   */
  solids(): readonly Obstacle[]
}

/** The whole of it: what a brain is shown and what it may ask. */
export type AiWorld = AiFacts & AiOracles

export interface Brain {
  /** One decision. Asked only while the actuator is idle and the seat has
   * mulled, so an order is thought about once, not sixty times a second. */
  decide(world: AiWorld): Order
  /** The LAST decision explained — candidates, winner and the ladder rung —
   * for the telemetry line the seat writes (lib/game/battle.ts, `aiDecided`).
   * Optional: a brain owes an order, not an account of itself. */
  explain?(): Thought | null
  /**
   * Whether the plan the last decision left may still be dropped late in the
   * turn: a plan held, no late drop since the last re-think (`[ai+0x494]`)
   * and FIRE not pressed for it (`[ai+0x45C]`). The seat cuts an order still
   * going on it when the clock, the hands and the water open the rest of the
   * gate (lib/game/battle/machine.ts; `ai/late-drop.md` § The gate).
   */
  lateDroppable(): boolean
  /**
   * The target whose moving would re-plan the plan the last decision left, and
   * where it stood, or null when nothing would: no plan, no target, or FIRE
   * pressed (`[ai+0x458]`, `[ai+0x45C]`). The seat cuts an order still going when
   * that pig has moved (lib/game/battle/machine.ts; lib/game/replan.ts).
   */
  replan(): WatchedTarget | null
  /** A new turn: forget the old one. The battle calls it on every handover. */
  reset(): void
}

/**
 * How long the GET READY card hangs on the computer's turn before the seat
 * answers it — a "press any key" aimed at a player runs 9.98 s unanswered
 * (lib/game/game.ts).
 *
 * `[exe]` 1.5 s: the computer's input routine stamps the clock at a turn's
 * head and answers nothing for 150 hundredths, and only then answers the
 * card (`ai/walk.md` § The turn, step by step, 0x441571..0x44159F, the
 * 0x2000 of 0x4415E5).
 */
export const AI_START_SECONDS = 1.5

/**
 * How little of the turn is left when the computer gives up whatever plan it
 * has — a walk included — for what it can use from where it stands: 500
 * hundredths, 800 inside a vehicle or a building (`ai/late-drop.md` § The
 * gate, 0x44165C..0x441689). The rest of the gate is the brain's
 * (lib/game/grunt.ts, the late drop).
 */
export const LATE_SECONDS = 5
export const LATE_INSIDE_SECONDS = 8

/** Whether the turn is that late for this pig (`LATE_SECONDS`). */
export const lateInTurn = (timeLeft: number, inside: boolean): boolean =>
  timeLeft <= (inside ? LATE_INSIDE_SECONDS : LATE_SECONDS)

/** How long the seat MULLS before each decision — the visible beat of
 * "thought" between one order finishing and the next being asked for.
 * `[deliberate]`, same as above. */
export const AI_MULL_SECONDS = 1

/** …except while the machine's OWN GRENADE is live: none at all. The fire
 * key is the detonator, and the window a thrown grenade spends rolling past
 * a foe is a fraction of a second — a once-a-second glance missed it every
 * time (measured on ESTU: the roll crossed the foe's whole core between two
 * mulls, detonated "at rest" 2300 units past him, and the endgame looped on
 * that throw for a simulated hour). Watching a fuse is not thinking; the
 * mull is theatre and the theatre yields to the trigger. */
export const AI_FUSE_SECONDS = 0
