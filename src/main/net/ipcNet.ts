// The network object's IPC surface (main/net/network.ts): one channel a call,
// and what the network hears pushed to the page on `net:event`.
//
// Three environment variables set the transport's own numbers, the e2e suite's
// way of keeping a hosted game on the loopback (e2e/launch.ts): POW_NET_PORT,
// POW_NET_BIND and POW_NET_BROADCAST.

import { ipcMain } from 'electron'
import type { WebContents } from 'electron'
import { userInfo } from 'node:os'

import type { Found, Provider, Said } from '../../lib/game/network/wire'
import type { SetUpSide } from '../../lib/game/multiPlayerSetup'
import { reportFailure } from '../failures'
import { createNetwork } from './network'

/** The remake's own port for a network game (docs/netplay.md § Transport). */
const NET_PORT = 47650
/** How long a search or a join waits for an answer. */
const NET_WAIT_MS = 1500

export function registerNetIpc(): void {
  let page: WebContents | null = null
  const network = createNetwork({
    port: Number(process.env['POW_NET_PORT'] ?? NET_PORT),
    bind: process.env['POW_NET_BIND'] ?? '0.0.0.0',
    broadcast: process.env['POW_NET_BROADCAST'] ?? '255.255.255.255',
    waitMs: NET_WAIT_MS,
    user: userInfo().username,
    onEvent: (event) => {
      if (page !== null && !page.isDestroyed()) page.send('net:event', event)
    },
    report: reportFailure
  })
  const from = (contents: WebContents): void => {
    page = contents
  }

  ipcMain.handle('net:connections', (event) => {
    from(event.sender)
    return network.connections()
  })
  ipcMain.handle('net:connect', (_event, provider: Provider, address: string) => network.connect(provider, address))
  ipcMain.handle('net:search', () => network.search())
  ipcMain.handle('net:host', (event) => {
    from(event.sender)
    return network.host()
  })
  ipcMain.handle('net:join', (event, found: Found) => {
    from(event.sender)
    return network.join(found)
  })
  ipcMain.handle('net:leave', () => network.leave())
  ipcMain.handle('net:state', () => ({ held: network.held(), hosting: network.hosting(), ownId: network.ownId(), players: network.players() }))
  ipcMain.handle('net:side', (_event, side: SetUpSide) => network.setSide(side))
  ipcMain.handle('net:say', (_event, said: Said) => network.say(said))
  ipcMain.handle('net:open', (_event, open: boolean) => network.setOpen(open))
}
