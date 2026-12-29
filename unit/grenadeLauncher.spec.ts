// PHASE 002 (domain) — the GRENADE LAUNCHER, skill 30. Pure.
//
// Read out of the exe (weapons/fire/fire-table-sized.md in the disasm repo,
// § 30 GRENADE LAUNCHER): the fire arm 0x47B10E is the bazooka's shape — the
// gauge, aim clip 26, the bazooka's own report `L_BAZOO` at full volume — and
// what it fires is id 418, kind 30: speed 500 like the bazooka's rocket, but
// TIMED like a grenade (arming 3, a fuse of 150 frames and up to seven more at random, never contact),
// thirty points over 1024, a 0.5/0.8 material, and the grenade's own 0x54
// burst out of its destructor 0x432DDE. "A bazooka that throws a grenade."

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { isLobbed, lobOf, lobSurface } from '../src/lib/game/grenade'
import { weaponOf } from '../src/lib/game/weapons'
import { projectileModel } from '../src/lib/game/ammo'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { FRAME_SECONDS, FIXED, fromExeFrames, fromExeSpeed } from '../src/lib/game/ballistics'
import { GAUGE_FULL, GAUGE_STEP } from '../src/lib/game/gauge'
import { weaponLayer } from '../src/lib/game/controls'
import { ObstacleField } from '../src/lib/game/obstacles'
import { BARREL_SOUND } from '../src/renderer/src/audio/battle'
import type { Bullets } from '../src/lib/game/bullets'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import type { Target } from '../src/lib/game/targets'
import { terrain } from './fixture'
import { pigOf, press } from './weapons/kit'
import { standInBox } from './standInBox'

const LAUNCHER = 30
const BAZOOKA = 29
const GRENADE = 19
/** A class with nothing to do with the launcher: the ladder is under test,
 * not the kit (unit/weapons/kit.ts puts the skill in the hand anyway). */
const GRUNT = 0
const STEP = 1 / 60
/** Released a little into the gauge, so the throw lands well inside the map
 * and has the rest of its fuse to bounce and roll in. */
const HELD_FRAMES = 30
const AIM = 0x200
/** What the gauge holds when it is let go: `GAUGE_STEP` on every exe frame
 * that starts while the button is down, the press's own first, and nothing
 * on the update that sees it come up (ai/fire.md § 6, 0x493812..0x493822,
 * 0x4937B7; lib/game/gauge.ts). Thirty engine steps are half a second,
 * twelve and a half exe frames: thirteen of them start in it. */
const CHARGE = GAUGE_STEP * Math.ceil(HELD_FRAMES * (STEP / FRAME_SECONDS))

test('the row is the read: id 418, kind 30, a TIMED grenade at the bazooka speed', { tag: '@nodata' }, () => {
  const row = lobOf(LAUNCHER)!
  // exe: weapons/fire/fire-table-sized.md, record 0x4D7C60 +0x10 = 0x1A2 — id 418, kind 30
  expect(row.id).toBe(418)
  expect(row.kind).toBe(30)
  // exe: weapons/fire/fire-table-sized.md, row 0x4C24E0 +0x00 — speed 500
  expect(row.speed).toBe(500)
  // exe: weapons/fire/fire-table-sized.md, row 0x4C24E0 +0x04/+0x08/+0x0C — 1024, 2600, 3840 = 30 points
  expect(row.blast).toBe(1024)
  expect(row.force).toBe(2600)
  expect(row.damage).toBe(30 * DAMAGE_UNIT)
  // exe: weapons/fire/fire-table-sized.md, row +0x14 = 3, +0x18 = 150, +0x1C low byte 2 —
  // state 0 then 1, timed and never contact (0x43200C)
  expect(row.arming).toBe(3)
  expect(row.fuse).toBe(150)
  expect(row.contact).toBe(false)
  // exe: weapons/fire/fire-table-sized.md, row +0x20/+0x22 — 2048 and 3276, 0.5 and 0.8
  expect(row.friction).toBe(2048 / FIXED)
  expect(row.restitution).toBe(3276 / FIXED)
  // exe: weapons/fire/fire-table-sized.md, destructor 0x432DDE — effect 0x54, the
  // family default (no `effect` of its own)
  expect(row.effect).toBeUndefined()
})

