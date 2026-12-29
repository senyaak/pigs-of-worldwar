// PHASE 002 (domain) — 34 HOMING MISSILE's targeting view in the battle: the
// view opened by taking the missile in hand, its pad, the placing press, and
// the presses in the fire ladder. Pure.
//
// Read in `weapons/targeting.md` (the weapon-in-hand handler 0x493BB0, the
// placement 0x4938C0..0x493A89, the snap 0x497B40, the pad's arm 0x49620A) and
// `weapons/fire/targeting-camera.md` (camera mode 9 and its replay), the
// disasm repo. Every number asserted says where it was read.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { AttackParts } from '../src/lib/game/attack'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GAUGE_STEP } from '../src/lib/game/gauge'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { originY } from '../src/lib/game/body'
import { createHomingAim } from '../src/lib/game/homingAim'
import type { HomingAim, TargetPose } from '../src/lib/game/homingAim'
import { SNAP_REACH, TargetPress, headingOfYaw } from '../src/lib/game/targeting'
import { HandRow, TURN_ROW, switchedRow } from '../src/lib/game/handRow'
import { BLADE_REST, THROWN_REST, openTargetView, restingCamera } from '../src/lib/game/targetView'
import type { RestingView } from '../src/lib/game/targetView'
import { STILL_STICK } from '../src/lib/game/stick'
import { NO_PAIRS, modeOf, verbOf } from '../src/lib/game/controls'
import type { Situation } from '../src/lib/game/controls'
import type { Point } from '../src/lib/game/pose'
import type { Bullets } from '../src/lib/game/bullets'
import type { Lobs } from '../src/lib/game/lobs'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { earsThat, noted } from './listening'

const HOMING = 34
const GRENADE = 24
const RIFLE = 7
/** Whose turn it is, `switchedRow`'s third argument. */
const PLAYER = false
const COMPUTER = true

/** Pigs standing at these points on flat ground at 0, all facing +x — the
 * exe's yaw 0, which is this engine's heading π/2 (`headingOfYaw`). */
const field = (...at: { x: number; z: number }[]): Pig[] => {
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, i) => `pig${i}`) }],
    spawns: at.map(({ x, z }) => ({ x, z, heading: headingOfYaw(0), pigClass: 0 }))
  })
  return game.players.flatMap((player) => player.pigs)
}

/** A view over flat ground at 0; the snap's candidates are `pigs`, and
 * nothing else stands on the field. */
const rig = (pigs: readonly Pig[]): { aim: HomingAim; events: BattleEvent[] } => {
  const events: BattleEvent[] = []
  const aim = createHomingAim({ height: () => 0, pigs: () => pigs, things: () => [] }, (event) => events.push(event))
  return { aim, events }
}

/** One exe frame of the view, with the walk keys (and the aim keys) as given. */
const frame = (aim: HomingAim, pig: Pig, walk = 0, turn = 0, keys = 0): void =>
  aim.update(FRAME_SECONDS, pig, walk, turn, keys, walk !== 0 || turn !== 0, NO_PAIRS, STILL_STICK)

const poseOf = (aim: HomingAim): TargetPose => {
  const pose = aim.pose()
  if (pose === null) throw new Error('the view is not up')
  return pose
}

/** Step the view through `frames` more frames, counting the one taking it in
 * hand runs itself (0x49FDC7), and say where the camera is. */
const after = (aim: HomingAim, pig: Pig, frames: number): TargetPose => {
  for (let k = 1; k < frames; k++) frame(aim, pig)
  return poseOf(aim)
}

