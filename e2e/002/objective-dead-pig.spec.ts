// PHASE 002 (headless) — KILL A PIG WHOSE MARKER CARRIES A SUPPLY DROP, AND IT
// DROPS.
//
// SUPLINE's five CO_ME spawn markers carry opcode 1 (docs/facts/objectives.md,
// e2e/002/objective-drop.spec.ts counts them). The loader hangs a marker's
// command on the pig it builds (0x4A62A7), and the death dispatcher's shared
// tail runs it once the corpse has come apart: the camera on the dying pig
// (0x468AA8), then `Object::RunScript` on the pig (0x468AE5) —
// `damage/remains.md` § The end, `script/notes.md` § Who runs it. Opcode 1
// makes a crate at the command's own tile (0x4AA1BD), built "just placed", so
// it waits hidden for the after-blow wait's crate turn and comes down under its
// canopy (0x46422D, 0x4661A0 → 0x466010; `turns/crate-turn-camera.md`).
//
// Engine-headless, on the real map data: no app, no renderer. The pig is
// killed by the engine's own `killed` (a poison's or a fall's), its corpse
// plays out, and the crate comes out of the scenery. The arms one by one are
// unit/deadPigCommand.spec.ts.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { die } from '../../src/lib/game/health'
import { tileCentre } from '../../src/lib/game/scriptDrop'
import { skillFromCrate } from '../../src/lib/game/skills'

const MAP = 'SUPLINE'
/** Opcode 1, the supply or medical drop (`script/notes.md`, 0x4AA1BD). */
const MAKE_CRATE = 1

test("killing a pig from one of SUPLINE's CO_ME markers drops its crate at the command's tile", async () => {
  test.skip(!existsSync(path.join(GAME_DIR, 'warhogs_.exe')), `no game install at ${GAME_DIR}`)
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
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()

  // [measured] the map carries them: five CO_ME markers of opcode 1.
  const carriers = objects.filter((one) => one.fields[14] === MAKE_CRATE && one.name.toUpperCase() === 'CO_ME')
  expect(carriers).toHaveLength(5)
  // A pig built from one of them, not the one whose turn it is.
  const pigs = game.players.flatMap((player) => player.pigs)
  const victim = pigs.find((pig) => pig !== game.currentPig && carriers.some((one) => one.id === game.recordOf(pig.id)))
  if (victim === undefined) throw new Error(`${MAP} fields no pig from a CO_ME marker`)
  const record = carriers.find((one) => one.id === game.recordOf(victim.id))
  if (record === undefined) throw new Error('the victim has no marker')

  // Today's gap: nothing is made before the death.
  const made = (): BattleEvent[] => heard.filter((event) => event.kind === 'crateMade')
  expect(made()).toEqual([])

  // The engine's own death: what the turn-end pass does to a pig under a point,
  // its mark included (lib/game/battle/hurtWatch.ts).
  die(victim)
  bus.emit({ kind: 'killed', pig: victim.id })
  engine.corpses.mark(victim)
  const landed = (): boolean => heard.some((one) => one.kind === 'crateLanded')
  /** Every frame from the make to the switch-on: whether it was held, hidden. */
  const waited: { held: boolean; hidden: boolean; waiting: boolean }[] = []
  for (let frame = 0; frame < 25 * 60 && !landed(); frame++) {
    engine.update(STEP_SECONDS)
    const one = made()[0]
    if (one?.kind !== 'crateMade' || heard.some((event) => event.kind === 'crateSent')) continue
    waited.push({
      held: engine.scenery.holding(),
      hidden: !engine.scenery.remaining().some((each) => each.id === one.id),
      waiting: engine.battle.view().aftermath !== null
    })
  }

  // exe: 0x468AE5 — after the corpse came apart: its remains, then the crate.
  expect(victim.gone).toBe(true)
  const remains = heard.findIndex((one) => one.kind === 'remains' && one.pig === victim.id)
  expect(remains).toBeGreaterThanOrEqual(0)
  expect(made()).toHaveLength(1)
  const event = made()[0]
  if (event.kind !== 'crateMade') throw new Error('not a crate')
  expect(heard.indexOf(event)).toBeGreaterThan(remains)

  // exe: script/notes.md, 0x4AA1BD — model 0x15 (CRATE2) when field 15's high
  // byte is 0xFF, else 0x14 (CRATE1), at `tile << 9 − 0x3F00` of the command's
  // own tile, fields 25 and 27 (0x4A7130).
  const value = (record.fields[15] >> 8) & 0xff
  expect(event.name).toBe(value === 0xff ? 'CRATE2' : 'CRATE1')
  expect({ x: event.at.x, z: event.at.z }).toEqual({ x: tileCentre(record.fields[25]), z: tileCentre(record.fields[27]) })
  const crate = engine.scenery.uncollected().find((one) => one.id === event.id)
  if (crate === undefined) throw new Error('the made crate is not on the field')
  // exe: 0x4AA1BD — the value through 0x4D9DC8 × `[cmd+4]`, or the health
  // crate's points.
  expect(crate.skill).toBe(value === 0xff ? null : skillFromCrate(value))
  expect(crate.amount).toBe(record.fields[16] & 0xff)
  // exe: the maker's "just placed" byte (0x46422D): hidden, held, while the
  // wait stands (0x495420 at 0x4AA2BB) …
  expect(heard).toContainEqual({ kind: 'shown', id: event.id, visible: false })
  expect(waited.length, 'frames between the make and the switch-on').toBeGreaterThan(0)
  expect(waited.every((one) => one.held && one.hidden && one.waiting)).toBe(true)
  // …until the crate turn sends it down (0x4952DD → 0x4661A0 → 0x466010), and
  // it lands.
  expect(heard.filter((one) => one.kind === 'crateSent')).toEqual([{ kind: 'crateSent', id: event.id }])
  expect(heard.filter((one) => one.kind === 'crateLanded').map((one) => (one.kind === 'crateLanded' ? one.id : 0))).toEqual([event.id])
})
