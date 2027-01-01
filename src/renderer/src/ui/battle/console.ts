// THE CONSOLE: `pow.swapMap`, `pow.step`, `pow.give` and the rest — the map
// selector and the testing hooks, with no UI by request.

import { Refusal } from '../../../../lib/failures'
import { give } from '../../../../lib/game/inventory'
import { TRAINING_STEPS } from '../../../../lib/game/training'
import { audioClock } from '../../audio/mixer'
import { menuClickLoaded } from '../../audio/menuClick'
import { reportFailure } from '../../failures/report'
import { controller } from '../../input/controller'
import { BUILT_MAPS } from '../mapData'
import type { UiCore } from './core'
import { SAMPLE_LINE } from './lines'
import { normalizeMap, start } from './open'
import { updateHud } from './paint'
import { setPaused } from './pause'
import { goToStep, standingStep } from './steps'
import { Role } from '../network/battleLink'

/** Every map the console can open: what ships, and what is built. */
const openableMaps = async (): Promise<{ shipping: string[]; all: string[] }> => {
  const files = await window.api.listFiles()
  const shipping = files
    .map((f) => f.path.match(/^Maps[\\/](.+)\.PMG$/i)?.[1])
    .filter((n): n is string => n !== undefined)
    .sort()
  return { shipping, all: [...shipping.map(normalizeMap), ...BUILT_MAPS] }
}

/** Hang the battle's verbs off `window.pow`. */
export const exposeConsole = (core: UiCore): void => {
  const { hud, speech, state } = core
  window.pow = {
    ...(window.pow ?? { controller }),
    map: () => state.map,
    opens: () => state.opens,
    swapMap: async (name?: string) => {
      if (!name) {
        const { shipping } = await openableMaps()
        console.log(
          `usage: pow.swapMap('ARTGUN') — shipping maps: ${shipping.join(', ')}; ` +
            `built: ${BUILT_MAPS.join(', ')}`
        )
        return false
      }
      if (!state.scene) {
        console.log('no battle is up — start one from the menu first')
        return false
      }
      const map = normalizeMap(name)
      if (!(await openableMaps()).all.includes(map)) {
        reportFailure(
          'swapping the map',
          new Refusal(`${map} is not a map this install has; pow.swapMap() lists them`)
        )
        return false
      }
      return (await start(core, map, true)).ok
    },
    pauseClickLoaded: menuClickLoaded,
    audio: audioClock,
    // The bar has no script driving it yet, so this is how it is watched:
    // any line, or the tutorial's own long one by default.
    say: (text?: string) => hud.say(text ?? state.battleText[SAMPLE_LINE] ?? ''),
    // …and what it shows of it: the line, and where it starts.
    barLine: () => hud.barLine(),
    // A network battle's link: what the battle is doing this frame, and
    // whether the frame is held (ui/network/battleLink.ts).
    netBattle: () => (state.link === null ? null : { role: Role[state.link.role()], holding: state.link.holding() }),
    // …and its chat line: what is printed of it, and a character typed into it
    // as the window's WM_CHAR would hand it.
    chatLine: {
      shown: () => (state.link === null ? null : state.link.chatShown()),
      type: (char) => {
        if (state.link !== null) state.link.chatType(char)
      }
    },
    // Every clip the sergeant has spoken — **the APP's list, not this
    // battle's**, and it used to say otherwise here. The bank deliberately
    // outlives a mission (audio/speech.ts, and `002/audio.spec.ts` pins it),
    // and `heard` is only emptied by `dispose`. The script runs on speech, so
    // this is the only way to watch it work; a spec reading ORDER out of it has
    // to take a mark first and read its own stretch, which cost
    // `002/tutorial.spec.ts` a red the day the spec ahead of it stopped failing
    // half way through and started speaking into the list.
    spoken: () => speech.spoken(),
    saying: () => speech.saying(),
    /**
     * **The training ground, step by step.** `pow.step()` says where it stands,
     * `pow.step(9)` goes to the bazooka (lib/game/training.ts). The nine steps are CAMP's own chain: the bayonet,
     * the rifle, the sniper rifle, the two grenades, the gap in the bridge, the
     * TNT, the shelter and the bazooka.
     */
    step: async (want?: number) => {
      if (want === undefined) {
        const names = TRAINING_STEPS.map((one, index) => `${index} ${one.name}`).join(', ')
        console.log(`training step ${standingStep(core)} — usage: pow.step(9). ${names}`)
      } else {
        await goToStep(core, want)
      }
      return standingStep(core)
    },
    // …and the console is how a weapon nobody's crate carries gets tried.
    // The training ground hands out a bayonet and then a rifle and that is
    // the whole of it, so a GRENADE cannot be reached by playing at all —
    // `pow.give(19)` puts one in the acting pig's hands. The remake's own,
    // like `pow.swapMap`: the original has no such thing.
    give: (skill?: number, amount = 5) => {
      if (skill === undefined || !state.game) {
        console.log("usage: pow.give(19) — 19 is GRENADE; see pow.hud for the rest")
        return false
      }
      give(state.game.currentPig.carrying, skill, amount)
      state.game.currentPig.holding = skill
      updateHud(core)
      return true
    },
    // Whether the game is FROZEN, and a way to freeze it that is not the
    // keyboard — the same reader every view gives a spec (docs/testing.md).
    battle: {
      paused: () => state.paused,
      /** The menu's own state while it is up — which row is lit, whether the
       * question is armed, and the three settings. */
      menu: () => (state.pause ? { ...state.pause } : null),
      pause: (wanted = true) => {
        setPaused(core, wanted)
        return state.paused
      },
      /** The picture the load screen after the last battle lies over. */
      lastScreen: () => (state.lastScreen ? state.lastScreen.copy : null)
    }
  }
}
