// What a gun throws.
//
// The original has ONE projectile class (vtable 0x4bc468, body type 0x135D,
// 208 bytes) and a **40-byte row per kind at 0x4c2030** drives all of it. The
// kind is `projectileId − 388`, and the id is field +0x10 of the weapon's own
// 80-byte record. `weapons/fire.md` is the read.
//
// Two of its numbers are the whole of a gun: a SPEED, and a LIFETIME in
// FRAMES. No range is stored anywhere: how far a round flies STRAIGHT is those
// two multiplied, which is why the sniper rifle's goes three times as far as the
// rifle's on the same speed. Past its life it falls (lib/game/roundFlight.ts).
//
// Pure, like the rest of lib/game. Game space, Y-down.

import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { AIM_UNITS } from './aim'
import { GAUGE_FULL, launchSpeed } from './gauge'
import type { Point } from './pose'
import type { Sink } from './waterSink'

/** What one weapon throws. */
export interface Projectile {
  /** The exe's own projectile id, 388..442 — field +0x10 of the record. */
  id: number
  /** …less 388, which is the row of the table at 0x4c2030. */
  kind: number
  /** Exe units a frame, straight out of the row's +0x00. */
  speed: number
  /**
   * Its LIFE in frames, `[proj+0xAC]`, out of the switch at 0x4320D5
   * (`weapons/fire/past-its-life.md`): how long it flies straight, with no
   * gravity. It does not end the round. Past it plain gravity comes on and the
   * round flies on until something ends it; only the two flames go out there
   * (lib/game/roundFlight.ts).
   */
  life: number
  /**
   * Row +0x0C — **the DAMAGE, in the engine's 128ths of a point**, and it is
   * decoded rather than invented at last.
   *
   * The handler this repo went looking for for weeks is not in the weapon's
   * record and not in a per-weapon switch: it is `Pig::OnHit`, the pig's own
   * `vtable+0x54` (0x477390), which the physics world's contact loop calls for
   * every touching pair (0x4a8b4c). Its arm for a body of type 0x135E — an
   * EFFECT — is 0x4778ae, and there the effect's id decides whether it hurts
   * at all (`0x41 < id < 0x63`) before `0x48CBA0` works out how much.
   * `0x489493` is where that window is written and it stores this field at
   * `[effect+0x68]`.
   *
   * The ladder it gives is unmistakable: pistol and rifle 20 points, the
   * SNIPER 40, the medic dart **0** — it heals, so it must not hurt — and 75
   * for the guided missile. `SHOT_DAMAGE = 20` was invented and happened to be
   * right for exactly two weapons.
   */
  damage: number
  /**
   * Row +0x08 — non-zero on everything explosive and **zero on every gun**,
   * which is the cleanest "does this thing have a blast at all" flag in the
   * table. It is NOT the blast's range: counting `Effect::Init`'s frame
   * properly (see `grenade.ts`) puts the range at row +0x04 and leaves this as
   * Init's arg 9, unfollowed.
   */
  blast: number
  /**
   * How many rounds ONE trigger pull looses — the SHOTGUNS' field, absent
   * everywhere else and read as 1.
   *
   * `[exe]`, read 2026-08-26 after play challenged the first (five-pellet)
   * build: the fire routine's jump table at 0x47cf8c sends skills 12 AND 13
   * to ONE arm, 0x47a776, and that arm is a LOOP — `xor ebx,ebx` …
   * `inc ebx; cmp ebx,0xA; jl` — TEN `new(0xD0)` + `0x431f00(...)` pairs
   * per press. Iterations 0..8 build their projectile with a NULL owner;
   * the last (ebx==9) passes the pig and lands in `[pig+0x16C]`, which is
   * the shot the camera rides. The fire.md line "every arm has the same
   * shape" was wrong for this one arm.
   */
  pellets?: number
  /**
   * How far one pellet may wander from the sights, either way, in the
   * engine's 4096-to-the-turn units — applied to BOTH angles, freshly
   * rolled per pellet per axis. `[exe]`: each iteration of the 0x47a776
   * loop calls rand twice and does `(rand & 0x1F) - 0x10` — a uniform
   * ±16/4096 (~±1.4°) — onto the yaw and then the aim (0x47a803..0x47a82c).
   */
  spread?: number
  /**
   * `Pig::HitByProjectile`'s `edi` — the rounds the FIRST hit PREPAYS, per
   * TARGET per volley. `[exe]`: the byte map at 0x478B18 gives kinds
   * 0x12/0x13 (both shotguns) `mov edi,5`; the first pellet a body takes
   * deals `damage × 5` (0x478828), pellets 2..5 are ABSORBED — the branch
   * at 0x478891 `cmp eax,edi; jl` jumps PAST the damage while the counter
   * is under edi — and from the sixth on each pellet pays its own damage,
   * uncapped. So per target the volley deals `3 × max(5, hits)`: one stray
   * pellet is worth 15, a full ten-pellet volley 30. (Play's arithmetic
   * corrected an earlier backwards reading of that branch, 2026-08-26.)
   */
  burst?: number
  /**
   * The heal CAP of the one projectile that puts points ON — kind 0x24's own
   * arm inside `Pig::HitByProjectile` (0x4787F8): `min(max − health, 0x1400)`
   * through `Pig::Heal`, so it is clamped to the DEFICIT and never past forty
   * points. The 0x1400 is the arm's own literal, not a row field, and it
   * rides here because the row is where every other verdict about a bullet
   * lives. The kind passes the function's filter and, healed, still takes a
   * bullet's knock: the arm rejoins the common tail at 0x478970
   * (`weapons/medic.md` § The DART's heal). In 128ths.
   */
  heal?: number
  /**
   * ONE pellet's knock, in exe units a frame — the figure `Pig::
   * HitByProjectile` hands `0x4A9260` for this kind: 6 for the shotgun
   * (0x478A99), where every other projectile — the super shotgun's kind
   * 0x13 among them — passes the literal 0x30.
   * **0x4A9260 is an ADD** (it fadds onto the body's velocity), so a
   * volley's pellets STACK: ten shotgun pellets into one pig add up to
   * 60, half again the single bullet's 48 — which is the read behind
   * "нож сильнее чем дробовик отбрасывает" being half right: the exe's
   * own ladder is knife 125 > shotgun volley 60 > rifle 48. Absent
   * means the ordinary 0x30 (`SHOT_SHOVE`, lib/game/bullets.ts).
   */
  shove?: number
  /**
   * The frames ONE press's rounds leave on, for a gun that looses a BURST —
   * absent on every gun that fires once (or once a pellet fan) at the fuse.
   *
   * `[exe]` (`weapons/fire/burst.md`): the after-fire switch sends 8, 9, 10
   * and 14, and the pillbox's 45 and 46, to an arm that fires nothing and
   * starts a counter (0x4699E4);
   * 0x479BD0 then counts it up once an update, on the fuse's own clock, from
   * 0 on the update the fuse runs out, and calls the whole fire routine —
   * one flash, one projectile — on every frame that is a
   * multiple of `every`, no sooner than `first`, until the count passes
   * `last` (set-up table 0x479EE0, firing table 0x479F20).
   */
  cadence?: Cadence
}

