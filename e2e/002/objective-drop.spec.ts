// PHASE 002 (headless) — BLOW UP WHAT CARRIES A SUPPLY DROP, AND IT DROPS.
//
// MASHED, the campaign's tenth mission (lib/game/missions.ts), carries five
// bridge pieces whose command is opcode 13: four BRIDGE_C and a BRIDG_C2, every
// one waiting on label 30, value 67 for 1, drop point (≈10000, ≈512). The exe
// runs the command when the piece breaks (0x48d972), and the arm of 13 makes a
// CRATE1 of 38 SUPER TNT at that tile — but only once no other piece's command
// is still live (the shared head of 13..18, 0x4AA369). `script/notes.md`,
// `skills/crate-makers.md`; the arms one by one are unit/scriptDrop.spec.ts.
//
// Engine-headless, on the real map data: no app, no renderer. The bridge is
// broken by real TNT bursts (lib/game/blast.ts), the battle pays the script step
// the break owes (lib/game/battle/aftermathBeat.ts), and the crate comes out of
// the scenery.

import path from 'node:path'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { burst } from '../../src/lib/game/blast'
import { blastRange, lobOf } from '../../src/lib/game/grenade'
import { CRATE_RECORDS, tileCentre } from '../../src/lib/game/scriptDrop'
import { sargeFile } from '../../src/lib/game/sergeant'
import { SKILL } from '../../src/lib/game/skills'

const MAP = 'MASHED'
const FRAME = 1 / 15
/** Skill 38, SUPER TNT — crate byte 67 through 0x4D9DC8 (lib/game/skills.ts). */
const SUPER_TNT = 38

test('every crate a map places is one of two records — the ones a made crate copies', () => {
  // [measured] over all 61 shipped POGs: the type and the box counts a made
  // crate is given (lib/game/scriptDrop.ts, CRATE_RECORDS).
  const maps = path.join(GAME_DIR, 'Maps')
  const pogs = readdirSync(maps).filter((name) => /\.pog$/i.test(name))
  expect(pogs.length).toBe(61)
  const seen = new Map<string, Set<string>>()
  for (const name of pogs) {
    for (const one of parsePog(readFileSync(path.join(maps, name)))) {
      const model = one.name.toUpperCase()
      if (model !== 'CRATE1' && model !== 'CRATE2') continue
      const shape = JSON.stringify([one.type, one.fields[8], one.fields[9], one.fields[10], one.shape])
      seen.set(model, (seen.get(model) ?? new Set()).add(shape))
    }
  }
  const { supply, medical } = CRATE_RECORDS
  expect([...(seen.get('CRATE1') ?? [])]).toEqual([JSON.stringify([supply.type, ...supply.box, 0])])
  expect([...(seen.get('CRATE2') ?? [])]).toEqual([JSON.stringify([medical.type, ...medical.box, 0])])
})

test('which shipped records carry opcode 1 or 13 — the carriers of a made crate', () => {
  // [measured] over all 61 shipped POGs, every record whose field 14 is 1 or 13
  // (docs/facts/objectives.md cites this): map, opcode, model and how many.
  const maps = path.join(GAME_DIR, 'Maps')
  const pogs = readdirSync(maps).filter((name) => /\.pog$/i.test(name))
  expect(pogs.length).toBe(61)
  const counted = new Map<string, number>()
  for (const name of pogs) {
    const map = name.replace(/\.pog$/i, '').toUpperCase()
    for (const one of parsePog(readFileSync(path.join(maps, name)))) {
      const opcode = one.fields[14]
      if (opcode !== 1 && opcode !== 13) continue
      const key = `${map} ${opcode} ${one.name.toUpperCase()}`
      counted.set(key, (counted.get(key) ?? 0) + 1)
    }
  }
  const found = [...counted].map(([key, n]) => `${key} x${n}`).sort()
  expect(found).toEqual(
    [
      // opcode 13
      'BHILL 13 BIG_GUN x1',
      'GENMUD 13 AM_TANK x1',
      'GENMUD 13 BIG_GUN x1',
      'GENMUD 13 BUSH1 x1',
      'GENMUD 13 PILLBOX x1',
      'GENMUD 13 TANK x1',
      'MASHED 13 BRIDGE_C x4',
      'MASHED 13 BRIDG_C2 x1',
      'RUMBLE 13 HV_ME x1',
      'TRENCH 13 TENT_S x2',
      // opcode 1
      'ARTGUN 1 DUMMY x4',
      'BOOM 1 S1W01PPP x10',
      'FINAL 1 SW2ARM x4',
      'FJORDS 1 PILLBOX x5',
      'LIBERATE 1 HV_ME x1',
      'LIBERATE 1 M1S_WD01 x1',
      'RUMBLE 1 SN_ME x1',
      'SUPLINE 1 CO_ME x5'
    ].sort()
  )
})

