// What a gun throws.
//
// The original has ONE projectile class (vtable 0x4bc468, body type 0x135D,
// 208 bytes) and a **40-byte row per kind at 0x4c2030** drives all of it. The
// kind is `projectileId − 388`, and the id is field +0x10 of the weapon's own
// 80-byte record. `weapons/fire.md` is the read.
//
// Two of its numbers are the whole of a gun: a SPEED, and a LIFETIME in
// FRAMES. Range is not stored anywhere — it is those two multiplied, which is
// why the sniper rifle reaches three times as far as the rifle on the same
// speed.
//
// Pure, like the rest of lib/game. Game space, Y-down.

import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { AIM_UNITS } from './aim'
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
   * How many frames it lives, out of the switch at 0x4320d5. The update
   * counts `[proj+0xA4]` up once a frame and expires it at this
   * (0x436358) — so this times the speed IS the range, and nothing stores a
   * range as such.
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
   * arm inside `Pig::HitByProjectile` (0x4787D6): `min(max − health, 0x1400)`
   * through `Pig::Heal`, so it is clamped to the DEFICIT and never past forty
   * points. The 0x1400 is the arm's own literal, not a row field, and it
   * rides here because the row is where every other verdict about a bullet
   * lives. The kind passes the function's filter and takes NO knock — the
   * fire.md read files it as "MEDICINE DART (heals, no throw)". In 128ths.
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
}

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
  8: { id: 402, kind: 14, speed: 300, life: 30, damage: 1920, blast: 0, cadence: { every: 10, first: 0, last: 20, noise: [] } },
  /** 9 MACHINE GUN — a twenty-frame wind-up and then ELEVEN rounds, four
   * frames apart (20, 24 .. 60: set-up arm 0x479C09, firing arm 0x479CC7),
   * on the shotguns' first-hit rule: kind 0x10 has `edi` 5 (byte map
   * 0x478B18), so the first round a body takes is 20, the next four are
   * absorbed and the rest pay 4 — 44 when all eleven land
   * (`weapons/fire/burst.md`). */
  9: { id: 404, kind: 16, speed: 300, life: 25, damage: 512, blast: 0, burst: 5, cadence: { every: 4, first: 20, last: 60, noise: [] } },
  /** 10 HEAVY M-GUN — the machine gun's cadence (set-up arm 0x479C09 is 9's
   * and 10's both), so the same wind-up and ELEVEN rounds; kind 0x11 has
   * `edi` 5 (byte map 0x478B18), so the first round a body takes is 40, the
   * next four are absorbed and the rest pay 8 — 88 when all eleven land
   * (`weapons/fire/burst.md`). */
  10: { id: 405, kind: 17, speed: 300, life: 25, damage: 1024, blast: 0, burst: 5, cadence: { every: 4, first: 20, last: 60, noise: [] } },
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
  14: { id: 411, kind: 23, speed: 150, life: 20, damage: 768, blast: 0, burst: 5, cadence: { every: 5, first: 20, last: 100, noise: [20, 60] } },
  15: { id: 434, kind: 46, speed: 300, life: 1000, damage: 6400, blast: 3900 },
  /**
   * **45 HEAVY M-GUN and 46 FLAME THROWER — the PILLBOX's own two**, and they
   * are the weakest rows in the table (`weapons/emplaced.md`).
   *
   * The HMG fires the RIFLE's own bullet model, `BULL1`, at the rifle's own
   * speed, for **eight points where the rifle does twenty**. The flamethrower
   * is **four**, at half that speed. Row +0x08 is zero on both, so neither
   * throws anybody — an emplaced gun does not knock, whatever the name
   * suggests. A pillbox is a cheap position that never has to walk, not a hard
   * one, and that is worth watching for in play.
   *
   * Both kinds are past the lifetime switch's `cmp edi, 0x2a` (0x4320c2), so
   * they take its default of **a thousand frames** — the rocket's, which is
   * "until it hits something" rather than a range.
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
  45: { id: 432, kind: 44, speed: 300, life: 1000, damage: 1024, blast: 0, burst: 5, cadence: { every: 4, first: 20, last: 60, noise: [] } },
  46: { id: 433, kind: 45, speed: 150, life: 1000, damage: 512, blast: 0, burst: 5, cadence: { every: 5, first: 20, last: 100, noise: [20, 60] } },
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

/**
 * What ONE trigger pull can take off ONE body at its worst — the number a
 * brain prices a gun by (lib/game/evaluate.ts). A plain gun is its rounds;
 * a gun with the first-hit rule is `damage × max(burst, rounds)` — the
 * first hit prepays `burst` rounds and everything past them pays its own —
 * so the shotguns come out at 3 × max(5, 10) = 30, the rifle burst at
 * 15 × 3 = 45, the machine gun at 4 × max(5, 11) = 44, the heavy M-gun at
 * 8 × max(5, 11) = 88 and the flame thrower at 6 × max(5, 17) = 102.
 */
