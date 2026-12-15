// PHASE 002 (app) — A HIT'S FACE, DRAWN: a pig struck by a bullet or a blade
// shows the face the hit sets, on the canvas, in the frame the blow lands.
//
// Both of the exe's routines for a blow landing on a pig end by setting the
// pig's face themselves (`anim/faces.md` in the disasm repo, § When a face is
// drawn again): `Pig::HitByProjectile`'s tail the eyes `rand%5` and the mouth
// `2 + rand%3` (0x478AD9, 0x478AF1), `Pig::HitByHandToHand`'s shut eyes and the
// same mouth (0x4786D1, 0x4786E9). Each setter's `n` draws FACES.MTD's file
// `n + 1` (§ The two setters, 0x441240, 0x4412D0). The arithmetic is pinned in
// unit/face.spec.ts; this is the paint check (docs/testing.md: a debug read is
// not a paint check).
//
// The faces roll off a stream of their own (three/faces.ts). To know which face
// the exe's arithmetic gives, the spec PINS that stream to one roll before the
// blow: every `rand % n` then comes out `floor(ROLL × n)` (lib/game/face/pick.ts,
// `below`), and no blink starts, since one starts only on a nought out of 32
// (0x46DC6B). Then a dummy on the proving ground is struck through the
// controller, the battle is frozen in the frame its health drops, and the head
// is drawn from close by: as it stands, and then with each of the five eyes and
// each of the five mouths put on in turn. The file whose picture is the one
// drawn, pixel for pixel, is the file the scene drew.
//
// Without the hit's tail the face would be the one the clip the blow starts
// rolls, or the one the pig wore before: a thrown pig's clip 38 rolls the mouth
// `2 + rand%3` and then the eyes `rand%4` (0x472AD3), 0.7 giving `eyes003`; a
// healthy pig's roll in the clips it stands in is the grin or the open mouth
// (0x472BFA, 0x472C00), `gobs001` or `gobs004`. Neither is the face asserted.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, holding, press, release, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { DUMMIES_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'
import type { EyesFile, MouthFile } from '../../src/lib/game/face/art'

type Page = import('@playwright/test').Page

/** The roll every face takes while the blow lands. */
const ROLL = 0.7

/** The exe's `rand() % n` off the pinned roll, as the remake draws it
 * (lib/game/face/pick.ts, `below`). */
const rand = (n: number): number => Math.floor(ROLL * n)

/** The five files of each part a plain pig wears (FACES.MTD 001..005; 006 and
 * 007 are the Commando's mask). A setter's `n` is file `n + 1`, so `EYES[n]`
 * (anim/faces.md § The two setters). */
const EYES: EyesFile[] = ['eyes001', 'eyes002', 'eyes003', 'eyes004', 'eyes005']
const MOUTHS: MouthFile[] = ['gobs001', 'gobs002', 'gobs003', 'gobs004', 'gobs005']

/** The eyes setter's `n` for shut eyes (anim/faces.md, the table). */
const SHUT = 1

/** The first dummy (lib/game/provingGround.ts): the player's pig is 0 and the
 * dummies' side follows, so it is pig 1, and it stands at the first spot. */
const DUMMY = 1
const DUMMY_SPOT = DUMMIES_AT[0]
/** The player's pig looking down the strip, toward the dummies: +x. */
const DOWN_THE_STRIP = Math.PI / 2

/** Where the blade is swung from: inside a bayonet's reach
 * (e2e/002/proving-dummies.spec.ts). */
const ARMS_LENGTH = 220
/** …and the rifle fired from: well inside its 9000 of reach
 * (e2e/000/proving-bench-guns.spec.ts). */
const RIFLE_RANGE = 800

/** How far from the head the lens stands, and how far across it the grid of
 * pixels reaches, world units: a pig is 320 tall (lib/game/obstacles.ts). */
const LENS_DISTANCE = 260
const HEAD_REACH = 120
/** Pixels of the grid each way of its centre: dense enough that a mouth
 * seen from beside the head still covers a handful. */
const GRID = 60
/** The fewest pixels a file other than the drawn one must change, from the
 * side read, for the read to tell the files apart at all. */
const TELLS_APART = 20