test('the LAUNCH is the bazooka’s: gauge, aim, clips, speed and report', { tag: '@nodata' }, () => {
  // exe: weapons/fire/fire-table-sized.md, record 0x4D7C60 — +0x14 gauge, +0x15 aim, aim clip 26,
  // ready clip 15, no attack clip; 29's record 0x4D7C10 holds the same four
  // (the model in the hand is its own, 28, and is not the launch)
  const launch = (skill: number): Omit<ReturnType<typeof weaponOf>, 'model'> => {
    const { aimClip, readyClip, attackClip, aims, power } = weaponOf(skill)
    return { aimClip, readyClip, attackClip, aims, power }
  }
  const launcher = launch(LAUNCHER)
  expect(launcher).toEqual(launch(BAZOOKA))
  expect(launcher).toEqual({ aimClip: 26, readyClip: 15, attackClip: -1, aims: true, power: true })
  // exe: weapons/fire/fire-table-sized.md, row 0x4C24E0 — 500, the bazooka's row-10 number
  expect(lobOf(LAUNCHER)!.speed).toBe(lobOf(BAZOOKA)!.speed)
  // exe: weapons/fire/bazooka.md, the bazooka's report L_BAZOO at full volume and pitch, 0x47B143 against 29's 0x47AE9D
  expect(BARREL_SOUND[LAUNCHER]).toBe(BARREL_SOUND[BAZOOKA])
  // …and the press goes through the ladder's lobbed door and starts the gauge.
  expect(weaponLayer(LAUNCHER)).toBe('lob')
  expect(press(GRUNT, LAUNCHER)).toBe('gauge')
})

test('what LEAVES is the grenade’s: timed, the same burst, a rounder bounce', { tag: '@nodata' }, () => {
  const launcher = lobOf(LAUNCHER)!
  const grenade = lobOf(GRENADE)!
  // exe: weapons/fire/fire-table-sized.md — arming 3, fuse 150, 30 points over 1024, force 2600:
  // row 0x4C24E0 against the grenade's kind 24
  expect([launcher.arming, launcher.fuse, launcher.damage, launcher.blast, launcher.force]).toEqual([
    grenade.arming,
    grenade.fuse,
    grenade.damage,
    grenade.blast,
    grenade.force
  ])
  expect(launcher.contact).toBe(grenade.contact)
  // exe: weapons/fire/fire-table-sized.md, destructor 0x432DDE — 0x54 as the grenade's
  expect(launcher.effect).toBe(grenade.effect)
  // exe: weapons/fire/fire-table-sized.md — friction 2048 where the grenade's is 1228,
  // the same restitution 3276
  expect(launcher.friction).toBeGreaterThan(grenade.friction)
  expect(launcher.restitution).toBe(grenade.restitution)
})

test('it flies as WE_ROLL, name-table row 418', { tag: '@nodata' }, () => {
  // exe: objects/name-table.md — row 418 is WE_ROLL; record 0x4D7C60 +0x10 = 418
  expect(projectileModel(LAUNCHER)).toBe('WE_ROLL')
})

interface Burst {
  effect: number
  at: { x: number; y: number; z: number }
  core: number
  rim: number
  past: number
}

interface Shot {
  /** The lob's speed on the frame it left, game units a second. */
  launch: number
  /** What the gauge read on the last frame the button was down, 0..1. */
  gauge: number
  fired: number[]
  bursts: Burst[]
  /** Seconds from the frame it left to the frame it burst. */
  burstAfter: number | null
  /** Whether it was still flying, unburst, more than an engine frame after
   * it was first seen down on the ground: the ground is met at an engine
   * frame's end (lib/game/lobs.ts, `fly`), so a round can be seen in it
   * between two. */
  touched: boolean
}

/**
 * A pig on flat ground firing `skill` through the REAL attack and the REAL
 * lobs: the button held `HELD_FRAMES` frames and let go, and a dummy stood at
 * every burst the moment it goes off — at its core, at the rim of its reach,
 * and just past it. `detonateAfter` presses FIRE again that many frames after
 * the shot left.
 */
