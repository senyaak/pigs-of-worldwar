// PHASE 002 (domain) — the KILL COUNTER. Pure, no Electron, no installation.
//
// A `killed` event carries the weapon's owner as `by` where a weapon has one,
// and nothing where the map did it (water, a minefield). That is NOT who the
// kill counts for: the exe's kill handler credits the pig whose TURN it is,
// and only for a victim of another side (`damage/kill-handler.md`,
// 0x467DB9..0x467DC5, 0x467E11), and the roster writeback copies that tally
// into the debrief's slot (`debrief/notes.md`, 0x497930: `+0x1D0` → `+0x18`).
// The campaign then puts the tally on the record: `credit` in
// lib/game/roster.ts is `Team::EndOfMission`'s two adders, missions++ and
// score += kills.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { NO_BODY } from '../src/lib/game/body'
import { burst } from '../src/lib/game/blast'
import { createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { blastReach } from '../src/lib/game/grenade'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { credit, fall, killsBySlot, newSquad, regroup } from '../src/lib/game/roster'
import { newGame, parse, serialise } from '../src/lib/game/save'
import { terrain, terrainBlocks } from './fixture'

/** Two pigs a side on flat ground in a whole headless engine, the turn's card
 * cut: side 0 is the debrief's. */
function battle(): { game: Game; engine: Engine; bus: BattleBus } {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [
      { x: 0, z: 0, body: NO_BODY },
      { x: 1024, z: 0, body: NO_BODY },
      { x: 4096, z: 4096, body: NO_BODY },
      { x: 5120, z: 4096, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  return { game, engine, bus }
}

/** A pig dies of a blow `by` dealt: its health gone, and the bus told. */
const dies = (bus: BattleBus, victim: Pig, by: Pig): void => {
  victim.health = 0
  bus.emit({ kind: 'killed', pig: victim.id, by: by.id })
}

/** What the debrief hands the campaign: side 0's kills by roster slot. */
const debriefKills = (game: Game, engine: Engine): number[] =>
  killsBySlot(game.players[0].pigs, engine.battle.kills)

test('R1: a kill counts for the pig whose turn it is, not the weapon\'s owner', { tag: '@nodata' }, () => {
  const { game, engine, bus } = battle()
  const [able, baker] = game.players[0].pigs
  const [charlie, dog] = game.players[1].pigs
  // Side 0 opens on its first pig (lib/game/game.ts, `activePig: 0`).
  expect(game.currentPig).toBe(able)

  // ABLE's turn: a mine of BAKER's, laid earlier, takes CHARLIE.
  dies(bus, charlie, baker)
  // exe: damage/kill-handler.md, 0x467DB9..0x467DC5 — the kill handler reads
  // the acting side's pig, [[game+0x4FC]+0x10], whoever did the killing; and
  // 0x467E11 — [pig+0x1D0] + 1 for a victim of another side. The writeback
  // copies +0x1D0 into the slot's +0x18 (debrief/notes.md, 0x497930).
  expect(debriefKills(game, engine)).toEqual([1, 0])

  // Round to side 0 again, and its cursor has stepped on to BAKER
  // (`Game::NextTurn`): ABLE's charge, laid on its own turn, takes DOG now.
  game.endTurn()
  game.endTurn()
  expect(game.currentPig).toBe(baker)
  dies(bus, dog, able)
  // exe: 0x467DB9..0x467DC5, 0x467E11 — BAKER's turn, so BAKER's kill.
  expect(debriefKills(game, engine)).toEqual([1, 1])
})

test('R2: no kill for a victim of the acting pig\'s own side', { tag: '@nodata' }, () => {
  const { game, engine, bus } = battle()
  const [able, baker] = game.players[0].pigs
  const [charlie, dog] = game.players[1].pigs
  expect(game.currentPig).toBe(able)

  // ABLE's turn: CHARLIE's charge, laid on its own turn, takes BAKER — one
  // of the acting pig's side.
  dies(bus, baker, charlie)
  // exe: damage/kill-handler.md, 0x467DCE — same side as the acting pig goes
  // to the friendly counters (+0x1D1, 0x467DD2), not to +0x1D0 (0x467E11),
  // which is all the debrief's slot is given (debrief/notes.md, 0x497930).
  expect(debriefKills(game, engine)).toEqual([0, 0])

  // …and on THEIR turn, ABLE's mine takes DOG: a victim of the acting side
  // again, so nobody's kill — not the mine's owner's either.
  game.endTurn()
  expect(game.players[1].pigs).toContain(game.currentPig)
  dies(bus, dog, able)
  // exe: 0x467DCE → 0x467DD2, the friendly arm, for the side whose turn it is.
  expect(debriefKills(game, engine)).toEqual([0, 0])
  expect(engine.battle.kills(able.id)).toBe(0)
})

const twoPigs = (): Game =>
  new Game({
    players: [
      { name: 'OURS', pigNames: ['KILLER'] },
      { name: 'THEIRS', pigNames: ['VICTIM'] }
    ],
    spawns: [
      { x: 0, z: 0, body: NO_BODY },
      { x: 2000, z: 0, body: NO_BODY }
    ]
  })

test("a blast's kill names its attacker, and a mine's names nobody", { tag: '@nodata' }, () => {
  const game = twoPigs()
  const killer = game.players[0].pigs[0]
  const victim = game.players[1].pigs[0]
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))

  // A grenade's burst, owner threaded through — a hundred points on a grunt
  // of fifty is a death, and the `killed` it announces carries the thrower.
  burst(
    { x: victim.position.x, y: victim.position.y, z: victim.position.z },
    { damage: 12800, reach: blastReach(1024) },
    { pigs: () => [victim], targets: [], present: () => true, training: false },
    bus.emit,
    killer.id
  )
  expect(heard.find((event) => event.kind === 'killed')).toMatchObject({
    pig: victim.id,
    by: killer.id
  })

  // A MINE passes no owner — the map's own weapon — and its kill blames nobody.
  const again = twoPigs()
  const mined = again.players[1].pigs[0]
  const heardMine: BattleEvent[] = []
  const busMine = createBus()
  busMine.on((event) => heardMine.push(event))
  burst(
    { x: mined.position.x, y: mined.position.y, z: mined.position.z },
    { damage: 12800, reach: blastReach(1024) },
    { pigs: () => [mined], targets: [], present: () => true, training: false },
    busMine.emit
  )
  const killed = heardMine.find((event) => event.kind === 'killed')
  expect(killed).toMatchObject({ pig: mined.id })
  expect((killed as { by?: number }).by).toBeUndefined()
})

test('a mission on the record: the fielded count it, and the kills land by slot', { tag: '@nodata' }, () => {
  const squad = newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [])
  const after = credit(squad, 3, [2, 0, 1])
  // The three that fought: a mission each, their own kills each.
  expect(after.slice(0, 3).map((pig) => pig.missions)).toEqual([1, 1, 1])
  expect(after.slice(0, 3).map((pig) => pig.score)).toEqual([2, 0, 1])
  // The bench: untouched.
  expect(after.slice(3).every((pig) => pig.missions === 0 && pig.score === 0)).toBe(true)
  // Copying, like regroup — the squad handed in is not written to.
  expect(squad[0].missions).toBe(0)
  // A slot the tally names nothing for played the mission and scored nothing.
  const quiet = credit(squad, 5, [])
  expect(quiet[4].missions).toBe(1)
  expect(quiet[4].score).toBe(0)
})

