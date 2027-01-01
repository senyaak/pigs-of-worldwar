// PHASE 002 — WHAT STANDS BETWEEN THE CAMERA AND THE PIG: it hides him, and with
// the patch `seeThrough` on he is seen through it.
//
// exe: weapons/fire/blast-visual-row.md § The camera does NOT avoid walls. The
// camera's code (0x49E000..0x4A6000) asks the world nothing but the ground's
// height, so in the shipped game a wall is drawn whole and hides the pig (#1342).
//
// The fade is what play asked for, a patch that is off (lib/game/patches.ts):
//
// Play: "здание не просвечивает когда свинья внутри", and then "там
// полупрозрачность — в exe посмотри." He is right that the original has one, and
// this is what it is (objects/buildings.md § It goes SEE-THROUGH when the pig
// you watch is inside it). The draw loop picks one of twelve draw arms by the
// body's type (0x44e441, 0x44e45a). The BUILDING's arm (0x44e486) asks whether
// the pig the camera watches is inside this building (0x44e48a); if it is, it
// hands the building to the transparency hook (0x44e493), and then draws it
// either way (0x44e49e).
//
// `[0x53804c]` is `_d3d.dll`'s `afForceTransparencyOff`, resolved by name at
// 0x4ac916, and `[pig+0x170]` is what a pig has ENTERED — the same field the pig's
// own vtable slot +0x20 delegates through. So the original's rule is: the building
// the camera's pig is inside is drawn through the transparency hook.
//
// Two things it is NOT. The PC wrapper's hook is a stub — `afForceTransparencyOff`
// stores its argument at `[0x11c94838]` and nothing in the DLL ever reads it back
// (both writes found, no readers). And the semi-transparency is not in the ART
// either: the PSX palette bit is set in 6 of CAMP's 191 textures and not one of
// them belongs to the house or the shelter.
//
// And CAMP's house is not a BUILDING at all — it is eighteen scenery pieces
// (lib/game/breakable.ts) — so the exe's rule would not cover the case play is
// standing in. What the patch does is the general version of it: whatever stands
// between the camera and the pig goes see-through (lib/game/seeThrough.ts,
// three/props.ts).

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { warp } from '../controller'
import { parsePog } from '../../src/lib/formats/pog'
import { parsePmg } from '../../src/lib/formats/pmg'
import { HEIGHT_SCALE, TerrainQuery } from '../../src/lib/game/terrain'
import { boxOf, isSolid } from '../../src/lib/game/obstacles'
import { isTilted } from '../../src/lib/game/ramps'
import {
  crossedBy,
  crossedTowards,
  crosses,
  sightBlockers,
  silhouetteOf
} from '../../src/lib/game/seeThrough'
import { PIG_HEIGHT, PIG_HOLD } from '../../src/lib/game/obstacles'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

type Page = import('@playwright/test').Page

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))
const CAMP = parsePog(mapFile('CAMP.POG'))

const GRENADE = 19

/** Inside CAMP's house: the middle of its floor, record 48's own spot. */
const INDOORS = { x: -7680, z: -1024 }

test('a segment through a wall crosses it, and one along the wall does not', () => {
  // The wall play walks through the door of: STW04_D2, 64 thick and 512 either
  // way, at yaw 270.
  const door = CAMP.find((object) => object.name === 'STW04_D2')!
  const box = boxOf(door)
  const middle = { x: door.x, y: -door.y * HEIGHT_SCALE, z: door.z }

  // Straight through it, from either side.
  expect(
    crosses(box, { ...middle, x: middle.x - 900 }, { ...middle, x: middle.x + 900 }),
    'through the wall'
  ).toBe(true)
  // …and past it, a thousand units off to the side of a box that is 512 long.
  expect(
    crosses(box, { ...middle, x: middle.x - 900, z: middle.z + 1200 }, { ...middle, z: middle.z + 1200 }),
    'wide of the wall'
  ).toBe(false)
  // Nor does a segment that stops short of it count.
  expect(
    crosses(box, { ...middle, x: middle.x - 900 }, { ...middle, x: middle.x - 600 }),
    'stopping short'
  ).toBe(false)

  // A box is ORIENTED and the slab test is done in its own frame. The door's
  // record yaw is 270°, which `modelRotationY` turns into a half — so its own axes
  // are the world's, negated, and the crossing above is along its thin side.
  expect(Math.abs(Math.cos(box.turn) + 1), 'the door is turned a half').toBeLessThan(1e-5)
  expect(box.halfX * 2, 'and it is 64 thick').toBe(64)
})