/** When a burst's rounds leave, in the exe's frames counted from the update
 * the fuse runs out (`Projectile.cadence`). */
export interface Cadence {
  /** The interval: a round on every multiple of it (`ecx` of the set-up arm). */
  every: number
  /** The first frame a round may leave on — 0 for the rifle burst, 20 for the
   * machine guns' wind-up (0x479CD6). */
  first: number
  /** The last frame of the burst (`ebx` of the set-up arm); one past it, the
   * burst is over (0x479E41). */
  last: number
  /** The frames the BURST itself makes its noise on, apart from any round's
   * report — empty for every burst but the flame thrower's, whose rounds are
   * silent and whose burst plays one sound on frames 20 and 60 (0x479D0C,
   * 0x479DA4, the call at 0x479E3C). */
  noise: readonly number[]
  /** How far the sights go UP after each round, 4096ths of a turn: 8's 16
   * (0x479CBD), nothing for the rest. */
  kick: number
  /** The turns the shooter is put through, in order, from frame 0 to the last. */
  turns: readonly BurstTurn[]
}

/** A stretch of a burst's frames over which the shooter turns one way. */
export interface BurstTurn {
  /** Its last frame. */
  to: number
  /** What each frame asks of `Pig::Turn`, 4096ths of a turn, minus for left
   * (lib/game/locomotion.ts, `TURN_REQUEST`). */
  request: number
}

