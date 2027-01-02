// Composition root: wires the UI modules together and owns which view is
// visible. No rendering or IPC details live here.

import { byId } from './ui/dom'
import { controller } from './input/controller'
import { bindings } from './input/bindings'
import { createMenuPad } from './input/menuPad'
import { bindReturnKey } from './input/returnKey'
import { watchKeyboard } from './input/keyboard'
import { enterFromBattle } from '../../lib/game/controlBindings'
import { probePad, watchFirstPad } from './input/pad'
import type { BarScreenView } from './input/pow'
import { initWelcome } from './ui/welcome'
import { initMenu } from './ui/menu'
import { initOnePlayer } from './ui/onePlayer'
import { createExitDoor } from './ui/exitDoor'
import { initOptions } from './ui/options'
import { initControllerSetup } from './ui/controllerSetup'
import { initCredits } from './ui/credits'
import { initLoadScreen, initSaveScreen } from './ui/slotScreen'
import { initCheatLevelSelect } from './ui/cheatLevelSelect'
import { REALLY_QUIT, REALLY_QUIT_APP, SURE_QUIT, TRAINING, initConfirmBox } from './ui/confirmBox'
import { initPigMap } from './ui/pigMap'
import { initBriefing } from './ui/briefing'
import { loadWithNoSide } from './ui/stoppedLoad'
import { APP_EXIT } from './ui/battle/exeFault'
import { initNewspaper } from './ui/newspaper'
import { initFilm } from './ui/film'
import { initColdStart } from './ui/coldStart'
import { initPryingPigsShow } from './ui/pryingPigsShow'
import { initTitleScreen } from './ui/titleScreen'
import { FrontendEntry, titleShows } from '../../lib/game/titleScreen'
import { initDebrief } from './ui/debrief'
import { ResultsPage, initBattleResults } from './ui/battleResults'
import { leaveResults } from './ui/resultsRoad'
import type { BattleResults } from '../../lib/game/battleResults'
import type { PageExit } from '../../lib/game/resultsKeys'
import { initLoadingPig } from './ui/loadingPig'
import type { CrossingRequest } from './ui/loadingPig'
import { createMissionRoad } from './ui/missionRoad'
import { loadSprites } from './ui/sprites'
import { initTeamScreen } from './ui/teamScreen'
import { initNameScreen } from './ui/nameScreen'
import { initPlayerScreen } from './ui/playerScreen'
import { Way } from './ui/way'
import { initMultiPlayer } from './ui/multiPlayer'
import { initLevelSelect } from './ui/levelSelect'
import { initSideScreen } from './ui/sideScreen'
import { initConnectScreen } from './ui/network/connectScreen'
import { initGamesScreen } from './ui/network/gamesScreen'
import { initPlayersScreen } from './ui/network/playersScreen'
import { PollAt, createNetSession } from './ui/network/session'
import type { BattleChannel, Started } from './ui/network/session'
import { changeOwnTeam, freshSide, openOwnSide } from '../../lib/game/network/side'
import { initFileBrowser } from './ui/fileBrowser'
import { initArchiveView } from './ui/archiveView'
import { initModelViewer } from './ui/modelViewer'
import { initTerrainViewer } from './ui/terrainViewer'
import { initBattle } from './ui/battle'
import type { BattleExit } from './ui/battle'
import type { UiCore } from './ui/battle/core'
import { normalizeMap } from './ui/battle/open'
import { animationFrames, filter, firstValueFrom } from 'rxjs'
import { ActionName, runAction } from './actions/actions'
import type { ActionEnd } from './actions/actions'
import { SCREEN, feText, loadFrontend } from './ui/barScreen'
import { installSargeConsole, sarge } from './audio/sarge'
import { createFrontMusic } from './audio/frontMusic'
import { MusicStage, endsBattleMusic } from '../../lib/game/frontMusic'
import { installSoundConsole } from './audio/console'
import { sharedBank } from './audio/bank'
import { engineMix, speechIsOn } from './audio/mixer'
import { armySound, endShowSound, openMenusSound, reopenMenusSound } from './audio/armySound'
import { followFocus } from './audio/focus'
import { GAME_SOUNDS } from './audio/battleSound'
import { Refusal } from '../../lib/failures'
import { fall, newSquad, rollSquad, SQUAD_SIZE } from '../../lib/game/roster'
import { fieldedAt, mapAt, showsDebrief } from '../../lib/game/missions'
import { paperAfterWin, paperFor } from '../../lib/game/newspaper'
import { filmsAfterWin } from '../../lib/game/films'
import type { Film } from '../../lib/game/filmNames'
import { MARDY_SARGE } from '../../lib/game/campaignLap'
import { enterSquad, SquadEntry } from '../../lib/game/squadEntry'
import type { NaughtyFlag, SquadWords } from '../../lib/game/squadEntry'
import { isComplete, newGame, nextMap, TrainingAnswer } from '../../lib/game/save'
import type { SaveGame } from '../../lib/game/save'
import { NextGoes, STOPPED_SIDES, nextPlayerGoes, stoppedSides, withoutPoints } from '../../lib/game/campaignStop'
import { StartGoes, startMissionGoes } from '../../lib/game/startMission'
import { createBackLinks } from '../../lib/game/backLinks'
import { NO_ARMY } from '../../lib/game/noArmy'
import type { LevelPick } from '../../lib/game/levelSelect'
import { LevelSource, launchFromCode, launchFromCustom, launchFromStart } from '../../lib/game/generated/launch'
import { anotherCode } from '../../lib/game/generated/levelCode'
import type { GeneratedLevel, StartLevel } from '../../lib/game/generated/launch'
import type { StartBlock } from '../../lib/game/network/wire'
import { createFrontendFrames } from './ui/frontendFrames'
import { scoreGameFor } from '../../lib/game/deathMatch'
import {
  afterSkirmish,
  changeTeam,
  newSides,
  openSide,
  renameSetUpPig,
  renameSide,
  stepRank,
  swapSetUpPigs
} from '../../lib/game/multiPlayerSetup'
import type { PigSlot, SetUpSide, SideNumber } from '../../lib/game/multiPlayerSetup'
import { SlotState } from '../../lib/game/multiPlayerSlots'
import { FieldRow, newGameFields } from '../../lib/game/fieldConditions'
import { nations } from '../../lib/game/teams'
import type { Team } from '../../lib/game/teams'
import type { FrontendRecord } from '../../lib/game/backLinks'
import { NAUGHTY_PIGS_TEXT, cheatPick, isNaughtyPigs } from '../../lib/game/cheatLevelSelect'
import { LARD_NAME_TEXT, LARD_ROWS } from '../../lib/game/nameRoll'
import { LARD_TEAM_TEXT, MARDY_PIGS_TEXT, lardNameText, mardySide } from '../../lib/game/mardyPigs'
import type { LardWords } from '../../lib/game/mardyPigs'
import {
  CAMPAIGN_SIDES,
  FrontendVisit,
  PRYING_FLAG_AT_START,
  PRYING_PIGS_TEXT,
  PryingEvent,
  pryingFlag,
  showInsteadOfMission
} from '../../lib/game/pryingPigs'
import { PROVING_GROUND } from '../../lib/game/provingGround'
import { createDetailInForce } from '../../lib/game/detailLevel'
import { DEFAULT_SEED, seeded } from '../../lib/game/random'
import { costOf, promotionsFrom } from '../../lib/game/ranks'
import { promote as promotePig, renamePig, swapPigs } from '../../lib/game/promotion'
import { createPromotionHint } from '../../lib/game/promotionHint'
import * as campaign from './campaign'
import { bootCampEnemy, skinOf } from '../../lib/game/nations'
import { FRONT_END_COLOURS } from '../../lib/game/missionColours'
import { CrossingBranch } from '../../lib/game/loadingPig/crossing'
import {
  ALL_PRESENT,
  BACK_TO_FRONTEND_PICTURE,
  afterBattle,
  dimAfterBattle,
  oddSide,
  pickSkin,
  presentAfterBattle
} from '../../lib/game/loadingPig/when'
import { reportFailure, watchFailures } from './failures/report'
import {
  clearParticles,
  particleCounts,
  setAmbient,
  sparklePoints,
  spawnSparkle,
  spawnSparks,
  spawnSteam
} from './ui/particles/list'

watchFailures()
watchKeyboard(window)
watchFirstPad()

/** What the launcher was started on (src/main/launcher.ts)… */
const launchSettings = window.api.launch
/** …and the distances its Detail Level leaves the library with, for the battle
 * and for the front end's own pigs (lib/game/detailLevel.ts). */
const detail = createDetailInForce(launchSettings.detail)

/** The front end's records, and every other view. */
type View =
  | FrontendRecord
  | 'welcome'
  | 'pigmap'
  | 'briefing'
  | 'paper'
  | 'film'
  | 'title'
  | 'debrief'
  | 'results'
  | 'crossing'
  | 'battle'
  | 'browser'
  | 'archive'
  | 'viewer'

const panels: Record<View, HTMLElement[]> = {
  welcome: [byId('welcome')],
  menu: [byId('menu')],
  oneplayer: [byId('oneplayer')],
  options: [byId('options')],
  controls: [byId('controls')],
  credits: [byId('credits')],
  load: [byId('load')],
  save: [byId('save')],
  cheat: [byId('cheat')],
  ask: [byId('ask')],
  reallyquit: [byId('reallyquit')],
  quitapp: [byId('quitapp')],
  surequit: [byId('surequit')],
  pigmap: [byId('pigmap')],
  briefing: [byId('briefing')],
  paper: [byId('paper')],
  film: [byId('film')],
  title: [byId('title')],
  debrief: [byId('debrief')],
  results: [byId('results')],
  crossing: [byId('loading-pig')],
  team: [byId('team')],
  name: [byId('name')],
  player: [byId('player')],
  multiplayer: [byId('multiplayer')],
  levelselect: [byId('levelselect')],
  sides: [byId('sides')],
  netconnect: [byId('netconnect')],
  netgames: [byId('netgames')],
  netplayers: [byId('netplayers')],
  battle: [byId('battle')],
  browser: [byId('browser'), byId('file-list')],
  archive: [byId('archive-view')],
  viewer: [byId('viewer')]
}

/** The view up before the one being shown, and whether the squad's name
 * entry is closing back onto it — the two facts the squad's arrival steam
 * turns on (ui/playerScreen.ts, `steamPair`). */
let shownView: View | null = null
/** The front end's frame count and its share of the C runtime's random. */
const frontendFrames = createFrontendFrames()
let recordLeft = false
let renameClosing = false
/** Whether the front end has opened since the launch: its first entry is the
 * cold one, mode 0 (0x47DFEA), and every later one a return (0x47E82E). */
let frontendOpened = false

/** The front end's Track02, on the menus and the debrief. The line that
 * holds its keeper off is the sergeant's, the one voice the front end has
 * (audio/frontMusic.ts). */
const frontMusic = createFrontMusic(() => sarge().saying())

/** The squad's promotion hint, the launch's one (lib/game/promotionHint.ts). */
const promotionHint = createPromotionHint({
  stopMusic: () => frontMusic.stop(),
  speechOn: speechIsOn,
  say: (section, line) => sarge().play(section, line),
  stopAmbient: () => setAmbient(false)
})

/** Whether the load screen that is up, or was last, lies over a battle's last
 * frame. */
let crossingOverBattle = false

/** Where a view stands for the music: a record of the front end, its title
 * screen, the debrief, the newspaper, a battle and what stands on its sound
 * after it, or anywhere else. */