test.describe('R1 the view — taking 34 in hand sends the camera up over the pig', () => {
  test('from mode 4’s thrown row it comes to rest on frame 15, about 14900 over the pig', { tag: '@nodata' }, () => {
    // exe: weapons/fire/targeting-camera.md § Where it settles — from mode 4
    // on the thrown row (3500 at column 692, look-above 0xAC) the replay
    // settles on frame 15 at 1650 back and 14903 up, and from then on nothing
    // moves while the cursor stays put (0x4A2D79).
    const [pig] = field({ x: 0, z: 0 })
    const { aim } = rig([pig])
    aim.hand(pig, HOMING, HandRow.Thrown)
    expect(aim.open()).toBe(true)
    for (let k = 1; k < 14; k++) frame(aim, pig)
    const before = { ...poseOf(aim).camera }
    frame(aim, pig)
    const rest = { ...poseOf(aim) }
    expect(rest.camera).not.toEqual(before)
    for (let k = 0; k < 20; k++) frame(aim, pig)
    expect(poseOf(aim).camera).toEqual(rest.camera)
    // exe: 0x4A0960 with row 9's 15000; the replay's 14903 over and 1650 back.
    expect(Math.abs(rest.camera.y - 14903)).toBeLessThanOrEqual(2)
    expect(Math.abs(rest.camera.x + 1650)).toBeLessThanOrEqual(2)
    expect(rest.camera.z).toBe(0)
    // exe: 0x4A2BF3 — looking down at 83–84°.
    const down = 90 - (((rest.pitch + 0x400) & 0xfff) * 360) / 4096
    expect(down).toBeGreaterThanOrEqual(83)
    expect(down).toBeLessThan(84)
    // It never swings round: the old camera's bearing, the pig's own yaw.
    expect(rest.yaw).toBe(0)
  })

  test('the walk keys do nothing until it has arrived; after, the camera slides after the cursor', { tag: '@nodata' }, () => {
    // exe: 0x49EF6A — the cursor slots return while `[cam+0x5C]` is clear;
    // 0x4A2D79 — once settled the camera closes a third of the gap to the
    // cursor a frame, flat. FORWARD is the pad's UP, along the camera's yaw
    // (0x49F130): +x here.
    const [pig] = field({ x: 0, z: 0 })
    const still = rig([pig])
    const pushed = rig([pig])
    still.aim.hand(pig, HOMING, TURN_ROW)
    pushed.aim.hand(pig, HOMING, TURN_ROW)
    for (let k = 1; k < 10; k++) {
      frame(still.aim, pig)
      frame(pushed.aim, pig, 1, 1)
    }
    expect(poseOf(pushed.aim)).toEqual(poseOf(still.aim))
    // Arrived (frame 17): now the same keys move it, and only flat.
    for (let k = 10; k < 20; k++) frame(still.aim, pig)
    const rest = { ...poseOf(still.aim) }
    for (let k = 0; k < 5; k++) frame(still.aim, pig, 1, 0)
    const moved = poseOf(still.aim)
    expect(moved.camera.x).toBeGreaterThan(rest.camera.x)
    expect(moved.camera.z).toBe(rest.camera.z)
    expect(moved.camera.y).toBe(rest.camera.y)
    expect(moved.pitch).toBe(rest.pitch)
    expect(moved.yaw).toBe(rest.yaw)
  })

  test('a weapon taken in hand opens nothing; 34 is the only one here', { tag: '@nodata' }, () => {
    // exe: 0x493BB0 — the mode-9 arm 0x493C29 is 34's and the airstrikes'.
    const [pig] = field({ x: 0, z: 0 })
    const { aim } = rig([pig])
    aim.hand(pig, RIFLE, TURN_ROW)
    expect(aim.open()).toBe(false)
    expect(aim.pose()).toBeNull()
  })
})

