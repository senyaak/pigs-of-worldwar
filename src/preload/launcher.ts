// The launcher's bridge (src/main/launcher.ts): what it offers, and its two
// buttons. Apart from the game's own (./index.ts), which the launcher has no
// business with.

import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('launcher', {
  offer: (): Promise<unknown> => ipcRenderer.invoke('launcher:offer'),
  start: (settings: unknown): void => ipcRenderer.send('launcher:start', settings),
  quit: (): void => ipcRenderer.send('launcher:quit')
})