const musicStage = (view: View): MusicStage => {
  if (isRecord(view)) return MusicStage.Record
  if (view === 'title') return MusicStage.Title
  if (view === 'debrief') return MusicStage.Debrief
  if (view === 'paper') return MusicStage.Paper
  if (view === 'battle') return MusicStage.Battle
  if (view === 'results' || (view === 'crossing' && crossingOverBattle)) return MusicStage.AfterBattle
  return MusicStage.Elsewhere
}

/** Where BACKSPACE goes (lib/game/backLinks.ts). */
const backLinks = createBackLinks()
const isRecord = (view: View): view is FrontendRecord => Object.hasOwn(screens, view)

function show(view: View, way = Way.Forward): void {
  const left = shownView !== null && isRecord(shownView) ? shownView : null
  if (!isRecord(view) || left === null) backLinks.clear()
  if (isRecord(view) && way === Way.Forward) backLinks.navigate(left, view)
  // A frontend RECORD left for this one — not a passage or a battle, which
  // in the exe are outside the frontend, and not the rename's name entry,
  // which is an overlay over the squad (`frontend/pig-menu.md`).
  recordLeft = left !== null && !renameClosing
  renameClosing = false
  shownView = view
  // The front end opening plays Track02, the debrief plays it again, and
  // leaving them stops it (lib/game/frontMusic.ts).
  const stage = musicStage(view)
  // …and what a battle left playing stops first (0x43C605, 0x47E6DA).
  if (endsBattleMusic(stage)) battle.freeSound()
  frontMusic.arrive(stage)
  // …and right after it the sound engine is handed its levels, the title
  // screen being inside the front end too (0x426E05..0x426EA3, after the play
  // at 0x426D36).
  if (isRecord(view) || view === 'title') {
    if (frontendOpened) reopenMenusSound()
    else openMenusSound()
    frontendOpened = true
  }
  // The front end's frames count while one of its records is up: the seed of
  // the next fresh level code (ui/frontendFrames.ts).
  frontendFrames.run(isRecord(view))
  // …and the pad is polled on those frames alone (input/menuPad.ts).
  menuPad.run(isRecord(view))
  // …and frees the speech with the disc: the sergeant's line is cut
  // (0x426CA0, whose manager's end 0x439D80 frees the 24 voices at 0x439B4D).
  if (left !== null && !isRecord(view)) sarge().stop()
  // Leaving the frontend tears its particle list down (0x426C40 → 0x4192E0).
  if (!isRecord(view)) clearParticles()
  // THE ACTION THAT BROUGHT US HERE IS SPENT. A view change is nearly always
  // something a key did, and every view listens through the one controller
  // gated on being the view that is up — so without this the screen arriving
  // is already "up" while the same action is still being handed down the
  // listener list, and answers it a second time (input/controller.ts).
  controller.stopDispatch()
  // Every visit to the main menu picks the joystick: the first that answers
  // (`frontend/analog-input.md`, 0x426D4E..0x426D70).
  if (view === 'menu') probePad()
  // …and lowers the PRYING PIGS flag (the main menu's enter action, 0x42CE48).
  if (view === 'menu') pryingPigs = pryingFlag(pryingPigs, { kind: PryingEvent.MainMenu })
  // A battle frees the overlay's pig objects (0x4864C0, before every
  // battle): the load screen after it starts with a new one.
  if (view === 'battle') loadingPig.free()
  for (const [name, elements] of Object.entries(panels)) {
    for (const element of elements) element.classList.toggle('hidden', name !== view)
  }
  // A frontend screen draws and listens only while it is the view — and they
  // share one controller, so the one being left has to stop hearing it.
  for (const [name, screen] of Object.entries(screens)) {
    if (view === name) screen.enter(way)
    else screen.leave()
  }
  // The two PASSAGES between the squad and a battle are not bar screens, but
  // they hold the controller the same way.
  for (const [name, passage] of Object.entries(passages)) {
    if (view === name) passage.enter()
    else passage.leave()
  }
  // A network game held polls each second while the front end is up, READY
  // on NETWORK: PLAYERS and NOT READY anywhere else (0x42EDF0).
  netSession.pollAt(view === 'netplayers' ? PollAt.Players : isRecord(view) ? PollAt.Elsewhere : PollAt.Nowhere)
}

// The viewer panel is shared by models (opened from an archive) and terrain
// (opened from the file list) — Back returns to wherever it was opened from.
let viewerOrigin: View = 'archive'

const browser = initFileBrowser((relPath) => {
  if (/\.pmg$/i.test(relPath)) {
    void terrain.open(relPath).then((ok) => {
      if (ok) {
        viewerOrigin = 'browser'
        show('viewer')
      }
    })
    return
  }
  void archive.open(relPath).then((ok) => ok && show('archive'))
})

const archive = initArchiveView(
  (relPath, base) => {
    void viewer.open(relPath, base).then((ok) => {
      if (ok) {
        viewerOrigin = 'archive'
        show('viewer')
      }
    })
  },
  () => show('browser')
)

const viewer = initModelViewer(() => show(viewerOrigin))
const terrain = initTerrainViewer()

/**
 * WHICH LEVEL a mission opens: the campaign's own, `CAMPAIGN[position]`.
 *
 * This used to be the training ground for every mission of the twenty-six, on
 * the grounds that the levels were not playable. They are: all 53 real maps
 * open, measured one by one, and the only six that refuse are the `GEN*`
 * texture sets, which carry no spawn markers and are not maps. What is still
 * missing is an AI — so a mission is a HOTSEAT, both sides driven from the
 * same keyboard — and a verdict that knows whose side is whose
 * (`docs/todo.md`, section 0A).
 *
 * A battle with no campaign behind it falls back on the training ground.
 */
const NO_CAMPAIGN_MAP = 'CAMP'

/** Whether the battle on screen belongs to the campaign — a MULTI-PLAYER
 * skirmish leaves the way it always has, back to the main menu. */
let campaignBattle = false

/** The PRYING PIGS flag, `[0x5207AA]`: raised by the team's name on the
 * squad's entry, lowered by the main menu (lib/game/pryingPigs.ts). */
let pryingPigs = PRYING_FLAG_AT_START
/** Which visit to the frontend is open: the launch's first until a battle
 * has come back, a between-missions one after (0x47E82E). Only the second's
 * exit to a mission tests the flag (0x47E88B). */
let frontendVisit = FrontendVisit.Cold

/** Points newly landed on the team — the squad screen's coin fly-in takes
 * them the next time it stands up (`playerScreen.award`). */
let pendingAward = 0

/** The level select's flag, `[0x51AB9C]`, as the squad's last entry left it
 * (lib/game/squadEntry.ts). */
let naughtyFlag: NaughtyFlag = false

/** The squad screen, standing on whatever the campaign now says once `entry`
 * has run what it runs on the team's name (lib/game/squadEntry.ts). */
function toSquad(way = Way.Forward, entry = SquadEntry.Navigated): void {
  let sergeant = false
  campaign.amend((before) => {
    const entered = enterSquad(before, naughtyFlag, entry, squadWords(), Math.random, new Date().toISOString())
    naughtyFlag = entered.naughty
    sergeant = entered.sergeant
    return entered.save
  })
  const save = campaign.current() ?? NO_ARMY
  // The same compare raises the PRYING PIGS flag on that name; a campaign is one side
  // (0x426FA4, 0x42CE2E), so its tail leaves the flag up (0x42B362).
  pryingPigs = pryingFlag(pryingPigs, {
    kind: PryingEvent.Compare,
    team: save.name,
    prying: feText(PRYING_PIGS_TEXT),
    sides: CAMPAIGN_SIDES
  })
  playerScreen.show(save.squad, save.name, save.tokens, nextMap(save))
  show('player', way)
  // Points earned since the squad last stood: the coins fly in (the exe's
  // own award animation, ui/playerScreen.ts). After `show`, which carries
  // the new total — the chain takes the award back off the number first.
  if (pendingAward > 0) {
    playerScreen.award(pendingAward)
    pendingAward = 0
  }
  void playerScreen.load()
  // Once the squad is up, as mode 1 calls it after record 12 (0x426FDE, 0x427097).
  if (sergeant && speechIsOn()) sarge().play(MARDY_SARGE.section, MARDY_SARGE.line)
}

/**
 * The front end in mode 1, after a battle of one player or the PRYING PIGS
 * show (0x426F9A..0x4270FB): the squad's entry, whose lap tests take a team
 * that has gone round to MARDY PIGS, Team Lard, with the sergeant's line, or
 * name it PRYING PIGS (lib/game/campaignLap.ts).
 */
const toSquadAfterBattle = (): void => toSquad(Way.Forward, SquadEntry.AfterBattle)

/** The front end in mode 2 after the campaign's stop: MULTI-PLAYER SELECT LEVEL
 * with no side in play (0x427100..0x42721D), the campaign's army the one its
 * PLAYER screen shows (lib/game/campaignStop.ts). */
function toStoppedLevelSelect(save: SaveGame): void {
  setUp = stoppedSides(save, setUp)
  stopped = true
  levelSelect.reopen(STOPPED_SIDES)
  openRecord('levelselect')
}

/** A record of the front end up, loaded and standing on what it shows. */
function openRecord(record: FrontendRecord, way = Way.Forward): void {
  if (record === 'player') {
    toSquad(way)
    return
  }
  // Record 18 names the new team, and its entry fills the name with the
  // nation's own each time it is come to (0x42CFE7..0x42D032).
  if (record === 'name') nameScreen.use('team', teams()[chosenNation].name)
  // MULTI-PLAYER's entry clears every mark of the last set-up (0x42CF55..0x42CF8D).
  if (record === 'multiplayer') {
    setUp = []
    stopped = false
  }
  // SELECT TEAM's entry, the campaign's NEW GAME, puts FIELD CONDITIONS'
  // HEALTH back on NORMAL (0x42CE5A); LOAD GAME does not, an exe defect
  // (docs/facts/exe-fixes.md).
  if (record === 'team') levelSelect.setFields(newGameFields(levelSelect.fields()))
  show(record, way)
  void screens[record].load()
}

/** The back routine 0x42D790, from the record on the screen. */
function goBack(): void {
  if (shownView === null || !isRecord(shownView)) return
  const record = backLinks.back(shownView)
  if (record !== null) openRecord(record, Way.Unlinked)
}

/** ESC on a record with nothing standing over its parent: the MAIN MENU
 * (0x47ED5F, `frontend/escape-and-pause.md`). */
const toMainMenu = (): void => show('menu')

/**
 * THE LOAD SCREEN (ui/loadingPig.ts): a grunt crossing the screen between a
 * battle and what follows it, and before a one-player mission
 * (`pigmap/load-screen.md`, 0x47FCD0).
 */
const loadingPig = initLoadingPig(detail)

/** The C library's `rand()`: 0..0x7FFF. The exe's own rolls (0x4AE3E0). */
const rand = (): number => Math.floor(Math.random() * 0x8000)

/** The screen as it stands: a copy of the view that is up — what the
 * crossing first lies over (0x47FEB7..0x47FEE5, 0x480327..0x480385). */
function screenCopy(): HTMLCanvasElement {
  const copy = document.createElement('canvas')
  copy.width = SCREEN.width
  copy.height = SCREEN.height
  const context = copy.getContext('2d')
  const shown = shownView === null ? null : panels[shownView][0].querySelector('canvas')
  if (!context) console.warn('no 2D context to copy the screen into: the load screen lies over black')
  else if (shown) context.drawImage(shown, 0, 0, copy.width, copy.height)
  else console.warn(`the ${shownView} view has no canvas to copy: the load screen lies over black`)
  return copy
}

/** Put the load screen up and run one crossing over `copy`. */
function cross(request: Omit<CrossingRequest, 'odd'>, overBattle: boolean): Promise<void> {
  byId('loading-pig').classList.toggle('over-battle', overBattle)
  crossingOverBattle = overBattle
  show('crossing')
  return loadingPig.run({ ...request, odd: oddSide(rand()) })
}

