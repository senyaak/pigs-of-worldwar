// OPENING A BATTLE and putting it away: the map's files and the art its squads
// wear loaded, the game mustered, the bus and its listeners, the scene built.

import { Refusal } from '../../../../lib/failures'
import { bodyExtent } from '../../../../lib/game/body'
import { BodyModel } from '../../../../lib/game/detailLevel'
import { buildQuery } from '../../../../lib/game/engine'
import { createBus } from '../../../../lib/game/events'
import type { PigId } from '../../../../lib/game/events'
import { EXPLTIMS_ARCHIVE, HEART, NUMBER_DIGITS, PTP0, PTP1 } from '../../../../lib/game/explTims'
import { finalNames } from '../../../../lib/game/finalArmy'
import { SHIPPED_PATCHES } from '../../../../lib/game/patches'
import { opensOnCard } from '../../../../lib/game/pregameCard'
import type { Random } from '../../../../lib/game/random'
import type { VoiceRotations } from '../../../../lib/game/voiceRotations'
import { mapRaster } from '../../../../lib/game/mapRaster'
import { MINE_GROUND_ART } from '../../../../lib/game/mines'
import { WATER_ART } from '../../../../lib/game/waterGrid'
import { HOOFPRINT_IMAGES } from '../../../../lib/game/hoofprint'
import { SCORCH_IMAGE } from '../../../../lib/game/scorch'
import { SHADOW_IMAGE } from '../../../../lib/game/shadow'
import { CROSS_ARCHIVE, CROSS_IMAGE } from '../../../../lib/game/targetCross'
import { PAUSE_SOUND } from '../../../../lib/game/pauseMenu'
import { PLAYERS, fieldMap, fielded, musterGame } from '../../../../lib/game/muster'
import { cellsOf } from '../../../../lib/game/mapCells'
import { CrtRand } from '../../../../lib/game/generated/crtRand'
import { fieldGenerated } from '../../../../lib/game/generated/fielding'
import type { GeneratedLevel } from '../../../../lib/game/generated/launch'
import { missionOf } from '../../../../lib/game/generated/mission'
import { dropStream } from '../../../../lib/game/generated/pigDrop'
import { pigsPerSide } from '../../../../lib/game/multiPlayerFielding'
import { battleSetup } from '../../../../lib/game/battleSetup'
import { FieldRow } from '../../../../lib/game/fieldConditions'
import type { OwnSquad } from '../../../../lib/game/muster'
import type { NameRow } from '../../../../lib/game/nameRoll'
import { FIRST_LAP } from '../../../../lib/game/missionStep'
import type { LapByte } from '../../../../lib/game/missionStep'
import { isComputers } from '../../../../lib/game/multiPlayerSetup'
import type { SetUpSide } from '../../../../lib/game/multiPlayerSetup'
import type { ScoreGame } from '../../../../lib/game/deathMatch'
import { killsBySlot } from '../../../../lib/game/roster'
import { squadTally } from '../../../../lib/game/medalTally'
import { ABORTED, battleResults } from '../../../../lib/game/battleResults'
import {
  HAT_ARCHIVE,
  HAT_CLASSES,
  SKIN_HATS,
  skinOf
} from '../../../../lib/game/nations'
import { missionColoursFor } from '../../../../lib/game/missionColours'
import { skyArchiveFor, weatherFor } from '../../../../lib/game/sky'
import { nations } from '../../../../lib/game/teams'
import { swapTrees } from '../../../../lib/game/treeSwap'
import { isTrainingGround } from '../../../../lib/game/tutorial'
import type { Model, Texture, TimImage } from '../../api'
import { endBattleSound, startBattleSound } from '../../audio/armySound'
import { GAME_SOUNDS, createBattleSound } from '../../audio/battleSound'
import { loadMenuClick } from '../../audio/menuClick'
import { reportFailure } from '../../failures/report'
import { createMade } from '../../pieces/made'
import { controller } from '../../input/controller'
import { OWN_STEPS, buildBattle } from '../../three/battle'
import { ensureScene } from '../../three/scene'
import { classArt } from '../../three/soldiers'
import { CHAR_ARCHIVE, loadSoldiers, wornBy } from '../bodyArts'
import { loadGeneratedMapData, loadMapData } from '../mapData'
import { missionTitle } from '../titleCard'
import { collected, listenBar } from './bar'
import { captureScreen } from './lastScreen'
import type { UiCore } from './core'
import { createLoad } from './load'
import type { Load } from './load'
import { LoadStage, markLoadBegins, markStageEnds } from './loadStages'
import { createBattleLink } from '../network/battleLink'
import type { BattleLink } from '../network/battleLink'
import type { BattleChannel } from '../network/session'
import { paint, updateHud, updateTileText } from './paint'
import { isRunning } from './pause'
import { APP_EXIT, listenExeFault } from './exeFault'
import { listenRecord } from './record'
import { listenTelemetry } from './telemetry'
import { listenMenu } from './menu'
import { listenTutorial } from './tutorial'

