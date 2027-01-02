// CAMERA MODE 2 AFTER A BLAST: the view that holds where it stood when a pig
// blew itself up or used SHOCKWAVE, and follows the pig the blast throws.
//
// Read whole in `weapons/fire/follow-camera.md` (the disasm repo): the handler
// 0x4A1320..0x4A19DA, the picker 0x4A0250, the re-pick test 0x4A0320, the
// elevation probe 0x4A0030, `SetMode`'s mode-2 arm 0x49F8F3, the hand slots
// 0x49F3B0 and 0x49F430 and the sights input's mode-2 arm 0x49647C. What the
// player sees (§ What the player sees):
//
// - the view does not cut or pull back: it stays where it was;
// - a thrown pig: the camera takes the one whose last step off the ground was the
//   longest (lib/game/lastMoves.ts), either
//   side, swings its view onto it a sixth of the remaining turn a frame and
//   keeps it centred, never more than 67.5° down; it does not move while the
//   pig is within 7000 on the flat, past that it glides a ninth of the extra a
//   frame; more than 3072 above or below, it rises or sinks a ninth of the
//   extra a frame; ground within 4000 of the pig on the camera's side that
//   would block the view makes it climb round the pig a sixth of the way a
//   frame; it is never lower than 768 above the ground;
// - it moves on when the followed pig is gone, or has slowed almost to a stop
//   no sooner than three seconds after the blast, to the fastest flyer, or
//   freezes where it is; a pig walking home from past the map's edge is
//   followed in preference to any thrown pig;
// - holding the aim-view key turns the view left and right and tilts it
//   between level and 67.5° down, 0x40 a frame per arrow; while it is held
//   the camera follows nothing; 1.5 s after release it resumes.
//
// 56 SHOCKWAVE leaves its pig standing, and that pig is the view's subject for
// as long as it is up (`weapons/fire/shockwave-camera.md`, 0x4A1459): with
// nobody else followed the turning takes it (0x4A1668..0x4A1682), so the camera
// stays on it from the start and comes back to it instead of freezing. Its
// opening always raises the turning latch (`BURST_SLOTS`), before anybody
// thrown can be picked; a flyer is taken only at a three-second look.
//
// **The exe's defect is built as it has it** (§ A defect of the exe,
// docs/facts/exe-fixes.md): the test that starts the turning (0x4A184B..
// 0x4A1871) reads two stack slots only the approach's call writes (0x4A1578),
// and only on frames the approach moves the camera, and it skips the 0xFFF
// wrap. The remake keeps what the last moving frame wrote (`leftover`). What the
// slots hold when the view opens is the opener's to say: after SHOCKWAVE what
// its burst left there, after SUICIDE and a strike's bomb 0, the reading
// `[pig+0x80]` takes in lib/game/walkMemory.ts.
//
// The exe's arithmetic, as lib/game/targetView.ts carries it: positions are
// signed words, every float back to an integer is truncated, angles are
// 4096ths off the exe's tables. Its frame is the press view's: x and z the
// game's ground plane, **y HEIGHT, up-positive**; the yaw the exe's, forward
// `(cos a, sin a)`; the pitch the angle above level in 4096ths, so
// `(pitch + 0x400) & 0xFFF` is 0x400 level and 0 straight down. Stepped one
// exe frame per call. Pure: numbers in, numbers out.

import { heldOffGround, probeElevation, wholeSpot } from './cameraProbe'
import type { ProbeMemo } from './cameraProbe'
import type { Pig } from './game'
import type { GroundAt, Spot } from './pressCamera'
import type { StickBytes } from './stick'
import { along, bearingPitch, ftol, swing, turn, word } from './targetView'
import type { Pad } from './targetView'

/** The flat distance the follow keeps to the pig: the approach glides only
 * past it (`sub eax, 0x1B58`, 0x4A1538). */
export const FOLLOW_FLAT = 7000
/** …and the height: past 0xC00 = 3072 above or below it rises or sinks
 * (0x4A15C3). */
export const FOLLOW_HEIGHT = 0xc00
/** The approach's share of the extra, the double at 0x4BD6B0 (0x4A154D,
 * 0x4A15F0)… */