function fire(skill: number, detonateAfter: number | null = null): Shot {
  const targets: Target[] = []
  const shot: Shot = { launch: 0, gauge: 0, fired: [], bursts: [], burstAfter: null, touched: false }
  let named = 1000
  const dummy = (x: number, y: number, z: number): Target => ({
    id: named++,
    x,
    y,
    z,
    health: 100000,
    fixed: false,
    atRest: true,
    healBack: null,
    structure: false,
    metal: false,
    bog: false,
    bodiless: false,
    bladed: false,
    box: standInBox({ x, y, z })
  })
  let stood: { core: Target; rim: Target; past: Target } | null = null
  let leftAt: number | null = null
  let now = 0
  // Read inside its own `emit` only once a throw is under way, long after it is built.
  const lobs: Lobs = createLobs(
    {
      pigs: () => [],
      targets,
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      // The fuse's jitter rolls nothing: 150 + 0.
      random: () => 0
    },
    (event) => {
      if (event.kind === 'fired') {
        shot.fired.push(event.skill)
        leftAt = now
        // `throwOne` puts it on the list before it announces it.
        const flying = lobs.all()
        const one = flying[flying.length - 1]
        shot.launch = Math.hypot(one.vx, one.vy, one.vz)
      }
      if (event.kind === 'blasted') {
        if (shot.burstAfter === null && leftAt !== null) shot.burstAfter = now - leftAt
        const row = lobOf(skill)!
        // exe: movement/box-sphere.md § When it hits, 0x404200 — straight out from
        // a face the box is caught nearer than the radius past it: the row's, and 80.
        const rim = row.blast + 80
        const { x, y, z } = event.at
        stood = { core: dummy(x, y, z), rim: dummy(x + rim - 1, y, z), past: dummy(x + rim + 8, y, z) }
        targets.length = 0
        targets.push(stood.core, stood.rim, stood.past)
        shot.bursts.push({ effect: event.effect, at: event.at, core: 0, rim: 0, past: 0 })
      }
      if (event.kind === 'damaged' && stood && shot.bursts.length > 0) {
        const last = shot.bursts[shot.bursts.length - 1]
        if (event.at === stood.core) last.core = event.amount
        if (event.at === stood.rim) last.rim = event.amount
        if (event.at === stood.past) last.past = event.amount
      }
    }
  )
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    sights: { refuse: () => {}, angle: () => AIM } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  const pig = pigOf(GRUNT)
  pig.holding = skill
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, skill)).toBe('charging')
  let settled = false
  let grounded: number | null = null
  for (let frame = 0; frame < 1200 && !settled; frame++) {
    if (frame === HELD_FRAMES) {
      shot.gauge = attack.gauge(skill) ?? 0
      attack.hold(false)
    }
    if (detonateAfter !== null && leftAt !== null && Math.round((now - leftAt) / STEP) === detonateAfter) {
      attack.press()
      expect(attack.begin(pig, skill)).toBe('none')
    }
    attack.update(STEP, pig, skill)
    lobs.update(STEP)
    now += STEP
    if (shot.bursts.length === 0 && lobs.all().some((one) => one.y >= -1)) {
      if (grounded === null) grounded = now
      if (now - grounded > FRAME_SECONDS + 1e-9) shot.touched = true
    }
    settled = attack.settled()
  }
  return shot
}

