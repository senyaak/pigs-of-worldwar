// What becomes of a body: it lies until it is MARKED, its dying plays, the
// corpse BLOWS UP, and on dry ground a pair of boots stays on the spot, with
// crates of what it took in the battle round it.
//
// No blow makes one (`damage/dying-body.md` § No blow kills on the spot): a pig
// a blow brought to nothing flies, lands and stands there alive, and dies at
// the turn-end pass (lib/game/reaction.ts) or at the water's bite
// (lib/game/drowning.ts). Dying is a STATE CHANGE and no clip at all — the
// exe's state 6 of `[pig+0x2EC]`, "dead, corpse still in the world", in clip 29
// — and the dying clip is set only at the 6 → 7 edge, once the corpse is marked
// (0x46F62B, 0x46F732). On land the mark is the turn-end pass's, which finds it
// (`mark`, 0x49778A); in wet water the corpse marks itself the moment its feet
// are down, and drowns in clip 74 (0x46F5C7..0x46F614). Then the clip runs
// through where the body lies — no pig code moves it while it plays — unless
// the body is AWAKE in wet water: then the physics carries it down through the
// bed for the whole clip (`CorpseFall`). Only a corpse a lost turn left lying,
// thrown in there by a blast, is (§ The one awake corpse found). The corpse
// explodes, leaving the boots and its spilled crates (lib/game/deathSpill.ts);
// a death in the water goes off deep under the bed, one in the swamp's wet
// burns (`DeathKind.Swamp`), and neither leaves boots or crates
// (`leavesBoots`); an overkill (`gibbed`, lib/game/health.ts) and a crush
// (lib/game/crush.ts) skip all of it, the body simply goes (`dispatchedAtOnce`).
//
// Pure, like the rest of lib/game: pigs, the clips' state and a terrain query
// in; `dying`, `blasted` and `remains` out. What the boots LOOK like is the
// renderer's (three/remains.ts).

import { DRAG_TAU, FALL_TAU, TERMINAL_FALL } from './airStep'
import { ANIM, feetDownAt, inWater } from './locomotion'
import { FRAME_SECONDS } from './ballistics'
import { blastReach } from './grenade'
import { originY } from './body'
import type { Charge } from './blast'
import type { Point } from './pose'
import type { Anim } from './anim'
import type { Emit, PigId } from './events'
import type { Spin } from './spin'
import type { Game, Pig } from './game'
import type { Slot } from './inventory'
import { insideDropBox, spillOf } from './deathSpill'
import type { Spilled } from './deathSpill'
import { QUIET_STEPS } from './restRule'
import { SWAMP_TILE } from './terrain'
import type { TerrainQuery } from './terrain'
import { builtHalfHeight } from './breakableBox'
import { BOOTS_MODEL } from './targets'
import type { Target } from './targets'

/**
 * **THE CORPSE'S OWN BLAST**, out of the death dispatcher's four arms
 * (`finish` carries the whole read and the addresses). A land death is the
 * hard one — twenty points at a tight range — and the water death and the
 * gib are both half that over twice the ground.
 *
 * Damage is in 128ths like every other charge (lib/game/health.ts); the
 * ranges are `[effect+0x60]` and go through `blastReach`, which is the exe's
 * own `+ collider − 512` divisor.
 */
export const LAND_DEATH_DAMAGE = 0xa00
export const LAND_DEATH_RANGE = 0x400
export const WET_DEATH_DAMAGE = 0x500
export const WET_DEATH_RANGE = 0x800
/**
 * …and how hard each THROWS — `[effect+0x64]`, the FORCE the phantom sweep
 * divides by the pig's mass (lib/game/blast.ts, `flingSpeed`).
 *
 * `effects/notes.md`, the Pig::Die strengths: the land death is **0xCB2 =
 * 3250** and the water one **0xA28 = 2600**, the grenade's own. Both are
 * bigger than the damage they carry would suggest, which is the point of the
 * force being a column rather than a multiple: a body coming apart is a shove
 * before it is a wound.
 */
export const LAND_DEATH_FORCE = 3250
export const WET_DEATH_FORCE = 2600
/** The GIB throws harder than either: the kind-3 arm (0x468A23) sets its
 * 0x56 off with the wet death's range and damage but **force 0xFA0 = 4000**,
 * the swamp's (`damage/remains.md`, 0x468A5F). */
export const GIB_FORCE = 0xfa0
/** The effect ids the arms name: 0x56 on land and for a gib (parameter row
 * 7), 0x5B in the water (row 8). Neither row is transcribed, so the picture
 * falls back on the grenade's (lib/game/effectField.ts). */
export const DEATH_EFFECT = 0x56
export const WET_DEATH_EFFECT = 0x5b