test('the eye above the house sees it in the way, and out on the path it does not', () => {
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const blockers = sightBlockers(CAMP)
  expect(blockers.length, 'CAMP has boxes to look through').toBeGreaterThan(20)

  const ground = (at: { x: number; z: number }): number => query.height(at.x, at.z)
  // The camera sits behind and above; from up there the roof is between it and a
  // pig standing on the floor.
  const eye = { x: INDOORS.x + 2600, y: ground(INDOORS) - 1400, z: INDOORS.z + 2600 }
  const inside = { x: INDOORS.x, y: ground(INDOORS) - 160, z: INDOORS.z }
  const hidden = crossedBy(blockers, eye, inside)
  expect(hidden.length, 'nothing hides a pig indoors').toBeGreaterThan(0)
  // …and every one of them is the house, not a tree the other side of the map.
  const names = hidden.map(
    (id) => CAMP.find((object) => object.id === id)!.name.toUpperCase()
  )
  expect(names.every((name) => /^ST[FRWS]/.test(name)), `hid ${names.join(', ')}`).toBe(true)

  // Out in the open — the training ground's green path — the same eye sees clear.
  const open = { x: 3000, y: ground({ x: 3000, z: 3000 }) - 160, z: 3000 }
  const clearEye = { x: open.x + 2600, y: open.y - 1400, z: open.z + 2600 }
  expect(crossedBy(blockers, clearEye, open), 'the open path is not hidden').toEqual([])
})

const fadedCount = (page: Page): Promise<number> =>
  page.evaluate(() => window.pow!.debug!.props().faded)
const cameraAt = (page: Page): Promise<{ x: number; y: number; z: number }> =>
  page.evaluate(() => window.pow!.debug!.camera())

/** Step until the chase has glided up behind the pig and stands: within a unit
 * of where it was three frames before. */
async function chaseAtRest(page: Page): Promise<void> {
  const seen: { x: number; y: number; z: number }[] = []
  await advanceUntil(page, 'the chase camera at rest', async () => {
    seen.push(await cameraAt(page))
    if (seen.length <= 3) return false
    const [was, now] = [seen[seen.length - 4], seen[seen.length - 1]]
    return Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z) < 1
  })
}

/** Switch the patch that fades what hides the pig, for the battle that is up. */
const fadeOn = (page: Page, on: boolean): Promise<void> =>
  page.evaluate((live) => window.pow!.debug!.seeThrough(live), on)

/** A pig this far past a thing, straight down the camera's line, is behind it. */
const BEHIND = 250

/** The pig with something of each sort before him: inside the house, whose wall
 * is on the camera's side, and behind a fir and a dummy, his back to them. */
const HIDERS = ['TREEP', 'DUMMY'].map((name) => CAMP.find((one) => one.name === name)!)
const HIDDEN = [
  { what: 'the house', ...INDOORS, hider: /^ST/, whole: true },
  ...HIDERS.map((one) => ({
    what: one.name,
    x: one.x,
    z: one.z + BEHIND,
    hider: new RegExp(`^${one.name}$`),
    whole: false
  }))
]

/** How many pixels the acting pig changes in the picture the camera has now: as
 * it is drawn, and with these records left out of it. */
const pigPixels = (page: Page, without: readonly number[]): Promise<{ drawn: number; bare: number }> =>
  page.evaluate((left) => {
    const debug = window.pow!.debug!
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const spots: [number, number][] = []
    for (let y = 0; y < height; y++) {
      for (let x = Math.floor(width / 4); x < (width * 3) / 4; x++) spots.push([x, y])
    }
    const count = (gone: readonly number[]): number => {
      debug.paintActing(true)
      const on = debug.pixelsFrom(eye, at, spots, gone)
      debug.paintActing(false)
      const off = debug.pixelsFrom(eye, at, spots, gone)
      debug.paintActing(true)
      return on.filter((one, i) => one.reduce((sum, c, k) => sum + Math.abs(c - off[i][k]), 0) > 10).length
    }
    return { drawn: count([]), bare: count(left) }
  }, without)

