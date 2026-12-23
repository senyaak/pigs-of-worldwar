// The controller: the ONE way anything drives a pig.
//
// A keyboard press and an e2e test call the same three methods, so a test
// exercises the real control path instead of a parallel one built for it.
// The controller knows nothing about three.js or the game rules — it holds
// which actions are down and tells whoever is listening.

import { HELD_ACTIONS } from './actions'
import type { Action } from './actions'

/**
 * Which actions a key is: a fixed map by `KeyboardEvent.code`, or a question
 * asked afresh of every key, for the keys CONTROLLER SETUP rebinds
 * (`input/bindings.ts`). A question answers a list, because the exe gives one
 * key several bits when several of its words hold it; none is a key that is
 * not this view's.
 */
export type KeyMap = Readonly<Record<string, Action>> | ((event: KeyboardEvent) => readonly Action[])

const NO_ACTIONS: readonly Action[] = []

const actionsOf = (keys: KeyMap, event: KeyboardEvent): readonly Action[] => {
  if (typeof keys === 'function') return keys(event)
  const action = keys[event.code]
  return action === undefined ? NO_ACTIONS : [action]
}

/**
 * What a screen answers a select with: true when it came to something, which
 * is when RETURN clicks (`input/returnKey.ts`), or a promise of it where the
 * select has to be waited for.
 */
export type SelectAnswer = boolean | Promise<boolean>

export interface Controller {
  /** Start holding an action (idempotent). What comes back is what the screen
   * that is up answered a select with; false for everything else. */
  press(action: Action): SelectAnswer
  /** Stop holding an action (idempotent). */
  release(action: Action): void
  /** A single press-and-release, for one-shot actions like jump. */
  tap(action: Action): SelectAnswer
  /** Is this action currently held? A one-shot action is too, for as long as
   * its key is down: what a pad's button does under a key that is down turns
   * on it (lib/game/battlePad.ts). */
  isDown(action: Action): boolean
  /**
   * Did this HELD action go DOWN since the last time anyone asked? Asking
   * consumes it.
   *
   * The battle polls its controls once a frame (`input/battleInput.ts`), and a
   * press with its release can both land between two frames — `isDown` is false
   * at either end, so without a latch every quick tap is lost: a player's snap
   * shot and a spec's `tap('fire')` alike. Two taps inside one frame do collapse
   * into one.
   */
  tookPress(action: Action): boolean
  /** Release everything — used when a view closes or a turn is handed over. */
  releaseAll(): void
  /** …everything but these, each held until its own key comes up. */
  releaseAllBut(kept: readonly Action[]): void
  /** Called for one-shot actions (jump, endTurn). A screen of the front end
   * answers its select. */
  onAction(listener: (action: Action) => SelectAnswer | void): () => void
  /**
   * THE ACTION IS SPENT: stop delivering it to anyone else.
   *
   * A listener that changes the VIEW calls this, and `show()` in the renderer
   * is the one place that happens. Without it an action outlives the screen
   * that answered it: every view listens through the same controller gated on
   * being the view that is up, and a handover is synchronous, so the screen
   * arriving is already "up" while the same action is still being handed
   * down the list. Play met it twice — the briefing's key cutting the squad's
   * parachutes, and then the map's key skipping the briefing outright, which
   * is a loading screen and must be waited on.
   *
   * It is the software half of the exe's own rule: the pad is read once a
   * frame and a press has to be FRESH, so an action can never be spent twice.
   */
  stopDispatch(): void
  /** Route real keyboard events into the controller while `enabled()` is
   * true; returns an unbind function. Each view binds the map it reads by —
   * the same arrow keys walk a pig and move a menu bar. */
  bindKeyboard(enabled: () => boolean, keys: KeyMap): () => void
}

