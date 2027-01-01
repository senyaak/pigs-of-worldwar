// What a GRENADE does, which is not what a bullet does.
//
// A gun and a grenade come out of the same projectile class and the same
// 40-byte row table at 0x4c2030 (`projectile.ts`), and then part company on
// three counts:
//
// 1. **The gauge is in the speed.** The constructor's flight speed is
//    `row.speed * charge >> 12` (0x432159), and only a gauge weapon has a
//    charge worth multiplying by — see `gauge.ts`. So a grenade leaves at
//    anything from nothing to the row's 300 a frame.
// 2. **It ARCS.** The projectile body is type 0x135D, and `0x4aa0d0` gives
//    everything that is not a pig the world's plain gravity — ten a frame
//    squared, with the integrator's drag skipped for that very type
//    (`PLAIN_GRAVITY` in ballistics.ts). A bullet's flight is short enough
//    for that not to show; three seconds of grenade is nothing but that.
// 3. **It does not expire by range.** Every gun's row carries a lifetime of
//    15 to 90 frames and a grenade's is 1000, which at 25 a second is
//    forty seconds. Running the lifetime out does not destroy a projectile
//    either — `0x4368f5` hands it to gravity and lets it drop. So a grenade
//    is not on a range clock at all; it is on its own FUSE.
//
// `weapons/fire.md`.
//
// Pure, seconds and game space (Y-down), like the rest of lib/game.

import {
  FIXED,
  GROUND_DEFAULT,
  PLAIN_GRAVITY,
  TILE_MATERIALS,
  fromExeFrames,
  fromExeSpeed
} from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { launchSpeed } from './gauge'
import { AIM_UNITS } from './aim'
import { GasCloud } from './gasCloud'
import { PROJECTILE, product, respondToSurface } from './contactResponse'
import type { Against, Inertia, Touch } from './contactResponse'
import { birthAxes } from './projectileBody'
import type { Axes } from './projectileBody'
import { birthPose } from './projectilePose'
import { startSink } from './waterSink'
import type { Sink } from './waterSink'
import type { RefusedFuse } from './fallingMine'
import type { Fan } from './bulletFan'
import type { Oriented } from './orientedBox'
import { PIG_CORNER_RADIUS, PIG_HALF } from './pigBox'
import type { Obstacle } from './obstacles'

/**
 * What a burst throws out — the shape every scattering destructor shares.
 *
 * They differ in a handful of numbers and nothing else, so they are fields
 * rather than five branches:
 *
 * | | CLUSTER (0x43290E) | MORTAR (0x4339A6) | AIRBURST (0x4333DC) | SUPER AIRBURST (0x433763) | MINE SHELL (0x4348B4) | FIRE RAIN SHELL (0x434543) |
 * | - | - | - | - | - | - | - |
 * | child | bomblet, id 421 | sub-shell, id 399 | sub-shell, id 399 | a whole AIRBURST, id 388 | a MINE-LAYER, id 426 | a fire-rain droplet, id 409 |
 * | ring | four at 0x3E8 (≈88°) | three at 0x3B6 (83.5°) | four at 0x3B6 | two at 0x3E8 | four at **0x226** (48.3°) | **seven** at 0x3B6 |
 * | yaw step | 0x400 — a quarter turn | 0x555 — a third | 0x400 | 0x800 — a half | 0x400 | **0x200** — an eighth, none at 315° |
 * | upright | one more, dead vertical at 0x400 | none | one more at 0x400 | none | one more at 0x400 | one more at 0x400 |
 * | seeded | no, the loop starts at 0 | yes, off the shell's own yaw | yes | yes | yes | yes |
 * | lift | 40 | 40 | **200** | 40 | **128** | 40 |
 * | charge | 0xFFF | 0xFFF | 0xFFF | **0x9C4** | **0x200**, the upright **0x80** | 0xFFF |
 * | owner | the thrower | the thrower | the thrower | the thrower | **nobody** | the thrower |
 *
 * Each steps the spawn HEIGHT per child so none is born inside the one
 * before it. The first three throw at FULL charge; the super's two leave at
 * 0x9C4, so its children fly at 500 × 0x9C4 >> 12 ≈ 305 a frame, and the
 * mine shell's ring at 512 × 0x200 >> 12 = 64.
 */
export interface Scatter {
  /** The pseudo-skill each child flies as — `BOMBLET`, `SUB_SHELL`. */
  child: number
  /** How many go round, and the pitch they all leave at. */
  count: number
  aim: number
  /** The yaw between them, in the engine's 4096 to a turn, added to the
   * engine heading — the 42 FIRE RAIN SHELL's is negative (its row says
   * why). */
  step: number
  /** One MORE child thrown at this pitch and no yaw at all, or 0 for a family
   * that has none. The cluster's dead-vertical fifth. */
  upright: number
  /** Whether the ring is measured off the PARENT's own yaw (0x433af3 adds
   * `[proj+0x94]`) or world-aligned (the cluster's loop, whose four-way
   * symmetry hides which it is). */
  seeded: boolean
  /** Spawn heights stepped this far apart, in the order the exe makes them. */
  lift: number
  /** The charge every child is constructed with, on the gauge's own 0..0xFFF
   * scale (`GAUGE_FULL`): the constructor's speed is `row.speed * charge >> 12`. */
  charge: number
  /** …and the UPRIGHT child's, where it is not the ring's: the MINE SHELL's
   * vertical goes at 0x80 against the ring's 0x200 (0x434AE8, 0x434999), so it
   * drops on the spot. Absent means `charge`. */
  uprightCharge?: number
  /** Whether the children are pushed with a NULL owner rather than the
   * parent's: the MINE SHELL's are (0x434A33/35, 0x434B57/59), so the mines
   * they lay are nobody's. Absent keeps the thrower. */
  ownerless?: boolean
}

