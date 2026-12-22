// THE SKILL MENU'S GATE, 0x468B90, read whole (0x468B90..0x468BCA;
// `skills/menu.md` § The builder, `turns/kept-turn.md` § The skill menu opens
// again), and how often an open menu asks it.
//
// - The opening asks it once, at the press (0x492A29).
// - An open menu is built anew each time more than fifty hundredths have gone
//   since the last (0x491706..0x491716), and the builder asks it first
//   (0x468BD6): a no shuts the menu, puts the mode back and draws the old skill
//   again (0x493530). So a menu shuts up to half a second after the pig may no
//   longer have one, not at once.
//
// It is not `Pig::MayAct` (lib/game/mayAct.ts): it asks nothing of the hand, the
// draw, the pack or the get-up after a landing.
//
// Pure: the readings in, the answer out. `lib/game/battle/menuGate.ts` reads
// them off the battle.

/** What the battle reads of the acting pig for the gate. */
export interface MenuGateReadings {
  /** State 5: jumping (its crouch included), falling, flying, under a canopy
   * (0x468B96). */
  airborne: boolean
  /** State 6 and up: dying, dead, removed (0x468B9E). */
  dead: boolean
  /** `[pig+0x388]` above 0, the frames its point is in a wall (0x468BA8). */
  wedged: boolean
  /** `[pig+0x384]` above 0, the frames in water (0x468BB2). */
  soaked: boolean
  /** `[pig+0x230]`, a shot pending, or `[pig+0x2FC]`, its attack running
   * (0x468BBE, 0x468BC6). */
  attacking: boolean
}

/** Whether the pig may have the menu: true only when every test passes. */
export const mayHaveMenu = (pig: MenuGateReadings): boolean =>
  !pig.airborne && !pig.dead && !pig.wedged && !pig.soaked && !pig.attacking

/** The hundredths between two builds of an open menu (0x49170E, 0x491713). */
export const MENU_REBUILD = 50

/** Whether an open menu is built anew at `clock`, `since` the last: past the
 * fifty, not at them (`jbe`, 0x491711). Whole hundredths both. */
export const rebuildDue = (clock: number, since: number): boolean => clock - since > MENU_REBUILD

/** What shut a menu the player did not. */
export enum MenuShut {
  /** The builder's gate said no (0x493530). */
  Gate = 'gate',
  /** The turn ended under it (`Game::EndTurn`, 0x494482..0x4944A2). */
  TurnEnd = 'turnEnd'
}
