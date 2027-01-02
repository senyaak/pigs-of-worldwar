// PHASE 002 — THE PREGAME CARD over a level GENERATE made (#890): which battle
// opens on it, what runs under it, its keys through the battle's own input pass,
// its sounds, where it stands on the screen, and the codes GENERATE ANOTHER
// makes. The card over a real level is `e2e/001/pregame-card.spec.ts`.
//
// The source is `turns/pregame-card.md` in the disasm repo, its addresses beside
// each value.

import { expect, test } from '@playwright/test'

import { Species } from '../src/lib/game/animals'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { PigSpawn } from '../src/lib/game/game'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import { DEFAULT_STATES } from '../src/lib/game/generated/customLevel'
import { FrontendRandom } from '../src/lib/game/generated/frontendRandom'
import { launchFromCode, launchFromCustom } from '../src/lib/game/generated/launch'
import { anotherCode, codeGlyphs } from '../src/lib/game/generated/levelCode'
import { DISPLAY_MODES } from '../src/lib/game/launchSettings'
import { DropLift } from '../src/lib/game/parachute'
import { EMPTY_WORD, PREGAME_BAND_ALPHA, PREGAME_GREY, PregameItem, codeShown, opensOnCard, pregamePass } from '../src/lib/game/pregameCard'
import type { PregameInput, PregameWord } from '../src/lib/game/pregameCard'
import type { Action } from '../src/renderer/src/input/actions'
import type { PigPlate } from '../src/renderer/src/contracts/overlay'
import type { HudState } from '../src/renderer/src/ui/hud'
import { dashboardAt, standInForTheBrowser } from './dashboardRecorder'
import type { Drawn } from './dashboardRecorder'
import { terrain, terrainBlocks } from './fixture'
import { sources } from './standInAudio'

const CODED = launchFromCode('ABCDEFGHIJK', DEFAULT_STATES)
const CUSTOM = launchFromCustom(DEFAULT_STATES, new FrontendRandom())

interface Bench {
  game: Game
  engine: Engine
  heard: BattleEvent[]
  kinds(): BattleEvent['kind'][]
  step(count?: number): void
}

/** Two sides on flat ground, the battle opening on the card or not. */
const bench = (
  { pregame = true, computer = [] as number[], drop }: { pregame?: boolean; computer?: number[]; drop?: DropLift } = {}
): Bench => {
  const at = (x: number): PigSpawn => (drop === undefined ? { x, z: 0 } : { x, z: 0, drop })
  const game = new Game(
    {
      players: [
        { name: 'A', pigNames: ['a'] },
        { name: 'B', pigNames: ['b'] }
      ],
      spawns: [at(0), at(4096)]
    },
    2
  )
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'GENMUD',
      parachutes: drop !== undefined
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => computer.includes(side),
    pregame
  })
  return {
    game,
    engine,
    heard,
    kinds: () => heard.map((event) => event.kind),
    step(count = 1) {
      for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
    }
  }
}

/** A pass of the acting side's word alone. */
const acting = (word: Partial<PregameWord>): PregameInput => ({ acting: { ...EMPTY_WORD, ...word }, waiting: EMPTY_WORD })
const FIRE = acting({ freshFire: true })
const RIGHT = acting({ right: true, freshRight: true })

/** The battle's own input pass over a bench, driven by the keys. */
const keysOf = async ({ engine, game }: Bench) => {
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
  const { createBattleInput } = await import('../src/renderer/src/input/battleInput')
  const { controller } = await import('../src/renderer/src/input/controller')
  const { createSkillMenu } = await import('../src/renderer/src/ui/skillMenu')
  controller.releaseAll()
  const pause = { on: false, verbs: [] as string[] }
  const input = createBattleInput({
    battle: () => engine.battle,
    game: () => game,
    emit: () => {},
    skills: createSkillMenu(),
    hold: () => {},
    up: () => true,
    drives: () => true,
    chatKey: () => {},
    paused: () => pause.on,
    togglePause: () => {
      pause.on = !pause.on
    },
    pauseVerb: (verb) => {
      pause.verbs.push(verb)
      pause.on = false
    }
  })
  return {
    pause,
    controller,
    poll: () => input.poll(),
    /** One press and its release, a pass each. */
    tap(action: Action) {
      controller.press(action)
      input.poll()
      controller.release(action)
      input.poll()
    }
  }
}

