import { contextBridge, ipcRenderer } from 'electron'

import type { PaletteChange } from '../lib/formats/repaint'

// The watchdog's heartbeat (src/main/watchdog.ts). It is answered HERE, on
// the page's own thread, so a page stuck in a loop cannot answer — which is
// the whole measurement.
ipcRenderer.on('watchdog:ping', () => {
  ipcRenderer.send('watchdog:pong')
})

contextBridge.exposeInMainWorld('api', {
  launch: ipcRenderer.sendSync('launch:settings') as unknown,
  getGameDir: (): Promise<string | null> => ipcRenderer.invoke('game:getDir'),
  coldStart: (): Promise<boolean> => ipcRenderer.invoke('app:coldStart'),
  selectGameDir: (): Promise<string | null> => ipcRenderer.invoke('game:selectDir'),
  setGameDir: (
    dir: string
  ): Promise<{ ok: true; dir: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('game:setDir', dir),
  listFiles: (): Promise<{ path: string; size: number }[]> =>
    ipcRenderer.invoke('game:listFiles'),
  listArchive: (relPath: string): Promise<unknown> =>
    ipcRenderer.invoke('archive:list', relPath),
  loadModel: (relPath: string, base: string, colours?: PaletteChange): Promise<unknown> =>
    ipcRenderer.invoke('model:load', relPath, base, colours),
  loadModels: (
    relPath: string,
    bases: readonly string[],
    skins?: string,
    colours?: PaletteChange
  ): Promise<unknown> => ipcRenderer.invoke('models:load', relPath, bases, skins, colours),
  loadSky: (archive: string): Promise<unknown> => ipcRenderer.invoke('sky:load', archive),
  loadClips: (relPath: string): Promise<unknown> =>
    ipcRenderer.invoke('clips:load', relPath),
  loadTerrain: (relPath: string): Promise<unknown> =>
    ipcRenderer.invoke('terrain:load', relPath),
  loadMapObjects: (relPath: string): Promise<unknown> =>
    ipcRenderer.invoke('mapObjects:load', relPath),
  loadProvingGround: (): Promise<unknown> => ipcRenderer.invoke('provingGround:load'),
  loadGeneratedLevel: (request: unknown): Promise<unknown> => ipcRenderer.invoke('generatedLevel:load', request),
  loadSoundBank: (relPath: string): Promise<unknown> =>
    ipcRenderer.invoke('sound:bank', relPath),
  loadSound: (relPath: string): Promise<unknown> => ipcRenderer.invoke('sound:load', relPath),
  loadFilm: (name: string): Promise<unknown> => ipcRenderer.invoke('film:load', name),
  loadFilmPlayer: (): Promise<unknown> => ipcRenderer.invoke('film:player'),
  loadFrontendImages: (entryNames: string[]): Promise<unknown> =>
    ipcRenderer.invoke('frontend:images', entryNames),
  loadDebriefImages: (names: string[], blackKeyed: string[] = []): Promise<unknown> =>
    ipcRenderer.invoke('debrief:images', names, blackKeyed),
  loadLanguageImages: (
    folder: string,
    names: string[],
    keyed: string[],
    cornerKeyed: string[] = []
  ): Promise<unknown> => ipcRenderer.invoke('language:images', folder, names, keyed, cornerKeyed),
  loadFont: (name: string): Promise<unknown> => ipcRenderer.invoke('frontend:font', name),
  loadGroundTim: (relPath: string, colours: PaletteChange): Promise<unknown> =>
    ipcRenderer.invoke('groundTim:load', relPath, colours),
  loadTims: (relPath: string, colours?: PaletteChange): Promise<unknown> =>
    ipcRenderer.invoke('tims:load', relPath, colours),
  loadArchiveBmps: (relPath: string): Promise<unknown> =>
    ipcRenderer.invoke('bmps:load', relPath),
  loadGameText: (which: string): Promise<unknown> => ipcRenderer.invoke('text:load', which),
  // The saves travel as TEXT: the shape lives in lib/game/save.ts and neither
  // this bridge nor the main process parses it.
  savesDir: (): Promise<string> => ipcRenderer.invoke('save:dir'),
  listSaves: (): Promise<unknown> => ipcRenderer.invoke('save:list'),
  readSave: (name: string): Promise<unknown> => ipcRenderer.invoke('save:read', name),
  writeSave: (name: string, text: string): Promise<unknown> =>
    ipcRenderer.invoke('save:write', name, text),
  deleteSave: (name: string): Promise<unknown> => ipcRenderer.invoke('save:delete', name),
  logTelemetry: (line: string): void => {
    ipcRenderer.send('telemetry:log', line)
  },
  // THE AI'S PROCESS (src/main/brainHost.ts, src/brain/). Both ways are
  // fire-and-forget: the engine's seat asks and picks the answer up on a
  // later step, so there is no promise here to await and nothing on the page
  // thread ever blocks on a thought. The messages themselves are typed on
  // both real ends (lib/game/brainPort.ts); the bridge only carries them.
  brainSend: (message: unknown): void => {
    ipcRenderer.send('brain:send', message)
  },
  onBrainReply: (handler: (message: unknown) => void): (() => void) => {
    const listener = (_event: unknown, message: unknown): void => handler(message)
    ipcRenderer.on('brain:reply', listener)
    return () => {
      ipcRenderer.off('brain:reply', listener)
    }
  },
  // THE NETWORK OBJECT (src/main/net/): one call for each the NETWORK screens
  // make, and what the network hears pushed back. The shapes are
  // lib/game/network/wire.ts's; the bridge only carries them.
  net: {
    connections: (): Promise<unknown> => ipcRenderer.invoke('net:connections'),
    connect: (provider: string, address: string): Promise<void> =>
      ipcRenderer.invoke('net:connect', provider, address),
    search: (): Promise<unknown> => ipcRenderer.invoke('net:search'),
    host: (): Promise<boolean> => ipcRenderer.invoke('net:host'),
    join: (found: unknown): Promise<boolean> => ipcRenderer.invoke('net:join', found),
    leave: (): Promise<void> => ipcRenderer.invoke('net:leave'),
    state: (): Promise<unknown> => ipcRenderer.invoke('net:state'),
    setSide: (side: unknown): Promise<void> => ipcRenderer.invoke('net:side', side),
    say: (said: unknown): Promise<void> => ipcRenderer.invoke('net:say', said),
    setOpen: (open: boolean): Promise<void> => ipcRenderer.invoke('net:open', open),
    onEvent: (handler: (event: unknown) => void): void => {
      ipcRenderer.on('net:event', (_event, message: unknown) => handler(message))
    }
  },
  // The main process's failure reports (src/main/failureDesk.ts). It keeps what
  // it reported before the page asked, so nothing is lost to the start-up.
  onFailure: (handler: (report: unknown) => void): void => {
    ipcRenderer.on('failure:report', (_event, report: unknown) => handler(report))
    ipcRenderer.send('failure:listen')
  },
  quit: (): Promise<void> => ipcRenderer.invoke('app:quit')
})
