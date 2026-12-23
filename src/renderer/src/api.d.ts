import type { FailureReport } from '../../lib/failures'
import type { PaletteChange } from '../../lib/formats/repaint'
import type { LaunchSettings } from '../../lib/game/launchSettings'
import type { LevelParameters } from '../../lib/game/generated/levelCode'
import type { Found, NetEvent, NetPlayer, PlayerId, Provider, Said, TeamRecord } from '../../lib/game/network/wire'

export interface FileEntry {
  path: string
  size: number
}

export type SetDirResult = { ok: true; dir: string } | { ok: false; error: string }

export interface ArchiveEntry {
  name: string
  offset: number
  size: number
}

export interface Archive {
  kind: 'named' | 'raw'
  entries: ArchiveEntry[]
}

export type ListArchiveResult = { ok: true; archive: Archive } | { ok: false; error: string }

export interface ModelGroup {
  start: number
  count: number
  texture: number
}

export interface Model {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  boneIndices: Int16Array
  groups: ModelGroup[]
  triangleCount: number
  sourceTriangles: number
  sourceQuads: number
  vertexCount: number
}

export interface Texture {
  name: string
  width: number
  height: number
  rgba: Uint8Array
}

export interface Bone {
  parentIndex: number
  x: number
  y: number
  z: number
}

export type LoadModelResult =
  | { ok: true; model: Model; textures: Texture[]; skeleton: Bone[] }
  | { ok: false; error: string }

export type LoadModelsResult =
  | { ok: true; models: Model[]; textures: Texture[]; skeleton: Bone[] }
  | { ok: false; error: string }

export interface Sky {
  /** The mood's archive name: `sunny`, `coldsky`, … (lib/game/sky.ts). */
  name: string
  /** The hemisphere over the horizon, and its mirror below it. */
  above: Model
  below: Model
  /** The four quadrant skins, in the order a face's texture index counts. */
  textures: Texture[]
}

export type LoadSkyResult = { ok: true; sky: Sky } | { ok: false; error: string }

export interface Clip {
  name: string
  frameCount: number
  /** frameCount × 15 × 3 euler radians. */
  rotations: Float32Array
  /** frameCount × 3: the whole body's own offset per frame, model units — the
   * gait's BOB (lib/formats/mcap.ts). */
  roots: Float32Array
}

export type LoadClipsResult = { ok: true; clips: Clip[] } | { ok: false; error: string }

export interface TerrainTile {
  texture: number
  rotateFlip: number
  type: number
  slip: number
}

export interface TerrainBlock {
  x: number
  z: number
  heights: Int16Array
  /** Baked vertex brightness, 0..255 (255 unshaded). */
  shades: Uint8Array
  tiles: TerrainTile[]
}

export interface TerrainTexture {
  width: number
  height: number
  rgba: Uint8Array
  /** The raw CLUT and the index of every texel — a colour's top bit is what
   * says water (lib/game/watermask). */
  palette: Uint16Array
  indices: Uint8Array
}

export type LoadTerrainResult =
  | { ok: true; blocks: TerrainBlock[]; textures: TerrainTexture[] }
  | { ok: false; error: string }

export interface MapObject {
  name: string
  id: number
  type: number
  x: number
  /** Elevation, up-positive — like the PMG's heights, and the model's
   * ORIGIN rather than its feet (lib/formats/pog.ts). */
  y: number
  z: number
  yaw: number
  pitch: number
  roll: number
  /** Collision shape kind: 0 a box, 1 no collider (every bridge and step
   * piece) — see lib/formats/pog.ts. */
  shape: number
  box: { x: number; y: number; z: number }
  flags: number
  /** What the record hands over when collected — a weapon and a count, or
   * a health pack (weapon null). Null when it carries nothing, which is
   * what tells a crate to collect from a crate to walk round. */
  contents: { weapon: number | null; amount: number } | null
  fields: Int16Array
}

/** A map archive's texture as a prop wears it: the picture, and the CLUT and
 * every texel's palette index, which say whether the original counts it
 * see-through (lib/formats/tim.ts, `hasKeyColour`). */
export interface PropTexture extends Texture {
  palette: Uint16Array
  indices: Uint8Array
}

export interface MapProp {
  name: string
  model: Model
  /** The textures of the archive the model came out of — a face indexes its
   * own archive's `.mtd` (main/assets.ts, `LoadedProp`). */
  textures: PropTexture[]
  /** Records of this model that wear art of their own on one face group — the
   * proving ground's signposts, and nothing on a shipped map. */
  boards: SignBoard[]
}

