// PHASE 002 (domain) — WHERE a thrown thing is drawn: on its body's centre,
// its model at half size (#678); its smoke and its flame stand there by the rules
// (unit/projectileEffects.spec.ts).
// Pure, no Electron: the grenade art over a bare root.
//
// exe: weapons/fire/grenade-centre.md (disasm repo) — the generic draw
// 0x45E110 puts a projectile's model at its body's position with nothing added
// (0x45E20E..0x45E21C), and a grenade's body is a sphere of 64 the ground
// seats 63 over it (0x40ABFF..0x40AC2B). The remake keeps a lob's place that
// far under the centre (lib/game/lobFlight.ts), so one lying on flat ground is
// at the ground and is drawn 63 over it.

import { test, expect } from '@playwright/test'
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three'

import { missionColoursFor } from '../src/lib/game/missionColours'
import { SKILL } from '../src/lib/game/skills'
import type { LobShot } from '../src/lib/game/snapshot'
import { createGrenadeArt } from '../src/renderer/src/three/grenades'

/** `WE_GRE2`'s own extent, the same in all 61 map archives
 * (weapons/fire/grenade-centre.md § The art against the centre). */
const GRE2 = [-85, -56, -65, 76, 56, 65]

/** What the art asks of the browser: the archive the hand's models come from, which has
 * none of these. */
const browser = globalThis as unknown as Record<'window', unknown>

let kept: Pick<typeof browser, 'window'>

test.beforeAll(() => {
  kept = { window: browser.window }
  browser.window = { api: { loadModel: () => Promise.resolve({ ok: false, error: 'not in this spec' }) } }
})

test.afterAll(() => {
  browser.window = kept.window
})

/** A lob of `skill` lying still with its place on flat ground at y 0. */
const lying = (skill: number): LobShot => ({
  id: 1,
  skill,
  fuse: 5,
  x: 200,
  y: 0,
  z: -300,
  vx: 0,
  vy: 0,
  vz: 0,
  sinking: false,
  alpha: 0xff,
  pose: { pitch: 0, yaw: 0 }
})

/** What stands on the scene for `shot`, in game space. */
function drawn(shot: LobShot): { mesh: Mesh | null; box: Box3 } {
  const root = new Group()
  const art = createGrenadeArt(root, missionColoursFor('CAMP'), (name) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(GRE2, 3))
    const mesh = new Mesh(geometry)
    mesh.name = name
    return mesh
  })
  art.draw([shot], (one) => one)
  root.updateMatrixWorld(true)
  const mesh = root.children.find((one): one is Mesh => one instanceof Mesh && one.name !== '') ?? null
  return {
    mesh,
    box: mesh === null ? new Box3() : new Box3().setFromObject(mesh)
  }
}

test('R2: a grenade on flat ground is drawn at half size about its centre, its underside 35 up', { tag: '@nodata' }, () => {
  const { mesh, box } = drawn(lying(SKILL.GRENADE))
  if (mesh === null) throw new Error('nothing was drawn')
  // exe: 0x45E20E..0x45E21C — the model's origin on the centre, 63 over the
  // ground (up is −y), straight over the place.
  expect(mesh.position.x).toBeCloseTo(200, 6)
  expect(mesh.position.y).toBeCloseTo(-63, 6)
  expect(mesh.position.z).toBeCloseTo(-300, 6)
  // exe: 0x47B208..0x47B212 — 0x800 of 0x1000 on every axis: the art's 112 of
  // height drawn 56 tall, its lowest point 35 over the ground and its top 91
  // (weapons/fire/grenade-centre.md § The art against the centre).
  expect(-box.max.y).toBeCloseTo(35, 6)
  expect(-box.min.y).toBeCloseTo(91, 6)
  expect(box.max.x - box.min.x).toBeCloseTo((85 + 76) / 2, 6)
  expect(box.max.z - box.min.z).toBeCloseTo((65 + 65) / 2, 6)
})

test('R2: a contact round is drawn on its place, which is its box’s centre', { tag: '@nodata' }, () => {
  // exe: the same draw, 0x45E110, with no line of it that reads the kind for
  // the place; a rocket's body is a box about its position
  // (weapons/fire/collider-by-kind.md, 0x4322A2).
  const { mesh } = drawn({ ...lying(SKILL.BAZOOKA), y: -500 })
  if (mesh === null) throw new Error('nothing was drawn')
  expect(mesh.position.y).toBeCloseTo(-500, 6)
})
