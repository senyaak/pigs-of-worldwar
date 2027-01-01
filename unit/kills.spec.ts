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
import { seeded } from '../src/lib/game/random'

import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { NO_BODY } from '../src/lib/game/body'
import { burst } from '../src/lib/game/blast'
import { createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { blastReach } from '../src/lib/game/grenade'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { die } from '../src/lib/game/health'
import { credit, fall, killsBySlot, newSquad, regroup } from '../src/lib/game/roster'
import { newGame, parse, serialise } from '../src/lib/game/save'
import { newArmySettings } from '../src/lib/game/armySettings'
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
  die(victim)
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

  // A burst, owner threaded through — a hundred and twenty points on a grunt
  // of fifty is past the overkill, the one death a blow deals on the spot
  // (exe: damage/dying-body.md, 0x467CB1), and its `killed` carries the thrower.
  burst(
    { x: victim.position.x, y: victim.position.y, z: victim.position.z },
    { damage: 15360, reach: blastReach(1024) },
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
    { damage: 15360, reach: blastReach(1024) },
    { pigs: () => [mined], targets: [], present: () => true, training: false },
    busMine.emit
  )
  const killed = heardMine.find((event) => event.kind === 'killed')
  expect(killed).toMatchObject({ pig: mined.id })
  expect((killed as { by?: number }).by).toBeUndefined()
})

test('a mission on the record: the fielded count it, and the kills land by slot', { tag: '@nodata' }, () => {
  const squad = newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [], 0)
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

test('R1: a pig that gets up after a mission carries no deaths count', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § The battle → roster writeback, 0x497930 — every
  // field the battle hands the roster slot is named there (the slot emptied,
  // kills, damage, PROPOINTs, the ORDER OF DEATH `+0x2C`), and none is a
  // count of deaths: a death is `fell` and the slot emptying, nothing more
  // (§ What it draws, The five fielded slots, 0x48486F).
  const squad = newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [], 0)
  fall(squad, 0)
  fall(squad, 1)
  fall(squad, 2)
  const { squad: after } = regroup(squad, 0, 0, seeded(1))
  // exe: debrief/notes.md § What it draws, 0x4848A2 (the complement of
  // 0x4509F1) — with three down, a pig whose order is under fallen − 2 is
  // gone, so the first to fall stays down and the last two get up, in their
  // own slots (the fill puts the bench's last pig into slot 0,
  // debrief/edit-squad.md § Compaction).
  expect(after.map((pig) => pig.name).slice(0, 3)).toEqual(['H', 'B', 'C'])
  // The two that got up, and everyone else, carry no count of it.
  expect(after.every((pig) => !('deaths' in pig))).toBe(true)
  // A fresh squad has no such field either.
  expect(squad.every((pig) => !('deaths' in pig))).toBe(true)
})

test('R2: a save written with the old deaths count loads, the count dropped', { tag: '@nodata' }, () => {
  const save = newGame('OLD', 0, newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [], 0), '2026-01-01')
  // A file from before this change: every pig carries `deaths`, some above 0.
  const raw = JSON.parse(serialise(save, newArmySettings())) as { squad: Record<string, unknown>[] }
  raw.squad.forEach((pig, slot) => {
    pig.deaths = slot % 3
  })
  const read = parse(JSON.stringify(raw))
  expect(read).not.toBeNull()
  // The rest of the pig comes through as it was written…
  expect(read!.squad.map((pig) => pig.name)).toEqual(save.squad.map((pig) => pig.name))
  // …and the number the exe does not have is gone, so the next write of the
  // save does not carry it on (exe: debrief/notes.md, 0x497930, as R1).
  expect(read!.squad.every((pig) => !('deaths' in pig))).toBe(true)
  expect(serialise(read!, newArmySettings())).not.toContain('deaths')
})
