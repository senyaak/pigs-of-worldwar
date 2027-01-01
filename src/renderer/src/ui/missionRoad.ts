// THE ROAD INTO A CAMPAIGN MISSION: which screens stand between the one that is
// left and the briefing page (`[exe]` pigmap/load-screen.md § Where it is
// called, pigmap/notes.md § The pre-mission chain).
//
// From the FRONT END a load screen comes first: the dim and the grunt running
// in before the training ground (0x47E8A6..0x47E8AC), the grunt walking away
// into the world map before any other (0x47E8CA). RETRY on the debrief never
// enters the front end and lands past both (0x47E712 → 0x47E8DA). Then, on
// either road, the world map's own show, which the training ground skips
// (0x47E916..0x47E91F), and the briefing.
//
// It keeps only the order; the screens are handed in.

import { BeforeMission, beforeMission } from '../../../lib/game/loadingPig/when'
import { mapAt, mapId } from '../../../lib/game/missions'
import type { SaveGame } from '../../../lib/game/save'

export interface MissionScreens {
  /** The load screen over the screen as it stands, dimmed first. */
  crossDimmed(save: SaveGame): Promise<void>
  /** The load screen whose picture is the world map. */
  crossToWorldMap(save: SaveGame): Promise<void>
  /** The world map, the zoom and the region, which go on to the briefing. */
  worldMap(save: SaveGame): void
  briefing(): void
}

export interface MissionRoad {
  fromFrontend(save: SaveGame): Promise<void>
  /** RETRY, after a mission lost or won. */
  retry(save: SaveGame): void
}

export function createMissionRoad(screens: MissionScreens): MissionRoad {
  /** The campaign is a game of one player. */
  const before = (save: SaveGame): BeforeMission => beforeMission(1, mapId(mapAt(save.position) ?? ''))

  const afterLoadScreen = (save: SaveGame): void => {
    if (before(save) === BeforeMission.WorldMap) screens.worldMap(save)
    else screens.briefing()
  }

  return {
    async fromFrontend(save) {
      const first = before(save)
      if (first === BeforeMission.Dimmed) await screens.crossDimmed(save)
      if (first === BeforeMission.WorldMap) await screens.crossToWorldMap(save)
      afterLoadScreen(save)
    },
    retry: afterLoadScreen
  }
}
