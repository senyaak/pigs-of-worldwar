// Loading game assets off disk through the pure format readers in
// src/lib/formats/. Everything here takes absolute paths that were already
// validated by gameDir.insideGameDir.

import { promises as fs } from 'node:fs'
import path from 'node:path'

import { parseArchive } from '../lib/formats/mad'
import type { ArchiveEntry } from '../lib/formats/mad'
import { boneWorldOffsets, parseHir } from '../lib/formats/hir'
import type { Bone } from '../lib/formats/hir'
import { parseModel } from '../lib/formats/model'
import type { Model } from '../lib/formats/model'
import { parseTim } from '../lib/formats/tim'
import type { Tim } from '../lib/formats/tim'
import { parseMcapClip } from '../lib/formats/mcap'
import type { McapClip } from '../lib/formats/mcap'
import { decodeMgl } from '../lib/formats/mgl'
import { parseBmp } from '../lib/formats/bmp'
import { punchBlack, punchCorner, punchIndexZero, punchMagenta } from '../lib/formats/alpha'
import { parseTab } from '../lib/formats/tab'
import type { GlyphTable } from '../lib/formats/tab'
import { parseText } from '../lib/formats/text'
import { parsePmg } from '../lib/formats/pmg'
import type { TerrainBlock } from '../lib/formats/pmg'
import { swapModels } from '../lib/game/treeSwap'
import { SPAWNED_MODELS } from '../lib/game/ammo'
import { barrelModels } from '../lib/game/barrel'
import { parsePog } from '../lib/formats/pog'
import type { MapObject } from '../lib/formats/pog'
import { parsePtg } from '../lib/formats/ptg'
import { groundRepaint, modelRepaint } from '../lib/formats/repaint'
import type { PaletteChange, Repaint } from '../lib/formats/repaint'
import { parseSrl } from '../lib/formats/srl'
import type { SoundBank } from '../lib/formats/srl'
import { missionColoursFor } from '../lib/game/missionColours'
import { SKY_ARCHIVES } from '../lib/game/sky'
import { reportFailure } from './failures'

export interface LoadedModel {
  model: Model
  textures: (Tim & { name: string })[]
  /** The .HIR skeleton the model binds to, when one sits next to the archive. */
  skeleton: Bone[]
}

/** Several models of one archive, dressed in one archive of textures. */
export interface LoadedModels extends Omit<LoadedModel, 'model'> {
  /** In the order they were asked for. */
  models: Model[]
}

export interface NamedClip extends McapClip {
  name: string
}

/** The skeleton file sitting next to an archive (Chars/pig.HIR), if any. */
async function siblingSkeleton(dir: string): Promise<Bone[]> {
  const siblings = await fs.readdir(dir)
  const hirName = siblings.find((name) => name.toLowerCase().endsWith('.hir'))
  if (!hirName) return []
  return parseHir(await fs.readFile(path.join(dir, hirName)))
}

const modelRepaintOf = (colours: PaletteChange | undefined): Repaint | undefined =>
  colours === undefined ? undefined : modelRepaint(colours)

/**
 * Every TIM of one archive, IN ENTRY ORDER — an undecodable one becomes a 1×1
 * placeholder rather than being dropped, because a face's texture index is a
 * position in this list and a hole would shift everything after it.
 *
 * `colours` is the mission record's change, for an archive the drawing library
 * is handed the record with (lib/game/missionColours.ts); without it the file's.
 */
async function texturesOf(mtdPath: string, colours?: PaletteChange): Promise<(Tim & { name: string })[]> {
  const mtdData = await fs.readFile(mtdPath)
  const repaint = modelRepaintOf(colours)
  return parseArchive(mtdData).entries.map((entry) => {
    try {
      return { name: entry.name, ...parseTim(mtdData.subarray(entry.offset, entry.offset + entry.size), repaint) }
    } catch (error) {
      reportFailure(`decoding the texture ${entry.name} of ${path.basename(mtdPath)}`, error)
      return {
        name: entry.name,
        width: 1,
        height: 1,
        rgba: new Uint8Array([255, 0, 255, 255]),
        palette: new Uint16Array(),
        indices: new Uint8Array(1)
      }
    }
  })
}