/** The player's own skin in a one-player game not being quit (0x47FD08..
 * 0x47FD22): every campaign. */
const ownSkin = (): number | null => {
  const save = campaign.current()
  return save ? skinOf(save.nation) : null
}

/** Which battles end through the load screen: the campaign's and a
 * skirmish's. A battle opened straight onto a map (`pow.open`) and the
 * proving ground are the remake's own doors and have no original to cross. */
let skirmishBattle = false

/** After a battle, before what follows it: the dim (0x47E481), then the zero
 * branch over its last frame (0x47E588). A battle walked out of is being quit
 * and shows neither. */
function crossAfterBattle(quitting: boolean, then: () => void): void {
  const last = battle.lastScreen()
  const branch = afterBattle(quitting)
  if (!branch || !last || !(campaignBattle || skirmishBattle)) {
    then()
    return
  }
  const skin = pickSkin(rand(), campaignBattle ? ownSkin() : null, presentAfterBattle(last.skins))
  void cross({ branch, copy: last.copy, picture: null, skin, colours: last.colours, dim: dimAfterBattle(quitting) }, true).then(then)
}

/** Whether the side count `[0x5206F0]` reads one player once a battle is
 * settled: not after a skirmish, and not after the campaign's stop, which
 * zeroes it (0x450A6A, `army/campaign-lap.md` § 6). */
const onePlayerAfter = (): boolean => {
  if (skirmishBattle) return false
  const save = campaign.current()
  return save !== null && !isComplete(save)
}

/** Back to the front end after the debrief, the films or none played
 * (0x47E7DC..0x47E809): the picture branch over `pigbkpc1`, then the squad
 * through the front end's mode 1 — or, with the side count not one, its mode
 * 2, the level select (0x47E82C), which `then` opens. */
function backToFrontend(then: () => void = toSquadAfterBattle): void {
  const copy = screenCopy()
  void loadSprites([BACK_TO_FRONTEND_PICTURE])
    .then((art) => art.get(BACK_TO_FRONTEND_PICTURE).image)
    .then(
      (picture) =>
        cross(
          {
            branch: CrossingBranch.Picture,
            copy,
            picture,
            // The player's own skin only in a one-player game (0x47FD08..0x47FD22).
            skin: pickSkin(rand(), onePlayerAfter() ? ownSkin() : null, ALL_PRESENT),
            colours: FRONT_END_COLOURS,
            dim: false
          },
          false
        ),
      (error) => reportFailure('loading the load screen\'s picture', error)
    )
    .then(() => then())
}

/** Who the campaign's next mission is against: the save's own list, the
 * training ground's enemy where that has none (0x41A3DE..0x41A41A). */
const enemyOf = (save: SaveGame): number => save.enemies[save.position] ?? bootCampEnemy(save.nation)

/**
 * The LAUNCH's own part: the enemy's eight are rolled. Every way out of the
 * frontend into a mission runs it and the debrief's RETRY does not, so the same
 * pigs stand there again, FINAL's ACEs included (`army/final-army.md` § RETRY;
 * `campaign.launchEnemy`).
 */
const launch = (): void => {
  const save = campaign.current()
  if (save) campaign.launchEnemy(enemyOf(save), Math.random)
}

/** The grunt before a one-player mission is the player's own (0x47FD08). */
const skinBeforeMission = (save: SaveGame): number => pickSkin(rand(), skinOf(save.nation), ALL_PRESENT)

/**
 * Open the campaign's next mission — through the ORIGINAL's own chain
 * (`pigmap/notes.md`): the load screen, the world map, the zoom and the region
 * with its flags (position 1 on), then the briefing page, which is the loading
 * screen, and the mission on a key. Which of them a road takes is
 * ui/missionRoad.ts's.
 */
const missionRoad = createMissionRoad({
  crossDimmed: (save) =>
    cross(
      { branch: CrossingBranch.Over, copy: screenCopy(), picture: null, skin: skinBeforeMission(save), colours: FRONT_END_COLOURS, dim: true },
      false
    ),
  crossToWorldMap: async (save) => {
    // The screen as it stands now, not as the map's art comes in.
    const copy = screenCopy()
    const skin = skinBeforeMission(save)
    const picture = await pigMap.worldMap(save.position, save.enemies, save.nation)
    await cross({ branch: CrossingBranch.Picture, copy, picture, skin, colours: FRONT_END_COLOURS, dim: false }, false)
  },
  worldMap: (save) => {
    show('pigmap')
    void pigMap.show(save.position, save.enemies, save.nation)
  },
  briefing: () => toBriefing()
})

/** The campaign's next mission, on the road `take` picks. */
function toMission(take: (save: SaveGame) => void): void {
  const save = campaign.current()
  campaignBattle = true
  skirmishBattle = false
  if (save) take(save)
  else toBriefing()
}
const startMission = (): void => toMission((save) => void missionRoad.fromFrontend(save))

/**
 * The frontend's exit to the next mission — START MISSION, either answer of
 * PLAY TRAINING MISSION?, SELECT on CHEAT LEVEL SELECT: each goes to the
 * launch, record 22, and the frontend returns to the host. After a
 * between-missions visit the host then tests the PRYING PIGS flag
 * (0x47E88B): raised, the show plays and the frontend opens again in mode 1,
 * the squad, with no mission launched (0x47E894..0x47E89B — straight back,
 * no load screen). A RETRY off the debrief never comes through here: it
 * relaunches without visiting the frontend.
 */
function leaveForMission(): void {
  if (!showInsteadOfMission(pryingPigs, frontendVisit)) {
    launch()
    startMission()
    return
  }
  void pryingPigsShow.play().then(() => {
    endShowSound()
    toSquadAfterBattle()
  })
}

/** The briefing page up, and the battle loading UNDER it: the campaign's
 * next mission, the one its position names. */
function toBriefing(): void {
  const save = campaign.current()
  const position = save ? save.position : 0
  const enemy = save ? enemyOf(save) : null
  show('briefing')
  // …and the same pair dresses the two squads: the player's own nation and
  // whoever this mission is against. The MAP says only where the pigs stand
  // (lib/game/nations.ts, lib/game/spawns.ts).
  const wearing = save && enemy !== null ? [save.nation, enemy] : undefined
  const level = (save && mapAt(position)) || NO_CAMPAIGN_MAP
  // WHO takes the field is the SAVE's: the first `fieldedAt` of the roster,
  // under the team's own name — one pig on the training ground, three at
  // ESTU, five from then on. `regroup` fills every hole a win leaves from the
  // bench, so the front slots are the front line (lib/game/roster.ts).
  //
  // Each pig takes the field where it left off in its voice lines, the
  // roster's own `rotations` (lib/game/voiceRotations.ts).
  const own = save
    ? {
        name: save.name,
        pigs: save.squad.slice(0, fieldedAt(position)).map((pig) => ({
          name: pig.name,
          pigClass: pig.rank,
          rotations: pig.rotations,
          identity: pig.identity,
          origin: pig.origin
        })),
        // …and the team's lap byte, which the battle setup hands the computer
        // (0x430A13..0x430A25): on the second lap it aims with no error.
        lap: save.lap,
        enemy: campaign.enemySquad()
      }
    : undefined
  // The campaign is a battle of one side (`[0x5206F0]` = 1); the load steps
  // the page's bar at each of its stages.
  briefing.show(1, position, enemy, (stage) =>
    battle
      .open(level, true, wearing, own, undefined, undefined, undefined, undefined, undefined, undefined, null, stage)
      .then((one) => one.ok)
  )
}

// The world map → region → flags sequence, the exe's 0x482C30. Skippable —
// it always ends on the briefing.
const pigMap = initPigMap({
  onDone: () => toBriefing()
})

const briefing = initBriefing({
  onGo: () => show('battle'),
  // A level that will not open is a walk back to the squad, not a hang — or,
  // for a skirmish, which has no squad, to the main menu, where a skirmish
  // that ends with no results lands too (afterTheBattle).
  onFailed: () => (skirmishBattle || !campaign.current() ? show('menu') : toSquad())
})

// How a battle comes back decides where it lands: a walked-out mission goes
// straight to the squad, a decided one goes through the debrief — where a WIN
// is worked out (`campaign.missionWonResult`) and waits for CONTINUE to take
// it or RETRY to throw it away, the exe's two keys on the win's page
// (`debrief/close-keys.md`). The one
// exception is the training ground, which the exe never debriefs
// (`showsDebrief`, 0x47E61F): its end goes straight to the squad.
//
// **The pause menu's ABORT is not `aborted` — it arrives as a LOSS**, because
// that is what the exe makes it: it writes −2 into the outcome word and falls
// straight into the same debrief call the ordinary end takes, and the page
// asks only `outcome == 0`. There is no MISSION ABORTED screen; gtext 189
// carries those words and has no reader anywhere in the executable. What is
// left calling itself `aborted` is the toolbar's walk-out, which is the
// remake's own button and has no original to be faithful to.
const battle = initBattle(launchSettings, detail, (exit, fallen, kills, medals, rotations, results) => {
  // Every way out of a battle comes back into the frontend through the host's
  // between-missions call (0x47E82E, `frontend/level-source-reset.md` § Every
  // way out of a battle); the cold visit is over for this launch. The
  // remake's own doors — a map opened straight, the proving ground — have no
  // original and leave it as it was.
  if (campaignBattle || skirmishBattle) frontendVisit = FrontendVisit.BetweenMissions
  // …and the front end's controller takes the pad words in force (0x42702C,
  // 0x4271AA).
  enterFromBattle(bindings)
  crossAfterBattle(exit === 'aborted', () => {
    // Told after the load screen that runs over the battle's last frame: its
    // call is ahead of this one (0x47E588, 0x47E5F8).
    detail.battleEnded()
    afterTheBattle(exit, fallen, kills, medals, rotations, results)
  })
}, () => {
  // GENERATE ANOTHER ends the battle as code 5, which goes the way of any end
  // that is no quit, load screen included (0x47E47C..0x47E5F8), and then makes
  // the next level where the debrief would stand (0x47E62E..0x47E641).
  crossAfterBattle(false, () => {
    detail.battleEnded()
    openAnother()
  })
}, () => levelSelect.fields())

/** Where a battle lands once the load screen after it has run. */
function afterTheBattle(...[exit, fallen, kills, medals, rotations, results]: Parameters<UiCore['onLeave']>): void {
  // A SKIRMISH ends on its own page: the death match's after a death match,
  // the skirmish table after any other (the wrapper's pick, 0x482B6B..0x482B72;
  // `debrief/notes.md` § The wrapper). The toolbar's walk-out has none.
  if (skirmishBattle && lastSkirmish && results) {
    battleResults.show(lastSkirmish.deathMatch ? ResultsPage.DeathMatch : ResultsPage.Skirmish, results, lastSkirmish.network)
    show('results')
    void battleResults.load()
    return
  }
  if (!campaignBattle || !campaign.current()) {
    show('menu')
    return
  }
  if (exit === 'aborted') {
    toSquad()
    return
  }
  const save = campaign.current()
  if (!save) {
    show('menu')
    return
  }
  // The battle's dead land on the ROSTER first, in the order they went down —
  // the original writes `pig+0x2C` on the live team the same way — so the
  // debrief's fates and `missionWonResult`'s losses both read the truth.
  // Not for good yet: CONTINUE and EDIT SQUAD settle it through
  // `acceptMission`, and RETRY stands the squad back up (`discardMission`).
  for (const slot of fallen) fall(save.squad, slot)
  // BOOT CAMP NEVER SEES THE DEBRIEF (`showsDebrief`, 0x47E61F): a win is
  // settled at once — `EndOfMission` and no award (0x47E69A..0x47E6B1) — and
  // an abort settles nothing; either way the squad screen comes next, over
  // the load picture (0x47E7DC, `debrief/notes.md` § Position 0).
  if (!showsDebrief(save.position)) {
    if (exit === 'won') {
      campaign.missionWonResult(kills, medals, rotations)
      settleMission()
    } else {
      campaign.discardMission()
      backToFrontend()
    }
    return
  }
  if (exit === 'won') campaign.missionWonResult(kills, medals, rotations)
  else campaign.missionLostResult(rotations)
  // The debrief reads the save AS THE MISSION FOUND IT — the position still
  // naming the played mission, the squad carrying its fell marks; the settled
  // result waits in `campaign.afterMission()` for CONTINUE (a win) or EDIT
  // SQUAD (a loss) to take it.
  debrief.show(exit === 'won', save, medals)
  show('debrief')
  void debrief.load()
}

