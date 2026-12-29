// #1854: WHICH WAY THE WEAPON-IN-HAND VIEW LOOKS while the acting pig is in a vehicle
// or on its way through a door: whole headless battles watched through the scene's own
// rig a step at a time (unit/battleLens.ts).
//
// `[exe]`, the disasm repo: `weapons/fire/weapon-in-hand-camera.md` § Which way it
// looks. Mode 4 looks along the barrel of the vehicle the acting pig is in
// (0x4A23FA..0x4A2451), which it is from the end of the climb in (0x47CAA7) to the end
// of the way out (0x47C8BC), and along the pig otherwise (0x4A2453).

import { expect, test } from '@playwright/test'

import { barrelBearing } from '../src/lib/game/barrel'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { battleLens } from './battleLens'
import type { BattleLens } from './battleLens'
import { terrain } from './fixture'
import { mountAhead, shotBattle } from './shotBattle'
import type { ShotBattle } from './shotBattle'

interface Watched extends ShotBattle {
  lens: BattleLens
  mount: Building
  /** Steps, each with its picture in mode 4. */
  watch: (count?: number) => void
  /** ACTION tapped, and the step that answers it. */
  door: () => void
  /** Whether the door's clip is running. */
  through: () => boolean
  /** How many degrees the lens looks off a heading. */
  offHeading: (heading: number) => number
}

const watched = (name: string, yaw: number, seated: boolean): Watched => {
  const one = shotBattle({ objects: [mountAhead(name, yaw)] })
  const { engine, shooter } = one
  const [mount] = engine.indoors.all()
  if (seated) {
    const { x, z } = shooter.position
    engine.indoors.seat(shooter, mount, createLocomotion(terrain(() => 0), x, z, shooter.heading))
  }
  const lens = battleLens(one)
  lens.picture(null)
  const watch = (count = 1): void => {
    for (let at = 0; at < count; at++) {
      one.step()
      lens.picture(STEP_SECONDS)
      expect(lens.view(), 'mode 4').toBe('blade')
    }
  }
  return {
    ...one,
    lens,
    mount,
    watch,
    door() {
      engine.battle.action(ActionPress.DoorOrPutAway)
      watch()
    },
    through: () => engine.anim.animating(shooter),
    offHeading(heading) {
      const off = lens.facing() - heading
      return (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * 180) / Math.PI
    }
  }
}

/** The steps of a way out watched before the swing of one that begins at once is judged. */
const EARLY = 10

for (const name of ['TANK', 'AM_TANK']) {
  test(`R1 out of a ${name}: along its barrel until the pig is out, and then round`, { tag: '@nodata' }, () => {
    const one = watched(name, 0, true)
    one.watch(100)
    const barrel = one.shooter.heading
    expect(one.offHeading(barrel)).toBeLessThan(0.1)

    one.door()
    // exe: 0x469C34 — the pig itself is turned on the first frame out, here a quarter
    const facing = one.shooter.heading
    expect(Math.cos(facing - barrel)).toBeCloseTo(0, 6)
    let most = 0
    let steps = 0
    while (one.through()) {
      most = Math.max(most, one.offHeading(barrel))
      one.watch()
      steps++
    }
    expect(steps).toBeGreaterThan(EARLY)
    // exe: 0x4A23FA..0x4A2451 — along the barrel; the pig glides off to one side of it
    // and the camera trails that by some degrees
    expect(most, 'along the barrel all the way out').toBeLessThan(15)

    // exe: 0x47C8BC — out, and the look goes round to the pig
    one.watch(EARLY)
    expect(one.engine.indoors.inside(one.shooter)).toBeNull()
    expect(one.offHeading(barrel), 'swinging round').toBeGreaterThan(30)
    one.watch(100)
    expect(one.offHeading(facing)).toBeLessThan(0.5)
  })
}

for (const name of ['PILLBOX', 'CARRY']) {
  test(`unchanged, out of a ${name}: round from the first frame out`, { tag: '@nodata' }, () => {
    const one = watched(name, 0, true)
    one.watch(100)
    const seat = one.shooter.heading
    one.door()
    one.watch(EARLY)
    // exe: 0x4A240B, 0x4A2415 — no state 3, or no barrel: the pig's own facing at once
    expect(one.through(), 'still on the way out').toBe(true)
    expect(one.offHeading(seat)).toBeGreaterThan(45)
  })
}

test('in a TANK on a slope, its barrel up: along the barrel, not the way the pig faces', { tag: '@nodata' }, () => {
  const one = watched('TANK', 0, true)
  const { mount, shooter } = one
  Object.assign(mount.lean, { pitch: 200, roll: 300 })
  mount.tilt = 0x300
  one.watch(100)
  // exe: 0x43EB70 — the barrel's line through the hull's whole rotation, over the ground
  const { heading } = barrelBearing('vehicle', mount.box, 0x300, { pitch: 200, roll: 300 })
  expect(Math.abs(heading - shooter.heading), 'off the way the pig faces').toBeGreaterThan(0.2)
  expect(one.offHeading(heading)).toBeLessThan(0.1)
})

test('the climb into a TANK looks along the pig, and round to the barrel once it is in', { tag: '@nodata' }, () => {
  const one = watched('TANK', Math.PI / 2, false)
  one.watch(100)
  const { heading } = one.shooter
  one.door()
  while (one.through()) {
    // exe: 0x4A2404 — the carrier is named and the state is not 3 yet
    expect(one.offHeading(heading)).toBeLessThan(5)
    one.watch()
  }
  one.watch(100)
  expect(one.engine.indoors.inside(one.shooter)).not.toBeNull()
  const { heading: barrel } = barrelBearing('vehicle', one.mount.box, one.mount.tilt, one.mount.lean)
  expect(Math.cos(barrel - heading), 'a quarter off the way it climbed').toBeCloseTo(0, 6)
  expect(one.offHeading(barrel)).toBeLessThan(0.1)
})

test('a cut to the view on the way out of a TANK stands behind the pig, and goes on to the barrel', { tag: '@nodata' }, () => {
  const one = watched('TANK', 0, true)
  one.watch(100)
  const barrel = one.shooter.heading
  one.door()
  one.lens.picture(null)
  // exe: 0x4A21ED..0x4A2226 — the cut takes the subject's own yaw
  expect(one.offHeading(one.shooter.heading)).toBeLessThan(0.1)
  one.watch(EARLY)
  expect(one.through(), 'still on the way out').toBe(true)
  expect(one.offHeading(barrel)).toBeLessThan(45)
})
