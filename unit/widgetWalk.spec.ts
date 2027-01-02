// PHASE 001 (menus) — A WIDGET'S WALK (#1612): a frame a tick to the one it was
// asked for, and what each screen has waiting on it. The widget alone first
// (ui/frames.ts), then the real screens with no window (frontendPictures.ts).
//
// `[exe]`, the disasm repo's `frontend/screen-layout-draw-code.md`: 0x423E10
// asks, 0x41FEC0 walks, and a screen's update runs before the walk (0x42791C),
// so what an update waits for it sees on the tick after the walk got there.

import { expect } from '@playwright/test'

import { LAMP_BLINK, widget } from '../src/renderer/src/ui/frames'
import type { Widget } from '../src/renderer/src/ui/frames'
import { canvas, changes, context, drawnBy, faceOf, listen, placeOf, startClock, step, steps, test, until } from './frontendPictures'
import type { Drawn } from './frontendPictures'

const nothing = (): void => undefined

/** The frame after each of `count` ticks, starred on the one that answers it
 * has arrived. */
const walk = (one: Widget, count: number): string[] =>
  Array.from({ length: count }, () => {
    const arrived = one.tick()
    return `${one.frame()}${arrived ? '*' : ''}`
  })

test.describe('the widget', () => {
  test('#1612 R1 it shows every frame between, one a tick, and stops on the one asked for', { tag: '@nodata' }, () => {
    const one = widget(0)
    // exe: 0x423E10 writes no frame; 0x41FF5A, a step up, and 0x41FF74, down.
    one.goTo(6)
    expect(one.frame()).toBe(0)
    expect(walk(one, 8)).toEqual(['1', '2', '3', '4', '5', '6*', '6', '6'])
    one.goTo(0)
    expect(walk(one, 8)).toEqual(['5', '4', '3', '2', '1', '0*', '0', '0'])
    // exe: 0x425A8D — below nought like any other.
    one.goTo(-3)
    expect(walk(one, 4)).toEqual(['-1', '-2', '-3*', '-3'])
  })

  test('#1612 R1 it is busy from the ask to the tick after it has arrived', { tag: '@nodata' }, () => {
    const one = widget(0)
    const busy = (): boolean[] =>
      Array.from({ length: 4 }, () => {
        one.tick()
        return one.walking()
      })
    one.goTo(2)
    expect(one.walking()).toBe(true)
    // exe: 0x41FF0C loads the counter on the landing step too, and 0x41FF8C
    // clears it on the next.
    expect(busy()).toEqual([true, true, false, false])
    // exe: 0x423E50 — loaded for the frame it is on as well.
    one.goTo(2)
    expect(one.walking()).toBe(true)
    expect(busy()).toEqual([false, false, false, false])
  })

  test('#1612 R1 asked again on its way it turns from where it is', { tag: '@nodata' }, () => {
    const one = widget(0)
    one.goTo(11)
    walk(one, 3)
    one.goTo(1)
    expect(walk(one, 3)).toEqual(['2', '1*', '1'])
    // exe: 0x425262 — one asked on every tick gets there as well.
    const panel: string[] = []
    for (let tick = 0; tick < 5; tick++) {
      one.goTo(4)
      panel.push(...walk(one, 1))
    }
    expect(panel).toEqual(['2', '3', '4*', '4', '4'])
    // And one whose target moves on every tick is there when it stops moving.
    for (let to = 5; to < 9; to++) {
      one.goTo(to)
      walk(one, 1)
    }
    expect(one.frame()).toBe(8)
  })

  test('#1612 UNCHANGED a script keeps its beats, and one put on a frame is there', { tag: '@nodata' }, () => {
    const lamp = widget(0)
    lamp.play(LAMP_BLINK)
    const round = [lamp.frame(), ...Array.from({ length: 16 }, () => (lamp.tick(), lamp.frame()))]
    // exe: 0x4C0A78 at cursor 8 — 1/1, 2/10, 1/1, 0/5, and round.
    expect(round).toEqual([1, ...Array.from({ length: 10 }, () => 2), 1, 0, 0, 0, 0, 0])
    lamp.tick()
    expect(lamp.frame()).toBe(1)
    lamp.set(0)
    expect([lamp.frame(), lamp.walking(), lamp.scripted()]).toEqual([0, false, false])
    expect(walk(lamp, 2)).toEqual(['0', '0'])
  })
})