/**
 * A campaign win is TAKEN: the settled result becomes the save, its tokens
 * wait to fly in as coins, and a win past the training ground prints the
 * NEWSPAPER and queues its films; boot camp goes straight back to the squad.
 * The debrief's CONTINUE ends here, and so does boot camp, which skips the
 * page (`showsDebrief`).
 */
function settleMission(): void {
  const before = campaign.current()
  const after = campaign.acceptMission()
  // The mission's tokens fly onto the squad screen's pile as coins —
  // the exe's own award flag, set by the debrief's accept and consumed
  // when the squad stands (ui/playerScreen.ts, `award`).
  if (before && after) pendingAward = Math.max(0, after.tokens - before.tokens)
  if (before && after && after !== before && showsDebrief(before.position)) {
    // The FILMS the win earns wait behind the paper: chosen by the
    // position and lap byte `Team::EndOfMission` stepped to
    // (lib/game/missionStep.ts, lib/game/films.ts). The training ground,
    // which prints no paper, steps to position 1 and earns none either.
    pendingFilms = filmsAfterWin({ position: after.position, lap: after.lap })
    // After them the front end opens in mode 1, the squad — or, the campaign
    // stopped at 26 and the side count 0, in mode 2 (0x47E823..0x47E82E).
    pendingFrontend = isComplete(after) ? () => toStoppedLevelSelect(after) : toSquadAfterBattle
    newspaper.show(after.nation, paperAfterWin(before, after))
    show('paper')
    return
  }
  backToFrontend()
}

// The keys are the backdrop's own, and each of the four words it paints ends
// up here. A WIN: SPACE is CONTINUE, which takes the settled result — roster,
// position, tokens — prints the NEWSPAPER (a campaign win only —
// never the training ground, a loss or a retry, the exe's own gates) and
// stands on the squad; ESCAPE is RETRY, which throws the result away and
// takes the field again. A LOSS, and an ABORT with it: SPACE is RETRY, the
// rollback to the record START MISSION backed up (the manual's "do the level
// all over again"); ESCAPE is EDIT SQUAD, which takes what the loss page left
// — all eight pigs, the dead stood up and marked, no step, no reward — and
// walks to the squad with the mission still waiting (`debrief/edit-squad.md`;
// `campaign.missionLostResult`).
const debrief = initDebrief({
  onContinue: () => settleMission(),
  onRetry: () => {
    campaign.discardMission()
    toMission(missionRoad.retry)
  },
  onEditSquad: () => {
    campaign.acceptMission()
    backToFrontend()
  }
})

// BATTLE RESULTS' two ways out (lib/game/resultsKeys.ts): ESC plays the same
// level again from the teams as they were, off the network only — nothing of a
// skirmish is kept, so the same muster builds them again (the rollback,
// 0x482B95..0x482BF0), and a game of more than one player opens with no load screen
// (`beforeMission`, 0x47E8AC); SPACE goes back over `pigbkpc1` to the level
// select, lit on the item the skirmish was started from
// (`frontend/generate-cursor.md` § Back from a skirmish, 0x42721D).
/** Every way a results page was left, for the debug surface. */
const resultsExits: PageExit[] = []
const battleResults = initBattleResults({
  onExit: (exit) => {
    resultsExits.push(exit)
    leaveResults(exit, {
      session: netSession,
      again: () => {
        if (lastSkirmish === null) {
          console.warn('BATTLE RESULTS left to play again with no skirmish played: the page stays')
          return
        }
        startSkirmish(lastSkirmish, freshSeed())
      },
      toFrontend: backToFrontend,
      levelSelect: () => {
        // The frontend's mode 2 keeps each side's nation for its screen
        // (0x427116..0x42714D).
        setUp = afterSkirmish(setUp)
        levelSelect.reopen(setUp.length)
        openRecord('levelselect')
      },
      // The front end's mode 2 in a network game, each machine's own army kept
      // (0x4271D6..0x42721D).
      hostLevelSelect: () => {
        setUp = [ownNetSide()]
        levelSelect.reopen(NET_SIDES)
        openRecord('levelselect')
      },
      playerScreen: () => toSide(0)
    })
  }
})

// After the paper, the win's films, and then the squad
// (`pigmap/films.md` § 2, 0x47E730..0x47E82E), through the load screen over
// `pigbkpc1.bmp` (`backToFrontend`, 0x47E809).
/** The films the last CONTINUE earned, played once the paper is left. */
let pendingFilms: readonly Film[] = []
/** …and the front end they open on: mode 1's squad, or mode 2's level select
 * after the campaign's stop. */
let pendingFrontend: () => void = toSquadAfterBattle
const newspaper = initNewspaper({
  onDone: () => {
    const films = pendingFilms
    const then = pendingFrontend
    pendingFilms = []
    pendingFrontend = toSquadAfterBattle
    filmPlayer.play(films, () => backToFrontend(then))
  }
})
const filmPlayer = initFilm({ onShow: () => show('film') })
// Once per launch, before the frontend opens (`pigmap/films.md` § 1).
const coldStart = initColdStart(filmPlayer, { onBegin: () => show('film') })
let coldStartPlayed = false
// The title screen, as the front end opens at launch (`frontend/title-screen.md`).
const titleScreen = initTitleScreen({ onBegin: () => show('title') })
// The PRYING PIGS show, in place of a mission (`pigmap/films.md` § 3).
const pryingPigsShow = initPryingPigsShow(filmPlayer, { onBegin: () => show('film') })

// PLAY TRAINING MISSION? — the original's record 39, asked once the campaign
// stands at position 0 (0x42C10E). BOTH answers launch, neither goes back to
// the squad (`frontend/confirm-box.md`): YES is action 1 to record 22, the
// launch, with the campaign still at position 0, so the training ground; NO
// writes position 1 and takes the same navigation to record 22 (0x42C37E),
// so the mission after it, through the full map chain. The campaign takes the
// answer first (`answerTraining`), then the one launch START MISSION uses.
const answerTraining = (answer: TrainingAnswer): void => {
  campaign.answerTraining(answer)
  leaveForMission()
}
const ask = initConfirmBox(TRAINING, {
  onYes: () => answerTraining(TrainingAnswer.Yes),
  onNo: () => answerTraining(TrainingAnswer.No),
  onBack: goBack,
  // The arm's general case: the squad under it carries no overlay link
  // (0x47ED2B → 0x47ED5F, `frontend/confirm-box.md`).
  onEscape: toMainMenu
})

// REALLY QUIT? — record 24, which ESC on the squad, on CHEAT LEVEL SELECT and
// on SAVE ARMY opens (0x47ECE1 → 0x47ED73). YES is action 1 to record 1, the
// MAIN MENU; NO is action 4, the back routine, to the record the box was opened
// from, or to the squad when that was SAVE ARMY (`frontend/confirm-box.md`,
// lib/game/backLinks.ts). ESC on it is the arm's general case: record 24
// is none of the five it names, and the record under it carries no overlay
// link, so ESC goes to record 1 as YES does (0x47ED2B → 0x47ED5F,
// `frontend/escape-and-pause.md`).
const reallyQuit = initConfirmBox(REALLY_QUIT, {
  onYes: toMainMenu,
  onNo: goBack,
  onBack: goBack,
  onEscape: toMainMenu
})

// ARE YOU SURE YOU WANT TO QUIT? — record 0, which BACKSPACE on the squad or
// the level select opens with no record behind it (0x42DB6D..0x42DB80,
// lib/game/backLinks.ts). YES and NO are record 24's; ESC does nothing
// (0x47ECDB).
const sureQuit = initConfirmBox(SURE_QUIT, {
  onYes: toMainMenu,
  onNo: goBack,
  onBack: goBack,
  onEscape: null
})

// REALLY QUIT APP? — record 43, which QUIT APPLICATION and ESC on the main
// menu open (0x47ECFC). YES is action 1 to record 42, kind 19, whose KIND is
// the app's exit code: the frontend pump returns it and the app quits
// (0x4272F9). NO is the back routine, to the main menu. ESC on it goes
// straight to record 42 as well (0x47ED11..0x47ED18) — ESC twice on the main
// menu quits.
const quitApp = (): void => void window.api.quit()
const reallyQuitApp = initConfirmBox(REALLY_QUIT_APP, {
  onYes: quitApp,
  onNo: goBack,
  onBack: goBack,
  onEscape: quitApp
})

const menu = initMenu({
  onQuit: () => openRecord('quitapp'),
  // With no record behind it BACKSPACE does nothing, and the menu must not
  // leave to find that out.
  back: () => (backLinks.leadsBack('menu') ? goBack : null),
  onNewGame: () => openRecord('oneplayer'),
  onMultiPlayer: () => openRecord('multiplayer'),
  onOptions: () => openRecord('options'),
  onAssets: () => {
    show('browser')
    void browser.load()
  }
})

/** The one launch a menu may have under way (ui/exitDoor.ts). */
const exitDoor = createExitDoor()

const onePlayer = initOnePlayer({
  onNewGame: () => openRecord('team'),
  onLoadGame: () => openRecord('load'),
  // No campaign is behind it, so no save is read or written, and leaving lands
  // on the main menu the way a skirmish does.
  // Through the frontend's exit door: the screen stays up while the battle
  // loads, and a double click's second press must not begin a second open
  // (ui/exitDoor.ts).
  onProvingGround: () =>
    exitDoor.launch(
      () => {
        campaignBattle = false
        skirmishBattle = false
        return battle.open(PROVING_GROUND, true).then((opened) => opened.ok)
      },
      () => show('battle')
    ),
  onBack: goBack,
  onEscape: toMainMenu
})

// OPTIONS: three bars, each dark until the screen behind it is built.
const options = initOptions({
  onBack: goBack,
  onEscape: toMainMenu,
  onControls: () => openRecord('controls'),
  onCredits: () => openRecord('credits')
})
const controls = initControllerSetup({ onBack: goBack, onEscape: toMainMenu })
// CREDITS: SELECT is the back routine too (0x42D790, `frontend/credits.md`).
const credits = initCredits({ onBack: goBack, onMenu: toMainMenu })

// LOAD GAME: a chosen slot becomes the campaign, and the squad stands up on
// it exactly as it does off a fresh NEW GAME.
const loadScreen = initLoadScreen({
  onLoaded: (army) => {
    campaign.adopt(army)
    toSquad()
  },
  onBack: goBack,
  onEscape: toMainMenu
})

// SAVE ARMY — record 21, what SAVE TEAM on the squad opens: the campaign goes
// into the slot chosen and the squad returns (0x42C399). BACKSPACE is the squad,
// nothing saved, and ESC asks REALLY QUIT? (0x47ECE1 → 0x47ED73).
const saveScreen = initSaveScreen({
  onSave: (slot) => void campaign.saveTo(slot).then(() => toSquad()),
  onBack: goBack,
  onEscape: () => openRecord('reallyquit')
})

