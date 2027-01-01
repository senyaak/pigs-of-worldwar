// PHASE 002 (input) — A JOYSTICK'S BUTTONS IN A BATTLE (#802): what each does by
// default and rebound (renderer input/battleInput.ts), which held button is a
// press (lib/game/battlePad.ts), and the front end's own pad words
// (lib/game/controlBindings.ts).
//
// Every value is the exe's, in the disasm repo: `frontend/control-bindings.md`
// and `frontend/battle-input-bits.md`, cited beside its assertion. The pad comes
// in where a real one does, the browser's `getGamepads`, and the keys through the
// controller. That a button works a battle on the screen is
// `e2e/002/pad-battle.spec.ts`.

import { expect, test } from '@playwright/test'

import type { Battle } from '../src/lib/game/battle'
import { BattlePad, endsWait } from '../src/lib/game/battlePad'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import {
  CONTROLLER_PAD_DEFAULTS,
  PAD_DEFAULTS,
  defaultBindings,
  enterFromBattle,
  loadBindings,
  padBits,
  storeKey,
  storePad
} from '../src/lib/game/controlBindings'
import type { Game, Pig } from '../src/lib/game/game'
import { MenuPad, MenuPress } from '../src/lib/game/menuPad'
import type { BattleCommand } from '../src/lib/game/network/frameRecord'
import type { PauseVerb } from '../src/lib/game/pauseMenu'
import { give } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import type { Controller } from '../src/renderer/src/input/controller'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'

/** The rows of CONTROLLER SETUP the specs rebind (0x4D3010). */
const FIRE_ROW = 5
const JUMP_ROW = 6

/** DirectInput's button indices by the defaults (0x4823D2..0x482432). */
const FIRE = 0
const WEAPONS_MENU = 1
const ANGLE_DOWN = 2
const JUMP = 3
const ACTION = 4
const ANGLE_UP = 5
const AIM = 6
const PAUSE = 8

/** A pad as the browser gives it: the stick's two axes and 32 buttons. */
class FakePad {
  readonly connected = true
  axes: [number, number] = [0, 0]
  readonly buttons = Array.from({ length: 32 }, () => ({ pressed: false }))

  hold(...down: number[]): void {
    this.buttons.forEach((button, index) => (button.pressed = down.includes(index)))
  }
}

let plugged: FakePad[] = []

test.beforeEach(() => {
  plugged = []
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => plugged })
})
test.afterEach(async () => {
  // The pad picked goes with the test: the module outlives it in the worker.
  plugged = []
  const { probePad } = await import('../src/renderer/src/input/pad')
  probePad()
  delete (navigator as unknown as { getGamepads?: unknown }).getGamepads
})

/** Where the battle stands, as the poll asks it. */
interface Stand {
  ending: boolean
  dropping: boolean
  missing: boolean
  watching: boolean
  starting: boolean
  selecting: boolean
  locked: boolean
  charging: boolean
  steering: boolean
  armed: boolean
  looking: boolean
  sights: boolean
  menuShut: boolean
  computerTurn: boolean
}

const IN_PLAY: Stand = {
  ending: false,
  dropping: false,
  missing: false,
  watching: false,
  starting: false,
  selecting: false,
  locked: false,
  charging: false,
  steering: false,
  armed: false,
  looking: false,
  sights: false,
  menuShut: false,
  computerTurn: false
}

type Call = [name: string, ...args: unknown[]]

interface Rig {
  pad: FakePad
  controller: Controller
  /** One pass, and the calls it made of the battle, the menu and the pause. */
  pass(): Call[]
  stand: Stand
  game: { handovers: number; currentPig: Pick<Pig, 'carrying' | 'holding'> }
  /** The menu: whether it is up, and whether its first cell holds a skill. */
  menu: { open: boolean; filled: boolean }
  /** The pause as the app keeps it. */
  pause: { on: boolean }
  turn: { ours: boolean }
}