/** One lobbed weapon's row, read out of 0x4c2030 the same way a gun's is. */
export interface Lob {
  /** The exe's projectile id, field +0x10 of the weapon's 80-byte record. */
  id: number
  /** …less 388, the row of the table. */
  kind: number
  /** Row +0x00, exe units a frame at FULL charge. */
  speed: number
  /**
   * Row +0x18 — **the FUSE, in engine frames**, and emphatically not the
   * damage this file first read it as.
   *
   * The projectile runs a seven-arm state machine on `[proj+0xB4]` against a
   * frame counter at `[proj+0xA8]` (0x436938, table at 0x436DA0). A grenade's
   * row +0x14 is non-zero, so the constructor starts it in **state 0**
   * (0x43200c); state 0 counts `[proj+0xBC]` = row +0x14 = **3 frames** and
   * then dispatches on row +0x1C's low byte, which for the whole family is 2
   * — the arm that zeroes the counter and moves to **state 1** (0x4369e3).
   * And state 1 is three instructions (weapons/fire/grenade-state-machine.md):
   * it compares the counter against the fuse (0x436a62), waits while the fuse
   * is not yet reached, and then moves to state 6 (0x436a6e), which marks the
   * projectile done.
   *
   * `[proj+0xB8]` is this field plus `rand() & 7`, written once in the
   * constructor (0x43208b, 0x432095). So a hundred and fifty frames and a
   * little; `fuseSeconds` has the whole of a shot's life.
   */
  fuse: number
  /**
   * Row **+0x14** — the frames of state 0 the thing spends before its fuse
   * starts, and it is per-row rather than the constant this used to be: three
   * for every grenade, **fifty for both TNTs**. Row +0x14 is also
   * the switch: nil sends the constructor straight into the fuse, which is what
   * a tripped mine does (lib/game/mines.ts).
   */
  arming: number
  /** Row +0x0C — what the blast takes off at its CORE, in 128ths of a point.
   * 3840 for the plain grenade, which is thirty points against a grunt's
   * fifty (`projectile.ts` has the whole ladder and the read). */
  damage: number
  /**
   * Row **+0x04** — what the blast effect's range argument is built from.
   *
   * Which argument that is was got wrong once and is now COUNTED rather than
   * guessed. `0x487AD0` is `ret 1Ch`, seven dwords, and the frame it hands to
   * `Effect::Init` is legible instruction by instruction (0x487b23..0x487b5c):
   * Init's arg 5 — the ID it dispatches on — is `0x487AD0`'s **arg 3**, Init's
   * arg 7, which 0x4894c3 stores at `[effect+0x60]`, is **arg 4**, and Init's
   * arg 10, stored at `[effect+0x68]`, is **arg 7**.
   *
   * The grenade's spawn is `0x487AD0(x, z, 0x54, row+0x04, 1, row+0x08,
   * row+0x0C)`, so the range is row **+0x04 = 1024** and not the 2600 of
   * +0x08 that a first reading took. **And +0x08 is followed now**: it is the
   * FORCE (`force` below), which nothing but the throw reads.
   */
  blast: number
  /**
   * Row **+0x08** — the FORCE, which is how hard the burst THROWS and is a
   * column of its own rather than anything derived from the damage
   * (lib/game/blast.ts, `flingSpeed`). `0x487AD0`'s sixth argument, kept at
   * `[effect+0x64]` and read by the phantom sweep alone.
   *
   * **It is 0 on everything that must not shove**: the three gases and the
   * MEDICINE BALL carry a real zero there, which is the same fact as their
   * phantom's push flag being clear.
   */
  force: number
  /** Row **+0x20** and **+0x22** — the projectile body's OWN physics material,
   * set in the constructor (0x4323e2) and multiplied by the surface's the way
   * a pig's is. See `lobBounce`. */
  friction: number
  restitution: number
  /**
   * **Whether it goes off the moment it TOUCHES something**, rather than on a
   * fuse — and it is read off the state machine rather than declared.
   *
   * The constructor picks the initial state from row +0x14 (0x43200c): non-zero
   * starts it in state 0, the arming count, which every grenade takes. **Nil
   * takes the other branch** — `ecx = [proj+0xA2]`, row +0x1C's low byte,
   * through the jump table at 0x432590 into states 2, 3, 1, 4, 5. The bazooka's
   * +0x1C is 0, so it starts in **state 2**, and states 2 and 3 are the two arms
   * of the update that do nothing at all (0x436150). It has no fuse to run.
   *
   * What ends it is the landscape handler, three instructions into its
   * not-water branch (weapons/fire/bazooka.md): it reads the state (0x437f1d),
   * and a projectile in state 2 is moved to state 6, finished (0x437f31).
   *
   * — and the destructor is where the blast is. So state 2 IS the
   * contact-detonating class. (`[+0xA2]` of 3 or 4 is destroyed on contact by
   * the same block, two instructions further on; those are other rows.)
   */
  contact: boolean
  /**
   * **Whether a second FIRE press sets it off where it is** — row +0x1D, the
   * hand-detonate flag.
   *
   * The constructor copies it to the shot (0x4320CB), and the battle input
   * handler, on a fresh FIRE press, hands the shot the fire arm parked to the
   * hand-detonate routine 0x435B90 when it is set (0x494839); that routine
   * finishes the shot this frame, so its destructor's blast runs where it
   * flies. It is its own byte, not the contact class: over the 55 rows it is
   * 1 on the two AIRBURSTS (kinds 0, 1), the grenade family 24..34, kind 37
   * and the tank's airburst (48), and 0 on the rocket (10), the mortar (42)
   * and its sub-shell (11), the tank's bazooka and mortar (49, 51) and both
   * TNTs (52, 53) — `weapons/missiles.md` § The HAND-DETONATE, re-read off
   * 0x4C2030 + kind·40 + 0x1D for every row here. So the airburst, a contact
   * shell, has it, and a contact rocket does not.
   */
  handDetonate: boolean
  /**
   * **Which gas cloud it STREAMS instead of bursting** — absent on everything
   * that bursts.
   *
   * The projectile update's every-5th-frame dispatcher (0x4365a2, byte map
   * 0x436D08) has kind 28 spawn effect 0x5E at the canister's own position
   * from frame 15 of the flight on, kind 26 effect 0x5D (0x436628) and kind
   * 27 effect 0x5F (0x436671); each
   * destructor arm spawns one last cloud with **no 0x54 blast at all** — the
   * row's `damage` is the cloud's flat contact figure, not a burst's, and its
   * +0x08 force is nil, so the gas pushes nobody (`weapons/gas.md` in the
   * disasm repo, 2026-08-27, § FREEZE and § MADNESS). 41 GAS SHELL streams the
   * poison's clouds too, and its destructor is one last 0x5E off its own row
   * (`weapons/artillery.md` § The six shells, 0x4366D6, 0x4344F4).
   * `lib/game/gas.ts` is the stream; `lobs.ts` branches on this at the one
   * detonation seam.
   */
  gas?: GasCloud
  /**
   * The EFFECT id this row's destructor spawns, when it is not the grenade
   * family's own 0x54 — the bomblet's 0x47 (parameter row 6), the bazooka's
   * 0x53 (row 1, `effects/rows.md`, § Row 1), both TNTs' 0x59 (row 15,
   * `weapons/mines.md`, 0x4340c6). Absent means
   * 0x54 (lib/game/blast.ts, `Charge.effect`).
   */
  effect?: number
  /**
   * **Whether it comes to rest as a LAID MINE** — kinds 38 and 39, the
   * projectiles skills 35 and 36 lay, 38 also the one the MINE SHELL's
   * destructor lets go. Its +0x1C is 1 (rows 0x4C2620 and 0x4C2648): the arming count of 25 ends in the L_MINETR click and
   * state 3, which does nothing (0x43699D, 0x4369C6), so it carries no fuse
   * and nothing it touches sets it off (0x437F1D, 0x438462 take state 2
   * alone). Whatever it first touches stills it where it is — the ground
   * seats it on the ground (0x437FA5..0x438048), a body leaves it on top of
   * that body (0x4384DF) — and from then on it is a laid mine, which
   * `lobs.ts` hands to `lib/game/mines.ts` (`weapons/laid-charge-rest.md`).
   */
  lays?: boolean
  /**
   * **What the burst THROWS OUT on top of its own blast**, or absent for the
   * rows that only go off.
   *
   * The weapons in this table that carry one have destructors that are the
   * same arm written again and again — a blast, a sound, then a `ebp += step`
   * loop of `new(0xD0)` children at a fixed pitch with the yaw stepped each
   * time (`Scatter` below has the fields). The CLUSTER's is kind 25's at
   * 0x43290E, the MORTAR's kind 42's at 0x4339A6, the AIRBURST's kind 0's at
   * 0x4333DC, the MINE SHELL's kind 7's at 0x4348B4; all read out of the exe,
   * `weapons/cluster.md` in the disasm repo. `lobs.ts` throws them at the one
   * detonation seam.
   */
  scatter?: Scatter
  /**
   * **What the burst lets go that is a GUN's**, or absent for every row but
   * one: 27 SUPER GRENADE's ten bullets, fanned flat all the way round
   * (lib/game/bulletFan.ts has the read). `lobs.ts` hands them to the bullets
   * at the one detonation seam, after the row's own blast.
   */
  fan?: Fan
  /**
   * **The SUPER AIRBURST's mark** — how many of the airbursts that burst after
   * this one draw their `marked` effect instead of their own.
   *
   * The exe keeps it in one global, `[0x51BAB8]`, with four references and no
   * more (0x4333DD, 0x433433, 0x43343F, 0x433801): kind 1's destructor SETS it
   * to 2 after its own blast and before its two children (0x4337FF), and kind
   * 0's destructor reads it first — nil draws its own 0x5A, anything else is
   * decremented and draws 0x53 instead (0x4333DC). Nothing else writes it, so a
   * child that never bursts (doused) leaves the mark for the next airburst.
   * `weapons/cluster.md` in the disasm repo. `lobs.ts` keeps the count.
   */
  marks?: number
  /** …and the effect a row with this field draws while the mark is set: 0x53,
   * parameter row 1, on the AIRBURST. */
  marked?: number
  /**
   * **Whether the burst PUTS POINTS ON instead of taking them off.**
   *
   * Kind 37's destructor arm (0x4331D1) spawns effect **0x60** with the row's
   * own radius, force and amount, and 0x60's arm inside `Pig::OnHit`
   * (0x4778C6) is `min(deficit, falloff)` through `Pig::Heal` — the same
   * falloff every blast runs (`blastFalloff`). Its force
   * is 0 and the id sits in the GAS group's phantom flags (Init 0x489A00,
   * ids 0x5D..0x60): **no push, and no line of sight — it heals through
   * walls.** The arm's own gate (0x4778D8) lets a ZERO heal through when the
   * status word is set, so a full-health poisoned pig in the cloud is cured.
   * `lobs.ts` branches on this at the one detonation seam, into `mend`
   * (lib/game/blast.ts). Read out of the exe 2026-08-28.
   */
  heals?: boolean
  /**
   * **A second jitter on the fuse**, `rand() & this` added after the first
   * `rand() & 7`: the constructor rolls it for kind 0x15 alone, the fire-rain
   * droplet (0x432092..0x4320AD, `effects/fire-rain-flame.md` § Its end).
   * Absent on every other row.
   */
  fuseExtra?: number
  /**
   * **Whether it goes out with nothing**: its destructor slot is the common
   * tail 0x4357F9 and makes nothing a player sees — no blast, no sound, no
   * effect (`weapons/artillery.md` § 42 FIRE RAIN SHELL,
   * `weapons/fire/explosion-in-destructor.md`). The fire-rain droplet's; it
   * burns out where it lies. `lobs.ts` ends it at the one detonation seam
   * without a burst, and meets what it touches by its own rules
   * (lib/game/droplet.ts).
   */
  burnsOut?: boolean
  /**
   * **Whether it bursts with NO BLAST of its own**: its destructor plays a
   * sound and lets its `scatter` go, and spawns no effect, takes no points off
   * and throws nobody. The airship's FIRE BOMB's, kind 3's arm 0x434248, read
   * whole (`objects/airship.md` § The bombs, `weapons/fire/on-hit-body-switch.md`):
   * `E_1000P` at 100 and a pitch of 0x54 + (rand & 0x20) (0x43425C..0x434270),
   * then its four droplets, and out through kind 5's tail (0x43484D). Its row's
   * blast, force and damage (2048, 2600, 6400) have no reader in that arm.
   * `lobs.ts` branches on this at the one detonation seam.
   */
  blastless?: boolean
}

/**
 * The grenade family, skills 19–27 — eight of them here, because **23
 * CONFUSION GAS has no row**: no player can get it (docs/facts/weapons/
 * reachable.md, NOWHERE) and neither of the exe's fire dispatchers has an arm
 * for it (`weapons/fire/hero-five.md`, 0x469580), so it is not built (#222,
 * closed not planned).
 *
 * **The kinds do NOT follow the skills in order, and this table had them
 * crossed for a fortnight.** Field +0x10 of the 80-byte skill record
 * (0x4d7300 + skill·80) is the projectile id, kind = id − 388, and read out
 * of the exe (2026-08-27, `weapons/gas.md` in the disasm repo): 21→29,
 * 22→31, 23→28, 24→26, 25→27, 26→28. So HIGH EXPLOSIVE really is the heavy
 * one (60 points over half again a grenade's field), the 0.001/0.001
 * material is the ROLLER's — near-zero friction is WHY it rolls for ever —
 * and CONFUSION and POISON are the SAME projectile, id 416: same flight,
 * same cloud, apart only in text and icon. Kind 30, the family's one
 * speed-500 row, is id 418, and skill 30 GRENADE LAUNCHER claims it (its
 * record's +0x10 at 0x4D7C70 is 0x1A2).
 */
/**
 * What an ANTI-PERSONNEL mine throws out as it bursts, buried or laid, on the
 * ground or in the air: FOUR of the mortar's sub-shells (kind 11, id 399). The
 * destructor's arm for kinds 39 and 41 (0x433D1F) lets three go at a pitch of
 * 0x3B6, 0x555 of yaw apart from the mine's own (0x433E45), each 40 over the
 * last, and the fourth straight up at 0x400 over them all (0x433F66); every
 * one at half a charge, 0x800, and nobody's. `weapons/tripped-mine.md`.
 *
 * `step` is **−0x555** where the exe steps +0x555, and the two are the same
 * way round: the engine's heading turns against the exe's yaw
 * (senyaak/pigs-of-worldwar#922).
 */
export const AP_SHELLS: Scatter = {
  child: 0x101,
  count: 3,
  aim: 0x3b6,
  step: -0x555,
  upright: 0x400,
  seeded: true,
  lift: 40,
  charge: 0x800,
  ownerless: true
}

