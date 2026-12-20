// THE START-UP LAUNCHER: the dialog every start of the game opens with, before
// its own window, the films and the menus (`[exe]` `library/display-mode.md`
// § The launcher, 0x481230 called from the host's start at 0x47F31D with no
// condition). Start goes on into the game; Quit, or closing the box, ends the
// app (0x4814AD, 0x481494, 0x4813F9).
//
// The page is src/renderer/launcher.html, its bridge src/preload/launcher.ts,
// what it offers and remembers lib/game/launchSettings.ts.

import { BrowserWindow, app, ipcMain, screen } from 'electron'
import type { Display } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'

import { exeBitmap } from '../lib/formats/exeBitmap'
import { PRIMARY_ADAPTOR } from '../lib/game/launchSettings'
import type { LaunchSettings, LauncherOffer } from '../lib/game/launchSettings'
import { reportFailure } from './failures'
import { GAME_EXE, getGameDir, insideGameDir } from './gameDir'
import { recallLaunch, rememberLaunch } from './launchFile'
import { PARKED } from './parked'

/** The box's inside, pixels: the template's 343 by 170 dialog units
 * (`LauncherBox`, `library/launcher-box.md`) at the 6 by 13 pixel letters of
 * its own font. */
const BOX = { width: 515, height: 276 }

/** The picture in the box, the exe's own bitmap resource. */
const PICTURE = 109

/** Every display, in the launcher's order: the primary one first, as
 * DirectDraw hands them over, then the others. */
function adaptors(): Display[] {
  const primary = screen.getPrimaryDisplay()
  return [primary, ...screen.getAllDisplays().filter((display) => display.id !== primary.id)]
}

/** The picture as a `data:` URL, or null where there is no game folder yet to
 * read it from: the box then stands without one. */
async function picture(): Promise<string | null> {
  if (getGameDir() === null) return null
  try {
    const bitmap = exeBitmap(await fs.readFile(insideGameDir(GAME_EXE)), PICTURE)
    if (bitmap !== null) return `data:image/bmp;base64,${Buffer.from(bitmap).toString('base64')}`
    console.warn(`${GAME_EXE} carries no picture ${PICTURE}: the launcher stands without one`)
  } catch (error) {
    reportFailure("reading the launcher's picture", error)
  }
  return null
}

/**
 * Put the launcher up and do as it is told. Start remembers what it was pressed
 * on and `open`s the game's window, on the display chosen or, for the primary
 * one, null; Quit ends the app. `POW_LAUNCHER=0` walks past the box on what the
 * file says, the way `POW_COLD_START=0` walks past the cold start: the e2e suite
 * sets it on every launch but the launcher's own specs.
 */
export async function runLauncher(open: (display: Display | null) => void): Promise<void> {
  const displays = adaptors()
  const go = ({ adaptor }: LaunchSettings): void => open(adaptor === 0 ? null : displays[adaptor])
  const settings = recallLaunch(displays.length)
  if (process.env['POW_LAUNCHER'] === '0') {
    go(settings)
    return
  }

  const offer: LauncherOffer = {
    adaptors: displays.map((display, index) => (index === 0 ? PRIMARY_ADAPTOR : display.label)),
    settings,
    picture: await picture()
  }
  const window = new BrowserWindow({
    ...BOX,
    useContentSize: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    center: true,
    title: 'Hogs Of War',
    webPreferences: { preload: path.join(__dirname, '../preload/launcher.js') }
  })
  window.removeMenu()
  window.once('ready-to-show', () => {
    if (process.env['POW_NO_FOCUS'] !== '1') {
      window.show()
      return
    }
    window.setPosition(...PARKED)
    window.showInactive()
  })

  ipcMain.handle('launcher:offer', () => offer)
  const answer = new Promise<LaunchSettings | null>((resolve) => {
    ipcMain.once('launcher:start', (_event, chosen: LaunchSettings) => resolve(chosen))
    ipcMain.once('launcher:quit', () => resolve(null))
    window.once('closed', () => resolve(null))
  })
  const dev = process.env['ELECTRON_RENDERER_URL']
  if (dev) await window.loadURL(`${dev}/launcher.html`)
  else await window.loadFile(path.join(__dirname, '../renderer/launcher.html'))

  const chosen = await answer
  ipcMain.removeHandler('launcher:offer')
  if (chosen === null) {
    app.quit()
    return
  }
  go(rememberLaunch(chosen, displays.length))
  // After the game's own is there: the app ends with its last window.
  window.destroy()
}