// CHEAT LEVEL SELECT — record 44, what START MISSION opens for a team named
// NAUGHTY PIGS (ui/cheatLevelSelect.ts). SELECT moves the campaign to the
// chosen position and launches it the way START MISSION launches the next
// one: the launch reads the map off the cursor and writes the cursor into the
// position byte (0x41A2D5..0x41A2F7), and the mission chain then runs as for
// any position — the world map from position 1 on, the training ground's own
// page at 0. ESC asks REALLY QUIT? (0x47ECE1).
const cheatLevelSelect = initCheatLevelSelect({
  position: () => {
    const save = campaign.current()
    if (save) return save.position
    // START MISSION needs a campaign to open this, so there is always one.
    console.warn('CHEAT LEVEL SELECT opened with no campaign: the list opens on its first row')
    return 0
  },
  onPick: (position) => {
    campaign.amend((save) => cheatPick(save, position, new Date().toISOString()))
    leaveForMission()
  },
  onBack: goBack,
  onEscape: () => openRecord('reallyquit')
})

// The army chosen carries on to PLEASE NAME YOUR TEAM — record 15, the
// original's own next screen (`frontend/notes.md`).
let chosenNation = 0
/** Whether the army chosen has its campaign already. BACKSPACE on the squad
 * goes back to its name, and a name given again is the same team's. */
let chosenBegun = false
const teamScreen = initTeamScreen(detail, {
  onPick: (nation) => {
    chosenNation = nation
    chosenBegun = false
    openRecord('name')
  },
  onBack: goBack,
  onEscape: toMainMenu
})

/** Which pig RENAME is about, or null while the name entry is the team's. */
let renaming: number | null = null
/** The rename's name entry closing back onto the squad it stands over: the
 * name accepted (0x42B190), or given up. */
const closeRename = (entry: SquadEntry.PigNamed | SquadEntry.OverlayClosed): void => {
  renaming = null
  renameClosing = true
  toSquad(Way.Unlinked, entry)
}

// The one kind-0 machine names both: the TEAM on the way into a campaign, and
// a PIG off the pig menu — record 13's own max of seven, committed to the
// roster and straight back to the squad, the exe's own path (0x42B118).
const nameScreen = initNameScreen({
  onName: (name, kept) => {
    // ENTER THE LEVEL CODE's accept: the code typed is the level's, and the
    // PLAYER screen (0x42B0FE..0x42B106).
    if (codeEntry !== null) {
      const { deathMatch } = codeEntry
      codeEntry = null
      chooseGenerated(deathMatch, { source: LevelSource.Code, code: name, states: levelSelect.custom() })
      return
    }
    if (sideNaming !== null) {
      const { what, slot } = sideNaming
      // The old name kept writes nothing, and marks no slot as named by hand
      // (0x42B033 → 0x42B085, 0x42B118..0x42B11E).
      const named = kept
        ? setUp
        : what === SideNaming.Team
          ? renameSide(setUp, sideAt, name)
          : // A network game counts two from NETWORK: CONNECT on (0x42D415..0x42D434).
            renameSetUpPig(setUp, sideAt, slot, name, netSession.held() ? NET_SIDES : sidesInPlay())
      // Both accepts run the team-name compare on the side on screen
      // (0x42B185..0x42B190): MARDY PIGS makes it Team Lard on the spot.
      setUp = mardySide(named, sideAt, lardWords(), Math.random)
      closeSideNaming()
      return
    }
    if (renaming !== null) {
      const slot = renaming
      if (!kept) campaign.amend((save) => renamePig(save, slot, name))
      closeRename(SquadEntry.PigNamed)
      return
    }
    if (chosenBegun) {
      campaign.amend((save) => ({ ...save, name }))
      toSquad()
      return
    }
    chosenBegun = true
    startCampaign(name, chosenNation)
  },
  onBack: () =>
    codeEntry !== null
      ? closeCodeEntry()
      : sideNaming !== null
        ? closeSideNaming()
        : renaming === null
          ? goBack()
          : closeRename(SquadEntry.OverlayClosed),
  // Over the squad or a side's screen it closes, as every overlay does
  // (0x47ED39..0x47ED54); the team's own and the level code's go to the main
  // menu.
  onEscape: () => {
    codeEntry = null
    if (sideNaming !== null) closeSideNaming()
    else if (renaming === null) toMainMenu()
    else closeRename(SquadEntry.OverlayClosed)
  }
})

/** An edit went through: the squad screen shows the moved save. */
const refreshSquad = (save: ReturnType<typeof campaign.current>): void => {
  if (save) playerScreen.show(save.squad, save.name, save.tokens, nextMap(save))
}

// …and the squad it raised is the PLAYER screen, record 12: eight pigs, their
// ranks, and START MISSION — which asks about the training ground while the
// campaign stands at position 0, and goes through the MISSION MAP after.
// Choosing a PIG opens the pig menu over it (ui/pigMenu.ts), whose three
// choices land back here: the rules are `lib/game/promotion.ts`, the state is
// the campaign's (`campaign.amend`).
const playerScreen = initPlayerScreen({
  onStart: () => {
    const save = campaign.current() ?? NO_ARMY
    // A team named NAUGHTY PIGS gets the level select instead, PLAY TRAINING
    // MISSION? included: the name compare on entering the squad raises the
    // flag (0x42B1F0, 0x42B253) and START MISSION's arm tests it after the
    // position, so the flag wins (0x42C10E..0x42C12A). The save's name
    // stands for the flag, which outlives it on one entry: a team just gone
    // round to MARDY PIGS (docs/facts/menu.md).
    const goes = startMissionGoes(save, isNaughtyPigs(save.name, feText(NAUGHTY_PIGS_TEXT)))
    if (goes === StartGoes.Cheat) openRecord('cheat')
    else if (goes === StartGoes.AskTraining) openRecord('ask')
    else leaveForMission()
  },
  onSaveTeam: () => openRecord('save'),
  onBack: goBack,
  // **ESC asks REALLY QUIT?** (record 24, 0x47ECE1), whose YES is the MAIN
  // MENU — where `[play]` remembered ESC landing: "если на экране отряда
  // нажать esc надо возвращаться на главное меню." It used to hand over to
  // the NAME screen, which came up black.
  onEscape: () => openRecord('reallyquit'),
  promote: (slot) => {
    const save = campaign.current()
    const pig = save?.squad[slot]
    if (!save || !pig) return { kind: 'none' }
    const ways = promotionsFrom(pig.rank)
    if (ways.length === 0) return { kind: 'none' }
    if (ways.length > 1) {
      // A GRUNT: the affordability gate runs HERE, the exe's own order —
      // CAREER PATH pays without a second test, all four ways costing one.
      return ways[0].cost > save.tokens ? { kind: 'refused' } : { kind: 'career' }
    }
    const way = ways[0]
    if (way.cost > save.tokens) return { kind: 'refused' }
    refreshSquad(campaign.amend((it) => promotePig(it, slot, way.to)))
    return { kind: 'promoted', cost: way.cost }
  },
  swap: (a, b) => {
    refreshSquad(campaign.amend((it) => swapPigs(it, a, b)))
  },
  rename: (slot) => {
    const save = campaign.current()
    if (save === null) {
      console.warn('RENAME chosen with no campaign: nothing to name')
      return
    }
    renaming = slot
    nameScreen.use('pig', save.squad[slot].name)
    show('name', Way.Unlinked)
    void nameScreen.load()
  },
  careerPick: (slot, to) => {
    const save = campaign.current()
    const pig = save?.squad[slot]
    if (!save || !pig) return false
    const cost = costOf(pig.rank, to)
    if (cost === null || cost > save.tokens) return false
    refreshSquad(campaign.amend((it) => promotePig(it, slot, to)))
    return true
  },
  afterRecord: () => recordLeft,
  hint: (points, award) => {
    const save = campaign.current()
    if (!save) return false
    return promotionHint.ask({
      naughty: naughtyFlag,
      careerChosen: save.careerChosen,
      points,
      award,
      position: save.position
    })
  }
})

/**
 * Start a campaign: the name the player typed, the army they picked, and the
 * eight pigs that army fields.
 *
 * The squad is rolled out of the nation's nine names (`rollSquad`,
 * lib/game/roster.ts), over the identities the record held before. The state is
 * `campaign.ts`'s.
 */
function startCampaign(name: string, nation: number): void {
  campaign.begin(name, nation, rollSquad(nation, teams()[nation], campaign.heldIdentities(), Math.random))
  toSquad()
}

/** A skirmish as the level select started it: what ESC on its page plays again. */
interface Skirmish {
  map: string
  deathMatch: boolean
  /** The sides as their PLAYER screens left them. */
  sides: SetUpSide[]
  /** The level GENERATE made, whose set `map` is; null for a listed level. */
  generated: GeneratedLevel | null
  /** A network game's battle (`[0x51ABC8]`), which ESC does not play again. */
  network: boolean
}
/** The last skirmish started, or null before one. */
let lastSkirmish: Skirmish | null = null

/** A seed of its own every opening, the markers' draw a stream off it: the
 * exe's `Map::Load` draws them anew each time it runs (0x4A63AF;
 * lib/game/multiPlayerFielding.ts). A network game's is the host's, in the
 * start every machine is sent (0x42EB4F..0x42EB5F). */
const freshSeed = (): number => Math.floor(Math.random() * 2 ** 32)

function startSkirmish(skirmish: Skirmish, seed: number, channel: BattleChannel | null = null): void {
  campaignBattle = false
  skirmishBattle = true
  lastSkirmish = skirmish
  const { map, sides, deathMatch, generated } = skirmish
  // The launch writes the THEME row, the code's set after RANDOM or CODE
  // (0x41A756), on every machine of a network game too.
  if (generated !== null) levelSelect.setCustom(generated.states)
  const roll = seeded(seed)
  generatedUp =
    generated === null
      ? null
      : {
          level: generated,
          open: (next) => startSkirmish({ ...skirmish, map: next.map, generated: next }, freshSeed())
        }
  show('briefing')
  // The level loads under the briefing page in mode 1, `loadmult.bmp` with
  // its bar stepping at each of the load's stages, and the battle is up the
  // moment it is in: a skirmish has more than one side (0x47E0EE, 0x47E981,
  // 0x47E2BC; `pigmap/loading-page.md`). It has no campaign position, which
  // that page never reads.
  briefing.show(sides.length, 0, null, (stage) =>
    battle
      .open(
        map,
        true,
        sides.map((side) => side.nation),
        undefined,
        sides.length,
        roll,
        undefined,
        sides,
        // MULTI-PLAYER SELECT LEVEL's DEATH MATCH is the score game, to the
        // target of FIELD CONDITIONS' DEATHMATCH LIMIT (lib/game/deathMatch.ts).
        scoreGameFor(sides.length, deathMatch, levelSelect.fields()[FieldRow.DeathMatchLimit]),
        generated,
        // A NETWORK game's way to the other machines (ui/network/battleLink.ts).
        channel,
        stage
      )
      .then((one) => one.ok)
  )
}

/** The six nations' and Team Lard's team and pig names, out of `fetext` (lib/game/teams.ts). */
const teams = (): Team[] => nations(Array.from({ length: TEXTS_READ }, (_, at) => feText(at)))

/** What MARDY PIGS reads out of fetext: the name compared, Team Lard's name
 * and its twenty pigs' (lib/game/mardyPigs.ts). */
const lardWords = (): LardWords => ({
  mardy: feText(MARDY_PIGS_TEXT),
  team: feText(LARD_TEAM_TEXT),
  nameOf: (row) => feText(lardNameText(row))
})
/** What the squad's entry compares the team's name with and names it
 * (lib/game/squadEntry.ts). */
