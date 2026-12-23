// WHAT THE SERGEANT LOOKS AT as a turn starts, gathered off the battle: the
// counts his hints and his goad both turn on, and the medals the hints are
// about (lib/game/sergeant.ts, `sargeHint` and `sargeAtTurnStart`;
// `turns/sarge-turn-start.md` in the disasm repo, 0x497F80).

import type { Pig } from '../game'
import type { HintField, SideCount } from '../sergeant'
import type { BattleCore } from './core'

/**
 * Whether a pig is on the map as the exe's `[pig+0x30]` has it: not removed
 * (state 8, `Pig.gone`, which clears the byte at 0x4682C0) and not inside a
 * vehicle or a building, nor dead in one (`objects/inside-not-drawn.md`), and not still off
 * the field, whose arm clears the byte at 0x466FB9 (`objects/getting-inside.md`).
 */
const onMap = (core: BattleCore, pig: Pig): boolean =>
  !pig.gone && !core.game.waiting(pig) && !core.indoors.holdsBody(pig)

/** A side's pigs still on the map and gone — two mirrors over its list,
 * state 8 and not (0x499070, 0x4990A0). */
export const sideCount = (pigs: readonly Pig[]): SideCount => {
  const gone = pigs.filter((pig) => pig.gone).length
  return { standing: pigs.length - gone, gone }
}

/** The battle's answer to everything `sargeHint` asks. */
export const hintField = (core: BattleCore): HintField => {
  const { game, scenery } = core
  // The FIRST computer side in the team list, and the walk stops there
  // (0x49800F..0x498032).
  const side = game.players.findIndex((_, index) => core.computer(index))
  // A pig carries its marker's command (0x4A62A7), so a live medal command
  // on a marker counts only while the pig built from it is on the map — every
  // pig built, the ones still off the field among them.
  const carriers = new Map<number, Pig>()
  for (const pig of game.players.flatMap((player) => player.pigs)) {
    const record = game.recordOf(pig.id)
    if (record !== null) carriers.set(record, pig)
  }
  const medalCommand = scenery.medalCommands().some((record) => {
    const pig = carriers.get(record)
    return pig === undefined || onMap(core, pig)
  })
  return {
    ours: !core.computerTurn(),
    players: game.playerCount,
    training: core.training,
    computer: side < 0 ? null : sideCount(game.players[side].pigs),
    medalCommand,
    // Kind 3 with `[+0x30]` up on the pickup list (0x49805C..0x49808E): what
    // is still on the ground and placed.
    point: scenery.remaining().some((pickup) => pickup.kind === 'point')
  }
}