test.describe('which battle opens on it', () => {
  test('a coded level and a custom one do; a listed level and a network battle do not', { tag: '@nodata' }, () => {
    // exe: 0x48F351..0x48F370 — source 1 or 2, and no network game.
    expect(opensOnCard(CODED, false)).toBe(true)
    expect(opensOnCard(CUSTOM, false)).toBe(true)
    expect(opensOnCard(null, false)).toBe(false)
    expect(opensOnCard(CODED, true)).toBe(false)
  })

  test('every other battle goes straight to its first turn, its animals with it', { tag: '@nodata' }, () => {
    const { engine, kinds, step } = bench({ pregame: false })
    step()
    expect(engine.snapshot().pregame).toBeNull()
    expect(kinds()).toContain('turnBegan')
    expect(engine.animals.all().length).toBe(30)
  })
})

test.describe('R3, R4 the pass', () => {
  const pass = (lit: PregameItem, word: Partial<PregameWord>) => pregamePass(lit, acting(word))

  test('LEFT and RIGHT step without wrapping, and toward the lit item do nothing', { tag: '@nodata' }, () => {
    const { Play, Another } = PregameItem
    // exe: 0x490976..0x490B71.
    expect(pass(Play, { right: true, freshRight: true })).toEqual({ lit: Another, moved: true, taken: null })
    expect(pass(Another, { left: true, freshLeft: true })).toEqual({ lit: Play, moved: true, taken: null })
    expect(pass(Play, { left: true, freshLeft: true })).toEqual({ lit: Play, moved: false, taken: null })
    expect(pass(Another, { right: true, freshRight: true })).toEqual({ lit: Another, moved: false, taken: null })
    // …held is no press, and both held are neither.
    expect(pass(Play, { right: true })).toEqual({ lit: Play, moved: false, taken: null })
    expect(pass(Play, { left: true, right: true, freshRight: true })).toEqual({ lit: Play, moved: false, taken: null })
  })

  test('FIRE takes the item lit after the move of the same pass', { tag: '@nodata' }, () => {
    // exe: 0x490976..0x490B71.
    expect(pass(PregameItem.Play, { freshFire: true }).taken).toBe(PregameItem.Play)
    expect(pass(PregameItem.Play, { right: true, freshRight: true, freshFire: true })).toEqual({
      lit: PregameItem.Another,
      moved: true,
      taken: PregameItem.Another
    })
  })

  test('the waiting players\' LEFT and RIGHT are read when the acting word holds neither, their FIRE always', { tag: '@nodata' }, () => {
    const waiting = { ...EMPTY_WORD, right: true, freshRight: true, freshFire: true }
    // exe: 0x490A36..0x490AC7, and 0x490ACE..0x490AF4 for FIRE.
    expect(pregamePass(PregameItem.Play, { acting: EMPTY_WORD, waiting })).toEqual({
      lit: PregameItem.Another,
      moved: true,
      taken: PregameItem.Another
    })
    expect(pregamePass(PregameItem.Play, { acting: { ...EMPTY_WORD, right: true }, waiting })).toEqual({
      lit: PregameItem.Play,
      moved: false,
      taken: PregameItem.Play
    })
  })
})

test.describe('R5 under the card', () => {
  test('there is no turn and its clock stands, while the world steps', { tag: '@nodata' }, () => {
    const { engine, game, kinds, step } = bench()
    const seconds = game.timeLeft
    // Longer than START OF TURN's card ever stands.
    step(Math.ceil(30 / STEP_SECONDS))
    expect(engine.snapshot().pregame).toBe(PregameItem.Play)
    expect(kinds()).not.toContain('turnBegan')
    expect(game.timeLeft).toBe(seconds)
    expect(game.starting).toBe(true)
    expect(engine.snapshot().clockTick).toBeNull()
    // …the battle clock runs in every mode (`[0x520878]`).
    expect(engine.snapshot().clock).toBeGreaterThanOrEqual(2999)
  })

  test('the canopies come down, and FIRE cuts none of them', { tag: '@nodata' }, () => {
    const { engine, step } = bench({ drop: DropLift.Built })
    step()
    const heights = (): number[] => engine.snapshot().pigs.map((pig) => pig.y)
    const [before] = heights()
    engine.battle.cutCanopies()
    step(5)
    expect(engine.dropIn.state().pigs.map((pig) => pig.canopy)).toEqual([true, true])
    // Y is down.
    expect(heights()[0]).toBeGreaterThan(before)
    // The cut asked for under the card is not kept for the battle.
    engine.battle.pregamePass(FIRE)
    step()
    expect(engine.dropIn.state().pigs.map((pig) => pig.canopy)).toEqual([true, true])
  })

  test('a computer that would act first neither thinks nor moves', { tag: '@nodata' }, () => {
    const { engine, kinds, step } = bench({ computer: [0] })
    const [before] = engine.snapshot().pigs
    step(Math.ceil(20 / STEP_SECONDS))
    const [after] = engine.snapshot().pigs
    expect(kinds()).not.toContain('aiDecided')
    expect([after.x, after.z, after.heading]).toEqual([before.x, before.z, before.heading])
  })
})

