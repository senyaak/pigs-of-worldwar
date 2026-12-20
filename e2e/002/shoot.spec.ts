// PHASE 002 (app) — the rifle, end to end on the real training ground: take
// one in hand, hold the aim view, and put a bullet through a dummy.
//
// The pure halves are pinned on their own (projectile.spec). What this one
// covers is what lives BETWEEN them, which is where the bayonet's first miss
// turned out to be: the muzzle comes off a bone in a real pose, and nothing
// but a real swing through a real scene puts it where it belongs.

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { beginTurn, chooseSkill, instructorDone, nextTurn, warp } from '../controller'
import { parsePog } from '../../src/lib/formats/pog'
import { targetsOf } from '../../src/lib/game/targets'
import { pickupsOf } from '../../src/lib/game/pickups'
import { createScript } from '../../src/lib/game/script'
import { ObstacleField, boxOf, isSolid } from '../../src/lib/game/obstacles'
import { createBullets } from '../../src/lib/game/bullets'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { parsePmg } from '../../src/lib/formats/pmg'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { Game } from '../../src/lib/game/game'
import { NO_BODY } from '../../src/lib/game/body'
import { openBattle } from '../load'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

const campQuery = (): TerrainQuery =>
  new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
/** 3 BAYONET is the first crate; breaking the first dummy drops the RIFLE. */
const BAYONET = 3
const RIFLE = 7

interface Debug {
  carrying(): { skill: number }[]
  holding(): number | null
  shots(): number
  firing(): string | null
  barks(): string[]
  props(): { at: { name: string }[] }
}

type Page = import('@playwright/test').Page

const look = (
  page: Page
): Promise<{
  carrying: number[]
  holding: number | null
  dummies: number
  firing: string | null
  barks: string[]
}> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { debug?: Debug } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up')
    return {
      carrying: pow.debug.carrying().map((slot) => slot.skill),
      holding: pow.debug.holding(),
      dummies: pow.debug.props().at.filter((each) => each.name === 'DUMMY').length,
      firing: pow.debug.firing(),
      barks: pow.debug.barks()
    }
  })

/** Keep the highest bullet count the page ever saw: they cross a dummy in a
 * frame or two and polling from the test would miss it. */
const watchShots = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const w = window as unknown as { pow: { debug: Debug }; __fired?: number }
    w.__fired = 0
    const tick = (): void => {
      w.__fired = Math.max(w.__fired ?? 0, w.pow.debug.shots())
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
const peakShots = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __fired?: number }).__fired ?? 0)

/**
 * A press AND a release. Fire is a HELD action now — the power gauge is what
 * being held means (lib/game/gauge.ts) — so a press on its own is idempotent
 * and a second one would do nothing at all. A gun still goes off on the
 * rising edge; this just gives it both.
 */
const push = (page: Page, action: string): Promise<void> =>
  page.evaluate((a) => {
    const controller = (
      window as unknown as { pow: { controller: { press(x: string): void; release(x: string): void } } }
    ).pow.controller
    controller.press(a)
    controller.release(a)
  }, action)

const release = (page: Page, action: string): Promise<void> =>
  page.evaluate((a) => {
    ;(
      window as unknown as { pow: { controller: { release(x: string): void } } }
    ).pow.controller.release(a)
  }, action)

test("a bullet that a TARGET's own box stops knocks that target down", () => {
  // **The bug play found, pinned.** "Пуля врезается в манекен и ничего не
  // происходит — там что-то с регистрацией попаданий." Right, and the cause was a
  // coupling with no business existing: a bullet was spent by `obstacles.solid()`
  // and the dummy was then looked for by a POINT test whose window was
  // the pig's own radius.
  //
  // A DUMMY is BOTH — a 128 × 512 × 256 collision box AND a target — so which
  // test fired first was pure geometry. At the old radius of 170 the point
  // window was wider than the box's 128 of half-depth and the target loop caught
  // the bullet a step before the collider did. Halving the pig to 85 for an
  // unrelated reason — how near it may stand to a wall — pulled that window inside
  // the box, and every shot was swallowed by the collider one step early.
  //
  // The fix asks the box WHICH record it is, so the coincidence cannot come back.
  const dummy = CAMP.find((one) => one.name.toUpperCase() === 'DUMMY')!
  expect(isSolid(dummy), 'a dummy really is in the collision world').toBe(true)
  const box = boxOf(dummy)
  // …and the box is DEEPER than the pig's radius, which is the whole geometry of
  // the bug: the collider is reached first.
  expect(box.halfZ).toBeGreaterThan(PIG_SIDE)

  const field = new ObstacleField([dummy])
  const middle = { x: dummy.x, y: (box.top + box.bottom) / 2, z: dummy.z }
  expect(field.solid(middle.x, middle.y, middle.z)).toBe(true)
  expect(field.stopper(middle.x, middle.y, middle.z), 'and it says which one').toBe(dummy.id)

  // Now fly a bullet into it and watch it take the damage.
  const targets = targetsOf([dummy])
  expect(targets).toHaveLength(1)
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  // A pig standing a tile short of it, holding a rifle, whose hand is exactly
  // where the muzzle should be — the pose port is what a bullet is fired FROM
  // (lib/game/pose.ts), and a spec may answer it however it likes.
  const from = { x: dummy.x, y: middle.y, z: dummy.z - 512 }
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: from.x, z: from.z, y: from.y, body: NO_BODY }]
  })
  const pig = game.currentPig
  pig.holding = RIFLE
  pig.heading = 0
  const bullets = createBullets(
    {
      pigs: () => [],
      targets,
      present: () => true,
      training: false,
      query: campQuery(),
      obstacles: field,
      mines: { tread: () => false },
      pose: { boneToWorld: () => from },
      random: () => 0.5
    },
    bus.emit
  )
  expect(bullets.fire(pig, 0), 'the rifle went off').toBe(true)
  for (let step = 0; step < 120 && bullets.live().length > 0; step++) bullets.update(1 / 60)

  expect(heard.some((one) => one.kind === 'damaged'), 'the bullet did nothing at all').toBe(true)
  expect(heard.some((one) => one.kind === 'broke'), 'the dummy is still standing').toBe(true)
})