/** Whether a pass called `name`, with these arguments if any are given. */
const has = (calls: Call[], name: string, ...args: unknown[]): boolean =>
  calls.some(([called, ...given]) => called === name && args.every((arg, at) => Object.is(given[at], arg)))

/** The app's own poll over a battle that writes down what is asked of it. */
async function rig(
  stand: Partial<Stand> = {},
  wrap: (battle: Battle) => Battle = (battle) => battle
): Promise<Rig> {
  // The controller hangs itself on `window.pow` as it is imported.
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
  const { createBattleInput } = await import('../src/renderer/src/input/battleInput')
  const { controller } = await import('../src/renderer/src/input/controller')
  const { bindings } = await import('../src/renderer/src/input/bindings')
  const { probePad } = await import('../src/renderer/src/input/pad')
  const { KEPT_ACROSS_PAUSE } = await import('../src/renderer/src/input/actions')
  controller.releaseAll()
  Object.assign(bindings, defaultBindings())
  const pad = new FakePad()
  plugged = [pad]
  probePad()

  let calls: Call[] = []
  const now: Stand = { ...IN_PLAY, ...stand }
  const verb =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push([name, ...args])
    }
  const battle = wrap({
    situation: () => ({ ...now }),
    view: () => ({ inside: null, aboard: 0 }),
    setSkillMenu: () => {},
    setIntent: verb('setIntent'),
    setPairs: verb('setPairs'),
    setStick: verb('setStick'),
    setAim: verb('setAim'),
    setSighting: verb('setSighting'),
    setFiring: verb('setFiring'),
    jump: verb('jump'),
    action: verb('action'),
    drawAgain: verb('drawAgain'),
    cutCanopies: verb('cutCanopies'),
    beginTurn: verb('beginTurn'),
    leaveMission: verb('leaveMission'),
    cutMissedTurn: verb('cutMissedTurn'),
    cutHurtWatch: verb('cutHurtWatch'),
    selectPass: verb('selectPass')
  } as unknown as Battle)
  const game: Rig['game'] = { handovers: 0, currentPig: { carrying: [], holding: null } }
  const menu = { open: false, filled: true }
  const pause = { on: false }
  const turn = { ours: true }
  const skills: SkillMenu = {
    load: async () => {},
    open: () => menu.open,
    toggle: () => {
      menu.open = !menu.open
      calls.push(['menu', menu.open])
      return menu.open
    },
    refill: () => {},
    close: () => {
      menu.open = false
      calls.push(['menu', false])
    },
    cursorMoves: () => menu.filled,
    move: verb('menuMove'),
    chosen: () => SKILL.RIFLE,
    selectable: () => true,
    icon: () => null,
    draw: () => {}
  }
  const input = createBattleInput({
    battle: () => battle,
    game: () => game as unknown as Game,
    emit: (event) => calls.push(['emit', event.kind]),
    skills,
    hold: verb('hold'),
    up: () => true,
    drives: () => turn.ours,
    chatKey: () => {},
    paused: () => pause.on,
    togglePause: () => {
      pause.on = !pause.on
      if (pause.on) controller.releaseAllBut(KEPT_ACROSS_PAUSE)
      calls.push(['pause', pause.on])
    },
    pauseVerb: (does: PauseVerb) => {
      calls.push(['pauseVerb', does])
      if (does === 'select' || does === 'back') pause.on = false
    }
  })
  return {
    pad,
    controller,
    pass() {
      calls = []
      input.poll()
      return calls
    },
    stand: now,
    game,
    menu,
    pause,
    turn
  }
}