const LOBS: Record<number, Lob> = {
  /** 19 GRENADE — the plain one. Friction 0.30, restitution 0.80, so 0.12 and
   * 0.32 against grass: a few hops and then a long roll. */
  19: { id: 412, kind: 24, speed: 300, fuse: 150, arming: 3, damage: 3840, blast: 1024, force: 2600, friction: 1228 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true },
  /** 20 CLUSTER GRENADE — a grenade's own flight and blast, plus the five
   * bomblets its destructor lets go (`scatter` above). Its own pop is effect
   * **0x46** (0x43290E), which resolves to parameter row 0 like the
   * grenade's 0x54 (slot 46 → arm 0x488F80 → row 0, `effects/parameters.md`
   * § Which ids read which row), so the picture is the same. Worst case on
   * one body: 30 + 5×15. */
  20: { id: 413, kind: 25, speed: 300, fuse: 150, arming: 3, damage: 3840, blast: 1024, force: 2600, friction: 1228 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, effect: 0x46, scatter: { child: 0x100, count: 4, aim: 0x3e8, step: 0x400, upright: 0x400, seeded: false, lift: 40, charge: 0xfff } },
  /** 21 HIGH EXPLOSIVE — sixty points at the core over a 1536 field: the
   * heaviest thing a pig throws. */
  21: { id: 417, kind: 29, speed: 300, fuse: 150, arming: 3, damage: 7680, blast: 1536, force: 3900, friction: 2048 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true },
  /** 22 ROLLER — a grenade's forty points on a material of 0.001/0.001:
   * nothing bounces and nothing slows, so it ROLLS, which is the weapon. */
  22: { id: 419, kind: 31, speed: 300, fuse: 150, arming: 3, damage: 5120, blast: 1024, force: 2600, friction: 4 / FIXED, restitution: 4 / FIXED, contact: false, handDetonate: true },
  /** 24 FREEZE — the poison's canister with its own numbers and the cyan
   * 0x5D cloud: twenty flat at the touch, the freeze bit after, and no blast
   * at the pop (`weapons/gas.md` § FREEZE). */
  24: { id: 414, kind: 26, speed: 300, fuse: 150, arming: 3, damage: 2560, blast: 512, force: 0, friction: 2048 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, gas: GasCloud.Freeze },
  /** 25 MADNESS — the same canister again, kind 27's numbers and the red 0x5F
   * cloud (stream arm 0x436671, destructor slot 27 at 0x435AD8 = 0x432C85):
   * fifteen flat at the touch, the madness timer after, no blast at the pop
   * (`weapons/gas.md` § MADNESS; lib/game/madness.ts). */
  25: { id: 415, kind: 27, speed: 300, fuse: 150, arming: 3, damage: 1920, blast: 512, force: 0, friction: 2048 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, gas: GasCloud.Madness },
  /** 26 POISON — the canister that STREAMS (`gas` above): fifteen flat at the
   * touch, the poison bit after, and no blast at the pop. */
  26: { id: 416, kind: 28, speed: 300, fuse: 150, arming: 3, damage: 1920, blast: 512, force: 0, friction: 2048 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, gas: GasCloud.Poison },
  /** 27 SUPER GRENADE — a grenade's flight and blast, then TEN BULLETS on
   * 6 PISTOL's row (id 0x190, pushed at 0x432FEA), yaw 0, 0x199, … while
   * under 0xFFA, level, from where it burst (`fan`; kind 32's arm 0x432E7C,
   * `weapons/missiles.md`). Its blast is effect **0x46** (0x432ECE,
   * `weapons/fire/grenade-centre.md` § The burst), the CLUSTER's id, not the
   * family's 0x54 — parameter row 0 all the same (`effects/parameters.md`
   * § Which ids read which row). */
  27: { id: 420, kind: 32, speed: 300, fuse: 150, arming: 3, damage: 3840, blast: 1024, force: 2600, friction: 1228 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, effect: 0x46, fan: { round: 6, step: 0x199, end: 0xffa, aim: 0 } },
  /** 33 MEDICINE BALL — the MEDIC's thrown AREA heal, every field read out of
   * the exe's own row (kind 37, VA 0x4C25F8, 2026-08-28): a grenade's throw
   * (gauge, clip 19) on a BOUNCIER material (0.5/0.8 against the grenade's
   * 0.3/0.8), arming 2 under the same 150-frame fuse, and forty points over a
   * 2048 field that HEAL (`heals` above) — full inside the 512 core, falling
   * off past it, clamped to each body's own deficit. */
  33: { id: 425, kind: 37, speed: 300, fuse: 150, arming: 2, damage: 5120, blast: 2048, force: 0, friction: 2048 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, heals: true },
  /**
   * **35 MINE and 36 ANTI-PERSONNEL MINE — PLANTED**, on the rows of kinds 38
   * (0x4C2620) and 39 (0x4C2648), which differ in the damage alone: 2560 and
   * 3200, twenty points and twenty-five, what each blows for when its tile
   * refuses it (`weapons/mines/laying.md`). A speed of 512 the shot arm's charge
   * of 0 makes nothing of (0x47B336), 25 frames of arming, a fuse of 25 nothing
   * runs (+0x1C is 1: the click and state 3, `lays`), no hand-detonate, and the
   * mines' 3686/40 material. Each is a lob only while it moves; at rest it is
   * lib/game/mines.ts's. Should one go off in the air — a fire-rain droplet's
   * touch (0x43841E, lib/game/droplet.ts) — its destructor is the laid mine's
   * (0x435A6C, `weapons/tripped-mine.md`): the blast, and the AP MINE's shells.
   */
  35: { id: 426, kind: 38, speed: 512, fuse: 25, arming: 25, damage: 2560, blast: 1024, force: 3900, friction: 3686 / FIXED, restitution: 40 / FIXED, contact: false, handDetonate: false, lays: true, effect: 0x4c },
  36: { id: 427, kind: 39, speed: 512, fuse: 25, arming: 25, damage: 3200, blast: 1024, force: 3900, friction: 3686 / FIXED, restitution: 40 / FIXED, contact: false, handDetonate: false, lays: true, effect: 0x4c, scatter: AP_SHELLS },
  /**
   * **37 TNT — PLANTED, not thrown**, and its row says so in three places: a
   * speed of 50 where a grenade has 300 and no power gauge to multiply it by —
   * and nothing to multiply it by at all: the shot arm makes it with a charge
   * of 0, so it is born with no speed (lib/game/gauge.ts `LAID_CHARGE`,
   * `weapons/laid-charge-rest.md`, 0x47B3EC). A material of 0.0999 on both
   * halves, which never gets to act: the landing stills it where it first
   * touches (lib/game/laidCharge.ts). And fifty
   * frames of arming under a 125-frame fuse: **177 frames from the lay to the
   * burst (`fuseSeconds`), a little over seven seconds at the battle's 25 a second**, against the four the turn gives you to get
   * clear (lib/game/spend.ts). Do not write that as a number of seconds
   * anywhere — it rides `FRAME_SECONDS`.
   *
   * Fifty points at the core over 2048 of blast — twice a grenade's reach, and
   * enough to kill a grunt outright where a grenade takes thirty off it.
   *
   * It goes off as effect **0x59**, parameter row 15, not the grenade's 0x54:
   * rows 53 and 52 share the destructor arm 0x4340c6 (`weapons/mines.md`), and
   * 0x59 is the one id that reads row 15 (lib/game/effects.ts, `TNT_EFFECT`).
   */
  37: { id: 441, kind: 53, speed: 50, fuse: 125, arming: 50, damage: 6400, blast: 2048, force: 5200, friction: 409 / FIXED, restitution: 409 / FIXED, contact: false, handDetonate: false, effect: 0x59 },
  /**
   * **29 BAZOOKA — the one thing here that goes off on TOUCH.** Play asked for
   * it whole: "продектайл со своей анимацией, звук выстрела, урон при касании —
   * важно в воде не взрывается, а тонет."
   *
   * Its row is kind **10**, and every field of it separates the rocket from the
   * grenades above. Speed **500** a frame at full charge where a grenade has
   * 300. Damage **5120** — forty points, enough to leave a grunt with ten — over
   * a blast field of 2048, twice a grenade's, so the same reach as TNT. Friction
   * and restitution 0.0999 apiece, which never matters: it does not live long
   * enough to bounce. And **arming 0 with a fuse of 0**, which is not "a fuse of
   * nothing" but the switch into `contact` above.
   *
   * The rocket wears **`WE_BAZZ`** — name-table row 398, out of the MAP's own
   * archive like every other spawned model (lib/game/ammo.ts) — and the report
   * is index **0x24 `L_BAZOO`** at 100/100, straight off the fire arm
   * (0x47ae9d..0x47aea3).
   *
   * It goes off as effect **0x53**, not the grenades' 0x54: kind 10's destructor
   * arm (0x433220, off the table at 0x435A6C) pushes it, and it reads parameter
   * row 1 — a near-black cloud and five jets of grey smoke, no orange fireball
   * (`effects/rows.md`, § Row 1; lib/game/effects.ts, `BAZOOKA_EFFECT`).
   */
  29: { id: 398, kind: 10, speed: 500, fuse: 0, arming: 0, damage: 5120, blast: 2048, force: 3900, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x53 },
  /**
   * **30 GRENADE LAUNCHER — a bazooka that throws a GRENADE**
   * (`weapons/fire/fire-table-sized.md`, § 30 GRENADE LAUNCHER, the fire arm
   * 0x47B10E). Two players or more only: the family records carry it
   * (docs/facts/weapons/reachable.md).
   *
   * The LAUNCH is the bazooka's. Record 0x4D7C60 has the gauge and the aim
   * (+0x14, +0x15) and the bazooka's aim and ready clips with no attack clip
   * (lib/game/weapons.ts), and the arm plays the bazooka's own report,
   * `L_BAZOO`, at full volume and pitch (0x47B143; audio/battle.ts,
   * `BARREL_SOUND`). It flies at **500** a frame at full charge, the bazooka's
   * speed, where a hand grenade has 300.
   *
   * What LEAVES is the grenade's. Record +0x10 is 0x1A2 = 418, kind **30**
   * (row 0x4C24E0): arming **3** under a fuse of **150**, row +0x1C's low byte
   * **2**, so the constructor starts it in state 0 and it is TIMED, never
   * contact (0x43200C). Thirty points (3840) over a field of 1024 with a force
   * of 2600 — the plain grenade's three to the unit. The material is
   * **2048/3276** (0.5/0.8) where the grenade's is 1228/3276, so it rolls
   * further. Its destructor (0x432DDE) is the grenade's 0x54, the default
   * here, with the row's own range, force and damage.
   *
   * It flies as **`WE_ROLL`**, name-table row 418 (lib/game/ammo.ts).
   */
  30: { id: 418, kind: 30, speed: 500, fuse: 150, arming: 3, damage: 3840, blast: 1024, force: 2600, friction: 2048 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true },
  /**
   * **28 MORTAR — the BOMBARDIER's own weapon, and it is an AIRBURST that is
   * thrown rather than a grenade.** Kind **42** (record +0x10 is 430), read
   * whole 2026-09-01 with the rest of it: speed **500** like the rocket,
   * damage **6400 — fifty points** over a blast field of 2048, the bazooka's
   * 0.0999 material, and **arming 0 under a fuse of 0**, which is the switch
   * into `contact`. So the shell itself is a heavier rocket.
   *
   * Then its destructor (0x4339A6) throws **three sub-shells** almost
   * straight up, a third of a turn apart off the shell's own yaw
   * (`scatter`) — 50 + 3×20 = **110 on one body** at the worst.
   *
   * **It has NO POWER GAUGE**: record +0x14 is 0 and skill 28 is absent from
   * the gauge list at 0x493796, so the press fires it at once — the ANGLE is
   * the whole of the aim, and it cannot be pointed below 45° (`FLOOR_LOB` in
   * lib/game/aim.ts). The no-gauge press writes a charge of 1, and the fire
   * routine's arm for 28, 49 and 50 throws it away and hands `Pig::Fire` a
   * full 0xFFF (0x493f25, `weapons/fire/gauge.md` § 2) — so a no-gauge lob
   * that is NOT planted leaves at FULL charge (lib/game/attack.ts).
   *
   * The shell wears **`WE_BAZZ`** — name-table row 430, the rocket's own mesh
   * again (lib/game/ammo.ts) — and the report is index **0x29** at 100/100
   * off the fire arm (0x47ade5).
   */
  28: { id: 430, kind: 42, speed: 500, fuse: 0, arming: 0, damage: 6400, blast: 2048, force: 3900, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x58, scatter: { child: 0x101, count: 3, aim: 0x3b6, step: 0x555, upright: 0, seeded: true, lift: 40, charge: 0xfff } },
  /**
   * **31 AIRBURST — the PYROTECH's, and it bursts on CONTACT, not in the
   * air.** Record +0x10 is 388, so it is kind **0**, the first row of the
   * table (0x4C2030): speed 500, a blast field of **1536**, force 2600,
   * damage **5120 — forty points**, the 0.0999 material. Arming 0 with
   * row +0x1C's low byte 0 starts it in state 2, the contact class
   * (0x43200C); the **125** in its fuse column is transcribed as read and
   * has no reader — states 1 and 4 are its only consumers and kind 0 enters
   * neither (`weapons/cluster.md`).
   *
   * Its destructor (0x4333DC) draws effect **0x5A** and throws **five
   * sub-shells** — four at 0x3B6 a quarter turn apart off the shell's own
   * yaw (`[proj+0x94]` added at 0x433589), then one dead vertical, yaw 0
   * (0x433646), the camera's (0x433709); heights stepped **200**
   * (0x4335AF..0x4335C1), full charge, the thrower kept as owner.
   * 40 + 5×20 = **140 on one body** at the worst.
   *
   * Unlike the mortar it HAS the gauge: record +0x14 is 1 (0x4D7CC4) and
   * 31 is inside the gauge list at 0x493796, so a press fills it and the
   * release throws (`weapons/fire/gauge.md`).
   *
   * The effect id is 0x5A only while the global `[0x51BAB8]` is nil
   * (0x4333DC); set, it draws **0x53** (parameter row 1) and counts the mark
   * down (`marked`). 32 SUPER AIRBURST is its one writer, for its own two
   * children (`marks`).
   */
  31: { id: 388, kind: 0, speed: 500, fuse: 125, arming: 0, damage: 5120, blast: 1536, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: true, effect: 0x5a, scatter: { child: 0x101, count: 4, aim: 0x3b6, step: 0x400, upright: 0x400, seeded: true, lift: 200, charge: 0xfff }, marked: 0x53 },
  /**
   * **32 SUPER AIRBURST — one blast, then two whole AIRBURSTS.** Record
   * 0x4D7D00: +0x10 is 0x185 = 389, so kind **1**, the row after 31's
   * (0x4C2058), and +0x14 is 0x101 — the gauge and the aim, like 31's. The
   * row is 31's to the dword bar two: a blast field of **1024** where 31 has
   * 1536, and damage **6400 — fifty points**. Same contact class (arming 0,
   * a2 0, state 2 at 0x43200C), the same unread fuse of 125, the same
   * 0.0999 material (`weapons/cluster.md`).
   *
   * Its destructor (0x433763) draws its own **0x5A** with no test of the
   * global, sets the mark to **2** (0x4337FF, `marks`), and loops twice
   * (0x433986): each child is **id 0x184 = 388 — the AIRBURST's own shell**,
   * at aim **0x3E8**, yaw the shell's own less 0x800 a child (0x4338A6..
   * 0x4338B8) — so the two go half a turn apart —, height y + 40 a child
   * (0x4338D1..0x4338E0), charge **0x9C4** (0x43384E), the thrower kept as
   * owner (0x4338E9). The camera re-seats on the SECOND, mode 0x0B
   * (0x433907..0x43394C). Each child is then a whole airburst, five
   * sub-shells and all, drawing 0x53 on the mark: one blast and twelve after
   * it, 50 + 2 × (40 + 5 × 20) = **330 on one body** at the worst.
   */
  32: { id: 389, kind: 1, speed: 500, fuse: 125, arming: 0, damage: 6400, blast: 1024, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: true, effect: 0x5a, scatter: { child: 31, count: 2, aim: 0x3e8, step: 0x800, upright: 0, seeded: true, lift: 40, charge: 0x9c4 }, marks: 2 },
  /**
   * **THE TANK'S THREE — 47, 48 and 49**, the only weapons in the game a pig
   * cannot carry: model 0 and attack clip -1 in every record, and an arm that
   * does nothing unless the pig is sitting in something (lib/game/barrel.ts,
   * `isEmplaced`). `weapons/emplaced.md` is the read.
   *
   * They are LOBS and not guns, which the records say and the pillbox's pair
   * do not: 47 and 48 carry the POWER GAUGE (record +0x14 is 1), so a press
   * fills and the release throws. **49 TANK MORTAR has none** — it is the hand
   * mortar's arrangement, where the PITCH is the whole of the range.
   *
   * Against what a pig carries: 48 is the BAZOOKA's row with a softer shove
   * (2600 against 3900) and everything else identical, and 49 is the weakest
   * lob in the game at fifteen points. Only 47 is worth the turret — forty
   * points at a grenade's blast, with a five-second fuse under it.
   *
   * They fire from a TANK, which is the two kinds with a turret that moves
   * (lib/game/vehicles.ts) — six of them on OASIS and nowhere else in the
   * campaign.
   */
  47: { id: 436, kind: 48, speed: 500, fuse: 125, arming: 0, damage: 5120, blast: 1024, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: true },
  48: { id: 437, kind: 49, speed: 500, fuse: 0, arming: 0, damage: 5120, blast: 2048, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false },
  49: { id: 439, kind: 51, speed: 500, fuse: 0, arming: 0, damage: 1920, blast: 1024, force: 1300, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false },
  /**
   * **39 LONG RANGE SHELL — the BIG_GUN's own shell**, three of them in every
   * gun's magazine (lib/game/buildings.ts) and fired from nowhere else: its
   * arm (0x47B456) opens on the tank's gate, `[pig+0x170]`
   * (lib/game/barrel.ts, `isEmplaced`). `weapons/artillery.md` is the read.
   *
   * Record +0x10 is 0x18A = 394, kind **6** (row 0x4C2120): speed **500**,
   * +0x04 2048 (the blast's range), +0x08 3900 (the force), **7680 — sixty
   * points**, five frames of arming over a +0x1C of 0 and no fuse, so it goes
   * off on whatever it touches once they are past, as the airship's bomb does
   * (`armed`); no hand-detonate (+0x1D 0), and the 0.0999 material. The record has the gauge
   * (+0x14), so it charges like the bazooka and leaves at `speed * charge >>
   * 12` (0x493796), down the barrel at whatever the barrel points.
   *
   * Its destructor (0x434865) spawns effect **0x4E**, parameter row 1 — the
   * bazooka's black cloud and smoke jets (lib/game/effects.ts, `SHELL_EFFECT`)
   * — and plays **13, `E_1000P`**, at 100/100 (0x434D67).
   */
  39: { id: 394, kind: 6, speed: 500, fuse: 0, arming: 5, damage: 7680, blast: 2048, force: 3900, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x4e },
  /**
   * **41 GAS SHELL — the BIG_GUN's poison shell**, one in every gun's magazine
   * (lib/game/buildings.ts) and fired from its seat only, by the arm 39 shares
   * (0x47B456). `weapons/artillery.md` § The six shells is the read.
   *
   * Record +0x10 is 0x188 = 392, kind **4** (row 0x4C20D0): speed 300, +0x04
   * 2048 (the last cloud's reach), +0x08 2600 (a force no gas cloud pushes
   * with: the phantom of ids 0x5D..0x60 is built with its push flag clear,
   * `weapons/fire/phantom-sweep.md`), **1920 — fifteen points**, two frames of
   * arming over a +0x1C of 0 and no fuse, so it goes off on contact; and
   * unlike 39 its **+0x1D is 1**, so a second FIRE press sets it off in the
   * air. The 0.0999 material, and the gauge (record 41 at 0x4D7FD0, +0x14).
   *
   * It STREAMS in flight like the POISON canister: the every-5th-frame block
   * lets kind 4 through (0x436594, `ebp` = 4 from 0x43631E) and its byte map
   * sends it to the canister's own arm 0x4366D6, so from frame 15 a 0x5E
   * cloud goes every 5th frame with kind 28's numbers, and BG_GAS starts
   * (lib/game/gas.ts). Its destructor (0x4344F4) is one more 0x5E — with this
   * row's own numbers, so 2048 of reach — and **13, `E_1000P`**, at 100/100
   * through the shells' shared tail (0x434D2D..0x434D69): no 0x54.
   */
  41: { id: 392, kind: 4, speed: 300, fuse: 0, arming: 2, damage: 1920, blast: 2048, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: true, gas: GasCloud.Poison },
  /**
   * **40 MINE SHELL — the BIG_GUN's minefield**, one in every gun's magazine
   * (lib/game/buildings.ts), fired from its seat only by an arm that is 39's
   * to the instruction (0x47B521). `weapons/artillery.md` § The six shells and
   * `weapons/cluster.md` § 40 ARTILLERY CLUSTER are the read.
   *
   * Record 40 at 0x4D7F80 has +0x10 = 0x18B = 395, kind **7** (row 0x4C2148):
   * speed 300, +0x04 1024 (the blast's range), +0x08 3900 (the force),
   * **3200 — twenty-five points**, five frames of arming over a +0x1C low byte
   * of 0 and no fuse, so it goes off on contact once they are past; +0x1D is
   * **1**, so a second FIRE press sets it off in the air; the 0.0999 material,
   * and the gauge (+0x14).
   *
   * Its destructor (0x4348B4) spawns effect **0x4F** — parameter row 0, the
   * grenade's fireball — off this row's own numbers (0x434908), and plays
   * **13, `E_1000P`**, at 100/100 with no jitter (0x434934). Then it lets go
   * FIVE children, and every one is **id 0x1AA = 426, kind 38 — the
   * MINE-LAYER** (`MINE_LAYER`; 0x434A37, 0x434B5B): four round the shell's
   * OWN yaw a quarter turn apart (`[proj+0x94] + i·0x400`, 0x4349D7..0x4349F7)
   * at aim **0x226**, 48.3° up (0x434A05), charge **0x200** (0x434999); the
   * fifth dead vertical, aim 0x400 and yaw 0 (0x434AF6, 0x434AF1), at charge
   * **0x80** (0x434AE8), so it drops on the spot; each born **128** above the
   * one before (`shl ebp, 7` on the count, 0x434A1B, 0x434B42), and every one
   * with a NULL owner (0x434A33/35, 0x434B57/59). The camera re-seats on the
   * vertical one (0x434BEF). So a shell is one 25-point blast and a five-mine
   * minefield nobody owns. Its arm leaves through 0x4357F4 (`CLEARS_SEAT`).
   */
  40: { id: 395, kind: 7, speed: 300, fuse: 0, arming: 5, damage: 3200, blast: 1024, force: 3900, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: true, effect: 0x4f, scatter: { child: 0x103, count: 4, aim: 0x226, step: 0x400, upright: 0x400, seeded: true, lift: 128, charge: 0x200, uprightCharge: 0x80, ownerless: true } },
  /**
   * **42 FIRE RAIN SHELL — the BIG_GUN's fire rain**, one in every gun's
   * magazine (lib/game/buildings.ts), fired from its seat only by the arm 39
   * takes (0x47B456). `weapons/artillery.md` § The six shells and
   * `weapons/fire/on-hit-body-switch.md` are the read.
   *
   * Record 42 at 0x4D8020 names projectile 0x189 = 393, kind **5** (row
   * 0x4C20F8, read whole): speed 300, a blast's range of 2048, a force of 2600,
   * **2560 — twenty points**, two frames of arming in the contact state and no
   * fuse, so it goes off on contact; its **hand-detonate byte is 1**, so a
   * second FIRE press sets it off in the air, as 41's; the 0.0999 material,
   * and the gauge. Its row is 41's to the byte but for the damage.
   *
   * Its destructor (kind 5's arm 0x434543, entry 0x435A80 of 0x435A6C) is the
   * shells' blast — effect **0x4D** off the row's own numbers (0x434595),
   * parameter row 1 (`FIRE_RAIN_SHELL_EFFECT`) — then **13, `E_1000P`**, at
   * 100 and a pitch of 0x54 + (rand & 0x20) (0x4345B9..0x4345CD); then EIGHT
   * fire-rain droplets (`DROPLET`, id 409; 0x4346D4, 0x4347B4) in one loop
   * stepping a yaw offset 0..0xE00 by 0x200 (0x434836..0x434847): seven at
   * aim **0x3B6** on the shell's own yaw + 0, 45°, …, 270° (0x43468C,
   * 0x4346A0) — none at 315° — and the eighth (offset 0xE00, 0x4345E5 →
   * 0x434701) straight up, aim 0x400, yaw 0; all at charge 0xFFF, each born
   * 40 higher than the one before (0x4346B2..0x4346C1), all the shell's
   * owner's (0x4346CB). The camera re-seats on the eighth
   * (0x4347FD..0x43480C). It leaves through 0x4357F4 (`CLEARS_SEAT` has
   * kind 5).
   *
   * `step` is **−0x200** where the exe steps +0x200: `shardsOf` adds the step
   * to the ENGINE heading, which turns the other way from the exe's yaw
   * (senyaak/pigs-of-worldwar#922), and this ring is not even round — its gap
   * is at the exe's +315° — so the sign is turned here to put the gap, and each
   * droplet's height, where the exe has them. The fix of #922 turns it back.
   */
  42: { id: 393, kind: 5, speed: 300, fuse: 0, arming: 2, damage: 2560, blast: 2048, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: true, effect: 0x4d, scatter: { child: 0x104, count: 7, aim: 0x3b6, step: -0x200, upright: 0x400, seeded: true, lift: 40, charge: 0xfff } },
  /**
   * **43 1000 LBS SHELL — the biggest blast in the BIG_GUN's magazine**, one
   * in every gun (lib/game/buildings.ts), fired from its seat only by the arm
   * 39 takes (0x47B456). `weapons/artillery.md` § The six shells is the read.
   *
   * Record 43 at 0x4D8070 has +0x10 = 0x18D = 397, kind **9** (row 0x4C2198):
   * speed 300, +0x04 2048 (the blast's range), +0x08 **5200** (the force),
   * **12800 — a hundred points**, two frames of arming over a +0x1C of 0 and
   * no fuse, so it goes off on contact; no hand-detonate (+0x1D 0), the
   * 0.0999 material, and the gauge (+0x14).
   *
   * Its destructor (0x434CE7, entry 9 of 0x435A6C) spawns effect **0x51** off
   * the row's own numbers (0x434D2B..0x434D39) — parameter row 1, the
   * bazooka's black cloud and smoke jets (lib/game/effects.ts,
   * `THOUSAND_LBS_EFFECT`) — and plays **13, `E_1000P`**, at 100/100
   * (0x434D69). It ends at 0x4357F9, so it hands its owner's pointer on
   * (`CLEARS_SEAT` has no kind 9).
   */
  43: { id: 397, kind: 9, speed: 300, fuse: 0, arming: 2, damage: 12800, blast: 2048, force: 5200, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x51 },
  /**
   * **44 SHOCK SHELL — the BIG_GUN's hardest throw**, one in every gun
   * (lib/game/buildings.ts), fired from its seat only by the arm 39 takes
   * (0x47B456). `weapons/artillery.md` § The six shells is the read.
   *
   * Record 44 at 0x4D80C0 has +0x10 = 0x18C = 396, kind **8** (row 0x4C2170):
   * speed 300, +0x04 2048, +0x08 **6500** — the biggest force of any shell —
   * and **1920, fifteen points**; two frames of arming over a +0x1C of 0 and
   * no fuse, so contact; no hand-detonate (+0x1D 0), the 0.0999 material and
   * the gauge (+0x14).
   *
   * Its destructor (0x434C5A, entry 8 of 0x435A6C) spawns effect **0x50** off
   * the row's own numbers (0x434CA6..0x434CAC) — parameter row 1 again
   * (`SHOCK_SHELL_EFFECT`) — then plays **0x2E, `P_BOUNCE`**, at 100/100
   * (0x434CD1..0x434CDE) and goes on into the shells' tail for **13,
   * `E_1000P`**, at 100/100 (0x434CE5 → 0x434D69). It ends at 0x4357F9 too.
   */
  44: { id: 396, kind: 8, speed: 300, fuse: 0, arming: 2, damage: 1920, blast: 2048, force: 6500, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x50 },
  /**
   * **38 SUPER TNT — the biggest thing in the game, and the exe's own name for
   * it.** The repo called it FIRECRACKER for months off its ART name
   * (`firecrac`, `SKILL_ICON`); `gtext` 134 says SUPER TNT, which is the same
   * trap the SHOTGUN's rows were in (CLAUDE.md: "gtext 108/109 — not rifle
   * bell"). Play named it before the table was looked at: "супер тнт — там
   * огромный отброс и урон".
   *
   * Kind **52**, and it is TNT's row (53) to the byte bar two columns:
   * **25600 = TWO HUNDRED points** against TNT's fifty, and a FORCE of
   * **6500** against 5200 — the largest of either in the weapon table. Two
   * hundred is the LEGEND's whole health, so it kills anything in the game
   * outright at the core and gibs it (`GIB_BELOW`, lib/game/health.ts).
   *
   * Everything else is TNT's: speed 50 with no gauge, born with none and
   * dropped in front of the layer (lib/game/laidCharge.ts), fifty frames of arming under a 125-frame fuse, the 0.0999
   * material, clip 77 and the same four seconds to get clear
   * (lib/game/spend.ts). Only the hand model differs — record +0x0C is 26,
   * `WE_BANG`, where TNT holds 15 `WE_TNT`.
   *
   * **Crates hand it out.** No class kit carries it, but the crate byte table
   * (0x4D9DC8) gathers it at its tail: crate byte 67 is 38, and it stands on
   * DESVAL, GUNS, SEPIA1 and TWIN (`[measured]` weapons/fire/crate-table.md
   * § What the shipped maps actually place). The random drop and the
   * generated level's table hold it too; it counts as CAMPAIGN in
   * `docs/facts/weapons/reachable.md`.
   */
  38: { id: 440, kind: 52, speed: 50, fuse: 125, arming: 50, damage: 25600, blast: 2048, force: 6500, friction: 409 / FIXED, restitution: 409 / FIXED, contact: false, handDetonate: false, effect: 0x59 },
  /** The CLUSTER's bomblet, keyed by the `BOMBLET` pseudo-skill (0x100,
   * declared below the table — a literal key because the table comes first).
   * Kind 33's own row (0x4C2558): fifteen points over 1024, thrown with
   * 1300, a 0.40/0.80 material (`weapons/cluster.md` § The bomblet). */
  0x100: { id: 421, kind: 33, speed: 250, fuse: 150, arming: 3, damage: 1920, blast: 1024, force: 1300, friction: 1638 / FIXED, restitution: 3276 / FIXED, contact: false, handDetonate: true, effect: 0x47 },
  /** …and the MORTAR's sub-shell, `SUB_SHELL` (0x101), on kind **11**'s row:
   * twenty points over 1024, the same 0.0999 material as the shell that made
   * it, and ONE frame of arming under no fuse at all — so it goes off on
   * whatever it touches from the second frame of its own flight. Effect
   * **0x4A** (0x433249), the dry crack the bomblet draws. */
  0x101: { id: 399, kind: 11, speed: 250, fuse: 0, arming: 1, damage: 2560, blast: 1024, force: 1300, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x4a },
  /** …and the AIR STRIKE's bomb, `AIRSHIP_BOMB` (0x102): id 390 `WE_BOMB`,
   * kind **2**, read whole off 0x4C2080 — speed 200, FIFTY points (6400) over
   * a field of 2048 at a force of 2600, the 0.0999 material, no hand-detonate,
   * and five frames of arming over a +0x1C of 0, so it goes off on whatever it
   * touches once they are past (`objects/airship.md` § The bombs). Its
   * destructor spawns effect **0x57**, which reads row 0, the grenade's
   * fireball (0x434115). The five frames are not counted here, as no contact
   * row's are: a bomb let go a thousand units up meets nothing inside them. */
  0x102: { id: 390, kind: 2, speed: 200, fuse: 0, arming: 5, damage: 6400, blast: 2048, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: true, handDetonate: false, effect: 0x57 },
  /** …and the MINE SHELL's children, `MINE_LAYER` (0x103), on kind **38**'s
   * row, the one skill 35 lays (0x4C2620, read whole): speed 512, +0x04 1024,
   * +0x08 3900, +0x0C 2560 (twenty points — what it blows for if its tile
   * refuses it at the turn's end, lib/game/mines.ts), 25 frames of arming,
   * a fuse of 25 nothing runs (+0x1C is 1: the click and state 3, `lays`), no
   * hand-detonate, and the mines' 3686/40 material (0.90 / 0.0098). Should it
   * go off in the air — a fire-rain droplet's touch sets it off (0x43841E,
   * lib/game/droplet.ts) — its destructor is the laid mine's, entry 38 of
   * 0x435A6C, 0x433CD0 (`weapons/tripped-mine.md`), drawn as the remake draws
   * every mine's blast, effect 0x4C (lib/game/blast.ts, `MINE_EFFECT_ID`;
   * 0x433CD0's own 0x55 is senyaak/pigs-of-worldwar#740). */
  0x103: { id: 426, kind: 38, speed: 512, fuse: 25, arming: 25, damage: 2560, blast: 1024, force: 3900, friction: 3686 / FIXED, restitution: 40 / FIXED, contact: false, handDetonate: false, lays: true, effect: 0x4c },
  /** …and the FIRE-RAIN DROPLET, `DROPLET` (0x104), id 409, kind **21**, on
   * its row at 0x4C2378, read whole: speed 150, +0x04 512 (no destructor reads
   * it), force 0, +0x0C 3200 — the 25 points its touch burns a pig for
   * (0x477DC5..0x477DD6) — two frames of arming before a fuse of 100 under an
   * a2 of 2 (state 0, then state 1), no hand-detonate, the 0.80 / 0.10
   * material (3276 / 409), and +0x26 1. The fuse takes a second roll, `rand()
   * & 0xF`, for this kind alone (0x432092..0x4320AD); its destructor makes
   * nothing (0x4357F9). `weapons/artillery.md` § 42 FIRE RAIN SHELL,
   * `effects/fire-rain-flame.md` § Its end. */
  0x104: { id: 409, kind: 21, speed: 150, fuse: 100, arming: 2, damage: 3200, blast: 512, force: 0, friction: 3276 / FIXED, restitution: 409 / FIXED, contact: false, handDetonate: false, fuseExtra: 0xf, burnsOut: true },
  /** …and 59's FIRE BOMB, `FIRE_BOMB` (0x105): id 391 `WE_FIRB`, kind **3**,
   * read whole off 0x4C20A8 — speed 200, a blast of 2048, a force of 2600, damage 6400 (none read),
   * THREE frames of arming before a fuse of FIVE under an a2 of 2 (state 0,
   * then state 1: timed, so it bursts in the air 10 + (rand & 7) frames after
   * it is let go), no hand-detonate, the 0.0999 material (409 / 409). Its
   * destructor 0x434248 has no blast (`blastless`): the sound, then three
   * droplets a third of a turn apart off its own yaw at aim 0x3E8 and charge
   * 0xFFF (offsets 0, 0x555, 0xAAA, 0x434342, 0x43432F) and a fourth straight
   * up (aim 0x400, yaw 0, 0x4343EA..0x4343EF), each made 40
   * higher than the one before (0x434354..0x434363), all the bomb's owner's
   * (0x43436C) — nobody's, as the airship's bombs are (`objects/airship.md`
   * § The bombs, `weapons/fire/on-hit-body-switch.md`). */
  0x105: { id: 391, kind: 3, speed: 200, fuse: 5, arming: 3, damage: 6400, blast: 2048, force: 2600, friction: 409 / FIXED, restitution: 409 / FIXED, contact: false, handDetonate: false, blastless: true, scatter: { child: 0x104, count: 3, aim: 0x3e8, step: 0x555, upright: 0x400, seeded: true, lift: 40, charge: 0xfff } }
}

