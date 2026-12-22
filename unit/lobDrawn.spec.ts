// PHASE 002 (domain) — WHERE a thrown thing is drawn: on its body's centre,
// its model at half size, its smoke or its flame on the same point (#678).
// Pure, no Electron: the grenade art over a bare root.
//
// exe: weapons/fire/grenade-centre.md (disasm repo) — the generic draw
// 0x45E110 puts a projectile's model at its body's position with nothing added
// (0x45E20E..0x45E21C), and a grenade's body is a sphere of 64 the ground
// seats 63 over it (0x40ABFF..0x40AC2B). The remake keeps a lob's place that
// far under the centre (lib/game/lobFlight.ts), so one lying on flat ground is
// at the ground and is drawn 63 over it.

import { test, expect } from '@playwright/test'
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, Sprite } from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { DROPLET } from '../src/lib/game/grenade'
import { SKILL } from '../src/lib/game/skills'
import type { LobShot } from '../src/lib/game/snapshot'
import { createGrenadeArt } from '../src/renderer/src/three/grenades'

/** `WE_GRE2`'s own extent, the same in all 61 map archives
 * (weapons/fire/grenade-centre.md § The art against the centre). */
const GRE2 = [-85, -56, -65, 76, 56, 65]

/** What the art asks of the browser: the archive the hand's models come from,
 * which has none of these, and a canvas to paint a puff's blob on. */
const browser = globalThis as unknown as Record<'window' | 'document', unknown>

let kept: Pick<typeof browser, 'window' | 'document'>

test.beforeAll(() => {
  kept = { window: browser.window, document: browser.document }
  browser.window = { api: { loadModel: () => Promise.resolve({ ok: false, error: 'not in this spec' }) } }
  browser.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) }
})

test.afterAll(() => {
  browser.window = kept.window
  browser.document = kept.document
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
  pose: { pitch: 0, yaw: 0 }
})

/** The art after two of the exe's frames of `shot`: what stands on the scene
 * for it, in game space. */
function drawn(shot: LobShot): { mesh: Mesh | null; box: Box3; puffs: Sprite[]; flame: { y: number }[] } {
  const root = new Group()
  const art = createGrenadeArt(root, (name) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(GRE2, 3))
    const mesh = new Mesh(geometry)
    mesh.name = name
    return mesh
  })
  for (let frame = 0; frame < 2; frame++) art.draw([shot], FRAME_SECONDS * 1.001, (one) => one)
  root.updateMatrixWorld(true)
  const mesh = root.children.find((one): one is Mesh => one instanceof Mesh && one.name !== '') ?? null
  return {
    mesh,
    box: mesh === null ? new Box3() : new Box3().setFromObject(mesh),
    puffs: root.children.filter((one): one is Sprite => one instanceof Sprite && one.visible),
    flame: art.dropletFlames().map((one) => ({ y: one.at.y }))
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

test('R2: a grenade’s smoke is laid on the point it is drawn at', { tag: '@nodata' }, () => {
  const { puffs } = drawn(lying(SKILL.GRENADE))
  expect(puffs.length).toBeGreaterThan(0)
  // exe: weapons/fire/grenade-trail-and-friction.md § The trail is in the
  // CONSTRUCTOR — effect 0x15 hangs on the projectile at an offset of zero on
  // every axis, and its puffs have neither jitter nor gravity (0x486F8D).
  for (const puff of puffs) expect(puff.position.y).toBeCloseTo(-63, 6)
})

test('R2: a fire-rain droplet’s flame burns on its centre', { tag: '@nodata' }, () => {
  const { flame } = drawn(lying(DROPLET))
  expect(flame.length).toBeGreaterThan(0)
  // exe: effects/fire-rain-flame.md § How it follows the droplet — the effect
  // stands on the droplet's centre, a sphere of 128 (0x432232) the ground
  // seats 127 up, and its puffs are shaken by up to 30 a frame (−30..+29).
  // Two frames of it is 60 at most.
  for (const puff of flame) expect(Math.abs(puff.y + 127)).toBeLessThanOrEqual(60)
})