// The training ground — the first map the original ever shows a player, and
// the friendliest to test on: barely any water, one big usable field.
// `pow.swapMap('ARTGUN')` in the console restarts the battle elsewhere.
export const DEFAULT_MAP = 'CAMP'
/** Where the canopy lives: `WE_PARA`, the archive's 24th model, which is the
 * one `Pig::StartParachuting` hangs off a pig (three/parachute.ts). */
export const WEAPON_ARCHIVE = 'Chars/WEAPONS.MAD'
export const CANOPY_MODEL = 'WE_PARA'

/** 'artgun', 'ARTGUN.PMG' and 'Maps/ARTGUN.PMG' all mean ARTGUN. */
export const normalizeMap = (name: string): string =>
  name
    .trim()
    .replace(/^maps[\\/]/i, '')
    .replace(/\.pmg$/i, '')
    .toUpperCase()

/** What opening a battle answers: opened, or why not, which is already on the
 * strip — a `Refusal` when a rule of the game's own said no, any other error a
 * failure (.claude/rules/failures.md, "Kinds of failure"). */
export type Opened = { ok: true } | { ok: false; why: Error }

/** The campaign's own side as a battle opens it: the squad the muster fields
 * (lib/game/muster.ts) and its team's lap byte, which the battle setup reads
 * off the player's team for the computer (0x430A13..0x430A25,
 * `Game.secondLap`), and the enemy the launch rolled. */
export interface CampaignSquad extends OwnSquad {
  lap: LapByte
  /** The computer's eight (lib/game/nameRoll.ts), or null for a battle opened
   * with no launch before it. */
  enemy: readonly NameRow[] | null
}

/** (Re)start the battle on `name` — fresh spawns, fresh turn order — and
 * answer how that ended.
 *
 * The load is one piece of work after another, and the page may draw between two
 * of them (docs/facts/loading-page.md § What a load costs), so the battle may be
 * put away before it is up: by the player walking out, or by another one opened
 * after it that is ready first. It ends as a `Refusal` then, at its next piece.
 * However it ends without a battle, what it had made is let go (./load.ts). A
 * load that fails while it still reads leaves whatever battle was running
 * untouched. */
export const start = async (core: UiCore, name: string, ...asked: Asked): Promise<Opened> => {
  const { state } = core
  const load = createLoad()
  state.loads.add(load)
  try {
    await open(core, load, name, ...asked)
    return { ok: true }
  } catch (error) {
    const why = error instanceof Error ? error : new Error(String(error))
    const replaced = load.isPutAway()
    load.putAway()
    // A battle that cannot load stays unopened and says why on the strip: a file
    // it needs is a failure, a rule of the game's own a `Refusal`.
    reportFailure(state.scene !== null && !replaced ? `staying on ${state.map}` : `opening ${name}`, why)
    return { ok: false, why }
  } finally {
    state.loads.delete(load)
  }
}

/** What `start` hands on to `open`. */
type Asked = typeof open extends (core: UiCore, load: Load, name: string, ...asked: infer A) => Promise<void> ? A : never

/** The load itself: it returns with the battle up, or throws. `drop` is whether the
 * squads come down under canopies or stand on their markers at once. `trees`
 * is the map's own chance, which its trees are picked by at High Detail.
 * `setUp` is a MULTI-PLAYER game's sides, none in any other; `scoreGame` a
 * DEATH MATCH's score game, null for any other battle (lib/game/deathMatch.ts);
 * and `generated` the level the launch made
 * when GENERATE chose it (lib/game/generated/launch.ts), its map `name`; null
 * for a level with files. `channel` is a NETWORK game's way to the other
 * machines (ui/network/session.ts), null in a battle of one machine: with it
 * the battle is the exe's network game, `[0x51ABC8]` set
 * (`frontend/network-game-flag.md`), linked to the others
 * (ui/network/battleLink.ts).
 *
 * `stage` is called at the end of each of the load's stages, 17 in all as the
 * exe's level load has (`pigmap/loading-page.md`, 0x45CF90): the five files
 * read together as each lands, the fielding, the bodies, the hats, the canopy,
 * the faces, the sky, the weather, the mine ground, the water, the shadows,
 * the game and the scene. It steps the loading page's bar (ui/briefing.ts);
 * which of our loads makes a stage is ours, the count is the exe's. */
