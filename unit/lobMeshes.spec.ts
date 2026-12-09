// PHASE 002 (domain) — WHICH MODEL each lob in the air is drawn with, read off
// the scene: the meshes the pool put under the root (#509). Pure, no Electron:
// the engine's own list, and the pool over a bare group.
//
// exe: weapons/laid-mine-draw.md — the model builder 0x45E3A0 builds a
// projectile's model by its own id (0x45E3D3 → 0x4A6D00) and keeps it on that
// projectile (0x45E412), and the draw 0x45E110 shows the model kept there
// (0x45E125): every projectile is drawn with the model made for it, whatever
// else is born or goes in the same frame. The MORTAR's shell is id 430 and its
// three sub-shells id 399 (weapons/cluster.md, the destructor 0x4339A6), which
// the name table 0x4D9680 gives as `WE_BAZZ` and `WESUBB`
// (objects/name-table.md; lib/game/ammo.ts).

import { test, expect } from '@playwright/test'
import { Group, Mesh } from 'three'

import { createLobs } from '../src/lib/game/lobs'
import { SUB_SHELL } from '../src/lib/game/grenade'
import { projectileModel } from '../src/lib/game/ammo'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { createLobMeshes, type LiveLob } from '../src/renderer/src/three/lobMeshes'
import { terrain } from './fixture'

const MORTAR = 28
const GRENADE = 19

/** The pool over a bare group, making a mesh named for what the skill flies
 * as — the map archive's part, which e2e/002 measures. */
const scene = (): { root: Group; meshes: ReturnType<typeof createLobMeshes> } => {
  const root = new Group()
  const meshes = createLobMeshes(
    root,
    (skill) => {
      const name = projectileModel(skill)
      if (name === null) return null
      const mesh = new Mesh()
      mesh.name = name
      return mesh
    },
    (mesh) => mesh.removeFromParent()
  )
  return { root, meshes }
}

/** What is on the scene: the name of every mesh under the root, sorted. */
const onScene = (root: Group): string[] => root.children.map((child) => child.name).sort()

/** …and what should be: each live lob's own model, sorted. */
const owed = (live: readonly LiveLob[]): string[] => live.flatMap((shot) => projectileModel(shot.skill) ?? []).sort()

test('R1: a mortar shell bursting into three sub-shells leaves three WESUBB on the scene, no WE_BAZZ', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const gunner = { id: 9, holding: MORTAR, heading: 0, position: { x: 0, y: 0, z: 0 } } as unknown as Pig
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0
    },
    (event) => events.push(event)
  )
  const { root, meshes } = scene()
  expect(lobs.throwOne(gunner, 0x3c0, 0xfff)).toBe(true)
  let burst = false
  let frames = 0
  // Draw every frame of the shell's flight and its sub-shells', as the battle
  // does; ten seconds is far more arc than any of it has.
  for (let i = 0; i < 600; i++) {
    lobs.update(1 / 60)
    const live = lobs.all()
    meshes.sync(live)
    if (live.length > 0 && live.every((shot) => shot.skill === SUB_SHELL)) {
      burst = true
      frames++
      // exe: weapons/laid-mine-draw.md, 0x45E412 and 0x45E125 — each
      // sub-shell wears its own id 399's model, `WESUBB`, from its first frame.
      expect(onScene(root)).toEqual(owed(live))
      expect(onScene(root)).not.toContain('WE_BAZZ')
    }
    if (burst && live.length === 0) break
  }
  expect(burst).toBe(true)
  expect(frames).toBeGreaterThan(0)
})

test('R1: a lob gone and another born in one step leaves no mesh on a lob of another skill', { tag: '@nodata' }, () => {
  const { root, meshes } = scene()
  // A grenade and a mortar shell in the air…
  const first: LiveLob[] = [
    { id: 1, skill: GRENADE },
    { id: 2, skill: MORTAR }
  ]
  meshes.sync(first)
  expect(onScene(root)).toEqual(owed(first))
  // …then the grenade goes off and a sub-shell is born in the same step: the
  // list is as long as it was, and every lob in it is not where it was.
  const next: LiveLob[] = [
    { id: 2, skill: MORTAR },
    { id: 3, skill: SUB_SHELL }
  ]
  const drawn = meshes.sync(next)
  // exe: weapons/laid-mine-draw.md, 0x45E412 and 0x45E125 — the model is the
  // projectile's own: WE_BAZZ for the shell (id 430), WESUBB for the sub-shell
  // (id 399), objects/name-table.md.
  expect(drawn.map((mesh) => (mesh === null ? null : mesh.name))).toEqual(['WE_BAZZ', 'WESUBB'])
  expect(onScene(root)).toEqual(owed(next))
})
