// A NETWORK game's front-end rules: the polls, the rows, the names, the lamps
// and the host's start (lib/game/network/lobby.ts, rows.ts; issue #701 R1, R3,
// R4, R6, R7). Every value asserted is the exe's, cited beside it
// (`frontend/network-connect.md`, `frontend/network-lobby.md` in the disasm
// repo).

import { test, expect } from '@playwright/test'

import {
  CONNECTIONS_EVERY_MS,
  DARK_LAMPS,
  MOST_CONNECTIONS,
  MOST_GAMES,
  MOST_PLAYERS,
  PLAYERS_EVERY_MS,
  apartFrom,
  bySlot,
  gameName,
  gamesEvery,
  gamesRowCount,
  keptRow,
  setLamp,
  shownName,
  startable
} from '../src/lib/game/network/lobby'
import { asksAddress, connectionRow, entryRows, gamesRows } from '../src/lib/game/network/rows'
import { Provider } from '../src/lib/game/network/wire'

test('R1: the connections are listed as - TCP/IP - and - IPX -, read again every 20 s', { tag: '@nodata' }, () => {
  // exe: 0x42979F..0x429849 — `strstr` for IPX gives `- IPX -` (0x4C0E44), for
  // TCP `- TCP//IP -` (0x4C0E34, `//` printing one slash), else `Unkown SP!!!`
  // (0x4C0E24); the callback keeps only DPSPGUID_TCPIP and DPSPGUID_IPX
  // (0x460188..0x4601B4). The poll asks again 2000 hundredths later
  // (0x42F076), at most 8 rows (0x42F082..0x42F0AC).
  expect(connectionRow(Provider.TcpIp)).toBe('- TCP/IP -')
  expect(connectionRow(Provider.Ipx)).toBe('- IPX -')
  expect(connectionRow('Modem')).toBe('Unkown SP!!!')
  expect(CONNECTIONS_EVERY_MS).toBe(20_000)
  expect(MOST_CONNECTIONS).toBe(8)
})

test('R2: TCP/IP asks for an address, IPX does not; the entry prints the question and the field with <', { tag: '@nodata' }, () => {
  // exe: 0x42E8EE..0x42E928 — a name holding `Internet` or `TCP` is TCP/IP and
  // opens the entry; row 0 prints fetext 460, row 1 `%s<` (0x4C0E20,
  // 0x42985E..0x429880).
  expect(asksAddress(Provider.TcpIp)).toBe(true)
  expect(asksAddress(Provider.Ipx)).toBe(false)
  expect(entryRows('ENTER TARGET IP ADDRESS', '10.0')).toEqual(['ENTER TARGET IP ADDRESS', '10.0<'])
})

test('R3: up to seven games, then - HOST GAME -; IPX every 5 s, TCP/IP hourly', { tag: '@nodata' }, () => {
  // exe: 0x42F028..0x42F06F — at most 7 sessions, rows = sessions + 1, the lit
  // row pulled onto the last if past it; 0x42976A..0x429792 prints each name
  // then fetext 461. The next poll is +360000 hundredths once a TCP/IP address
  // was confirmed (0x42F00B..0x42F014, the defect), else +500 (0x42F01C).
  expect(MOST_GAMES).toBe(7)
  expect(gamesRowCount(0)).toBe(1)
  expect(gamesRowCount(3)).toBe(4)
  expect(gamesRowCount(12)).toBe(8)
  expect(keptRow(5, 2)).toBe(1)
  expect(keptRow(0, 2)).toBe(0)
  expect(gamesRows(["A'S GAME"], '- HOST GAME -')).toEqual(["A'S GAME", '- HOST GAME -'])
  expect(gamesEvery(false)).toBe(5_000)
  expect(gamesEvery(true)).toBe(3_600_000)
})

test("R4: a hosted game is %s's Game, at most four players", { tag: '@nodata' }, () => {
  // exe: 0x460824..0x46082F prints the user name into `%s's Game` (0x4D01DC);
  // the session is opened with at most 4 players (0x4608B4).
  expect(gameName('Pat')).toBe("Pat's Game")
  expect(MOST_PLAYERS).toBe(4)
})