const open = async (
  core: UiCore,
  load: Load,
  name: string,
  drop: boolean,
  wearing: readonly number[] = [],
  own?: CampaignSquad,
  players: number = PLAYERS,
  roll: Random = Math.random,
  trees: Random = Math.random,
  setUp: readonly SetUpSide[] = [],
  scoreGame: ScoreGame | null = null,
  generated: GeneratedLevel | null = null,
  channel: BattleChannel | null = null,
  stage: () => void = () => {}
): Promise<void> => {
  const networkGame = channel !== null
  markLoadBegins()
  /** A stage over: its end on the timeline (./loadStages.ts), the bar a step on.
   * A load put away meanwhile passes no more of them. */
  const passed = (which: LoadStage): void => {
    load.goOn()
    markStageEnds(which)
    stage()
  }
  /** A load that steps the bar the moment it lands. */
  const staged = <T>(which: LoadStage, load: Promise<T>): Promise<T> =>
    load.then((result) => {
      passed(which)
      return result
    })
  const { canvasHost, hud, speech, input, mode, level, detail, state } = core
  // FIELD CONDITIONS as they stand when the battle opens: the setup reads them
  // once (0x430780, 0x4307B0 at 0x47E298), and PIGS as the map loads (0x450ABB).
  const fields = core.fields()
  const sides = { sides: setUp, pigs: fields[FieldRow.Pigs] }
  state.opens += 1
  // The one sample the pause menu makes every one of its noises with. Only
  // here: before a battle there may be no game folder yet to read it from
  // (audio/menuClick.ts).
  void loadMenuClick(GAME_SOUNDS, PAUSE_SOUND)
  // A generated level's ground and objects are made from what its sides field:
  // the siting asks two fewer objects for each pig over eight (0x452CC8..0x452CD5).
  const pigsOnField = pigsPerSide(setUp.length, sides.pigs) * setUp.length
  const [[terrainResult, objectsResult, generator], clipsResult, textResult, battleTextResult] =
    await Promise.all([
      // A shipped map's own files — or the proving ground, which is built, or
      // a generated level, which is made.
      generated === null
        ? staged(LoadStage.Ground, loadMapData(name).then(([terrain, objects]) => [terrain, objects, null] as const))
        : staged(LoadStage.Ground, loadGeneratedMapData({ parameters: generated.parameters, seed: generated.seed, pigsOnField })),
      staged(LoadStage.Clips, window.api.loadClips(CHAR_ARCHIVE)),
      staged(LoadStage.FrontText, window.api.loadGameText('fetext')),
      // The battle's own strings: the mission titles and, next, everything
      // the tutorial says.
      staged(LoadStage.BattleText, window.api.loadGameText('gtext')),
      staged(LoadStage.Dashboard, hud.load())
    ])
  if (!terrainResult.ok) throw new Error(terrainResult.error)
  if (!textResult.ok) throw new Error(textResult.error)
  // An install with no gtext simply gets no card; it is not worth a battle.
  if (!battleTextResult.ok) reportFailure(`opening ${name} without its words`, battleTextResult.error)
  const battleText = battleTextResult.ok ? battleTextResult.strings : []
  state.battleText = battleText
  state.title = missionTitle(state.battleText, name)
  // A restart is a fresh level: the sergeant stops mid-word and says his
  // opening again.
  speech.stop()
  // Never paused, however the last battle was left: the pause is written by the
  // pause button alone (0x491FD2, `anim/pause-sound.md` § Who calls them), and
  // each battle's game object is built anew (0x48EFC0 at 0x485DE8). A pause left
  // on would take this battle's first FIRE as its CONTINUE.
  state.paused = false
  state.pause = null
  state.cued = new Set()
  state.step = 0
  state.verdict = null
  state.ended = null
  state.fallen = []
  // A fresh level is the tutorial's first rung again, whoever asked for it —
  // the menu, `pow.swapMap`, or a step BACK, which sets its own want on the
  // far side of this.
  state.trainingStep = 0
  // Disarmed, the way the game object is BUILT (0x48F073): nothing is said
  // about mines until a crate sends the pig into a minefield.
  state.mineLineArmed = false
  const teams = nations(textResult.strings)
  if (teams.length === 0) throw new Error('the install names no teams')

  if (!objectsResult.ok) reportFailure(`opening ${name} without its objects`, objectsResult.error)
  if (!clipsResult.ok) reportFailure(`opening ${name} without its animations`, clipsResult.error)

  // The last of the answers was taken in in this piece: a made level's is long.
  await load.turn()

  // Only the records this many players get, and the squads off them: a map
  // does not place the same things in every game, and the count is the
  // battle's own — every slot not OFF off MULTI-PLAYER (lib/game/muster.ts,
  // `fieldMap`). The
  // roll is a MULTI-PLAYER game's markers (lib/game/multiPlayerFielding.ts), and
  // the enemy's pigs where no launch rolled them, which is never a game of two
  // machines. The last mission's army is off its own
  // names (lib/game/finalArmy.ts).
  // The map as the rules see it, built ONCE and handed to the scene, which
  // hands it to the engine — the water mask walks every texel of the ground
  // and there was a second copy of it here (lib/game/engine.ts).
  const query = buildQuery(terrainResult.blocks, terrainResult.textures)
  state.query = query
  const records = objectsResult.ok ? objectsResult.objects : []
  // A generated level drops its pigs, and then its crates, on the made ground
  // (0x4A68D0 → 0x453980, lib/game/generated/fielding.ts), from the clock's
  // stream on one machine and the generator's in a network game (`dropStream`,
  // 0x45398A..0x4539A2).
  const { objects: placed, squads, stores } =
    generated === null
      ? { ...fieldMap(records, teams, wearing, own, players, roll, finalNames(name, textResult.strings), sides, SHIPPED_PATCHES, own?.enemy ?? null), stores: undefined }
      : fieldGenerated(
          cellsOf(query),
          fielded(records, players),
          sides,
          { mirrored: generated.parameters.mirrored, pickUps: generated.pickUps },
          dropStream(networkGame, Math.floor(performance.now()), new CrtRand(generator ?? 0))
        )
  // …and its bushes and trees as the Detail Level has them, over the records
  // this game really has, which is when the exe's loader swaps them
  // (lib/game/treeSwap.ts). A draw apiece out of a stream of the LOAD's own:
  // the battle rolls from its own seed (lib/game/engine.ts), so no tree picked
  // here moves a roll of the battle's. RETRY, which keeps its launch's pigs,
  // picks its trees anew.
  const props = objectsResult.ok ? objectsResult.props : []
  const objects = swapTrees(placed, {
    level,
    networkGame,
    random: trees,
    modelled: new Set(props.map((prop) => prop.name)),
    patches: SHIPPED_PATCHES
  })

  // …and a MULTI-PLAYER map with too few markers of a side for its pigs, which
  // the exe's draw would loop on for ever (lib/game/multiPlayerFielding.ts).
  if (squads.length === 0) {
    throw new Refusal(
      setUp.length > 0
        ? `${name} carries too few spawn markers for ${setUp.length} sides — nothing to field`
        : `${name} carries no spawn markers — nothing to field`
    )
  }

  passed(LoadStage.Fielding)

  // Who is fighting where, at the top of every battle's telemetry — the
  // fifth AI session had to be identified by matching raw spawn
  // coordinates against the fourth's, because nothing in the log named
  // the map or the sides.
  window.api.logTelemetry(
    `[battle] ${name}${state.title ? ` "${state.title}"` : ''} — ` +
      squads
        .map((squad) => `${squad.name}(${teams[squad.nation]?.name ?? squad.nation}): ${squad.pigNames.join(', ')}`)
        .join(' vs ')
  )

  // Which models to load is only known once the squads are: a map fields
  // the classes its own markers name (ui/bodyArts.ts).
  const pigs = squads.flatMap((squad) =>
    squad.spawns.map((at, slot) => ({ pigClass: at.pigClass ?? 0, nation: squad.pigNations[slot] }))
  )
  // …and all three models of each: which one a pig is drawn in is the camera's
  // distance, frame by frame (three/battle/bodies.ts).
  // The pigs' own art, skins to weapons, is drawn in the map's colours
  // (0x486066); the map's art takes them where it is read (main/assets.ts,
  // main/generatedLevel.ts). They and the mood are one record's.
  const mission = missionOf(name, generated)
  const colours = missionColoursFor(mission)
  const dressed = await loadSoldiers(pigs, colours)
  if (!dressed.ok) throw new Error(dressed.error)
  const { soldiers, skeleton } = dressed
  passed(LoadStage.Bodies)

  // The nation HATS, one per nation worn by a class which wears one. Their
  // textures are shared (`FHATS.MTD`), so the archive is asked plainly; a hat
  // that will not load leaves its pigs bare-headed rather than refusing the
  // battle, since the same load fails for every map.
  const hats = new Map<number, { model: Model; textures: Texture[] }>()
  for (const nation of wornBy(pigs.filter((pig) => HAT_CLASSES.has(pig.pigClass)))) {
    const wear = await window.api.loadModel(HAT_ARCHIVE, SKIN_HATS[skinOf(nation)] ?? '', colours)
    if (wear.ok) hats.set(nation, { model: wear.model, textures: wear.textures })
    else reportFailure(`opening ${name} without the hat ${SKIN_HATS[skinOf(nation)]}`, wear.error)
  }
  passed(LoadStage.Hats)

  // The canopy the level opens under. A squad that drops in without it
  // would be hanging from nothing, so a failed load stands them on their
  // markers instead of taking the battle down with it.
  const canopyResult = await staged(LoadStage.Canopy, window.api.loadModel(WEAPON_ARCHIVE, CANOPY_MODEL, colours))
  if (!canopyResult.ok) reportFailure(`opening ${name} without canopies`, canopyResult.error)
  const canopy = canopyResult.ok
    ? { model: canopyResult.model, textures: canopyResult.textures }
    : null

  // …and the faces every pig's eyes and mouth are drawn in (three/faces.ts).
  // Failing it costs only the expression: everyone keeps the pair its head bakes in.
  const facesResult = await staged(LoadStage.Faces, window.api.loadTims('Chars/FACES.MTD', colours))
  if (!facesResult.ok) reportFailure(`opening ${name} without face art`, facesResult.error)
  const faces = facesResult.ok ? facesResult.images : []

  // …and the sky the map stands under, which the exe picks by MAP out of its
  // mission records (lib/game/sky.ts). Failing it costs the dome and nothing
  // else, so it is reported and stepped over like the props.
  const skyResult = await staged(LoadStage.Sky, window.api.loadSky(skyArchiveFor(mission)))
  if (!skyResult.ok) reportFailure(`opening ${name} without a sky`, skyResult.error)

  // …and what falls out of it, on the two moods that draw any: the ten cold
  // maps snow and the five ominous ones rain (lib/game/sky.ts). Ordinary TIM
  // archives, so no loader of their own.
  const falling = weatherFor(mission)
  const weatherResult = falling
    ? await window.api.loadTims(`Language/Tims/${falling}.mtd`)
    : null
  // A map with no weather passes the stage at once.
  passed(LoadStage.Weather)
  if (weatherResult && !weatherResult.ok) {
    reportFailure(`opening ${name} without its ${falling}`, weatherResult.error)
  }
  const weather =
    falling && weatherResult?.ok ? { kind: falling, images: weatherResult.images } : null

  // …and the ground a detector sees mines in (three/mineGround.ts). The exe loads
  // it with the map's own textures; failing it costs the reveal and nothing else.
  const mineResult = await staged(LoadStage.MineGround, window.api.loadGroundTim(MINE_GROUND_ART, colours))
  if (!mineResult.ok) reportFailure(`opening ${name} without mine ground`, mineResult.error)

  // …and the ripple the water grid wears, which the exe's map loader loads with
  // the map's own textures (lib/game/waterGrid.ts). Failing it costs the water
  // grid and nothing else.
  const waterResult = await staged(LoadStage.Water, window.api.loadGroundTim(WATER_ART, colours))
  if (!waterResult.ok) reportFailure(`opening ${name} without its water`, waterResult.error)

  // …and the spot laid under every pig, pickup and projectile (lib/game/shadow.ts),
  // the flame and the grey puff the effects are made of, the digits of a damage number
  // and a heal's heart (lib/game/numberDigits.ts), the prints the hooves leave
  // (lib/game/hoofprint.ts) and the scorches of the projectiles
  // (lib/game/scorch.ts), out of one archive (lib/game/explTims.ts). Failing
  // an image costs what wears it and nothing else.
  // With them the X the targeting view has for each pig, out of an archive of its own
  // (lib/game/targetCross.ts).
  const [explTims, flagTims] = await staged(
    LoadStage.Shadows,
    Promise.all([window.api.loadTims(EXPLTIMS_ARCHIVE), window.api.loadTims(CROSS_ARCHIVE)])
  )
  if (!explTims.ok) reportFailure(`opening ${name} without shadows, its flames and puffs, damage numbers, hoofprints or scorches`, explTims.error)
  const explTim = (image: string, wearer: string): TimImage | null => {
    if (!explTims.ok) return null
    const found = explTims.images.find((one) => one.name === image)
    if (found) return found
    reportFailure(`opening ${name} without ${wearer}`, new Error(`no ${image} in ${EXPLTIMS_ARCHIVE}`))
    return null
  }
  const cross = flagTims.ok ? (flagTims.images.find((one) => one.name === CROSS_IMAGE) ?? null) : null
  if (cross === null) {
    const why = flagTims.ok ? new Error(`no ${CROSS_IMAGE} in ${CROSS_ARCHIVE}`) : flagTims.error
    reportFailure(`opening ${name} without the targeting view's crosses`, why)
  }
  const shadow = explTim(SHADOW_IMAGE, 'shadows')
  const ptp0 = explTim(PTP0, 'the fire rain\'s flames, the flame throwers\' trail or a drum\'s sparks')
  const ptp1 = explTim(PTP1, 'a target marker, a chimney\'s smoke, gas or the coloured puffs')
  const numbers = {
    digits: NUMBER_DIGITS.map((image) => explTim(image, 'a digit of the damage numbers')),
    heart: explTim(HEART, 'the hearts of a heal')
  }
  const groundMarks = new Map(
    [...HOOFPRINT_IMAGES.map((image) => ({ image, wearer: 'some hoofprints' })), { image: SCORCH_IMAGE, wearer: 'scorches' }].flatMap(
      ({ image, wearer }) => {
        const mark = explTim(image, wearer)
        return mark === null ? [] : [[image, mark] as const]
      }
    )
  )

  // The squads, standing (lib/game/muster.ts). All the renderer supplies is
  // the MEASUREMENT — how big a pig of this class is, off its own art
  // (lib/game/body.ts), which used to be the mesh's alone and is what made
  // every blow ask the renderer where a pig was.
  // `players` picks the record every pig is built from — its family's kit and
  // health in a game of more than one (lib/game/classRecords.ts). The
  // campaign's lap byte above 0 raises the computer's second-lap flag
  // (0x430A19..0x430A25, `Game.secondLap`); a battle with no campaign team
  // behind it has the byte 0.
  const game = musterGame(
    {
      squads,
      map: name,
      ground: query,
      bodyOf: (pigClass) =>
        bodyExtent(
          (soldiers.find((one) => one.base === classArt(pigClass)) ?? soldiers[0]).models[BodyModel.Middle].model
            .positions
        )
    },
    players,
    own !== undefined && own.lap > FIRST_LAP,
    scoreGame,
    // The turn's length, HEALTH, SUDDEN DEATH and SELECT PIG off the rows: HEALTH
    // in every battle, the rest with more than one side (0x430780,
    // 0x430862..0x430A01; lib/game/battleSetup.ts).
    battleSetup(fields, players, name)
  )
  passed(LoadStage.Game)

  await load.turn()
  // The battle before this one goes, up or still loading, and its dashboard
  // stands still; this one's game is the view's in the same piece, or the last
  // scene would be drawn for a frame off it.
  for (const older of state.loads) {
    if (older === load) break
    older.putAway()
  }
  unlink(core)
  state.scene?.dispose()
  state.scene = null
  stopPainting(core)
  load.made.undo(() => clear(core))
  state.game = game
  // The poll rides the scene's frame, ahead of the game's step — a Set, so
  // asking for it again on every map swap registers it once.
  const host = ensureScene(canvasHost, mode)
  host.onInput.add(input.poll)
  // No frame of the battle until it is whole and its shaders are ready: neither
  // a step, nor a press, nor a picture.
  const unfinished = (): boolean => true
  host.holds.add(unfinished)
  load.made.undo(() => host.holds.delete(unfinished))

  await load.turn()
  // A network battle's link, before the battle is built: the engine reads the
  // network object through it (lib/game/battle/departure.ts).
  const link = channel === null ? null : linkBattle(core, channel)
  state.link = link
  if (link !== null) host.holds.add(link.hold)
  // THE COMPOSITION. One bus, and the domains hung off it: the engine
  // announces, sound listens, the scene listens and draws. Built here rather
  // than inside any of them, because the moment one builds another they stop
  // being separable — which is what `npm run boundaries` checks.
  if (state.sound !== null) state.sound.dispose()
  freeSound(core)
  const bus = createBus()
  // The training ground says so, because its end of mission is the sergeant's
  // rather than the closing track.
  //
  // …and where each of the campaign's own pigs stands in its voice lines,
  // off the save, so it picks up where the last mission left it — the exe's
  // counters live on the roster slot every battle pig points at
  // (lib/game/voiceRotations.ts). Side 0 is the campaign's (`mapSquads`).
  const rotations = new Map<PigId, VoiceRotations>()
  const fieldedPigs = game.players[0].pigs
  if (own) {
    // As many as stand: the map's markers may field fewer than the roster
    // offers (`mapSquads`), never more.
    for (let slot = 0; slot < Math.min(own.pigs.length, fieldedPigs.length); slot++) {
      rotations.set(fieldedPigs[slot].id, own.pigs[slot].rotations)
    }
  }
  // A battle plays at the army's own levels, a loaded army's for the first
  // time, and a network one at the first player's, with VOICES off (0x4307B0
  // at 0x47E2B2).
  startBattleSound(channel === null ? null : channel.firstSound)
  const sound = createBattleSound(bus, {
    training: isTrainingGround(name),
    rotations,
    // A pig says nothing over the instructor (audio/pigLines.ts).
    instructor: () => speech.saying() !== 0
  })
  state.sound = sound
  // A battle that was up leaves its sound to the page after it.
  load.made.undo(() => {
    sound.dispose()
    state.sound = null
  })
  // The instructor is a listener like any other. A crate the SCRIPT has just
  // put on the map is the half of the tutorial that says where to go next,
  // and it comes straight off the bus rather than through the scene — the
  // collected line goes the long way round only because it shares the
  // briefing bar's wording with the pickup message.
  listenRecord(core, bus, () => leave(core), () => generateAnother(core))
  listenBar(core, bus)
  listenTutorial(core, bus)
  listenMenu(core, bus)
  listenTelemetry(core, bus)
  listenExeFault(bus, name, APP_EXIT)
  const made = createMade()
  load.made.undo(made.release)
  const scene = await buildBattle({
    host,
    query,
    assets: {
      blocks: terrainResult.blocks,
      terrainTextures: terrainResult.textures,
      mineGround: mineResult.ok ? mineResult.texture : null,
      water: waterResult.ok ? waterResult.texture : null,
      shadow,
      ptp0,
      ptp1,
      numbers,
      cross,
      groundMarks,
      soldiers,
      hats,
      skeleton,
      clips: clipsResult.ok ? clipsResult.clips : [],
      // A map without its props is still playable ground, so a failed POG
      // is reported and stepped over rather than taking the battle down.
      objects,
      props,
      strings: battleText,
      canopy,
      faces,
      sky: skyResult.ok ? skyResult.sky : null,
      weather
    },
    game,
    detail: detail.battleLoads(networkGame),
    // The MACHINE's sides: in a MULTI-PLAYER game the ones whose slot said CPU
    // (0x42D068..0x42D0AD), in any other everyone but side 0 — the campaign's
    // own, which the spawn order puts first (lib/game/muster.ts).
    computer: (side) => (setUp.length > 0 ? isComputers(setUp[side]) : side > 0),
    onGameChanged: () => updateTileText(core),
    map: name,
    mission,
    drop,
    onCollected: (one) => collected(core, one),
    bus,
    sound,
    letters: hud.markLetters,
    running: () => isRunning(core),
    paused: () => state.paused,
    steps: link === null ? OWN_STEPS : link.steps,
    network: link === null ? null : link.network,
    pregame: opensOnCard(generated, networkGame),
    respawnStores: stores,
    made,
    turn: load.turn
  })
  // …and its shaders, while the page before it is still up (three/shaders.ts).
  await host.ready()
  passed(LoadStage.Scene)
  // Up: from here on it is the view's, and goes as one does.
  state.scene = scene
  host.holds.delete(unfinished)
  // The dashboard's map, built once off the same ground the mesh came from
  // — one pixel a tile, the whole world (lib/game/mapRaster.ts). Not
  // awaited: it is a picture appearing on a widget that is still sliding
  // in, and a battle should not wait on it.
  void hud.ground(mapRaster(terrainResult.blocks))
  state.map = name
  state.generated = generated
  updateHud(core)
  if (state.frame === 0) state.frame = requestAnimationFrame((now) => paint(core, now))
}