test.describe('R6 PLAY THIS LEVEL', () => {
  test('cuts the camera to the opening pig, sends the animals in and starts the first turn', { tag: '@nodata' }, () => {
    const { engine, heard, kinds, step } = bench()
    step(10)
    expect(engine.animals.all()).toEqual([])
    heard.length = 0
    engine.battle.pregamePass(FIRE)
    // exe: 0x49695C..0x496C25 — the click, then the second StartGame.
    expect(kinds()).toEqual(['pregameClicked', 'cameraReset', 'battleOpened'])
    expect(engine.snapshot().pregame).toBeNull()
    // exe: 0x496A19..0x496BAF — ten each of birds, bees and butterflies.
    const species = engine.animals.all().map((animal) => animal.species)
    for (const kind of [Species.Bird, Species.Bee, Species.Butterfly]) {
      expect(species.filter((one) => one === kind)).toHaveLength(10)
    }
    step()
    expect(kinds().filter((kind) => kind === 'turnBegan')).toHaveLength(1)
  })

  test('a pig still on its canopy holds the start off, and a FIRE after it cuts', { tag: '@nodata' }, () => {
    const { engine, kinds, step } = bench({ drop: DropLift.Built })
    step(2)
    engine.battle.pregamePass(FIRE)
    step(2)
    // exe: 0x496965..0x4969A0 — START OF GAME waits for whoever is coming down.
    expect(engine.battle.situation()).toMatchObject({ pregame: false, dropping: true })
    expect(kinds()).not.toContain('turnBegan')
    engine.battle.cutCanopies()
    step()
    expect(engine.dropIn.state().pigs.map((pig) => pig.canopy)).toEqual([false, false])
  })
})

test.describe('R7 GENERATE ANOTHER', () => {
  test('says so once, and starts no turn', { tag: '@nodata' }, () => {
    const { engine, heard, kinds, step } = bench()
    step()
    heard.length = 0
    engine.battle.pregamePass(RIGHT)
    engine.battle.pregamePass(FIRE)
    expect(kinds()).toEqual(['pregameClicked', 'pregameClicked', 'generateAnother'])
    step()
    expect(kinds()).not.toContain('turnBegan')
    expect(engine.animals.all()).toEqual([])
  })

  test('a coded level takes eleven letters straight off the running stream', { tag: '@nodata' }, () => {
    // exe: 0x450B60 — eleven `rand % 26 + 0x22`, nothing seeded or thrown away.
    const stream = new CrtRand(1)
    const code = anotherCode(() => stream.next())
    const check = new CrtRand(1)
    expect([...codeGlyphs(code)].slice(0, 11)).toEqual(Array.from({ length: 11 }, () => check.below(26) + 0x22))
    expect(stream.state).toBe(check.state)
    expect(code).toMatch(/^[A-Z]{11}$/)
    expect(anotherCode(() => stream.next())).not.toBe(code)
  })

  test('a custom level keeps its rows and changes its ground', { tag: '@nodata' }, () => {
    // exe: 0x41A7D0, 0x41A89E — the rows' parameters, a fresh code.
    const random = new FrontendRandom()
    const first = launchFromCustom(DEFAULT_STATES, random)
    const next = launchFromCustom(DEFAULT_STATES, random)
    expect(next.map).toBe(first.map)
    expect(next.pickUps).toBe(first.pickUps)
    expect(next.seed).not.toBe(first.seed)
  })
})