/** The paired texture archive: same base name, .mtd extension. */
async function pairedTextures(full: string, colours?: PaletteChange): Promise<(Tim & { name: string })[]> {
  const dir = path.dirname(full)
  const stem = path.basename(full).replace(/\.mad$/i, '')
  const siblings = await fs.readdir(dir)
  const mtdName = siblings.find((name) => name.toLowerCase() === `${stem.toLowerCase()}.mtd`)
  if (!mtdName) return []
  return texturesOf(path.join(dir, mtdName), colours)
}

/** A model out of a .mad archive: geometry, textures, skeleton. */
export async function loadModel(full: string, base: string, colours?: PaletteChange): Promise<LoadedModel> {
  const { models, textures, skeleton } = await loadModels(full, [base], undefined, colours)
  return { model: models[0], textures, skeleton }
}

/**
 * Models out of one .mad archive, all dressed in the one archive of textures,
 * which is decoded ONCE for the lot: the decoding holds the main process
 * (docs/facts/loading-page.md § What a load costs).
 *
 * `skins` names a DIFFERENT texture archive to dress them in — one of the six
 * nation `.MTD`s, which hold the same 120 entries under the same names as
 * `british.mtd` (lib/game/nations.ts). It goes through the same padding decode
 * as the paired one, so the face indices line up whichever archive is used.
 *
 * `colours` is what the pigs' archives are drawn in: a skin, a hat and a weapon
 * are loaded with a mission record (0x4861DC, 0x48628A, 0x486273).
 */
export async function loadModels(
  full: string,
  bases: readonly string[],
  skins?: string,
  colours?: PaletteChange
): Promise<LoadedModels> {
  const data = await fs.readFile(full)
  const { entries } = parseArchive(data)
  const slice = (base: string, ext: string): Uint8Array => {
    const wanted = `${base}${ext}`.toLowerCase()
    const entry: ArchiveEntry | undefined = entries.find((e) => e.name.toLowerCase() === wanted)
    if (!entry) throw new Error(`no ${base}${ext} in ${path.basename(full)}`)
    return data.subarray(entry.offset, entry.offset + entry.size)
  }

  // Vertices are bone-local; without the skeleton's accumulated offsets every
  // body part piles up around the origin (docs/formats.md).
  const skeleton = await siblingSkeleton(path.dirname(full))
  const boneOffsets = skeleton.length > 0 ? boneWorldOffsets(skeleton) : undefined

  return {
    models: bases.map((base) => parseModel(slice(base, '.VTX'), slice(base, '.NO2'), slice(base, '.FAC'), boneOffsets)),
    textures: await (skins ? texturesOf(skins, colours) : pairedTextures(full, colours)),
    skeleton
  }
}

export interface LoadedSky {
  /** The archive the map's mood picked: `sunny`, `coldsky`, `night1`, … */
  name: string
  /** The hemisphere OVER the horizon (`skydome`) and its mirror below it
   * (`skydomeu`). The original builds an object from each and draws both. */
  above: Model
  below: Model
  /** The four 250×250 quadrant skins in archive order, which is the order a
   * face's texture index counts in. */
  textures: TimImage[]
}

/** The dome's geometry — one archive for every mood, which only skins it. */
const SKY_DOME = 'Chars/SKYDOME.MAD'

/** A file in `dir` matched without regard to case: the install spells its
 * archives `british.mad` and `SKYDOME.MAD` alike. */
async function siblingNamed(dir: string, file: string): Promise<string> {
  const siblings = await fs.readdir(dir)
  const found = siblings.find((name) => name.toLowerCase() === file.toLowerCase())
  if (!found) throw new Error(`no ${file} in ${path.basename(dir)}`)
  return path.join(dir, found)
}