test.describe('#430 R1 the stick in the targeting view', () => {
  test('after it has arrived the stick moves the cursor, but not on a frame a walk key is down', { tag: '@nodata' }, () => {
    // exe: 0x49643F — `test byte [game+0x440], 0xf; jne` past the stick, a
    // pair held together included; then 3·(−Y/2) along the yaw (0x49645A..
    // 0x49646B), +x here.
    const [pig] = field({ x: 0, z: 0 })
    const pushed = rig([pig])
    const blocked = rig([pig])
    const keyed = rig([pig])
    pushed.aim.hand(pig, HOMING, TURN_ROW)
    blocked.aim.hand(pig, HOMING, TURN_ROW)
    keyed.aim.hand(pig, HOMING, TURN_ROW)
    for (let k = 1; k < 20; k++) {
      frame(pushed.aim, pig)
      frame(blocked.aim, pig)
      frame(keyed.aim, pig)
    }
    const rest = { ...poseOf(pushed.aim) }
    for (let k = 0; k < 5; k++) {
      pushed.aim.update(FRAME_SECONDS, pig, 0, 0, 0, false, NO_PAIRS, [0, -127, 0, 0])
      // FORWARD and BACK held together: the cursor goes as FORWARD alone takes
      // it (exe: 0x4962AC, 0x4962AE), and the stick is not read.
      blocked.aim.update(FRAME_SECONDS, pig, 0, 0, 0, true, { walk: true, turn: false }, [0, -127, 0, 0])
      frame(keyed.aim, pig, 1)
    }
    expect(poseOf(pushed.aim).camera.x).toBeGreaterThan(rest.camera.x)
    expect(poseOf(blocked.aim).camera.x).toBeGreaterThan(rest.camera.x)
    expect(poseOf(blocked.aim).camera).toEqual(poseOf(keyed.aim).camera)
  })
})

test.describe('#471 R1 a menu switch — the view opens from mode 4 on the row putting the old skill away left', () => {
  // exe: weapons/fire/weapon-in-hand-stamp.md § Its ten callers — opening
  // the skill menu calls 0x493BB0(0) on the skill in hand (0x492A6E), whose
  // put-away stamps mode 4's blade row (0x49F6F0 with 0: 0x493D2A, 0x493D0F)
  // for every drawn skill but 62; choosing 34 then takes it in hand from
  // there (0x49339E). With empty hands the camera is mode 4 on the last
  // stamped row, the blade's from the turn's start (0x48FB2E, 0x48FB51), and
  // never the chase (weapons/fire/empty-hand-camera.md). The battle composes
  // the row as lib/game/battle/hands.ts does: `switchedRow`, then `hand`.
  const THROWN = 19
  const SHORT_RANGE = 62

  /** Skills taken in hand one after another from the turn's start, by a
   * player or the computer; the row standing when the last was taken. */
  const rowAfter = (computer: boolean, ...skills: (number | null)[]): HandRow => {
    let row = TURN_ROW
    let was: number | null = null
    for (const now of skills) {
      row = switchedRow(was, now, computer, row)
      was = now
    }
    return row
  }

  /** Where the view stands on the frame it opens, from `row` at rest behind
   * a pig at the origin facing yaw 0 — the camera mode 9 takes over
   * (0x49F78C) and the approach's first frame (0x49FDC7). */
  const openedFrom = (pig: Pig, row: RestingView): TargetPose => {
    const subject = { x: pig.position.x, y: -originY(pig.position.y, pig.body), z: pig.position.z }
    const from = restingCamera(subject, 0, row)
    const view = openTargetView(from.camera, from.look, from.tilt, subject)
    return { camera: view.camera, yaw: view.yaw, pitch: view.pitch }
  }

  /** The view a pig opens with 34 taken after `skills`. */
  const opened = (computer: boolean, ...skills: (number | null)[]): TargetPose => {
    const [pig] = field({ x: 0, z: 0 })
    const { aim } = rig([pig])
    aim.hand(pig, HOMING, rowAfter(computer, ...skills, HOMING))
    return poseOf(aim)
  }

  const [pig] = field({ x: 0, z: 0 })

  test('a player switching from 19 GRENADE opens it from the blade row, 1500 / 800', { tag: '@nodata' }, () => {
    // exe: the put-away's default arm, 0x49F6F0(0) at 0x493D2A, writes
    // 1500 and 800 (0x49F6FE) over the thrown row 19 stamped (0x493C89).
    expect(opened(PLAYER, THROWN)).toEqual(openedFrom(pig, BLADE_REST))
    expect(opened(PLAYER, THROWN)).not.toEqual(openedFrom(pig, THROWN_REST))
  })

  test('…and from a gun, which took no camera of its own, the same', { tag: '@nodata' }, () => {
    // exe: a gun taken in hand changes nothing (0x493C9D), but it is drawn,
    // and its put-away is the same default arm (0x493D2A).
    expect(opened(PLAYER, THROWN, RIFLE)).toEqual(openedFrom(pig, BLADE_REST))
  })

  test('with empty hands, from mode 4 on the turn’s blade row', { tag: '@nodata' }, () => {
    // exe: every turn stamps the blade row and snaps to mode 4 (0x48FB2E,
    // 0x48FB51); 0x493BB0 returns at 0x493BBC with no skill in hand, and
    // none of the four calls that take mode 0 leaves it standing when the
    // pig can move (0x4661D8, 0x49766C, 0x49738F, 0x464BBD:
    // weapons/fire/empty-hand-camera.md).
    expect(opened(PLAYER)).toEqual(openedFrom(pig, BLADE_REST))
    expect(opened(COMPUTER)).toEqual(openedFrom(pig, BLADE_REST))
  })

  test('62 put away leaves the row where it stood', { tag: '@nodata' }, () => {
    // exe: 62 takes 0x493C9D in hand and 0x493D3D away — no stamp, no mode.
    // A computer pig that took 19 and then 62 keeps 19's thrown row.
    expect(opened(PLAYER, THROWN, SHORT_RANGE)).toEqual(openedFrom(pig, BLADE_REST))
    expect(opened(COMPUTER, THROWN, SHORT_RANGE)).toEqual(openedFrom(pig, THROWN_REST))
  })

  test('a computer pig puts nothing away: from 19 it opens from the thrown row', { tag: '@nodata' }, () => {
    // exe: the computer holsters the old skill itself (0x49064F, 0x490654)
    // and calls only 0x493BB0(1) for the new one (0x49067D).
    expect(opened(COMPUTER, THROWN)).toEqual(openedFrom(pig, THROWN_REST))
  })
})

