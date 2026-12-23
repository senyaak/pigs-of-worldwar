// PHASE 002 (app) — the level's opening drop.
//
// A map's spawn markers say which pigs arrive by parachute (flags bit 6,
// lib/formats/pog.ts), each marker for its own pig: on a campaign map it is
// the player's side of five — the exe stands the enemy on the ground — on
// the training ground the one trainee, and on MEDIX two of the computer's
// pigs and none of the player's (`parachute/drop-heights.md`). The player's
// start 3072–3583 exe units above their own marker, the computer's 2560–3071,
// and they come down under a canopy, silently, while everything else — the
// turn clock, the controls — waits, which is what the original does (0x46ed23
// advances the clip and returns).
//
// The physics is pinned in the pure part below; the app part is the wiring:
// the pig really is in the air, it really is wearing a canopy, and the
// battle really does not begin until it is down.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { debugState, hud, landed, peakNodeY, tap } from '../controller'
import { toBattle } from '../menu'
import { parsePog, parachutesIn } from '../../src/lib/formats/pog'
import { mapSpawns, spawnTeams } from '../../src/lib/game/spawns'
import { fielded, mapSquads } from '../../src/lib/game/muster'
import type { Team } from '../../src/lib/game/teams'
import {
  CHUTE_TAU,
  CHUTE_TERMINAL,
  DROP_HEIGHT,
  DROP_SPREAD,
  DropLift,
  createDrop,
  cutChute,
  fallDrop,
  landDrop
} from '../../src/lib/game/parachute'
import { DRAG_TAU } from '../../src/lib/game/locomotion'