/** How many pixels one file's picture differed from the frame as drawn. */
interface Swap<File> {
  file: File
  changed: number
}

/** One part's files swapped in, from the side of the head where swapping
 * that part changed the picture most. */
interface PartRead<File> {
  side: number
  spots: number
  swaps: Swap<File>[]
}

interface FaceRead {
  eyes: PartRead<EyesFile>
  mouths: PartRead<MouthFile>
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

/**
 * Pin the face rolls, then watch the dummy's health every frame; the frame it
 * drops, freeze the battle and read its head off the canvas. Resolves with the
 * read; the battle is let go again and the rolls unpinned.
 */
const watchTheHit = (page: Page): Promise<FaceRead> =>
  page.evaluate(
    ({ id, roll, eyes, mouths, distance, reach, grid }) =>
      new Promise<FaceRead>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const face = debug.faces().find((one) => one.id === id)
        if (face === undefined) throw new Error(`pig ${id} has no face drawn`)
        const { name } = face
        const healthOf = (): number => {
          const found = debug.health().find((one) => one.name === name)
          if (!found) throw new Error(`${name} has no health`)
          return found.health
        }
        const before = healthOf()
        debug.pinFaceRolls(roll)
        const through = (m: number[], v: number[]): number[] =>
          [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
        const differing = (a: number[][], b: number[][]): number =>
          a.reduce((count, pixel, i) => (pixel.every((channel, c) => channel === b[i][c]) ? count : count + 1), 0)

        /** The frozen head from eight sides, each with every file put on. */
        const read = (): FaceRead => {
          const head = debug.headAt(id)
          if (!head) throw new Error(`pig ${id} has no head drawn`)
          const total = (swaps: { changed: number }[]): number => swaps.reduce((sum, one) => sum + one.changed, 0)
          let bestEyes: PartRead<EyesFile> | null = null
          let bestMouths: PartRead<MouthFile> | null = null
          for (let side = 0; side < 8; side++) {
            const turn = (side / 8) * 2 * Math.PI
            const eye = {
              x: head.x + Math.cos(turn) * distance,
              y: head.y + distance * 0.25,
              z: head.z + Math.sin(turn) * distance
            }
            const { view, projection, width, height } = debug.lensFrom(eye, head)
            const toPixel = (point: number[]): [number, number] => {
              const clip = through(projection, through(view, [...point, 1]))
              return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
            }
            const [cx, cy] = toPixel([head.x, head.y, head.z])
            const [, top] = toPixel([head.x, head.y + reach, head.z])
            const across = Math.abs(cy - top)
            const spots: [number, number][] = []
            for (let dy = -grid; dy <= grid; dy++) {
              for (let dx = -grid; dx <= grid; dx++) {
                const x = Math.round(cx + (dx / grid) * across)
                const y = Math.round(cy + (dy / grid) * across)
                if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
              }
            }
            debug.paintFace(id)
            const drawn = debug.pixelsFrom(eye, head, spots)
            const seen = {
              eyes: {
                side,
                spots: spots.length,
                swaps: eyes.map((file) => {
                  debug.paintFace(id, file)
                  return { file, changed: differing(drawn, debug.pixelsFrom(eye, head, spots)) }
                })
              },
              mouths: {
                side,
                spots: spots.length,
                swaps: mouths.map((file) => {
                  debug.paintFace(id, undefined, file)
                  return { file, changed: differing(drawn, debug.pixelsFrom(eye, head, spots)) }
                })
              }
            }
            debug.paintFace(id)
            if (bestEyes === null || total(seen.eyes.swaps) > total(bestEyes.swaps)) bestEyes = seen.eyes
            if (bestMouths === null || total(seen.mouths.swaps) > total(bestMouths.swaps)) bestMouths = seen.mouths
          }
          if (bestEyes === null || bestMouths === null) throw new Error('no side was read')
          return { eyes: bestEyes, mouths: bestMouths }
        }

        const deadline = performance.now() + 20_000
        const watch = (): void => {
          try {
            if (healthOf() < before) {
              // The engine stepped the blow and the faces were drawn after it,
              // in the same frame (three/battle.ts, `onFrame`): freeze it there.
              battle.pause(true)
              const seen = read()
              battle.pause(false)
              debug.pinFaceRolls(null)
              resolve(seen)
              return
            }
            if (performance.now() > deadline) {
              debug.pinFaceRolls(null)
              reject(new Error(`${name} was not hurt in 20 s`))
              return
            }
          } catch (error) {
            debug.pinFaceRolls(null)
            reject(error)
            return
          }
          requestAnimationFrame(watch)
        }
        requestAnimationFrame(watch)
      }),
    {
      id: DUMMY,
      roll: ROLL,
      eyes: EYES,
      mouths: MOUTHS,
      distance: LENS_DISTANCE,
      reach: HEAD_REACH,
      grid: GRID
    }
  )