/**
 * **THE SWAMP'S DEATH** — the dispatcher's kind 2, a body that ends in the
 * wet of a type-11 tile (`damage/remains.md`, 0x46FB26..0x46FB80). It BURNS:
 * the arm at 0x468967 (table 0x468B78) sets off id **0x42** at the corpse,
 * range 0x800, force 0xFA0, damage 0x500 (0x4689A3) — the wet death's damage
 * and reach, the gib's force. 0x42 reads parameter row 0 (`effects/
 * parameters.md`), the grenade's own picture, which is what the effect
 * field falls back on. Its noises are the arm's, not the blast's: `L_FLAME`
 * and a squeal, no `E_1` (audio/battleAudio.ts, off the `remains`).
 *
 * The arm's second effect, id 3 (0x4689DD), goes off at the same point: three
 * to seven grey STREAMERS thrown out of the body (`effects/streamers.md`,
 * lib/game/streamers.ts), announced as `streamersThrown` for the effect field.
 */
export const SWAMP_DEATH_EFFECT = 0x42
export const SWAMP_DEATH_DAMAGE = 0x500
export const SWAMP_DEATH_RANGE = 0x800
export const SWAMP_DEATH_FORCE = 0xfa0

/**
 * The death dispatcher's KIND, 0x4680E0's one argument, numbered as the exe
 * numbers it (`damage/remains.md`, the arm table at 0x468B78). Kind 4, the
 * silent one, has no caller here.
 */
export enum DeathKind {
  Land = 0,
  Water = 1,
  Swamp = 2,
  Gibbed = 3
}

/**
 * Which kind a whole body's death takes, by the ground it ENDED on — the
 * state-7 arm's test: kind 1 where the masked type is 4 and the point is in
 * the water (0x46FAC3 → 0x46FB1C), kind 2 where it is 0x0B and in the water
 * (0x46FB26 → 0x46FB80), kind 0 for anything else (0x46FB84), so the dry half
 * of a shore or a swamp is a land death. `wet` is the remake's own
 * in-the-water answer (`inWater`, lib/game/locomotion.ts: the type, the bit
 * and the art, and the feet at or under the surface), and the swamp is its
 * type-11 half.
 */
export const deathKind = (query: TerrainQuery, x: number, z: number, wet: boolean): DeathKind =>
  !wet ? DeathKind.Land : query.tileType(x, z) === SWAMP_TILE ? DeathKind.Swamp : DeathKind.Water

/**
 * The kind a death that SKIPS THE DYING hands the dispatcher at once, or null
 * for one that plays out and takes its kind from the ground (`deathKind`).
 * Neither of the two passes through states 6 and 7, so neither lies waiting
 * nor plays a clip (`damage/remains.md` § Who calls it):
 *
 * - an overkill calls it with kind 3 (0x467D10);
 * - a CRUSH (lib/game/crush.ts) pushes kind 2 (0x46D88A / 0x46D89C) and jumps
 *   from the pig update's crush arm straight to the state-7 arm's call
 *   (0x46D892 / 0x46D8A4 → 0x46FB86), whatever the ground under it: a crushed
 *   pig dies the swamp's death, burning, with nothing left behind;
 * - a pig with NO SHORE in reach (lib/game/noShore.ts) calls it with the kind its
 *   wrong tile picks, 0, 1 or 2 (0x4731F5), and nothing on that path sets a clip
 *   (0x4730D5..0x47321E).
 */
export const dispatchedAtOnce = (
  gibbed: boolean,
  crushed: boolean,
  noShore: DeathKind | undefined
): DeathKind | null =>
  noShore !== undefined ? noShore : gibbed ? DeathKind.Gibbed : crushed ? DeathKind.Swamp : null

/**
 * Whether a death of this kind leaves the BOOTS: kind 0 alone. Every other
 * kind jumps over the whole block that makes them, and the crates with them
 * (`damage/remains.md`, 0x468335 → 0x468837).
 */
export const leavesBoots = (kind: DeathKind): boolean => kind === DeathKind.Land

/**
 * The BOOTS' box half-height, `[shape+0x24]`: the constructor
 * builds their box through `Object::MakeCollider(0, 0x80, 0x40, 0x40)`
 * (0x48D2F6), whose resize halves the sides into the half-extents 32, 32 and
 * 64 (0x4AA942..0x4AA990, 0x40568C..0x4056A9; `damage/remains.md` § The
 * boots' body) — the box lib/game/breakableBox.ts holds for them.
 */
export const BOOTS_HALF_HEIGHT = builtHalfHeight(BOOTS_MODEL)

/**
 * Where a death leaves the BOOTS, game space, or null for none. The point is
 * the new body's, which is its box's centre:
 *
 * - only a land death leaves them (`leavesBoots`), and only with the body's x
 *   and z strictly inside ±0x3000 (`insideDropBox`, lib/game/deathSpill.ts;
 *   0x468362..0x4683DD);
 * - they go at the body's whole x and z (0x4AE390 at 0x4685FD, 0x468611), on
 *   `Map::SampleHeight` there (0x46861D) — the COLLISION ground, not the
 *   body's height, so a body dying in the air over lower ground leaves them
 *   down on it — and the new body's y is then raised by twice its
 *   half-height, 64 (0x46864E..0x4686AA): its centre 64 over the
 *   ground, its underside 32 over it.
 *
 * In the score game none at all: after the crates the block tests
 * `[game+0x33D]` and jumps past the boots (0x468525..0x468533 → 0x468837),
 * which `finish` asks before it asks this.
 */