test('R1 (#1342): a wall, a tree or a piece of scenery before the pig is drawn whole and hides him', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  const blockers = sightBlockers(CAMP)
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  for (const { what, x, z, hider, whole } of HIDDEN) {
    await warp(page, x, z, 0)
    await chaseAtRest(page)
    const camera = await cameraAt(page)
    const eye = { x: camera.x, y: -camera.y, z: -camera.z }
    const between = crossedTowards(
      blockers,
      eye,
      silhouetteOf(eye, { x, y: query.height(x, z), z }, PIG_HEIGHT, PIG_SIDE, PIG_HOLD / 2)
    )
    const names = between.map((id) => CAMP.find((one) => one.id === id)!.name)
    expect(names.some((name) => hider.test(name)), `${what} is before the pig, not ${names.join(', ')}`).toBe(true)

    // exe: weapons/fire/blast-visual-row.md, 0x49E000..0x4A6000 — nothing fades.
    expect(await fadedCount(page), `${what} is faded`).toBe(0)
    const solid = await pigPixels(page, blockers.map(({ id }) => id))
    await page.screenshot({ path: `test-results/seethrough/hidden-${what.replace(' ', '-')}.png` })

    // R3: the same look with the patch on, and he shows through.
    await fadeOn(page, true)
    await advanceUntil(page, `${what} see-through`, async () => (await fadedCount(page)) > 0)
    const faded = await pigPixels(page, [])
    await page.screenshot({ path: `test-results/seethrough/faded-${what.replace(' ', '-')}.png` })
    await fadeOn(page, false)
    await advance(page, 40)
    expect(await fadedCount(page), 'the patch off again').toBe(0)

    console.log(`${what}: ${solid.drawn} of ${solid.bare} pixels of the pig, ${faded.drawn} with the patch on`)
    expect(solid.bare, 'the pig is in the picture').toBeGreaterThan(500)
    // A house wall has no hole; a fir has gaps between its leaves, and a dummy is thin.
    if (whole) expect(solid.drawn, `the pig shows through ${what}`).toBe(0)
    else expect(solid.drawn, `${what} hides too little of the pig`).toBeLessThan(solid.bare * 0.6)
    expect(faded.drawn, `the patch shows the pig through ${what}`).toBeGreaterThan(solid.drawn + solid.bare * 0.2)
  }
  expect(app.errors()).toEqual([])
})

test('R3 (#1342): with the patch on the app fades the house round a pig inside it, and nothing in the open', async ({
  app
}) => {
  const { page } = app
  await openBattle(page)
  await fadeOn(page, true)
  // Out on the map first: nothing between the camera and the pig.
  await holdClock(page)
  await warp(page, 3000, 3000, 0)
  await chaseAtRest(page)
  expect(await fadedCount(page), 'something was faded in the open').toBe(0)

  // …and inside the house, where the camera has nowhere to swing to.
  await warp(page, INDOORS.x, INDOORS.z, 0)
  await advanceUntil(page, 'the house see-through', async () => (await fadedCount(page)) > 0)

  // The fade is over everything (three/addedOrder.ts): a grenade's figure beside the pig
  // shows through the wall as the pig does. The remake's own, as the fade is.
  expect(
    await page.evaluate(
      ({ skill, x, z }) => window.pow!.debug!.letFall(skill, x, z, 60),
      { skill: GRENADE, x: INDOORS.x, z: INDOORS.z - 250 }
    )
  ).not.toBeNull()
  await advanceUntil(page, 'its figure', () => page.evaluate(() => window.pow!.debug!.marks().length > 0))
  expect(await fadedCount(page), 'the house still see-through').toBeGreaterThan(0)
  const { camera, mark } = await page.evaluate(() => {
    const debug = window.pow!.debug!
    return { camera: debug.camera(), mark: debug.marks()[0] }
  })
  // The faded ones are among those between this camera and the pig. An eye with one of them
  // alone before the figure looks at it through that one; the boxes are in the
  // game's space, Y down and z the other way.
  const blockers = sightBlockers(CAMP)
  const down = (at: { x: number; y: number; z: number }): typeof at => ({ x: at.x, y: -at.y, z: -at.z })
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const body = { x: INDOORS.x, y: query.height(INDOORS.x, INDOORS.z), z: INDOORS.z }
  const faded = crossedTowards(blockers, down(camera), silhouetteOf(down(camera), body, PIG_HEIGHT, PIG_SIDE, PIG_HOLD / 2))
  const around = Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16)
  const eyes = [0, 100, 300, 600, 1000]
    .flatMap((up) =>
      around.map((turn) => ({
        x: mark.x + Math.cos(turn) * 1700,
        y: mark.y + up,
        z: mark.z + Math.sin(turn) * 1700
      }))
    )
    .filter((eye) => {
      const between = crossedBy(blockers, down(eye), down(mark))
      return between.length === 1 && faded.includes(between[0])
    })
  expect(eyes.length, 'no eye has only the faded wall before the figure').toBeGreaterThan(0)
  const through = await page.evaluate(
    ({ eyes, mark }) => {
      const debug = window.pow!.debug!
      let best = 0
      for (const eye of eyes) {
        const { width, height } = debug.lensFrom(eye, mark)
        const spots: [number, number][] = []
        for (let y = -30; y <= 30; y++) for (let x = -30; x <= 30; x++) spots.push([width / 2 + x, height / 2 + y])
        const on = debug.pixelsFrom(eye, mark, spots)
        debug.paintMarks(false)
        const off = debug.pixelsFrom(eye, mark, spots)
        debug.paintMarks(true)
        const changed = on.filter((one, i) => one.reduce((sum, c, k) => sum + Math.abs(c - off[i][k]), 0) > 10)
        best = Math.max(best, changed.length)
      }
      return best
    },
    { eyes, mark }
  )
  console.log(`${through} pixels of the figure through the wall`)
  expect(through, 'the wall hides the figure').toBeGreaterThan(20)

  // Back out, and it goes solid again — the fade is per frame, not a one-way door.
  await warp(page, 3000, 3000, 0)
  await advanceUntil(page, 'nothing faded in the open again', async () => (await fadedCount(page)) === 0)

  expect(app.errors()).toEqual([])
})

