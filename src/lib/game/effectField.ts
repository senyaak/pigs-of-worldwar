// Every effect running in the battle at once.
//
// `effects.ts` is one effect — its parameter row, its twelve stages, and the ring,
// cloud, burst or jet each of them builds, an entry of its own. `effectList.ts` is the
// LIST of them, in the order they were made, and the fifty slots they live in. This is
// what the battle asks of it: what has been thrown, what is still going, and the counts
// the rest of the battle waits on. It lived in
// `three/effects.ts` beside the vertex buffers, so "is anything still coming
// apart" was a question only the renderer could answer — and the aftermath, the
// map script and the turn all ask it.
//
// Nothing here draws. A renderer reads `all()` once a frame and shapes it.

import {
  AIRBURST_EFFECT,
  BAZOOKA_EFFECT,
  BLAST_EFFECT,
  BOMBLET_EFFECT,
  BREAK_EFFECT,
  DEATH_BLAST,
  FIRE_RAIN_SHELL_EFFECT,
  FISH_SPLASH_EFFECT,
  LANDING_DUST_EFFECT,
  MADNESS_GAS_EFFECT,
  FREEZE_GAS_EFFECT,
  GAS_EFFECT,
  GUIDED_EFFECT,
  HEAL_EFFECT,
  HOMING_EFFECT,
  ROCKET_EFFECT,
  JETPACK_EFFECT,
  MINE_EFFECT,
  MORTAR_EFFECT,
  SHELL_EFFECT,
  SHOCK_SHELL_EFFECT,
  SPLASH_EFFECT,
  STREAMERS_EFFECT,
  SUB_SHELL_EFFECT,
  THOUSAND_LBS_EFFECT,
  TNT_EFFECT,
  WET_DEATH_BLAST,
  advanceEffect,
  beginEffect,
  chimneyEffect,
  darkEffect,
  hangingEffect,
  hitEffectOf,
  hoofEffect,
  litEffect,
  makeInert,
  markerEffect,
  markerRingEffect,
  muzzleEffect,
  numberEffect,
  puffEffect,
  rowRoom,
  sprayEffect,
  streamerEffect,
  waitedOn
} from './effects'
import type { Berth, Effect, HitEffect } from './effects'
import { createEffectList } from './effectList'
import { CHIMNEY_ROOM } from './chimneySmoke'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'
import { roundPuffOf } from './roundPuff'
import { SPRAY_ROOM } from './skipSpray'
import { NO_PIGS_SKIN, NUMBER_ROOM, beginNumber } from './damage'
import type { NumberStyle } from './damage'
import { DARK_MOTES } from './darkPuff'
import { GasCloud } from './gasCloud'
import { GAS_ROOM } from './gasPuffs'
import { throwHoofPuff } from './hoofPuff'
import type { HoofSurface } from './hoofPuff'
import type { HungArt, HungEffect, Seat } from './hungEffect'
import { beginHurtPuff, puffRoom } from './hurtPuff'
import type { PuffId } from './hurtPuff'
import { FLASH_ROOM, SPARK_MOTES, throwFlash, throwSpark } from './litDrum'
import type { Spark } from './litDrum'
import { MUZZLE_ROOM, muzzleDirection, muzzleSpot } from './muzzleFlash'
import type { Muzzle, MuzzleId } from './muzzleFlash'
import { STREAMER_SLOTS, streamerCount } from './streamers'
import { MARKER_RINGS, RING_PUFFS } from './targetMarker'
import type { ProjectileKind } from './waterContact'