export const bootsAt = (query: TerrainQuery, kind: DeathKind, x: number, z: number): Point | null => {
  if (!leavesBoots(kind) || !insideDropBox(x, z)) return null
  const bx = Math.trunc(x)
  const bz = Math.trunc(z)
  return { x: bx, y: query.height(bx, bz) - 2 * BOOTS_HALF_HEIGHT, z: bz }
}

/** Each kind's own bang, the numbers above (`finish` carries the read).
 * Every one is QUIET: each arm of the dispatcher plays its own sounds and the
 * effect it raises plays none (`anim/moment-sounds.md` § The boots), so the
 * noise is the `remains`'s, by its kind (audio/battleAudio.ts). */
export const DEATH_CHARGES: Readonly<Record<DeathKind, Charge>> = {
  [DeathKind.Land]: {
    damage: LAND_DEATH_DAMAGE,
    reach: blastReach(LAND_DEATH_RANGE),
    effect: DEATH_EFFECT,
    force: LAND_DEATH_FORCE,
    quiet: true
  },
  [DeathKind.Water]: {
    damage: WET_DEATH_DAMAGE,
    reach: blastReach(WET_DEATH_RANGE),
    effect: WET_DEATH_EFFECT,
    force: WET_DEATH_FORCE,
    quiet: true
  },
  [DeathKind.Swamp]: {
    damage: SWAMP_DEATH_DAMAGE,
    reach: blastReach(SWAMP_DEATH_RANGE),
    effect: SWAMP_DEATH_EFFECT,
    force: SWAMP_DEATH_FORCE,
    quiet: true
  },
  [DeathKind.Gibbed]: {
    damage: WET_DEATH_DAMAGE,
    reach: blastReach(WET_DEATH_RANGE),
    effect: DEATH_EFFECT,
    force: GIB_FORCE,
    quiet: true
  }
}

/**
 * How far under the BED the wet death goes off, in the exe's units: its arm
 * writes `SampleHeight(x, z) − 0x3E8` over the blast point's height
 * (`damage/remains.md`, 0x4688E0..0x4688EF) — the collision ground at the
 * body's x and z, not the body, so it is as deep under any body, fallen or
 * not.
 */
export const WET_DEATH_DEPTH = 0x3e8

/** How far under the body's own point the dispatcher's `P` is (0x468299). */
export const BLAST_UNDER_BODY = 5

/**
 * **A WOKEN CORPSE FALLS THROUGH THE BED.** No pig code moves a dying body,
 * but the physics integrates every body still on its awake list, and the
 * 6 → 7 edge takes the body out of the sweeps, so nothing stops it
 * (`damage/dying-body.md`: state 7 0x46F9ED..0x46FB88, the step
 * 0x4167DD..0x4167F5, bit 0 at 0x46F6F4). A corpse that dies where it stands is
 * asleep, so it lies still; the one awake is a corpse lying in state 6, the one
 * a LOST TURN left (`turns/lost-turn-corpse.md`), that a blast then wakes and
 * throws (`wake`, 0x40A309). It does not fly and no landing settles it; in wet
 * water its dying
 * starts on the first update with the feet down, the velocity zeroed
 * (0x46F614), and it falls under the pig's own force — `(−320 − v)/32` a
 * frame after the integrator's `v −= v/128` (0x410DE0, `TERMINAL_FALL`,
 * `FALL_TAU`, `DRAG_TAU`) — for the whole clip: about 11,700 exe units by the
 * time the dispatcher reads its point. Straight down: the velocity was zeroed
 * and the force has no sideways part.
 *
 * `v` is the exe's own, a distance a frame with y up, so the step is whole
 * exe frames; `carry` is the part of a frame the engine's shorter steps have
 * not made up yet.
 */
interface CorpseFall {
  v: number
  carry: number
}

/** The pig's falling force and the integrator's drag, per exe frame. */
const FALL_TERMINAL_PER_FRAME = TERMINAL_FALL * FRAME_SECONDS
const FALL_FRAMES = Math.round(FALL_TAU / FRAME_SECONDS)
const DRAG_FRAMES = Math.round(DRAG_TAU / FRAME_SECONDS)

/** How long a woken corpse lies still before the rest rule takes it off the
 * awake list: its count passes twelve on the thirteenth quiet step
 * (0x4154C4..0x4154DA, lib/game/restRule.ts). The remake's corpse does not
 * bounce under the physics as the exe's does (`damage/dying-body.md` § The one
 * awake corpse found): the steps are counted from the moment its flight lets it
 * go. */
const ASLEEP_AFTER = (QUIET_STEPS + 1) * FRAME_SECONDS

/** Step a falling corpse by `delta` seconds, whole exe frames at a time, in
 * the integrator's order (`damage/dying-body.md`, 0x410DE0). Game y is down. */