/**
 * The sky: `Chars/SKYDOME.MAD`'s two hemispheres and the four TIMs of
 * `Chars/<mood>.MAD` that skin them (lib/game/sky.ts).
 *
 * `loadModel` will not do for this. It pairs textures by the archive's OWN
 * name — which would be `SKYDOME.MTD`, the `range1..4` mountains rather than
 * the mood's sky — and it applies `pig.HIR`'s bone offsets, because the
 * skeleton sits next to it in `Chars/`. The dome's vertices are absolute and
 * every one of them carries bone 0, so those offsets would shift the whole
 * sky by the pig's root.
 *
 * `archive` is checked against the exe's own list rather than trusted: it
 * ends up in a path.
 */
export async function loadSky(gameDir: string, archive: string): Promise<LoadedSky> {
  if (!(SKY_ARCHIVES as readonly string[]).includes(archive)) {
    throw new Error(`no such sky: ${archive}`)
  }
  const domeData = await fs.readFile(path.join(gameDir, ...SKY_DOME.split('/')))
  const { entries } = parseArchive(domeData)
  const model = (base: string): Model => {
    const slice = (ext: string): Uint8Array => {
      const wanted = `${base}.${ext}`.toLowerCase()
      const entry = entries.find((one) => one.name.toLowerCase() === wanted)
      if (!entry) throw new Error(`no ${wanted} in ${SKY_DOME}`)
      return domeData.subarray(entry.offset, entry.offset + entry.size)
    }
    // No bone offsets, on purpose — see above.
    return parseModel(slice('vtx'), slice('no2'), slice('fac'))
  }

  const skinPath = await siblingNamed(path.join(gameDir, 'Chars'), `${archive}.mad`)
  const skinData = await fs.readFile(skinPath)
  const textures = parseArchive(skinData).entries.map((entry) => {
    const tim = parseTim(skinData.subarray(entry.offset, entry.offset + entry.size))
    return {
      name: entry.name.replace(/\.tim$/i, '').toLowerCase(),
      width: tim.width,
      height: tim.height,
      rgba: tim.rgba
    }
  })

  return { name: archive, above: model('skydome'), below: model('skydomeu'), textures }
}

export interface FrontendImage {
  /** The name the image was asked for by. */
  name: string
  width: number
  height: number
  /** RGBA with the magenta key already punched to transparent. */
  rgba: Uint8Array
}

/**
 * Frontend images out of FEBmps/FEBMP.MAD, by entry name (MGL → BMP), with
 * the sprite key punched. The whole screen's art comes out of one read of
 * the archive, so ask for every sprite at once.
 *
 * A name matches with or without its extension: the archive spells some
 * entries `.mgl` and a handful `.mgl1`, and three stems, `lit1..lit3`, name an
 * entry of each, which only the whole name tells apart.
 */
export async function loadFrontendImages(
  gameDir: string,
  entryNames: string[]
): Promise<FrontendImage[]> {
  const madPath = path.join(gameDir, 'FEBmps', 'FEBMP.MAD')
  const data = await fs.readFile(madPath)
  const stem = (name: string): string => name.replace(/\.mgl1?$/i, '').toLowerCase()
  const { entries } = parseArchive(data)
  const byName = new Map(entries.map((entry) => [stem(entry.name), entry]))
  // A whole name picks between two entries of one stem: `lit1.mgl1` is another
  // picture than `lit1.mgl`.
  for (const entry of entries) byName.set(entry.name.toLowerCase(), entry)
  return entryNames.map((wanted) => {
    const entry = byName.get(wanted.toLowerCase())
    if (!entry) throw new Error(`no ${wanted} in FEBMP.MAD`)
    const bmp = parseBmp(decodeMgl(data.subarray(entry.offset, entry.offset + entry.size)))
    return { name: wanted, width: bmp.width, height: bmp.height, rgba: punchMagenta(bmp) }
  })
}