test.describe('R1 the buttons', () => {
  test('WHEN the defaults are in force THEN each button does its own', { tag: '@nodata' }, async () => {
    // Every button is asked on a battle's second pass, a pass after nothing.
    const does = async (button: number, stand: Partial<Stand> = {}): Promise<Call[]> => {
      const { pad, pass } = await rig(stand)
      pass()
      pad.hold(button)
      return pass()
    }
    // exe: 0x4823DB — word 5, FIRE // SELECT, is button 0.
    expect(has(await does(FIRE), 'setFiring', true, true)).toBe(true)
    // exe: 0x4823EA — word 7, WEAPONS MENU, is button 1.
    expect(has(await does(WEAPONS_MENU), 'menu', true)).toBe(true)
    // exe: 0x482405, 0x48240E — words 10 and 11, ANGLE DOWN and UP, are 2 and 5.
    expect(has(await does(ANGLE_DOWN), 'setAim', -1)).toBe(true)
    expect(has(await does(ANGLE_UP), 'setAim', 1)).toBe(true)
    // exe: 0x4823E1 — word 6, JUMP, is button 3.
    expect(has(await does(JUMP), 'jump')).toBe(true)
    // exe: 0x4823D2 — word 4, ACTION // CANCEL, is button 4.
    expect(has(await does(ACTION), 'action', ActionPress.DoorOrPutAway)).toBe(true)
    // exe: 0x4823F3 — word 8, AIM // LOOK, is button 6; 0x482429 — word 12, the
    // same again, is 10.
    expect(has(await does(AIM, { sights: true }), 'setSighting', true)).toBe(true)
    expect(has(await does(10, { sights: true }), 'setSighting', true)).toBe(true)
    // exe: 0x482417 — word 14, PAUSE, is button 8, and 9 is word 15's.
    expect(has(await does(PAUSE), 'pause', true)).toBe(true)
    expect(has(await does(9), 'pause')).toBe(false)
  })

  test('no button walks or turns: the stick does', { tag: '@nodata' }, async () => {
    // exe: 0x45DA4D — the buttons begin at word 4; words 0..3 have none.
    const { pad, pass } = await rig()
    for (let button = 0; button < 32; button++) {
      if (button === PAUSE || button === WEAPONS_MENU) continue
      pad.hold(button)
      expect(has(pass(), 'setIntent', 0, 0, false), `button ${button} drove the pig`).toBe(true)
      pad.hold()
      pass()
    }
    pad.axes = [0, -1]
    // exe: 0x492D55 — the stick forward walks at the walk key's full request.
    expect(has(pass(), 'setIntent', 1, 0, false)).toBe(true)
  })

  test('a held button jumps once, and fires on for the gauge', { tag: '@nodata' }, async () => {
    const { pad, pass } = await rig()
    pass()
    pad.hold(JUMP, FIRE)
    const first = pass()
    expect(has(first, 'jump')).toBe(true)
    expect(has(first, 'setFiring', true, true)).toBe(true)
    // exe: a press is a bit of this pass's word that last pass's had not; the
    // gauge reads the bit held (`weapons/fire/gauge.md`).
    const second = pass()
    expect(has(second, 'jump')).toBe(false)
    expect(has(second, 'setFiring', true, false)).toBe(true)
    pad.hold()
    expect(has(pass(), 'setFiring', false, false)).toBe(true)
  })

  test('a button rebound on CONTROLLER SETUP is the one that works', { tag: '@nodata' }, async () => {
    const { pad, pass } = await rig()
    const { bindings } = await import('../src/renderer/src/input/bindings')
    // exe: 0x42E270..0x42E305 writes the block in force `[0x5208F8]`, which the
    // battle's side is given (0x485CE3..0x485CFE).
    storePad(bindings, JUMP_ROW, 1 << 13)
    pass()
    pad.hold(JUMP)
    expect(has(pass(), 'jump')).toBe(false)
    pad.hold(13)
    expect(has(pass(), 'jump')).toBe(true)
  })
})

