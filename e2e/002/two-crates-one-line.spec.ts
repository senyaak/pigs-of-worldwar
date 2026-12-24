// PHASE 002 (headless) — TWO CRATES OUT OF ONE BLAST, ONE LINE OF THE SERGEANT'S,
// AND THE TURN'S CARD AFTER IT (#1768).
//
// BOOM's ten walls (S1W01PPP) carry opcode 1, a crate each and at once
// (e2e/002/objective-drop.spec.ts counts the carriers). One TNT burst half way
// between the two nearest breaks both, and the battle pays both steps in one
// (lib/game/battle/aftermathBeat.ts). In the exe the first maker's line is up as
// its builder returns, and the second passes its own over (0x4AA2CE,
// `script/notes.md`, `speech/sarge-builder.md` in the disasm repo). Two lines
// asked for at once once left the sergeant talking for ever, and no card at the
// top of a turn ended again.
//
// Engine-headless on the real map, no app and no renderer: the sergeant is the
// app's own (audio/sarge.ts) over a stand-in context, his files landing a moment
// after they are asked for. The rule without a map is unit/sargeOneVoice.spec.ts
// and unit/sargeLineUp.spec.ts.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { openKnobs, sources } from '../../unit/standInAudio'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { STEP_SECONDS, buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { burst } from '../../src/lib/game/blast'
import { blastRange, lobOf } from '../../src/lib/game/grenade'
import { SKILL } from '../../src/lib/game/skills'
import { createSarge } from '../../src/renderer/src/audio/sarge'

const MAP = 'BOOM'
/** How long each of his lines runs, and how long its file is on the way: the
 * spec's own numbers. */
const LINE_STEPS = Math.round(2 / STEP_SECONDS)
const LOAD_STEPS = 6

test('one burst between two of BOOM\'s walls: two crates, one line, and the next card ends on a key', async () => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
    test.skip(true, `no game install at ${GAME_DIR}`)
  }
  openKnobs()
  /** The files asked for and not landed, each with the steps left to it. */
  const onTheWay: { left: number; land: () => void }[] = []
  ;(globalThis as unknown as { window?: unknown }).window = {
    api: {
      loadSound: () =>
        new Promise((resolve) => {
          onTheWay.push({ left: LOAD_STEPS, land: () => resolve({ ok: true, data: new ArrayBuffer(8) }) })
        })
    }
  }
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map: MAP,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: { event: BattleEvent; step: number }[] = []
  const bus = createBus()
  const sarge = createSarge()
  const engine = createEngine({
    world: { game, blocks: terrain.blocks, terrainArt: terrain.textures, objects, clips, skeleton: art.skeleton, map: MAP, parachutes: true },
    query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  let steps = 0
  bus.on((event) => {
    heard.push({ event, step: steps })
    if (event.kind === 'sergeant') void sarge.play(event.section, event.line)
  })

  /** A line heard, and how long it has run. */
  const ran = new Map<(typeof sources)[number], number>()
  /** One frame of one step: the sound first, as the app tells it
   * (three/battle.ts), then the battle. */
  const step = async (): Promise<void> => {
    for (const file of onTheWay.filter((one) => --one.left === 0)) {
      file.land()
      await sarge.started()
    }
    for (const source of sources) {
      if (!source.playing) continue
      const now = (ran.get(source) ?? 0) + 1
      ran.set(source, now)
      if (now > LINE_STEPS) source.stop()
    }
    engine.battle.setSargeSpeaking(sarge.saying())
    engine.update(STEP_SECONDS)
    steps++
  }
  const said = (): number[] => heard.filter((one) => one.event.kind === 'sergeant').map((one) => one.step)
  const made = (): number[] => heard.filter((one) => one.event.kind === 'crateMade').map((one) => one.step)

  while (engine.dropIn.running()) await step()
  game.cutTurnStart()

  const walls = objects.filter((one) => one.fields[14] === 1)
  expect(walls).toHaveLength(10)
  const pairs = walls.flatMap((a, i) => walls.slice(i + 1).map((b) => ({ a, b, apart: Math.hypot(a.x - b.x, a.z - b.z) })))
  const [{ a, b }] = pairs.sort((one, two) => one.apart - two.apart)
  const row = lobOf(SKILL.TNT)
  if (!row) throw new Error('TNT has no lob row')
  const [one, two] = [a, b].map((wall) => {
    const at = engine.scenery.at(wall.id)
    if (at === null || at === undefined) throw new Error(`wall ${wall.id} does not stand`)
    return at
  })
  burst(
    { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2, z: (one.z + two.z) / 2 },
    { damage: row.damage, reach: blastRange(row), force: row.force },
    {
      pigs: () => game.players.flatMap((player) => player.pigs),
      targets: engine.targets,
      present: (id) => !engine.scenery.absent(id),
      training: false
    },
    bus.emit
  )
  for (let at = 0; at < 60 * 20 && made().length === 0; at++) await step()
  // Both steps the blast owes are paid at once.
  expect(made()).toHaveLength(2)
  expect(made()[1]).toBe(made()[0])
  // exe: 0x4AA2CE — the second crate is made all the same, and passes its line over.
  expect(said()).toEqual([made()[0]])

  // His line runs out, and he is quiet: nothing loading, nothing playing.
  for (let at = 0; at < LOAD_STEPS + LINE_STEPS + 5; at++) await step()
  expect(sources.some((source) => source.playing)).toBe(false)
  expect(sarge.saying()).toBe(false)

  // The next turn, a key on every step of its card.
  const side = game.currentPlayer
  game.hurryTurn(STEP_SECONDS / 2)
  for (let at = 0; at < 60 * 60 && !(game.starting && game.currentPlayer !== side); at++) await step()
  expect(game.starting && game.currentPlayer !== side, 'the next turn has its card').toBe(true)
  let stood = 0
  for (; game.starting && stood < 60 * 120; stood++) {
    engine.battle.beginTurn()
    await step()
  }
  // exe: 0x4912D7..0x491308 — half a second, and what is left of a line of his.
  expect(game.starting, 'START OF TURN stands for ever').toBe(false)
  expect(stood).toBeLessThan(LOAD_STEPS + LINE_STEPS + 1 / STEP_SECONDS)
  sarge.dispose()
  delete (globalThis as unknown as { window?: unknown }).window
})
