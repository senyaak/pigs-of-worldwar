// PHASE 002 (headless) — A WOUNDED PIG RUNS OUT OF BREATH TWICE AS FAST (#781).
//
// The run cycles of 25 points and under cost a frame of exertion beyond the
// step's own (`movement/walk-speed.md` in the disasm repo, 0x46C4DA, 0x46C4F3,
// 0x46C5C6), so a run that leaves a sound pig fit leaves a wounded one standing in
// the winded pose, clip 29 (0x472210). The arithmetic is unit/exertion.spec.ts;
// this is the driven pig of a real battle, from the walk key to the clip it wears.
//
// Engine-headless style, on the real map data, and not in the app: a pig that
// stops keeps its run clip until a roll of one frame in eight stands it, and the
// app's battle has stepped as often as the machine let it before a spec can hold
// its clock, so there the roll falls on another frame every run. Here every step
// is the spec's own, off one seed.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { bodyExtent } from '../../src/lib/game/body'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { Pig } from '../../src/lib/game/game'
import { HOBBLED_AT } from '../../src/lib/game/health'
import { IDLE_CLIPS } from '../../src/lib/game/idleCycle'
import { ANIM } from '../../src/lib/game/locomotion'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { nations } from '../../src/lib/game/teams'

/** Battle frames, in the engine's steps. */
const steps = (frames: number): number => Math.round((frames * FRAME_SECONDS) / STEP_SECONDS)

/** The run, in battle frames: the 300 of the cap on a wounded pig's counter, 150
 * on a sound one's, either side of the 250 that winds it (0x47221D). */
const RUN_FRAMES = 150

/** How long a pig at the cap stays winded once it stands, one off a frame
 * (0x46D563): the stand is looked for all this while (0x46F376..0x46F385). */
const WINDED_FRAMES = 300 - 250

interface Battle {
  engine: Engine
  acting: Pig
}

/** ESTU with its squads on their markers and the first turn running. */
const battle = async (): Promise<Battle> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, 'ESTU.PMG'))
  const objects = fielded((await loadMapObjects(path.join(maps, 'ESTU.POG'))).objects)
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, nations(await loadGameText(GAME_DIR, 'fetext')), []),
    map: 'ESTU',
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips: await loadClips(chars),
      skeleton: art.skeleton,
      map: 'ESTU',
      parachutes: false
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus: createBus()
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()
  return { engine, acting: game.currentPig }
}

const clipOf = ({ engine, acting }: Battle): number | null =>
  engine.snapshot().pigs.find((pig) => pig.id === acting.id)?.clip ?? null

interface Run {
  /** The clips it wore running. */
  ran: (number | null)[]
  /** The idle clip it stands in, or null if it stood in none while it was looked for. */
  stands: number | null
  /** How many engine steps after the keys were let go it stood. */
  after: number
}

/** Run the acting pig in a circle for the whole run and let it stand. */
const runAndStand = (one: Battle): Run => {
  const { engine } = one
  engine.battle.setIntent(1, 1, true)
  const ran = new Set<number | null>()
  for (let step = 0; step < steps(RUN_FRAMES); step++) {
    engine.update(STEP_SECONDS)
    ran.add(clipOf(one))
  }
  engine.battle.setIntent(0, 0, false)
  for (let after = 1; after <= steps(WINDED_FRAMES); after++) {
    engine.update(STEP_SECONDS)
    const clip = clipOf(one)
    if (clip !== null && IDLE_CLIPS.has(clip)) return { ran: [...ran], stands: clip, after }
  }
  return { ran: [...ran], stands: null, after: steps(WINDED_FRAMES) }
}

test.beforeEach(() => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) test.skip(true, `no game install at ${GAME_DIR}`)
})

test('R1 the run that leaves a sound pig fit leaves a wounded one winded', async () => {
  const one = await battle()
  expect(one.acting.health, 'it starts sound').toBeGreaterThan(HOBBLED_AT)

  const sound = runAndStand(one)
  expect(sound.ran).toEqual([ANIM.RUN])
  // exe: movement/walk-speed.md, 0x46B254 — one a frame in clip 0, so 150.
  expect(sound.stands, 'the sound pig stands').not.toBeNull()
  expect(sound.stands).not.toBe(ANIM.WOUNDED)

  // Rested to nothing, one a frame (0x46D563), and hurt to 25 points: a band
  // that stands sound (test 8 asks for ten, 0x472210) and runs in clip 1.
  for (let step = 0; step < steps(RUN_FRAMES); step++) one.engine.update(STEP_SECONDS)
  one.acting.health = HOBBLED_AT

  const wounded = runAndStand(one)
  console.log(`stood after the keys: sound ${sound.after} steps, wounded ${wounded.after} steps`)
  expect(wounded.ran).toEqual([ANIM.RUN_WOUNDED])
  // exe: 0x46B254 with 0x46C4DA or 0x46C5C6 — two a frame in clip 1, so the
  // cap's 300 (0x46DCB8), and 250 is the winded stand (0x47221D).
  expect(wounded.stands).toBe(ANIM.WOUNDED)
})