/**
 * The BOMBLET — what a cluster grenade bursts into. No pig ever HOLDS one,
 * so its key is a pseudo-skill safely past the table (skills end at 66):
 * everything downstream that asks a lob's row by skill — the physics, the
 * detonation, the model — answers for it through this one number.
 *
 * The row is kind 33's, read whole (VA 0x4C2030 + 33·40): speed 250, the
 * family's 150-frame fuse behind 3 frames of arming, FIFTEEN points over a
 * 1300 field (effect 0x47 — parameter row 6, a dry crack of sparks with no
 * fireball), material 0.40/0.80. It bounces, rolls and bursts on its own
 * clock exactly like the grenade it fell out of.
 */
export const BOMBLET = 0x100

/**
 * …and the MORTAR's SUB-SHELL, on the same footing: id 399 `WESUBB`, kind 11,
 * never in anybody's hands, so it takes the next pseudo-skill along.
 */
export const SUB_SHELL = 0x101

/**
 * …and the AIR STRIKE's BOMB, id 390 `WE_BOMB`, kind 2: no pig holds one
 * either — the airship lets five go (lib/game/airship.ts).
 */
export const AIRSHIP_BOMB = 0x102

/**
 * …and the MINE-LAYER the MINE SHELL lets go, id 426 `WE_APMIN`, kind 38 —
 * the projectile skill 35 lays (`weapons/cluster.md` § 40 ARTILLERY CLUSTER).
 * No pig holds one this way: the shell's destructor makes five.
 */