/**
 * Loose BMPs out of one `Language/Tims/<folder>` — the art the game does not
 * archive: `debrief` (the end-of-mission page), `PigMap` (the world map),
 * `Briefing` (the mission pages and the loadbar) — or, for the folder `''`,
 * `Language/Tims` itself (`loadmult`). `keyed` names get the
 * magenta key punched — the debrief's overlays and the briefing's pasted-in
 * enemy portrait are colour-keyed blits in the exe; a full-page photograph
 * is not, and punching it would eat any magenta in the picture.
 *
 * Folder and files are matched case-insensitively: the install spells
 * `Facepc1.bmp` beside `facepcw1.bmp`, and `PigMap` beside `debrief`.
 */
export async function loadLanguageImages(
  gameDir: string,
  folder: string,
  names: string[],
  keyed: string[] = [],
  /** Names keyed on BLACK instead — the debrief's class badges and pips ship
   * as loose BMPs whose background is pure black, not magenta (their FEBMP
   * twins are magenta-keyed and carry not one pure-black texel, so the black
   * here is all field and no art). Punched with the same test the skill
   * icons take (lib/formats/alpha.ts, punchBlack). */
  blackKeyed: string[] = [],
  /** Names keyed on their own TOP-LEFT texel's colour — the exe's keyed
   * loose-BMP load, which reads the key back off the surface (0x44D9C0 →
   * 0x44B170 with -1; lib/formats/alpha.ts, punchCorner): the newspaper's
   * story and photo, which ship on a red field. */
  cornerKeyed: string[] = []
): Promise<FrontendImage[]> {
  const tims = path.join(gameDir, 'Language', 'Tims')
  const folders = await fs.readdir(tims)
  // The empty folder is `Language/Tims` itself, where the multi-player
  // loading page `loadmult.bmp` lies loose (lib/game/loadPage.ts).
  const found = folder === '' ? '' : folders.find((one) => one.toLowerCase() === folder.toLowerCase())
  if (found === undefined) throw new Error(`no ${folder} in Language/Tims`)
  const dir = path.join(tims, found)
  const siblings = await fs.readdir(dir)
  const byName = new Map(siblings.map((file) => [file.toLowerCase(), file]))
  const punched = new Set(keyed.map((name) => name.toLowerCase()))
  const blacked = new Set(blackKeyed.map((name) => name.toLowerCase()))
  const cornered = new Set(cornerKeyed.map((name) => name.toLowerCase()))
  return Promise.all(
    names.map(async (wanted) => {
      const file = byName.get(`${wanted.toLowerCase()}.bmp`)
      if (!file) throw new Error(`no ${wanted}.bmp in Language/Tims/${found}`)
      const bmp = parseBmp(await fs.readFile(path.join(dir, file)))
      const name = wanted.toLowerCase()
      const rgba = cornered.has(name)
        ? punchCorner(bmp)
        : blacked.has(name)
          ? punchBlack(bmp)
          : punched.has(name)
            ? punchMagenta(bmp)
            : bmp.rgba
      return { name: wanted.toLowerCase(), width: bmp.width, height: bmp.height, rgba }
    })
  )
}

export interface LoadedFont {
  name: string
  atlas: { width: number; height: number; rgba: Uint8Array }
  table: GlyphTable
}

/**
 * A frontend font: `FEText/<name>.BMP` and its `.TAB`, which is the pair the
 * PC build itself loads (the sibling `.tim`s are the PSX's). The atlas comes
 * back with palette entry 0 transparent.
 *
 * The directory is searched case-insensitively — the install spells the same
 * font `CHARS2.tab` and `Chars2.bmp`.
 */
export async function loadFont(gameDir: string, name: string): Promise<LoadedFont> {
  const dir = path.join(gameDir, 'FEText')
  const siblings = await fs.readdir(dir)
  const find = (file: string): string => {
    const found = siblings.find((sibling) => sibling.toLowerCase() === file.toLowerCase())
    if (!found) throw new Error(`no ${file} in FEText`)
    return path.join(dir, found)
  }
  // The light and dark variants have no table of their own — they are the
  // same glyphs in another shade, so they borrow CHARS2's.
  const tableName = /^chars2[ld]$/i.test(name) ? 'CHARS2' : name
  const bmp = parseBmp(await fs.readFile(find(`${name}.bmp`)))
  const table = parseTab(await fs.readFile(find(`${tableName}.tab`)))
  return {
    name,
    atlas: { width: bmp.width, height: bmp.height, rgba: punchIndexZero(bmp) },
    table
  }
}