test.describe('R4, R5 the keys', () => {
  test('two players here: a FIRE still down from the page before takes PLAY at once', { tag: '@nodata' }, async () => {
    const at = bench({ drop: DropLift.Built })
    const keys = await keysOf(at)
    at.step()
    keys.controller.press('fire')
    // exe: 0x48F1A8 — the waiting player's last word opens at 0; 0x490429..0x490491.
    keys.poll()
    expect(at.kinds()).toContain('battleOpened')
    // …and it is spent there: the canopies stay.
    at.step()
    keys.poll()
    at.step()
    expect(at.engine.dropIn.state().pigs.map((pig) => pig.canopy)).toEqual([true, true])
  })

  test('two players here: a RIGHT still down moves nothing, the acting word holding it', { tag: '@nodata' }, async () => {
    const at = bench()
    const keys = await keysOf(at)
    at.step()
    keys.controller.press('turnRight')
    // exe: 0x48F19C, 0x490A36.
    keys.poll()
    keys.poll()
    expect(at.engine.snapshot().pregame).toBe(PregameItem.Play)
  })

  test('the computer to act first: a RIGHT still down lights ANOTHER, and FIRE with it takes that', { tag: '@nodata' }, async () => {
    const at = bench({ computer: [0] })
    const keys = await keysOf(at)
    at.step()
    keys.controller.press('turnRight')
    // exe: 0x4902DC..0x490325, 0x48F1A8, 0x490A36..0x490AC7.
    keys.poll()
    expect(at.engine.snapshot().pregame).toBe(PregameItem.Another)

    const both = bench({ computer: [0] })
    const pair = await keysOf(both)
    both.step()
    pair.controller.press('turnRight')
    pair.controller.press('fire')
    pair.poll()
    expect(both.kinds()).toContain('generateAnother')
  })

  test('one player, who acts first: what is still down takes nothing until pressed anew', { tag: '@nodata' }, async () => {
    const at = bench({ computer: [1] })
    const keys = await keysOf(at)
    at.step()
    keys.controller.press('fire')
    // exe: 0x48F19C — the battle opens with every bit of last pass's word up.
    keys.poll()
    keys.poll()
    expect(at.engine.snapshot().pregame).toBe(PregameItem.Play)
    keys.controller.release('fire')
    keys.poll()
    keys.tap('turnRight')
    expect(at.engine.snapshot().pregame).toBe(PregameItem.Another)
    keys.tap('fire')
    expect(at.kinds()).toContain('generateAnother')
  })

  test('the keys work it while the computer is to act, and the FIRE that takes it fires nothing after', { tag: '@nodata' }, async () => {
    const at = bench({ computer: [0], drop: DropLift.Built })
    const keys = await keysOf(at)
    at.step()
    keys.poll()
    // exe: 0x490976..0x490B71 — the player's own word, the computer's side acting.
    keys.controller.press('fire')
    keys.poll()
    expect(at.engine.snapshot().pregame).toBeNull()
    at.step()
    keys.poll()
    at.step()
    expect(at.engine.dropIn.state().pigs.map((pig) => pig.canopy)).toEqual([true, true])
  })

  test('PAUSE opens over it and CONTINUE comes back to it, the CONTINUE taking nothing', { tag: '@nodata' }, async () => {
    const at = bench()
    const keys = await keysOf(at)
    at.step()
    keys.poll()
    keys.tap('turnRight')
    keys.tap('pause')
    expect(keys.pause.on).toBe(true)
    keys.tap('fire')
    expect(keys.pause).toEqual({ on: false, verbs: ['select'] })
    keys.poll()
    expect(at.engine.snapshot().pregame).toBe(PregameItem.Another)
    expect(at.kinds()).not.toContain('generateAnother')
  })

  // exe: under the pause the waiting players' word is not gathered
  // (0x490470..0x490477); the acting side's is kept (0x491851), and so is the
  // player's while the computer acts (0x490403..0x49040D).
  for (const { who, computer, takes } of [
    { who: 'two players here', computer: [], takes: true },
    { who: 'one player, who acts first', computer: [1], takes: false },
    { who: 'the computer to act first', computer: [0], takes: false }
  ]) {
    test(`${who}: CONTINUE's FIRE still down ${takes ? 'takes the lit item' : 'takes nothing'}`, { tag: '@nodata' }, async () => {
      const at = bench({ computer })
      const keys = await keysOf(at)
      at.step()
      keys.poll()
      keys.tap('turnRight')
      keys.tap('pause')
      keys.controller.press('fire')
      keys.poll()
      expect(keys.pause).toEqual({ on: false, verbs: ['select'] })
      expect(at.kinds()).not.toContain('generateAnother')
      keys.poll()
      keys.poll()
      expect(at.kinds().includes('generateAnother')).toBe(takes)
    })
  }
})