const squadWords = (): SquadWords => ({
  ...lardWords(),
  naughty: feText(NAUGHTY_PIGS_TEXT),
  prying: feText(PRYING_PIGS_TEXT)
})
/** To Team Lard's last name, where the teams' names end (lib/game/teams.ts). */
const TEXTS_READ = LARD_NAME_TEXT + LARD_ROWS.length

// A MULTI-PLAYER game's sides as they are set up (lib/game/multiPlayerSetup.ts):
// made at DONE, dressed and changed on their PLAYER screens, kept over the
// battles until DONE makes them again. Each side's random nation is the front
// end's own roll, `Math.random` here, not the battle's.
let setUp: SetUpSide[] = []
/** The campaign has stopped and no side is in play (lib/game/campaignStop.ts),
 * until MULTI-PLAYER sets a game up. */
let stopped = false
/** How many of `setUp` are in the game. */
const sidesInPlay = (): number => (stopped ? STOPPED_SIDES : setUp.length)
/** The side whose PLAYER screen is up. */
let sideAt: SideNumber = 0
/** The level picked, which START GAME opens. */
let picked: LevelPick | null = null
/** …or the generated level chosen, which START GAME launches: from RANDOM's
 * code or one typed, or from CUSTOM LEVEL OPTIONS' rows (`launchPick`). */
let generatedPick: { deathMatch: boolean; level: StartLevel } | null = null
/** The code entering CUSTOM LEVEL OPTIONS made (0x42D2DC), which a network
 * game's custom level is hashed from. */
let customCode = ''

/** START GAME's generated level, made as the launch makes it on one machine
 * (lib/game/generated/launch.ts, 0x41A4BC..0x41A507). */
const launchPick = ({ source, code, states }: StartLevel): GeneratedLevel =>
  source === LevelSource.Custom ? launchFromCustom(states, frontendFrames.random()) : launchFromCode(code, states)
/** The generated level up, and how the next one is opened in its place. */
let generatedUp: { level: GeneratedLevel; open: (next: GeneratedLevel) => void } | null = null

/**
 * The level GENERATE ANOTHER makes (0x450B60, `turns/pregame-card.md`): a coded
 * one takes a new code, eleven letters off the runtime's running stream, and a
 * custom one goes through its launch again with the same rows and a fresh code
 * (0x41A7D0). The front end's other rolls off that stream are `Math.random`'s
 * here too (lib/game/generated/frontendRandom.ts).
 */
function openAnother(): void {
  if (generatedUp === null) {
    console.warn('GENERATE ANOTHER with no generated level up')
    return
  }
  const { level, open } = generatedUp
  open(
    level.source === LevelSource.Custom
      ? launchFromCustom(levelSelect.custom(), frontendFrames.random())
      : launchFromCode(anotherCode(rand), levelSelect.custom())
  )
}
/** Whether the name entry up is ENTER THE LEVEL CODE, record 11, and for which
 * game. */
let codeEntry: { deathMatch: boolean } | null = null

/** A generated level chosen: the first side's PLAYER screen, record 34, as
 * RANDOM (0x42BEC5..0x42BECD), the code's accept (0x42B0FE) and CUSTOM's
 * GENERATE (0x42CAC4..0x42CAD2) each go there. */
function chooseGenerated(deathMatch: boolean, level: StartLevel): void {
  picked = null
  generatedPick = { deathMatch, level }
  toSide(0)
}

/** ENTER THE LEVEL CODE left with nothing typed: back to RANDOM GENERATED
 * LEVEL, where it was opened from. */
const closeCodeEntry = (): void => {
  codeEntry = null
  openRecord('levelselect', Way.Unlinked)
}

const multiPlayer = initMultiPlayer({
  onDone: (playedBy) => {
    setUp = newSides(playedBy, teams(), Math.random)
    levelSelect.open(setUp.length)
    openRecord('levelselect')
  },
  onNetwork: () => openRecord('netconnect'),
  onBack: goBack,
  onEscape: toMainMenu
})

// MULTI-PLAYER SELECT LEVEL — record 28 and its level list, record 31. A level
// picked opens the first side's PLAYER screen, record 34, which is arrived at
// with no way back but its own (0x42C60F..0x42C621).
const levelSelect = initLevelSelect({
  onPick: (pick) => {
    picked = pick
    generatedPick = null
    toSide(0)
  },
  // In a network game BACK leaves the game for NETWORK: GAMES (0x42DA8F).
  onBack: () => (netSession.held() ? leaveNetGame() : goBack()),
  onEscape: toMainMenu,
  // RANDOM's fresh code is made as it is chosen (0x42BEC0); the level out of
  // it at the launch, with the PICK-UPS row as it stands.
  onRandom: (deathMatch) =>
    chooseGenerated(deathMatch, {
      source: LevelSource.Code,
      code: frontendFrames.freshCode(),
      states: levelSelect.custom()
    }),
  onCode: (deathMatch) => {
    codeEntry = { deathMatch }
    nameScreen.use('code', null)
    show('name', Way.Unlinked)
    void nameScreen.load()
  },
  // Entering record 46 makes a fresh code (0x42D2DC): the stream its hills
  // are drawn from at the launch.
  onCustomEnter: () => {
    customCode = frontendFrames.freshCode()
  },
  onCustom: (states, deathMatch) =>
    chooseGenerated(deathMatch, { source: LevelSource.Custom, code: customCode, states })
})

/** Side `at`'s PLAYER screen, dressed the first time it opens. */
function toSide(at: SideNumber): void {
  sideAt = at
  setUp = netSession.held() ? [ownNetSide()] : openSide(setUp, at, teams(), Math.random)
  if (stopped) campaign.amend(withoutPoints)
  sideScreen.show(setUp, at, sidesInPlay())
  show('sides', Way.Unlinked)
  void sideScreen.load()
}

/** Whose name the entry over a side's screen is, while it is up. */
enum SideNaming {
  Team,
  Pig
}
let sideNaming: { what: SideNaming; slot: PigSlot } | null = null

/** The name entry closing back onto the side's screen, the light where it was. */
const closeSideNaming = (): void => {
  if (netSession.held()) netSession.setSide(setUp[sideAt])
  sideNaming = null
  renameClosing = true
  sideScreen.returning()
  sideScreen.show(setUp, sideAt, sidesInPlay())
  show('sides', Way.Unlinked)
}

const openSideNaming = (what: SideNaming, slot: PigSlot): void => {
  sideNaming = { what, slot }
  const side = setUp[sideAt]
  if (what === SideNaming.Team) nameScreen.use('team', side.name)
  else nameScreen.use('pig', side.pigs[slot].name)
  show('name', Way.Unlinked)
  void nameScreen.load()
}

/** A change on the side's screen: the screen shows the moved sides. */
const amendSides = (next: SetUpSide[]): void => {
  setUp = next
  if (netSession.held()) netSession.setSide(setUp[sideAt])
  sideScreen.show(setUp, sideAt, sidesInPlay())
}

const sideScreen = initSideScreen({
  renameTeam: () => openSideNaming(SideNaming.Team, 0),
  changeTeam: () =>
    amendSides(
      netSession.held()
        ? [changeOwnTeam(setUp[sideAt], othersNations(), teams(), Math.random)]
        : changeTeam(setUp, sideAt, teams(), Math.random)
    ),
  stepRank: (slot, by) => amendSides(stepRank(setUp, sideAt, slot, by)),
  renamePig: (slot) => openSideNaming(SideNaming.Pig, slot),
  swap: (a, b) => amendSides(swapSetUpPigs(setUp, sideAt, a, b)),
  onNext: () => {
    // In a network game NEXT PLAYER is the lobby (0x42BF39..0x42BF4A).
    if (netSession.held()) {
      openRecord('netplayers', Way.Unlinked)
      return
    }
    const goes = nextPlayerGoes(sideAt, sidesInPlay())
    if (goes === NextGoes.Side) {
      toSide(sideAt + 1)
      return
    }
    if (goes === NextGoes.Fault) {
      show('briefing')
      briefing.show(STOPPED_SIDES, 0, null, (stage) => loadWithNoSide(stage, briefing.painted, APP_EXIT))
      return
    }
    if (generatedPick !== null) {
      const level = launchPick(generatedPick.level)
      startSkirmish({ map: level.map, deathMatch: generatedPick.deathMatch, sides: setUp, generated: level, network: false }, freshSeed())
      return
    }
    if (picked === null) {
      console.warn('START GAME with no level picked: back to the level select')
      openRecord('levelselect', Way.Unlinked)
      return
    }
    startSkirmish({ map: picked.map, deathMatch: picked.deathMatch, sides: setUp, generated: null, network: false }, freshSeed())
  },
  // The first side's BACK goes to where the level was chosen: the level list,
  // the cursor where the pick left it, or RANDOM GENERATED LEVEL for a
  // generated one (0x42DA8F..0x42DAD2); a network game's host to the items
  // (0x42D83F..0x42D847). Each way enters record 28, which forgets the level
  // chosen (0x42D107). A network game's joiner chose none: it leaves the game
  // for NETWORK: GAMES.
  onBack: () => {
    if (netSession.held() && !netSession.hosting()) {
      leaveNetGame()
      return
    }
    if (sideAt > 0) {
      toSide(sideAt - 1)
      return
    }
    if (netSession.held()) levelSelect.backToItems()
    else if (generatedPick !== null) levelSelect.backToGenerate()
    picked = null
    generatedPick = null
    openRecord('levelselect', Way.Unlinked)
  },
  onEscape: toMainMenu,
  afterRecord: () => recordLeft
})

// THE NETWORK GAME (ui/network/; `frontend/network-connect.md`,
// `frontend/network-lobby.md`). MULTI-PLAYER's NETWORK opens NETWORK: CONNECT;
// a game found or hosted on NETWORK: GAMES; the host picks the level, every
// machine dresses its own army on its PLAYER screen and lights its lamp on
// NETWORK: PLAYERS; the host's TAB sends them all to the battle. How the
// machines reach each other is the remake's own (docs/netplay.md § Transport).

/** Whether NETWORK: CONNECT confirmed a TCP/IP address, which slows the games'
 * search to hourly (0x42F00B..0x42F01C). */
let addressConfirmed = false

const netSession = createNetSession({
  teams,
  random: Math.random,
  sound: () => armySound,
  onStart: (started) => startNetBattle(started),
  onLost: () => netLost()
})

/** This machine's own army, dressed the first time its PLAYER screen opens. */
function ownNetSide(): SetUpSide {
  const held = netSession.side()
  const side = openOwnSide(held === null ? freshSide(teams(), Math.random) : held, teams(), Math.random)
  netSession.setSide(side)
  return side
}

/** The other players' nations, which CHANGE TEAM steps past (0x42B935). */
const othersNations = (): SetUpSide['nation'][] => {
  const others = netSession.players().filter((_, slot) => slot !== netSession.ownSlot())
  return others.flatMap((player) => (player.side === null ? [] : [player.side.nation]))
}

/** A game hosted or joined: the lamps cleared and this machine's side made
 * afresh (`Team::Create`, 0x42E8AD..0x42E8C6). */
async function beginNetGame(): Promise<void> {
  await netSession.begin()
  netSession.setSide(freshSide(teams(), Math.random))
}

/** BACK off the level list or a joiner's PLAYER screen: the game left, and
 * NETWORK: GAMES (0x460B20, 0x42DA8F). */
function leaveNetGame(): void {
  netSession.leave()
  openRecord('netgames', Way.Unlinked)
}

/** The game lost while the front end is up: MULTI-PLAYER, whose BACK is the
 * main menu (0x42EE18). In a battle the loss is senyaak/pigs-of-worldwar#718's. */
function netLost(): void {
  netSession.leave()
  if (shownView === null || !isRecord(shownView)) {
    console.warn('the network game was lost outside the front end: left, the battle goes on')
    return
  }
  openRecord('multiplayer', Way.Unlinked)
  backLinks.navigate('menu', 'multiplayer')
}