test.describe('the MAIN MENU', () => {
  const menu = async (onNewGame = nothing) => {
    const { initMenu } = await import('../src/renderer/src/ui/menu')
    const { controller } = await import('../src/renderer/src/input/controller')
    const { Way } = await import('../src/renderer/src/ui/way')
    const told = await listen()
    const screen = initMenu({ onNewGame, onMultiPlayer: nothing, onOptions: nothing, onQuit: nothing, back: () => null, onAssets: nothing })
    await screen.load()
    const enter = (way: (typeof Way)[keyof typeof Way]): void => {
      screen.enter(way)
      startClock()
    }
    const clicks = (): number => told.filter(({ name }) => name === 'INDU006').length
    return { screen, controller, enter, clicks, Way }
  }

  test('#1612 R1 the plates turn over a picture a tick, in and out', { tag: '@nodata' }, async () => {
    let gone = false
    const { screen, controller, enter, Way } = await menu(() => void (gone = true))
    enter(Way.Forward)
    const arrival = faceOf(until('the menu stands', () => !screen.flipping()), /^chose/)
    // exe: 0x423F75 — from frame 2 to 6, which is the first of six again.
    expect(changes(arrival)).toEqual(['chose3', 'chose4', 'chose5', 'chose6', 'chose1'])
    for (const face of ['chose4', 'chose5', 'chose6']) expect(arrival.filter((one) => one === face), face).toHaveLength(1)
    controller.tap('menuSelect')
    // exe: 0x4254F5..0x425507 — put on 0 and asked for 3, where it stays.
    expect(faceOf(steps(5), /^chose/)).toEqual(['chose2', 'chose3', 'chose4', 'chose4', 'chose4'])
    steps(40)
    await Promise.resolve()
    expect(gone).toBe(true)
    screen.leave()
  })

  test('#1612 R2 the needle sweeps to the lit row and clicks once, as it arrives', { tag: '@nodata' }, async () => {
    const { screen, controller, enter, clicks, Way } = await menu()
    enter(Way.Forward)
    until('the menu stands', () => !screen.flipping())
    expect(clicks()).toBe(0)
    // exe: 0x427CC8..0x427CE2 — the last row's frame is 11; 0x41F1A8 — the click.
    controller.tap('menuUp')
    const sweep = faceOf(steps(10), /^dial/)
    expect(sweep).toEqual(Array.from({ length: 10 }, (_, at) => `dial${String(at + 2).padStart(4, '0')}`))
    expect(clicks(), 'two rows passed on the way').toBe(0)
    expect(faceOf(steps(3), /^dial/)).toEqual(['dial0012', 'dial0012', 'dial0012'])
    expect(clicks()).toBe(1)
    // Moved on twice before it gets there: still the one click, at the end.
    controller.tap('menuUp')
    steps(2)
    controller.tap('menuUp')
    expect(faceOf(steps(6), /^dial/)).toEqual(['dial0009', 'dial0008', 'dial0007', 'dial0006', 'dial0005', 'dial0005'])
    expect(clicks()).toBe(2)
    screen.leave()
  })

  test('#1612 a menu left with its needle on the way finishes the sweep when it is come back to', { tag: '@nodata' }, async () => {
    const { screen, controller, enter, clicks, Way } = await menu()
    enter(Way.Forward)
    until('the menu stands', () => !screen.flipping())
    controller.tap('menuDown')
    steps(2)
    screen.leave()
    enter(Way.Unlinked)
    const shown = faceOf(until('the menu stands', () => !screen.flipping()), /^dial/)
    expect(changes(shown)).toEqual(['dial0002', 'dial0003', 'dial0004', 'dial0005'])
    expect(clicks()).toBe(1)
    screen.leave()
  })
})