export const GLIDE_SHARE = 0.111111
/** …and the one a camera above the pig sinks by, 0x4BD6B8 (0x4A15DD). */
export const SINK_SHARE = -0.111111
/** The turning's share, 0x4BD6C0 (0x4A17DB, 0x4A17F9, 0x4A1916)… */
export const TURN_SHARE = 0.166667
/** …and its negative, 0x4BD6A8 (0x4A1791, 0x4A1805). */
export const TURN_BACK = -0.166667
/** The steepest look down, `(pitch + 0x400) & 0xFFF` = 0x100: 67.5° (0x4A1828)… */
export const STEEPEST = 0x100
/** …and the pitch a steeper look is set to (0x4A1830). */
export const STEEPEST_PITCH = 0xd00
/** The turning latch goes up on a yaw more than 300 off the leftover
 * (0x4A1856)… */
export const LATCH_YAW = 300
/** …or a pitch more than 150 off it (0x4A186C). */
export const LATCH_PITCH = 150

/** The two stack slots the turning latch reads, `[esp+0x18]` and
 * `[esp+0x1C]`. */
export interface LatchSlots {
  yaw: number
  pitch: number
}
/** The slots with nothing in them. */
export const EMPTY_SLOTS: LatchSlots = { yaw: 0, pitch: 0 }
/** …and as SHOCKWAVE's burst leaves them (`weapons/fire/follow-camera.md`
 * § A defect of the exe): its effect's constructor puts a code address in the
 * pitch's (0x487CA8) and a stack address in the yaw's (0x487CAD), and nothing
 * writes either again before the opening's test. Both are far past
 * `LATCH_YAW` and `LATCH_PITCH` off any angle, so the latch goes up whatever
 * the look is. The stack address is the machine's; the code address stands for
 * it. */
export const BURST_SLOTS: LatchSlots = { yaw: 0x4bb92a, pitch: 0x4bb92a }
/** …and as a round's hit does (`weapons/fire/hit-camera.md` § Mode 2: the burst
 * guns): the sound of the impact, played just before (0x478939), leaves a code
 * address in the yaw's slot and nought in the pitch's (0x43AEEB), so the latch
 * goes up at once here too. */
export const HIT_SLOTS: LatchSlots = { yaw: 0x43aef0, pitch: 0 }
/** …and as a MADNESS canister's pop does, its own sound the last call that goes so
 * deep (0x432D07, 0x43AEEB; `weapons/madness-camera.md` § The opening pass). At
 * its sinking they hold what the splash's effect left (0x487CA0..0x487CAD), as far
 * off any look, so one pair serves both. */
export const POP_SLOTS: LatchSlots = { yaw: 0x43aef0, pitch: 0 }
/** The hand lets go 150 hundredths after its last frame (0x4A163B). */
export const HAND_BACK = 150
/** A slow pig is let go only past 300 hundredths since the follow last
 * (re)started (0x4A0360)… */
export const REPICK_AFTER = 300
/** …and slow is under 50 a frame (0x4A034C). */
export const SLOW = 50
/** An arrow turns or tilts 0x40 a frame (0x496482, 0x49648F, 0x4964A6,
 * 0x4964B3). */
export const HAND_STEP = 0x40
/** Row 2's distance, 7500 (0x4D9534), plus the suicide's `[cam+0x7A]`, which
 * `0x49F6D0(0xFA0)` stamps to 4000 − 7500 (0x47CC77): the probe reaches 4000
 * (0x4A0079). */
export const SUICIDE_REACH = 0xfa0
/** Row 2's distance alone, 7500 (0x4D9534): `[cam+0x7A]` is 0 when
 * `SetSubject` hands the camera a new subject (0x49ECD6, 0x49ED5C) and only
 * the suicide's `0x49F6D0` sets it for mode 2 — so a marker handed over
 * before `SetMode(2, 0)` (0x434212, 0x435878) leaves the probe 7500, and so
 * does SHOCKWAVE, which hands nothing over: the acting pig has been the
 * subject since the turn opened
 * (`weapons/fire/shockwave-camera.md` § The probe reaches 7500, not 4000). */
export const ROW_REACH = 7500

/** What the camera was handed as its subject (`[cam+0x54]`). Only a pig is
 * kept: `[S+0x38]` 0x1357 (0x4A1452). */
