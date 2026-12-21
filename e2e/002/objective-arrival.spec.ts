// PHASE 002 (headless) — WALK A PIG ONTO ITS DROP POINT, AND IT IS SUPPLIED.
//
// A spawn marker whose field 14 is 7, 8 or 9 hands its command to the pig it
// builds, and the re-file 0x4A7730 runs it on the frame that pig enters the
// command's tile, on its feet and on its own turn: 7 a crate at its spot and
// sergeant file 09, 8 a medal and file 10 (`script/move-to-objective.md`). The
// pig whistles, and the crate or medal waits fifty frames hidden before it
// comes down under its canopy, the turn held in mode 13 until it is down
// (`weapons/fire/empty-hand-camera.md`, the row for 0x464BBD). The gates and
// arms one by one are unit/moveObjective.spec.ts, the count and the beat
// unit/arrivalDrop.spec.ts; this pins what the 61 shipped maps carry, which
// docs/facts/objectives.md cites, and runs the battle's own tile watch
// (lib/game/battle/objectives.ts) on BAY and FOOT.
//
// Engine-headless, on the real map data: no app, no renderer. A pig is put on
// the tile by hand: how it walks there is the walk's, not this.

import path from 'node:path'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import type { Game, Pig } from '../../src/lib/game/game'
import { tileOf } from '../../src/lib/game/moveObjective'
import { fromExeFrames } from '../../src/lib/game/ballistics'
import { sargeFile } from '../../src/lib/game/sergeant'
import { skillFromCrate } from '../../src/lib/game/skills'
import type { TerrainQuery } from '../../src/lib/game/terrain'

const FRAME = 1 / 15

test('which shipped records carry opcode 7, 8, 9 or 10 — every one a marker of the player\'s side', () => {
  // [measured] over all 61 shipped POGs (`script/move-objectives.py`): map,
  // opcode, model, field 15's high byte, field 16, the command's tile and
  // whether field 28 marks the campaign's own side (0x4A5D2A).
  const maps = path.join(GAME_DIR, 'Maps')
  const pogs = readdirSync(maps).filter((name) => /\.pog$/i.test(name))
  expect(pogs.length).toBe(61)
  const counted = new Map<string, number>()
  for (const name of pogs) {
    const map = name.replace(/\.pog$/i, '').toUpperCase()
    for (const one of parsePog(readFileSync(path.join(maps, name)))) {
      const opcode = one.fields[14]
      if (opcode < 7 || opcode > 10) continue
      const tile = `(${tileOf(one.fields[25])}, ${tileOf(one.fields[27])})`
      const side = (one.fields[28] & 1) !== 0 ? 'player' : 'enemy'
      const key = `${map} ${opcode} ${one.name.toUpperCase()} value ${(one.fields[15] >> 8) & 0xff} x${one.fields[16]} ${tile} ${side}`
      counted.set(key, (counted.get(key) ?? 0) + 1)
    }
  }
  const found = [...counted].map(([key, n]) => `${key} *${n}`).sort()
  expect(found).toEqual(
    [
      // opcode 7 — a crate at the drop point
      'BAY 7 GR_ME value 14 x5 (48, 46) player *5',
      'DEVI 7 HV_ME value 28 x1 (12, 53) player *4',
      'DEVI 7 SN_ME value 28 x1 (12, 53) player *1',
      'EMPLACE 7 GR_ME value 20 x3 (36, 15) player *5',
      'MEDIX 7 GR_ME value 67 x1 (10, 31) player *5',
      'OASIS 7 GR_ME value 31 x1 (53, 45) player *5',
      // opcode 8 — a medal there; no record carries 9 or 10
      'FOOT 8 GR_ME value 1 x0 (15, 50) player *5'
    ].sort()
  )
})

interface Built {
  engine: Engine
  game: Game
  query: TerrainQuery
  heard: BattleEvent[]
}

const build = async (map: string): Promise<Built> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${map}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${map}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips,
      skeleton: art.skeleton,
      map,
      parachutes: false
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  while (engine.dropIn.running()) engine.update(FRAME)
  game.cutTurnStart()
  // One frame where everyone stands: the watch's first sight of each pig.
  engine.update(FRAME)
  return { engine, game, query, heard }
}

/** Put `pig` at x, z on its feet — game space, Y-down, the ground's own y. */
const standAt = (pig: Pig, query: TerrainQuery, x: number, z: number): void => {
  pig.position = { x, y: query.height(x, z), z }
}

/** Run the engine a FRAME at a time until `done`, at most `seconds`; the
 * seconds it took. */
const runUntil = (engine: Engine, done: () => boolean, seconds: number): number => {
  let ran = 0
  while (!done()) {
    if (ran > seconds) throw new Error(`not done after ${seconds} s`)
    engine.update(FRAME)
    ran += FRAME
  }
  return ran
}

/** The centre of a tile: `tile << 9 − 0x3F00`, as the exe's arms place. */
const centreOf = (tile: number): number => tile * 512 - 0x3f00

test.beforeEach(() => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) test.skip(true, `no game install at ${GAME_DIR}`)
})