const sink = (pig: Pig, fall: CorpseFall, delta: number): void => {
  fall.carry += delta / FRAME_SECONDS
  while (fall.carry >= 1 - 1e-9) {
    fall.carry -= 1
    fall.v -= fall.v / DRAG_FRAMES
    const pull = (-FALL_TERMINAL_PER_FRAME - fall.v) / FALL_FRAMES
    pig.position.y -= fall.v
    fall.v += pull
  }
}

interface Corpse {
  pig: Pig
  /** Whether it is DYING in the water — the drowning clip. Decided at
   * the moment the dying starts, not the moment of death: a blast throws
   * bodies, and where one ENDS is what it drowns or lies in. */
  wet: boolean
  /** Which arm its bang takes (`deathKind`), decided with `wet`. */
  kind: DeathKind
  /** Lying dead with its dying clip not started — the exe's state 6, in the
   * WOUNDED pose. */
  lying: boolean
  /** Whether the pass has marked it: the exe's `[pig+0x233]`, without which a
   * corpse on land lies on (0x46F62B). */
  marked: boolean
  /** Whether a blast has woken the body since it died (`wake`). */
  woken: boolean
  /** How long a woken body has lain still since its flight let it go, in
   * seconds: the rest rule's count of quiet steps (`awake`). */
  quiet: number
  /** Its fall through the bed while the clip plays, or null when it lies
   * still (`CorpseFall`). Decided with `wet`. */
  fall: CorpseFall | null
  /** Whether the camera leaves it alone and the turn goes on: one drowning in a
   * mount, or any but the acting pig's. Outside camera mode 2
   * (0x468AD4, senyaak/pigs-of-worldwar#1503) only the turn-end pass sends the
   * camera to a corpse (0x497791..0x4977A7), and in the water it marks itself, so
   * no pass finds it (0x46F60D; `damage/dying-body.md` § The camera on a dying pig,
   * `damage/dying-inside.md` § How it ends). The acting pig's own drowning ends its
   * turn, which has its own camera (lib/game/battle/endTurnCamera.ts). */
  unwatched: boolean
}