test.describe('ARE YOU SURE?', () => {
  const box = async () => {
    const { initConfirmBox, SURE_QUIT } = await import('../src/renderer/src/ui/confirmBox')
    const { controller } = await import('../src/renderer/src/input/controller')
    const told = await listen()
    const gone: string[] = []
    const say = (word: string) => (): void => void gone.push(word)
    const screen = initConfirmBox(SURE_QUIT, { onYes: say('yes'), onNo: say('no'), onBack: say('back'), onEscape: null })
    await screen.load()
    screen.enter()
    startClock()
    const arrival = until('the box stands', () => !screen.flipping())
    // And its words are up: ten a tick, from 100 (exe: 0x42473E).
    steps(10)
    const sounds = (): string[] => told.splice(0).map(({ name }) => name)
    /** How many ticks the panel stands still before the pieces launch. */
    const held = (shown: Drawn[][]): number => {
      const at = shown.map((tick) => placeOf(tick.find(({ art }) => art === 'info1')!).x)
      return at.findIndex((x) => x !== at[0])
    }
    return { screen, controller, arrival, gone, sounds, held }
  }

  test('#1612 R1 the box and its band turn a picture a tick, in and out, and the leave waits for the dial', { tag: '@nodata' }, async () => {
    const { screen, controller, arrival, sounds, held } = await box()
    // exe: 0x4246DB — to frame 6; 0x42470F — the band from 3 to 0.
    expect(faceOf(arrival.slice(0, 7), /^yes(no\d+)?$/)).toEqual(['yesno02', 'yesno03', 'yesno04', 'yesno05', 'yesno06', 'yes', 'yes'])
    expect(faceOf(arrival.slice(0, 4), /^name\d/)).toEqual(['name2', 'name1', 'name0', 'name0'])
    // exe: 0x41F55F.
    expect(sounds()).toEqual(['INDU008'])
    // exe: 0x427E69 — the dial to frame 6; 0x41F515, its click.
    controller.tap('menuRight')
    expect(faceOf(steps(7), /^yesdial/)).toEqual([2, 3, 4, 5, 6, 7, 7].map((at) => `yesdial${at}`))
    expect(sounds()).toEqual(['CLICK1'])

    controller.tap('menuSelect')
    const leave = steps(16)
    // exe: 0x425A50 — four ticks for the words; 0x425A9F..0x425AC8 — three for
    // the dial, 6 to 3; and the launchers only from the tick that finds it there.
    expect(held(leave)).toBe(4 + 3)
    expect(changes(faceOf(leave.slice(0, 7), /^yesdial/))).toEqual(['yesdial7', 'yesdial6', 'yesdial5', 'yesdial4'])
    // exe: 0x425A8D — the band on round to -3, with the dial.
    expect(faceOf(leave.slice(3, 8), /^name\d/)).toEqual(['name0', 'name5', 'name4', 'name3', 'name3'])
    // exe: 0x425B43 — and the box back over, with the launch.
    expect(faceOf(leave.slice(6, 14), /^yes(no\d+)?$/)).toEqual(['yes', 'yesno06', 'yesno05', 'yesno04', 'yesno03', 'yesno02', 'yesno01', 'yesno01'])
    // exe: 0x41F50C, 0x41F556 — each builder's sound is for any frame asked for.
    expect(sounds()).toEqual(['CLICK1', 'INDU008'])
    screen.leave()
  })

  test('#1612 an answer taken with the dial on its way still leaves, and once', { tag: '@nodata' }, async () => {
    const { screen, controller, gone, held } = await box()
    controller.tap('menuRight')
    step()
    controller.tap('menuSelect')
    // Dropped: the box is leaving.
    controller.tap('menuRight')
    controller.tap('menuSelect')
    const leave = steps(20)
    // exe: 0x425AAC — refused while it walks: four ticks of the words with the
    // dial going on to 5, one to 6, one at rest, three back to 3.
    expect(held(leave)).toBe(4 + 1 + 1 + 3)
    steps(40)
    await Promise.resolve()
    expect(gone).toEqual(['no'])
    screen.leave()
  })
})

test.describe('CONTROLLER SETUP', () => {
  const poster = async () => {
    const { initControllerSetup } = await import('../src/renderer/src/ui/controllerSetup')
    const { controller } = await import('../src/renderer/src/input/controller')
    await listen()
    const gone: string[] = []
    const screen = initControllerSetup({ onBack: () => void gone.push('back'), onEscape: () => void gone.push('escape') })
    await screen.load()
    screen.enter()
    startClock()
    return { screen, controller, gone }
  }
  const SHEETS = ['pckey000', 'pckey001', 'pckey002', 'pckey003', 'pckey004', 'pckey006', 'pckey005']

  test('#1612 R1 the poster unrolls a picture a tick, and rolls up once it is past 400', { tag: '@nodata' }, async () => {
    const { screen, controller, gone } = await poster()
    // exe: 0x42515A — frame 6 of widget 0.
    expect(faceOf(steps(7), /^pckey/)).toEqual([...SHEETS.slice(1), 'pckey005'])
    until('the poster hangs', () => !screen.flipping())
    controller.tap('menuBack')
    const leave = until('the poster is gone', () => screen.phase() === 'gone')
    // exe: 0x42634B..0x426361 and 0x426381 — asked for 0, and the leave is not
    // done before it is there.
    expect(changes(faceOf(leave, /^pckey/))).toEqual([...SHEETS].reverse())
    await Promise.resolve()
    expect(gone).toEqual(['back'])
    screen.leave()
  })

  test('#1612 ESC with the poster half unrolled: it unrolls, rolls up and is gone', { tag: '@nodata' }, async () => {
    const { screen, controller, gone } = await poster()
    steps(2)
    controller.tap('menuEscape')
    const leave = until('the poster is gone', () => screen.phase() === 'gone')
    // exe: 0x426342 — refused while it walks.
    expect(changes(faceOf(leave, /^pckey/))).toEqual([...SHEETS.slice(3), ...SHEETS.slice(0, -1).reverse()])
    await Promise.resolve()
    expect(gone).toEqual(['escape'])
    screen.leave()
  })
})

