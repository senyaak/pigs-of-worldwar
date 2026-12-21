// A NETWORK BATTLE'S SIDE THAT HAS LEFT: 0x4616B0, read whole to 0x4617FC
// (`frontend/network-battle-sync.md` § A player who leaves, in the disasm
// repo). Its line on the bar, its pigs taken off without a sound, and the turn
// ended when it was theirs or this machine is the last one in.
//
// It runs from three places, as the exe's does: the leavers handled at every
// `Game::NextTurn` (0x48F4D4, `handleLeavers` below, called by
// lib/game/battle/handover.ts), and from outside the step while a turn waits
// on another machine — the leavers past 5 seconds and the acting side past 15
// (0x48CF6C, 0x48CFBB), and a receiver that missed more than fifteen records
// (0x46155A, 0x4615DF) — which the page holding the network asks of the
// battle (renderer/src/ui/network/battleLink.ts).

import { ClockHold } from '../clockHold'
import { exeRand } from '../random'
import type { Position } from '../network/startWait'
import type { BattleCore } from './core'

/** The thirteen lines are drawn as `rand() % 13` (0x4616C0..0x4616D2)… */
export const LEFT_LINES = 13
/** …from gtext 258, `>S HAS LEFT THE GAME` (`add edx, 0x102`, 0x4616D8). */
export const FIRST_LEFT_LINE = 258

/**
 * The side `side` taken as departed, or none (an id with no side).
 *
 * The draw comes before anything else, the early returns included: one draw
 * from the battle's shared stream on this machine alone, which is the defect
 * (0x4616C0; docs/facts/exe-fixes.md). With the patch (`departureDraw`) the
 * line is drawn from a stream of its own, and the shared one is left alone.
 */
export function departSide(core: BattleCore, side: Position | null): void {
  const { game, network, emit, state } = core
  const draw = exeRand(core.patches.departureDraw ? core.leaveLines : core.random)() % LEFT_LINES
  if (side === null) return
  // Its player's byte +0x1B, set by its type 2, cleared here; the machines'
  // count down by one (0x461719..0x461789).
  if (!network.departs(side)) return
  // The line, in a battle (`byte [host+3]`, 0x46172F), on the bar (0x461779).
  emit({ kind: 'sideLeft', side, line: FIRST_LEFT_LINE + draw })
  const endTurn = (): void => {
    // `[game+0x541]` = 1, then `Game::EndTurn` 0x494430: the same three
    // writes a blow's `Game::EndTurn` makes (lib/game/battle/listeners.ts).
    network.release()
    state.spent = true
    state.clockHold = ClockHold.Up
    state.loco.heldAtLimit = false
  }
  // The acting side: the turn ends first, then its pigs (0x461798..0x4617B4).
  if (game.players.indexOf(game.currentPlayer) === side) {
    endTurn()
    removeSide(core, side)
    return
  }
  // Any other: its pigs, then the turn ends when this machine is the last one
  // in (0x4617C6..0x4617ED).
  removeSide(core, side)
  if (network.players() <= 1) endTurn()
}

/** 0x499170 (read whole to 0x499198): the death dispatcher with kind 4 on every
 * pig of the side not already removed (state 8, 0x499180). Kind 4 takes the
 * pig off the map and does nothing more: no blast, no sound, no boots
 * (`damage/remains.md` § Kind 4). */
const removeSide = (core: BattleCore, side: Position): void => {
  const player = core.game.players[side]
  if (player === undefined) {
    console.warn(`a departed side ${side} the battle does not have: no pigs taken off`)
    return
  }
  for (const pig of player.pigs) {
    if (pig.gone) continue
    // State 8, REMOVED (0x468232), which is a death (lib/game/health.ts,
    // `Mortal`), and not drawn (0x4682C0).
    pig.dead = true
    pig.gone = true
    core.emit({ kind: 'pigRemoved', pig: pig.id })
  }
}

/** The leavers handled, 0x4618B0: every listed player's side departs, unless
 * the game is over (modes 2 and 18 — the END OF GAME beat here). */
export function handleLeavers(core: BattleCore): void {
  for (const side of core.network.takeLeavers(core.state.ending !== null)) departSide(core, side)
}