/** One record's board: which face group it replaces, and with what. */
export interface SignBoard {
  id: MapObject['id']
  group: number
  art: Texture
}

export type LoadMapObjectsResult =
  | { ok: true; objects: MapObject[]; props: MapProp[] }
  | { ok: false; error: string }

/** The proving ground: a built map, in the shapes a shipped map's ground and
 * records come in (main/provingGround.ts). */
export type LoadProvingGroundResult =
  | {
      ok: true
      terrain: { blocks: TerrainBlock[]; textures: TerrainTexture[] }
      objects: { objects: MapObject[]; props: MapProp[] }
    }
  | { ok: false; error: string }

/** What a generated level is made from (main/generatedLevel.ts). */
export interface GeneratedLevelRequest {
  parameters: LevelParameters
  seed: number
  pigsOnField: number
}

/** A generated level: made by the engine, in the shapes a shipped map's ground
 * and records come in, and the generator's stream where the objects left it
 * (main/generatedLevel.ts). */
export type LoadGeneratedLevelResult =
  | {
      ok: true
      terrain: { blocks: TerrainBlock[]; textures: TerrainTexture[] }
      objects: { objects: MapObject[]; props: MapProp[] }
      generator: number
    }
  | { ok: false; error: string }

export interface SoundEntry {
  id: number
  path: string
  /** Base name, upper-cased: `FT_GRASS`. */
  name: string
}

export type LoadSoundBankResult =
  | { ok: true; bank: { name: string; entries: SoundEntry[] } }
  | { ok: false; error: string }

export type LoadSoundResult = { ok: true; data: Uint8Array } | { ok: false; error: string }

/** A save as it crosses the bridge: a name and its TEXT. Neither the main
 *  process nor the preload parses one — `lib/game/save.ts` does. */
export interface SaveFile {
  name: string
  text: string
}

export type ListSavesResult = { ok: true; saves: SaveFile[] } | { ok: false; error: string }

export type ReadSaveResult = { ok: true; text: string | null } | { ok: false; error: string }

export type WriteSaveResult = { ok: true } | { ok: false; error: string }

