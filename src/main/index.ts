// App lifecycle only — game location logic lives in gameDir.ts, the IPC
// surface in ipc.ts, asset loading in assets.ts.

import { app, BrowserWindow, Menu } from 'electron'
import type { Display } from 'electron'
import path from 'node:path'

import { resolveGameDir } from './gameDir'
import { registerIpc } from './ipc'
import { runLauncher } from './launcher'
import { PARKED } from './parked'
import { watchRenderer, watchdogWanted } from './watchdog'
import { stopBrain } from './brainHost'
import { watchFailures } from './failureDesk'

/**
 * Electron's own menu, minus ONE accelerator: **F11**.
 *
 * The default menu binds it to Toggle Full Screen, and a menu accelerator is
 * dispatched over the page's head — `preventDefault` in a keydown handler does
 * not stop it (that is what `before-input-event` exists for). F11 is a key
 * CONTROLLER SETUP can bind (input/scanCodes.ts), so it has to reach the game,
 * and the window is borderless fullscreen to begin with. Everything else the
 * default menu carries stays, Ctrl+Shift+I among it: measured by reading
 * `Menu.getApplicationMenu()` out of a launched build rather than assumed.
 */
function useMenuWithoutF11(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'fileMenu' },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' }
        ]
      },
      { role: 'windowMenu' }
    ])
  )
}

/** The game's own window, on the display the launcher's Display Adaptor names —
 * or, for the primary one, wherever the platform puts it: null. */
function createWindow(display: Display | null): void {
  // The game runs borderless fullscreen. --windowed (or POW_WINDOWED=1, for
  // launchers that swallow argv — electron-vite preview does) keeps a desktop
  // window; dev (HMR) defaults to windowed too, --fullscreen overrides. The
  // e2e suite passes --windowed so a run does not take over the screen
  // (docs/testing.md).
  const windowed =
    !process.argv.includes('--fullscreen') &&
    (process.argv.includes('--windowed') ||
      process.env['POW_WINDOWED'] === '1' ||
      Boolean(process.env['ELECTRON_RENDERER_URL']))

  // POW_NO_FOCUS: come up out of the way entirely. The e2e suite sets it,
  // because a run launches the app repeatedly and every launch used to take
  // the foreground — over a fullscreen game, in the worst case, which no
  // amount of not-focusing fixes on its own. So the window is shown
  // INACTIVE and parked off the desktop: it still exists and still draws,
  // it is simply nowhere anyone is looking.
  //
  // It still draws: background throttling is off for every window, below.
  const noFocus = process.env['POW_NO_FOCUS'] === '1'
  const window = new BrowserWindow({
    ...(display === null ? {} : { x: display.workArea.x, y: display.workArea.y }),
    ...(windowed ? { width: 1100, height: 750 } : { fullscreen: true, frame: false }),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      // THE GAME RUNS ON BEHIND THE DESKTOP. On alt-tab the original's battle
      // does not stop: it steps, draws, counts the turn clock and plays the
      // computer's turns (`library/window-focus.md`; the minimise's byte,
      // 0x47EA4D, is read by the battle only in a mode it never enters,
      // 0x47F9F1). Chromium throttles a window it believes nobody can see —
      // no frames, timers slowed to a second — which would stop the battle
      // the exe keeps running. So the throttle is off, always; the sound's
      // half is audio/focus.ts.
      backgroundThrottling: false
    }
  })

  // POW_MUTE / --mute: no sound at all. The e2e suite sets it, because a
  // full phase is a couple of minutes of gunfire and squealing coming out of
  // the machine while nobody is listening. One line here beats a flag
  // threaded through to every bank: Electron mutes the whole window.
  if (process.argv.includes('--mute') || process.env['POW_MUTE'] === '1') {
    window.webContents.setAudioMuted(true)
  }

  // The renderer's thread is watched from here, because a thread inside a
  // synchronous loop cannot report on itself (src/main/watchdog.ts).
  if (watchdogWanted()) watchRenderer(window)

  window.on('ready-to-show', () => {
    if (!noFocus) {
      window.show()
      return
    }
    // A fullscreen window cannot be moved off the display it fills — the one
    // spec that checks the real fullscreen launch is the one launch that
    // still shows up, and being about fullscreen, it has to.
    if (windowed) window.setPosition(...PARKED)
    window.showInactive()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

watchFailures()

void app.whenReady().then(() => {
  resolveGameDir()
  registerIpc()
  useMenuWithoutF11()
  void runLauncher(createWindow)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void runLauncher(createWindow)
  })
})

app.on('window-all-closed', () => {
  // The AI's process outlives no window: it is forked for a battle and there
  // is nobody left to ask it anything (src/main/brainHost.ts).
  stopBrain()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', stopBrain)