test('a rifle shot knocks a dummy down from across the yard', async ({ app }) => {
  // The instructor is waited out twice below, a step's whole clip each time.
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)

  // Collect the bayonet, break the first dummy with it: that is what the map
  // script says drops the rifle in (e2e/002/script.spec.ts).
  const crate = pickupsOf(CAMP).find((pickup) => pickup.skill === BAYONET)!
  await warp(page, crate.x, crate.z, 0)
  await expect.poll(async () => (await look(page)).carrying).toContain(BAYONET)
  expect(await chooseSkill(page, BAYONET)).toBe(true)

  const before = (await look(page)).dummies
  const first = targetsOf(CAMP)[0]
  await warp(page, first.x, first.z - 220, 0)
  await beginTurn(page)
  await instructorDone(page)
  // The pig has spoken already, at the turn's opening (exe: anim/idle.md row 7,
  // 0x4724E2), so what it says from HERE is the swing's.
  const opened = (await look(page)).barks.length
  await push(page, 'fire')
  await expect.poll(async () => (await look(page)).dummies, { timeout: 9000 }).toBe(before - 1)
  // …and the swing went in with a BATTLE CRY: the melee arm of `Pig::Fire`
  // makes the gun arm's own call on the pig's own counter (0x469444 against
  // 0x46949C, `speech/pigs.md`), so a fresh pig's first swing says line 1 of
  // the twelve — category 1 makes it file 02, variant 01 (audio/pigVoice.ts).
  const cried = (await look(page)).barks.slice(opened)
  expect(cried, 'the pig swung without a word').toHaveLength(1)
  const folder = /^Speech\/Sku1\/Pig(0\d)\//.exec(cried[0])
  expect(folder, `not a pig's own line: ${cried[0]}`).not.toBeNull()
  const voice = folder === null ? '' : folder[1]
  expect(cried[0]).toBe(`Speech/Sku1/Pig${voice}/${voice}EN0201.wav`)

  // The rifle came down under a canopy; walk into it and take it in hand.
  const rifleCrate = pickupsOf(CAMP).find((pickup) => pickup.skill === RIFLE)!
  await expect
    .poll(async () => (await look(page)).carrying, { timeout: 9000 })
    .not.toContain(RIFLE)
  // …but the bayonet SPENT the turn, and nothing is collected in the beats
  // between two of them (lib/game/spend.ts). So the crate is walked into on the
  // pig's NEXT turn, which is what a player would have to do as well.
  await nextTurn(page)
  await warp(page, rifleCrate.x, rifleCrate.z, 0)
  await expect.poll(async () => (await look(page)).carrying, { timeout: 9000 }).toContain(RIFLE)
  expect(await chooseSkill(page, RIFLE)).toBe(true)

  // Stand well back from another dummy — a rifle reaches 9000 units and this
  // is 1200, which a bayonet could not touch — hold the aim view, and fire.
  //
  // It has to be a dummy the SCRIPT has actually put on the ground: most of
  // CAMP's are not there until something signals for them, and one that is
  // not placed is not a target (lib/game/script.ts). Breaking the first is
  // what placed these.
  const placed = createScript(CAMP, true).finish(first.id).placed.map((one) => one.id)
  const target = targetsOf(CAMP).find((one) => placed.includes(one.id))!
  expect(target, 'breaking the first dummy placed another to shoot at').toBeDefined()
  const standing = (await look(page)).dummies
  await warp(page, target.x, target.z - 1200, 0)
  await beginTurn(page)
  await watchShots(page)
  // The crate's own clip over, and the second turn's opening line said.
  await instructorDone(page)
  const said = (await look(page)).barks.length
  await push(page, 'aimMode')
  await push(page, 'fire')

  // Firing is a SEQUENCE and the press is only the start of it: ten frames of
  // fuse, then the bullet, then the camera rides it home (lib/game/shot.ts).
  await expect.poll(async () => (await look(page)).firing, { timeout: 3000 }).toBe('fuse')
  // …and the pig says something as the trigger goes, which is the gun arm of
  // `Pig::Fire`'s other half (audio/pigVoice.ts). It is a file name, so a spec
  // can say WHICH line without hearing it: the NEXT of the same twelve the
  // swing started on, because both arms step the one `[slot+5]` counter
  // (0x46949C, 0x469444) — line 2, file 02 variant 02, in the same voice.
  const barks = (await look(page)).barks.slice(said)
  expect(barks, 'the pig fired without a word').toHaveLength(1)
  expect(barks[0]).toBe(`Speech/Sku1/Pig${voice}/${voice}EN0202.wav`)

  // Leaning on the trigger must NOT loose a second bullet: `Pig::MayAct`
  // refuses for the whole window between the press and the shot (0x467a10),
  // which is what stops a rifle behaving like a machine gun.
  for (let again = 0; again < 5; again++) await push(page, 'fire')
  await expect.poll(async () => peakShots(page), { timeout: 9000 }).toBe(1)
  expect((await look(page)).barks.slice(said), 'a spammed trigger said more than one line').toHaveLength(1)

  await expect.poll(async () => (await look(page)).dummies, { timeout: 9000 }).toBe(standing - 1)
  // …and the sequence lets go once the bullet is gone.
  await expect.poll(async () => (await look(page)).firing, { timeout: 9000 }).toBeNull()
  await release(page, 'aimMode')
})
