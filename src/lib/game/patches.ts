// THE PATCHES — which fixes of the exe's defects run over the core
// (docs/facts/exe-fixes.md, docs/roadmap.md).
//
// The core is the PC exe one to one, its defects included. A fix of a defect
// is a patch over it: written, kept in the code, and switched off in the
// shipped game until the core can load patches as mods. This is the one place
// that says which are on. The battle reads it (lib/game/engine.ts) and hands
// it to the brain with every decision's facts (lib/game/ai.ts, `AiFacts`); the
// pause menu's draw reads it for its bars (lib/game/pauseMenu.ts, `barPasses`);
// the skirmish table for its awards (lib/game/skirmishTable.ts); the map's load
// for its trees (lib/game/treeSwap.ts), for where the squad stands
// (lib/game/careerMarkers.ts, through lib/game/muster.ts), and for the
// dashboard's map of Team Lard's blips (lib/game/scanner.ts); the snow and
// rain for how a camera turn drags them (renderer/src/three/weather.ts); the
// battle's animals for a bird's wings (lib/game/animalFlock.ts); the brain for
// the guided missile's pitch (lib/game/guidedPatch.ts) and a pillbox gunner's
// (lib/game/pillboxPatch.ts); a network battle's
// records for the flush's slot (lib/game/network/records.ts) and its
// departures for the line's draw (lib/game/battle/departure.ts); the brain for
// its re-think with nobody to target (lib/game/grunt.ts); a breaking building's
// finish for the dead on its list (lib/game/wreck.ts).
//
// Two of them fix no defect: `seeThrough` and `clearHeading` are moves of the
// remake's own that play asked for and the exe has nothing like. Written already,
// they are kept the same way, switched off (docs/facts/camera.md, docs/wishes.md).
// The scene reads them (renderer/src/three/battle/state.ts, three/chase.ts).

/** Which patches are on. Every field is one patch of docs/facts/exe-fixes.md, the
 * last two aside (docs/facts/camera.md). */
export interface Patches {
  /**
   * **The computer walks** (lib/game/walkPatch.ts): the path search's bounds
   * test turned the right way round, and the two fields the walk reads before
   * the exe writes them given the values their readers and writers name.
   */
  readonly walk: boolean
  /**
   * **The pause menu's volume shows** (lib/game/pauseMenu.ts, `barPasses`): a
   * bar's track drawn first and its red fill over it, where the exe draws the
   * fill and then covers it with the track.
   */
  readonly pauseBar: boolean
  /**
   * **The second team wins the big awards** (lib/game/skirmishTable.ts): the
   * skirmish table's three "is there a best pig" tests compare the side with
   * −1, where the exe compares it with 1.
   */
  readonly awardSide: boolean
  /**
   * **The trees of SNAKE, DEMO, DEMO2 and EASY are drawn at High Detail**
   * (lib/game/treeSwap.ts): a tree whose "H" version the map's archive has no
   * model for stays the plain tree the map placed, where the exe builds it with
   * no model at all.
   */
  readonly treeModels: boolean
  /**
   * **A career's marker takes a pig of that career** (lib/game/careerMarkers.ts):
   * the one-player pass walks a career key's three ranks down from its top
   * class, where the exe walks them up into the next career.
   */
  readonly careerRanks: boolean
  /**
   * **Team Lard's blips have a colour of their own** (lib/game/scanner.ts,
   * `blipColour`): skin 6 takes Lard's row of the words' seven colours, where
   * the exe reads past the blips' six into the ground palette's brown.
   */
  readonly lardBlip: boolean
  /**
   * **The snow and rain do not jump at the seam** (renderer/src/three/weatherField.ts,
   * `turnDeltas`): a camera turn is taken the short way round, within half a
   * turn, where the exe subtracts two 0..0xFFF angles bare and a heading or a
   * pitch passing 0 drags the field by nearly a whole turn.
   */
  readonly weatherSeam: boolean
  /**
   * **A bird shows all three wing models** (lib/game/animals.ts, `drawnModel`):
   * its BYRD22 frames draw BYRD22, where the exe's draw shows BYRD2 for them, the
   * constructor loading no third model.
   */
  readonly birdWings: boolean
  /**
   * **A computer pig fires 16 GUIDED MISSILE** (lib/game/guidedPatch.ts): the
   * pitch the brain hands the fire is raised to the floor 0x200 that 16's aim
   * is held at, as the exe raises 28 MORTAR's, where the exe hands it the line
   * to the target and the fire never comes within 5 of it under 44.6°.
   */
  readonly guidedPitch: boolean
  /**
   * **A computer pillbox gunner fires at a target more than 45° below his
   * barrel too** (lib/game/pillboxPatch.ts): the pitch the brain hands the fire
   * is raised to the barrel's floor, −0x200, where the exe hands it the line
   * from the hinge, as the pillbox faces when he aims, and under −0x205 the
   * fire does not come within 5 of it.
   */
  readonly pillboxPitch: boolean
  /**
   * **A missed flush replays nothing stale** (lib/game/network/records.ts,
   * `flushRecords`): the flush at the end of a turn puts the count back to 0
   * and lets the slot index run on, where the exe puts both back to 0 while
   * the records' numbers run on.
   */
  readonly flushSlot: boolean
  /**
   * **A departure leaves the battle's chance alone**
   * (lib/game/battle/departure.ts): the line is drawn from a stream of its
   * own, where the exe draws it from the shared `rand()` on the machine that
   * noticed alone, and the machines' battles part.
   */
  readonly departureDraw: boolean
  /**
   * **A computer pig that thinks again with nobody left to target skips its
   * turn** (lib/game/grunt.ts, `rethinkFresh`), where the exe reads the state of
   * a target that is not there and the program ends (lib/game/exeFault.ts).
   */
  readonly rethinkTarget: boolean
  /**
   * **A dead pig stays dead when a building breaks** (lib/game/wreck.ts,
   * `finish`): the pigs still on the list of a broken building or vehicle are put
   * out of it, a dying or a gone one passed over, where the exe puts that one
   * back on its feet.
   */
  readonly deadPutOut: boolean
  /**
   * **What stands between the camera and the acting pig turns see-through**
   * (lib/game/seeThrough.ts, renderer/src/three/battle/seeThrough.ts), where the
   * exe draws it whole and it hides the pig.
   */
  readonly seeThrough: boolean
  /**
   * **The camera that watches what a blow left swings round to a clear line**
   * (lib/game/sightline.ts, renderer/src/three/chase.ts `ride`), where the exe's
   * keeps its heading behind a wall.
   */
  readonly clearHeading: boolean
}

/** The shipped game: every patch off, the exe as it is. */
export const SHIPPED_PATCHES: Patches = {
  walk: false,
  pauseBar: false,
  awardSide: false,
  treeModels: false,
  careerRanks: false,
  lardBlip: false,
  weatherSeam: false,
  birdWings: false,
  guidedPitch: false,
  pillboxPitch: false,
  flushSlot: false,
  departureDraw: false,
  rethinkTarget: false,
  deadPutOut: false,
  seeThrough: false,
  clearHeading: false
}
