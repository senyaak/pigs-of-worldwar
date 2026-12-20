// WHERE BACKSPACE GOES IN THE MENUS: each record's back link, `[record+0x28]`,
// and the back routine 0x42D790 that follows it.
//
// Every navigation links the record it opens back to the one it left
// (0x42DE40, 0x42DE60). The back routine opens the current record's link and
// clears it (0x42DBCE): the link is the record's way back once, and the record
// it opens keeps its own. So the chain is how the player came, not a fixed
// tree: the main menu has no way back when it is opened by one, or at launch,
// and has one when ESC brought the player there — BACKSPACE then reopens the
// record ESC left (`frontend/escape-and-pause.md`, `frontend/confirm-box.md`
// § ESC and BACKSPACE on record 39).
//
// Two records ask before they go:
//
// - the squad come to from LOAD GAME or from SAVE ARMY goes to REALLY QUIT? and
//   not back to the slots (0x42DB2C..0x42DB62), the box linked to the squad. The
//   same arm takes the box ESC opened over SAVE ARMY to the squad;
// - the squad and the level select with no link — after a battle, whose end
//   opens the front end on them — ask ARE YOU SURE YOU WANT TO QUIT?, record 0
//   (0x42DB6D..0x42DB80). Any other record without a link stays.

/** The front end's records, by the view that shows each. MISSION SELECT is the
 * remake's own and has no record. */
export type FrontendRecord =
  | 'surequit'
  | 'menu'
  | 'options'
  | 'team'
  | 'load'
  | 'save'
  | 'player'
  | 'oneplayer'
  | 'name'
  | 'multiplayer'
  | 'reallyquit'
  | 'levelselect'
  | 'sides'
  | 'ask'
  | 'controls'
  | 'quitapp'
  | 'cheat'
  | 'credits'
  | 'missions'

export interface BackLinks {
  /** A navigation: `to` opened over `from`, or with no record behind it. */
  navigate(from: FrontendRecord | null, to: FrontendRecord): void
  /** Whether the back routine has anywhere to go from `current`. */
  leadsBack(current: FrontendRecord): boolean
  /** The back routine: the record it opens from `current`, or null where it
   * does nothing. */
  back(current: FrontendRecord): FrontendRecord | null
  /** The front end is left: it opens again with no record behind it. */
  clear(): void
}

/** The records that ask before they go when nothing is behind them: kinds 11
 * and 20, records 12 and 28. */
const ASKS: readonly FrontendRecord[] = ['player', 'levelselect']

export function createBackLinks(): BackLinks {
  const links = new Map<FrontendRecord, FrontendRecord>()
  return {
    navigate(from, to) {
      if (from === null) links.delete(to)
      else links.set(to, from)
    },
    leadsBack: (current) => links.has(current) || ASKS.includes(current),
    back(current) {
      const link = links.get(current)
      links.delete(current)
      if (link === undefined) {
        if (!ASKS.includes(current)) return null
        links.set('surequit', current)
        return 'surequit'
      }
      if (current === 'player' && (link === 'load' || link === 'save')) {
        links.set('reallyquit', current)
        return 'reallyquit'
      }
      if (current === 'reallyquit' && link === 'save') return 'player'
      // The main menu's entry zeroes its own link (0x42CE1F).
      if (link === 'menu') links.delete('menu')
      return link
    },
    clear: () => links.clear()
  }
}