test.describe('R1 a key and a button of one action are one bit', () => {
  test('the second of the two presses nothing, and one let go leaves it held', { tag: '@nodata' }, async () => {
    // exe: 0x45D7DC, 0x45DA6A — both set bit 0x20.
    const { pad, controller, pass } = await rig()
    pass()
    controller.press('fire')
    expect(has(pass(), 'setFiring', true, true)).toBe(true)
    pad.hold(FIRE)
    expect(has(pass(), 'setFiring', true, false), 'the button under the key was a press').toBe(true)
    controller.release('fire')
    expect(has(pass(), 'setFiring', true, false), 'the key let go of the button').toBe(true)
    controller.press('fire')
    expect(has(pass(), 'setFiring', true, false), 'the key under the button was a press').toBe(true)
    pad.hold()
    expect(has(pass(), 'setFiring', true, false), 'the button let go of the key').toBe(true)
    controller.release('fire')
    expect(has(pass(), 'setFiring', false, false)).toBe(true)
  })

  test('the same of an action that happens once', { tag: '@nodata' }, async () => {
    // exe: 0x45D7F6, 0x45DA7C — both set bit 0x40.
    const { pad, controller, pass } = await rig()
    pass()
    controller.press('jump')
    pad.hold(JUMP)
    expect(pass().filter(([name]) => name === 'jump')).toHaveLength(1)
    pad.hold()
    pass()
    pad.hold(JUMP)
    expect(has(pass(), 'jump'), 'the button jumped under the key').toBe(false)
    controller.release('jump')
    controller.press('jump')
    expect(has(pass(), 'jump'), 'the key jumped under the button').toBe(false)
  })
})