/** A network battle's link, made for the battle about to open. */
const linkBattle = (core: UiCore, channel: BattleChannel): BattleLink => {
  const { hud, state } = core
  return createBattleLink({
    channel,
    battle: () => (state.scene === null ? null : state.scene.battle),
    game: () => state.game,
    target: () => {
      const { scene, game } = state
      if (scene === null || game === null) return null
      return {
        battle: scene.battle,
        skills: hud.skills,
        emit: (event) => scene.battle.announce(event),
        hold: (skill) => {
          game.currentPig.holding = skill
        }
      }
    },
    up: () => isRunning(core),
    now: () => performance.now(),
    patches: SHIPPED_PATCHES,
    // The start's wait ran out: the battle ends at once, with no page after
    // it (0x47F9D9, 0x47FC6C..0x47FC80).
    gaveUp: () => leave(core)
  })
}

/** A network battle's link let go: LEFT said to the others (type 7, sent as
 * every network battle ends, 0x4614C0 at 0x47E494) and the frame no longer
 * held by it. Nothing in a battle of one machine. */
export const unlink = (core: UiCore): void => {
  const { canvasHost, state } = core
  const link = state.link
  if (link === null) return
  state.link = null
  ensureScene(canvasHost, core.mode).holds.delete(link.hold)
  link.left()
}