/** What frame `frame` of this burst turns its shooter by (`BurstTurn.request`),
 * 0 for a burst that turns nobody. A round leaves before its own frame's turn
 * (0x479CDE, then 0x479CF5 or 0x479D03). */
export const burstTurnOn = (cadence: Cadence, frame: number): number =>
  cadence.turns.find((turn) => frame <= turn.to)?.request ?? 0

/** The machine guns' sweep: `request` a frame left over the wind-up's twenty
 * frames and right through frame 60 (0x479C09..0x479C1F, 0x479CE3..0x479D05). */
const machineGunTurns = (request: number): readonly BurstTurn[] => [
  { to: 19, request: -request },
  { to: 60, request }
]

/** …and the flame throwers', which past frame 60 comes back left to frame 100
 * (0x479C26..0x479C58). */
const flameTurns = (request: number): readonly BurstTurn[] => [...machineGunTurns(request), { to: 100, request: -request }]

/** What a hand gun's sweep asks a frame (0x479C09, 0x479C35)… */
const HAND_TURN = 9
/** …and a pillbox's, which turns by a quarter of it (0x479C15, 0x479C50,
 * lib/game/gunTurn.ts), so the same angle. */
const MOUNT_TURN = 36

/** Whether a round of this burst leaves on frame `frame` of it. */
export const firesOn = (cadence: Cadence, frame: number): boolean =>
  frame >= cadence.first && frame <= cadence.last && frame % cadence.every === 0

/**
 * Skill -> what it throws. Only the GUNS are here; everything with a power
 * gauge (19–27, 29–34, 39–44, 47, 48) lobs rather than shoots and is its own
 * job. Every one of these rows is otherwise ZERO — no damage, no thresholds,
 * no collision box — so a bullet really is just a speed and a life.
 */
