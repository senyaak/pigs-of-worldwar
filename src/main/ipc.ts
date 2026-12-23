// IPC surface of the main process. Handlers stay thin: path validation via
// gameDir.insideGameDir, loading via assets.ts, errors folded into
// { ok: false } results so the renderer shows them instead of dying.

import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import path from 'node:path'
import { promises as fs } from 'node:fs'

import { parseArchive } from '../lib/formats/mad'
import type { PaletteChange } from '../lib/formats/repaint'
import { getGameDir, insideGameDir, setGameDir, walkDir } from './gameDir'
import { launchSettings } from './launchFile'
import { deleteSave, listSaves, readSave, savesDir, writeSave } from './saves'
import { logTelemetry } from './telemetry'
import { BRAIN_SEND, sendToBrain } from './brainHost'
import {
  loadArchiveBmps,
  loadClips,
  loadFilm,
  loadFilmPlayer,
  loadFont,
  loadLanguageImages,
  loadFrontendImages,
  loadGameText,
  loadGroundTim,
  loadMapObjects,
  loadModel,
  loadModels,
  loadSky,
  loadSound,
  loadSoundBank,
  loadTerrain,
  loadTims
} from './assets'
import { loadProvingGround } from './provingGround'
import type { GeneratedLevelRequest } from './generatedLevel'
import { listenForFailures } from './failureDesk'
import { registerNetIpc } from './net/ipcNet'
import { runJob } from './worker/host'

function fail(context: string, error: unknown): { ok: false; error: string } {
  return { ok: false, error: `${context}: ${error instanceof Error ? error.message : String(error)}` }
}