/** Every machine's start: the battle, the sides in slot order (0x42EB8F),
 * linked to the other machines, on the level the block names, with the host's
 * rows of CUSTOM LEVEL OPTIONS this machine's own from here on
 * (0x42EC0D..0x42EC5C). */
function startNetBattle({ start, sides, channel }: Started): void {
  const { level, seed, deathMatch } = start
  levelSelect.setCustom(level.states)
  const generated = launchFromStart(level, seed)
  startSkirmish({ map: generated === null ? start.map : generated.map, deathMatch, sides, generated, network: true }, seed, channel)
}

/** What the host's TAB starts: the level chosen, with a seed of its own
 * (0x42EB42..0x42EBAC), or null with none chosen. */
function hostStart(): StartBlock | null {
  const seed = freshSeed()
  if (generatedPick !== null) {
    const { deathMatch, level } = generatedPick
    const generated = launchFromStart(level, seed)
    return generated === null ? null : { map: generated.map, deathMatch, seed, level }
  }
  if (picked === null) return null
  const level = { source: LevelSource.Listed, code: '', states: levelSelect.custom() }
  return { map: picked.map, deathMatch: picked.deathMatch, seed, level }
}

/** The sides a network game counts before it starts. The network level list
 * ignores the player count and offers the two-side levels, whatever the game
 * holds (0x428354..0x4283B5; docs/facts/exe-fixes.md). */
const NET_SIDES = 2

const netConnect = initConnectScreen({
  onConnected: (confirmed) => {
    addressConfirmed = confirmed
    openRecord('netgames')
  },
  onBack: goBack,
  onEscape: toMainMenu
})

const netGames = initGamesScreen({
  addressConfirmed: () => addressConfirmed,
  onJoined: () => void beginNetGame().then(() => toSide(0)),
  onHosted: () =>
    void beginNetGame().then(() => {
      setUp = [ownNetSide()]
      levelSelect.open(NET_SIDES)
      openRecord('levelselect')
    }),
  onBack: () => openRecord('netconnect', Way.Unlinked),
  onEscape: toMainMenu
})

const netPlayers = initPlayersScreen({
  players: netSession.players,
  lamps: netSession.lamps,
  ownSide: netSession.side,
  ownSlot: netSession.ownSlot,
  hosting: netSession.hosting,
  log: netSession.log,
  onSend: netSession.chat,
  onTab: () => {
    const start = hostStart()
    if (start === null) {
      console.warn('TAB with no level picked: nothing starts')
      return
    }
    void netSession.tab(start).catch((error: unknown) =>
      reportFailure('starting the network game', error)
    )
  },
  onSelect: () => netSession.pollAt(PollAt.Players),
  onBack: () => {
    netSession.leftPlayers()
    toSide(0)
  }
})

/**
 * How long opening a battle may keep the person waiting: the map's files, the
 * art its squads wear and the scene built over them. A ceiling, not a
 * measurement — the timing reporter (`e2e/timing.ts`) prints what each open
 * really took, and this comes down to what it shows for the heaviest map.
 */
const OPEN_BUDGET_MS = 5_000

/**
 * STRAIGHT ONTO A MAP, past every menu — the battle a spec starts from
 * (`e2e/load.ts`), which tests a move from one state to the next instead of
 * walking the menus to reach it every time. No campaign is behind it, so it
 * leaves to the main menu the way a skirmish does. `drop` is whether the
 * squads come down under canopies first; the drop has specs of its own.
 *
 * It ends when the DASHBOARD has arrived, not when the view is up: the map
 * slides in over twenty frames and gets its picture a moment after the scene,
 * and a spec that reads the screen before then reads it half-built. The drop
 * used to hide that — five seconds of it, every time.
 */
const openBattle = (map: string, drop: boolean): Promise<ActionEnd> =>
  // …and with the same trees every time: a spec that looks at the map is not to
  // meet another one on its next run.
  straightOnto(() => battle.open(map, drop, undefined, undefined, undefined, undefined, seeded(DEFAULT_SEED)))

/**
 * …and straight onto the level a code names, as SURVIVAL-CODE's START GAME
 * opens it for two players: the level is the code's, and the sides' nations and
 * ranks are off the one seed, so the same code is the same level and the same
 * squads every time. Where they come down is off the clock, as it is there.
 */
const openGenerated = (code: GeneratedLevel['code']): Promise<ActionEnd> =>
  openLevel(launchFromCode(code, levelSelect.custom()))

const openLevel = (level: GeneratedLevel): Promise<ActionEnd> =>
  straightOnto(() => {
    const random = seeded(DEFAULT_SEED)
    generatedUp = { level, open: (next) => void openLevel(next) }
    const dressed = [0, 1].reduce<SetUpSide[]>(
      (sides, at) => openSide(sides, at, teams(), random),
      newSides([SlotState.Player, SlotState.Player], teams(), random)
    )
    return battle.open(level.map, true, dressed.map((side) => side.nation), undefined, dressed.length, random, random, dressed, null, level)
  })

/** The action of opening a battle past the menus, whichever `open` is. */
const straightOnto = (open: () => ReturnType<typeof battle.open>): Promise<ActionEnd> =>
  runAction(ActionName.OpenBattle, OPEN_BUDGET_MS, async () => {
    campaignBattle = false
    skirmishBattle = false
    const opened = await open()
    // Already on the strip; the end says which kind it was. A rule of the
    // game's own is a refusal, anything else a failure (failures.md).
    if (!opened.ok) {
      if (opened.why instanceof Refusal) return { done: false, refusal: opened.why.message }
      throw opened.why
    }
    show('battle')
    await firstValueFrom(animationFrames().pipe(filter(() => battle.arrived())))
    return { done: true }
  })

/** The frontend's screens, by the view that shows them. Only one of them may
 * be drawing and hearing the controller at a time. */
const screens = {
  menu,
  oneplayer: onePlayer,
  options,
  controls,
  credits,
  load: loadScreen,
  save: saveScreen,
  cheat: cheatLevelSelect,
  ask,
  reallyquit: reallyQuit,
  quitapp: reallyQuitApp,
  surequit: sureQuit,
  team: teamScreen,
  name: nameScreen,
  player: playerScreen,
  multiplayer: multiPlayer,
  levelselect: levelSelect,
  sides: sideScreen,
  netconnect: netConnect,
  netgames: netGames,
  netplayers: netPlayers
} satisfies Record<FrontendRecord, unknown>

/** The joystick in the menus, the one poll for all of them. */
const menuPad = createMenuPad({
  screen: () => ({ capturing: controls.armed(), controllerSetup: shownView === 'controls' }),
  held: () => shownView === 'netgames' && netGames.searching(),
  capture: controls.capture,
  press: controller.tap
})

/** …and RETURN, whose click is the front end's bank's. */
bindReturnKey(controller, ({ name, gain }) => void loadFrontend().then(({ bank }) => bank.play(name, { gain })))

/**
 * …and the mission chain's four, which have no bars to read. The DEBRIEF
 * belongs here too now: it started life as a bar machine and became the
 * original's own page, whose two keys are painted into the backdrop, so there
 * is no cursor to report and no rows to name.
 */
const passages = {
  pigmap: pigMap,
  briefing,
  paper: newspaper,
  film: filmPlayer,
  title: titleScreen,
  debrief,
  results: battleResults,
  crossing: loadingPig
}
byId<HTMLButtonElement>('browser-menu').addEventListener('click', () => show('menu'))

// The frontend is drawn on a canvas, so what a screen says and which bar is
// lit are only readable through here (docs/testing.md) — and where its
// furniture sits is eyework, so the layout is editable from the console the
// same way the dashboard's is.
/**
 * Where a session's console nudges are kept between runs.
 *
 * **v2 stores the DIFFERENCE from the code, not the whole layout**, and the
 * key moved so the old snapshots die with the old rule. What v1 did was
 * write every number the screens were carrying and lay all of them back over
 * the code on the next run — which means the moment anything was nudged once,
 * that machine stopped seeing changes to ANY layout number for good. Play hit
 * it head on: three numbers moved in the source (the squad name's drop, START
 * MISSION's row and its words) and none of them appeared, because a snapshot
 * taken weeks earlier was painted over them at start-up.
 */
const LAYOUT_KEY = 'pow.screen.layout.v2'
/** v1's key, thrown away on sight — see above. */
const LAYOUT_KEY_V1 = 'pow.screen.layout'

