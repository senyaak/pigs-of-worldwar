// PHASE 002 (app) — A PIG'S FACE ROLLS, AND THE DRAWN ONE IS WHAT CHANGES.
//
// The exe draws every battle pig's eyes and mouth out of `Chars/FACES.MTD` and
// rolls them at each clip start and each blink's end (`anim/faces.md` in the
// disasm repo, the picker 0x472A20). The picker's arms are pinned in
// unit/face.spec.ts, and so are a speaking pig's lips (0x472D00); here the
// textures the pig's face groups are drawn in are read off its materials
// (`pow.debug.faces`), on the shipped maps' own pigs.

import { expect, test } from '../app'
import { landed } from '../controller'
import { openBattle, Opening } from '../load'

type Page = import('@playwright/test').Page

interface DrawnFace {
  id: number
  name: string
  eyes: string[]
  gob: string[]
}

const faces = (page: Page): Promise<DrawnFace[]> => page.evaluate(() => window.pow!.debug!.faces())

/** A pig whose face is drawn file for file — not a Commando (class 4, whose
 * mask has its own two files) and not Lard (skin 6) — and, when asked, not the
 * acting pig. */
const plainPig = async (page: Page, notActing: boolean): Promise<DrawnFace> => {
  const squads = await page.evaluate(() => window.pow!.debug!.squads())
  const acting = await page.evaluate(() => window.pow!.debug!.hud().pig)
  const plain = new Set(
    squads
      .filter((side) => side.skin !== 6)
      .flatMap((side) => side.pigs)
      .filter((pig) => pig.pigClass !== 4 && !(notActing && pig.name === acting))
      .map((pig) => pig.name)
  )
  const pig = (await faces(page)).find((one) => plain.has(one.name) && one.eyes.length > 0 && one.gob.length > 0)
  if (!pig) throw new Error('CAMP fields no plain pig with a face')
  return pig
}

test('a pig under its canopy wears wide eyes over the flat mouth', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'CAMP', Opening.Dropping)
  const under = new Set(
    (await page.evaluate(() => window.pow!.debug!.dropIn().pigs)).filter((one) => one.canopy).map((one) => one.name)
  )
  const pig = await plainPig(page, false)
  expect(under.has(pig.name), `${pig.name} is coming down under a canopy`).toBe(true)
  const drawn = (await faces(page)).find((one) => one.id === pig.id)
  if (!drawn) throw new Error(`${pig.name} is no longer drawn`)
  // exe: anim/faces.md, 0x472BC4 — clip 82 is eyes 3, mouth 1: files eyes004
  // and gobs002. A blink (0x472DA0) shuts the eyes, eyes002, and leaves the
  // mouth; nothing else is drawn on a pig under a canopy.
  for (const gob of drawn.gob) expect(gob, 'the flat mouth').toBe('gobs002')
  for (const eyes of drawn.eyes) expect(['eyes004', 'eyes002'], 'wide eyes, or a blink').toContain(eyes)
})

test('a poisoned pig looks ill: pained eyes over a frown, and its skin stays its own', async ({ app }) => {
  // A roll comes about every 2.4 s at 15 frames a second and half of them are
  // the ill face, so the wait below is 40 s for a miss of about 0.5^16; the
  // test's own budget stands over it with the load beside it.
  test.setTimeout(60_000)
  const { page } = app
  // LIBERATE fields two sides; CAMP's training squad is the one acting pig.
  await openBattle(page, 'LIBERATE')
  const pig = await plainPig(page, true)
  // Healthy and clean, a standing pig's roll is relaxed eyes and a grin or its
  // own eyes and an open mouth (exe: 0x472BFA, 0x472C00) — gobs001 or gobs004,
  // never the frown.
  for (const gob of pig.gob) expect(['gobs001', 'gobs004'], `${pig.name}'s healthy mouth`).toContain(gob)

  await page.evaluate((id) => window.pow!.debug!.poison(id), pig.id)
  // Poisoned at any health, half its rolls come out pained eyes over a frown
  // (exe: bit 8 tested at 0x472BE9 and 0x472C0E, the arm 0x472C4F), and a roll
  // comes about every 36 frames (0x46DC6B). Watched in the page, every frame,
  // until the face shows; whatever else is drawn meanwhile is collected.
  const seen = await page.evaluate(
    (id) =>
      new Promise<string[]>((resolve, reject) => {
        const drawn = new Set<string>()
        const deadline = performance.now() + 40_000
        const look = (): void => {
          const face = window.pow!.debug!.faces().find((one) => one.id === id)
          if (!face) {
            reject(new Error(`pig ${id} is no longer drawn`))
            return
          }
          const pair = `${face.eyes.join('/')} ${face.gob.join('/')}`
          drawn.add(pair)
          if (face.eyes.every((one) => one === 'eyes003') && face.gob.every((one) => one === 'gobs003')) {
            resolve([...drawn])
            return
          }
          if (performance.now() > deadline) {
            reject(new Error(`no ill face in 40 s; drawn: ${[...drawn].join(', ')}`))
            return
          }
          requestAnimationFrame(look)
        }
        look()
      }),
    pig.id
  )
  // Every face it wore is out of FACES.MTD's first five of each — the pig's own
  // skin's colours, its own CLUT; no other texture goes on (anim/faces.md: "No
  // green").
  for (const pair of seen) expect(pair, 'a face out of FACES.MTD').toMatch(/^(eyes00[1-5]\/?)+ (gobs00[1-5]\/?)+$/)
})

