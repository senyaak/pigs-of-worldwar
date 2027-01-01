// PHASE 002 (audio) — THE SOUND AS A BATTLE IS LEFT (#1408): the pause menu's
// one click on the way out of the pause, and what of the battle is still heard
// after it. The app's own press on the pause menu (ui/battle/pause.ts) and its
// own way out (ui/battle/open.ts, `leave`), on the battle's real sound domain
// over the stand-in context of `unit/standInAudio.ts`; the page is a stand-in.
//
// `[exe]`:
// - `anim/pause-sound.md` § Who calls them: CONTINUE plays the blip once, after
//   the unmute (0x4921B5), and ABORT's YES once (0x4922A7).
// - `anim/ambience.md`: the battle loop's exit releases the 24 channels
//   (0x43C430 at 0x47E466); `anim/pause-sound.md` § Left by ABORT: and deletes
//   the 24 lines (0x43C5A0 at 0x47E471). Neither asks anything of the CD.
// - `anim/cd-music.md` § Every play: the debrief's play 0x48491F stops what was
//   playing first (0x43C605); the manager freed at 0x47E6DA stops a playing disc
//   (0x439A25..0x439A33).

import { test as base, expect } from '@playwright/test'

import { openKnobs, sources, sourcesInto } from './standInAudio'
import type { StandInSource } from './standInAudio'
import { EndCode } from '../src/lib/game/endOfGame'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { MusicStage, endsBattleMusic } from '../src/lib/game/frontMusic'
import { pauseOnEngine } from '../src/renderer/src/audio/pauseLevels'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'
import type { BattleSound } from '../src/renderer/src/audio/battleSound'
import { loadMenuClick } from '../src/renderer/src/audio/menuClick'
import { effectsOut, musicOut } from '../src/renderer/src/audio/mixer'
import { sarge } from '../src/renderer/src/audio/sarge'
import { createSpeech } from '../src/renderer/src/audio/speech'
import type { UiCore } from '../src/renderer/src/ui/battle/core'

/** A worker of its own: the app keeps one bank and one menu click for its life
 * (audio/bank.ts, audio/menuClick.ts), and another spec file in the same worker
 * may have left them without the two samples here. */
const test = base.extend<object, { ownBank: string }>({
  ownBank: ['battleLeft', { option: true, scope: 'worker' }]
})

interface MusicConsole {
  now(): { clip: number | null }
  started(): Promise<void>
}

/** What a WebGL 2 context answers three.js while it stands up and draws
 * nothing: a limit, a made thing, or nothing at all. */
const glStandIn = (): object =>
  new Proxy(
    {
      VERSION: 1,
      SCISSOR_BOX: 2,
      VIEWPORT: 3,
      getParameter: (name: number) => (name === 1 ? 'WebGL 2.0' : name === 2 || name === 3 ? [0, 0, 1, 1] : 16),
      getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
      getContextAttributes: () => ({}),
      getExtension: () => null
    },
    { get: (known, name) => (name in known ? known[name as keyof typeof known] : () => ({})) }
  )

const canvas = (): object => ({
  width: 1,
  height: 1,
  style: {},
  addEventListener: () => {},
  getContext: (kind: string) => (kind === '2d' ? { drawImage: () => {} } : glStandIn())
})

/** The page's own names a battle put away asks for, and the way back. */
const standInPage = (): (() => void) => {
  const host = globalThis as unknown as Record<'window' | 'document' | 'requestAnimationFrame' | 'setInterval', unknown>
  const had = { setInterval: host.setInterval }
  host.window = {
    pow: {},
    addEventListener: () => {},
    api: {
      loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }),
      loadSoundBank: () =>
        Promise.resolve({ ok: true, bank: { entries: ['S_SELECT', 'EN_BIP'].map((name) => ({ name, path: `${name}.wav` })) } })
    }
  }
  host.document = { createElement: canvas, createElementNS: canvas }
  // The scene's loop draws its first frame and no more.
  host.requestAnimationFrame = () => 0
  host.setInterval = () => 0
  return () => {
    host.setInterval = had.setInterval
    delete host.window
    delete host.document
    delete host.requestAnimationFrame
  }
}

interface Up {
  core: UiCore
  bus: BattleBus
  sound: BattleSound
  music: MusicConsole
  open: typeof import('../src/renderer/src/ui/battle/open')
  pause: typeof import('../src/renderer/src/ui/battle/pause')
}

let putBack = (): void => {}
let up: Up | null = null

/** A battle that is up and heard. */
const battle = async (): Promise<Up> => {
  putBack = standInPage()
  await loadMenuClick('spec.srl', 'S_SELECT')
  const pause = await import('../src/renderer/src/ui/battle/pause')
  const open = await import('../src/renderer/src/ui/battle/open')
  const { createUiState } = await import('../src/renderer/src/ui/battle/state')
  const bus = createBus()
  const sound = createBattleSound(bus, { instructor: () => false })
  const here = { x: 0, y: 0, z: 0 }
  sound.attend({ listener: () => ({ at: here, yaw: 0 }), acting: () => 0, where: () => here, shake: () => {} })
  const scene = { dispose: () => {}, battle: { pauseOpened: () => {}, pauseClosed: () => {} } }
  const core = {
    canvasHost: { clientWidth: 1, clientHeight: 1, appendChild: () => {} },
    hudCanvas: canvas(),
    hud: { clear: () => {} },
    speech: createSpeech(),
    battleEl: { classList: { contains: () => false } },
    mode: { width: 1, height: 1 },
    onLeave: () => {},
    state: { ...createUiState(), sound, scene }
  } as unknown as UiCore
  // The controller, imported with the pause, may have put a console of its own there.
  const { pow } = (globalThis as unknown as { window: { pow: { music?: MusicConsole } } }).window
  if (pow.music === undefined) throw new Error('the battle put no music on the console')
  up = { core, bus, sound, music: pow.music, open, pause }
  return up
}

