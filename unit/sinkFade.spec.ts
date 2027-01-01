// PHASE 002 (domain) — a round, a lob and a missile the water has put out FADE
// as they sink (#1119): the alpha the battle hands the scene, step by step, and
// what the scene's art makes of it on the mesh. Pure, no Electron: the whole
// headless battle, and the arts over a bare root. The canvas is
// e2e/002/sink-fade.spec.ts's.
//
// exe: `weapons/fire/water-douse.md` § Step by step (disasm repo) — the generic
// draw gives a model an alpha of 0xFF (0x45E1D2), and a doused projectile's the
// sink count `[+0x86]` times five (0x45E1DD..0x45E1F7). The douse sets the count
// to 25 (0x437D3B) and its own step already takes one off (0x435FA1), so the
// pictures of steps 1..25 have 120, 115, … 5, 0, and on the 26th it is gone.

import { test, expect } from '@playwright/test'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three'
import type { Material } from 'three'

import { missionColoursFor } from '../src/lib/game/missionColours'
import { SKILL } from '../src/lib/game/skills'
import type { FlightShot, LobShot } from '../src/lib/game/snapshot'
import { createGrenadeArt } from '../src/renderer/src/three/grenades'
import { createRocketArt } from '../src/renderer/src/three/rocketArt'
import { createBulletArt } from '../src/renderer/src/three/shots'
import { shotBattle } from './shotBattle'
import type { ShotBattle } from './shotBattle'

const ROCKET = 15

/** exe: 0x45E1DD..0x45E1F7 — steps 1..25 of the sink. */
const ALPHAS = Array.from({ length: 25 }, (_, k) => 120 - 5 * k)

/** A little down, in the aim's 4096ths: from the muzzle into the water past the shore. */
const DOWN = -128

/** Each kind of thing sent into open water, and where the snapshot has it. */
const FLIGHTS: { what: string; send: (one: ShotBattle) => void; shot: (one: ShotBattle) => FlightShot | null }[] = [
  {
    what: 'a grenade',
    send: ({ engine }) => void engine.grenades.drop(SKILL.GRENADE, { x: 0, y: -2000, z: 3000 }, 0, 0, 0),
    shot: ({ now }) => now().lobs[0] ?? null
  },
  {
    what: "a 15 ROCKET's round",
    send: ({ engine, shooter }) => {
      shooter.holding = ROCKET
      engine.shots.fire(shooter, DOWN)
    },
    shot: ({ now }) => now().bullets[0] ?? null
  },
  {
    what: 'a 16 GUIDED MISSILE',
    send: ({ engine, shooter }) => void engine.guided.launch(shooter, DOWN),
    shot: ({ now }) => now().missile
  }
]

for (const { what, send, shot } of FLIGHTS) {
  test(`R1 (#1119): ${what} goes to the scene solid in flight, then at 120 down to 0 over its 25 steps of sinking`, { tag: '@nodata' }, () => {
    const one = shotBattle({ shore: 100 })
    send(one)
    one.until('it is in the air', () => shot(one) !== null, 5)
    const flown = new Set<number>()
    one.until(
      'the water has it',
      () => {
        const at = shot(one)
        if (at === null) throw new Error(`${what} was gone before it sank`)
        if (!at.sinking) flown.add(at.alpha)
        return at.sinking
      },
      20
    )
    // exe: 0x45E1D2 — nothing fades it before the douse.
    expect([...flown]).toEqual([0xff])
    const seen = new Map<number, number>()
    for (let at = shot(one); at !== null; at = shot(one)) {
      // One alpha for each depth: a step of the battle's may be less than one
      // of the exe's.
      seen.set(at.y, at.alpha)
      one.step()
    }
    expect([...seen.values()]).toEqual(ALPHAS)
  })
}

/** What the art asks of the browser: the archive the hand's models come from,
 * which has none of these. */
const browser = globalThis as unknown as Record<'window', unknown>
let kept: unknown

test.beforeAll(() => {
  kept = browser.window
  browser.window = { api: { loadModel: () => Promise.resolve({ ok: false, error: 'not in this spec' }) } }
})

test.afterAll(() => {
  browser.window = kept
})

/** What a model is cut at: 8 of 255 (three/modelMesh.ts, `ALPHA_CUT`). */
const CUT = 8 / 255

/** A map's model as three/props.ts hands it out: every mesh of one name over
 * the same geometry and the same materials. */
const shop = (): { shared: MeshBasicMaterial[]; spawn: (name: string) => Mesh } => {
  const shared = [new MeshBasicMaterial({ alphaTest: CUT }), new MeshBasicMaterial({ alphaTest: CUT })]
  const geometry = new BoxGeometry()
  return {
    shared,
    spawn: (name) => {
      const mesh = new Mesh(geometry, shared)
      mesh.name = name
      return mesh
    }
  }
}

const shotAt = (id: number, skill: number, alpha: number): LobShot => ({
  id,
  skill,
  fuse: -1,
  x: 1000 * id,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  sinking: alpha !== 0xff,
  alpha,
  pose: { pitch: 0, yaw: 0 }
})

/** The materials the mesh drawn at shot `id`'s place wears. */
const wornBy = (root: Group, id: number): Material[] => {
  const mesh = root.children.find((one): one is Mesh => one instanceof Mesh && one.visible && one.position.x === 1000 * id)
  if (mesh === undefined) throw new Error(`nothing is drawn for shot ${id}`)
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material]
}

const ARTS: {
  what: string
  skill: number
  make: (root: Group, spawn: (name: string) => Mesh) => { draw(live: readonly LobShot[], where: (shot: FlightShot) => FlightShot): void }
}[] = [
  { what: 'grenade', skill: SKILL.GRENADE, make: (root, spawn) => createGrenadeArt(root, missionColoursFor('CAMP'), spawn) },
  { what: 'rocket', skill: ROCKET, make: (root, spawn) => createRocketArt(root, spawn) },
  { what: "rifle's round", skill: SKILL.RIFLE, make: (root) => createBulletArt(root) }
]

for (const { what, skill, make } of ARTS) {
  test(`R1 (#1119): a sinking ${what} is drawn at its alpha, and another of its kind beside it stays solid`, { tag: '@nodata' }, () => {
    const root = new Group()
    const art = make(root, shop().spawn)
    const draw = (...live: LobShot[]): void => art.draw(live, (one) => one)
    draw(shotAt(1, skill, 0xff), shotAt(2, skill, 0xff))
    const solid = wornBy(root, 2)
    expect(wornBy(root, 1)).toEqual(solid)
    for (const alpha of ALPHAS) {
      draw(shotAt(1, skill, alpha), shotAt(2, skill, 0xff))
      for (const one of wornBy(root, 1)) {
        // exe: 0x45E1DD..0x45E1F7 — the count times five, of 255.
        expect(one.opacity).toBeCloseTo(alpha / 255, 9)
        expect(one.transparent).toBe(true)
        // Three cuts a fragment whose alpha is under the test: a fading model
        // has to stay over it to be seen at all.
        if (alpha > 0) expect(one.alphaTest).toBeLessThan(one.opacity)
      }
      for (const [at, one] of wornBy(root, 2).entries()) {
        expect(one).toBe(solid[at])
        expect(one.opacity).toBe(1)
        expect(one.transparent).toBe(false)
      }
    }
    // The sunk one gone, whatever is drawn next is solid again.
    draw(shotAt(2, skill, 0xff), shotAt(3, skill, 0xff))
    for (const id of [2, 3]) for (const [at, one] of wornBy(root, id).entries()) expect(one).toBe(solid[at])
  })
}