export interface EffectField {
  /** Something took a hand-to-hand hit here (game space, Y-down). */
  hit(skill: number, at: Point): void
  /** …and something came APART here — a dummy knocked down, and by the look
   * of the exe's handler anything else that breaks. A different effect
   * entirely from a hit: smoke, and not a ring in it. */
  broke(at: Point): void
  /**
   * …and something EXPLODED here, under the effect id its own row names.
   *
   * A GRENADE's 0x54 shares row 0 with a breaking crate, and that is the exe's
   * own doing: both ids land on the same init arm. A MINE's 0x4c does not — it
   * reads row 14, which is one dim fireball, a slowing ring and eighteen puffs
   * thrown straight up (lib/game/effects.ts), and a BAZOOKA's 0x53 reads row 1,
   * a near-black cloud and five jets of grey smoke, and both TNTs' 0x59 reads
   * row 15, a dim cloud under three rising rings, and the GUIDED and HOMING
   * MISSILES' 0x48 and 0x49 read row 16, seven grey smoke jets trailing rust and two bursts,
   * and the 15 ROCKET's 0x4B reads row 13, three orange rings and three small bursts,
   * and the JETPACK's 0x52 reads the bazooka's row 1, and the MORTAR's 0x58 and
   * the AIRBURSTS' 0x5A read row 3, grey puffs and no fireball, and their
   * sub-shells' 0x4A the bomblet's row 6, and a dying pig's, 51 SUICIDE's and
   * 56 SHOCKWAVE's 0x56 reads row 7, two clouds and no ring, and a drowned one's 0x5B
   * row 8. Anything else falls back to the grenade's.
   */
  blast(at: Point, effect: number): void
  /** A flying pig's hard landing raises its ring (lib/game/landing.ts). */
  landingDust(at: Point): void
  /** …and a leaping fish falling back its 0x1F, the same ring
   * (lib/game/fishLeap.ts). */
  fishSplash(at: Point): void
  /**
   * …and a GAS canister let a little cloud go here — effect 0x5E, a green ball
   * that stays where it was made, the freeze's cyan 0x5D or the madness's red
   * 0x5F (lib/game/gasPuffs.ts). The plume is a chain of these along the
   * canister's path.
   *
   * `reached` is whether anything stands behind the canister in the exe's object
   * list: its own trail, an earlier cloud, whatever else was made after it
   * (lib/game/projectileEffects.ts, `behind`). Then the walk that updates the
   * canister goes on to the newborn, which takes its first step at once
   * (0x4A896B, `effects/child-first-update.md` § The two cases); otherwise it
   * waits for the next `update` (`effects/gas-cloud.md` § Its first picture).
   */
  gas(at: Point, cloud: GasCloud, reached: boolean): void
  /** …and something went into WATER here. Effect 0x0E, row 2: three bright
   * rings and a white cloud. Pass the WATER LINE, not where the thing is — the
   * engine's own arm snaps its y to the surface. */
  splash(at: Point): void
  /** …and a projectile SKIPPED off it here: effect 0x0D, twenty grey droplets that are
   * gone in five frames (lib/game/skipSpray.ts). At the contact itself, its y left alone.
   * Stepped in the step that made it, and waited on by nobody. */
  spray(at: Point): void
  /** …and a PROJECTILE of this kind ended here, not in the water: a gun's round or a
   * dart leaves its puff, effect 0x3F or 0x40, and anything else nothing
   * (lib/game/roundPuff.ts). */
  roundOver(projectile: ProjectileKind, at: Point): void
  /** …and a body BURNED in the swamp here: effect 0x03, three to seven grey
   * streamers thrown out of it (lib/game/streamers.ts). Their launches are
   * rolled now, off the battle's stream, as the exe rolls them in the death's
   * own dispatcher. */
  streamers(at: Point): void
  /** …and a broken building or a wrecked hull — a downed ambient airship's
   * too — threw ONE streamer here, effect 0x02 on its own (0x440039,
   * 0x49ACFD): its launch rolled now, off the battle's stream, as the child's
   * Init rolls it (0x4882C1..0x4882EC). */
  streamer(at: Point): void
  /**
   * …and a HOOF came down here on this ground: one of effects 0x27..0x2D, its cloud's
   * twenty records rolled now, off the battle's stream, as Init rolls them. Stone and
   * the lava tile make an effect that shows nothing (lib/game/hoofPuff.ts).
   *
   * Made in a pig's update, or by a landing ahead of them all (0x4A8955), so it takes
   * its first step in the next `update` whatever is left of the older ones' frame, and
   * no wait counts it.
   */
  hoof(surface: HoofSurface, at: Point): void
  /** …and a pig let one of its five-particle PUFFS go here, every particle setting off
   * with `drift` a frame: its smoke, its breath, a mad one's steam (lib/game/hurtPuff.ts).
   * Stepped and waited on as a hoof's is. */
  puff(id: PuffId, at: Point, drift: Point): void
  /** …and a rider LET GO of the jetpack here, or a HIDE decoy passed a left-over on and
   * went, or a crate sent down first touched something, or a laid mine bedded in: effect 6, five dark particles
   * (lib/game/darkPuff.ts). Stepped and waited on as a hoof's puff is. */
  dark(at: Point): void
  /** …and a DRUM caught here: effect 0x13, its flash (lib/game/litDrum.ts). Stepped and
   * waited on as a hoof's puff is. */
  lit(at: Point): void
  /** …and threw a spark, effect 0x0A. `roll` draws where and which way once it has a slot;
   * with none to have, it is not called. */
  spark(roll: () => Spark): void
  /** …and a TARGET was put down here, 34 HOMING MISSILE's or an air call's: effect 5 and
   * its five rings, each one's speed and tint rolled now, off the battle's stream
   * (lib/game/targetMarker.ts). Stepped and waited on as that is too. */
  marker(at: Point): void
  /** …and a SHOT left this muzzle: its effect, 7, 8, 9 or 0x0C, standing there and lying
   * the way it says from then on (lib/game/muzzleFlash.ts). Stepped in the step that made
   * it, a burst's round's too. */
  muzzle(id: MuzzleId, muzzle: Muzzle): void
  /** …and a NUMBER floats off here, `value` points taken or given back: effect 0x35, which
   * the pool keeps, in the colour of `skin` or of no pig's (lib/game/damage.ts). Stepped as
   * a marker is. */
  number(at: Point, value: number, style: NumberStyle, skin?: number): void
  /** …and a CHIMNEY starts to smoke here, in a wind of heading `wind`: effect 0x3B, which the
   * pool keeps and which goes on until whoever has it (lib/game/chimneys.ts) says it is
   * `finished`. Null when there is no slot to have. */
  chimney(at: Point, wind: number): Effect | null
  /**
   * …and this HANGS on a projectile from here on, standing at `seat`: the entry's own
   * record, for whoever knows the projectile to move, to step and to finish
   * (lib/game/projectileEffects.ts). `art` builds it, rolls and all, once it has a slot
   * and has asked for `room` particles; null, and nothing built, when there is no slot to
   * have. No wait counts it.
   */
  hang(room: ParticleArray['room'], art: (berth: Berth) => HungArt, seat: Seat): HungEffect | null
  /** Owe everything in the list this step's frame: what is made from here to the
   * `walk` is first stepped in the next step, as what a projectile's burst raises is. */
  owe(delta: number): void
  /** …and step them. */
  walk(): void
  /** Both at once, for a caller that has nothing between them. */
  update(delta: number): void
  /** Every entry, in the order they were made: the parents, which draw nothing of
   * their own, and each thing their stages built — what a renderer draws. */
  all(): readonly Effect[]
  /** How many rings are alive — what a spec can see of an effect, since its
   * pixels are a colour on a transparent quad. */
  rings(): number
  /** …and how many puffs of smoke. */
  smoke(): number
  /** …and how many sprites the fireballs have up. */
  fire(): number
  /**
   * Whether ANY effect still has something to show, or to let go (`waitedOn`).
   *
   * Not the same as "there is smoke on screen": row 0's bursts do not fire
   * until its second and third frames, so a count of puffs is zero for the
   * first tenth of a second and reads as finished before it has begun.
   * Whatever waits for a thing to come apart has to wait on THIS.
   */
  busy(): boolean
  /** Drop the lot for a warp, all but what hangs on a projectile, which is still where
   * it was (lib/game/battle.ts, `warp`) or lets go of it in the next step, and what
   * a chimney smokes, which it would never start again. */
  clear(): void
}