test.describe('R1, R6 the sound', () => {
  interface MusicConsole {
    now(): { clip: number | null; played: number[] }
    started(): Promise<void>
  }

  test('no music under the card, a click a move and a take, then one sting of the four', { tag: '@nodata' }, async () => {
    const host = globalThis as unknown as { window?: unknown }
    const had = host.window
    const pow: { music?: MusicConsole } = {}
    host.window = {
      pow,
      api: {
        loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }),
        loadSoundBank: () => Promise.resolve({ ok: true, bank: { entries: [{ name: 'S_SELECT', path: 'select.wav' }] } })
      }
    }
    const { setMasterVolume } = await import('../src/renderer/src/audio/mixer')
    const { createBattleSound } = await import('../src/renderer/src/audio/battleSound')
    const { loadMenuClick } = await import('../src/renderer/src/audio/menuClick')
    setMasterVolume(100)
    await loadMenuClick('spec.srl', 'S_SELECT')
    const bus = createBus()
    const sound = createBattleSound(bus, { instructor: () => false })
    try {
      const { music } = pow
      if (music === undefined) throw new Error('the battle put no music on the console')
      const clicks = (kind: 'pregameClicked'): { rate: number }[] => {
        const before = sources.length
        bus.emit({ kind })
        return sources.slice(before).map((source) => ({ rate: source.playbackRate.value }))
      }
      // exe: 0x490976..0x490B71 — the pause menu's own click at 0x64.
      expect(clicks('pregameClicked')).toEqual([{ rate: 1 }])
      // exe: 0x496C58 — the empty range: nothing plays.
      expect(music.now().played).toEqual([])
      bus.emit({ kind: 'battleOpened' })
      await music.started()
      // exe: 0x496C25 — `rand() & 3 + 24`, clips 24..27.
      const { played } = music.now()
      expect(played).toHaveLength(1)
      expect([24, 25, 26, 27]).toContain(played[0])
    } finally {
      sound.dispose()
      host.window = had
    }
  })
})