export enum SubjectKind {
  Pig = 'pig',
  /** Anything else — the suicide's blast effect (0x47CC4D). */
  Thing = 'thing'
}

export type BlastSubject = { kind: SubjectKind.Pig; pig: Pig['id'] } | { kind: SubjectKind.Thing }

/** One pig as the picker and the follow read it, this frame, in the pig
 * list's order (`[0x51EE18]`, next `[pig+0x168]`). */
export interface BlastPig {
  id: Pig['id']
  /** Its body's position, height up (`[[pig+0x18]+4]`). */
  at: Spot
  /** On the physics' awake list with the moving class (`[body+0x46]` 0x2000,
   * `[body+0x84]`, 0x4A029F). */
  awake: boolean
  /** The square of how far its body moved in its last step awake (`[body+0x88]`,
   * 0x4A02B2; lib/game/lastMoves.ts). */
  moved: number
  /** How fast its body moves, a frame, truncated (0x4A9F60). */
  speed: number
  /** Off the map: state 8 (0x4A02BD, 0x4A033A). */
  gone: boolean
  /** Walking home from past the edge: state 2 (0x4A02DC). */
  walkingHome: boolean
}

/** Mode 2's camera. */
export interface BlastView extends ProbeMemo {
  /** Where it stands, whole units. */
  camera: Spot
  /** Its yaw and pitch, 4096ths (`[cam+0x8C]`, `[cam+0x88]`). */
  yaw: number
  pitch: number
  /** `[cam+0x54]`. */
  subject: BlastSubject | null
  /** The pig followed, `[cam+0xB0]`. */
  followed: Pig['id'] | null
  /** The entry latch, `[cam+0x9E]`. */
  entered: boolean
  /** Turning onto the pig, `[cam+0x5C]`. */
  turning: boolean
  /** Held by hand, `[cam+0x9C]`, and when the hand last turned it,
   * `[cam+0x98]`. */
  held: boolean
  heldAt: number
  /** When the follow last (re)started, `[0x537F94]`. */
  since: number
  /** The battle clock, hundredths (`[0x520878]`). */
  clock: number
  /** What the approach's last moving frame wrote in the latch's two slots, or
   * what they held when the view opened (the defect). */
  leftover: LatchSlots
  /** The probe's reach: row 2's 7500 plus `[cam+0x7A]`. */
  reach: number
}

/** A pig of the list by id; one missing is a state that should not happen —
 * every pig stays on the list, `gone` or not. */
const pigOf = (pigs: readonly BlastPig[], id: Pig['id']): BlastPig | undefined => {
  const pig = pigs.find((one) => one.id === id)
  if (pig === undefined) console.warn(`blastView: pig ${id} is not on the list`)
  return pig
}

/**
 * The picker 0x4A0250: forget the pig, then take the awake pig whose body
 * moved furthest in the last step, of either side and not gone — strictly
 * more than the best so far, from 0, so the first of equals; a pig not awake
 * and walking home wins over them all, the last such on the list
 * (0x4A0258..0x4A0307).
 */
export function pickPig(view: BlastView, pigs: readonly BlastPig[]): void {
  view.followed = null
  let best = 0
  let home: Pig['id'] | null = null
  for (const pig of pigs) {
    if (pig.awake) {
      const moved = ftol(pig.moved)
      if (!pig.gone && moved > best) {
        view.followed = pig.id
        best = moved
      }
    } else if (pig.walkingHome) home = pig.id
  }
  if (home !== null) view.followed = home
}

/**
 * The re-pick test 0x4A0320: yes when the pig followed is not on the list or
 * gone (0x4A0326, 0x4A033A), or slower than `SLOW` with more than
 * `REPICK_AFTER` since the follow last started — which it then restamps
 * (0x4A034C..0x4A0368).
 */
const repick = (view: BlastView, pigs: readonly BlastPig[]): boolean => {
  if (view.followed === null) return true
  const pig = pigOf(pigs, view.followed)
  if (pig === undefined || pig.gone) return true
  if (pig.speed < SLOW && view.clock - view.since > REPICK_AFTER) {
    view.since = view.clock
    return true
  }
  return false
}