/** The one file of a part whose picture is the drawn one, and that every
 * other file's picture differs from it: what the canvas shows was drawn. */
const expectDrawn = <File extends string>(part: PartRead<File>, wanted: File, what: string): void => {
  const same = part.swaps.filter((one) => one.changed === 0).map((one) => one.file)
  expect(same, `${what}: the files drawn pixel for pixel, of ${JSON.stringify(part)}`).toEqual([wanted])
  for (const { file, changed } of part.swaps) {
    if (file !== wanted) expect(changed, `${what}: ${file} tells apart from ${wanted}`).toBeGreaterThanOrEqual(TELLS_APART)
  }
}

/** Open the proving ground, take `skill` in hand and stand `away` in front of
 * the first dummy, facing it; the dummy is a grunt, its face file for file. */
const standBefore = async (page: Page, skill: number, away: number): Promise<void> => {
  await openBattle(page, PROVING_GROUND)
  const dummy = await page.evaluate((id) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.squads()[1].pigs[id - 1]
  }, DUMMY)
  // A Commando's mask has its own two files (0x4412B0, 0x44135C); Lard's
  // rewrites touch eyes n 0 and mouths n 0 and 1 only (0x441284, 0x44132D,
  // 0x441321), none of the files asserted below.
  expect(dummy.pigClass, 'the dummy is no Commando').not.toBe(4)
  expect(await give(page, skill)).toBe(true)
  await expect.poll(() => holding(page)).toBe(skill)
  await warp(page, DUMMY_SPOT.x - away, DUMMY_SPOT.z, DOWN_THE_STRIP)
  await beginTurn(page)
  await weaponOut(page)
}

test("R1: a pig shot shows HitByProjectile's face on the canvas in the frame after the hit", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await standBefore(page, SKILL.RIFLE, RIFLE_RANGE)
  const watching = watchTheHit(page)
  await press(page, 'fire')
  await release(page, 'fire')
  const seen = await watching
  console.log(`shot: eyes ${JSON.stringify(seen.eyes)}; mouths ${JSON.stringify(seen.mouths)}`)
  // exe: anim/faces.md, the tail of Pig::HitByProjectile — eyes rand%5
  // (0x478AD9), then the mouth 2 + rand%3 (0x478AF1): 3 and 4 off the pinned
  // roll, files eyes004 (wide) and gobs005 (gritted).
  expectDrawn(seen.eyes, EYES[rand(5)], 'the eyes')
  expectDrawn(seen.mouths, MOUTHS[2 + rand(3)], 'the mouth')
  expect(app.errors()).toEqual([])
})

test("R1: a pig struck by a blade shows HitByHandToHand's face on the canvas in the frame after the hit", async ({
  app
}) => {
  test.setTimeout(90_000)
  const { page } = app
  await standBefore(page, SKILL.BAYONET, ARMS_LENGTH)
  const watching = watchTheHit(page)
  await press(page, 'fire')
  await release(page, 'fire')
  const seen = await watching
  console.log(`blade: eyes ${JSON.stringify(seen.eyes)}; mouths ${JSON.stringify(seen.mouths)}`)
  // exe: anim/faces.md, the tail of Pig::HitByHandToHand — shut eyes, n 1
  // (0x4786D1), and the mouth 2 + rand%3 (0x4786E9): files eyes002 and
  // gobs005 (gritted).
  expectDrawn(seen.eyes, EYES[SHUT], 'the eyes')
  expectDrawn(seen.mouths, MOUTHS[2 + rand(3)], 'the mouth')
  expect(app.errors()).toEqual([])
})