export const MINE_LAYER = 0x103

/**
 * …and the FIRE-RAIN DROPLET, id 409, kind 21, that 42 FIRE RAIN SHELL's
 * destructor sows eight of and each of 59 F-RAIN AIRSTRIKE's three fire bombs
 * four (`weapons/fire/on-hit-body-switch.md`): no pig holds one.
 */
export const DROPLET = 0x104

/**
 * …and 59's FIRE BOMB, id 391 `WE_FIRB`, kind 3: the airship lets three go
 * (lib/game/airship.ts), and each bursts into four droplets.
 */
export const FIRE_BOMB = 0x105

/** One child a scattering burst lets go, in the order the exe MAKES them —
 * which is what decides the spawn height each is given. */
export interface Shard {
  skill: number
  /** Radians, the engine's own heading. */
  heading: number
  /** The exe's 4096-to-a-turn pitch, straight through to `lob`. */
  aim: number
  /** How far ABOVE the burst it is born: `lift` times its place in the
   * order, so none is inside the one before it. */
  rise: number
  /** The charge it leaves with, 0..`GAUGE_FULL` (`Scatter.charge`). */
  charge: number
}

/**
 * What this burst throws out, HEAD FIRST — or null for a row that only goes
 * off.
 *
 * The head is the one the CAMERA rides, and every destructor re-seats on the
 * LAST child it makes (0x432BA8 for the cluster, 0x433C45 for the mortar,
 * 0x433709 for the airburst, 0x433907 for the super airburst): the
 * dead-vertical fifth of the cluster and the airburst, the mortar's third
 * round the ring, the super's second. So
 * the rule is one line — the upright where there is one, the end of the ring
 * where there is not — and `lobs.ts` hands the camera the first
 * (`Lobs.heir`).
 */