/**
 * One frame of the handler 0x4A1320, in its order (§ The handler):
 *
 * 1. the entry latch, which drops a subject that is not a pig;
 * 2. the approach, when not held and a pig is followed;
 * 3. the pick, with none followed or when the re-pick test says so;
 * 4. the hand letting go after `HAND_BACK`;
 * 5. the turning latch while not turning, or the turning itself;
 * 6. the ground clearance, the probe's climb, and the write-back.
 */
export function stepBlastView(view: BlastView, pigs: readonly BlastPig[], ground: GroundAt): void {
  const p = wholeSpot(view.camera)
  let { yaw, pitch } = view
  /** The pig's position, once loaded (`[esp+0x13]`, 0x4A14FC, 0x4A1745). */
  let q: Spot | null = null
  // 1. The entry latch (0x4A13AC..0x4A145F).
  if (!view.entered) {
    if (view.subject === null) return
    view.entered = true
    // `SetSubject(0)` in mode 2 empties both and returns (0x49EC45..0x49EC53).
    if (view.subject.kind !== SubjectKind.Pig) {
      view.subject = null
      view.followed = null
    }
  }
  // 2. The approach (0x4A1464..0x4A1603).
  if (!view.held && view.followed !== null) {
    const pig = pigOf(pigs, view.followed)
    if (pig !== undefined) {
      q = wholeSpot(pig.at)
      const dx = p.x - q.x
      const dz = p.z - q.z
      const over = word(ftol(Math.sqrt(Math.abs(dx * dx + dz * dz))) - FOLLOW_FLAT)
      if (over > 0) {
        const s = ftol(over * GLIDE_SHARE)
        if (s !== 0) {
          // The only writer of the latch's two slots (0x4A1578): the defect.
          view.leftover = bearingPitch(p, q)
          const by = along(s, view.leftover.yaw)
          p.x = word(p.x + by.x)
          p.z = word(p.z + by.z)
        }
      }
      const rise = word(Math.abs(p.y - q.y) - FOLLOW_HEIGHT)
      if (rise > 0) p.y = word(p.y + ftol(rise * (p.y > q.y ? SINK_SHARE : GLIDE_SHARE)))
    }
  }
  // 3. The pick (0x4A1607..0x4A161E).
  if (view.followed === null || repick(view, pigs)) pickPig(view, pigs)
  // 4. Back from the hand (0x4A1623..0x4A1650).
  if (view.held && view.clock - view.heldAt > HAND_BACK) {
    view.held = false
    view.subject = view.followed === null ? null : { kind: SubjectKind.Pig, pig: view.followed }
  }
  if (!view.turning) {
    // 5. The turning latch (0x4A184B..0x4A1871), on the leftover slots and
    // with no wrap: the camera is not turned this frame.
    if (Math.abs(view.leftover.yaw - yaw) > LATCH_YAW || Math.abs(view.leftover.pitch - pitch) > LATCH_PITCH) {
      view.turning = true
    }
  } else {
    // 6. The turning (0x4A165E..0x4A1849). With none followed a pig subject
    // becomes the one followed, and none returns at once, writing nothing.
    if (view.followed === null) {
      if (view.subject === null || view.subject.kind !== SubjectKind.Pig) return
      view.followed = view.subject.pig
    }
    const pig = view.held ? undefined : pigOf(pigs, view.followed)
    if (pig !== undefined) {
      if (q === null) q = wholeSpot(pig.at)
      const to = bearingPitch(p, q)
      // The pitch a sixth of the gap, through the `+0x400` frame.
      pitch = turn(pitch - ftol((turn(to.pitch + 0x400) - turn(pitch + 0x400)) * TURN_BACK))
      // The yaw a sixth of the gap the short way round, wrapping at ±0x800.
      const gap = to.yaw - yaw
      if (gap !== 0) {
        const by =
          gap < 0
            ? gap < -0x800
              ? ftol((gap + 0x1000) * TURN_BACK)
              : ftol(-gap * TURN_SHARE)
            : gap > 0x800
              ? ftol((0x1000 - gap) * TURN_SHARE)
              : ftol(gap * TURN_BACK)
        yaw = turn(yaw - by)
      }
      if (turn(pitch + 0x400) < STEEPEST) pitch = STEEPEST_PITCH
      view.pitch = pitch
      view.yaw = yaw
    }
  }
  // 7. The ground (0x4A1877..0x4A18BF): inside the bounds, never under
  // `ground + 0x300`.
  p.y = heldOffGround(p, ground).y
  // 8. The probe (0x4A18C4..0x4A1940), on a turning frame with the pig
  // loaded: ground in the way climbs the camera a sixth of the gap round the
  // pig, never down.
  if (q !== null && view.turning) {
    const wanted = turn(probeElevation(view, view.reach, view.pitch, p, q, ground) + 0x400)
    const now = turn(pitch + 0x400)
    const climb = wanted < now ? ftol((now - wanted) * TURN_SHARE) : 0
    if (climb !== 0) {
      const swung = swing(p, q, yaw, -climb)
      p.x = swung.x
      p.y = swung.y
      p.z = swung.z
    }
  }
  // 9. The write-back (0x4A1945..0x4A19D0).
  view.camera = p
}