test.describe('R3 on the screen', () => {
  let putBack = (): void => undefined
  test.beforeAll(() => {
    putBack = standInForTheBrowser()
  })
  test.afterAll(() => putBack())

  /** The letters' rows on the card, each as its left, right and top. */
  const rows = (drawn: Drawn[], height: number): { top: number; left: number; right: number }[] => {
    const letters = drawn.filter((one) => one.art === 'SMALL' && one.y >= height - 115)
    return [...new Set(letters.map((one) => one.y))].sort((a, b) => a - b).map((top) => {
      const row = letters.filter((one) => one.y === top)
      return { top, left: Math.min(...row.map((one) => one.x)), right: Math.max(...row.map((one) => one.x + one.width)) }
    })
  }

  for (const mode of DISPLAY_MODES) {
    test(`the band and its two lines at ${mode.width}x${mode.height}`, { tag: '@nodata' }, async () => {
      const card = { lit: PregameItem.Play, code: 'ABCDEFGHIJK' }
      const drawn = await dashboardAt(mode, { pregame: card })
      // exe: 0x45B960..0x45BB0C — x 0, y H − 115, W wide, 95 high.
      expect(drawn).toContainEqual({ art: 'fill', x: 0, y: mode.height - 115, width: mode.width, height: 95 })
      const lines = rows(drawn, mode.height)
      // exe: 0x45B9A0..0x45BB0C — tops at H − 100 and H − 60, each centred.
      expect(lines.map((line) => line.top)).toEqual([mode.height - 100, mode.height - 60])
      for (const { left, right } of lines) expect(Math.abs((left + right) / 2 - mode.width / 2)).toBeLessThanOrEqual(1)
    })
  }

  const PLATED: PigPlate = {
    x: 0,
    y: 0,
    depth: 4000,
    name: 'NOBBY',
    health: 50,
    colour: [10, 20, 30],
    poisoned: false,
    frozen: false,
    swimming: false
  }

  const OVER_THE_BAND: Partial<HudState> = {
    pregame: { lit: PregameItem.Play, code: 'ABCDEFGHIJK' },
    eye: { x: 0, z: 0, heading: 0 },
    blips: [{ x: 0, z: 0, icon: 'iconpig', colour: [255, 255, 255] }]
  }

  test('the band lies under the clock and the map, the words over all', { tag: '@nodata' }, async () => {
    const [mode] = DISPLAY_MODES
    const arts = (await dashboardAt(mode, OVER_THE_BAND)).map((one) => one.art)
    // dll: 0x100091A9, 0x10009286 — the bucket's newest is drawn first, and the
    // card is filed last (0x4578E8); 0x10004AEE — the map after every bucket.
    expect(arts[0]).toBe('fill')
    expect(arts.lastIndexOf('fill')).toBe(0)
    expect(arts.slice(1)).toEqual(expect.arrayContaining(['clock01', 'clock04', 'iconpig']))
    // dll: 0x10008F5F — the words' bucket is nearer.
    expect(arts.indexOf('SMALL')).toBeGreaterThan(Math.max(arts.lastIndexOf('clock04'), arts.lastIndexOf('iconpig')))
  })

  test('a name plate is cut off at the band: behind it, and whole over its top edge', { tag: '@nodata' }, async () => {
    const [mode] = DISPLAY_MODES
    const top = mode.height - 115
    const pigs = [{ ...PLATED, x: mode.width / 2, y: top + 40 }]
    const plateOf = (drawn: Drawn[]): Drawn[] => drawn.slice(drawn.findIndex((one) => one.art === 'iconhart'))
    const [heart] = plateOf(await dashboardAt(mode, { ...OVER_THE_BAND, pigs }))
    expect(heart.y, 'the plate reaches into the band').toBeLessThan(top + 95)
    // exe: 0x45BAF8, dll 0x1000F3DA — the band is drawn first at depth 0; dll
    // 0x1000DF00, 0x1000F3EF — a plate is behind it, so cut out of its 95 lines.
    expect(heart.within).toEqual([
      { x: 0, y: 0, width: mode.width, height: top },
      { x: 0, y: top + 95, width: mode.width, height: 20 }
    ])
    // exe: 0x45B959, 0x45BEC5 — the pause draws no band, and nothing is cut.
    const [paused] = plateOf(await dashboardAt(mode, { ...OVER_THE_BAND, pigs, paused: true }))
    expect(paused.within).toBeUndefined()
  })

  test('nothing of the card is drawn while the pause is up', { tag: '@nodata' }, async () => {
    // exe: 0x45B959, 0x45BEC5 — the pause's arm of the mode's switch.
    const [mode] = DISPLAY_MODES
    const arts = (await dashboardAt(mode, { ...OVER_THE_BAND, paused: true })).map((one) => one.art)
    expect(arts).toContain('clock01')
    expect(arts).not.toContain('fill')
    expect(arts).not.toContain('SMALL')
  })

  test('a custom level has no code line', { tag: '@nodata' }, async () => {
    // exe: 0x45B9A0..0x45BB0C — the code is source 1's alone.
    expect(codeShown(CODED)).toBe('ABCDEFGHIJK')
    expect(codeShown(CUSTOM)).toBeNull()
    const [mode] = DISPLAY_MODES
    const drawn = await dashboardAt(mode, { pregame: { lit: PregameItem.Play, code: null } })
    expect(rows(drawn, mode.height)).toHaveLength(1)
    expect(rows(await dashboardAt(mode, {}), mode.height)).toHaveLength(0)
  })

  test('white, the half grey, the code\'s grey, and the band at half black', { tag: '@nodata' }, () => {
    // exe: 0x45B960..0x45BB0C; as the canvas gives them, e2e/001/pregame-card.spec.ts.
    expect(PREGAME_GREY).toEqual({ lit: 255, dim: 128, code: 200 })
    expect(PREGAME_BAND_ALPHA * 255).toBe(0x80)
  })
})