test.describe('R1 a button held through', () => {
  test('the page before the battle: it presses nothing on the first pass', { tag: '@nodata' }, async () => {
    // exe: 0x48F19C — the constructor's last word is all ones, so the canopies
    // are not cut by a FIRE still down (0x490BE6..0x490BF8).
    const { pad, pass } = await rig({ dropping: true })
    pad.hold(FIRE)
    expect(has(pass(), 'cutCanopies')).toBe(false)
    pad.hold()
    pass()
    pad.hold(FIRE)
    expect(has(pass(), 'cutCanopies')).toBe(true)
  })

  test('…and with the computer to open it is a press', { tag: '@nodata' }, async () => {
    // exe: 0x48F1A8 — the player's own word starts at 0 (read at 0x490C04).
    const { pad, pass } = await rig({ dropping: true, computerTurn: true })
    pad.hold(FIRE)
    expect(has(pass(), 'cutCanopies')).toBe(true)
  })

  test('a handover: a press again on the first pass of the turn', { tag: '@nodata' }, async () => {
    // exe: 0x48FBAD — `NextTurn` clears last pass's word.
    const { pad, pass, stand, game } = await rig()
    pass()
    pad.hold(FIRE)
    pass()
    game.handovers++
    stand.dropping = true
    expect(has(pass(), 'cutCanopies')).toBe(true)
    expect(has(pass(), 'cutCanopies')).toBe(false)
  })

  test('…but not from one computer\'s turn into the next', { tag: '@nodata' }, async () => {
    // exe: 0x48FB70..0x48FB7E — `NextTurn` clears the player's own word only
    // when the player's side is next, and 0x4901FC measures against what it
    // held.
    const { pad, pass, stand, game } = await rig({ computerTurn: true })
    pass()
    pad.hold(FIRE)
    pass()
    game.handovers++
    stand.dropping = true
    expect(has(pass(), 'cutCanopies')).toBe(false)
    pad.hold()
    pass()
    pad.hold(FIRE)
    expect(has(pass(), 'cutCanopies')).toBe(true)
  })

  test('the waits any key ends: held is enough, and PAUSE is no key', { tag: '@nodata' }, async () => {
    const { pad, pass, stand } = await rig({ starting: true })
    pass()
    pad.hold(JUMP)
    // exe: 0x4912E0..0x4912EC — START OF TURN takes the word, held or fresh. The
    // engine refuses it until the card has stood its time, so it is offered on.
    expect(has(pass(), 'beginTurn')).toBe(true)
    expect(has(pass(), 'beginTurn')).toBe(true)
    stand.starting = false
    stand.missing = true
    // exe: 0x491085..0x491091.
    expect(has(pass(), 'cutMissedTurn')).toBe(true)
    stand.missing = false
    stand.watching = true
    // exe: 0x491A37..0x491A43.
    expect(has(pass(), 'cutHurtWatch')).toBe(true)
    stand.watching = false
    stand.ending = true
    // exe: 0x490FBF..0x490FCC.
    expect(has(pass(), 'leaveMission')).toBe(true)
    // exe: the test of 0x4000 in each of them.
    expect(endsWait(0x4000, false)).toBe(false)
    expect(endsWait(0x4040, false)).toBe(false)
    // exe: 0x490315..0x490325 — word 15 is dropped while the computer acts.
    expect(endsWait(0x8000, true)).toBe(false)
    expect(endsWait(0x8000, false)).toBe(true)
  })

  test('…PAUSE on the keyboard holds them off a button too, and on a button a fresh press', { tag: '@nodata' }, async () => {
    // exe: 0x4912EA — one word of keys and buttons, and none of it counts while
    // 0x4000 is in it.
    const { pad, controller, pass, stand, pause } = await rig({ starting: true })
    pass()
    controller.press('pause')
    expect(has(pass(), 'pause', true)).toBe(true)
    // The pad's CONTINUE closes the pause with ESC still down.
    pad.hold(FIRE)
    expect(has(pass(), 'pauseVerb', 'select')).toBe(true)
    expect(pause.on).toBe(false)
    pad.hold(JUMP)
    expect(has(pass(), 'beginTurn')).toBe(false)
    stand.starting = false
    stand.watching = true
    // exe: 0x491A41.
    expect(has(pass(), 'cutHurtWatch')).toBe(false)
    stand.watching = false
    stand.starting = true
    controller.release('pause')
    expect(has(pass(), 'beginTurn')).toBe(true)
    // PAUSE's own button down and FIRE pressed under it.
    pad.hold(PAUSE)
    pass()
    pause.on = false
    pad.hold(PAUSE, FIRE)
    expect(has(pass(), 'beginTurn')).toBe(false)
  })

  test('the skill menu: FIRE that chose does not fire what it chose', { tag: '@nodata' }, async () => {
    const { pad, pass, menu } = await rig()
    pass()
    pad.hold(WEAPONS_MENU)
    expect(has(pass(), 'menu', true)).toBe(true)
    // exe: 0x4934B7 — the menu's own button does nothing while it is open.
    pad.hold()
    pass()
    pad.hold(WEAPONS_MENU)
    expect(has(pass(), 'menu')).toBe(false)
    pad.hold(FIRE)
    const chose = pass()
    // exe: 0x493333 — SELECT is FIRE's bit.
    expect(has(chose, 'hold', SKILL.RIFLE)).toBe(true)
    expect(has(chose, 'setFiring', true, true)).toBe(false)
    expect(has(pass(), 'setFiring', true, true)).toBe(false)
    expect(menu.open).toBe(false)
    // exe: 0x4934B7..0x4934F3 — ACTION shuts it with nothing chosen.
    pad.hold(WEAPONS_MENU)
    pass()
    pad.hold(ACTION)
    const shut = pass()
    expect(has(shut, 'menu', false)).toBe(true)
    expect(has(shut, 'hold')).toBe(false)
    expect(has(shut, 'action')).toBe(false)
    expect(has(pass(), 'action'), 'the same press put the weapon away').toBe(false)
  })

  test('the skill menu: a direction pressed is one step and one sound, held it is no more', { tag: '@nodata' }, async () => {
    const { controller, pass, menu } = await rig()
    menu.open = true
    pass()
    const moved = (calls: Call[]): Call[] => calls.filter(([name, what]) => name === 'menuMove' || what === 'menuMoved')
    // exe: 0x493096..0x4930BF up, 0x493143..0x493164 down, 0x4931C2..0x4931EB
    // left, 0x49326D..0x49328E right — a bit of this pass's word that last pass's
    // had not, and the sound comes before the arm looks for a cell: one with
    // nowhere to go is heard as well, which this menu of one skill is.
    for (const [key, dx, dy] of [
      ['walkForward', 0, -1],
      ['walkBack', 0, 1],
      ['turnLeft', -1, 0],
      ['turnRight', 1, 0]
    ] as const) {
      controller.press(key)
      expect(moved(pass()), key).toEqual([['menuMove', dx, dy], ['emit', 'menuMoved']])
      expect(moved(pass()), `${key} held`).toEqual([])
      controller.release(key)
      pass()
    }
    // exe: 0x4931BC — the two axes are asked one after the other, each with its
    // own sound.
    controller.press('walkBack')
    controller.press('turnRight')
    expect(moved(pass())).toHaveLength(4)
  })

  test('…and with no skill in its first cell the menu has no cursor and no sound', { tag: '@nodata' }, async () => {
    const { controller, pass, menu, game } = await rig()
    menu.open = true
    menu.filled = false
    // The pig has gained a skill since the menu was built: its cells are asked
    // and not the kit.
    give(game.currentPig.carrying, SKILL.RIFLE, 1)
    pass()
    controller.press('turnRight')
    // exe: 0x493077..0x49308A — the page's first cell empty goes past all four
    // arms; the SKIP TURN of a pig with nothing is in the last (0x468F13).
    const calls = pass()
    expect(has(calls, 'menuMove')).toBe(false)
    expect(has(calls, 'emit')).toBe(false)
  })

  test('the skill menu: ACTION is heard as the cancel, once, and not with a SELECT', { tag: '@nodata' }, async () => {
    const { pad, pass, menu } = await rig()
    menu.open = true
    pass()
    pad.hold(ACTION)
    // exe: 0x4934B7..0x4934F3 — the cancel's S_OPEN, the menu shut.
    const shut = pass()
    expect(shut.filter(([name]) => name === 'emit')).toEqual([['emit', 'menuCancelled']])
    expect(menu.open).toBe(false)
    expect(has(pass(), 'emit'), 'held').toBe(false)
    pad.hold()
    pass()
    menu.open = true
    pass()
    pad.hold(FIRE, ACTION)
    // exe: 0x4934A6 — a SELECT leaves before BACK is read.
    const both = pass()
    expect(has(both, 'hold', SKILL.RIFLE)).toBe(true)
    expect(has(both, 'emit', 'menuCancelled')).toBe(false)
    expect(menu.open).toBe(false)
  })

  test('the skill menu: what is pressed with PAUSE neither acts nor sounds', { tag: '@nodata' }, async () => {
    for (const key of ['turnRight', 'fire', 'action'] as const) {
      const { controller, pass, menu } = await rig()
      menu.open = true
      pass()
      controller.press('pause')
      controller.press(key)
      // exe: 0x493034..0x493076 — a fresh 0x4000 calls the pause and returns
      // ahead of the four moves, SELECT and BACK.
      expect(pass(), key).toEqual([['pause', true]])
      expect(menu.open, key).toBe(true)
    }
  })

  test('the pause: PAUSE opens and shuts it once a press, FIRE chooses and does not fire', { tag: '@nodata' }, async () => {
    const { pad, pass, pause } = await rig({ sights: true })
    pass()
    pad.hold(PAUSE)
    expect(pass()).toEqual([['pause', true]])
    // Held on, it is one press.
    expect(pass()).toEqual([])
    pad.hold()
    // exe: 0x45DA0B, mode 8 of 0x49049E — the stick is the d-pad here.
    pad.axes = [0, 1]
    expect(pass()).toEqual([['pauseVerb', 'down']])
    expect(pass()).toEqual([])
    pad.axes = [0, 0]
    pass()
    // exe: 0x492118 — FIRE's bit chooses. Held on past the close it is no press
    // (0x491858), and the pad's other buttons are read afresh: AIM is held.
    pad.hold(FIRE, AIM)
    expect(pass()).toEqual([['pauseVerb', 'select']])
    expect(pause.on).toBe(false)
    const after = pass()
    expect(has(after, 'setFiring', true, true)).toBe(false)
    expect(has(after, 'setSighting', true)).toBe(true)
    pad.hold(PAUSE)
    pass()
    pad.hold()
    pass()
    pad.hold(PAUSE)
    expect(pass()).toEqual([['pauseVerb', 'back']])
  })
})

