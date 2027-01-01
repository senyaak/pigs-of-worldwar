// PHASE 002 (domain) — the campaign squad screen's actions, #703: record 12
// has START MISSION and SAVE TEAM and nothing else, and START MISSION plays
// the campaign's next mission. Pure, no Electron, no installation.
//
// Every rule is the exe's: `frontend/player-screen.md` and
// `frontend/cheat-mission-select.md` in the disasm repo, each address beside
// the assertion it backs.

import { test, expect } from '@playwright/test'
import { seeded } from '../src/lib/game/random'

import { ACTIONS, ActionText, PLACES, SAVE, START } from '../src/renderer/src/ui/playerActions'
import { StartGoes, startMissionGoes } from '../src/lib/game/startMission'
import { finishMission, newGame, nextMap } from '../src/lib/game/save'
import { mapAt, mapId } from '../src/lib/game/missions'
import { SQUAD_SIZE, newSquad } from '../src/lib/game/roster'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
const MADE_AT = '2026-12-21T10:00:00.000Z'
const fresh = (): ReturnType<typeof newGame> => newGame('PIGS', 0, newSquad(NAMES, [], 0), MADE_AT)

test('R1: the squad screen has the exe\'s two actions and no MISSION SELECT', { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md § The actions' words — record 12 splits its
  // items at [0x4C0D44] = 2 (its enter hook, 0x42CEA3): START MISSION and SAVE
  // TEAM, fetext 50 and 51, in boxes 17 and 18, and a pig row from item 2 on.
  expect(ACTIONS).toEqual([ActionText.StartMission, ActionText.SaveTeam])
  expect([ActionText.StartMission, ActionText.SaveTeam]).toEqual([50, 51])
  // exe: frontend/cheat-mission-select.md § When the list gets its 26 rows —
  // record 12's count is 10: the eight pigs and the two actions, no third row.
  expect(PLACES).toBe(10)
  expect([START, SAVE]).toEqual([SQUAD_SIZE, SQUAD_SIZE + 1])
})

test('R2: START MISSION plays the campaign\'s next mission', { tag: '@nodata' }, () => {
  // exe: frontend/cheat-mission-select.md — action 15 backs the team up
  // (0x42C106) and goes to record 22, the launch: the next mission starts.
  const later = { ...fresh(), position: 4 }
  expect(startMissionGoes(later, false)).toBe(StartGoes.Launch)
  // The mission launched is the one the position byte names, through the
  // campaign's order (army/notes.md, the table at 0x4D17F0): position 4 is
  // map 3, DEVI.
  expect(nextMap(later)).toBe('DEVI')
  // …and a win moves it on, so the next START MISSION plays the one after.
  const won = finishMission(later, later.squad, 0, MADE_AT, seeded(1))
  expect(startMissionGoes(won, false)).toBe(StartGoes.Launch)
  expect(nextMap(won)).toBe(mapAt(5))
  // exe: frontend/confirm-box.md, 0x42C10E — position 0 asks PLAY TRAINING
  // MISSION?, record 39, first.
  expect(startMissionGoes(fresh(), false)).toBe(StartGoes.AskTraining)
  // exe: frontend/cheat-mission-select.md — a NAUGHTY PIGS team's flag swaps
  // the parameter to 44 after the position test, so it wins over both
  // (0x42C11D, 0x42C10E..0x42C12A). The cheat (#110) is unchanged.
  expect(startMissionGoes(fresh(), true)).toBe(StartGoes.Cheat)
  expect(startMissionGoes(later, true)).toBe(StartGoes.Cheat)
})

test('#703 the board names BOOT CAMP at position 0, the map the position byte points at', { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md § The BOARD's words — with an action lit the
  // board prints fetext [0x4D17F0 + 4·[team+0x53]] + 249 (0x428AD3..0x428AEF):
  // the map of the position itself, which at position 0 is CAMP, map 10.
  expect(nextMap(fresh())).toBe('CAMP')
  expect(mapId('CAMP')).toBe(10)
})
