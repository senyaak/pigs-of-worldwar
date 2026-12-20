// THE PROMOTION HINT - what the squad screen does, once a launch, for a team
// that holds promotion points and has never chosen a career: the light goes to
// the first pig, the front end's music stops, the sergeant tells the player to
// promote somebody, and the menus' steam and glints stop for good.
//
// Read in `frontend/help-box.md` § The hint (0x42CCC0..0x42CD63). The exe asks
// its question every frame the squad is the record on show, so the hint fires
// on the first frame the answer turns yes: as the squad comes up, or, for a
// team whose first points are still in the air, as the first token lands.
//
// Pure: what is asked, and that it happens once. The acts are the caller's.

import type { SaveGame } from './save'

/** The furthest campaign position the hint is given at (0x42CD13..0x42CD17); the
 * training ground's 0 is inside it. */
export const HINT_LAST_POSITION = 5

/** The sergeant's line: section 21, line 1, the file SGEN2201, at the
 * sergeant's full 100 (0x42CD4F..0x42CD5E). */
export const HINT_SECTION = 21
export const HINT_LINE = 1

/** The team as the hint looks at it. */
export interface HintTeam {
  /** Named NAUGHTY PIGS, the team of the level select (`[0x51AB9C]`). */
  naughty: boolean
  /** Has a career ever been chosen (`SaveGame.careerChosen`). */
  careerChosen: SaveGame['careerChosen']
  /** The points the squad's board stands on. */
  points: SaveGame['tokens']
  /** How many of them are an award whose tokens have yet to start flying in:
   * the exe has taken them off the team before it asks (0x419762 inside the
   * walker 0x427756, the hint after it at 0x42775B), and each token that lands
   * gives one back (0x4197E2). */
  award: SaveGame['tokens']
  /** The campaign's position. */
  position: SaveGame['position']
}

/** Whether the team is one the hint is for. */
export const hintDue = (team: HintTeam): boolean =>
  !team.naughty && !team.careerChosen && team.points > team.award && team.position <= HINT_LAST_POSITION

/** What the hint does besides moving the light, which is the squad screen's. */
export interface HintActs {
  stopMusic(): void
  /** Whether SPEECH is on. It silences the line and nothing else (0x43B856). */
  speechOn(): boolean
  say(section: typeof HINT_SECTION, line: typeof HINT_LINE): void
  /** The menus' ambient steam and glints stop until the game closes. */
  stopAmbient(): void
}

export interface PromotionHint {
  /** The squad screen's question, every tick it is on show: true on the one
   * tick of the launch the hint is given. */
  ask(team: HintTeam): boolean
}

/** The launch's one hint. Its latch is memory and never the save's: the exe
 * keeps it in a global nothing but the hint writes (`[0x51AAD4]`, 0x42CD3E). */
export function createPromotionHint(acts: HintActs): PromotionHint {
  let given = false
  return {
    ask(team) {
      if (given || !hintDue(team)) return false
      given = true
      acts.stopAmbient()
      acts.stopMusic()
      if (acts.speechOn()) acts.say(HINT_SECTION, HINT_LINE)
      return true
    }
  }
}