export interface TimImage {
  /** The archive entry name, lower-cased and without its `.tim`. */
  name: string
  width: number
  height: number
  /** RGBA; what a TIM shows nothing of is already transparent (lib/formats/tim.ts). */
  rgba: Uint8Array
}

/** One loose TIM of the GROUND's, whole: `Mine.tim` and the ripple `wat02.tim`
 * go through the same routine as the map's own ground textures (dll 0x100076E0;
 * exe 0x4A5620, 0x4A545C), so `colours`, the battle's, change them all over. */
export async function loadGroundTim(full: string, colours: PaletteChange): Promise<Tim> {
  return parseTim(await fs.readFile(full), groundRepaint(colours))
}

/**
 * Every TIM in one archive — `Language/Tims/dashtims.mad` is the battle's
 * dashboard, `TBOXTIMS.MAD` the message box. One read for the lot.
 *
 * An entry that will not parse is dropped with a note rather than taking the
 * archive down: the caller asks for pieces by name and says what it needs.
 *
 * `colours` is for the pigs' own archives, their faces and skins; the
 * dashboard's, the effects' and the weather's take none.
 */
export async function loadTims(full: string, colours?: PaletteChange): Promise<TimImage[]> {
  const data = await fs.readFile(full)
  const repaint = modelRepaintOf(colours)
  const images: TimImage[] = []
  for (const entry of parseArchive(data).entries) {
    try {
      const tim = parseTim(data.subarray(entry.offset, entry.offset + entry.size), repaint)
      // Whole, ALIGNMENT PADDING included. A TIM stores its width in 16-bit
      // units, and the PC exe draws a sprite at that padded width: the 2D
      // record's −1 size is a sentinel the library swaps for the page-fitted
      // TIM's own size and UVs (exe 0x483B83, dll 0x1000F1DA, 0x10012737;
      // `library/notes.md`). So the filler column four world-map masks and
      // the ten clock digits ship with is drawn, as it is there.
      images.push({
        name: entry.name.replace(/\.tim$/i, '').toLowerCase(),
        width: tim.width,
        height: tim.height,
        rgba: tim.rgba
      })
    } catch (error) {
      reportFailure(`decoding the image ${entry.name} of ${path.basename(full)}`, error)
    }
  }
  return images
}

/**
 * Every BMP in one archive — `Language/Tims/MENUTIMS.MAD` is the skill menu:
 * `menu.bmp`, a frame the exe loads and never draws (0x4576DE,
 * `skills/menu-draw.md`; the frame it draws is FACETIMS's), plus one 56×34
 * icon per skill, named after the skill rather than numbered (TROTTER, KNIFE,
 * BAYONET, … in the skill list's own order), and
 * `SELECT.BMP`, the 86×52 highlight that sits over the chosen one.
 *
 * Same archive shape as the TIMs next door, different pictures inside, so
 * the transparency has to be punched here — and the two halves key on
 * DIFFERENT colours. The frame's see-through is magenta and its black is the
 * widget's own inside, which must stay; the icons and the highlight sit on
 * black fields that have to go (lib/formats/alpha.ts).
 */
export async function loadArchiveBmps(full: string): Promise<TimImage[]> {
  const data = await fs.readFile(full)
  const images: TimImage[] = []
  for (const entry of parseArchive(data).entries) {
    try {
      const bmp = parseBmp(data.subarray(entry.offset, entry.offset + entry.size))
      const name = entry.name.replace(/\.bmp$/i, '').toLowerCase()
      images.push({
        name,
        width: bmp.width,
        height: bmp.height,
        rgba: name === 'menu' ? punchMagenta(bmp) : punchBlack(bmp)
      })
    } catch (error) {
      reportFailure(`decoding the image ${entry.name} of ${path.basename(full)}`, error)
    }
  }
  return images
}