const GUNS: Record<number, Projectile> = {
  6: { id: 400, kind: 12, speed: 300, life: 20, damage: 2560, blast: 0 },
  /** 7 RIFLE — the training ground's second weapon. */
  7: { id: 401, kind: 13, speed: 300, life: 30, damage: 2560, blast: 0 },
  /** 8 RIFLE BURST — THREE rounds a press, ten frames apart from the fuse's
   * own frame (0, 10, 20: set-up arm 0x479BF6, firing arm 0x479C97), and kind
   * 0x0E has `edi` 1, so each round pays its own 15
   * (`weapons/fire/burst.md`). */
  8: { id: 402, kind: 14, speed: 300, life: 30, damage: 1920, blast: 0, cadence: { every: 10, first: 0, last: 20, noise: [], kick: 16, turns: [] } },
  /** 9 MACHINE GUN — a twenty-frame wind-up and then ELEVEN rounds, four
   * frames apart (20, 24 .. 60: set-up arm 0x479C09, firing arm 0x479CC7),
   * on the shotguns' first-hit rule: kind 0x10 has `edi` 5 (byte map
   * 0x478B18), so the first round a body takes is 20, the next four are
   * absorbed and the rest pay 4 — 44 when all eleven land
   * (`weapons/fire/burst.md`). */
  9: { id: 404, kind: 16, speed: 300, life: 25, damage: 512, blast: 0, burst: 5, cadence: { every: 4, first: 20, last: 60, noise: [], kick: 0, turns: machineGunTurns(HAND_TURN) } },
  /** 10 HEAVY M-GUN — the machine gun's cadence (set-up arm 0x479C09 is 9's
   * and 10's both), so the same wind-up and ELEVEN rounds; kind 0x11 has
   * `edi` 5 (byte map 0x478B18), so the first round a body takes is 40, the
   * next four are absorbed and the rest pay 8 — 88 when all eleven land
   * (`weapons/fire/burst.md`). */
  10: { id: 405, kind: 17, speed: 300, life: 25, damage: 1024, blast: 0, burst: 5, cadence: { every: 4, first: 20, last: 60, noise: [], kick: 0, turns: machineGunTurns(HAND_TURN) } },
  /** 11 SNIPER RIFLE — the same speed and THREE times the reach, which is the
   * only thing separating it from the rifle in either table. */
  11: { id: 403, kind: 15, speed: 300, life: 90, damage: 5120, blast: 0 },
  /** 12 SHOTGUN, 13 SUPER SHOTGUN — gtext 108/109 against `SKILL_LINE`;
   * the repo's older "RIFLE BELL" reading was the icon's name, not the
   * weapon's. TEN pellets a press, jittered ±16, the first hit prepaying
   * five, each landed pellet ADDING its knock (`pellets`/`spread`/`burst`/
   * `shove` above — all four read out of the exe). The knock is where the
   * two part: 6 a pellet is kind 0x12's alone (`cmp ebp, 0x12` at
   * 0x478A92), so the super shotgun, kind 0x13, adds the ordinary 0x30 a
   * pellet — a full volley 480 (weapons/fire/hit-by-projectile.md). */
  12: { id: 406, kind: 18, speed: 300, life: 15, damage: 384, blast: 0, pellets: 10, spread: 16, burst: 5, shove: 6 },
  13: { id: 407, kind: 19, speed: 300, life: 15, damage: 384, blast: 0, pellets: 10, spread: 16, burst: 5 },
  /** 14 FLAME THROWER — the machine guns' twenty-frame wind-up and then
   * SEVENTEEN rounds, five frames apart (20, 25 .. 100: set-up arm 0x479C26,
   * firing arm 0x479CC7); kind 0x17 has `edi` 5 (byte map 0x478B18), so the
   * first round a body takes is 30, the next four are absorbed and the rest
   * pay 6 — 102 when all seventeen land (`weapons/fire/burst.md`). Its arm
   * plays no report a round (0x47A951..0x47AA0F); the burst's own sound goes
   * out on frames 20 and 60 instead (0x479D0C..0x479E3C). */
  14: { id: 411, kind: 23, speed: 150, life: 20, damage: 768, blast: 0, burst: 5, cadence: { every: 5, first: 20, last: 100, noise: [20, 60], kick: 0, turns: flameTurns(HAND_TURN) } },
  15: { id: 434, kind: 46, speed: 300, life: 1000, damage: 6400, blast: 3900 },
  /**
   * **45 HEAVY M-GUN and 46 FLAME THROWER — the PILLBOX's own two**, and they
   * are the weakest rows in the table (`weapons/emplaced.md`).
   *
   * The HMG fires the RIFLE's own bullet model, `BULL1`, at the rifle's own
   * speed, for **eight points where the rifle does twenty**. The flamethrower
   * is **four**, at half that speed. Their rounds KNOCK like any bullet's: the
   * hit routine's 48 is a literal for every kind but the shotgun's (0x478A92,
   * 0x478A9D, `weapons/fire/hit-by-projectile.md`) and reads no field of the
   * row, so `shove` is absent here (lib/game/bullets.ts `SHOT_SHOVE`).
   *
   * 46's flame lives **twenty frames**, the hand flame thrower's life: the life
   * switch counts from kind 12, so kind 45 is its entry 33, whose arm is
   * 0x4320E2. It goes out there (`isFlame`, lib/game/roundFlight.ts).
   * `[gap]` 45's round is the same switch's entry 32, eighty frames (0x432112);
   * its row still has a thousand: senyaak/pigs-of-worldwar#1201.
   *
   * **Both fire a BURST, the hand guns' own** (`weapons/fire/burst.md`): the
   * set-up map gives 45 the arm of 9 and 10 (0x479F1D -> 0x479C09) and 46 the
   * flame thrower's (0x479F1E -> 0x479C26), and the firing map sends both to
   * the machine guns' arm (0x479CC7). So 45 winds up twenty frames and looses
   * eleven rounds four frames apart, and 46 seventeen five apart, with the
   * flame thrower's own sound on frames 20 and 60 (the test at 0x479D0C is for
   * 14 and 46).
   *
   * **Both are on the hand guns' first-hit rule** (`burst` above,
   * `weapons/fire/hit-by-projectile.md`): the byte map 0x478B18 gives kind
   * 0x2C case 3 and kind 0x2D case 4, both `mov edi,5`. So the first round a
   * body takes from 45 is 40, the next four are absorbed and the rest pay 8 —
   * 88 when all eleven land; from 46 it is 20, then four absorbed, then 4 —
   * 68 for seventeen.
   */
  45: { id: 432, kind: 44, speed: 300, life: 1000, damage: 1024, blast: 0, burst: 5, cadence: { every: 4, first: 20, last: 60, noise: [], kick: 0, turns: machineGunTurns(MOUNT_TURN) } },
  46: { id: 433, kind: 45, speed: 150, life: 20, damage: 512, blast: 0, burst: 5, cadence: { every: 5, first: 20, last: 100, noise: [20, 60], kick: 0, turns: flameTurns(MOUNT_TURN) } },
  /** 17 MEDIC DART — damage 0 ("it heals, so it must not hurt") and the heal
   * arm's own cap of forty points (`heal` above). Its life of 30 does not end
   * it: past it, gravity starts (lib/game/dart.ts). */
  17: { id: 424, kind: 36, speed: 300, life: 30, damage: 0, blast: 0, heal: 0x1400 },
  /** 18 TRANQUILLISER DART — the rifle round's row (20 points, 30 frames) on
   * kind 0x36, whose hit also sets the FREEZE bit (`FREEZING_ROUNDS`,
   * lib/game/freeze.ts; `weapons/medic.md` § 18 TRANQUILLISER DART). A dart
   * like 17, flown by lib/game/dart.ts. */
  18: { id: 442, kind: 54, speed: 300, life: 30, damage: 2560, blast: 0 }
}