test('a RAMP is never in the way, and only what COVERS the pig fades', () => {
  // Play: "просвечивание включается на рампе — не должно, ведь она за свином, не
  // между ним и камерой." A ramp's box is the whole triangular prism
  // (lib/game/ramps.ts), so a pig on its LOW end has its middle well below the
  // box's top and a camera behind and above looks down THROUGH the slab to reach
  // it. What you stand on is never between you and anything.
  const ramps = CAMP.filter((one) => isTilted(one) && isSolid(one))
  expect(ramps.length, 'CAMP carries ramps').toBeGreaterThan(0)
  const blockers = sightBlockers(CAMP)
  for (const ramp of ramps) {
    expect(blockers.some((box) => box.id === ramp.id), `${ramp.name} #${ramp.id} still fades`).toBe(
      false
    )
  }

  // …and the other half, which is the same dummy seen from two sides. Play:
  // "манекен пропадает когда я подхожу вплотную", and then "всё ещё становятся
  // прозрачными вещи, которые не перекрывают свина — то есть стоят не между ним
  // и камерой." A box is in the way when it covers HALF his silhouette, and a
  // box beside him covers none of it.
  const dummy = CAMP.find((one) => one.name.toUpperCase() === 'DUMMY')!
  const target = boxOf(dummy)
  expect(blockers.some((one) => one.id === dummy.id), 'a dummy blocks sight at all').toBe(true)
  // The camera behind (+z) and above, the way the chase rig stands.
  type Spot = { x: number; y: number; z: number }
  const look = (feet: { x: number; z: number }): { eye: Spot; body: Spot } => {
    const body = { x: feet.x, y: target.bottom, z: feet.z }
    return { eye: { x: body.x, y: body.y - 1000, z: body.z + 2200 }, body }
  }
  const seen = (feet: { x: number; z: number }): number[] => {
    const { eye, body } = look(feet)
    return crossedTowards(
      blockers,
      eye,
      silhouetteOf(eye, body, PIG_HEIGHT, PIG_SIDE, PIG_HOLD / 2)
    )
  }

  // Standing the far side of it: the dummy is between him and the camera.
  expect(seen({ x: target.x, z: target.z - 400 }), 'the dummy in front of him').toContain(dummy.id)
  // …and standing BESIDE it, close enough to swing at, it hides nothing.
  const beside = { x: target.x + 300, z: target.z }
  expect(seen(beside), 'a dummy at his shoulder').not.toContain(dummy.id)
  // And this is exactly what the margin used to do: grown by half a tile the
  // very same box counts as being in front of him.
  const { eye, body } = look(beside)
  expect(
    crossedTowards(blockers, eye, silhouetteOf(eye, body, PIG_HEIGHT, PIG_SIDE, PIG_HOLD / 2), 256),
    'the old margin is what faded it'
  ).toContain(dummy.id)
})