/** The dashboard's own frames, stopped (./paint.ts). */
const stopPainting = ({ state }: UiCore): void => {
  if (state.frame !== 0) cancelAnimationFrame(state.frame)
  state.frame = 0
  state.painted = 0
}

/** Let go of the battle that is up, and of every one on its way there. */
export const putAway = (core: UiCore): void => {
  for (const load of core.state.loads) load.putAway()
  clear(core)
}

/** The music the last battle left behind it, let go with the rest of its sound
 * (lib/game/frontMusic.ts, `endsBattleMusic`). */
export const freeSound = ({ state }: UiCore): void => {
  if (state.soundLeft !== null) state.soundLeft.dispose()
  state.soundLeft = null
}

/** The view left with no battle in it, and quiet but for the music
 * (audio/battleSound.ts, `left`). */
const clear = (core: UiCore): void => {
  const { hud, speech, state } = core
  unlink(core)
  if (state.sound !== null) {
    freeSound(core)
    state.sound.left()
    state.soundLeft = state.sound
    state.sound = null
  }
  state.scene?.dispose()
  state.scene = null
  state.game = null
  stopPainting(core)
  speech.stop()
  hud.clear()
}

/** GENERATE ANOTHER on the pregame card (lib/game/pregameCard.ts): the battle
 * goes with no result and no page of its own, and `onAnother` opens the next.
 * The keys are left as they are held: the next card reads one still down
 * (lib/game/waitingWord.ts).
 * What the original's way out of any battle does first is done here too: the
 * army keeps the sound (0x47E5A3) and the last frame is kept for the load screen
 * (0x47E588). */