/** The pause as its button leaves it open (ui/battle/pause.ts, `setPaused`). */
const openPause = ({ core, sound }: Up): void => {
  core.state.paused = true
  core.state.pause = pauseOnEngine(1)
  sound.pauseOpened()
}

/** The sources `act` starts on the effects' bus: the pause menu's clicks. */
const clicks = (act: () => void): number => {
  const before = sourcesInto(effectsOut()).length
  act()
  return sourcesInto(effectsOut()).length - before
}

const last = (made: StandInSource[]): StandInSource => {
  const newest = made[made.length - 1]
  if (newest === undefined) throw new Error('nothing was started')
  return newest
}

/** An airship's drone, looping, and its source. */
const droning = async ({ bus }: Up): Promise<StandInSource> => {
  const before = sourcesInto(effectsOut()).length
  // The bank is a promise kept: what it holds plays once it is here.
  await expect
    .poll(() => {
      bus.emit({ kind: 'drone', ship: 0, playing: true, volume: 100, pitch: 100 })
      return sourcesInto(effectsOut()).length
    })
    .toBeGreaterThan(before)
  const drone = last(sourcesInto(effectsOut()))
  expect(drone).toMatchObject({ playing: true, loop: true })
  return drone
}

test.beforeEach(openKnobs)

test.afterEach(() => {
  if (up !== null) {
    up.sound.dispose()
    up = null
  }
  putBack()
})

test('R1 CONTINUE clicks once, chosen or backed out of', { tag: '@nodata' }, async () => {
  const one = await battle()
  for (const verb of ['select', 'back'] as const) {
    openPause(one)
    // exe: 0x4921B5 — CONTINUE's one play of the sample; 0x491F84 the button's.
    expect(clicks(() => one.pause.pauseVerb(one.core, verb)), verb).toBe(1)
    expect(one.core.state.paused, verb).toBe(false)
  }
})

test('R1 ABORT clicks once for the row and once for its YES', { tag: '@nodata' }, async () => {
  const one = await battle()
  openPause(one)
  const press = (verb: Parameters<typeof one.pause.pauseVerb>[1]): number => clicks(() => one.pause.pauseVerb(one.core, verb))
  for (let row = 0; row < 4; row++) expect(press('down')).toBe(1)
  expect(press('select')).toBe(1)
  expect(one.core.state.pause).toMatchObject({ confirming: true })
  press('left')
  // exe: 0x4922A7 — the one play of ABORT's YES.
  expect(press('select')).toBe(1)
  expect(one.core.state.scene, 'the battle is left').toBeNull()
})

test('R2 the battle left takes its loops and its lines with it, and the piece on the disc plays on', { tag: '@nodata' }, async () => {
  const one = await battle()
  const drone = await droning(one)
  one.bus.emit({ kind: 'sergeant', section: 4, line: 1 })
  await sarge().started()
  expect(one.sound.sargeSaying()).toBe(true)
  one.bus.emit({ kind: 'missionOver', end: EndCode.Won, won: true, turns: 1 })
  await one.music.started()
  const piece = last(sourcesInto(musicOut()))
  expect(piece.playing).toBe(true)

  one.open.leave(one.core)
  // exe: 0x43C430 at 0x47E466 — all 24 channels released.
  expect(drone.playing, 'the loop').toBe(false)
  // exe: 0x43C5A0 at 0x47E471 — every line deleted.
  expect(one.sound.sargeSaying(), 'the line').toBe(false)
  // …and the disc is asked nothing there: Track31 goes on.
  expect(piece.playing, 'the won battle\'s piece').toBe(true)
  expect(one.music.now().clip).toBe(28)

  // exe: 0x439A25..0x439A33 at 0x47E6DA — the manager freed stops the disc.
  one.open.freeSound(one.core)
  expect(piece.playing).toBe(false)
  expect(one.core.state.soundLeft).toBeNull()
})

test('R2 a muted loop goes too when the battle is left from the pause, and its music is not given back', { tag: '@nodata' }, async () => {
  const one = await battle()
  const drone = await droning(one)
  one.bus.emit({ kind: 'arrived', pig: 1 })
  await one.music.started()
  openPause(one)
  // exe: 0x43A61F..0x43A63C — muted, not stopped.
  expect(drone.playing).toBe(true)
  one.core.state.verdict = 'lost'
  one.sound.pauseAborted()
  const made = sources.length
  one.open.leave(one.core)
  expect(drone.playing).toBe(false)
  // exe: 0x492289..0x4922DE — no unmute: the paused piece never goes on.
  expect(one.music.now().clip).toBeNull()
  expect(sources).toHaveLength(made)
})

test('R2 what the battle left playing ends at the debrief or on the way to anything but its own pages', { tag: '@nodata' }, () => {
  // exe: 0x47E588 — the load screen over the last frame, and 0x482A00 at
  // 0x47E659, a skirmish's page: both before the manager goes at 0x47E6DA.
  expect(endsBattleMusic(MusicStage.AfterBattle)).toBe(false)
  expect(endsBattleMusic(MusicStage.Battle)).toBe(false)
  // exe: 0x48491F — the debrief's play stops what plays (0x43C605).
  expect(endsBattleMusic(MusicStage.Debrief)).toBe(true)
  // exe: 0x47E6DA ahead of the films, the picture's load screen, the front end
  // (0x47E730..0x47E82E) and the next level's set-up (0x47E91F).
  for (const to of [MusicStage.Elsewhere, MusicStage.Record, MusicStage.Title]) expect(endsBattleMusic(to), to).toBe(true)
})