test.describe('whose turn it is', () => {
  test('R2 WHEN two local sides play THEN both use the bindings in force, buttons and keys', { tag: '@nodata' }, async () => {
    const { pad, controller, pass, game } = await rig()
    const { battleKeys, bindings } = await import('../src/renderer/src/input/bindings')
    // exe: 0x485CB9..0x485CFE — every side's controller is set from team 0's
    // words, keys and pad (0x485B2D..0x485B72 in a network game).
    storePad(bindings, FIRE_ROW, 1 << 12)
    storeKey(bindings, FIRE_ROW, 0x24)
    for (const side of ['the first side', 'the second side']) {
      pass()
      pad.hold(12)
      expect(has(pass(), 'setFiring', true, true), `the button on ${side}'s turn`).toBe(true)
      pad.hold()
      pass()
      for (const action of battleKeys({ code: 'KeyJ' })) controller.tap(action)
      expect(has(pass(), 'setFiring', true, true), `the key on ${side}'s turn`).toBe(true)
      game.handovers++
    }
  })

  test('the computer\'s turn: PAUSE and the canopies, and nothing else', { tag: '@nodata' }, async () => {
    const { pad, pass, stand } = await rig({ computerTurn: true })
    pass()
    pad.hold(JUMP, FIRE, WEAPONS_MENU)
    expect(pass()).toEqual([])
    pad.hold()
    pass()
    stand.dropping = true
    pad.hold(FIRE)
    // exe: 0x490C04..0x490C12.
    expect(pass()).toEqual([['cutCanopies']])
    // exe: 0x490398..0x4903C1.
    pad.hold(PAUSE)
    expect(pass()).toEqual([['pause', true]])
  })

  test('a button held through another machine\'s turn is a press on this one\'s first', { tag: '@nodata' }, async () => {
    // exe: 0x48FBAD — `NextTurn` empties the word for every turn; the full one
    // (0x48F19C) is the battle's first pass alone.
    const { pad, pass, turn, game, stand } = await rig()
    turn.ours = false
    pad.hold(FIRE)
    pass()
    turn.ours = true
    game.handovers = 1
    stand.dropping = true
    expect(has(pass(), 'cutCanopies')).toBe(true)
    expect(has(pass(), 'cutCanopies')).toBe(false)
  })

  test('another machine\'s turn: nothing, and this one\'s goes on the tape', { tag: '@nodata' }, async () => {
    const { createCommandTape, tapedBattle } = await import('../src/renderer/src/input/commandTape')
    const tape = createCommandTape()
    const { pad, pass, turn, game } = await rig({}, (battle) => tapedBattle(battle, tape))
    turn.ours = false
    pad.hold(FIRE, JUMP)
    expect(pass()).toEqual([])
    expect(tape.take()).toEqual([])
    pad.hold()
    pass()
    turn.ours = true
    game.handovers++
    pass()
    tape.take()
    pad.hold(FIRE, JUMP)
    pass()
    // The other machines play the calls: the pad has no way round them.
    const kinds = tape.take().map((command: BattleCommand) => command.c as string)
    expect(kinds).toEqual(expect.arrayContaining(['jump', 'firing']))
  })
})