/** The game's strings: `fetext` for the frontend, `gtext` for the battle. */
export async function loadGameText(gameDir: string, which: string): Promise<string[]> {
  const dir = path.join(gameDir, 'Language', 'Text')
  const siblings = await fs.readdir(dir)
  const find = (ext: string): string => {
    const wanted = `${which}.${ext}`.toLowerCase()
    const found = siblings.find((file) => file.toLowerCase() === wanted)
    if (!found) throw new Error(`no ${which}.${ext} in Language/Text`)
    return path.join(dir, found)
  }
  return parseText(await fs.readFile(find('bin')), await fs.readFile(find('ofs')))
}

export interface LoadedTerrain {
  blocks: TerrainBlock[]
  textures: Tim[]
}

/** A map's ground: the .PMG mesh plus the sibling .PTG textures, in the colours
 * the map's own record gives them (lib/game/missionColours.ts). */
export async function loadTerrain(full: string): Promise<LoadedTerrain> {
  const blocks = parsePmg(await fs.readFile(full))
  const dir = path.dirname(full)
  const stem = path.basename(full).replace(/\.pmg$/i, '')
  const siblings = await fs.readdir(dir)
  const ptgName = siblings.find((name) => name.toLowerCase() === `${stem.toLowerCase()}.ptg`)
  const repaint = groundRepaint(missionColoursFor(stem))
  const textures = ptgName ? parsePtg(await fs.readFile(path.join(dir, ptgName)), repaint) : []
  return { blocks, textures }
}

/** A sound bank (`Audio/sfxday.srl`, `FESounds/Fesounds.srl`). */
export async function loadSoundBank(full: string): Promise<SoundBank> {
  return parseSrl(await fs.readFile(full))
}

/**
 * One sound file, as bytes for the renderer to decode.
 *
 * Everything the game ships is plain RIFF — 16-bit PCM mono at 22050 for
 * the effects and speech, Ogg Vorbis for the music — so nothing here needs
 * a decoder of our own; Chromium has both.
 */
export async function loadSound(full: string): Promise<Uint8Array> {
  return fs.readFile(full)
}

/** The one file of `dir` named `wanted`, matched case-insensitively. */
export async function fileIn(dir: string, wanted: string): Promise<string> {
  const found = (await fs.readdir(dir)).find((file) => file.toLowerCase() === wanted.toLowerCase())
  if (!found) throw new Error(`no ${wanted} in ${dir}`)
  return path.join(dir, found)
}

/**
 * One film's bytes, by the name the exe opens it by —
 * `language\streams\<name>.bik` (`pigmap/films.md` § The player). The
 * install spells the folder `Language/Streams` and the files `FMV 03.bik`,
 * so both are matched case-insensitively. Decoding is the renderer's
 * (`lib/formats/bink.ts`), like every other sound's.
 */
export async function loadFilm(gameDir: string, name: string): Promise<Uint8Array> {
  const language = await fileIn(gameDir, 'Language')
  const streams = await fileIn(language, 'Streams')
  return fs.readFile(await fileIn(streams, `${name}.bik`))
}

/** The install's own film player, `binkw32.dll`, whose tables the decoder
 * reads (`lib/formats/bink/tables.ts`). */
export async function loadFilmPlayer(gameDir: string): Promise<Uint8Array> {
  return fs.readFile(await fileIn(gameDir, 'binkw32.dll'))
}

export interface LoadedProp {
  /** The POG name this geometry answers to. */
  name: string
  model: Model
  /**
   * The texture archive of the .MAD the model came out of. A face group
   * indexes its OWN archive's `.mtd`, so a model keeps the list it was read
   * with — every prop of a shipped map shares one, and a map built out of
   * several archives (the proving ground, main/provingGround.ts) does not.
   */
  textures: (Tim & { name: string })[]
  /** Records of this model that wear art of their own on one face group. Only
   * the proving ground's signposts do (main/provingGround.ts). */
  boards: SignBoard[]
}

