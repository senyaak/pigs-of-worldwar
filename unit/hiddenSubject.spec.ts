// PHASE 002 (domain): what the camera does when something hides what it
// follows (#1342). three/chase.ts `ride`, lib/game/sightline.ts,
// lib/game/patches.ts `clearHeading`. Pure, no Electron.
//
// exe: weapons/fire/blast-visual-row.md § The camera does NOT avoid walls.
// `Map::IsBlocked` has ten callers and none is in the camera's code
// (0x49E000..0x4A6000); the one ray that code casts, 0x4A0550, only limits the
// sniper rifle's zoom (weapons/fire/scope-zoom-limit.md). So a wall in the way
// changes nothing. The swing round it is the remake's own, a patch that is off.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** A crate high over flat ground, so the ground never lifts the camera. Game
 * space, Y down. */
const CRATE = { x: 0, y: -2000, z: 0 }
/** A tall wall 200 wide and 600 thick across the way back from it. */
const wall = (x: number, _y: number, z: number): boolean => Math.abs(x) < 100 && z < -300 && z > -900
const open = (): boolean => false

const HEADING = 0
const SECONDS = 4

/** Every picture's heading round the crate, off the camera's own place. */
const headings = (blocked: typeof wall, patches?: Patches): number[] => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(camera, terrain(() => 0), blocked, patches)
  const seen: number[] = []
  for (let frame = 0; frame * FRAME_SECONDS < SECONDS; frame++) {
    chase.ride(CRATE, HEADING, false, frame === 0 ? null : FRAME_SECONDS)
    // Three's z is the game's negated.
    seen.push(Math.atan2(CRATE.x - camera.position.x, CRATE.z + camera.position.z))
  }
  return seen
}

test('R2 (#1342): a wall that hides what the camera follows leaves its heading alone', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-visual-row.md, 0x49E000..0x4A6000.
  for (const heading of headings(wall)) expect(heading).toBeCloseTo(HEADING, 9)
})

test('R3 (#1342): with the patch on the camera swings round the wall, and keeps its heading in the open', { tag: '@nodata' }, () => {
  const on = { ...SHIPPED_PATCHES, clearHeading: true }
  const swung = headings(wall, on)
  // One step of the sweep is twelve degrees (lib/game/sightline.ts), and the sweep
  // is eight of them each way.
  const step = (12 * Math.PI) / 180
  const last = Math.abs(swung[swung.length - 1])
  expect(last).toBeGreaterThan(step - 1e-6)
  expect(last).toBeLessThan(8 * step + 1e-6)
  for (const heading of headings(open, on)) expect(heading).toBeCloseTo(HEADING, 9)
})
