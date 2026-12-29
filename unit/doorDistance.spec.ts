// #1597: HOW FAR THE VIEW STANDS OFF A PIG GOING THROUGH A DOOR, in and out, a
// building and a vehicle: a whole headless battle, watched through the scene's own
// `watch` and rig a step at a time.
//
// `[exe]`, the disasm repo: `objects/getting-inside.md` § The four door arms. Mode 4
// doubles its row for an acting pig with a carrier (0x4A09AC..0x4A09C9). The way in
// names the carrier on the climb's first frame (building 0x46A2BB, vehicle 0x469FB4)
// and the way out forgets it as the clip ends (building 0x47CB25, vehicle 0x47C8C6);
// no door asks for another camera.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { HAND_ROWS, HandRow } from '../src/lib/game/handRow'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { stanceNow } from '../src/renderer/src/three/battle/drawn'
import { watch } from '../src/renderer/src/three/battle/watch'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import type { Soldier } from '../src/renderer/src/three/squad'
import { terrain } from './fixture'
import { shotBattle } from './shotBattle'

/** `name` in front of the pig, near enough for its door, and `yaw` of its own. */
const mount = (name: string, yaw: number): MapObject =>
  ({
    id: 1,
    name,
    type: 0,
    x: 0,
    y: 176,
    z: 800,
    yaw,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject

interface Watched {
  /** ACTION tapped, and the step that answers it. */
  door: () => void
  step: (count?: number) => void
  /** Whether the door's clip is running. */
  through: () => boolean
  inside: () => boolean
  /** How many times its row's distance the lens stands off the pig. */
  rows: () => number
}

const watched = (name: string, yaw: number): Watched => {
  const { engine, shooter } = shotBattle({ objects: [mount(name, yaw)] })
  const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const node = new THREE.Object3D()
  const stance = stanceNow({ engine })
  const state = { now: engine.snapshot(), before: stance, after: stance, lastView: 'chase' }
  const core = {
    engine,
    state,
    chase: createChase(lens, terrain(() => 0)),
    dropInArt: { riseOver: () => 0 }
  } as unknown as SceneCore
  const soldier = { pig: shooter, node } as unknown as Soldier
  const picture = (delta: number | null): void => {
    state.now = engine.snapshot()
    state.before = stanceNow({ engine })
    state.after = state.before
    node.position.y = state.after.y
    watch(core, soldier, delta)
    expect(state.lastView, 'mode 4').toBe('blade')
  }
  picture(null)
  const step = (count = 1): void => {
    for (let at = 0; at < count; at++) {
      engine.update(STEP_SECONDS)
      picture(STEP_SECONDS)
    }
  }
  return {
    step,
    door() {
      engine.battle.action(ActionPress.DoorOrPutAway)
      step()
    },
    through: () => engine.anim.animating(shooter),
    inside: () => engine.indoors.inside(shooter) !== null,
    rows() {
      const { x, y, z } = state.after
      return lens.position.distanceTo(new THREE.Vector3(x, -y, -z)) / HAND_ROWS[HandRow.Blade].distance
    }
  }
}

// Each turned so that its pig comes out facing the way it sat: a view that swings
// round to a new heading cuts across, nearer than either end of the swing, in the
// exe too (0x4A0CFD..0x4A0D67). When the exe's swing out of a TANK begins is a gap,
// docs/facts/camera.md.
for (const [name, yaw] of [
  ['PILLBOX', Math.PI / 4],
  ['TANK', -Math.PI / 4]
] as const) {
  test(`a ${name}: twice the row from the climb's first frame to the end of the way out`, { tag: '@nodata' }, () => {
    const one = watched(name, yaw)
    one.step(120)
    const rest = one.rows()

    one.door()
    // exe: 0x46A2BB, 0x469FB4 — the climb's first frame, nobody inside yet
    expect(one.inside()).toBe(false)
    expect(one.rows(), 'out from the first frame').toBeGreaterThan(rest + 0.05)
    while (one.through()) {
      const before = one.rows()
      one.step()
      expect(one.rows(), 'out and staying out all the way in').toBeGreaterThan(Math.min(before, 1.9) - 0.02)
    }
    expect(one.rows(), 'there by the end of the climb').toBeGreaterThan(1.9)
    one.step(120)
    expect(one.inside()).toBe(true)
    expect(one.rows()).toBeCloseTo(2, 3)

    one.door()
    expect(one.inside()).toBe(false)
    let least = Infinity
    while (one.through()) {
      least = Math.min(least, one.rows())
      one.step()
    }
    // exe: 0x47CB25, 0x47C8C6 — the carrier is there until the clip ends
    expect(least, 'twice the row all the way out').toBeGreaterThan(1.9)
    const last = one.rows()
    one.step()
    expect(one.rows(), 'in again once it is out').toBeLessThan(last - 0.05)
    one.step(200)
    expect(one.rows()).toBeLessThan(1.1)
  })
}