/** What this skill throws, or null for everything that is not a gun. */
export const projectileOf = (skill: number | null): Projectile | null =>
  skill === null ? null : (GUNS[skill] ?? null)

/** Whether this skill is a gun at all — what the aim mode and the fire key
 * both ask. */
export const isGun = (skill: number | null): boolean => projectileOf(skill) !== null

/** The engine counts 128ths of a point; nothing ever makes a fractional one
 * (lib/game/health.ts), so a row's figure comes out whole. */
export const DAMAGE_UNIT = 128

/** What this weapon's projectile takes off on a clean hit, in POINTS. */
export const damageOf = (skill: number | null): number =>
  Math.round((projectileOf(skill)?.damage ?? 0) / DAMAGE_UNIT)

/** How many rounds ONE press looses: a fan's pellets, a burst's frames, or
 * the one round of every other gun. */
export const roundsOf = (row: Projectile): number => {
  if (row.pellets) return row.pellets
  const cadence = row.cadence
  if (!cadence) return 1
  let rounds = 0
  for (let frame = 0; frame <= cadence.last; frame++) if (firesOn(cadence, frame)) rounds++
  return rounds
}

/** A bullet in flight. Position is game space (Y-down); velocity is units a
 * SECOND, like every other speed in the remake. */
export interface Shot {
  /** What names it outside the engine — the tween holds a bullet's last two
   * places by this, and a list that splices must not shift one into another
   * (three/tween.ts). Handed out by `createBullets`. */
  id: number
  skill: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Where it was sent, a unit vector: the pitch and bearing it was launched
   * on, `[proj+0x90]` and `[proj+0x94]`, which nothing writes on a round again
   * (0x432382, 0x432388). Its velocity leaves this line when it falls, skims or
   * is shoved, and the knock it gives a pig does not (0x478AA1). */
  line: Point
  /** Frames since it left, against `life`: `[proj+0xA4]` at each of the exe's
   * frame ends, and the part of the frame under way between them
   * (lib/game/roundFlight.ts, `flyFrames`). */
  age: number
  life: number
  /** The pig that fired it — set beside `id` by `createBullets.fire`, so a
   * kill can be tallied against its attacker (lib/game/events.ts, `killed`).
   * A spec-built shot has none. */
  owner?: number
  /** Its sink, once water has put it out — null before (lib/game/waterSink.ts). */
  sink: Sink | null
}

