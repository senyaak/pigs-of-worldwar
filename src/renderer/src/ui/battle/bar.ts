// WHAT THE BRIEFING BAR SAYS when something is taken: a crate walked into, a
// pocket picked; a network battle's side that has left; and the strength strip
// it carries, cut at every turn's start.

import { handling } from '../../../../lib/game/events'
import type { BattleBus } from '../../../../lib/game/events'
import { UNLIMITED } from '../../../../lib/game/inventory'
import type { Collected } from '../../../../lib/game/scenery'
import { skinOf } from '../../../../lib/game/nations'
import { skillName } from '../../../../lib/game/skills'
import { armsMineLine, clipForPickup } from '../../../../lib/game/tutorial'
import type { ScoreSide, StripFrame, StripSource } from '../briefingBar/strip'
import type { UiCore } from './core'
import {
  FOUND_PROVISIONS,
  STEAL_NOTHING,
  STEAL_NO_REACH,
  TOO_MANY_TOYS
} from './lines'
import { sergeant } from './tutorial'

/** A pig by the id the bus named it with (lib/game/events.ts). */
export const nameOf = ({ state }: UiCore, id: number): string =>
  state.game?.players.flatMap((player) => player.pigs).find((pig) => pig.id === id)?.name ?? ''

/**
 * A crate the pig just walked into: what the bar says about it, and what
 * the sergeant makes of it.
 *
 * The wording is the exe's — the skill's own name with "X<count>" after it
 * unless it arrived unlimited (0x4CF9E8), `gtext 172` ">S FINDS USEFUL
 * PROVISIONS!" for a health crate, and `gtext 171` for a pig that already
 * has fifteen skills.
 */
export const collected = (core: UiCore, { skill, amount, given, result, pig }: Collected): void => {
  const { hud, state } = core
  // The bar speaks for the ACTING pig alone (0x46544D..0x46545F): another that
  // comes down through a crate takes it without a word (lib/game/canopyLanding.ts).
  if (state.game !== null && state.game.currentPig.id !== pig) return
  if (result === 'full') {
    hud.say(state.battleText[TOO_MANY_TOYS] ?? '')
    return
  }
  // On the training ground the crate IS the script, and the exe says its
  // line FIRST: the tutorial is called at the top of `GiveSkill`, before
  // the pickup's own message is queued (lib/game/tutorial.ts). A crate line
  // starts the prompt counter over, whichever dispatcher spoke it.
  state.step = 0
  // …and the two crates that say "FOLLOW THE PATH THROUGH THE MINEFIELD" ARM
  // the mine line as they speak, which is what the exe does in the same two
  // arms (0x465D72, 0x465DBD).
  if (armsMineLine(skill, amount)) state.mineLineArmed = true
  sergeant(core, clipForPickup(skill, amount))
  if (skill === null) {
    hud.say((state.battleText[FOUND_PROVISIONS] ?? '').replace('>S', nameOf(core, pig)))
    return
  }
  const name = skillName(state.battleText, skill)
  hud.say(given === UNLIMITED ? name : `${name} X${given}`)
}

/**
 * What the strength strip reads on every frame it is drawn: each side's health
 * on the field and its first pig's skin (`[side+0xD8]`, its uniform's nation
 * through `Team::SkinOf`), and in the score game each side's
 * score under its team's name (ui/briefingBar/strip.ts).
 */
export const stripSource =
  ({ state }: UiCore): StripSource =>
  (): StripFrame => {
    const { game, scene } = state
    // A NETWORK game, the exe's `[0x51ABC8]`, is one with a link to the other
    // machines (ui/network/battleLink.ts).
    const networkGame = state.link !== null
    if (game === null) return { sides: [], scores: null, networkGame }
    const sides = game.players.map((player) => ({ strength: player.strength, skin: skinOf(player.pigs[0].nation) }))
    let scores: ScoreSide[] | null = null
    if (game.scoreGame !== null && scene !== null) {
      const { tally } = scene.battle
      scores = game.players.map((player, side) => ({
        name: player.name,
        score: tally.score(side),
        skin: sides[side].skin
      }))
    }
    return { sides, scores, networkGame }
  }

/** The pocket and the hands, off the bus. */
export const listenBar = (core: UiCore, bus: BattleBus): void => {
  const { hud, state } = core
  bus.on(
    handling({
      // The POCKET PICKED: the bar says what crossed, in the crate pickup's
      // own formats — the skill's name bare when the slot came unlimited,
      // "X<count>" otherwise — and the two refusals print the exe's literal
      // strings (weapons/espionage.md).
      stole: ({ skill, amount }) => {
        const name = skillName(state.battleText, skill)
        hud.say(amount === UNLIMITED ? name : `${name} X${amount}`)
      },
      stealFailed: ({ reason }) => {
        hud.say(reason === 'reach' ? STEAL_NO_REACH : STEAL_NOTHING)
      },
      // Every turn's start cuts the bar, and a round's first turn or a death
      // match's comeback queues the strip (lib/game/strengthStrip.ts).
      nextTurn: () => hud.cut(),
      // A network battle's SIDE THAT HAS LEFT: its line, with the team's name
      // for `>S` (0x461736..0x461779, lib/game/battle/departure.ts).
      sideLeft: ({ side, line }) => {
        const team = state.game === null ? undefined : state.game.players[side]
        if (team === undefined) {
          console.warn(`a departed side ${side} the battle does not have: no line`)
          return
        }
        hud.say((state.battleText[line] ?? '').replace('>S', team.name))
      },
      strengthStrip: () => hud.strip(stripSource(core)),
      // HEALING HANDS with nothing to heal print nothing: the skill-52 arm's failure
      // exits only play P_OWW (0x47C6D2, 0x47C6DC; lib/game/events.ts,
      // `healFailed`), so the bar has no line for it.
    })
  )
}
