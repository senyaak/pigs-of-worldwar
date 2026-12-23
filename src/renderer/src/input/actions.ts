// What a player can DO, named once. Everything downstream — the battle
// scene, the menu, the e2e suite — speaks in these, never in key codes.

export const ACTIONS = [
  'walkForward',
  'walkBack',
  'turnLeft',
  'turnRight',
  'jump',
  // ACTION // CANCEL: a door in or out, the weapon put away, the skill menu
  // shut (lib/game/controls.ts).
  'action',
  'fire',
  'aimUp',
  'aimDown',
  'aimMode',
  'endTurn',
  // A bound key that does nothing of its own in a battle and still ends the
  // waits any key ends (`frontend/battle-input-bits.md` § What the player
  // sees): KEYPAD 7 and KEYPAD *, and KEYPAD ., which counts only for the
  // player whose turn it is (0x490315..0x490325).
  'idle',
  'idleOwnTurn',
  'pause',
  'menuUp',
  'menuDown',
  'menuLeft',
  'menuRight',
  'menuSelect',
  // RETURN: the select, and the click the pad's never makes
  // (`input/returnKey.ts`, 0x47EC43..0x47EC5D).
  'menuReturn',
  // BACKSPACE, the back routine 0x42D790, and ESC, its own arm 0x47ECC0:
  // two keys that go to different places (`frontend/escape-and-pause.md`).
  'menuBack',
  'menuEscape',
  'skills',
  // PAGE UP as the network battle's chat key, beside whatever word it is
  // bound to (`frontend/network-chat.md`, 0x45D8F2..0x45D918).
  'chatLine',
  'assets',
  // ONE OF THE PLAYER'S SIXTEEN BOUND KEYS, held — what a film's poll asks
  // (0x480870 → 0x45D700, `lib/game/boundControls.ts`). Only a film binds it,
  // by whatever the keys are bound to now (`input/bindings.ts`).
  'boundControl',
  // ESC'S SKIP-THE-REST FLAG `[0x520848]`, which every ESC key-down raises
  // besides being a bound key (0x47EB5D..0x47EB62). Only the cold start
  // hears it, and only while it plays (`ui/coldStart.ts`); the key reaches it
  // through the window's own look at the keyboard (`input/keyboard.ts`).
  'skipRest'
] as const

export type Action = (typeof ACTIONS)[number]

/**
 * Actions the RULES never see — the remake's own conveniences, which go through
 * the controller so that the e2e suite drives them the way a player does
 * (docs/testing.md) and stop there.
 *
 * They are filtered out of the battle's own poll (`input/battleInput.ts`), and
 * that is not tidiness: a queued verb is what ends the beat at the top of a turn
 * ("press any key"), so a key of the tools would have started the turn.
 */
export const DEBUG_ACTIONS: readonly Action[] = ['assets']

/**
 * The FRONTEND's own verbs, which the battle must never queue.
 *
 * No bound control produces one (`input/bindings.ts`), so the only way a battle hears
 * these is a screen handing over SYNCHRONOUSLY inside a single dispatch: the
 * briefing's `menuSelect` shows the battle, and the listeners after it in the
 * same `fired()` pass then see a battle that is up and queue the very key
 * that left the screen before. The keyboard half of that is stopped at the
 * event (`input/controller.ts`); this is the half that never touched an
 * event at all.
 */
export const MENU_ACTIONS: readonly Action[] = [
  'menuUp',
  'menuDown',
  'menuLeft',
  'menuRight',
  'menuSelect',
  'menuReturn',
  'menuBack',
  'menuEscape'
]

/**
 * The keys that DRIVE — the axes, as opposed to the verbs.
 *
 * They are dropped whenever the control set changes, so a new set always starts
 * from nothing held. Play asked for it and gave both halves of the reason: the
 * sights already stopped the pig and wanted FORWARD pressed again, while opening the
 * inventory left it walking. One rule instead of two behaviours.
 */
export const DRIVING_ACTIONS: readonly Action[] = [
  'walkForward',
  'walkBack',
  'turnLeft',
  'turnRight',
  'aimUp',
  'aimDown'
]

/** What stays held when the pause opens (ui/battle/pause.ts). AIM // LOOK gives
 * the view back after it (0x4928DC), and PAUSE, its key still down once the
 * pad has closed the menu, holds off the waits any key ends (0x4912EA). */
export const KEPT_ACROSS_PAUSE: readonly Action[] = ['aimMode', 'pause']

/** Actions that do something while HELD, as opposed to on each press. */
export const HELD_ACTIONS: readonly Action[] = [
  'walkForward',
  'walkBack',
  'turnLeft',
  'turnRight',
  'aimUp',
  'aimDown',
  // The aim view is HELD in the original — 0x4928dc tests two button bits of
  // this frame's mask every frame and the frame either goes up, the remembered
  // camera mode comes back (`weapons/fire.md`).
  'aimMode',
  // …and so is FIRE, because that is what the power gauge is: a weapon with
  // one charges while the button is down and throws when it comes up
  // (0x493796, `lib/game/gauge.ts`). A weapon without one still goes off on
  // the press, so the scene reads the EDGE for those — held here means the
  // scene is told both edges rather than only the first.
  'fire',
  // The waits read the whole input word, held or fresh, and these are bits of
  // it like any other.
  'idle',
  'idleOwnTurn',
  // The chat key is a bit of that word too, read as a fresh press
  // (0x490246..0x4902C6), and it is none of the presses a wait ends on.
  'chatLine',
  // A film is left while a bound control is HELD, polled every pass with no
  // latch (`pigmap/films.md`, 0x43EFE6).
  'boundControl'
]

/**
 * The menus' own keys, which no binding moves: the window procedure's switch
 * on the virtual key knows the arrows, RETURN, BACKSPACE and ESC and nothing
 * else (byte map 0x47F08C into 0x47F06C; `frontend/pad-menu-poll.md`,
 * `frontend/escape-and-pause.md`).
 *
 * `assets` is the remake's own tool, not a player's control: F1 opens the
 * asset browsers, which the original has no notion of.
 */
export const MENU_BINDINGS: Readonly<Record<string, Action>> = {
  ArrowUp: 'menuUp',
  ArrowDown: 'menuDown',
  ArrowLeft: 'menuLeft',
  ArrowRight: 'menuRight',
  Enter: 'menuReturn',
  Backspace: 'menuBack',
  Escape: 'menuEscape',
  F1: 'assets'
}