export interface Corpses {
  /**
   * This pig has just died: it lies dead until its dying starts — or, for a body
   * already playing its death out, it ends at once when `atOnce` says so. `atOnce` is
   * the kind of a death that skips the dying (`dispatchedAtOnce`: the
   * overkill, lib/game/health.ts GIB_BELOW, and the crush) — no clip, the
   * bang and the body gone on the spot — or null for one that dies by the
   * ground it lies on. `noShore` is the drowning with no way out
   * (lib/game/noShore.ts), which the camera leaves alone like any other drowning
   * (`Corpse.unwatched`): the dispatcher's own call is made in camera mode 2 only
   * (0x468AD4).
   */
  claim(pig: Pig, atOnce: DeathKind | null, noShore?: boolean): void
  /**
   * A blast's sweep has reached this body: a corpse still LYING (the exe's
   * state 6) is woken like a living pig, and the answer is true. The sweep's
   * candidates are the bodies without bit 0 of `[body+0x44]`, which only the 6 → 7 edge sets (0x46F6F4), and the sweep
   * wakes each (0x40A309) whatever the pig's state (`damage/dying-body.md`,
   * `weapons/fire/phantom-sweep.md`). A corpse whose dying is on is out of
   * the sweep, and anything else is not a corpse here: false.
   */
  wake(pig: Pig): boolean
  /**
   * **THE TURN-END PASS HAS FOUND THIS CORPSE** and marks it (the walk's stop
   * 0x49772F, the mark 0x49778A; lib/game/battle/hurtWatch.ts), so its dying
   * starts on its next update.
   *
   * Nothing else marks one on land (`[pig+0x233]`: the constructor, the score
   * game's return, the water 0x46F60D and the pass), so **a corpse a LOST TURN
   * leaves lies on** in state 6 (0x46F62B), however still the field is, through
   * the turns after until one ends in a pass (`turns/lost-turn-corpse.md`): when
   * no pig of a side can act, `Game::NextTurn` runs the top-of-turn pass on the
   * pig it passes over (0x48F946) and only then writes mode 3 (0x48F95B), over
   * the mode 13 the poison's death asked for, and mode 3 ends in `NextTurn`
   * (0x4910A1) with no pass. The exe's defect, built as it has it
   * (docs/facts/exe-fixes.md).
   */
  mark(pig: Pig): void
  /**
   * This pig has got up (lib/game/revival.ts): its death stops where it was. The
   * dispatcher is called from the state-7 arm alone (0x46FB88), so a pig put
   * back to state 0 before it has no blast, no boots and no crates of this death.
   */
  forget(pig: Pig): void
  /**
   * **THE SPIN A BLAST LEAVES ON A CORPSE** (`[pig+0x220]`, 0x40A3EB..0x40A414):
   * the sweep adds it to any pig it pushes, but only a FLYING pig is turned by it
   * (0x46EACA) and only a flying one's contacts halve it, so a corpse's stays as
   * it is, one blast's added to another's, unseen, its dying and its end
   * included (`movement/flight-spin.md` § A dead pig's spin).
   */
  keepSpin(pig: Pig, amount: Spin): void
  /** …until something gets the pig up and flying: that flight's (0x46EACA), whose
   * settle ends it (0x471600). None left after. */
  takeSpin(pig: Pig): Spin
  /** Burn the deaths down; once a step, after the tumbles — a corpse a blast
   * threw finishes its flight before it finishes its death. */
  update(delta: number): void
  /** How many bodies are still playing out — what a spec can wait on. */
  live(): number
  /**
   * How many of those have their DYING actually ON — corpses still lying excluded.
   * A LYING corpse waits for the pass, so it
   * must not hold the beats that lead there (`settling`,
   * lib/game/battle/waits.ts), while a PLAYING one holds them: the state-7 arm
   * raises `[0x537FC0]` on every update (0x46FA64, `turns/pass-state-7.md`).
   */
  playing(): number
  /**
   * Whether THIS pig's dying is on: the exe's state 7. The state-6 arm takes
   * the body out of the physics on its way there, `[body+0x44] |= 1` at
   * 0x46F6F4, once the body is at rest (0x46F638..0x46F6E9) and just before it
   * writes the 7 (0x46F732), and a body out of the physics is never among a
   * sweep's candidates (`movement/sweep.md` § The candidates,
   * 0x406A3C..0x406A42). A corpse still lying (state 6),
   * the one a lost turn left, is in it.
   */
  playingOut(pig: Pig): boolean
  /**
   * **How many corpses' bodies are on the physics' awake list** while no flight
   * carries them (lib/game/battle/awake.ts): the one a blast's sweep woke where
   * a lost turn left it (`wake`; 0x40A309 → the wake's link 0x4A97CE,
   * `damage/dying-body.md` § The one awake corpse found). While the blast's
   * throw has it in the air it is the tumble's, counted with the pigs in the
   * air. Come down on land, it is put back to sleep by the rest rule once more
   * than twelve quiet steps have run (0x4154C4..0x4154DA, lib/game/restRule.ts).
   * Come down on wet water, it marks itself without leaving the list
   * (0x46F60D, 0x46F614) and falls through the bed for its whole clip
   * (`CorpseFall`), until the dispatcher takes it off at the clip's end
   * (0x4682CB → 0x4A9E50, the unlink 0x4A9EC1).
   */
  awake(): number
  /**
   * The body whose DYING is on right now — where it lies, or null while
   * nobody's clip plays. The exe's mode 15, the dying pig watched: the battle
   * mirrors this onto the aftermath camera every frame, the way it follows a
   * crate down (lib/game/battle.ts). The body lies where it came to rest
   * while its clip plays, or goes down with it when it falls (`CorpseFall`),
   * and the watched point is the body's own either way. The pass marks one at a
   * time, as 0x497760 does; of several drowning at once the first claimed is
   * the one watched. One drowning in a mount, or out of its own turn, is watched
   * by nobody (`Corpse.unwatched`).
   */
  watching(): (Point & Pick<Pig, 'id'>) | null
  /** Drop everything: a new battle. */
  clear(): void
}