export const volleyDamageOf = (skill: number | null): number => {
  const row = projectileOf(skill)
  if (!row) return 0
  const round = damageOf(skill)
  if (!row.burst) return round * roundsOf(row)
  return round * Math.max(row.burst, roundsOf(row))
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
  /** Frames since it left, against `life`. */
  age: number
  life: number
  /** The pig that fired it — set beside `id` by `createBullets.fire`, so a
   * kill can be tallied against its attacker (lib/game/events.ts, `killed`).
   * A spec-built shot has none. */
  owner?: number
  /** The box of the mount it was fired from, which it passes out through
   * (lib/game/barrel.ts, `clearsCarrier`). A round out of a pig's own hand
   * has none. */
  carrier?: number
  /** Its sink, once water has put it out — null before (lib/game/waterSink.ts). */
  sink: Sink | null
}

/**
 * Fire one.
 *
 * `from` is the muzzle — the exe builds it off BONE 5 and the weapon's row of
 * the table at 0x4d0ee0, the same bone and the same table the bayonet's blade
 * comes out of, so the scene hands it in. `heading` is the pig's — or, for a
 * mount's gun, its barrel's (lib/game/barrel.ts, `barrelBearing`) — `aim` the
 * angle in the engine's 4096-to-the-turn units, positive UP: the sights', or
 * the mount's barrel's.
 *
 * The exe scales the speed by the power charge (`row.speed * charge >> 12`),
 * and a gun's charge is not the 1 its press writes: the fire routine's arm
 * for every gun hands `Pig::Fire` a full 0xFFF (0x493eec,
 * `weapons/fire/gauge.md` § 2). So a gun takes the row's speed — whole here,
 * where the exe's rounding leaves it one short (299 of a 300 row) —
 * senyaak/pigs-of-worldwar#359.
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
  const speed = fromExeSpeed(kind.speed)
  const flat = Math.cos(pitch) * speed
  return {
    id: 0,
    skill,
    x: from.x,
    y: from.y,
    z: from.z,
    // Forward is (sin h, cos h), the same as every step a pig takes
    // (lib/game/movement.ts), and UP is a SMALLER y.
    vx: Math.sin(heading) * flat,
    vy: -Math.sin(pitch) * speed,
    vz: Math.cos(heading) * flat,
    age: 0,
    life: kind.life,
    sink: null
  }
}

/**
 * One frame of flight.
 *
 * Straight, and that is a gap rather than a decision: the projectile is a body
 * in the world (type 0x135D) and whatever force generator the world puts on it
 * has not been read. Over the rifle's two seconds a real drop would be
 * visible, so this wants checking against play.
 */
export function advanceShot(shot: Shot, delta: number): void {
  shot.x += shot.vx * delta
  shot.y += shot.vy * delta
  shot.z += shot.vz * delta
  shot.age += delta / FRAME_SECONDS
}

/** Whether it has run out of range. */
export const spentShot = (shot: Shot): boolean => shot.age >= shot.life

/**
 * How big a bullet is DRAWN, in model units.
 *
 * A projectile is not a streak in the original — it is an object with a real
 * body, and the body factory sizes it off the projectile's own kind
 * (0x4a8ed5, the arm the jump table at 0x4a90cc gives body type 0x135D):
 *
 * ```
 * esi = [proj+0x88]                  ; the kind
 * if (kind == 0x0C) esi = 100
 * else              esi = (kind == 0x28 ? 0 : 3) + 0x20
 * ```
 *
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

/** How far a bullet reaches before it expires, in world units — the speed and
 * the life multiplied, which is the only place a range exists. */
export const rangeOf = (kind: Projectile): number =>
  fromExeSpeed(kind.speed) * kind.life * FRAME_SECONDS