test.describe('R2 place, then fire — the first press puts the target down', () => {
  /** A pig at the origin with the view arrived over it, and another pig
   * `other` away from it. The snap's candidates are the other pig alone. */
  const arrived = (other: { x: number; z: number }) => {
    const [shooter, mark] = field({ x: 0, z: 0 }, other)
    const { aim, events } = rig([mark])
    aim.hand(shooter, HOMING, TURN_ROW)
    after(aim, shooter, 20)
    return { shooter, mark, aim, events }
  }

  test('the press order: with the view up it places, then it charges', { tag: '@nodata' }, () => {
    // exe: 0x4938C9 tests the flag — up, the press places; down with a
    // target kept, the press falls to the gauge (0x493A8E).
    const { shooter, aim } = arrived({ x: 0, z: 500 })
    expect(aim.press(HOMING)).toBe(TargetPress.Place)
    expect(aim.press(RIFLE)).toBe(TargetPress.None)
    aim.place(shooter)
    expect(aim.press(HOMING)).toBe(TargetPress.Charge)
  })

  test('it snaps onto a pig within 1024, which squeals, turns the shooter and closes the view', { tag: '@nodata' }, () => {
    // exe: 0x4A0380 — the view looks at the pig it opened on, a little short
    // of it on flat ground; 0x497B40 — a pig strictly within 0x400, flat,
    // takes the target, its own position; 0x497F06 — it squeals; 0x493A47 —
    // the shooter turns to face the target; 0x493992 — the flag drops.
    const { shooter, mark, aim, events } = arrived({ x: 0, z: 500 })
    const placed = aim.place(shooter)
    if (placed === null) throw new Error('nothing placed')
    expect(placed.pig).toBe(mark)
    expect(placed.target).toEqual({ x: 0, y: 0, z: 500 })
    expect(aim.target()).toEqual({ x: 0, y: 0, z: 500 })
    // Straight along +z from the origin is the exe's yaw 0x400.
    expect(placed.facing).toBeCloseTo(headingOfYaw(0x400), 6)
    expect(aim.open()).toBe(false)
    expect(aim.pose()).toBeNull()
    expect(events).toEqual([{ kind: 'targetPlaced', at: { x: 0, y: 0, z: 500 }, pig: mark.id }])
  })

  test('with no pig in reach the target is the ground the view looks at, and nobody squeals', { tag: '@nodata' }, () => {
    // exe: 0x497B40 — nothing under `ebp` = 0x400: the point itself stands.
    const { shooter, aim, events } = arrived({ x: 0, z: SNAP_REACH + 1500 })
    const placed = aim.place(shooter)
    if (placed === null) throw new Error('nothing placed')
    expect(placed.pig).toBeNull()
    expect(placed.target.y).toBe(0)
    // …a little short of the pig, along the camera's yaw (+x).
    expect(Math.abs(placed.target.x)).toBeLessThan(SNAP_REACH)
    expect(placed.target.z).toBe(0)
    expect(events).toEqual([{ kind: 'targetPlaced', at: placed.target, pig: null }])
  })
})