const pog = (name: string): ReturnType<typeof parsePog> =>
  parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${name}.POG`)))

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the marker says who drops in, and on a campaign map that is one side', () => {
  // The training ground's one trainee arrives the way every pig does.
  const camp = mapSpawns(pog('CAMP'))
  expect(camp).toHaveLength(1)
  expect(camp[0].parachutes).toBe(true)

  // LIBERATE is a campaign map: the player's side comes down out of the sky,
  // the French are on the ground waiting.
  const [ours, theirs] = spawnTeams(pog('LIBERATE'))
  expect(ours.filter((at) => at.parachutes)).not.toHaveLength(0)
  expect(theirs.map((at) => at.parachutes)).toEqual(Array(theirs.length).fill(false))

  // A skirmish arena flags every marker of every side.
  for (const side of spawnTeams(pog('ARTGUN'))) {
    expect(side.map((at) => at.parachutes)).toEqual(Array(side.length).fill(true))
  }

  // And it is a SPAWN thing: no map plays the bit on scenery in a way
  // anything reads, so nothing but a marker may be asked about it here.
  const markers = pog('CAMP').filter((object) => object.name.endsWith('_ME'))
  expect(markers.filter(parachutesIn)).toHaveLength(1)
})

/** Two sides of nine names: who is called what does not matter here. */
const TEAMS: Team[] = [0, 1].map((side) => ({
  name: `SIDE${side}`,
  pigNames: Array.from({ length: 9 }, (_, k) => `S${side}P${k}`)
}))

/** Each fielded pig's lift on a shipped map, side by side, in a one-player game. */
const liftsOn = (name: string): (DropLift | undefined)[][] =>
  mapSquads(fielded(pog(name)), TEAMS, []).map((squad) => squad.spawns.map((at) => at.drop))

test('MEDIX: the player\'s squad stands and two computer pigs drop, from the computer\'s lift', () => {
  // measured: parachute/ai-drop.py — MEDIX's records 26 (GR_ME) and 27 (HV_ME)
  // are the only computer markers on any shipped map that drop as the level
  // opens; exe: parachute/drop-heights.md, 0x4A6110 hands their bit to the
  // constructor's arm (0x466FE4).
  const records = pog('MEDIX')
  for (const [record, name] of [[26, 'GR_ME'], [27, 'HV_ME']] as const) {
    const object = records[record - 1]
    expect(object.name).toBe(name)
    expect(parachutesIn(object)).toBe(true)
  }
  const [ours, theirs] = liftsOn('MEDIX')
  expect(ours.every((lift) => lift === undefined)).toBe(true)
  expect(theirs.filter((lift) => lift !== undefined)).toEqual([DropLift.Built, DropLift.Built])
})

test('no other shipped map drops a computer pig in a one-player game', () => {
  // measured: parachute/ai-drop.py — over all 61 POGs, 2 computer markers drop
  // at one player, both on MEDIX. The constructor's lift is the computer's
  // alone in a one-player game (0x466FE4; the player's is the pass, 0x4A6704).
  const built = readdirSync(path.join(GAME_DIR, 'Maps'))
    .filter((file) => /\.pog$/i.test(file))
    .map((file) => file.replace(/\.pog$/i, '').toUpperCase())
    .flatMap((name) => liftsOn(name).flat().filter((lift) => lift === DropLift.Built).map(() => name))
  expect(built).toEqual(['MEDIX', 'MEDIX'])
})

/** One step of a pig's fall onto open ground at 0. */
const stepOnto = (drop: ReturnType<typeof createDrop>): void => {
  fallDrop(drop, 1 / 60)
  if (drop.y >= 0) landDrop(drop, 0)
}

test('the descent settles at the parachute force, not the falling one', () => {
  // The canopy's own terminal, solved: the force pulls (50 − v)/51 a frame
  // and the integrator drags v/128, so a steady descent is where the two
  // cancel. That is a fifteenth of a free fall's 256 a frame.
  const settled = CHUTE_TERMINAL / (1 + CHUTE_TAU / DRAG_TAU)

  const drop = createDrop(0, 0, DropLift.Pass)
  expect(drop.y).toBeCloseTo(-DROP_HEIGHT)
  // Nothing carries over from before the canopy opened (exe 0x4a9ee0).
  expect(drop.vy).toBe(0)

  let frames = 0
  let fastest = 0
  while (!drop.landed && frames < 60 * 60) {
    stepOnto(drop)
    fastest = Math.max(fastest, drop.vy)
    frames++
  }
  expect(drop.landed).toBe(true)
  // It approaches the terminal and never passes it. A canopy that ended up
  // at the FALLING force's terminal instead would be four hundred units a
  // second quicker and would sail past this.
  expect(fastest).toBeLessThanOrEqual(settled)
  expect(fastest).toBeGreaterThan(settled * 0.8)
  // So the whole descent is the ideal-speed time plus the ramp, and a
  // first-order ramp costs at most its own time constant — the two forces'
  // in parallel, since they act together.
  const tau = 1 / (1 / CHUTE_TAU + 1 / DRAG_TAU)
  expect(frames / 60).toBeGreaterThan(DROP_HEIGHT / settled)
  expect(frames / 60).toBeLessThan(DROP_HEIGHT / settled + tau)

  // The spread is on top of the height, so a squad arrives over a beat
  // rather than all together.
  expect(createDrop(0, 1, DropLift.Pass).y).toBeCloseTo(-DROP_HEIGHT - DROP_SPREAD)
})

test('cutting the canopy hands the pig back to gravity', () => {
  const settled = CHUTE_TERMINAL / (1 + CHUTE_TAU / DRAG_TAU)
  const run = (cutAfter: number | null): { frames: number; fastest: number } => {
    const drop = createDrop(0, 0, DropLift.Pass)
    let frames = 0
    let fastest = 0
    while (!drop.landed && frames < 60 * 60) {
      if (cutAfter !== null && frames === cutAfter) cutChute(drop)
      stepOnto(drop)
      fastest = Math.max(fastest, drop.vy)
      frames++
    }
    expect(drop.landed).toBe(true)
    return { frames, fastest }
  }

  // Cut at once and the drop is a fall: the canopy's terminal is no ceiling
  // any more, and the whole thing is over in a fraction of the time.
  const whole = run(null)
  const cut = run(0)
  expect(cut.fastest).toBeGreaterThan(settled)
  expect(cut.frames).toBeLessThan(whole.frames / 2)

  // Cut halfway and it lands somewhere between the two — the swap is a
  // change of force on a body already moving, not a restart.
  const late = run(Math.floor(whole.frames / 2))
  expect(late.frames).toBeGreaterThan(cut.frames)
  expect(late.frames).toBeLessThan(whole.frames)
})

test('the battle opens with the pig in the air and does not begin until it lands', async ({
  app
}) => {
  const { page } = app
  // NOT `startGame`, which waits the drop out — this spec is about the drop.
  await toBattle(page)

  const dropIn = (): Promise<{
    running: boolean
    pigs: { name: string; y: number; landed: boolean; canopy: boolean }[]
  }> => page.evaluate(() => window.pow!.debug!.dropIn())

  const opening = await dropIn()
  expect(opening.running).toBe(true)
  expect(opening.pigs).toHaveLength(1)
  expect(opening.pigs[0]).toMatchObject({ name: 'NOBBY', landed: false, canopy: true })

  const opened = opening.pigs[0].y

  await landed(page)
  const after = await dropIn()
  expect(after.running).toBe(false)
  // The list empties as each pig arrives, which is what ends the phase.
  expect(after.pigs).toEqual([])

  // Game space is Y-down, so being up in the air is a node well BELOW the
  // ground's own value — and the pig came down onto the marker it was always
  // going to stand on. Half the drop is a gap no landed pig could show.
  const ground = (await debugState(page)).nodeY
  expect(opened).toBeLessThan(ground - DROP_HEIGHT / 2)

  // And it STAYS down. A pig that arrives by parachute does not rebound off
  // the ground — the exe holds its landing clip for a single frame before
  // the idle picker takes it, so the crouch-and-spring is never seen. Y-down,
  // so anything above the resting height is a SMALLER number.
  expect(ground - (await peakNodeY(page, -1e9, 600))).toBeLessThan(1)

  // The clock did not run while nobody was on the ground — the turn starts
  // when the squad does.
  expect((await hud(page)).seconds).toBeGreaterThan(44)

  // …and the canopy opened in silence: the pass hands `StartParachuting` a 0,
  // which plays no P_CHUTE (parachute/notes.md, 0x4a67cf; the gate
  // 0x471737..0x471755).
  expect(await page.evaluate(() => window.pow!.debug!.sounds())).not.toContain('P_CHUTE')

  expect(app.errors()).toEqual([])
})

test('FIRE cuts the canopy away and drops the pig the rest', async ({ app }) => {
  const { page } = app
  await toBattle(page)

  const aloft = (): Promise<{ y: number; canopy: boolean } | undefined> =>
    page.evaluate(() => window.pow!.debug!.dropIn().pigs[0])

  const under = await aloft()
  expect(under?.canopy).toBe(true)

  // exe: 0x490BEC, parachute/cut-inputs.md — FIRE alone: JUMP and ACTION do
  // nothing under the canopies.
  await tap(page, 'jump')
  await tap(page, 'action')
  expect((await aloft())?.canopy, 'JUMP or ACTION cut the canopy').toBe(true)
  await tap(page, 'fire')
  await expect
    .poll(async () => (await aloft())?.canopy ?? false, { message: 'the canopy to go' })
    .toBe(false)
  // Still up there, and now falling rather than floating.
  const falling = await aloft()
  expect(falling).toBeDefined()

  await landed(page)
  expect(await page.evaluate(() => window.pow!.debug!.dropIn().running)).toBe(false)
  // It still arrived on its own marker, cut chute or not.
  const ground = (await debugState(page)).nodeY
  expect(ground - (await peakNodeY(page, -1e9, 400))).toBeLessThan(1)

  expect(app.errors()).toEqual([])
})

test('on MEDIX two computer pigs come down, silently, and the player\'s squad stands', async ({ app }) => {
  const { page } = app
  await toBattle(page)
  await landed(page)
  const chutes = async (): Promise<number> =>
    (await page.evaluate(() => window.pow!.debug!.sounds())).filter((name) => name === 'P_CHUTE').length
  const heard = await chutes()

  // NOT the controller's `swapMap`, which waits the drop out.
  const swapped = await page.evaluate(() => {
    const pow = (window as unknown as { pow?: { swapMap?(name?: string): Promise<boolean> } }).pow
    if (!pow?.swapMap) throw new Error('pow.swapMap is missing — is the battle module loaded?')
    return pow.swapMap('MEDIX')
  })
  expect(swapped).toBe(true)

  // measured: parachute/ai-drop.py — MEDIX's records 26 and 27, the computer's;
  // exe: parachute/drop-heights.md, 0x4A6110 and 0x466FE4. The player's
  // markers there carry no bit, so the player's squad is on the ground.
  const opening = await page.evaluate(() => window.pow!.debug!.dropIn())
  const squads = await page.evaluate(() => window.pow!.debug!.squads())
  expect(opening.running).toBe(true)
  expect(opening.pigs).toHaveLength(2)
  const theirs = squads[1].pigs.map((pig) => pig.name)
  for (const pig of opening.pigs) {
    expect(theirs).toContain(pig.name)
    expect(pig).toMatchObject({ landed: false, canopy: true })
  }

  await landed(page)
  // exe: parachute/drop-heights.md, 0x46702C — the arm passes 0 to
  // `StartParachuting`, so no canopy sound.
  expect(await chutes()).toBe(heard)

  expect(app.errors()).toEqual([])
})

test('on MEDIX one press of the cut key cuts both computer pigs\' canopies', async ({ app }) => {
  const { page } = app
  await toBattle(page)
  await landed(page)
  // NOT the controller's `swapMap`, which waits the drop out.
  const swapped = await page.evaluate(() => {
    const pow = (window as unknown as { pow?: { swapMap?(name?: string): Promise<boolean> } }).pow
    if (!pow?.swapMap) throw new Error('pow.swapMap is missing — is the battle module loaded?')
    return pow.swapMap('MEDIX')
  })
  expect(swapped).toBe(true)
  const coming = (): Promise<{ name: string; canopy: boolean }[]> =>
    page.evaluate(() => window.pow!.debug!.dropIn().pigs)
  const theirs = (await page.evaluate(() => window.pow!.debug!.squads()))[1].pigs.map((pig) => pig.name)
  const under = await coming()
  expect(under).toHaveLength(2)
  for (const pig of under) expect(theirs).toContain(pig.name)
  expect(under.every((pig) => pig.canopy)).toBe(true)

  // exe: parachute/notes.md § The player can cut the canopy — the mode-1 cut
  // walks the whole pig list with no test of side (0x490C14..0x490C2D): the
  // player's one FIRE takes the computer's two canopies together.
  await tap(page, 'fire')
  await expect
    .poll(async () => (await coming()).filter((pig) => pig.canopy).length, { message: 'both canopies to go' })
    .toBe(0)
  await landed(page)

  expect(app.errors()).toEqual([])
})