export function createCorpses(
  world: {
    anim: Anim
    query: TerrainQuery
    /** Whether a blast still has this body in the air (lib/game/tumble.ts). */
    tumbling: (pig: Pig) => boolean
    /** Stop this body's flight where it is: the water's start hands the body
     * zero vectors (0x4A9EE0 at 0x46F614, `damage/dying-body.md`), the battle's
     * `still`. */
    still: (pig: Pig) => void
    /** The battle's one random stream (lib/game/random.ts) — the dying clip
     * is ROLLED, seventeen of them, the exe's own `rand() % 0x11 + 0x39`. */
    roll: () => number
    /** The body of a pig a mount has (lib/game/indoors.ts, `seatedAt`), or null for
     * one outside. */
    seatedAt: (pig: Pig) => Point | null
    /** Whether this is the pig whose turn it is. */
    acting: (pig: Pig) => boolean
    /** Which side fields this pig — what the `dying` event carries so the
     * voice bank can speak with the squad's own voice. */
    sideOf: (pig: Pig) => number
    /** Whether the gas's bit is still up on this body — the dying arm tests
     * it (0x46F881, `anim/faces.md`) and the `dying` event carries it, so the
     * sound can play `P_SICK` in place of the death line. */
    poisoned: (pig: Pig) => boolean
    /**
     * Set the corpse's own bang off — a REAL blast, damage and all
     * (lib/game/blast.ts, `burst`, which emits the picture itself).
     *
     * It is a port rather than a call because a corpse knows nothing about
     * who else is standing about; the engine hands it the same blast world
     * every grenade uses.
     *
     * This is the effect MADE (`announceBurst`): its sweep is the next port's.
     */
    blast: (at: Point, charge: Charge) => void
    /** …and that blast's SWEEP (`sweepBurst`), the effect's first update, which
     * comes after the dispatcher that made it has returned (0x4680E0..0x468B74). */
    sweep: (at: Point, charge: Charge) => void
    /**
     * Put a crate holding `amount` of `skill` on the field at `at` (game
     * space, `y` the body's soles), turned by `bearing` — the scenery's `handOut`
     * (lib/game/scenery.ts): what a land death spills (lib/game/deathSpill.ts).
     */
    handOut: (skill: Slot['skill'], amount: Slot['amount'], at: Point, bearing: Spilled['bearing']) => void
    /**
     * Stand a land death's BOOTS on the field at `at`, their box's centre
     * (`bootsAt`), as the breakable prop they are, and answer with the id the
     * battle gave them (lib/game/targets.ts, `bootsTarget`). `heading` is the way the
     * pig faced, which they lie along (0x46854C, 0x468634).
     */
    leaveBoots: (at: Point, heading: Pig['heading']) => Target['id']
    /**
     * Run the command this pig carries — the one its map marker hung on it
     * (0x4A62A7) — the way any finished object's runs (`Object::RunScript`,
     * 0x4AA170; lib/game/scenery.ts, `advance`). `fromY` is where the body
     * was, the finisher's height a canopy drop is measured from.
     */
    runScript: (pig: Pig, fromY: number) => void
    /**
     * The score game, or null (lib/game/game.ts, `Game.scoreGame`): its land
     * death leaves no boots (0x468525), and its pig comes back.
     */
    scoreGame: Game['scoreGame']
    /**
     * Send the pig back (lib/game/respawn.ts): in the score game the shared
     * tail takes it out of the map's lists and calls the respawn 0x467220 last
     * of all (0x468B0A..0x468B29).
     */
    respawn: (pig: Pig) => void
  },
  emit: Emit
): Corpses {
  const dying: Corpse[] = []
  /** What `keepSpin` keeps. */
  const spins = new Map<PigId, Spin>()

  /**
   * The end of it: the crates and the boots on land, the bang, and the pig is off the map — for good
   * everywhere but the proving ground (lib/game/provingDummies.ts) and a death match, where it
   * comes back (lib/game/respawn.ts).
   *
   * **THE CORPSE'S BANG IS A REAL BLAST** — read out of the exe 2026-08-25
   * after play asked "взрыв свина не дамажит никого?", because it did not.
   * The death dispatcher is `0x4680E0(kind)`, reached for an ordinary death
   * from the state-7 arm at `0x46fb88` and for an overkill from `0x467d10`,
   * and every kind allocates an effect and calls
   * `0x487AD0(x, z, id, RANGE, 1, ?, DAMAGE)`:
   *
   * | death | id | range | damage |
   * | ----- | -- | ----- | ------ |
   * | on land (`0x4688ad`) | 0x56 | 0x400 | 0xA00 — twenty points |
   * | in water (`0x468927`) | 0x5B | 0x800 | 0x500 — ten |
   * | in the swamp (`0x4689a3`) | 0x42 | 0x800 | 0x500 — ten |
   * | GIBBED (`0x468a5f`) | 0x56 | 0x800 | 0x500 — ten |
   *
   * The id is what makes it hurt: Effect::Init's tail (`0x489493`) gates on
   * `0x41 <= id <= 0x63` and only then writes the damage, the range and the
   * phantom collision sphere — and `Pig::OnHitObject`'s effect arm
   * (`0x4778ae` → `0x477c22`) runs the ordinary falloff and calls
   * `TakeDamage(amount, 0)`. Kind 0, so a corpse's blast can overkill the
   * next pig and GIB it in turn. It cannot hurt the dead: `TakeDamage`
   * returns at once for states 6, 7 and 8 (`0x467ac9`), and `burst` deals
   * them nothing; a corpse still lying is only woken and thrown (`wake`).
   *
   * Two things are NOT the exe's and both are already this engine's rule.
   * The exe's corpse blast writes no impulse at all — neither velocity
   * primitive is called anywhere in `0x4680E0..0x468B70` or in the blast arm
   * — but in this remake every blast throws, which is `[play]`'s own
   * override (lib/game/blast.ts says where it came from). And the PICTURE
   * stays the grenade's row: 0x56 reads parameter row 7 and 0x5B row 8,
   * neither transcribed, so `effectField` falls back on row 0.
   */
  const finish = (pig: Pig, kind: DeathKind, unwatched = false): void => {
    const charge: Charge = unwatched ? { ...DEATH_CHARGES[kind], unwatched: true } : DEATH_CHARGES[kind]
    // A land death first spills, as crates, the first four slots the pig
    // filled in the battle — the kind-0 block, before the shared tail and the
    // blast (`damage/remains.md` § Kind 0 only, 0x468335..0x468504;
    // lib/game/deathSpill.ts). Each has its centre at the body's own, the way the
    // skip-turn ladder's has at the pig's (lib/game/battle/handover.ts), is turned
    // by the bearing it lies along (0x4684DA), and hangs there until the corpse's own blast below throws it (lib/game/blast.ts).
    if (kind === DeathKind.Land) {
      for (const crate of spillOf(pig.carrying, pig.position.x, pig.position.z)) {
        world.handOut(crate.skill, crate.amount, { x: crate.x, y: pig.position.y, z: crate.z }, crate.bearing)
      }
    }
    // …then the BOOTS, still inside the kind-0 block and before the blast: the
    // breakable constructor at 0x468634, after the crates' loop (0x468453..
    // 0x468504) and ahead of the land arm's blast (0x4688AD), so they take the
    // id after the crates'. That blast does not reach them, nor does any
    // other (`damage/remains.md` § The boots' body).
    const standing = world.scoreGame === null ? bootsAt(world.query, kind, pig.position.x, pig.position.z) : null
    const boots = standing === null ? null : { id: world.leaveBoots(standing, pig.heading), ...standing }
    // Centred on the body rather than its soles, where it lies or where its
    // fall has taken it (`CorpseFall`) — the dispatcher's `P`, the body's own
    // point (0x46824B). The wet death alone goes off deep under the bed instead
    // (WET_DEATH_DEPTH), which the see-through sheet shows (three/terrain.ts).
    // One that died in a mount goes off at the mount's middle, 5 under it
    // (`P`, 0x468299; `damage/dying-inside.md` § How it ends).
    const seat = world.seatedAt(pig)
    const at: Point = {
      x: pig.position.x,
      y:
        kind === DeathKind.Water
          ? world.query.height(pig.position.x, pig.position.z) + WET_DEATH_DEPTH
          : seat === null
            ? originY(pig.position.y, pig.body)
            : seat.y + BLAST_UNDER_BODY,
      z: pig.position.z
    }
    // The state is 8 before the dispatcher makes anything (0x468232).
    pig.gone = true
    world.blast(at, charge)
    // …and the swamp's second effect, 0x03, at the same point (0x4689DD).
    if (kind === DeathKind.Swamp) emit({ kind: 'streamersThrown', at: { ...at } })
    emit({
      kind: 'remains',
      pig: pig.id,
      at: { ...pig.position },
      heading: pig.heading,
      boots,
      death: kind
    })
    // …and last of all, every kind, the pig's own command: the shared tail
    // turns the camera on the dying pig (0x468AA8) and then calls
    // `Object::RunScript` on it (0x468AE5, `damage/remains.md` § The end,
    // `script/notes.md` § Who runs it). A crate it makes waits, hidden, for the
    // crate turn like a broken carrier's (lib/game/crateTurn.ts).
    world.runScript(pig, pig.position.y)
    // …and in the score game it comes back (0x468B0A..0x468B29).
    if (world.scoreGame !== null) {
      world.respawn(pig)
      // …with no spin (0x4673E2).
      spins.delete(pig.id)
    }
    // The blast sweeps only now, on its first update: what it breaks goes after
    // this death is over, the building that gets this very pig up again among it
    // (`objects/dead-pig-put-out.md` § The pass's own pig; lib/game/revival.ts).
    world.sweep(at, charge)
  }

  return {
    claim(pig, atOnce, noShore = false) {
      if (pig.gone) return
      const already = dying.findIndex((one) => one.pig === pig)
      if (already >= 0) {
        // A body already dying takes a death that skips the dying: the map's bound, whose
        // arm asks no health and calls the dispatcher at once, kind 3, on a corpse in
        // state 6 or 7 (`terrain/boundary.md`, 0x46CEB6, 0x46D076). Its wait or its clip
        // is cut short and it comes apart where it was put.
        if (atOnce === null) return
        dying.splice(already, 1)
      }
      if (atOnce !== null) {
        // The dispatcher called straight away (`dispatchedAtOnce`): the body
        // goes on the spot, no dying clip. An overkill's bang is the GIB's
        // own, wider and weaker than a whole body's (0x467d10 → 0x4680E0(3)
        // → 0x468a5f: id 0x56 at range 0x800 for 0x500, ten points over twice
        // a grenade's reach); a crush's is the swamp's (0x4680E0(2) →
        // 0x4689A3), with its streamers.
        finish(pig, atOnce, noShore && !world.acting(pig))
        return
      }
      // The aiming ARMS come down with the pig: the weapon overlay owns the
      // upper body and nothing else clears it on a corpse — without this a
      // body fell over still sighting down its rifle.
      world.anim.overlay(pig, -1, 0)
      // Death is a STATE CHANGE, not a clip: the body lies in the WOUNDED pose
      // (the exe's state 6, clip 29), and the dying starts in `update`, once
      // it is marked.
      world.anim.setClip(pig, ANIM.WOUNDED)
      dying.push({
        pig,
        wet: false,
        kind: DeathKind.Land,
        lying: true,
        marked: false,
        woken: false,
        quiet: 0,
        fall: null,
        unwatched: false
      })
    },

    update(delta) {
      for (const one of [...dying].reverse()) {
        const { pig } = one
        // An earlier one's blast broke the building that got this one up (`forget`).
        if (!dying.includes(one)) continue
        if (one.lying) {
          // A woken body lying still counts toward the rest rule's sleep
          // (`awake`); one a flight still carries is not quiet.
          if (one.woken && !world.tumbling(pig)) one.quiet += delta
          const { x, y, z } = pig.position
          // IN THE WATER the corpse marks itself: the state-6 arm, finding the
          // feet down (`feetDownAt`, 0x479B30's flag) on a wet tile, sets
          // `[pig+0x233]` and hands the body zero vectors (0x46F5C7..0x46F614,
          // `damage/dying-body.md`), so the dying starts on that update,
          // whatever the rest of the field is doing.
          // A body still FLYING is the flight's first (the arm returns while
          // `[pig+0x21C]` is up, 0x46F4EF..0x46F4F7); a WOKEN one is not
          // flying, the physics carries it, so its flight here is no bar.
          const flying = world.tumbling(pig) && !one.woken
          const drowning = !flying && feetDownAt(world.query, x, y, z) && inWater(world.query, x, z, y)
          if (drowning) {
            world.still(pig)
          } else if (!one.marked || world.tumbling(pig)) {
            // ON LAND it waits for the pass's mark (`mark`, 0x46F62B), and the
            // corpse must be at rest (0x46F638..0x46F6E9).
            continue
          }
          one.lying = false
          // WHERE it ended is what it dies in: a body thrown off a deck
          // drowns in the bay, not on the bridge it was hit on.
          one.wet = inWater(world.query, pig.position.x, pig.position.z, pig.position.y)
          // …and which arm its bang takes: the tile under it, read where it
          // lies — x and z do not move while the clip plays, so this is the
          // tile the exe's state-7 arm reads at the clip's end.
          one.kind = deathKind(world.query, pig.position.x, pig.position.z, one.wet)
          // …and whether it goes on down: a woken body in wet water is still
          // on the physics' awake list when its clip starts (`CorpseFall`).
          one.fall = one.wet && one.woken ? { v: 0, carry: 0 } : null
          one.unwatched = one.wet && (world.seatedAt(pig) !== null || !world.acting(pig))
          emit({
            kind: 'dying',
            pig: pig.id,
            player: world.sideOf(pig),
            voice: pig.voice,
            origin: pig.origin,
            wet: one.wet,
            poisoned: world.poisoned(pig),
            ...(one.unwatched ? { unwatched: true } : {})
          })
          // Which fall this pig takes is ROLLED off the battle's own stream —
          // seventeen of them, the exe's `rand() % 0x11 + 0x39` at the same
          // edge (lib/game/locomotion.ts, DEATHS) — so a lockstep battle
          // still buries everyone the same way.
          world.anim.playOnce(
            pig,
            one.wet
              ? ANIM.DROWNING
              : ANIM.DEATHS[Math.floor(world.roll() * ANIM.DEATHS.length) % ANIM.DEATHS.length]
          )
          continue
        }
        // No pig code moves the body while its clip plays (the exe's state 7
        // writes no position); a woken corpse in wet water is the physics'
        // to carry down (`CorpseFall`, `damage/dying-body.md`).
        if (one.fall) sink(pig, one.fall, delta)
        // The clip holds its last frame when it is done (lib/game/anim.ts),
        // and a blast can throw even a dying body again: its new flight
        // finishes before its death does.
        if (world.anim.animating(pig) || world.tumbling(pig)) continue
        // The bang, where the body is — deep under the bed for a drowned
        // one, which the exe also gives its own weaker-but-wider charge, and
        // one in the swamp burns (see `finish`).
        dying.splice(dying.indexOf(one), 1)
        finish(pig, one.kind, one.unwatched)
      }
    },

    forget(pig) {
      const at = dying.findIndex((one) => one.pig === pig)
      if (at >= 0) dying.splice(at, 1)
    },

    wake(pig) {
      const one = dying.find((corpse) => corpse.pig === pig)
      if (one === undefined || !one.lying) return false
      one.woken = true
      one.quiet = 0
      return true
    },

    keepSpin(pig, amount) {
      spins.set(pig.id, (spins.get(pig.id) ?? 0) + amount)
    },

    takeSpin(pig) {
      const kept = spins.get(pig.id) ?? 0
      spins.delete(pig.id)
      return kept
    },

    mark(pig) {
      const one = dying.find((corpse) => corpse.pig === pig)
      if (one === undefined) console.warn(`corpses: pig ${pig.id} marked with no corpse of its own`)
      else one.marked = true
    },

    live: () => dying.length,
    playing: () => dying.reduce((count, one) => count + (one.lying ? 0 : 1), 0),
    playingOut: (pig) => dying.some((one) => one.pig === pig && !one.lying),
    awake: () =>
      dying.filter(
        (one) =>
          one.woken &&
          !world.tumbling(one.pig) &&
          (one.lying ? one.quiet < ASLEEP_AFTER - 1e-9 : one.fall !== null)
      ).length,
    watching: () => {
      const one = dying.find((corpse) => !corpse.lying && !corpse.unwatched)
      return one
        ? { id: one.pig.id, x: one.pig.position.x, y: one.pig.position.y, z: one.pig.position.z }
        : null
    },
    clear: () => {
      dying.length = 0
      spins.clear()
    }
  }
}