export const shardsOf = (row: Lob, heading: number): Shard[] | null =>
  row.scatter === undefined ? null : scattered(row.scatter, heading)

/** …and the same for a scatter that is no lob's: the anti-personnel mine's
 * (lib/game/trippedMine.ts). */
export function scattered(scatter: Scatter, heading: number): Shard[] {
  const from = scatter.seeded ? heading : 0
  const ring: Shard[] = []
  // The super steps its yaw DOWN by 0x800 (0x4338AF `sub`) where the others
  // step up; half a turn either way is the same place.
  for (let i = 0; i < scatter.count; i++) {
    ring.push({
      skill: scatter.child,
      heading: from + ((i * scatter.step) / AIM_UNITS) * 2 * Math.PI,
      aim: scatter.aim,
      rise: i * scatter.lift,
      charge: scatter.charge
    })
  }
  if (!scatter.upright) return [ring[ring.length - 1], ...ring.slice(0, -1)]
  const up: Shard = {
    skill: scatter.child,
    heading: 0,
    aim: scatter.upright,
    rise: scatter.count * scatter.lift,
    charge: scatter.uprightCharge ?? scatter.charge
  }
  return [up, ...ring]
}

/**
 * The children of a burst in the order the destructor MADE them. `shardsOf`
 * hands the camera's one first, and the exe makes that one LAST: the cluster's
 * vertical on the fifth pass (0x4329B0), the super's second airburst
 * (0x433907), the mortar's third shell (0x433C45) — so the order made is the
 * head moved to the end (`weapons/missiles.md` § Which shots one press
 * reaches).
 */
export const inOrderMade = <T>(children: readonly T[]): T[] =>
  children.length > 1 ? [...children.slice(1), children[0]] : [...children]

/**
 * The explosives a pig PLANTS rather than throws — 35 MINE, 36 ANTI-PERSONNEL
 * MINE, 37 TNT, 38 SUPER TNT.
 *
 * A real family with two witnesses in the exe rather than a convenience: they
 * are the four skills whose record clears the "go to mode 13" flag, and the
 * two that carry a WAIT are among them (lib/game/spend.ts). None of the four
 * charges, none of them aims, and what each leaves behind stays where the pig
 * put it. 35 and 36 leave a mine there rather than a thing with a fuse
 * (lib/game/mines.ts).
 */
const PLANTED = new Set([35, 36, 37, 38])

/** Whether this skill is planted at the pig's feet. */
export const isPlanted = (skill: number | null): boolean =>
  skill !== null && PLANTED.has(skill)

/**
 * WHEN in the laying animation the charge actually appears — phase **1314** of
 * 4096, near enough a third of the way through.
 *
 * Play: "ТНТ ставится на землю — с анимацией." It is not a decoration over the
 * placing: the clip's own key-frame EVENT is what places it. All four planted
 * skills carry attack clip **77** (the record's +0x20), the clip is "Lay Mine",
 * and its event list — `afGetKeyFrameList`, `_d3d.dll` 0x1002c778 + clip*88, the
 * same table the bayonet's four strikes come out of (`weapons/melee.md`) — is
 * three events (weapons/mines/lay-clip.md): a footstep at phase 584
 * (lib/game/footsteps.ts; the 0x2d beside it is the VOLUME the arm pushes, not
 * a sound index), event 65 at **1314**, which is `Pig::Shoot` (0x479f60) — THE
 * CHARGE GOES DOWN — and the same foot again at 3796, standing back up.
 *
 * Event 65's arm is three instructions (0x474da8) and the middle one is the shot
 * itself, so a planted charge appears when the pig has bent over — not when the
 * button was pressed, and not when the clip ends.
 */
export const PLANT_PHASE = 1314

/**
 * WHEN in the throwing animation the grenade actually leaves the hand — phase
 * **1638** of 4096, frame 14 of clip 19's thirty-five.
 *
 * Play: "кидаю кластер гранату — она вылетает раньше чем анимация броска
 * кончается." It was leaving on frame 0: the fuse ran out, the lob was made
 * and clip 19 "Using Grenade" was started in the same statement, so the arm
 * wound up behind a grenade already in the air. The exe does what it does for
 * the charge above — `Pig::Attack` puts the clip on and the throw waits for the
 * clip's own event (`weapons/fire.md`: "then on the attack clip's own key-frame
 * events"). Clip 19's six rows, out of the same table (`anim/key-events.js 19`,
 * weapons/fire/throw-sounds.md): event 22 at phase 1170 (frame 10); at **1638**
 * (frame 14) a footstep and event 65, `Pig::Shoot` — THE THROW; and footsteps
 * at 3159, 3627 and 3978 (frames 27, 31 and 34).
 *
 * Every lobbed skill in `WEAPON_TABLE` carries attack clip 19 (the record's
 * +0x20), so one number serves the whole family; a lob whose record has no
 * clip would leave on the fuse the way a gun does.
 */
export const THROW_PHASE = 1638

/** What this skill lobs, or null for everything that does not lob. */
export const lobOf = (skill: number | null): Lob | null =>
  skill === null ? null : (LOBS[skill] ?? null)

/** Whether this skill is thrown rather than shot — what the fire button and
 * the gauge both ask. */
export const isLobbed = (skill: number | null): boolean => lobOf(skill) !== null

/** `rand() & 7` on top of the row's figure, once, in the constructor. */
export const FUSE_JITTER = 7

/**
 * The frames from the last a fuse counts, `fuse − timer` at nought, to the
 * burst. State 1 stays while the timer is at most the fuse (`jbe`, 0x436A68),
 * so the next update is the one that makes it state 6 (0x436A6E), and state 6
 * marks it finished on the one after that (0x43614C), when the world's walk
 * runs its destructor (0x4A8985..0x4A8990).
 */
export const FUSE_TAIL = 2

/**
 * How long a grenade lives, in seconds — the exe's frames at the battle's step
 * (`fromExeFrames`): its arming, its fuse with the jitter, and `FUSE_TAIL`. A
 * hundred and fifty-five frames, a touch over six seconds.
 *
 * It goes off on its update arming + fuse + jitter + 3: the timer is counted
 * up before it is tested (0x436944), so it is out of state 0 on update arming
 * + 1 (`jbe`, 0x436967), which starts it again from nought (0x4369E3). That is
 * one frame fewer after the throw, because its first update comes in the
 * throw's own step: the pig throws from its update (0x474DA8), the newborn
 * goes to the end of the list the world is walking (0x4A7DDC..0x4A7E00), and
 * its first physics step is the next frame's (0x4A8945 before 0x4A895A). So
 * at `age` frames it has had `age` + 1 updates
 * (`weapons/fire/grenade-state-machine.md`, `effects/child-first-update.md`).
 *
 * Every row with a fuse to run has arming frames before it: with none it would
 * begin in state 1 (0x43203C) and be a frame shorter still.
 *
 * `random` is injectable so a spec can pin the jitter.
 */
export const fuseSeconds = (row: Lob, random: () => number = Math.random): number => {
  // Nothing counts one down: it sits in state 2 — or a mine-layer in 3 —
  // until something stops it.
  if (row.contact || row.lays === true) return Number.POSITIVE_INFINITY
  const jitter = Math.floor(random() * (FUSE_JITTER + 1))
  // …and the droplet's second roll, after the first (0x43209D..0x4320AD).
  const extra = row.fuseExtra === undefined ? 0 : Math.floor(random() * (row.fuseExtra + 1))
  return fromExeFrames(row.arming + row.fuse + jitter + extra + FUSE_TAIL)
}

/**
 * Whether the update at the end of frame `age` has left the shot out of state
 * 0, its row's +0x14 frames of ARMING: the constructor starts a row with
 * arming frames in state 0 and one without straight in its own class
 * (0x43200C, `weapons/cluster.md`). State 0 is left on update arming + 1
 * (`jbe`, 0x436967), which is frame `arming`'s (`fuseSeconds`).
 *
 * What comes between two frames asks it of the shot as it stands: the
 * hand-detonate, which turns state 0 away (0x435BB3..0x435BC0,
 * `weapons/missiles.md`), and the plant pass. What a frame does ahead of its
 * own switch on the state meets the state the frame BEFORE left, and asks it
 * of that one's counts, so it finds the shot armed from frame arming + 1: the
 * body touch, which takes state 2 alone (0x438462, lib/game/bodyTouch.ts), and
 * the map's edge (0x43601C). lib/game/lobs.ts, `armedInFrame`.
 */
export const armed = ({ age }: Pick<Lobbed, 'age'>, row: Lob): boolean => age >= fromExeFrames(row.arming)