test("blowing up MASHED's bridge drops the SUPER TNT crate, and the sergeant says file 05", async () => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
    test.skip(true, `no game install at ${GAME_DIR}`)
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
      map: MAP,
      parachutes: true
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  while (engine.dropIn.running()) engine.update(FRAME)
  game.cutTurnStart()

  // The map carries them: five pieces of opcode 13 on label 30, value 67.
  const pieces = objects.filter((one) => one.fields[14] === 13)
  expect(pieces.map((one) => one.name.toUpperCase()).sort()).toEqual([
    'BRIDGE_C',
    'BRIDGE_C',
    'BRIDGE_C',
    'BRIDGE_C',
    'BRIDG_C2'
  ])
  expect(new Set(pieces.map((one) => one.fields[15]))).toEqual(new Set([(67 << 8) | 30]))
  const crates = (): number => engine.scenery.remaining().length
  const before = crates()

  const row = lobOf(SKILL.TNT)
  if (!row) throw new Error('TNT has no lob row')
  const charge = { damage: row.damage, reach: blastRange(row), force: row.force }
  const blow = (at: { x: number; y: number; z: number }): void => {
    burst(
      at,
      charge,
      {
        pigs: () => game.players.flatMap((player) => player.pigs),
        targets: engine.targets,
        present: (id) => !engine.scenery.absent(id),
        training: false
      },
      bus.emit
    )
    // …and let the battle pay what the breaks owe once the burst has played.
    for (let frame = 0; frame < 15 * 8; frame++) engine.update(FRAME)
  }
  const made = (): BattleEvent[] => heard.filter((event) => event.kind === 'crateMade')
  const standing = (id: number): boolean => engine.targets.some((one) => one.id === id)

  // Burst by burst, on whichever piece still stands. While any piece stands
  // there is no crate — its command is live and the head of 13..18 does
  // nothing (0x4AA369) — and TNT's reach takes more than one piece a burst,
  // which the exe pays one break handler at a time (0x48d972): every break
  // owes its step, and the last one paid finds nobody left.
  let most = 0
  for (const piece of [...pieces].sort((a, b) => b.z - a.z)) {
    if (!standing(piece.id)) continue
    const before = pieces.filter((one) => standing(one.id)).length
    blow(engine.scenery.at(piece.id) ?? { x: piece.x, y: 0, z: piece.z })
    const left = pieces.filter((one) => standing(one.id)).length
    most = Math.max(most, before - left)
    expect(standing(piece.id), `piece ${piece.id} broke`).toBe(false)
    if (left > 0) expect(made(), `a crate with ${left} piece(s) still up`).toEqual([])
  }
  expect(most, 'one burst took two pieces or more').toBeGreaterThanOrEqual(2)

  // exe: script/notes.md, 0x4AA4C8 — one crate, model 0x14 (CRATE1), at the
  // tile of the command that ran it, the last piece's: field 25 ≈ 10000 is
  // tile 51, centre 9984, and field 27 is 498..525 — tile 32 or 33, centre 256
  // or 768 (0x4A7130, then `tile << 9 − 0x3F00`).
  expect(made()).toHaveLength(1)
  const event = made()[0]
  if (event.kind !== 'crateMade') throw new Error('not a crate')
  expect(event.name).toBe('CRATE1')
  const tiles = pieces.map((one) => JSON.stringify({ x: tileCentre(one.fields[25]), z: tileCentre(one.fields[27]) }))
  expect(new Set(tiles)).toEqual(new Set([JSON.stringify({ x: 9984, z: 256 }), JSON.stringify({ x: 9984, z: 768 })]))
  expect(tiles).toContain(JSON.stringify({ x: event.at.x, z: event.at.z }))
  expect(crates()).toBe(before + 1)
  const crate = engine.scenery.remaining().find((one) => one.id === event.id)
  // exe: 0x4AA5A8 — `[cmd+3]` (67 through 0x4D9DC8) × `[cmd+4]` (1).
  expect(crate?.skill).toBe(SUPER_TNT)
  expect(crate?.amount).toBe(1)
  // exe: 0x4AA60F — section 4, file 05: a supply drop.
  const said = heard.filter((one) => one.kind === 'sergeant' && one.section === 4)
  expect(said).toHaveLength(1)
  if (said[0].kind !== 'sergeant') throw new Error('not a line')
  expect(sargeFile(said[0].section, said[0].line)).toMatch(/SGEN05\d\d\.wav$/)
})