export function registerIpc(): void {
  // One-way and unvalidated by design: a telemetry line is a string for a
  // human, and dropping a malformed one costs nothing (src/main/telemetry.ts).
  ipcMain.on('telemetry:log', (_event, line: unknown) => {
    if (typeof line === 'string' && line.length <= 512) logTelemetry(line)
  })

  // The page is ready for the main process's failure reports (main/failureDesk.ts).
  ipcMain.on('failure:listen', (event) => listenForFailures(event.sender))

  // The AI's own process (src/main/brainHost.ts). One way in both
  // directions: the seat asks and picks the answer up when it comes, so
  // neither side is ever waiting on a reply here.
  ipcMain.on(BRAIN_SEND, (event, message: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (window !== null) sendToBrain(window, message)
  })

  // The network object, a NETWORK game's transport (main/net/).
  registerNetIpc()

  ipcMain.handle('game:getDir', () => getGameDir())

  // Whether this launch plays the cold start (ui/coldStart.ts) and the title
  // screen after it (ui/titleScreen.ts). Always, but for POW_COLD_START=0:
  // the e2e suite sets it on every launch but the specs about the two, as
  // POW_MUTE silences a run (e2e/launch.ts).
  ipcMain.handle('app:coldStart', () => process.env['POW_COLD_START'] !== '0')

  // What the launcher was started on (./launchFile.ts), answered at once: the
  // preload hands the page a value, not a promise of one.
  ipcMain.on('launch:settings', (event) => {
    event.returnValue = launchSettings()
  })

  // The dialog below is a native picker no e2e test can drive — this is the
  // test-reachable way to set the folder (docs/testing.md).
  ipcMain.handle('game:setDir', (_event, dir: string) => setGameDir(dir))

  ipcMain.handle('game:selectDir', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      title: 'Select the Hogs of War installation folder',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const set = setGameDir(result.filePaths[0])
    if (!set.ok) {
      dialog.showErrorBox('Not a Hogs of War folder', set.error)
      return null
    }
    return set.dir
  })

  ipcMain.handle('game:listFiles', async () => {
    const gameDir = getGameDir()
    if (!gameDir) return []
    return walkDir(gameDir)
  })

  ipcMain.handle('archive:list', async (_event, relPath: string) => {
    try {
      const data = await fs.readFile(insideGameDir(relPath))
      return { ok: true, archive: parseArchive(data) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('model:load', async (_event, relPath: string, base: string, colours?: PaletteChange) => {
    try {
      return { ok: true, ...(await loadModel(insideGameDir(relPath), base, colours)) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('models:load', async (_event, relPath: string, bases: string[], skins?: string, colours?: PaletteChange) => {
    try {
      return {
        ok: true,
        ...(await loadModels(insideGameDir(relPath), bases, skins ? insideGameDir(skins) : undefined, colours))
      }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  // By MOOD, not by path: the archive name is checked against the exe's own
  // list in assets.ts, and the dome itself is always the same file.
  ipcMain.handle('sky:load', async (_event, archive: string) => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      return { ok: true, sky: await loadSky(gameDir, archive) }
    } catch (error) {
      return fail(archive, error)
    }
  })

  ipcMain.handle('frontend:images', async (_event, entryNames: string[]) => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      return { ok: true, images: await loadFrontendImages(gameDir, entryNames) }
    } catch (error) {
      return fail(entryNames.join(', '), error)
    }
  })

  ipcMain.handle('debrief:images', async (_event, names: string[], blackKeyed: string[] = []) => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      // The debrief's overlays are all colour-keyed, so every name punches —
      // on magenta, except the names the caller says sit on a BLACK field
      // (the class badges and pips, ui/debrief.ts).
      return {
        ok: true,
        images: await loadLanguageImages(gameDir, 'debrief', names, names, blackKeyed)
      }
    } catch (error) {
      return fail(names.join(', '), error)
    }
  })

  ipcMain.handle(
    'language:images',
    async (_event, folder: string, names: string[], keyed: string[], cornerKeyed: string[] = []) => {
      const gameDir = getGameDir()
      if (!gameDir) return { ok: false, error: 'Game folder is not set' }
      // Empty is `Language/Tims` itself (main/assets.ts, loadLanguageImages).
      if (!/^[a-z0-9]*$/i.test(folder)) return { ok: false, error: `Not a Tims folder: ${folder}` }
      try {
        return {
          ok: true,
          images: await loadLanguageImages(gameDir, folder, names, keyed, [], cornerKeyed)
        }
      } catch (error) {
        return fail(`${folder}: ${names.join(', ')}`, error)
      }
    }
  )

  ipcMain.handle('frontend:font', async (_event, name: string) => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      return { ok: true, font: await loadFont(gameDir, name) }
    } catch (error) {
      return fail(name, error)
    }
  })

  ipcMain.handle('tims:load', async (_event, relPath: string, colours?: PaletteChange) => {
    try {
      return { ok: true, images: await loadTims(insideGameDir(relPath), colours) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('groundTim:load', async (_event, relPath: string, colours: PaletteChange) => {
    try {
      return { ok: true, texture: await loadGroundTim(insideGameDir(relPath), colours) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('bmps:load', async (_event, relPath: string) => {
    try {
      return { ok: true, images: await loadArchiveBmps(insideGameDir(relPath)) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('text:load', async (_event, which: string) => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      return { ok: true, strings: await loadGameText(gameDir, which) }
    } catch (error) {
      return fail(which, error)
    }
  })

  ipcMain.handle('app:quit', () => app.quit())

  ipcMain.handle('terrain:load', async (_event, relPath: string) => {
    try {
      return { ok: true, ...(await loadTerrain(insideGameDir(relPath))) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('mapObjects:load', async (_event, relPath: string) => {
    try {
      return { ok: true, ...(await loadMapObjects(insideGameDir(relPath))) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  // The proving ground has no files of its own: it is built, and dressed out
  // of the install's archives (main/provingGround.ts).
  ipcMain.handle('provingGround:load', async () => {
    try {
      return { ok: true, ...(await loadProvingGround(insideGameDir)) }
    } catch (error) {
      return fail('proving ground', error)
    }
  })

  // A generated level has no files of its own either: the engine makes its
  // ground and objects from the set's .GEN and template POG, on the worker's
  // thread (main/generatedLevel.ts).
  ipcMain.handle('generatedLevel:load', async (_event, request: GeneratedLevelRequest) => {
    try {
      return { ok: true, ...(await runJob('generatedLevel', { maps: insideGameDir('Maps'), request })) }
    } catch (error) {
      return fail('generated level', error)
    }
  })

  ipcMain.handle('sound:bank', async (_event, relPath: string) => {
    try {
      return { ok: true, bank: await loadSoundBank(insideGameDir(relPath)) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  ipcMain.handle('sound:load', async (_event, relPath: string) => {
    try {
      return { ok: true, data: await loadSound(insideGameDir(relPath)) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  // A film by the name the exe opens it by, and the player whose tables
  // decode it (`lib/formats/bink.ts`): bytes both, decoded in the renderer.
  ipcMain.handle('film:load', async (_event, name: string) => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      return { ok: true, data: await loadFilm(gameDir, name) }
    } catch (error) {
      return fail(name, error)
    }
  })

  ipcMain.handle('film:player', async () => {
    const gameDir = getGameDir()
    if (!gameDir) return { ok: false, error: 'Game folder is not set' }
    try {
      return { ok: true, data: await loadFilmPlayer(gameDir) }
    } catch (error) {
      return fail('binkw32.dll', error)
    }
  })

  ipcMain.handle('clips:load', async (_event, relPath: string) => {
    try {
      return { ok: true, clips: await loadClips(path.dirname(insideGameDir(relPath))) }
    } catch (error) {
      return fail(relPath, error)
    }
  })

  // The saves. Text in, text out — the SHAPE is lib/game/save.ts and the main
  // process deliberately knows nothing about it, so a change to the save's
  // fields never reaches this file.
  ipcMain.handle('save:dir', () => savesDir())

  ipcMain.handle('save:list', async () => {
    try {
      return { ok: true, saves: await listSaves() }
    } catch (error) {
      return fail('saves', error)
    }
  })

  ipcMain.handle('save:read', async (_event, name: string) => {
    try {
      return { ok: true, text: await readSave(name) }
    } catch (error) {
      return fail(name, error)
    }
  })

  ipcMain.handle('save:write', async (_event, name: string, text: string) => {
    try {
      await writeSave(name, text)
      return { ok: true }
    } catch (error) {
      return fail(name, error)
    }
  })

  ipcMain.handle('save:delete', async (_event, name: string) => {
    try {
      await deleteSave(name)
      return { ok: true }
    } catch (error) {
      return fail(name, error)
    }
  })
}