test('R6: the lobby shows names cut at 16, the players in id order, read each second', { tag: '@nodata' }, () => {
  // exe: 0x460CBF..0x460D29 — the name has 16 bytes before the type dword
  // written over its 17th; 0x460E40 sorts the players by DirectPlay id; the
  // record-49 poll is +100 hundredths (0x42EF05).
  expect(shownName('ABCDEFGHIJKLMNOPQRS')).toBe('ABCDEFGHIJKLMNOP')
  expect(PLAYERS_EVERY_MS).toBe(1_000)
  const players = [3, 1, 5, 2, 4].map((id) => ({ id, name: `P${id}`, side: null }))
  expect(bySlot(players).map((player) => player.id)).toEqual([1, 2, 3, 4])
})

test("#1580 R1: a player's name is shown in capitals, a to z alone", { tag: '@nodata' }, () => {
  // exe: 0x429759..0x429765, 0x429835 — the row goes through 0x431D90 before
  // it is printed, which changes the bytes 0x61..0x7A alone
  // (0x431DA1..0x431DA9).
  expect(shownName('Pat az AZ 09')).toBe('PAT AZ AZ 09')
  expect(shownName('J\u00f6rg\u00df`{')).toBe('J\u00f6RG\u00df`{')
  expect(shownName('abcdefghijklmnopqrs')).toBe('ABCDEFGHIJKLMNOP')
})

test("#1580 R2: a game's name is shown in capitals, 'S GAME with it, and kept as it was", { tag: '@nodata' }, () => {
  // exe: 0x42976A..0x429781, 0x429835 — the games' rows go the same way;
  // 0x429786..0x429792 — the last row, fetext 461, does not.
  const names = [gameName('Pat'), gameName('J\u00f6rg')]
  expect(gamesRows(names, '- host game -')).toEqual(["PAT'S GAME", "J\u00f6RG'S GAME", '- host game -'])
  expect(names).toEqual(["Pat's Game", "J\u00f6rg's Game"])
})

test('R6: lamps are kept by slot, all four dark when cleared', { tag: '@nodata' }, () => {
  // exe: 0x42EDB0 lights and 0x42EDC0 puts out the dword 0x51AC38 + 4·slot;
  // 0x42E7A0 zeroes all four (0x42E7B2..0x42E7CE).
  expect(DARK_LAMPS).toEqual([false, false, false, false])
  const one = setLamp(DARK_LAMPS, 1, true)
  expect(one).toEqual([false, true, false, false])
  expect(setLamp(one, 1, false)).toEqual(DARK_LAMPS)
  expect(setLamp(one, 4, true)).toEqual(one)
})

test('R6: a nation another player has moves on to the next one free', { tag: '@nodata' }, () => {
  // exe: 0x42EF4D..0x42EFE8 — for each other player whose team record has this
  // machine's nation, the nation becomes (nation + 1) mod 6 and the scan starts
  // again.
  expect(apartFrom(2, [0, 1])).toBe(2)
  expect(apartFrom(2, [2])).toBe(3)
  expect(apartFrom(2, [2, 3, 4])).toBe(5)
  expect(apartFrom(5, [5, 0])).toBe(1)
})

test('R7: TAB starts only with two or more players, every lamp of theirs lit', { tag: '@nodata' }, () => {
  // exe: 0x42EB18..0x42EB1B returns under 2 players; 0x42EB2C..0x42EB40 returns
  // while any lamp of slots 0..count−1 is out.
  expect(startable(1, [true, false, false, false])).toBe(false)
  expect(startable(2, [true, false, false, false])).toBe(false)
  expect(startable(2, [true, true, false, false])).toBe(true)
  // A slot past the players is not looked at, lit or not.
  expect(startable(2, [true, true, false, true])).toBe(true)
  expect(startable(3, [true, true, false, true])).toBe(false)
  expect(startable(4, [true, true, true, true])).toBe(true)
})