/** One record's board: which face group it replaces, and with what. */
export interface SignBoard {
  id: MapObject['id']
  group: number
  art: TimImage
}

export interface LoadedMapObjects {
  objects: MapObject[]
  /** One entry per distinct POG name the map's .MAD actually carries. The
   * `*_ME` spawn markers have no geometry there and so are absent — the
   * caller matches by name and skips what it cannot draw. */
  props: LoadedProp[]
}

/**
 * The named models out of one map archive, each dressed in that archive's
 * paired textures — parsed ONCE and shared by every model, rather than per
 * model as `loadModel` would. A name the archive does not carry is skipped.
 * `colours` is the change of the map they stand on, which is not always the one
 * the archive is named after (main/provingGround.ts).
 *
 * No skeleton is passed on purpose. Maps ship no .HIR, and prop vertices are
 * already absolute; their VTX bone field carries something else (it runs
 * 0..14 on static crates and trees alike) and adding offsets for it would
 * scatter them.
 */
export async function loadProps(
  madPath: string,
  names: Iterable<string>,
  colours: PaletteChange
): Promise<LoadedProp[]> {
  const data = await fs.readFile(madPath)
  const { entries } = parseArchive(data)
  const byName = new Map(entries.map((entry) => [entry.name.toLowerCase(), entry]))
  const bytes = (name: string): Uint8Array | null => {
    const entry = byName.get(name.toLowerCase())
    return entry ? data.subarray(entry.offset, entry.offset + entry.size) : null
  }
  const textures = await pairedTextures(madPath, colours)
  const props: LoadedProp[] = []
  for (const name of new Set(names)) {
    const vtx = bytes(`${name}.VTX`)
    const no2 = bytes(`${name}.NO2`)
    const fac = bytes(`${name}.FAC`)
    if (!vtx || !no2 || !fac) continue
    props.push({ name, model: parseModel(vtx, no2, fac), textures, boards: [] })
  }
  return props
}

/**
 * A map's placed objects: the .POG list and the geometry each record names out
 * of the sibling .MAD, with the map's own textures in the colours the map's own
 * record gives them (lib/game/missionColours.ts; `MAPS\%s.MTD`, 0x48540A).
 */
export async function loadMapObjects(full: string): Promise<LoadedMapObjects> {
  const objects = parsePog(await fs.readFile(full))
  const dir = path.dirname(full)
  const stem = path.basename(full).replace(/\.pog$/i, '')
  const siblings = await fs.readdir(dir)
  const madName = siblings.find((name) => name.toLowerCase() === `${stem.toLowerCase()}.mad`)
  if (!madName) return { objects, props: [] }
  // Every model a RECORD names, plus the handful the ENGINE spawns and no record
  // places — a mine on the ground is `WE_APMIN` out of this same archive and
  // nothing in the .POG mentions it (lib/game/ammo.ts) — and the BARREL each
  // carrier hangs on itself, which its constructor builds and no record names
  // either (lib/game/barrel.ts). And what the Detail Level may swap a bush or a
  // tree for, whichever it is (lib/game/treeSwap.ts): the battle picks.
  const placed = objects.map((object) => object.name)
  const names = [...placed, ...swapModels(placed), ...SPAWNED_MODELS, ...barrelModels(placed)]
  return { objects, props: await loadProps(path.join(dir, madName), names, missionColoursFor(stem)) }
}

/**
 * Motion-capture clips from the mcap.mad sitting next to an archive
 * (Chars/mcap.mad — the game's one raw archive). Empty when there is none.
 */
export async function loadClips(dirOfArchive: string): Promise<NamedClip[]> {
  const siblings = await fs.readdir(dirOfArchive)
  const mcapName = siblings.find((name) => name.toLowerCase() === 'mcap.mad')
  if (!mcapName) return []
  const data = await fs.readFile(path.join(dirOfArchive, mcapName))
  return parseArchive(data).entries.map((entry) => ({
    name: entry.name,
    ...parseMcapClip(data.subarray(entry.offset, entry.offset + entry.size))
  }))
}
