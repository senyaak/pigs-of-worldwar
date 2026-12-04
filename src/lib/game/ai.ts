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
import type { Building } from './indoors'
import type { MountClass } from './mounts'
import type { PathObject } from './pathSearch'
import type { MapCells } from './mapCells'
import type { Fallback } from './fallbackSpot'
import type { Obstacle } from './obstacles'
import type { PathField } from './pathField'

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
  /** `[pig+0x1D0]`: the pigs of other sides it has killed this battle
   * (lib/game/scoreboard.ts). */
  kills: number
  /** `[pig+0x1C8]`: the points it has dealt to other sides this battle. */
  dealt: number
}

/**
 * One choice as the price list weighed it (lib/game/evaluate.ts) — what the
 * telemetry keeps where the selection would throw the losers away. The
 * flip-flop class of bug is INVISIBLE without these: two foes pricing level
 * makes the winner swap on a stride, and a log that shows only winners shows
 * two sensible decisions instead of one oscillation.
 */
export interface Candidate {
  skill: number
  kind: 'gun' | 'melee' | 'lob' | 'plant' | 'crate'
  target: Seen
  /** What the selection compares — worth less the approach tax. */
  score: number
  /** The undiscounted HP differential. */
  worth: number
  /** What the brain BELIEVED it was worth, misjudgment applied — set only
   * on the options the selection actually weighed (lib/game/grunt.ts,
   * `MISJUDGE`; the per-target losers keep their exact arithmetic). What
   * the telemetry prints beside the true score. */
  judged?: number
  /**
   * …and the same belief with the DUMB EYE left out (lib/game/grunt.ts,
   * `NEAR_POINTS`): what the pig thinks the thing is WORTH, as against how
   * much it WANTS it.
   *
   * The two are different questions and only one of them is nearness. An
   * election is "which of these do I go for", and a three-year-old answers it
   * with whatever is closest — that is `judged`. A BAR is "is this worth a
   * detour at all" (`ERRAND_WORTH`), and nearness must not clear one: with
   * the eye in the number every crate within a few tiles cleared every bar,
   * and play's rule for the dumb end is the opposite — "он должен очень в
   * редких случаях тогда брать ящики".
   */
  believed?: number
}

/**
 * One decision, explained — why the order is the order. Telemetry only:
 * nothing in the engine reads a thought back, so it can never steer play.
 */