/** The blasts with a row of their own, by the effect id that reads it. */
const BLASTS: readonly HitEffect[] = [
  MINE_EFFECT,
  HEAL_EFFECT,
  BOMBLET_EFFECT,
  SUB_SHELL_EFFECT,
  MORTAR_EFFECT,
  AIRBURST_EFFECT,
  BAZOOKA_EFFECT,
  TNT_EFFECT,
  GUIDED_EFFECT,
  HOMING_EFFECT,
  ROCKET_EFFECT,
  JETPACK_EFFECT,
  SHELL_EFFECT,
  SHOCK_SHELL_EFFECT,
  THOUSAND_LBS_EFFECT,
  FIRE_RAIN_SHELL_EFFECT,
  DEATH_BLAST,
  WET_DEATH_BLAST
]

/** Each gas's cloud, by the effect id its stream spawns (lib/game/gasCloud.ts). */
const GAS_EFFECTS: Record<GasCloud, HitEffect> = {
  [GasCloud.Freeze]: FREEZE_GAS_EFFECT,
  [GasCloud.Poison]: GAS_EFFECT,
  [GasCloud.Madness]: MADNESS_GAS_EFFECT
}

/** `night`: whether the map is a night one, where a hoof's puff is not filled
 * (lib/game/sky.ts, `nightFor`). */