test('a death is counted when the pig GETS UP — the remake\'s own third number', { tag: '@nodata' }, () => {
  // Three down: the first to fall is gone for good, the last two return —
  // and the RETURN is the count, so what leaves the roster takes its number
  // with it and a squad of eight never carries a dead pig's total.
  const squad = newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [])
  fall(squad, 0)
  fall(squad, 1)
  fall(squad, 2)
  const { squad: after } = regroup(squad, 0)
  // A is gone; B and C are back, each one death the wiser.
  expect(after.map((pig) => pig.name).slice(0, 2)).toEqual(['B', 'C'])
  expect(after[0].deaths).toBe(1)
  expect(after[1].deaths).toBe(1)
  // The untouched five and the draft all stand at zero.
  expect(after.slice(2).every((pig) => pig.deaths === 0)).toBe(true)
})

test('a save from before the deaths counter is repaired at the door', { tag: '@nodata' }, () => {
  const save = newGame('OLD', 0, newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], []), '2026-01-01')
  // Strip the field the way an old file simply never had it.
  const raw = JSON.parse(serialise(save)) as { squad: Record<string, unknown>[] }
  for (const pig of raw.squad) delete pig.deaths
  const read = parse(JSON.stringify(raw))
  expect(read).not.toBeNull()
  expect(read!.squad.every((pig) => pig.deaths === 0)).toBe(true)
})
