// PHASE 002 (domain) — what a LAID mine looks like, and to whom, from the lay
// to the plant. Pure, no Electron: the engine's list and the scene's art over a
// bare group.
//
// exe: weapons/laid-mine-draw.md — skills 35 and 36 spawn a projectile of kind
// 38 or 39 whose id is kind + 0x184 (0x431F8A), so ids 426 and 427, and the
// object name table 0x4D9680 points both at `WE_APMIN`. The constructor makes
// it drawn (0x4321E6) and nothing clears that while it lies; the projectile's
// draw 0x45E110 reads no team, class, camera or pig on turn. Once the turn's end
// plants it, the object is deleted on the world's next step
// (0x4A8985..0x4A899F), and what is left is the tile bit, which only the
// class-gated ground reveal pictures.

import { test, expect } from '@playwright/test'
import { Group, Mesh } from 'three'

import { NO_POSE } from '../src/lib/game/pose'
import { SPAWNED_MODELS, projectileModel } from '../src/lib/game/ammo'
import { createMines } from '../src/lib/game/mines'
import { weaponModelName } from '../src/lib/game/weapons'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import { createMineArt } from '../src/renderer/src/three/mineArt'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

const MINE = 35
const AP_MINE = 36
/** A SAPPER (class 5) and a GRUNT (class 0): the one detects mines, the other
 * does not (lib/game/mines.ts, `detectsMines`). */
const SAPPER = 5
const GRUNT = 0

const pigAt = (x: number, z: number, id: number, pigClass: number): Pig =>
  ({
    id,
    name: 'PIG',
    index: 0,
    health: 80,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass,
    record: pigClass,
    gone: false,
    drop: null
  }) as unknown as Pig

const field = (): { mines: ReturnType<typeof createMines>; pigs: Pig[] } => {
  const pigs: Pig[] = []
  const mines = createMines(
    {
      ...NO_SHELLS,
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      random: () => 0,
      // A pure spec draws nobody, so a charge falls back on the feet.
      pose: NO_POSE
    },
    () => undefined
  )
  return { mines, pigs }
}

/** The scene's mine art over a bare group, with a spawn that hands back a mesh
 * named for the model asked — the map archive's part, which e2e/002 measures. */
const scene = (): { root: Group; art: ReturnType<typeof createMineArt>; asked: string[] } => {
  const root = new Group()
  const asked: string[] = []
  const art = createMineArt(root, (name) => {
    asked.push(name)
    const mesh = new Mesh()
    mesh.name = name
    return mesh
  })
  return { root, art, asked }
}

test('35 and 36 lie as WE_APMIN, out of the map, and not as the hand’s mine', { tag: '@nodata' }, () => {
  // exe: weapons/laid-mine-draw.md, 0x431F8A — id = kind + 0x184, kinds 38 and
  // 39 are ids 0x1AA and 0x1AB; the name table 0x4D9680 points both at
  // `WE_APMIN` (the string at 0x4D9F24).
  expect(projectileModel(MINE)).toBe('WE_APMIN')
  expect(projectileModel(AP_MINE)).toBe('WE_APMIN')
  // …and the hand holds `WE_MINE` (weapons/hand-models.md), which is the point.
  expect(weaponModelName(MINE)).toBe('WE_MINE')
  // exe: 0x45E3A0 → 0x45E3D3 → 0x4A6D00 — the builder looks it up in the MAP's
  // own archive, and no POG record places one, so the map loader is told.
  expect(SPAWNED_MODELS).toContain('WE_APMIN')
})

test('a laid mine is drawn as WE_APMIN where it lies, whoever laid it', { tag: '@nodata' }, () => {
  const { mines, pigs } = field()
  // Two pigs a map apart, of different squads — one of them a grunt, which a
  // class gate would have refused. The laid record keeps no layer at all.
  const sapper = pigAt(256, 256, 1, SAPPER)
  const enemy = pigAt(-2304, -2304, 2, GRUNT)
  pigs.push(sapper, enemy)
  expect(mines.lay(sapper, MINE)).toBe(true)
  expect(mines.lay(enemy, AP_MINE)).toBe(true)
  // exe: 0x45E110 reads no team, class, camera or pig on turn — and the list
  // the scene is handed carries nothing such a gate could ask: the way it
  // faces is its layer's (0x47B31B), and names nobody.
  for (const one of mines.laid()) expect(Object.keys(one).sort()).toEqual(['arming', 'heading', 'skill', 'x', 'y', 'z'])

  const { root, art, asked } = scene()
  art.draw([], mines.laid())
  // exe: 0x431F8A and 0x4D9680 — both rows are `WE_APMIN`.
  expect(asked).toEqual(['WE_APMIN', 'WE_APMIN'])
  const drawn = art.laid()
  expect(drawn.map((one) => one.name)).toEqual(['WE_APMIN', 'WE_APMIN'])
  expect(root.children).toHaveLength(2)
  // Where each lies, on x and z: the mesh's own node, not the engine's word.
  for (const [i, one] of mines.laid().entries()) {
    expect(drawn[i].at.x).toBe(one.x)
    expect(drawn[i].at.z).toBe(one.z)
  }
  expect(art.tripped(), 'none of them is a trodden one').toBe(0)
})

test('once the turn’s end plants it, nothing of the mine is drawn', { tag: '@nodata' }, () => {
  const { mines, pigs } = field()
  const sapper = pigAt(256, 256, 1, GRUNT)
  pigs.push(sapper)
  mines.lay(sapper, MINE)
  const { root, art } = scene()
  art.draw(mines.at(), mines.laid())
  expect(art.shown()).toBe(1)

  // The layer walks clear of its 512 and the turn ends: it plants.
  sapper.position.x = 9000
  mines.bedAll()
  expect(mines.buried(256, 256), 'it planted rather than being refused').toBe(true)
  expect(mines.live(), 'nothing is counting down').toBe(0)
  // exe: 0x4A8985..0x4A899F — the planted object is deleted on the world's next
  // step, and nothing records who laid it: no model, no node.
  art.draw(mines.at(), mines.laid())
  expect(art.shown()).toBe(0)
  expect(art.laid()).toEqual([])
  expect(root.children).toHaveLength(0)
  // …and its tile is plain ground to the layer, a grunt, even standing by it;
  // only a detector's 3×3 reveal pictures it (scanner/visibility.md, 0x4768ED).
  sapper.position.x = 256
  expect(mines.revealed([sapper])).toEqual([])
  expect(mines.revealed([pigAt(256, 256, 3, SAPPER)])).toHaveLength(1)
})

test('a laid mine’s mesh can be taken off the picture and put back', { tag: '@nodata' }, () => {
  // The paint check's with and without (e2e/002/laid-mine-model.spec.ts).
  const { mines, pigs } = field()
  const sapper = pigAt(256, 256, 1, SAPPER)
  pigs.push(sapper)
  mines.lay(sapper, MINE)
  const { root, art } = scene()
  art.draw([], mines.laid())
  art.showLaid(false)
  art.draw([], mines.laid())
  expect(root.children.every((mesh) => !mesh.visible)).toBe(true)
  art.showLaid(true)
  expect(root.children.every((mesh) => mesh.visible)).toBe(true)
})