test('R2 the pig the target snaps onto squeals: P_SQUEA1 at 90/120; a bare point is silent', { tag: '@nodata' }, () => {
  const played: { name: string; gain: number; rate: number }[] = []
  const ears = earsThat((ask) => void played.push(noted(ask)))
  const audio = createBattleAudio(ears)
  audio.listen({ kind: 'targetPlaced', at: { x: 0, y: 0, z: 0 }, pig: null })
  expect(played).toEqual([])
  audio.listen({ kind: 'targetPlaced', at: { x: 0, y: 0, z: 500 }, pig: 1 })
  // exe: weapons/targeting.md § The snap — Sound::Play(0x59, 90, 120) at
  // 0x497EEA..0x497F06; index 89 of Audio/sfxday.srl is P_SQUEA1.
  expect(played).toEqual([{ name: 'P_SQUEA1', gain: 0.9, rate: 1.2 }])
})

test.describe('R2 the presses in the fire ladder', () => {
  test('place, then a gauge press whose release fires at the placed point', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md — the placing press returns with no gauge
    // (0x4938C0..0x493A89); the next is the gauge's, 0x50 a frame
    // (record +0x14 is 1), and its release reaches the fire switch, whose
    // arm for 34 lets it through with the flag down (0x493EA3).
    const [shooter, mark] = field({ x: 0, z: 0 }, { x: 0, z: 500 })
    shooter.holding = HOMING
    const { aim } = rig([mark])
    aim.hand(shooter, HOMING, TURN_ROW)
    after(aim, shooter, 20)
    const fired: { charge: number; target: Point | null }[] = []
    let barks = 0
    const parts: AttackParts = {
      shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
      grenades: { parked: () => false, thrown: () => 0, live: () => 0 } as unknown as Lobs,
      swings: { begin: () => false } as unknown as Strikes,
      heals: { begin: () => false } as unknown as Heals,
      pockets: { begin: () => false },
      hides: { begin: () => false },
      sacrifice: { begin: () => false },
      firstAid: { begin: () => false },
      shockwave: { begin: () => false },
      jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
      guided: { launch: () => false, detonate: () => false, live: () => false },
      homing: {
        press: aim.press,
        place(pig) {
          const placed = aim.place(pig)
          if (placed !== null) pig.heading = placed.facing
        },
        fire(_pig, _aim, charge) {
          fired.push({ charge, target: aim.target() })
          return true
        },
        live: () => false
      },
      sights: { refuse: () => {}, angle: () => 0 } as unknown as Sights,
      anim: { playOnce: () => {} } as unknown as Anim,
      clips: [],
      bark: () => {
        barks++
      }
    }
    const attack = createAttack(parts)
    // The first press PLACES: nothing used, nothing charging, no cry.
    attack.press()
    attack.hold(true)
    expect(attack.begin(shooter, HOMING)).toBe('none')
    expect(attack.charging()).toBe(false)
    expect(barks).toBe(0)
    expect(aim.open()).toBe(false)
    expect(shooter.heading).toBeCloseTo(headingOfYaw(0x400), 6)
    attack.hold(false)
    // The second press is the gauge's: it fills while held…
    attack.press()
    attack.hold(true)
    expect(attack.begin(shooter, HOMING)).toBe('charging')
    expect(attack.charging()).toBe(true)
    for (let k = 0; k < 20; k++) attack.update(FRAME_SECONDS, shooter, HOMING)
    expect(fired).toEqual([])
    // …and the release arms the fuse, at whose end it fires with the charge
    // the gauge reached — twenty frames of 0x50, the release's own frame
    // adding nothing (ai/fire.md § 6, 0x4937B7; lib/game/gauge.ts) — at the
    // target the first press placed.
    attack.hold(false)
    for (let k = 0; k < 40 && fired.length === 0; k++) attack.update(FRAME_SECONDS, shooter, HOMING)
    expect(fired).toEqual([{ charge: 20 * GAUGE_STEP, target: { x: 0, y: 0, z: 500 } }])
    expect(barks).toBe(1)
  })

  test('while the view is up the walk keys are the steering set’s', { tag: '@nodata' }, () => {
    // exe: 0x4916DA — with the flag up the battle runs 0x495690 instead of
    // the ordinary handler: the d-pad moves the cursor, FIRE places.
    const situation: Situation = {
      ending: false,
      pregame: false,
      dropping: false,
      missing: false,
      watching: false,
      starting: false,
      selecting: false,
      inventory: false,
      locked: true,
      charging: false,
      steering: true,
      armed: false,
      looking: false,
      sighting: false,
      downBarrel: false
    }
    expect(modeOf(situation)).toBe('steering')
  })

  test('while the view is up the skill menu’s key opens nothing; once it is down it does', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The skill menu cannot open while the view is
    // up — the menu opens in the ordinary input handler alone (0x4929E3..
    // 0x492A81), which the battle skips while the view's flag is up
    // (0x4916DA → 0x495690, whose mode-9 arm tests no menu bit); placing the
    // target takes the flag down (0x493992) and the next step runs the
    // ordinary handler again.
    const [shooter, mark] = field({ x: 0, z: 0 }, { x: 0, z: 500 })
    shooter.holding = HOMING
    const { aim } = rig([mark])
    aim.hand(shooter, HOMING, TURN_ROW)
    after(aim, shooter, 20)
    const situation = (): Situation => ({
      ending: false,
      pregame: false,
      dropping: false,
      missing: false,
      watching: false,
      starting: false,
      selecting: false,
      inventory: false,
      locked: false,
      charging: false,
      // The battle's own word for it (lib/game/battle/view.ts).
      steering: aim.open(),
      armed: false,
      looking: false,
      sighting: false,
      downBarrel: false
    })
    expect(verbOf(modeOf(situation()), 'skills')).toBeNull()
    aim.place(shooter)
    expect(verbOf(modeOf(situation()), 'skills')).toBe('openInventory')
  })
})

test.describe('R3 put away — the view closes and nothing is placed', () => {
  test('put away with the view up', { tag: '@nodata' }, () => {
    // exe: 0x493CFC — the put-away arm's first act drops the flag; nothing
    // reaches 0x4938C0, so no target.
    const [pig] = field({ x: 0, z: 0 })
    const { aim, events } = rig([pig])
    aim.hand(pig, HOMING, TURN_ROW)
    after(aim, pig, 5)
    aim.putAway()
    expect(aim.open()).toBe(false)
    expect(aim.pose()).toBeNull()
    expect(aim.target()).toBeNull()
    expect(aim.press(HOMING)).toBe(TargetPress.None)
    expect(events).toEqual([])
  })

  test('…and another skill taken in its place closes it the same way', { tag: '@nodata' }, () => {
    // exe: 0x493BB0 with 1 for a skill that is not 34 leaves the flag down
    // (lib/game/targeting.ts, `takeInHand`).
    const [pig] = field({ x: 0, z: 0 })
    const { aim } = rig([pig])
    aim.hand(pig, HOMING, TURN_ROW)
    aim.hand(pig, GRENADE, HandRow.Blade)
    expect(aim.open()).toBe(false)
    expect(aim.target()).toBeNull()
  })
})