test('fired through the real attack: it leaves at the bazooka’s speed and bursts as a grenade on its fuse', { tag: '@nodata' }, () => {
  const launcher = fire(LAUNCHER)
  const bazooka = fire(BAZOOKA)
  // The report: lobs.ts announces the shot, and audio/battle.ts plays L_BAZOO for it.
  expect(launcher.fired).toEqual([LAUNCHER])
  // THE LAUNCH. exe: weapons/fire/fire-table-sized.md, the constructor's
  // `row.speed * charge >> 12` (0x432159) with row 0x4C24E0's 500 — the same
  // gauge, the same speed as the bazooka's rocket at the same charge — a shift
  // by 12, rounded toward zero (weapons/fire/gauge.md § 3, 0x432164..0x43216D).
  expect(launcher.gauge).toBeGreaterThan(0)
  expect(launcher.gauge).toBe(CHARGE / GAUGE_FULL)
  expect(launcher.gauge).toBe(bazooka.gauge)
  expect(launcher.launch).toBeCloseTo(fromExeSpeed(Math.trunc((500 * CHARGE) / 4096)), 6)
  expect(launcher.launch).toBeCloseTo(bazooka.launch, 9)
  // THE FLIGHT. exe: weapons/fire/fire-table-sized.md, a2 = 2 — timed, never contact:
  // the rocket goes off the frame it lands, the launcher's grenade lands and keeps going.
  expect(launcher.touched).toBe(true)
  expect(bazooka.touched).toBe(false)
  // THE FUSE. exe: weapons/fire/fire-table-sized.md — arming 3 then a fuse of 150 and up to
  // seven more at random, the random part pinned at 0 here: off on its update 156, 155 frames
  // from the one it left in (weapons/fire/grenade-state-machine.md, 0x436967, 0x436A68, 0x43614C).
  expect(launcher.burstAfter).not.toBeNull()
  expect(Math.abs(launcher.burstAfter! - fromExeFrames(155))).toBeLessThanOrEqual(STEP + 1e-9)
  // THE BURST. exe: weapons/fire/fire-table-sized.md, destructor 0x432DDE — effect 0x54
  // with the row's 1024, 2600 and 3840: one blast, thirty points at the core…
  expect(launcher.bursts.map((one) => one.effect)).toEqual([0x54])
  expect(launcher.bursts[0].core).toBe(30)
  // …a share a unit inside the edge of the 1024 field, and nothing past it
  // (exe: weapons/fire/damage.md, 0x48CC25 — it falls off with the distance).
  expect(launcher.bursts[0].rim).toBeGreaterThan(0)
  expect(launcher.bursts[0].rim).toBeLessThan(launcher.bursts[0].core)
  expect(launcher.bursts[0].past).toBe(0)
  // …on the ground it rolled to (y 0 here), give or take its HOP: lying there, it
  // never lies still. exe: weapons/fire/grenade-state-machine.md, 0x4322C7 and
  // 0x415477..0x415480 — every projectile has the rest rule's bit cleared at birth,
  // so the world never puts it to sleep; weapons/fire/static-contact-response.md,
  // 0x414209..0x414216 — its contact has no speed under which it stops bouncing.
  // On flat ground the touch is square under its centre, so each one sends it back
  // up at e of the speed it came down at (§ The formula); plain gravity of 10 a
  // frame (0x410F12) brings it down again on the hop's third frame, when the lift
  // seats it (movement/heightfield-sphere.md, 0x40ABFF..0x40AC2B). So the hop
  // settles at u = e·(3·10 − u) a frame, u = 30e/(1 + e): 7.27 for the row's 0.80
  // on tile 0's 0.40 (e = 0.32, static-contact-response.md § Worked from the formula).
  // The highest it gets is u above the ground; the lift runs inside the physics
  // step (0x4166B0), so a frame's end never finds it under the ground. The
  // blast stands on its centre, 63 over that, made whole
  // (weapons/fire/blast-push-projectile.md § Where the blast is centred,
  // 0x432862..0x4328A8; lib/game/lobFlight.ts keeps the lob's place 63 under it).
  const e = lobOf(LAUNCHER)!.restitution * lobSurface(0).restitution
  const hop = (30 * e) / (1 + e)
  expect(launcher.bursts[0].at.y).toBeGreaterThanOrEqual(-lobLift(64) - hop - 1e-3)
  expect(launcher.bursts[0].at.y).toBeLessThanOrEqual(-lobLift(64))
})

test('a second FIRE press sets it off where it is, before its fuse', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x435B90 — row +0x1D = 1, the hand-detonate flag, and
  // row 0x4C24E0 carries it (fire-table-sized.md: "+0x1D = 1 (hand-detonate)")
  const pressed = fire(LAUNCHER, 10)
  expect(pressed.bursts.map((one) => one.effect)).toEqual([0x54])
  expect(pressed.burstAfter).not.toBeNull()
  // On the very frame of the press, still in the air: not the landing, not the fuse.
  expect(Math.abs(pressed.burstAfter! - 10 * STEP)).toBeLessThanOrEqual(STEP / 2)
  expect(pressed.touched).toBe(false)
  expect(pressed.bursts[0].core).toBe(30)
  // …and it is still the lobbed family the press found: nothing else is in the air.
  expect(isLobbed(LAUNCHER)).toBe(true)
})