test('a pig speaking its turn line has its lips flap', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  // The PLAYER's pig speaks its line at the top of its turn, and the computer's
  // hums in its place (exe: anim/idle.md row 7, 0x4724E2; army/team-kind.md).
  // The battle's first turn begins on the frame its drop lands
  // (lib/game/battle/handover.ts), so the map is opened dropping.
  await openBattle(page, 'ESTU', Opening.Dropping)
  const before = (await page.evaluate(() => window.pow!.debug!.barks())).length
  // Watched in the page, every frame, from before the turn to the end of the
  // first line a pig asks for: whose turn it is, how many lines the pigs have
  // asked for, and every pig's drawn mouth.
  const watching = page.evaluate(
    (from) =>
      new Promise<{ acting: string; lines: number; gobs: Record<string, string> }[]>((resolve, reject) => {
        const log: { acting: string; lines: number; gobs: Record<string, string> }[] = []
        const deadline = performance.now() + 45_000
        const look = (): void => {
          const debug = window.pow!.debug!
          const gobs: Record<string, string> = {}
          for (const one of debug.faces()) gobs[one.name] = one.gob.join('/')
          const lines = debug.barks().length
          log.push({ acting: debug.hud().pig, lines, gobs })
          if (lines > from && debug.speakers().length === 0) {
            resolve(log)
            return
          }
          if (performance.now() > deadline) {
            reject(new Error(lines > from ? 'the line never ended' : 'no pig asked for a line'))
            return
          }
          requestAnimationFrame(look)
        }
        look()
      }),
    before
  )
  const [log] = await Promise.all([watching, landed(page)])
  // The turn line is category 01 (audio/pigVoice.ts, `TURN_CATEGORY`).
  expect((await page.evaluate(() => window.pow!.debug!.barks())).slice(before)).toContainEqual(
    expect.stringMatching(/\d\d[A-Z]{2}01\d\d\.wav$/)
  )
  const asked = log.findIndex((frame) => frame.lines > before)
  expect(asked, 'the line was asked for while the page watched').toBeGreaterThanOrEqual(0)
  const speaker = log[asked].acting
  const squads = await page.evaluate(() => window.pow!.debug!.squads())
  const side = squads.find((one) => one.pigs.some((pig) => pig.name === speaker))
  const pig = side?.pigs.find((one) => one.name === speaker)
  if (!side || !pig) throw new Error(`${speaker} is in no squad`)
  expect(side.skin !== 6 && pig.pigClass !== 4, `${speaker} wears a face file for file`).toBe(true)
  const mouths = log.slice(asked).map((frame) => frame.gobs[speaker])
  // exe: anim/faces.md, the lip picker 0x472D00 — while the line is up the
  // mouth changes every 2..5 frames, to the frown or the open mouth after a
  // grin, then the flat mouth and gritted teeth, turn about; and at the
  // line's end the flat mouth goes on (0x46DC50). A healthy pig that is not
  // talking rolls only the grin or the open mouth in the clips a turn opens on
  // (0x472BFA, 0x472C00): gobs001 and gobs004. So the turns into gobs002,
  // gobs003 and gobs005 are the lips.
  let flaps = 0
  for (let at = 1; at < mouths.length; at++) {
    if (mouths[at] !== mouths[at - 1] && ['gobs002', 'gobs003', 'gobs005'].includes(mouths[at])) flaps++
  }
  expect(flaps, `${speaker}'s mouths: ${[...new Set(mouths)].join(', ')}`).toBeGreaterThanOrEqual(3)
})