/**
 * The blast, DECODED end to end — `0x48CBA0`, which `Pig::OnHit`'s
 * effect arm calls to work out how much (0x4778e8;
 * weapons/fire/damage.md § The falloff). It takes the pig's distance from the
 * blast (0x48cc25) less 512, floored at zero (0x48cc33); the FULL damage is row
 * +0x0C (0x48cc54); with no range the full damage is the answer, flat, which
 * is a GUN (0x48cc59); otherwise the full damage loses three quarters of
 * itself times that distance over the range (0x48cc5d..0x48cc6f).
 *
 * So: **a core of 512 units at full damage, then linear down to a QUARTER of
 * it at 512 plus the range** (`blastReach`). Whether it hurts at all is the
 * EFFECT's id, not the projectile's: `0x41 < id < 0x63` (0x4778b4, and 0x489493
 * where the same window stores the two fields). A grenade's blast is 0x54.
 */
export const BLAST_CORE = 512

/**
 * …and the same 512 comes off the RANGE.
 *
 * `[0x4BD3FC]` reads 512.0 and 0x48cc49 subtracts it, so the exe's divisor is
 * `[effect+0x60] + [[body+0x18]+0x4C]+0x0C − 512`.
 */
export const BLAST_BIAS = 512

/**
 * **A PIG's term in that divisor: 195.96, the corner radius of its box.**
 *
 * `[exe]` `[body+0x18]` is the struck body's own record, `+0x4C` its COLLIDER and
 * `+0x0C` the collider's corner radius: "how big the thing being hit is".
 * `Pig::Pig` gives the pig a box of 160 × 320 × 160 (0x466F19), and the corner
 * radius is written with it, √(80² + 160² + 80²) (0x4056E2;
 * `weapons/fire/blast-range-and-rim.md`; lib/game/pigBox.ts).
 */
export const BLAST_PIG_TERM = PIG_CORNER_RADIUS

/**
 * **How far the falloff runs for a blast of `radius` on a body whose box has these
 * half-extents**: the exe's own divisor, the box's corner radius in it, cut to a whole
 * number (0x48CC40..0x48CC4F). The bigger the body, the less a blast fades over it.
 */
export const falloffRange = (radius: number, half: Oriented['half']): number =>
  Math.max(0, Math.trunc(radius + Math.hypot(...half) - BLAST_BIAS))

/** …and on a PIG: 707 for a grenade's 1024. It is what a charge carries
 * (lib/game/blast.ts, `Charge.reach`); any other body's is made from the radius
 * (`blastRadius`). A MINE has a blast and no row (lib/game/mines.ts), which is why the
 * number comes in on its own. */
export const blastReach = (blast: number): number => falloffRange(blast, PIG_HALF)

/** …and back: the RADIUS a reach was made from — the effect's phantom sphere,
 * `[eff+0x60]`, the row's +0x04 — which is what a blast's sweep reaches a
 * projectile with (lib/game/blastSweep.ts). It undoes `blastReach` exactly for
 * a whole radius of 317 or more, short of which the reach was clamped to nothing;
 * every blast in the game is 512 or more. */
export const blastRadius = (reach: number): number => reach - Math.floor(BLAST_PIG_TERM - BLAST_BIAS)

/** …and the same, for a row that carries one. */
export const blastRange = (row: Lob): number => blastReach(row.blast)

/**
 * What is left of `damage` this far from the burst, in 128ths: the exe's own
 * whole-number arithmetic (0x48CBA0). The distance is cut to a whole number
 * (0x48CC2A) and so is what the hit loses, the division going toward zero
 * (0x48CC5D..0x48CC6F). Whether the body is caught is `catches`
 * (lib/game/blastCatch.ts); the points
 * are cut from this by whoever deals them (lib/game/blast.ts).
 */
export function blastFalloff(damage: number, distance: number, reach: number): number {
  if (reach <= 0) return damage
  const past = Math.max(0, Math.trunc(distance) - BLAST_CORE)
  return damage - Math.trunc((3 * past * damage) / (4 * reach))
}

/**
 * How a grenade meets the ground: its OWN pair off its own row, multiplied by
 * the surface's, exactly the way a pig's is.
 *
 * **This replaces a wrong read, and play found it: "граната не должна прыгать
 * как на батуте… о сушу прыгает как от воды."** The old version had the pair
 * at 0xFFF/0x200 — restitution 0.9998 — taken from `[esi+0x28]`/`[esi+0x24]`
 * in what it took for a lobbed collision arm (0x4158f3, the aim solver's
 * lobbed branch), and said they REPLACED the surface's own. Both halves were
 * wrong:
 *
 * - `+0x24`, `+0x26` and `+0x28` are the pitch, the bearing and the charge
 *   of the computer's AIM SOLVER, `0x4156d0`, which keeps its query in the
 *   physics world's own fields: `+0x1c..0x20` the start, `+0x3c..0x40` the
 *   target, `+0x34` the squared horizontal distance to it
 *   (`ai/aim-solver.md`, the disasm repo; lib/game/gunLine.ts). Its probe
 *   copies the three as the best aim so far (0x415cc5..0x415cde). Nothing
 *   there is a material, and none of it is the grenade's.
 * - The 0.01/0.99 pair that DOES go through `0x416560` (0x41564c) is the WALL,
 *   which this repo already had right in `ballistics.ts`, and it is reached
 *   only when the contacting body's owner is type **0x1357 — a pig**
 *   (0x40e964). A thrown thing never gets it, so a grenade off a wall tile
 *   takes the tile's own numbers like anything else.
 *
 * What a projectile actually brings is row **+0x20** and **+0x22**, handed to
 * `0x416560` on its own body in the constructor (0x43239b..0x4323e2, and the
 * push order makes +0x20 the friction). For the plain grenade that is **0.30
 * and 0.80**; against grass (tile 0, 0.40/0.40) the solver's multiply
 * (0x40f690) gives **0.12 friction and 0.32 restitution**. Which is the whole
 * behaviour play describes in one line: it hops a few times rather than
 * trampolining, and then rolls a long way because 0.12 is very little friction.
 *
 * The ROLLER's kind is the odd one at 0.001/0.001 — nothing bounces and
 * nothing slows, so it rolls (the table above has the corrected map).
 */
export const lobBounce = (row: Lob): Bounciness => ({
  friction: row.friction,
  restitution: row.restitution
})

/** What the SURFACE brings, for a thrown thing: the tile's own pair and
 * nothing else. Deliberately not `groundMaterial`, whose wall override belongs
 * to the pig alone. */
export const lobSurface = (tileType: number): Bounciness =>
  TILE_MATERIALS[tileType & 0x1f] ?? GROUND_DEFAULT

/** A lob's counts as one of its updates leaves them, seconds. */
export type LobCounts = Pick<Lobbed, 'age' | 'fuse'>

/** A doused lob's sink. The sink arm returns ahead of the timer and the state
 * switch (0x435F8E..0x435FEA; `weapons/fire/water-douse.md` § While it sinks),
 * so the exe's state and timer stand through it as the last update before the
 * douse left them: `stood`, which is what is drawn over it
 * (lib/game/projectileMark.ts). */
export interface LobSink extends Sink {
  stood: LobCounts
}