test.describe('SAVE ARMY', () => {
  const slots = async () => {
    const { initSaveScreen } = await import('../src/renderer/src/ui/slotScreen')
    const { controller } = await import('../src/renderer/src/input/controller')
    await listen()
    const gone: string[] = []
    const screen = initSaveScreen({ onSave: nothing, onBack: () => void gone.push('back'), onEscape: () => void gone.push('escape') })
    await screen.load()
    screen.enter()
    startClock()
    return { screen, controller, gone }
  }
  const PANEL = ['pcsvinf0', 'pcsvinf1', 'pcsvinf2', 'pcsvinf3', 'pcsvinf4']
  const heights = (shown: Drawn[][]): number[] => shown.map((tick) => placeOf(tick.find(({ art }) => art === 'pcsav')!).y)

  test('#1612 R1 the panel opens a picture a tick, and the screen falls once it has rolled shut', { tag: '@nodata' }, async () => {
    const { screen, controller, gone } = await slots()
    // exe: 0x425262 — frame 4, asked for on every tick.
    expect(faceOf(steps(5), /^pcsvinf/)).toEqual([...PANEL.slice(1), 'pcsvinf4'])
    until('the slots stand', () => !screen.flipping())
    const stood = heights([step()])[0]
    controller.tap('menuBack')
    const leave = steps(8)
    expect(faceOf(leave, /^pcsvinf/)).toEqual([...PANEL.slice(0, -1).reverse(), ...Array.from({ length: 4 }, () => 'pcsvinf0')])
    // exe: 0x426427..0x42644A — four ticks for its four frames, and the launch
    // from the tick that finds it on 0.
    expect(heights(leave).findIndex((y) => y !== stood)).toBe(4)
    steps(60)
    await Promise.resolve()
    expect(gone).toEqual(['back'])
    screen.leave()
  })

  test('#1612 ESC with the panel half open: it opens, rolls shut and the screen is left', { tag: '@nodata' }, async () => {
    const { screen, controller, gone } = await slots()
    steps(2)
    controller.tap('menuEscape')
    // exe: 0x426410 — refused while it walks.
    expect(changes(faceOf(steps(8), /^pcsvinf/))).toEqual([...PANEL.slice(3), ...PANEL.slice(0, -1).reverse()])
    steps(60)
    await Promise.resolve()
    expect(gone).toEqual(['escape'])
    screen.leave()
  })
})

test.describe('VOLUME CONTROL', () => {
  const MASTER = 7
  const SFX = 4
  const panel = async () => {
    const { initVolumeControl } = await import('../src/renderer/src/ui/volumeControl')
    const { armySound } = await import('../src/renderer/src/audio/armySound')
    const { loadFrontend } = await import('../src/renderer/src/ui/barScreen')
    const { lit, off } = await loadFrontend()
    Object.assign(armySound, { master: MASTER, sfx: SFX })
    const volume = initVolumeControl(canvas)
    await volume.load()
    const tick = (): Drawn[] => {
      volume.tick({ pull: nothing } as unknown as Parameters<typeof volume.tick>[0])
      return drawnBy(() => volume.draw(context, { lit, off }))
    }
    volume.open()
    return { volume, tick }
  }
  const tops = (shown: Drawn[][]): number[] =>
    shown.flatMap((tick) => tick.filter(({ art }) => art === 'vol00').map((one) => placeOf(one).y))

  test('#1612 R1 the panel sinks once both knobs have walked home', { tag: '@nodata' }, async () => {
    const { volume, tick } = await panel()
    until('the panel stands', () => !volume.flipping(), tick)
    const stood = tops([tick()])[0]
    volume.handle('menuBack')
    const leave = until('the panel is gone', () => volume.phase() === 'closed', tick)
    // exe: 0x4261E9, 0x426206 — asked for 0, a step a tick; 0x426228..0x42623A —
    // both at 0 before the launch.
    expect(tops(leave).findIndex((y) => y !== stood)).toBe(MASTER)
  })

  test('#1612 closed with the knobs on their way out, they get there, come home and the panel goes', { tag: '@nodata' }, async () => {
    const { volume, tick } = await panel()
    tick()
    tick()
    volume.handle('menuBack')
    const leave = until('the panel is gone', () => volume.phase() === 'closed', tick)
    const at = tops(leave)
    // exe: 0x4261D5, 0x4261F2 — refused while it walks: five on to 7, one at
    // rest, seven home.
    expect(at.findIndex((y) => y !== at[0])).toBe(MASTER - 2 + 1 + MASTER)
  })
})