export function createController(): Controller {
  const held = new Set<Action>()
  /** Held actions that have gone down since anyone last looked — see
   * `tookPress`. A one-shot action needs no latch: it is announced through
   * `onAction` the moment it happens, and the battle queues those in order. */
  const latched = new Set<Action>()
  const actionListeners = new Set<(action: Action) => SelectAnswer | void>()

  /**
   * Set by `stopDispatch` when a listener changes the view under an action:
   * the rest of that action's delivery is cancelled.
   */
  let handed = false

  const fired = (action: Action): SelectAnswer => {
    handed = false
    let answer: SelectAnswer = false
    for (const listener of actionListeners) {
      if (handed) return answer
      const answered = listener(action)
      if (answered !== undefined) answer = answered
    }
    return answer
  }

  const controller: Controller = {
    press(action) {
      if (HELD_ACTIONS.includes(action)) {
        if (held.has(action)) return false
        held.add(action)
        latched.add(action)
        return false
      }
      held.add(action)
      return fired(action)
    },
    release(action) {
      held.delete(action)
    },
    tap(action) {
      const answer = controller.press(action)
      controller.release(action)
      return answer
    },
    isDown: (action) => held.has(action),
    tookPress: (action) => latched.delete(action),
    releaseAll() {
      held.clear()
      latched.clear()
    },
    releaseAllBut(kept) {
      const down = kept.filter((action) => held.has(action))
      controller.releaseAll()
      for (const action of down) held.add(action)
    },
    onAction(listener) {
      actionListeners.add(listener)
      return () => actionListeners.delete(listener)
    },
    stopDispatch() {
      handed = true
    },
    bindKeyboard(enabled, keys) {
      const down = (event: KeyboardEvent): void => {
        if (!enabled()) return
        const actions = actionsOf(keys, event)
        if (actions.length === 0) return
        event.preventDefault()
        /**
         * ONE keydown is ONE action, and this is what says so.
         *
         * Every view binds its own map on the same `window`, gated on being
         * the view that is up — which holds right up to the moment a view
         * hands over SYNCHRONOUSLY. The briefing's `menuSelect` shows the
         * battle before the event has finished dispatching, so the listener
         * registered after it then read the same SPACE through the BATTLE's
         * map, where it is `fire` — and FIRE during the drop-in cuts every
         * canopy. Play landed the whole squad without parachutes.
         *
         * The exe cannot have this bug: its own canopy cut (0x490c20) tests
         * the pad for a FRESH press — down this frame and not the last — so a
         * key carried in from the screen before reads as already held and
         * does nothing.
         */
        event.stopImmediatePropagation()
        for (const action of actions) {
          // Auto-repeat is never a fresh press. A key carried in from the
          // view before is HELD here and no more, as the exe's pad word has it
          // down this frame and the last: SPACE still down off the briefing
          // must not cut the squad's canopies.
          if (!event.repeat) controller.press(action)
          else if (HELD_ACTIONS.includes(action)) held.add(action)
        }
      }
      const up = (event: KeyboardEvent): void => {
        for (const action of actionsOf(keys, event)) controller.release(action)
      }
      /**
       * A window that loses focus never sees the key come UP.
       *
       * Alt-tab out with the aim key down and the sights are held for ever: the
       * control set stays on the aim view, and since FORWARD points rather than
       * walks down there, the pig cannot be driven again until the key is pressed
       * and released. Play hit exactly that, when the aim key was G — "нажал g, сделал альт-таб, вернулся, прицел не вышел… и
       * кстати поломалась ходьба от этого" — and it took a shot and a crate coming
       * down before it was obvious. Nothing downstream can recover from it,
       * because as far as the controller is concerned the key IS down.
       *
       * So the window losing focus drops everything, held keys and latches alike.
       * `visibilitychange` as well as `blur`: a minimised window gets one and not
       * always the other.
       */
      const drop = (): void => controller.releaseAll()
      window.addEventListener('keydown', down)
      window.addEventListener('keyup', up)
      window.addEventListener('blur', drop)
      document.addEventListener('visibilitychange', drop)
      return () => {
        window.removeEventListener('keydown', down)
        window.removeEventListener('keyup', up)
        window.removeEventListener('blur', drop)
        document.removeEventListener('visibilitychange', drop)
      }
    }
  }
  return controller
}

/**
 * The controller the app runs on. Exposed on `window.pow` so the e2e suite
 * drives the real control path (docs/testing.md) rather than synthesising
 * key events that only look like input.
 */
export const controller = createController()

window.pow = { controller }