export interface Api {
  /** What the start-up launcher was started on (src/main/launcher.ts). */
  readonly launch: LaunchSettings
  getGameDir(): Promise<string | null>
  /** Whether this launch plays the cold start (src/main/ipc.ts). */
  coldStart(): Promise<boolean>
  selectGameDir(): Promise<string | null>
  setGameDir(dir: string): Promise<SetDirResult>
  listFiles(): Promise<FileEntry[]>
  listArchive(relPath: string): Promise<ListArchiveResult>
  /** One model's geometry and skeleton, dressed from its paired `.mtd`. `colours`
   * is the mission record's change a pig's art is drawn in, here and below
   * (lib/game/missionColours.ts); without it the file's colours. */
  loadModel(relPath: string, base: string, colours?: PaletteChange): Promise<LoadModelResult>
  /** Several models of one archive, in the order asked, and the textures all of
   * them wear, read once: the paired `.mtd`'s, or those of `skins`, another
   * archive with the same entry layout, which is how a nation's uniform is put
   * on (lib/game/nations.ts). */
  loadModels(
    relPath: string,
    bases: readonly string[],
    skins?: string,
    colours?: PaletteChange
  ): Promise<LoadModelsResult>
  /** The sky dome and one mood's skins — by mood, not by path. */
  loadSky(archive: string): Promise<LoadSkyResult>
  loadClips(relPath: string): Promise<LoadClipsResult>
  loadTerrain(relPath: string): Promise<LoadTerrainResult>
  loadMapObjects(relPath: string): Promise<LoadMapObjectsResult>
  loadProvingGround(): Promise<LoadProvingGroundResult>
  loadGeneratedLevel(request: GeneratedLevelRequest): Promise<LoadGeneratedLevelResult>
  loadSoundBank(relPath: string): Promise<LoadSoundBankResult>
  loadSound(relPath: string): Promise<LoadSoundResult>
  /** One film's bytes, by the name the exe opens it by: `fmv 03` is
   * `Language/Streams/FMV 03.bik` (ui/film.ts). */
  loadFilm(name: string): Promise<LoadSoundResult>
  /** The install's `binkw32.dll`, whose tables decode the films. */
  loadFilmPlayer(): Promise<LoadSoundResult>
  loadFrontendImages(entryNames: string[]): Promise<FrontendImagesResult>
  /** The debrief's loose BMPs out of Language/Tims/debrief, magenta punched. */
  loadDebriefImages(names: string[], blackKeyed?: string[]): Promise<FrontendImagesResult>
  /** Loose BMPs out of any Language/Tims folder — PigMap, Briefing, Papers,
   * or `''` for Language/Tims itself —
   * with only the `keyed` names magenta-punched (a full page is not), and the
   * `cornerKeyed` ones punched on their own top-left texel's colour. */
  loadLanguageImages(
    folder: string,
    names: string[],
    keyed: string[],
    cornerKeyed?: string[]
  ): Promise<FrontendImagesResult>
  loadFont(name: string): Promise<LoadFontResult>
  /** Every BMP in a MAD — the skill menu's frame and icons. */
  loadArchiveBmps(relPath: string): Promise<LoadTimsResult>
  loadGameText(which: string): Promise<LoadTextResult>
  /** One loose TIM of the ground's, whole, in the battle's colours:
   * `Language/Tims/Mine.tim`. */
  loadGroundTim(relPath: string, colours: PaletteChange): Promise<LoadTimResult>
  loadTims(relPath: string, colours?: PaletteChange): Promise<LoadTimsResult>
  /** Where the saves are kept — shown by the menu, and what a test asserts on. */
  savesDir(): Promise<string>
  listSaves(): Promise<ListSavesResult>
  readSave(name: string): Promise<ReadSaveResult>
  writeSave(name: string, text: string): Promise<WriteSaveResult>
  deleteSave(name: string): Promise<WriteSaveResult>
  /** One line into _tmp/telemetry.log — fire-and-forget (src/main/telemetry.ts). */
  logTelemetry(line: string): void
  /** Every failure the main process reports (src/main/failures.ts). */
  onFailure(handler: (report: FailureReport) => void): void
  /** One message to the AI's own process (src/main/brainHost.ts). It is a
   * `BrainRequest` (lib/game/brainPort.ts); the bridge carries it untyped
   * because a preload may not import the engine. */
  brainSend(message: unknown): void
  /** …and what comes back, a `BrainReply`. Returns the unsubscribe. */
  onBrainReply(handler: (message: unknown) => void): () => void
  /** The network object (src/main/net/network.ts). */
  net: NetApi
  quit(): Promise<void>
}

/** What the network object answers the page (lib/game/network/wire.ts). */
export interface NetState {
  held: boolean
  hosting: boolean
  ownId: PlayerId | null
  players: NetPlayer[]
}

export interface NetApi {
  connections(): Promise<Provider[]>
  connect(provider: Provider, address: string): Promise<void>
  search(): Promise<Found[]>
  host(): Promise<boolean>
  join(found: Found): Promise<boolean>
  leave(): Promise<void>
  state(): Promise<NetState>
  setSide(side: TeamRecord): Promise<void>
  say(said: Said): Promise<void>
  setOpen(open: boolean): Promise<void>
  onEvent(handler: (event: NetEvent) => void): void
}

/** One TIM out of an archive, ready to blit — its see-through texels already transparent. */
export interface TimImage {
  name: string
  width: number
  height: number
  rgba: Uint8Array
}

export type LoadTimsResult = { ok: true; images: TimImage[] } | { ok: false; error: string }

export type LoadTimResult = { ok: true; texture: TerrainTexture } | { ok: false; error: string }

export interface FrontendImage {
  name: string
  width: number
  height: number
  /** RGBA with the magenta key already transparent. */
  rgba: Uint8Array
}

export type FrontendImagesResult =
  | { ok: true; images: FrontendImage[] }
  | { ok: false; error: string }

export interface Glyph {
  x: number
  y: number
  width: number
  height: number
}

export interface GlyphTable {
  glyphs: Glyph[]
  origin: { x: number; y: number }
  height: number
  space: number
}

export interface LoadedFont {
  name: string
  atlas: { width: number; height: number; rgba: Uint8Array }
  table: GlyphTable
}

export type LoadFontResult = { ok: true; font: LoadedFont } | { ok: false; error: string }

export type LoadTextResult = { ok: true; strings: string[] } | { ok: false; error: string }

declare global {
  interface Window {
    api: Api
  }
}
