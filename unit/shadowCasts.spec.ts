// PHASE 002 (domain) — WHO casts a shadow this frame, and how the disc is drawn:
// the scene's gather (three/battle/shadows.ts) over a bare core, and the shadow
// art's material (three/shadowArt.ts). Pure, no Electron.
//
// exe: library/shadow.md (disasm repo) — the generic draw 0x45E110 lays a
// projectile's shadow only while its sink flag `[proj+0x84]` is clear
// (0x45E343), the flag the water arm sets with the sink counter `[proj+0x86]`
// (weapons/fire/water-douse.md, 0x437D34 and 0x437D3B); the library draws the
// disc after the whole landscape, among the models by depth, with the depth
// buffer tested LESSEQUAL and written (§ What the library does with it).

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { SKILL } from '../src/lib/game/skills'
import type { FlightShot, HomingShot } from '../src/lib/game/snapshot'
import type { PackState } from '../src/lib/game/jetpack'
import { castShadows } from '../src/renderer/src/three/battle/shadows'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { createShadowArt } from '../src/renderer/src/three/shadowArt'
import type { ShadowCast } from '../src/renderer/src/three/shadowArt'

const GRENADE = 19
/** 34 HOMING MISSILE (lib/game/targeting.ts `HOMING_SKILL`). */
const HOMING = 34

const flight = (id: number, skill: number, sinking: boolean): FlightShot => ({
  id,
  skill,
  fuse: -1,
  x: 1000 + id,
  y: -300,
  z: 2000,
  vx: 0,
  vy: 0,
  vz: 0,
  sinking,
  alpha: sinking ? 120 : 0xff
})

const pack = (doused: boolean, sinking: number): PackState => ({
  x: 3000,
  y: -400,
  z: 3000,
  vx: 0,
  vy: 0,
  vz: 0,
  heading: 0,
  launch: 0,
  age: 40,
  live: true,
  cut: true,
  doused,
  sinking
})

interface Frame {
  bullets?: FlightShot[]
  lobs?: FlightShot[]
  missile?: FlightShot | null
  homing?: HomingShot | null
  pack?: PackState | null
}

/** Run the gather once over a battle holding only these flights, on flat
 * ground, and hand back the casts it gave the art. */
function gather(frame: Frame): ShadowCast[] {
  let drawn: ShadowCast[] = []
  const core = {
    query: { height: () => 0 },
    state: {
      now: {
        target: null,
        acting: 0,
        pigs: [],
        bullets: frame.bullets ?? [],
        lobs: frame.lobs ?? [],
        missile: frame.missile ?? null,
        homing: frame.homing ?? null,
        jetpack: { pack: frame.pack ?? null, pilot: null }
      }
    },
    squad: { members: [] },
    props: { wearing: () => [] },
    mines: { laid: () => [], at: () => [] },
    engine: { alpha: () => 0 },
    // Drawn where the engine has it: the tween's own job is not this spec's.
    tween: { at: (_key: unknown, now: { x: number; y: number; z: number }) => now },
    shadowArt: {
      draw: (casts: readonly ShadowCast[]) => {
        drawn = [...casts]
      }
    }
  } as unknown as SceneCore
  castShadows(core)
  return drawn
}

const whose = (casts: ShadowCast[]): string[] => casts.map((one) => one.of).sort()

test('a bullet, a grenade and the missile in the air each lay one', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § A pickup and a projectile — 0x45E351 lays it for
  // every projectile whose sink flag is clear. The control for the next test.
  const casts = gather({
    bullets: [flight(1, SKILL.RIFLE, false)],
    lobs: [flight(2, GRENADE, false)],
    missile: flight(3, SKILL.GUIDED_MISSILE, false)
  })
  expect(whose(casts)).toEqual(['lob:2', 'missile', 'shot:1'])
})

test('R3 (#678): a grenade’s disc is sized by its centre’s height, 84 across on the ground', { tag: '@nodata' }, () => {
  const lob = (y: number): number => gather({ lobs: [{ ...flight(2, GRENADE, false), y }] })[0].laid.r
  // exe: weapons/fire/grenade-centre.md § The shadow — the disc is handed the
  // centre's height (0x45E34D, 0x45E351), 63 over the ground for one lying on
  // it, its place at the ground (lib/game/lobFlight.ts): d is 0, r = 128/3 =
  // 42, 84 across.
  expect(2 * lob(0)).toBe(84)
  // …and still at the top of the bob it lies in, its centre 70 up.
  expect(2 * lob(-7)).toBe(84)
  // exe: 0x44EC0F — d is the height by 5/512 made whole, so it is 1 from 103
  // up: a place 50 up has the centre at 113, the disc 82 across. Sized by the
  // place, 50 up, it would still be 84.
  expect(2 * lob(-50)).toBe(82)
  // …and its floor is 74 (0x44EBA6..0x44EC47), a quarter of 128 and 5 a side.
  expect(2 * lob(-600)).toBe(74)
})