const generateAnother = (core: UiCore): void => {
  endBattleSound(null)
  core.state.lastScreen = captureScreen(core)
  putAway(core)
  core.onAnother()
}

/** Put the battle away: the LEAVE button, and the end of a mission. */
export const leave = (core: UiCore): void => {
  const { onLeave, state } = core
  // The army keeps the sound the battle ends on, the pause menu's changes
  // included (0x430A40 at 0x47E5A3; audio/armySound.ts, a network game's).
  endBattleSound(state.link === null ? null : state.link.slot)
  unlink(core)
  // Where side 0's pigs left off in their lines, by roster slot, read before
  // the game is let go — a won mission saves them (lib/game/roster.ts,
  // `voiced`).
  const { game, sound, scene } = state
  const rotations = game && sound ? game.players[0].pigs.map((pig) => sound.rotations(pig.id)) : []
  // …and their KILLS by slot, off the engine's scoreboard: each enemy that
  // died on a pig's turn, whoever's weapon it was (lib/game/roster.ts,
  // `killsBySlot`).
  const kills = game && scene ? killsBySlot(game.players[0].pigs, scene.battle.kills) : []
  // …and their MEDAL TALLIES, summed signed, the dead pigs' included: what the
  // debrief pays as its SPECIAL BONUS (lib/game/medalTally.ts, `squadTally`).
  const medals = game ? squadTally(game.players) : 0
  // …and, for the page after a battle that is not the campaign, every side's
  // tally and the outcome: a battle that ended itself or the pause menu's
  // ABORT, which leaves its verdict without ending (./pause.ts). The
  // toolbar's walk-out has no page (lib/game/battleResults.ts).
  const end = state.ended !== null ? state.ended : state.verdict === 'lost' ? ABORTED : null
  const results = game && scene && end !== null ? battleResults(game.players, scene.battle.tally, end) : null
  // …and its last frame, before the scene that drew it is let go.
  state.lastScreen = captureScreen(core)
  controller.releaseAll()
  putAway(core)
  onLeave(state.verdict ?? 'aborted', state.fallen, kills, medals, rotations, results)
}