test.describe('the pig menu', () => {
  const menu = async () => {
    const { initPigMenu, SIDE_PIG_MENU } = await import('../src/renderer/src/ui/pigMenu')
    const { loadSprites } = await import('../src/renderer/src/ui/sprites')
    const { loadFrontend } = await import('../src/renderer/src/ui/barScreen')
    const { tellingBank } = await import('./listening')
    const { plain } = await loadFrontend()
    const sprites = await loadSprites(['swap', 'swap01', 'swap02', 'swap03'])
    const { bank, told } = tellingBank()
    const pigs = initPigMenu(SIDE_PIG_MENU, { onSwap: nothing, onRename: nothing, promotion: null })
    pigs.use(bank)
    pigs.open(0, 0)
    const tick = (): Drawn[] => {
      pigs.tick()
      return drawnBy(() => pigs.draw(context, sprites, plain))
    }
    until('the plaque stands', () => !pigs.flipping(), tick)
    const clicks = (): number => told.filter(({ name }) => name === 'CLICK1').length
    return { pigs, tick, clicks }
  }
  const medallion = (shown: Drawn[]): number => placeOf(shown.find(({ art }) => /^swap0/.test(art))!).y

  test('#1612 R1 the medallion slides two steps a row and clicks as it arrives', { tag: '@nodata' }, async () => {
    const { pigs, tick, clicks } = await menu()
    const first = medallion(tick())
    pigs.handle('menuDown')
    // exe: 0x427FE1..0x427FF4 — frame 2 a row, 16 pixels a frame.
    expect(medallion(tick()) - first).toBe(16)
    expect(clicks()).toBe(0)
    const landed = tick()
    expect(medallion(landed) - first).toBe(32)
    // exe: 0x41F870..0x41F882 — the blink from its first beat, and the click.
    expect(faceOf([landed], /^swap0/)).toEqual(['swap02'])
    expect(clicks()).toBe(1)
  })

  test('#1612 down and up before a tick leaves the medallion where it was, blinking', { tag: '@nodata' }, async () => {
    const { pigs, tick, clicks } = await menu()
    pigs.handle('menuDown')
    pigs.handle('menuUp')
    const shown = Array.from({ length: 12 }, tick)
    // exe: 0x41FF8C — asked back before it has stepped, it lands nowhere, and
    // only a step dims the shade (0x41F88F).
    expect(clicks()).toBe(0)
    expect(new Set(faceOf(shown, /^swap0/))).toEqual(new Set(['swap02', 'swap03']))
  })
})

test('#1612 an action of the squad lit again while its lamp dims blinks at once', { tag: '@nodata' }, async () => {
  const { initPlayerScreen } = await import('../src/renderer/src/ui/playerScreen')
  const { controller } = await import('../src/renderer/src/input/controller')
  const { Way } = await import('../src/renderer/src/ui/way')
  const { newSquad } = await import('../src/lib/game/roster')
  await listen()
  const screen = initPlayerScreen({
    onStart: nothing,
    onSaveTeam: nothing,
    onBack: nothing,
    onEscape: nothing,
    promote: () => ({ kind: 'none' }),
    careerPick: () => false,
    swap: nothing,
    rename: nothing,
    afterRecord: () => false,
    hint: () => false
  })
  await screen.load()
  screen.show(newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [0, 1, 2, 3, 4, 5, 6, 7], 0), 'TEAM', 0, 'CAMP')
  screen.enter(Way.Forward)
  startClock()
  // START MISSION's own, the first of the two rows drawn.
  const lamp = (shown: Drawn[][]): (string | null)[] => faceOf(shown, /^lit\d$/)
  until('the lamp is at its brightest', () => lamp([step()])[0] === 'lit3')
  controller.tap('menuDown')
  // exe: 0x41F75A..0x41F7BB and the walk - a step dimmer on the tick.
  expect(lamp([step()])).toEqual(['lit2'])
  controller.tap('menuUp')
  // exe: 0x41F837..0x41F843 - the script from its first beat, one tick long.
  expect(lamp(steps(11))).toEqual([...Array.from({ length: 10 }, () => 'lit3'), 'lit2'])
  screen.leave()
})