export function createEffectField(random: Random = Math.random, night = false): EffectField {
  const list = createEffectList(random)
  const { make } = list
  const begin = (effect: HitEffect, at: Point): Effect | null =>
    make(effect.gas === undefined ? rowRoom(effect) : GAS_ROOM, (berth) => beginEffect(effect, at, berth))
  const streamer = (at: Point): void => void make(STREAMER_SLOTS, (berth) => streamerEffect(at, berth, random))

  return {
    hit(skill, at) {
      const effect = hitEffectOf(skill)
      if (!effect) return
      begin(effect, at)
    },
    broke: (at) => void begin(BREAK_EFFECT, at),
    // …the MEDICINE BALL's 0x60 reads row 4 — the slow blue ring and motes
    // of a heal — a BOMBLET's 0x47 row 6, the dry crack, the BAZOOKA's 0x53
    // and the BIG_GUN shells' 0x4D, 0x4E, 0x50 and 0x51 row 1, the black cloud and
    // its five smoke jets, and the TNTs' 0x59 row 15,
    // three rings stacked over a dim cloud, and the missiles' 0x48 and 0x49 row
    // 16, a fan of seven smoke jets trailing rust, the mortar's 0x58 and the airbursts'
    // 0x5A row 3, grey puffs alone, and their sub-shells' 0x4A row 6, the
    // bomblet's crack, and a death's 0x56 and 0x5B rows 7 and 8. Everything else (the
    // cluster's and the super grenade's own 0x46 included — it reads row 0
    // too, slot 46 → arm 0x488F80, `effects/parameters.md` § Which ids read
    // which row) falls to the grenade's picture (lib/game/effects.ts).
    blast: (at, effect) =>
      void begin(BLASTS.find((one) => one.id === effect) ?? BLAST_EFFECT, at),
    landingDust: (at) => void begin(LANDING_DUST_EFFECT, at),
    fishSplash: (at) => void begin(FISH_SPLASH_EFFECT, at),
    gas(at, cloud, reached) {
      const born = begin(GAS_EFFECTS[cloud], at)
      // A cloud of gas has no stages, and so makes nothing.
      if (reached && born !== null) advanceEffect(born, random, make)
    },
    splash: (at) => void begin(SPLASH_EFFECT, at),
    spray: (at) => void make(SPRAY_ROOM, (berth) => sprayEffect(at, berth, random)),
    roundOver(projectile, at) {
      const puff = roundPuffOf(projectile)
      if (puff !== null) begin(puff, at)
    },
    streamers(at) {
      const thrower = begin(STREAMERS_EFFECT, at)
      if (thrower === null || thrower.slot === null) return
      for (let left = streamerCount(random); left > 0; left--) streamer(at)
      // The Init's last act makes whoever is in its slot inert (0x48838B): itself, or with
      // as few slots open to reuse as it has children the child that was given it, so that
      // one streamer fewer is seen than there are slots (`effects/self-destroy.md`).
      const tenant = list.tenant(thrower.slot)
      if (tenant !== null) makeInert(tenant)
    },
    streamer,
    hoof: (surface, at) =>
      void make(1, (berth) => hoofEffect(throwHoofPuff(surface, at, night, random, berth.records), at, berth)),
    puff: (id, at, drift) =>
      void make(puffRoom(id), (berth) => puffEffect(beginHurtPuff(id, at, drift, berth.particles), at, berth)),
    dark: (at) => void make(DARK_MOTES, (berth) => darkEffect(at, berth)),
    lit(at) {
      make(FLASH_ROOM, (berth) => {
        throwFlash(at, berth.particles)
        return litEffect(at, berth)
      })
    },
    spark(roll) {
      make(SPARK_MOTES, (berth) => {
        const thrown = roll()
        throwSpark(thrown, berth.particles)
        return litEffect(thrown.at, berth)
      })
    },
    // The press hands the constructor whole words (0x493A84, 0x494038).
    marker(at) {
      const point = { x: Math.trunc(at.x), y: Math.trunc(at.y), z: Math.trunc(at.z) }
      if (make(MARKER_RINGS, (berth) => markerEffect(point, berth)) === null) return
      for (let n = 0; n < MARKER_RINGS; n++) make(RING_PUFFS, (berth) => markerRingEffect(point, berth, random))
    },
    muzzle(id, muzzle) {
      const at = muzzleSpot(muzzle)
      make(MUZZLE_ROOM[id], (berth) => muzzleEffect(id, at, muzzleDirection(muzzle), berth))
    },
    number: (at, value, style, skin = NO_PIGS_SKIN) =>
      void make(NUMBER_ROOM, (berth) => numberEffect(beginNumber(at, value, style, skin, berth.particles), at, berth)),
    chimney: (at, wind) => make(CHIMNEY_ROOM, (berth) => chimneyEffect(at, wind, berth)),
    hang(room, art, seat) {
      const made = make(room, (berth) =>
        hangingEffect({ art: art(berth), seat, finished: false, gone: false, due: 0 }, seat.at, berth)
      )
      return made === null ? null : made.hung
    },
    owe: (delta) => list.owe(delta),
    walk: () => list.walk(),
    update(delta) {
      list.owe(delta)
      list.walk()
    },
    all: () => list.all(),
    rings: () => list.all().reduce((n, effect) => n + effect.rings.length, 0),
    smoke: () => list.all().reduce((n, effect) => n + effect.smoke.length, 0),
    fire: () =>
      list.all().reduce(
        (n, effect) => n + effect.clouds.reduce((m, cloud) => m + cloud.blobs.length, 0),
        0
      ),
    busy: () => list.all().some(waitedOn),
    clear: () => list.clear((one) => one.hung !== null || one.chimney !== null)
  }
}
