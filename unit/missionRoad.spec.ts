// THE ROAD INTO A CAMPAIGN MISSION (ui/missionRoad.ts): what comes up, in which
// order, from the front end and off the debrief's RETRY (#1368). `[exe]` the
// disasm repo's pigmap/load-screen.md § Where it is called.

import { expect, test } from '@playwright/test'

import { newSquad } from '../src/lib/game/roster'
import { newGame } from '../src/lib/game/save'
import type { SaveGame } from '../src/lib/game/save'
import { createMissionRoad } from '../src/renderer/src/ui/missionRoad'
import type { MissionRoad } from '../src/renderer/src/ui/missionRoad'

enum Screen {
  LoadDimmed = 'the load screen over the dimmed screen',
  LoadToMap = 'the load screen into the world map',
  WorldMap = 'the world map',
  Briefing = 'the briefing'
}

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
const at = (position: number): SaveGame => ({
  ...newGame('ROAD', 0, newSquad(NAMES, [0, 1, 2, 3, 4, 5, 6, 7], 0), '2027-01-01T00:00:00.000Z'),
  position
})

/** A road whose screens write down that they came up, and whether each load
 * screen had ended before the next one did. */
function recorded(): { road: MissionRoad; seen: Screen[] } {
  const seen: Screen[] = []
  const crossing = (screen: Screen) => async (): Promise<void> => {
    const before = seen.length
    await Promise.resolve()
    expect(seen, 'nothing comes up while the load screen runs').toHaveLength(before)
    seen.push(screen)
  }
  const road = createMissionRoad({
    crossDimmed: crossing(Screen.LoadDimmed),
    crossToWorldMap: crossing(Screen.LoadToMap),
    worldMap: () => seen.push(Screen.WorldMap),
    briefing: () => seen.push(Screen.Briefing)
  })
  return { road, seen }
}

test('#1368 R1: RETRY brings the world map with no load screen before it', { tag: '@nodata' }, async () => {
  // exe: 0x47E8AC..0x47E8DA — the debrief's RETRY (0x47E712) lands past both
  // load screen calls and goes on to the world map (0x47E91F → 0x482C30).
  for (let position = 1; position < 26; position++) {
    const { road, seen } = recorded()
    await road.retry(at(position))
    expect(seen, `position ${position}`).toEqual([Screen.WorldMap])
  }
})

test('#1368 UNCHANGED: a mission started from the front end has its load screen first', { tag: '@nodata' }, async () => {
  // exe: 0x47E8CA — any mission but map 10: the load screen over the world map.
  const mission = recorded()
  await mission.road.fromFrontend(at(1))
  expect(mission.seen).toEqual([Screen.LoadToMap, Screen.WorldMap])
  // exe: 0x47E8A6..0x47E8AC, 0x47E916 — map 10: the dim, and no world map.
  const training = recorded()
  await training.road.fromFrontend(at(0))
  expect(training.seen).toEqual([Screen.LoadDimmed, Screen.Briefing])
})