/**
 * `SetMode(2, 0)` on a camera standing at `camera` and looking `look`, with
 * `subject` just handed to it: `[cam+0x5C]` down (0x49F798), the arm — the
 * entry latch down, the follow's start stamped, a pick (0x49F8F3..0x49F908)
 * — and the tail — not held — and the handler once (0x49FDB4..0x49FDC7).
 * `SetSubject` keeps only a pig as the one followed (0x49EC38). `slots` is
 * what the turning latch's two slots hold as it opens.
 */
export function openBlastView(
  camera: Spot,
  look: { yaw: number; pitch: number },
  subject: BlastSubject,
  pigs: readonly BlastPig[],
  ground: GroundAt,
  reach: number,
  slots: LatchSlots
): BlastView {
  const view: BlastView = {
    camera: wholeSpot(camera),
    yaw: turn(look.yaw),
    pitch: turn(look.pitch),
    subject,
    followed: subject.kind === SubjectKind.Pig ? subject.pig : null,
    entered: false,
    turning: false,
    held: false,
    heldAt: 0,
    since: 0,
    clock: 0,
    leftover: { ...slots },
    memo: 0,
    reach
  }
  pickPig(view, pigs)
  stepBlastView(view, pigs, ground)
  return view
}

/** Both hand slots end the same way: held, stamped, the subject dropped
 * (0x49F40E..0x49F420, 0x49F447..0x49F45A). */
const byHand = (view: BlastView): void => {
  view.held = true
  view.heldAt = view.clock
  view.subject = null
}

/** Slot +0x1C, 0x49F3B0: tilt — `(pitch + 0x400) & 0xFFF` less `by`, held
 * within 0x100..0x400, 67.5° down to level; nothing at all for 0 (0x49F3B6). */
export function tiltByHand(view: BlastView, by: number): void {
  if (by === 0) return
  let level = turn(view.pitch + 0x400) - by
  if (level < STEEPEST) level = STEEPEST
  else if (level > 0x400) level = 0x400
  view.pitch = turn(level - 0x400)
  byHand(view)
}

/** Slot +0x20, 0x49F430: turn — the yaw less `by`, with no test for 0. */
export function turnByHand(view: BlastView, by: number): void {
  view.yaw = turn(view.yaw - by)
  byHand(view)
}

/** A stick byte halved toward zero, as 0x495690 unpacks it (0x4956A6..0x4956A9). */
const halve = (byte: number): number => Math.trunc(byte / 2)

/**
 * The sights input's mode-2 arm, 0x49647C, one frame while the aim-view key
 * is held: UP tilts by +0x40, else DOWN by −0x40; LEFT turns by −0x40, else
 * RIGHT by +0x40; with none of the four down, the stick's X halved turns and
 * its Y halved and negated tilts — and with no stick, a turn of 0 still holds
 * the view (0x4964BE..0x4964E0). `keys` is whether any of the four is down, a
 * pair that cancels included.
 */
export function lookByHand(view: BlastView, pad: Pad, keys: boolean, stick: StickBytes): void {
  if (pad.up) tiltByHand(view, HAND_STEP)
  else if (pad.down) tiltByHand(view, -HAND_STEP)
  if (pad.left) turnByHand(view, -HAND_STEP)
  else if (pad.right) turnByHand(view, HAND_STEP)
  if (keys) return
  turnByHand(view, halve(stick[0]))
  tiltByHand(view, -halve(stick[1]))
}