/**
 * The speed a gun's round leaves at, in exe units a frame.
 *
 * The exe scales the speed by the power charge (`row.speed * charge >> 12`),
 * and a gun's charge is not the 1 its press writes: the fire routine's arm
 * for every gun hands `Pig::Fire` a full 0xFFF (0x493eec,
 * `weapons/fire/gauge.md` § 2), and so does the SUPER GRENADE's fan
 * (0x432F59, lib/game/bulletFan.ts) — the only other way a gun's round is
 * made. Through the constructor's shift that is one short of the row: a 300
 * row flies at 299 a frame, the 150 rows at 149 (`launchSpeed`, 0x432159).
 */
export const shotSpeed = (kind: Projectile): number => launchSpeed(kind.speed, GAUGE_FULL)

/**
 * Fire one.
 *
 * `from` is where it is born: beside the hand, BONE 5 and the x and y of the weapon's
 * row of the table at 0x4d0ee0 (lib/game/bullets.ts, `birthOffset`), or the tip of a
 * mount's barrel, so the caller hands it in. `heading` is the pig's — or, for a
 * mount's gun, its barrel's (lib/game/barrel.ts, `barrelBearing`) — `aim` the
 * angle in the engine's 4096-to-the-turn units, positive UP: the sights', or
 * the mount's barrel's.
 *
 * It leaves at `shotSpeed`.
 */
export function fireShot(
  skill: number,
  from: { x: number; y: number; z: number },
  heading: number,
  aim: number
): Shot | null {
  const kind = projectileOf(skill)
  if (!kind) return null
  const pitch = (aim / AIM_UNITS) * 2 * Math.PI
  const speed = fromExeSpeed(shotSpeed(kind))
  // Forward is (sin h, cos h), the same as every step a pig takes
  // (lib/game/movement.ts), and UP is a SMALLER y.
  const flat = Math.cos(pitch)
  const line = { x: Math.sin(heading) * flat, y: -Math.sin(pitch), z: Math.cos(heading) * flat }
  return {
    id: 0,
    skill,
    x: from.x,
    y: from.y,
    z: from.z,
    vx: line.x * speed,
    vy: line.y * speed,
    vz: line.z * speed,
    line,
    age: 0,
    life: kind.life,
    sink: null
  }
}

/**
 * A stretch of flight at the velocity it has. What changes that velocity at a
 * frame's end, and what ends it there, is lib/game/roundFlight.ts.
 */
export function advanceShot(shot: Shot, delta: number): void {
  shot.x += shot.vx * delta
  shot.y += shot.vy * delta
  shot.z += shot.vz * delta
  shot.age += delta / FRAME_SECONDS
}

/**
 * How big a bullet is DRAWN, in model units.
 *
 * A projectile is not a streak in the original — it is an object with a real
 * body, and the body factory sizes it off the projectile's own kind
 * (0x4a8ed5, the arm the jump table at 0x4a90cc gives body type 0x135D): kind
 * 12 gets 100, kind 40 gets 32, and every other kind 35
 * (weapons/fire/collider-by-kind.md) —
 * so **35 for every gun but the pistol**, whose kind is 12 and which gets a
 * hundred. The same routine hands a pickup 128 and a pig-sized body 1024, and
 * a crate really is about a eighth of the size of a pig, so this is a RADIUS
 * in model units and a bullet is seventy across. Small, and meant to be: the
 * shot camera flies along behind it (`weapons/fire.md`).
 */
export function bulletSize(kind: Projectile): number {
  if (kind.kind === 12) return 100
  return kind.kind === 40 ? 32 : 35
}

/** How far a round flies straight, before it starts to fall, in world units:
 * the speed it leaves at (`shotSpeed`) and the life multiplied, which is the
 * only place a range exists. */
export const rangeOf = (kind: Projectile): number =>
  fromExeSpeed(shotSpeed(kind)) * kind.life * FRAME_SECONDS
