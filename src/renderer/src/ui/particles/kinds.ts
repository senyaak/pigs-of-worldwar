// THE KIND OF THE SCREEN IN FRONT, as the frontend particles' ambient arms ask
// it. Each of the exe's 52 menu records wears one of 23 layouts, its `+0x24`
// (`frontend/fifty-two-menus.md`), and the particle pump's ambient spawner
// asks 0x419520 for the layout of the DEEPEST overlay linked over the record
// on show: the steam crosses only kind 1 (0x419414) and the sparkles glint on
// kinds 0, 1, 2 and 5 (0x419320, `frontend/particles.md`). Every screen that
// pumps the list (ui/particles/list.ts) says which it is.

/** The layouts the frontend's screens wear, by the exe's number. */
export enum FrontendKind {
  /** The NAME ENTRY: records 11, 13, 15 and 18 (`frontend/name-entry.md`). */
  NameEntry = 0,
  /** The machine: MAIN MENU, ONE PLAYER and OPTIONS (records 1, 14, 2). */
  Machine = 1,
  /** SELECT TEAM and MULTI-PLAYER (records 3 and 16). */
  Team = 2,
  /** The PLAYER screen, the squad: records 12 and 34
   * (`frontend/player-screen.md`). */
  Player = 5,
  /** The PIG MENU over the squad: records 19 and 32 (`frontend/pig-menu.md`). */
  PigMenu = 6,
  /** LOAD GAME and its SAVE ARMY twin: records 10 and 21. */
  Load = 8,
  /** The confirm box: PLAY TRAINING MISSION?, REALLY QUIT? and REALLY QUIT
   * APP?, records 39, 24 and 43 (`frontend/confirm-box.md`). */
  Confirm = 12,
  /** CAREER PATH over the squad: record 25 (`frontend/career-path.md`). */
  CareerPath = 13,
  /** The record beside MULTI-PLAYER SELECT LEVEL: the level list, 31, and
   * GENERATE's and LEVEL SETUP's, 29 and 17. It is linked over record 28, kind
   * 20, for as long as that stands (`frontend/skirmish-level-select.md`). */
  LevelList = 21
}