/** A grenade in the air, or rolling. Game space, Y-down; velocity a second. */
export interface Lobbed {
  /** What names it outside the engine (lib/game/projectile.ts says why). Handed
   * out by `createLobs`. */
  id: number
  skill: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** The yaw it was thrown on — `[proj+0x94]`, which the exe keeps and reads
   * back when a destructor SCATTERS off it (0x433af3, the mortar's ring).
   * The draw turns the model by it too (lib/game/projectilePose.ts). */
  heading: number
  /** The aim it was thrown at, 4096ths, up positive — the pitch the
   * constructor turns the model by (0x432371, lib/game/projectilePose.ts).
   * The flight is in the velocity. */
  aim: number
  /** Seconds left. It runs from the THROW and nothing resets it on landing:
   * state 1 is entered three frames in and only ever leaves for state 6. */
  fuse: number
  /** Seconds since the throw — what the brain's PLANNED press is measured
   * against (lib/game/grunt.ts). */
  age: number
  /** Frames since its last bounce CLICK, `[proj+0xC8]`: counted up once a
   * frame and zeroed by the click (lib/game/lobClick.ts). Nothing in its
   * construction writes the exe's word, so a fresh one is whatever its heap
   * block held; the remake keeps no heap and starts it at 0
   * (docs/facts/exe-fixes.md). */
  sinceClick: number
  /** Whether its body has NO plain gravity in its force list. Every lob is
   * born with it (row +0x24 is 1 on every lob's row, handed to the body maker
   * at 0x4321F3..0x432203); only the ROLLER's landing takes it off, and its
   * own count gives it back (lib/game/rollerGravity.ts;
   * `weapons/fire/weightless-skim-rows.md`). */
  weightless: boolean
  /** The ROLLER's count `[proj+0xB0]`: zeroed at birth (0x432134) and by its
   * landing (0x437F73), one up each update (0x43632E). Only kind 31's update
   * counts it (lib/game/rollerGravity.ts). */
  gravityCount: number
  /** Its body's spin, `[body+0x94]`, a turn a second about each axis: zero at
   * birth (0x412430..0x412448), written by a contact's response (0x414480)
   * and losing 5% a frame (0x4147D0). The contacts read it, and it turns
   * `axes`. */
  spin: Velocity
  /** Its body's 3×3 as the physics has it, for a row that turns to its flight:
   * born in its aim's pose (0x432371), turned each frame's end to that frame's
   * movement (0x4361F2..0x436297) and by its spin in the next frame's step
   * before anything is touched (0x4147D0). So what it touches in a frame it
   * touches lying along the frame before (lib/game/lobs.ts, `fly`). */
  axes: Axes
  /** Whether a landing has STILLED it: a laid thing where it first touched
   * (`layDown`, lib/game/lobs.ts; `weapons/laid-charge-rest.md`), off the
   * step with only its fuse running. A grenade never is: nothing stills it
   * (`bounceLob`). */
  resting: boolean
  /**
   * Whether a landing has turned its body back to none: the arms that still a
   * laid thing call slot +0x48 with (0, 0, 0) (0x437FBD, 0x4384DF;
   * `weapons/laid-charge-rest.md` § It stops dead), and nothing turns it
   * again — a blast's throw adds no spin to a projectile (0x40A3B8,
   * `weapons/fire/blast-push-projectile.md` § The push), so a laid charge
   * an explosion throws flies and lands as level as it lay. Set by `layDown`
   * (lib/game/lobs.ts), worn by `lobPose` (lib/game/projectilePose.ts).
   */
  unturned: boolean
  /** Whether water has DOUSED it. The engine's own arm sets the projectile's
   * quiet flag and the destructor's first test then spawns no effect and plays
   * no sound (0x4328c9), so it leaves without going off — `WATER_DOUSE_SPEED`
   * (lib/game/waterContact.ts) has the read. Nothing bounces or explodes once
   * this is set: it sinks. */
  doused: boolean
  /** Its sink, once water has doused it — null before (lib/game/waterSink.ts). */
  sink: LobSink | null
  /** Its fuse once the plant pass has refused it in the air
   * (lib/game/fallingMine.ts): a falling mine's alone, and only from then on. */
  refused?: RefusedFuse
  /** The pig that threw or planted it — set beside `id` by `createLobs`, so
   * its blast's kills can be tallied against their attacker
   * (lib/game/events.ts, `killed`). A spec-built lob has none. */
  owner?: number
  /** The hull a pig in a seat threw it inside of, until it stands clear of it
   * (lib/game/lobs.ts, `meetSeat`). None for any other lob. */
  within?: Obstacle['id']
}

// A thrown thing does NOT tumble in the air. The constructor turns it to
// `Rx(pitch) · Ry(yaw)` of its aim and nothing turns a grenade's row after
// that while it flies; a row with +0x26 set — the rockets and shells, the
// bazooka's, the mortar's, the airbursts' — is turned to its movement instead
// (`weapons/fire/projectile-pose.md`; lib/game/projectilePose.ts). What a
// contact's spin does to the pose is the physics' (#392).

/**
 * Throw one.
 *
 * `from` is the hand — the exe builds a thrown thing's start off BONE 5 and
 * the weapon's row of 0x4d0ee0, exactly as it builds a muzzle and a blade, so
 * the scene hands the posed point in. `charge` is the gauge, 0..0xfff.
 */
export function lob(
  skill: number,
  from: { x: number; y: number; z: number },
  heading: number,
  aim: number,
  charge: number,
  random: () => number = Math.random
): Lobbed | null {
  const row = lobOf(skill)
  if (!row) return null
  // `row.speed * charge >> 12`, the constructor's own line, in our units.
  const speed = fromExeSpeed(launchSpeed(row.speed, charge))
  const pitch = (aim / AIM_UNITS) * 2 * Math.PI
  const flat = Math.cos(pitch) * speed
  return {
    id: 0,
    skill,
    x: from.x,
    y: from.y,
    z: from.z,
    // Forward is (sin h, cos h) as every step a pig takes is, and UP is a
    // SMALLER y.
    vx: Math.sin(heading) * flat,
    vy: -Math.sin(pitch) * speed,
    vz: Math.cos(heading) * flat,
    heading,
    aim,
    fuse: fuseSeconds(row, random),
    age: 0,
    sinceClick: 0,
    weightless: false,
    gravityCount: 0,
    spin: { x: 0, y: 0, z: 0 },
    axes: birthAxes(birthPose(aim, heading)),
    resting: false,
    unturned: false,
    doused: false,
    sink: null
  }
}

// WATER IS NOT A SURFACE for a thrown thing: it GOES IN. There is no bounce
// anywhere in the water arm, no material, and nothing that stops the thrown
// thing, which is why `SKIPS_ON_WATER` and `WATER_BOUNCE` are both gone — the
// skip play asked for is a LAND behaviour, out of 0.12 friction on a flat throw,
// and water is what play has been shouting for: "граната НЕ ТОНЕТ В ВОДЕ,
// должна прям тонуть и идти вниз."
//
// **CORRECTION, and it cost this file a constant.** The block that used to sit
// here — 0x437a57, "water is bit 6 of the tile byte", `Sound::Play(0x28)` "the
// splash", `WATER_SPLASH_SOUND` — is not about water at all. Bit 6 is the
// MINEFIELD flag; bit 5 is water (`0x4A6FA0` below tests 5, and 0x4a7000 tests 7
// for the wall, which settles the byte end to end); sound 0x28 is index 40 of
// `Audio/sfxday.srl`, **`L_MINETR`**; and what that block spawns is a mine going
// off. A grenade landing in a minefield sets it off — a rule this engine did not
// have (lib/game/mines.ts). The misreading survived a whole pass because "a
// splash at a height, on a flag next to the water flag" is a story that holds
// together. The BANK is what broke it.

/**
 * …and above that speed it SKIPS. **The frog is in the engine after all, and it
 * took being told twice to go and find it.**
 *
 * The arm the fast case takes, 0x437e5d, was skimmed and written off as "a sound
 * and an effect". Its last act is not either of those
 * (weapons/fire/water-skip.md): after the sound, 18 (0x437e99), and the spray,
 * effect 0x0D (0x437ecb), it takes the contact's speed (0x437ed6), divides it
 * by FIVE (0x437ef2), and gives the body that speed at an angle of 0x400
 * (0x437f0b).
 *
 * `0x4A9260(speed, angleA, angleB, ?)` ADDS to a body's velocity —
 * `[body+0x64]`, the same field the integrator advances — along a direction
 * built from two angles in the engine's 4096-per-turn units (`[0x4BD778]` is
 * 2π/4096): it turns `(speed, 0, 0)` by the two and `fadd`s the result onto
 * what the body already has (0x4A9386..0x4A939E, stored back at 0x4A9424). And
 * **0x400 is 1024 of 4096: exactly a quarter turn, straight UP.**
 *
 * The reading is pinned by `Pig::EjectFromWall`, which calls the pair one after
 * the other with the same speed — `0x4A9100(0x20, 0, bearing, 0)` SETS the
 * horizontal and `0x4A9260(0x20, 0x3B6, 0, 0)` adds the near-vertical 83.5° that
 * pops the pig up and out (0x46fc65, 0x46fc77).
 *
 * So a fast contact with water gives the thing a kick straight up of **a fifth**
 * of the contact scalar — `[contact+0x14]`, the TOTAL speed, the same one the
 * 150 gate reads — on top of whatever the contact's response left it. Nothing
 * is taken out of the travel for it (`weapons/fire/water-skip.md`,
 * 0x437ED6..0x437F0B).
 *
 * Play described the behaviour exactly: "если падает сверху быстро — нет
 * отпрыга; если летит от свиньи как камень — прыгает по воде." What makes the
 * drop go in is not the speed at all but the approach CLASS beside it — a
 * plunge douses however hard it arrives, and a contact already rising gets no
 * kick at all (0x437c92, 0x437e68; `waterArm` in lib/game/waterContact.ts).
 */
export const WATER_SKIP_KICK = 5

/** The kick, units a second: a fifth of the contact's speed in whole units a
 * frame (`contactSpeed` in lib/game/waterContact.ts), divided as integers by
 * the multiply-and-shift at 0x437ef2 before 0x4A9260 takes it. */
export const waterSkipKick = (speedPerFrame: number): number =>
  fromExeSpeed(Math.trunc(speedPerFrame / WATER_SKIP_KICK))

/**
 * One skip: the kick ADDED straight up, and nothing else.
 *
 * `speedPerFrame` is the contact's speed from before the response
 * (`contactSpeed`); the response with the water tile's material has already
 * run (0x4A8945 before 0x4A8955), and the travel keeps what it left. The skip
 * used to set the upward speed to a fifth of the travel along the surface and
 * take that fifth out of the travel — the remake's own, from play's "прыжки дают
 * будто буст". The exe pays nothing for the kick (0x4A9260 adds), and until rc1
 * the exe is the spec. So the hops run down only by what the tile's friction
 * takes at each contact (`weapons/fire/water-skip.md`, 0x437ED6..0x437F0B).
 */
export function skipOffWater(shot: Lobbed, speedPerFrame: number): void {
  // Y-down, so up is negative.
  shot.vy -= waterSkipKick(speedPerFrame)
  shot.resting = false
}

/** The splash effect a douse leaves — id 0x0E, which snaps its own y to the
 * WATER HEIGHT (0x488c19) and reads parameter row **2**: three bright rings at
 * −500, so above the surface, and a sixty-sprite white cloud. */
export const WATER_DOUSE_EFFECT = 0x0e

/**
 * Water has doused it, at the water line `level`: no blast, no damage, and
 * down it goes.
 *
 * The quiet flag is the engine's (`[proj+0x84] = 1`, 0x437d34, and the
 * destructor's first test at 0x4328c9 takes the branch with no effect and no
 * sound at all). The douse STOPS it where it touched — 0x4A9EE0 zeroes the
 * body's velocity and its spin — and sets the sink going (0x437D3B), 32 a frame
 * for 25 frames, the first of them in the douse's own frame
 * (lib/game/waterSink.ts). `stood` is its counts as its last update left them,
 * the douse's own frame not among them: the contact comes ahead of the update
 * (0x4A8955, then 0x4A895A).
 */
export function douseInWater(shot: Lobbed, level: number, stood: LobCounts): void {
  shot.doused = true
  shot.resting = false
  shot.y = level
  shot.vx = 0
  shot.vy = 0
  shot.vz = 0
  shot.spin = { x: 0, y: 0, z: 0 }
  // …and the douse's own frame of the sink, from where it touched.
  shot.sink = { ...startSink(shot), stood }
}

/**
 * A smooth stretch of flight — the parabola, and nothing else: gravity into
 * the velocity, then the velocity into the place, then the fuse.
 *
 * The battle no longer flies a lob this way: it takes the exe's frames
 * (lib/game/lobFlight.ts), and the computer's throw is searched on the aim
 * solver's (lib/game/lobSolver.ts). Only specs step a lob with it.
 *
 * True when the fuse has run out.
 */
export function advanceLob(shot: Lobbed, delta: number): boolean {
  shot.vy += PLAIN_GRAVITY * delta
  shot.x += shot.vx * delta
  shot.y += shot.vy * delta
  shot.z += shot.vz * delta
  shot.fuse -= delta
  return shot.fuse <= 0
}

/**
 * It touched a surface: the physics' static response 0x414010 on its body
 * (lib/game/contactResponse.ts), with its own pair times the surface's.
 *
 * - The normal impulse returns `e` of the contact point's closing speed, and
 *   `e` is the product of the two restitutions and nothing else
 *   (0x414209..0x414216): there is no threshold under which a contact stops
 *   bouncing. The one this used to borrow, `BOUNCE_CUTOFF`, is the PIG's
 *   impact handler's (0x4711d8), which a projectile never reaches.
 * - **The friction stops the contact POINT, not the slide.** It is the whole
 *   Coulomb impulse `μ·J` against the slip (0x4110FD..0x41114B), cut only
 *   where the change it makes at the contact point — to the travel AND to the
 *   spin — would be longer than the slip (0x4113CB..0x4113F6). A grenade's
 *   contact lies 63 under its centre on the flat (lib/game/lobFlight.ts,
 *   `lobLift`), so a contact
 *   takes at most `1/7.48` of the slip off its travel and hands the rest to
 *   its spin: a hard landing leaves it rolling, never stopped dead
 *   (`weapons/fire/static-contact-response.md`).
 * - Both go into the velocity and the spin (0x414480); the place is left
 *   alone.
 *
 * Once per contact: one already leaving is left alone (0x4141F4).
 */
export function bounceLob(
  shot: Lobbed,
  /** Where it touched: the surface's normal and the contact point's offset
   * from the body's centre (lib/game/sphereGround.ts for the ground). */
  touch: Touch,
  /** Which tile is under the contact. The surface brings its own half of the
   * pair and the solver MULTIPLIES the two (0x40f690) — which is the whole
   * reason a grenade behaves differently on stone and on sand. */
  tileType: number,
  /** What the projectile brings — its row's own pair (`lobBounce`). */
  self: Bounciness,
  /** How it answers a torque: a box's own, else what every projectile is born with. */
  inertia: Inertia = PROJECTILE
): void {
  answerContact(shot, touch, product(self, lobSurface(tileType)), null, inertia)
}

/** One contact of `shot` whatever it touched, `pair` the two materials multiplied
 * and `against` the other body when it is awake: the response, written into its
 * velocity and its spin. */
export function answerContact(
  shot: Lobbed,
  touch: Touch,
  pair: Bounciness,
  against: Against | null = null,
  inertia: Inertia = PROJECTILE
): void {
  const motion = { velocity: { x: shot.vx, y: shot.vy, z: shot.vz }, spin: shot.spin }
  const after = respondToSurface(motion, touch, pair, against, inertia)
  shot.vx = after.velocity.x
  shot.vy = after.velocity.y
  shot.vz = after.velocity.z
  shot.spin = after.spin
  // Nothing stills it, however slow: the world's rest rule never puts a
  // projectile to sleep (`[body+0x46] &= ~0x20` at 0x4322C7, read at
  // 0x415477..0x415480; `weapons/laid-charge-rest.md`), so a grenade lying on
  // the ground goes on bobbing in the step until its fuse
  // (`weapons/fire/blast-push-projectile.md` § A grenade lying on the ground).
}