test('a projectile sinking in water lays none', { tag: '@nodata' }, () => {
  // exe: 0x45E343 — `[proj+0x84]` set returns before the shadow; the douse
  // sets it (weapons/fire/water-douse.md, 0x437D34), `FlightShot.sinking`.
  const casts = gather({
    bullets: [flight(1, SKILL.RIFLE, true), flight(4, SKILL.RIFLE, false)],
    lobs: [flight(2, GRENADE, true)],
    missile: flight(3, SKILL.GUIDED_MISSILE, true)
  })
  expect(whose(casts)).toEqual(['shot:4'])
})

test('the homing missile in the air lays one, the size of its kind, and none once it sinks', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § A pickup and a projectile — the generic draw
  // takes every object of the projectile type (0x45E267) and lays its shadow
  // at 0x45E351 while the sink flag is clear (0x45E343): 34's missile, kind 35
  // (weapons/missiles.md, the rows table), is one like 16's. Its size is twice
  // its collider's radius made whole: kind 35 is a box of 64, corner radius
  // 55.4, size 110 (weapons/fire/collider-by-kind.md § Every kind), so its
  // square is 72 on the ground: r = 36, 110/3 made whole (0x44EBA6).
  const homing = (sinking: boolean): HomingShot => ({ ...flight(5, HOMING, sinking), y: 0, heading: 0 })
  const casts = gather({ homing: homing(false) })
  expect(whose(casts)).toEqual(['homing'])
  expect(casts[0].laid.r).toBe(36)
  // …16's own beside it, unchanged.
  expect(whose(gather({ homing: homing(false), missile: flight(3, SKILL.GUIDED_MISSILE, false) }))).toEqual([
    'homing',
    'missile'
  ])
  // exe: 0x45E343 — doused, it sinks and lays none (lib/game/homing.ts `touch`).
  expect(whose(gather({ homing: homing(true) }))).toEqual([])
})

test('the let-go jetpack lays one in the air and none once the water has it', { tag: '@nodata' }, () => {
  // exe: the pack is a projectile of kind 47 drawn through 0x45E110 once let
  // go (lib/game/jetpack.ts); the douse sets its sink flag and its sink
  // counter `[proj+0x86]` = 25 together (0x437D34, 0x437D3B): the flag is
  // `PackState.doused`, the counter `PackState.sinking` (0x435F8E), which is
  // 24 in the douse's own step and 0 in the last step the pack is up
  // (0x435FF0). The shadow is off on the flag (0x45E343..0x45E34B).
  expect(whose(gather({ pack: pack(false, 0) }))).toEqual(['pack'])
  expect(whose(gather({ pack: pack(true, 24) }))).toEqual([])
  expect(whose(gather({ pack: pack(true, 0) }))).toEqual([])
})

test('the disc is drawn after the ground, tested against and writing the depth', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § What the library does with it — the flush draws
  // the whole landscape first, then the queue the shadow is filed in, by depth
  // among the models (0x10003BC5, 0x10003BE5, 0x10003BEF), the depth buffer
  // tested LESSEQUAL and written. Here: three's transparent pass, which runs
  // after every opaque mesh the ground is drawn with and sorts by distance,
  // with no render order of its own to jump that queue, and the depth tested
  // and written — so a pig or a wall in front covers it.
  const root = new THREE.Group()
  const art = { name: 'shad_org', width: 2, height: 2, rgba: new Uint8Array(16).fill(255) }
  const shadows = createShadowArt(root, art)
  shadows.draw(gather({ lobs: [flight(2, GRENADE, false)] }))
  const meshes = root.children.filter((one): one is THREE.Mesh => one instanceof THREE.Mesh)
  expect(meshes).toHaveLength(1)
  const [mesh] = meshes
  expect(mesh.renderOrder).toBe(0)
  const material = mesh.material as THREE.MeshBasicMaterial
  expect(material.transparent).toBe(true)
  expect(material.depthTest).toBe(true)
  expect(material.depthFunc).toBe(THREE.LessEqualDepth)
  expect(material.depthWrite).toBe(true)
  expect(material.blending).toBe(THREE.NormalBlending)
  shadows.dispose()
})