test('a pass measured against the last one', { tag: '@nodata' }, () => {
  const battle = {}
  const turn = { battle, handovers: 0, computer: false }
  const pad = new BattlePad()
  // exe: 0x48F19C — all ones, so the first pass presses nothing.
  expect(pad.pass(0x20, 0, turn)).toEqual({ held: 0x20, fresh: 0 })
  expect(pad.pass(0x60, 0, turn)).toEqual({ held: 0x60, fresh: 0x40 })
  // …and the keys are of the same word.
  expect(pad.pass(0, 0x20, turn)).toEqual({ held: 0, fresh: 0 })
  expect(pad.pass(0x20, 0x20, turn)).toEqual({ held: 0x20, fresh: 0 })
  // exe: 0x48FBAD.
  expect(pad.pass(0x20, 0, { ...turn, handovers: 1 })).toEqual({ held: 0x20, fresh: 0x20 })
  // Another battle opens the same way as the first.
  expect(pad.pass(0x8020, 0, { ...turn, battle: {} })).toEqual({ held: 0x8020, fresh: 0 })
})

test.describe('R3 the front end\'s own pad words', () => {
  test('WHEN the program starts THEN words 14 and 15 are swapped in them alone', { tag: '@nodata' }, () => {
    // exe: 0x45DDD8, 0x45DDE1 — 0x0200 in word 14 and 0x0100 in 15; the globals
    // the other way round (0x482417, 0x482420).
    expect(CONTROLLER_PAD_DEFAULTS.slice(14)).toEqual([0x0200, 0x0100])
    expect(CONTROLLER_PAD_DEFAULTS.slice(0, 14)).toEqual(PAD_DEFAULTS.slice(0, 14))
    const bindings = defaultBindings()
    expect(bindings.frontEndPad).toEqual(CONTROLLER_PAD_DEFAULTS)
    expect(bindings.pad.slice(14)).toEqual([0x0100, 0x0200])
    // exe: 0x418376 — in the menus the two only hold off the next press.
    for (const button of [8, 9]) {
      const menus = new MenuPad()
      const screen = { capturing: false, controllerSetup: false }
      const word = padBits(bindings.frontEndPad, 1 << button)
      expect(word).toBe(button === 9 ? 0x4000 : 0x8000)
      expect(menus.poll(word, screen)).toBeNull()
      expect(menus.poll(word | 0x20, screen)).toBeNull()
      expect(menus.poll(0, screen)).toBeNull()
      expect(menus.poll(0x20, screen)).toBe(MenuPress.Select)
    }
  })

  test('they become the ones in force after a battle, a LOAD and a button bound', { tag: '@nodata' }, () => {
    // exe: 0x42702C, 0x4271AA.
    const back = defaultBindings()
    enterFromBattle(back)
    expect(back.frontEndPad).toEqual(PAD_DEFAULTS)
    // exe: 0x42E2FD — FIRE // SELECT on button 13 selects in the menus at once.
    const bound = defaultBindings()
    storePad(bound, FIRE_ROW, 1 << 13)
    expect(bound.frontEndPad).toEqual(bound.pad)
    // A key bound leaves them alone: 0x42E1D0..0x42E25F has no such copy.
    const keyed = defaultBindings()
    storeKey(keyed, FIRE_ROW, 0x24)
    expect(keyed.frontEndPad).toEqual(CONTROLLER_PAD_DEFAULTS)
    // exe: 0x42C4D8 — and a LOAD after anything was bound copies nothing here
    // (0x42C4E2..0x42C503).
    loadBindings(keyed, bound)
    expect(keyed.frontEndPad).toEqual(CONTROLLER_PAD_DEFAULTS)
    const loaded = defaultBindings()
    loadBindings(loaded, bound)
    expect(loaded.frontEndPad).toEqual(bound.pad)
  })

  test('the menus are worked through them', { tag: '@nodata' }, async () => {
    const { bindings } = await import('../src/renderer/src/input/bindings')
    const { createMenuPad } = await import('../src/renderer/src/input/menuPad')
    const { probePad } = await import('../src/renderer/src/input/pad')
    Object.assign(bindings, defaultBindings())
    // Told apart from the ones in force by a button of their own.
    bindings.frontEndPad[5] = 1 << 13
    const pad = new FakePad()
    plugged = [pad]
    probePad()
    const heard: string[] = []
    const menus = createMenuPad({
      screen: () => ({ capturing: false, controllerSetup: false }),
      held: () => false,
      capture: () => {},
      press: (action) => heard.push(action)
    })
    pad.hold(FIRE)
    menus.pass()
    pad.hold()
    menus.pass()
    expect(heard).toEqual([])
    pad.hold(13)
    menus.pass()
    expect(heard).toEqual(['menuSelect'])
    Object.assign(bindings, defaultBindings())
  })
})