test('on BAY a pig of the player\'s on its own turn reaches the drop point: it whistles, file 09, and 50 frames on a crate comes down to it', async () => {
  test.setTimeout(120_000)
  const { engine, game, query, heard } = await build('BAY')
  const acting = game.currentPig
  // Side 0 is the player's, the side BAY's markers of opcode 7 stand on.
  expect(game.players[0].pigs).toContain(acting)
  const bystander = game.players[0].pigs.find((pig) => pig !== acting)
  if (bystander === undefined) throw new Error('BAY fields one pig of the player\'s')
  const x = centreOf(48) + 100
  const z = centreOf(46) - 100
  const from = heard.length
  const made = (): BattleEvent[] => heard.slice(from).filter((event) => event.kind === 'crateMade')

  // exe: script/move-to-objective.md, 0x4A78BC..0x4A78D9 — a pig that is not
  // the one whose turn it is runs nothing there.
  standAt(bystander, query, x, z)
  engine.update(FRAME)
  expect(made()).toEqual([])

  // exe: 0x4A7A81, 0x4A7C55 — the acting pig on tile (48, 46), on its feet: a
  // CRATE1 at its own spot, holding the value 14 through 0x4D9DC8 × 5.
  standAt(acting, query, x + 50, z - 50)
  engine.update(FRAME)
  expect(made()).toHaveLength(1)
  const crate = made()[0]
  if (crate.kind !== 'crateMade') throw new Error('not a crate')
  expect(crate.name).toBe('CRATE1')
  expect({ x: crate.at.x, z: crate.at.z }).toEqual({ x: x + 50, z: z - 50 })
  // exe: 0x4A7CA5 — section 8, file 09, "here are some toys".
  const said = heard.slice(from).flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))
  expect(said).toHaveLength(1)
  expect(said[0]).toMatch(/SGEN09\d\d\.wav$/)
  // exe: 0x4A7CCE — `Pig::React(14)` on the pig whose turn it is: it whistles.
  expect(heard.slice(from).filter((event) => event.kind === 'dropWhistled')).toEqual([{ kind: 'dropWhistled', pig: acting.id }])
  // exe: 0x4A7C55 with a count of 0x32, 0x46450D..0x464559 — held back,
  // hidden, and not there to be taken…
  expect(heard.slice(from)).toContainEqual({ kind: 'shown', id: crate.id, visible: false })
  expect(heard.slice(from).some((event) => event.kind === 'collected')).toBe(false)
  // …and the turn in mode 13 (0x495420): nobody drives.
  expect(engine.battle.situation().locked).toBe(true)
  // exe: 0x464B85..0x464BA4 — 50 frames on, switched on under its canopy.
  const sent = (): boolean => heard.slice(from).some((event) => event.kind === 'crateSent')
  // The update the pig arrived in counted its own first steps, so from there
  // to the canopy is the 50 frames less up to one FRAME.
  const waited = runUntil(engine, sent, 5) + FRAME
  expect(waited).toBeGreaterThan(fromExeFrames(49))
  expect(waited).toBeLessThanOrEqual(fromExeFrames(50) + FRAME)
  expect(heard.slice(from).some((event) => event.kind === 'collected')).toBe(false)
  // It comes down on the pig's own spot; once all is still the pig is handed
  // back (0x494729) and takes it where it stands (lib/game/scenery.ts).
  const collected = (): BattleEvent | undefined => heard.slice(from).find((event) => event.kind === 'collected')
  runUntil(engine, () => collected() !== undefined, 30)
  expect(heard.slice(from).some((event) => event.kind === 'crateLanded')).toBe(true)
  const taken = collected()
  if (taken?.kind !== 'collected') throw new Error('the pig did not take the crate at its feet')
  expect({ skill: taken.skill, amount: taken.amount }).toEqual({ skill: skillFromCrate(14), amount: 5 })
  expect(game.currentPig).toBe(acting)
})

test('on FOOT the same walk earns a medal and file 10, and taking it says nothing more', async () => {
  test.setTimeout(120_000)
  const { engine, game, query, heard } = await build('FOOT')
  const acting = game.currentPig
  expect(game.players[0].pigs).toContain(acting)
  const from = heard.length
  // exe: 0x4A7A0D — model 0x17, PROPOINT, on tile (15, 50).
  standAt(acting, query, centreOf(15), centreOf(50))
  engine.update(FRAME)
  const made = heard.slice(from).filter((event) => event.kind === 'crateMade')
  expect(made.map((event) => (event.kind === 'crateMade' ? event.name : ''))).toEqual(['PROPOINT'])
  // exe: 0x4A7A0D with a count of 0x32 — held back fifty frames: nothing yet.
  expect(acting.medals).toBe(0)
  // exe: 0x4A7A7C → 0x4A7CCE — the medal arm whistles too.
  expect(heard.slice(from).filter((event) => event.kind === 'dropWhistled')).toEqual([{ kind: 'dropWhistled', pig: acting.id }])
  // Down and taken where the pig stands: one medal on the tally (0x4659D2),
  // counted against the marker whose command made it.
  runUntil(engine, () => acting.medals > 0, 30)
  expect(acting.medals).toBe(1)
  const point = heard.slice(from).find((event) => event.kind === 'promotionPoint')
  expect(point).toMatchObject({ kind: 'promotionPoint', pig: acting.id, id: game.recordOf(acting.id) })
  // exe: 0x4A7A53 — file 10 is his ONE line: walking into a PROPOINT plays
  // nothing (`Pig::GiveSkill`'s kind 3, 0x4659D2, is the increment and the
  // whoop; `anim/moment-sounds.md`).
  const said = heard.slice(from).flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))
  expect(said).toHaveLength(1)
  expect(said[0]).toMatch(/SGEN10\d\d\.wav$/)
})