export interface Thought {
  /** Which rung of the brain's ladder answered (lib/game/grunt.ts). */
  rung: string
  /** Everything the price list weighed, losers included — negatives too,
   * because "why did it PASS" is a question about scores under zero. */
  candidates: Candidate[]
  /** The winner, by reference one of `candidates`, or null when nothing
   * scored above zero. */
  chose: Candidate | null
  /** True when the winner was not ELECTED this decision but HELD from the
   * turn's standing plan (lib/game/plan.ts) — and then `candidates` is
   * EMPTY on purpose: the price list is the expensive thing in a turn and
   * re-running it to fill a log is the very bill the plan was made to stop
   * paying. The kit line is written where the plan was made. */
  held?: boolean
  /** The plan's shape, for the telemetry: where the price list means the
   * legs to go, how far that is, and how much ground the turn's one flood had
   * to settle to find it (the `[perf]` line's other half). */
  plan?: {
    goal: { x: number; z: number }
    walk: number
    errand: boolean
    cells: number
  }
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
  /** …and how long a WHOLE turn is on this map (lib/game/turns.ts) — what
   * the price list costs a walk in: an option two turns away is worth what
   * it does two turns from now (lib/game/evaluate.ts, `turnsAway`). */
  turnSeconds: number
  /** How well this machine THINKS, 0..1 — the campaign ramp's dial
   * (lib/game/wits.ts). It slides the choosing weights (the crate appetite,
   * the misjudgment); it never picks behaviours, and it does not touch the
   * aim, which is the exe's error (lib/game/aimError.ts). */
  wits: number
  /** The map's id, `[0x520700]` — what the computer's aim error steps back
   * by, one step per four ids (lib/game/aimError.ts). */
  mapId: number
  /** How the last order ended — `blocked` is the world saying no, and the
   * cue to think of something else. Null before the first order finishes. */
  previous: Outcome | null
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
    /** Its own health bar — the blast pricing counts the thrower among the
     * bodies a bad throw costs (lib/game/evaluate.ts). */
    health: number
    /** …and what its class STARTS at (lib/game/health.ts, `maxHealthFor`).
     * There is no ceiling in the engine — a 50-point crate on a 50-point
     * grunt leaves it at a hundred and the original allows it — so this is
     * not a clamp. It is what the brain calls TOPPED UP: a pig at or above
     * it gains nothing it can name from another health crate, which is what
     * stopped DEN crossing the map for a second one at hp100 (play,
     * 2026-08-25). */
    maxHealth: number
    /** …and how fast it WALKS, world units a second: its record's grant
     * (lib/game/walkGrant.ts, `walkSpeed`), sound and forward. What every
     * estimate of how long a walk takes is measured in — the price list's
     * turns away (lib/game/evaluate.ts) and the errand's clock
     * (lib/game/plan.ts) — because a commando's 15 covers more of a turn
     * than a grunt's 13. */
    walkSpeed: number
    /** `[ai+0x118]`, the pig's walk step: its stride in a frame, cut by
     * wounds (lib/game/computerWalk.ts, `walkStep`) — over which the
     * computer's walk slows before a waypoint. */
    walkStep: number
    /** Its rank, `[pig+0x19C]`, 0..16 — the class the record is built from
     * (`skills/class-records.md`). */
    rank: Pig['pigClass']
    /** The building or vehicle it sits in, or null on foot. */
    inside: { id: Building['id']; mount: MountClass } | null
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
  /** Everybody alive on the other sides. */
  foes: Seen[]
  /** Every pig alive on the map, in the pig list's order (`FieldPig`): what the
   * target pick walks (lib/game/targetPick.ts). */
  field: FieldPig[]
  /** Everybody alive on this side, the acting pig excepted. */
  friends: Seen[]
  /** Whether the acting pig is IN the water right now. Water KILLS a
   * non-swimmer by degrees (docs/ai.md), so a swimming brain has exactly
   * one thought: the shore (lib/game/grunt.ts). */
  swimming: boolean
  /** Whether the acting pig's CLASS crosses water alive — the commando
   * family (lib/game/drowning.ts, `SWIMMERS`). Play's rule on what that
   * buys: water is TRANSIT, never a destination — "в воде делать нечего,
   * максимум сократить путь". The route may cross it; nothing is ever done
   * in it, because the engine empties swimming hands. */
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
    resting: boolean
    rim: number
    speed: number
    /** Seconds since the throw left the hand — what the PLANNED press is
     * measured against (lib/game/grunt.ts). */
    age: number
  } | null
  /** A charge PLANTED and armed — the brain's business is being somewhere
   * else when it goes off (lib/game/grunt.ts, the flee). */
  planted: { x: number; z: number } | null
  /** The crates still on the ground: what walking over one would hand out —
   * a skill and rounds, or health when `skill` is null. */
  crates: { x: number; z: number; skill: number | null; amount: number }[]
  /** What the computer's path grid reads of the field as it now stands: the
   * other pigs drawn, the decoys, the mines the battle has changed and the
   * floors knocked loose (lib/game/pathField.ts). */
  pathField: PathField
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
  /**
   * The route from where the acting pig stands to a point, as the corners
   * of a walk — BEST EFFORT, the nearest reachable approach when the goal
   * cannot be had (lib/game/pathfind.ts). Null only when the start is
   * outside the world. Empty when standing as close as the ground allows.
   */
  route(to: { x: number; z: number }): { x: number; z: number }[] | null
  /**
   * **THE GROUND FLOODED ONCE** — what every point within `budget` walked
   * units costs to reach (lib/game/pathfind.ts, `flood`).
   *
   * The plan asks "where could I shoot him FROM" of a ring of marks round
   * every target it is weighing (lib/game/plan.ts), and asked of `route`
   * that is thirty A* searches a turn — the [perf] frames play saw
   * ("подвисает ход"). Asked of one flood it is thirty lookups. Null when
   * the pig stands outside the grid's world; then the crow line stands in
   * and `route` answers the one walk that matters.
   */
  reach(budget: number): {
    /** The walk's own length to a point, or Infinity — the legs do not go
     * there, or not inside the budget. */
    walk(to: { x: number; z: number }): number
    /** How many cells settled — the telemetry's own cost line. */
    cells: number
  } | null
  /** The collision ground at a point, Y-DOWN — what a dry-run throw lands
   * against (lib/game/evaluate.ts). Over water this is the SURFACE, not the
   * seabed: the engine douses a lob at the waterline, and a dry run that
   * flies on down to the basin floor invents an arc the throw cannot have. */
  groundAt(x: number, z: number): number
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
   * (`ai/walk-choice.md` § The shot's spots).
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
 * How little of the turn is left when the computer gives up what it was
 * doing — a walk included — for a heal or nothing: 500 hundredths, 800 inside
 * a vehicle or a building (`ai/walk.md` § The turn, 0x44165C..0x441689), once
 * a turn and only with nothing in the air.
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