if (window.pow) {
  const view = (screen: (typeof screens)[keyof typeof screens]): BarScreenView => ({
    selected: screen.selected,
    labels: screen.labels,
    values: screen.values,
    flipping: screen.flipping
  })
  // THE SERGEANT, from the app's own start rather than from a battle: which of
  // his 22 categories belongs to which moment is an EAR's question, the lines
  // carry no subtitles anywhere, and browsing them should not need a mission
  // open (audio/sarge.ts). `pow.sarge.list()` says what is known.
  installSargeConsole()
  window.pow.frontMusic = {
    played: frontMusic.played,
    asked: frontMusic.asked,
    sounding: frontMusic.sounding,
    count: frontMusic.count
  }
  window.pow.menu = view(menu)
  window.pow.onePlayer = view(onePlayer)
  window.pow.options = view(options)
  window.pow.volumeControl = {
    selected: options.volume.selected,
    labels: options.volume.labels,
    values: options.volume.values,
    flipping: options.volume.flipping,
    open: options.volume.up,
    knobs: options.volume.knobs,
    engine: engineMix,
    heard: options.volume.heard
  }
  window.pow.controllerSetup = {
    ...view(controls),
    pads: controls.pads,
    phase: controls.phase,
    shown: controls.shown,
    armed: controls.armed,
    listening: controls.listening,
    poster: controls.poster,
    heard: controls.heard,
    keyBox: controls.keyBox
  }
  window.pow.credits = { ...view(credits), phase: credits.phase, scroll: credits.scroll, drawn: credits.drawn }
  window.pow.loadScreen = view(loadScreen)
  window.pow.saveScreen = view(saveScreen)
  window.pow.cheatLevelSelect = view(cheatLevelSelect)
  window.pow.askTraining = view(ask)
  window.pow.reallyQuit = view(reallyQuit)
  window.pow.reallyQuitApp = view(reallyQuitApp)
  window.pow.sureQuit = view(sureQuit)
  // The map chain is not a bar screen: what a spec needs is which phase the
  // map stands in and whether the briefing would take a key.
  window.pow.pigMap = { phase: pigMap.phase, patches: pigMap.patches, flags: pigMap.flags }
  window.pow.briefing = { ready: briefing.ready, drawn: briefing.drawn }
  // THE LOAD SCREEN: the phase its grunt is in, the skin it wore, the last
  // frame drawn, and one frame painted at once for a spec to read the canvas.
  window.pow.loadingPig = {
    phase: loadingPig.phase,
    skin: loadingPig.skin,
    drawn: loadingPig.drawn,
    model: loadingPig.model,
    paint: async (skin, draw, pig) => {
      byId('loading-pig').classList.remove('over-battle')
      show('crossing')
      await loadingPig.paint(skin, draw, pig)
    },
    paintDim: (frame) => {
      byId('loading-pig').classList.remove('over-battle')
      show('crossing')
      loadingPig.paintDim(frame)
    },
    close: () => show('menu')
  }
  // The DEBRIEF of a mission at any position, put up directly — a spec
  // LOADS its state (docs/testing.md) — with the squad all standing: WON with
  // the five pigs' medal tallies summing to `earned`, or LOST; `paint` draws
  // it at a chosen angle,
  // with the tokens or without and the rows or without, for a spec to read the
  // canvas between the two; `drawn` names the rows the last paint blitted.
  window.pow.debrief = {
    open: async (position, earned, won = true) => {
      const squad = newSquad(Array.from({ length: SQUAD_SIZE }, (_, at) => `PIG ${at + 1}`), [], 0)
      const save = { ...newGame('DEBRIEF', 0, squad, new Date().toISOString()), position }
      debrief.show(won, save, earned)
      show('debrief')
      await debrief.load()
    },
    paint: (angle, tokens, rows) => debrief.paintAt(angle, tokens, rows),
    drawn: () => debrief.drawn(),
    close: () => show('menu')
  }
  // BATTLE RESULTS over results a spec hands in, put up directly as a
  // skirmish's end puts it up — on the last skirmish's map, or the
  // level select's first.
  window.pow.results = {
    open: async (page, results: BattleResults, network = false) => {
      skirmishBattle = true
      campaignBattle = false
      lastSkirmish = lastSkirmish ?? {
        map: 'PLAY1',
        deathMatch: page === ResultsPage.DeathMatch,
        sides: newSides(results.sides.map(() => SlotState.Player), teams(), Math.random),
        generated: null,
        network
      }
      resultsExits.length = 0
      battleResults.show(page, results, network)
      show('results')
      await battleResults.load()
    },
    paint: () => battleResults.paint(),
    drawn: () => battleResults.drawn(),
    exits: () => [...resultsExits],
    close: () => show('menu')
  }
  // THE NEWSPAPER, put up directly the way the debrief's CONTINUE puts it up
  // on a win — only a campaign win reaches it, which no spec can play to —
  // with the films the stepped position earns waiting behind it on the first
  // lap, as CONTINUE leaves them.
  window.pow.paper = {
    open: (nation, lost, points, position, mapId) => {
      pendingFilms = filmsAfterWin({ position, lap: 0 })
      newspaper.show(nation, paperFor(lost, points, position, mapId))
      show('paper')
    },
    ready: newspaper.ready
  }
  // THE FILM PLAYER: what is on it, and a list of films played straight off,
  // landing where the films after a win land.
  window.pow.film = {
    play: (films) => filmPlayer.play(films, backToFrontend),
    playing: filmPlayer.playing,
    shown: filmPlayer.shown,
    frame: filmPlayer.frame,
    sound: filmPlayer.sound
  }
  // THE COLD START: the step on the screen, the steps that showed and how
  // long the picture stood.
  window.pow.coldStart = { step: coldStart.step, shown: coldStart.shown, held: coldStart.held }
  // THE TITLE SCREEN: whether it waits, how often it opened, where its words
  // stood last and what the front end's bank has played.
  window.pow.title = { up: titleScreen.up, opened: titleScreen.opened, words: titleScreen.words, heard: titleScreen.heard }
  // THE PRYING PIGS SHOW: whether the flag is up, which visit to the frontend
  // is open, and the films the last show opened.
  window.pow.pryingPigs = { flag: () => pryingPigs, visit: () => frontendVisit, shown: pryingPigsShow.shown }
  window.pow.open =(map, drop = false) => openBattle(normalizeMap(map), drop)
  window.pow.openGenerated = openGenerated
  window.pow.teamScreen = { ...view(teamScreen), machinery: teamScreen.machinery }
  window.pow.nameScreen = { ...view(nameScreen), typed: nameScreen.typed, type: nameScreen.type }
  // …and the SQUAD screen carries one more read than the rack does: what its
  // BOARD is saying (ui/playerScreen.ts).
  window.pow.playerScreen = { ...view(playerScreen), board: playerScreen.board }
  // The squad's two overlays read through the same window, plus whether each
  // is up at all.
  window.pow.pigMenu = playerScreen.menu
  window.pow.careerPath = playerScreen.career
  // …and what the front end's bank has played, the one way a spec hears
  // MULTI-PLAYER's steps and DONE's refusal.
  window.pow.multiPlayer = { ...view(multiPlayer), heard: multiPlayer.heard }
  // `open` puts the level select up for a game of `sides`, every one a player's,
  // as DONE would have made them.
  window.pow.levelSelect = {
    ...view(levelSelect),
    focus: levelSelect.focus,
    rows: levelSelect.rows,
    fields: levelSelect.fields,
    open: (sides) => {
      setUp = newSides(Array.from({ length: sides }, () => SlotState.Player), teams(), Math.random)
      stopped = false
      levelSelect.open(sides)
      openRecord('levelselect')
    },
    stop: (lost, classes = []) => {
      const save = campaign.current()
      if (save === null) throw new Error('no campaign to stop')
      // From outside the front end's records, as behind a battle.
      show('paper')
      toStoppedLevelSelect({
        ...save,
        squad: save.squad.map((pig, slot) => ({
          ...pig,
          rank: classes[slot] ?? pig.rank,
          fell: lost.includes(slot) ? 0 : pig.fell
        }))
      })
    }
  }
  // The network screens: what each shows, and a character typed as the
  // window's WM_CHAR would hand it.
  window.pow.netConnect = { ...view(netConnect), type: netConnect.type, entering: netConnect.entering }
  window.pow.netGames = { ...view(netGames), searching: netGames.searching }
  window.pow.netPlayers = {
    ...view(netPlayers),
    type: netPlayers.type,
    line: netPlayers.line,
    log: () => [...netSession.log()],
    lamps: () => [...netSession.lamps()],
    held: netSession.held,
    hosting: netSession.hosting
  }
  window.pow.sideScreen = {
    ...view(sideScreen),
    board: sideScreen.board,
    side: sideScreen.side,
    sides: () => [...setUp],
    arrows: sideScreen.arrows,
    menu: sideScreen.menu
  }
  // The frontend's particle list: what is on it, and a cloud, a burst or a
  // sparkle on demand.
  window.pow.frontendParticles = {
    counts: particleCounts,
    sparkles: sparklePoints,
    steam: (x, y, vx, vy) => spawnSteam({ x, y, vx, vy }),
    sparks: (x, y, vx, vy) => spawnSparks({ x, y, vx, vy }),
    sparkle: (x, y) => spawnSparkle({ x, y })
  }
  // Each screen carries its OWN layout, so a nudge in the console moves the
  // screen being looked at rather than all of them.
  window.pow.screen = {
    layout: Object.fromEntries(
      Object.entries(screens).map(([name, screen]) => [name, screen.layout])
    ),
    print: () =>
      JSON.parse(
        JSON.stringify(
          Object.fromEntries(Object.entries(screens).map(([n, s]) => [n, s.layout]))
        )
      ),
    /**
     * Throw the saved nudges away and go back to what the code says.
     *
     * **`keep` is why this used to be a no-op**, and play found it the hard
     * way — "я нечайно поломал лэйаут, и резет не спасает". Clearing the key
     * and reloading fires `beforeunload` on the way out, which wrote the LIVE
     * layout — the broken one, still in memory — straight back into the key
     * that had just been emptied. So the reset is a promise not to save.
     */
    reset: () => {
      keep = false
      localStorage.removeItem(LAYOUT_KEY)
      localStorage.removeItem(LAYOUT_KEY_V1)
      location.reload()
    }
  }
  /** Whether the way out should write anything down (see `reset`). */
  let keep = true

  // **A nudge SURVIVES the window closing.** An evening of moving furniture in
  // the console used to die with the app — the layouts live in the renderer's
  // memory and nothing wrote them anywhere. They are stashed on the way out and
  // laid back over the code's own numbers on the way in, so the only way to
  // lose a session's tuning now is `pow.screen.reset()`.
  const soak = (into: Record<string, unknown>, from: Record<string, unknown>): void => {
    for (const [key, value] of Object.entries(from)) {
      const there = into[key]
      if (Array.isArray(there) && Array.isArray(value)) {
        // An array of GROUPS — the player screen's columns — soaks element by
        // element, so a renamed knob inside one is dropped like any other.
        value.forEach((item, i) => {
          const slot = there[i]
          if (slot && typeof slot === 'object' && item && typeof item === 'object') {
            soak(slot as Record<string, unknown>, item as Record<string, unknown>)
          } else if (typeof slot === typeof item) {
            there[i] = item
          }
        })
      } else if (there && typeof there === 'object' && value && typeof value === 'object') {
        soak(there as Record<string, unknown>, value as Record<string, unknown>)
      } else if (typeof there === typeof value) {
        into[key] = value
      }
    }
  }
  /**
   * What one layout carries that the CODE's own does not — the nudges alone,
   * as a tree of only the leaves that differ. An empty branch is left out
   * entirely, so a screen nobody touched saves nothing at all.
   */
  const nudges = (live: unknown, base: unknown): unknown => {
    if (Array.isArray(live) && Array.isArray(base)) {
      const out: Record<string, unknown> = {}
      live.forEach((item, i) => {
        const diff = nudges(item, base[i])
        if (diff !== undefined) out[String(i)] = diff
      })
      return Object.keys(out).length > 0 ? out : undefined
    }
    if (live && base && typeof live === 'object' && typeof base === 'object') {
      const out: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(live as Record<string, unknown>)) {
        const diff = nudges(value, (base as Record<string, unknown>)[key])
        if (diff !== undefined) out[key] = diff
      }
      return Object.keys(out).length > 0 ? out : undefined
    }
    return live === base ? undefined : live
  }

  // The code's own numbers, taken BEFORE anything saved is laid over them:
  // what the diff on the way out is measured against.
  const asCode = JSON.parse(JSON.stringify(window.pow.screen.print()))
  // v1's whole-layout snapshots are not a diff and would smother the code the
  // way they have been doing; the key is simply dropped.
  localStorage.removeItem(LAYOUT_KEY_V1)
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null')
    if (saved) {
      for (const [name, screen] of Object.entries(screens)) {
        if (saved[name]) soak(screen.layout as Record<string, unknown>, saved[name])
      }
      console.info('pow: layout nudges restored — pow.screen.reset() throws them away')
    }
  } catch (error) {
    reportFailure('restoring the saved layout', error)
  }
  window.addEventListener('beforeunload', () => {
    if (!keep) return
    // ONLY what was moved. Everything else follows the source, so a number
    // changed in `ui/*.ts` lands on the next run instead of being painted over
    // by a snapshot of the way things used to be.
    const moved = nudges(window.pow?.screen?.print() ?? {}, asCode)
    if (moved === undefined) localStorage.removeItem(LAYOUT_KEY)
    else localStorage.setItem(LAYOUT_KEY, JSON.stringify(moved))
  })
}

// A located game lands on the main menu; the asset browsers hang off it.
async function showGame(dir: string): Promise<void> {
  byId<HTMLSpanElement>('game-path').textContent = dir
  // The SOUND bank beside the sergeant's console, for the same reason: most of
  // the table is a name pick and only an ear settles one (audio/console.ts).
  // Only here: the bank is kept once loaded (audio/bank.ts), and it needs a folder.
  installSoundConsole(() => sharedBank(GAME_SOUNDS))
  // The cold start plays once per launch, the frontend after it (0x47DF14..
  // 0x47DFEA); its films and picture are the install's, so it waits for one.
  // The frontend, entered at launch, opens on the title screen (0x427299),
  // which waits for a key: the switch that keeps the chain off a spec's
  // launch keeps it off too.
  if (!coldStartPlayed) {
    coldStartPlayed = true
    if (await window.api.coldStart()) {
      await coldStart.play()
      if (titleShows(FrontendEntry.Launch)) await titleScreen.play()
    }
  }
  show('menu')
  await menu.load()
}

// Every sound but the music goes quiet while the window is not in front, and
// plays on unheard, whatever screen is up (audio/focus.ts).
followFocus(window, document.hasFocus())

initWelcome((dir) => void showGame(dir))

void (async () => {
  const dir = await window.api.getGameDir()
  if (dir) await showGame(dir)
})()
