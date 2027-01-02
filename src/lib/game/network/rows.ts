// What the rows of NETWORK: CONNECT and NETWORK: GAMES print
// (`frontend/network-connect.md`, the row drawer's arm 0x4296C8, in the disasm
// repo).
//
// Pure: the lists in, the rows' words out.

import { capitals } from './capitals'

/** fetext 460, ENTER TARGET IP ADDRESS, and 461, `- HOST GAME -`. */
export const ENTER_ADDRESS_TEXT = 460
export const HOST_GAME_TEXT = 461

/** A connection's row, the provider's name searched with `strstr`
 * (0x42979F..0x429849): `- IPX -` (0x4C0E44), `- TCP//IP -` (0x4C0E34, whose
 * `//` prints one slash) or the exe's own misspelt `Unkown SP!!!` (0x4C0E24). */
export function connectionRow(provider: string): string {
  if (provider.includes('IPX')) return '- IPX -'
  if (provider.includes('TCP')) return '- TCP/IP -'
  return 'Unkown SP!!!'
}

/** SELECT takes a connection for TCP/IP when its name holds `Internet` or
 * `TCP` (0x42E8EE..0x42E928), which then asks for an address. */
export const asksAddress = (provider: string): boolean => provider.includes('Internet') || provider.includes('TCP')

/** The address entry's two rows: the question, then the field with `<` after
 * it (`%s<`, 0x4C0E20); the other rows print nothing (0x429857..0x4298F5). */
export const entryRows = (question: string, typed: string): string[] => [question, `${typed}<`]

/** The games list: each game by name, in capitals (0x429835), then
 * `- HOST GAME -` as it is written (0x42976A..0x429792). */
export const gamesRows = (names: readonly string[], hostGame: string): string[] => [...names.map(capitals), hostGame]
