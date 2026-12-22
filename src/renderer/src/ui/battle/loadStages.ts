// THE STAGES OF A BATTLE'S LOAD, by name: the 17 steps `open.ts` moves the
// loading page's bar by, each one left on the browser's own timeline as it is
// passed. What a stage costs, and how long it holds a thread, is read off that
// timeline from outside the app (`e2e/loadBlocks.ts`); nothing in the app reads
// it back.

/** The stages, in the order `open.ts` starts them. The first five are read
 * together and land in any order. */
export enum LoadStage {
  Ground = 'the ground',
  Clips = 'the clips',
  FrontText = 'the front-end text',
  BattleText = 'the battle text',
  Dashboard = 'the dashboard',
  Fielding = 'the fielding',
  Bodies = 'the bodies',
  Hats = 'the hats',
  Canopy = 'the canopy',
  Faces = 'the faces',
  Sky = 'the sky',
  Weather = 'the weather',
  MineGround = 'the mine ground',
  Water = 'the water',
  Shadows = 'the shadows',
  Game = 'the game',
  Scene = 'the scene'
}

/** What a mark on the timeline is called: the load's begin, and a stage's end. */
export const LOAD_BEGINS = 'load begins'
export const STAGE_ENDS = 'load stage ends: '

/** A load begins. The last load's marks go, so the timeline holds one load's. */
export const markLoadBegins = (): void => {
  for (const name of [LOAD_BEGINS, ...Object.values(LoadStage).map((stage) => STAGE_ENDS + stage)]) {
    performance.clearMarks(name)
  }
  performance.mark(LOAD_BEGINS)
}

/** A stage is passed. */
export const markStageEnds = (stage: LoadStage): void => {
  performance.mark(STAGE_ENDS + stage)
}
