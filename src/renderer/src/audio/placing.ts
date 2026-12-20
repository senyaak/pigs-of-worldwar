// WHERE A SOUND IS: the arithmetic `Sound::Play` (0x43A9D0) does between the
// volume a call site asks for and the volume and pan the buffer is given —
// `anim/audio-events.md` § Where the sound is, and the pan setter in
// `anim/moment-sounds.md`.
//
// Pure: numbers in, numbers out. What plays the result is audio/bank.ts.
// The ambience (audio/ambience.ts) and the turn clock's tick
// (audio/clockTick.ts) are the users; the rest of the battle's sounds come here
// with #711.

/**
 * **The speech duck**: while a speech line is current — a pig's or the
 * sergeant's, `0x43BB10()` non-zero — a positive volume is cut to three
 * quarters, rounded down, and never below 1 (0x43AB2D..0x43AB5D). It is
 * taken before the falloff.
 */
export const ducked = (volume: number, speaking: boolean): number =>
  speaking && volume > 0 ? Math.max(1, Math.trunc((volume * 3) / 4)) : volume

/**
 * **The falloff**, a percentage: 100 at the listener, 62 at 10000 units, 0
 * from 16384 on. `d² × 0x4E1FA955 >> 45` (about `d² / 26843.5`) held to
 * 10000, then `(10000 − that) / 100`, both in whole numbers
 * (0x43ADA5..0x43ADDA). BigInt, because `d²` times the constant is past what a
 * double holds exactly, and the exe's own product is a 64-bit one.
 */
export function falloff(distance: number): number {
  const d = BigInt(Math.trunc(distance))
  const far = (((d * d) & 0xffff_ffffn) * 0x4e1fa955n) >> 45n
  const f = far > 10000n ? 10000n : far
  return Number((10000n - f) / 100n)
}

/** The volume handed on after the falloff: `volume × factor / 100`, rounded
 * toward zero (0x43AE0B..0x43AE2C). */
export const fallen = (volume: number, factor: number): number => Math.trunc((volume * factor) / 100)

/**
 * **The mixer's loudness**, as a gain: a volume under 10 is silent, any other
 * is `(volume − 100) × 35` hundredths of a decibel (0x43DFBE..0x43DFDA). The
 * exe takes the MASTER and the SFX levels into the volume first; here they are
 * gains of their own after it (audio/bank.ts). Only the turn clock's tick and
 * its bounce go through it yet; the rest of the effects do with #711.
 */
export const loudness = (volume: number): number => (volume < 10 ? 0 : 10 ** (((volume - 100) * 35) / 2000))

/** A turn is 4096 of the exe's angle units. */
export const TURN = 4096

/**
 * **The pan from a bearing**: `100 × sin(rel − 0x800)` off the sine half of
 * the exe's table, that is `−100 sin(rel)`, made whole by truncation
 * (0x43AE51..0x43AE86, 0x4AE390), where `rel` is the bearing to the sound
 * less the camera's yaw, in 4096ths.
 */
export const bearingPan = (rel: number): number =>
  Math.trunc(100 * Math.sin((((rel - 0x800) & 0xfff) * 2 * Math.PI) / TURN))

/**
 * **The pan into the two speakers.** The pan setter 0x43CA60 holds the pan to
 * −100..100, multiplies it by 40, and past ±3500 snaps it to ±10000
 * (0x43CA6F..0x43CAD6): DirectSound's pan, in hundredths of a decibel. In
 * DirectSound's own definition a positive pan takes that many hundredths of a
 * decibel off the LEFT channel and a negative one off the right, and ±10000 is
 * that channel silent. So the gains of the two channels, 1 the as-recorded
 * level of each.
 *
 * The sound MODE's MONO, which centres every pan (0x43CA96), is not held by
 * the remake yet (#983).
 */
export function panGains(pan: number): { left: number; right: number } {
  const held = Math.max(-100, Math.min(100, Math.trunc(pan)))
  let ds = held * 40
  if (ds < -3500) ds = -10000
  if (ds > 3500) ds = 10000
  const cut = (hundredths: number): number => (hundredths >= 10000 ? 0 : 10 ** (-hundredths / 2000))
  return { left: ds > 0 ? cut(ds) : 1, right: ds < 0 ? cut(-ds) : 1 }
}
