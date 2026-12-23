// PHASE 002 (domain) — HOW LOUD THE MUSIC IS WHEN MASTER MOVES (#879): MASTER
// is taken into the level as the level is set, and a playing piece keeps it
// (audio/mixer.ts, audio/cdPlayer.ts). OPTIONS alone sets the level again, at
// 100, and the front end's first piece is played on an engine just built.
//
// `[exe]` `anim/cd-music.md` § The level in the disasm repo: 0x43C720 sets the
// CD line to the level times the MASTER of that moment (0x43E060), and "Every
// level set" lists its ten callers, no pause menu among them.
//
// The context is the stand-in of `unit/standInAudio.ts`, the files are empty.

import { test, expect } from '@playwright/test'

import { heard, sources } from './standInAudio'
import { applyArmySound, armySound, endBattleSound, openMenusSound, reopenMenusSound, startBattleSound } from '../src/renderer/src/audio/armySound'
import { createCdPlayer } from '../src/renderer/src/audio/cdPlayer'
import { createFrontMusic } from '../src/renderer/src/audio/frontMusic'
import type { FrontMusic } from '../src/renderer/src/audio/frontMusic'
import { engineMix, musicOut } from '../src/renderer/src/audio/mixer'
import { pauseOnEngine, pressOnEngine } from '../src/renderer/src/audio/pauseLevels'
import { FRONT_TRACK, KEEPER_RESTART, MusicStage } from '../src/lib/game/frontMusic'
import { PAUSE_ROWS } from '../src/lib/game/pauseMenu'
import { VolumeRow, volumeStep } from '../src/lib/game/volumeControl'

const NEW_TEAM = { mode: 1, master: 10, sfx: 10, voices: 1 }

/** What the page gives the music: its files and its animation frames. */
interface Page {
  window?: unknown
  requestAnimationFrame?: (pass: () => void) => number
  cancelAnimationFrame?: () => void
}
const page = globalThis as unknown as Page

/** The one frame waited for, run by `menuFrames`. */
let nextFrame: (() => void) | null = null

/** The files the music has asked for and not been given yet. */
let waiting: ((file: { ok: true; data: ArrayBuffer }) => void)[] = []

test.beforeEach(() => {
  waiting = []
  page.window = { api: { loadSound: () => new Promise((resolve) => waiting.push(resolve)) } }
  page.requestAnimationFrame = (pass) => {
    nextFrame = pass
    return 1
  }
  page.cancelAnimationFrame = () => {
    nextFrame = null
  }
  Object.assign(armySound, NEW_TEAM)
  startBattleSound(false)
})

test.afterEach(() => {
  delete page.window
  delete page.requestAnimationFrame
  delete page.cancelAnimationFrame
  nextFrame = null
  Object.assign(armySound, NEW_TEAM)
  startBattleSound(false)
})

function menuFrames(count: number): void {
  for (let frame = 0; frame < count; frame++) {
    const pass = nextFrame
    if (pass === null) throw new Error('the menus run no frames')
    pass()
  }
}

/** The file asked for lands: every one still waited for. */
function filesLand(): void {
  for (const land of waiting.splice(0)) land({ ok: true, data: new ArrayBuffer(8) })
}

/** The front end's piece, asked for as the player arrives at `stage`, sounding. */
async function arriveSounding(music: FrontMusic, stage: MusicStage): Promise<void> {
  music.arrive(stage)
  filesLand()
  await expect.poll(() => music.sounding()).toBe(FRONT_TRACK)
}

/** The piece plays out. */
function pieceEnds(): void {
  const piece = sources.at(-1)
  if (piece === undefined) throw new Error('nothing plays')
  piece.stop()
}

/** How loud the piece is, a share of the exe's full line. */
const level = (): number => heard(musicOut())

/** One press of LEFT or RIGHT on VOLUME CONTROL (ui/volumeControl.ts). */
const step = (row: VolumeRow, by: number): void =>
  applyArmySound(volumeStep({ row, settings: armySound, preview: 0 }, by).apply)

test('#879 R1 MASTER moved on OPTIONS puts the piece at full times MASTER until the keeper restarts it', { tag: '@nodata' }, async () => {
  const music = createFrontMusic(() => false)
  await arriveSounding(music, MusicStage.Record)
  openMenusSound()
  expect(armySound.master).toBe(8)

  step(VolumeRow.Master, 1)
  // exe: 0x42B444, 0x42B44F..0x42B451 — MASTER 9 is handed over as 90, and
  // the music's level is set again at 100, not at the piece's own 60.
  expect(level()).toBe(0.9)
  step(VolumeRow.Master, -1)
  step(VolumeRow.Master, -1)
  expect(level()).toBe(0.7)
  // The same play all the while.
  expect(music.played()).toHaveLength(1)

  pieceEnds()
  menuFrames(KEEPER_RESTART)
  // exe: 0x427593..0x427595 — the keeper's play is at 60, under the MASTER of
  // now: 60 × 70 / 100 (0x43E079..0x43E093).
  expect(music.played()).toHaveLength(2)
  expect(level()).toBe(0.42)
  music.stop()
})

test('#879 R1 a press into a stop does it too, and the other rows do not', { tag: '@nodata' }, async () => {
  const music = createFrontMusic(() => false)
  await arriveSounding(music, MusicStage.Record)
  Object.assign(armySound, NEW_TEAM)
  startBattleSound(false)
  // exe: `callers 43C720` — MODE, SFX and VOICES set no level of the music's
  // (anim/cd-music.md § Every level set).
  step(VolumeRow.Mode, 1)
  step(VolumeRow.Sfx, -1)
  step(VolumeRow.Voices, -1)
  expect(level()).toBe(0.6)
  // exe: 0x42B40D..0x42B451 — at 10 a press more is Crunch, and the same
  // MASTER and the 100 are handed over all the same.
  step(VolumeRow.Master, 1)
  expect(armySound.master).toBe(10)
  expect(level()).toBe(1)
  music.stop()
})

test('#879 R1 MASTER moved while the piece still loads is heard on it as it starts', { tag: '@nodata' }, async () => {
  const music = createFrontMusic(() => false)
  music.arrive(MusicStage.Record)
  openMenusSound()
  // exe: a play is on the disc at once and its level set with it (0x43C64B,
  // 0x43C657, then 0x426D43); what OPTIONS sets comes after both.
  step(VolumeRow.Master, -1)
  filesLand()
  await expect.poll(() => music.sounding()).toBe(FRONT_TRACK)
  expect(level()).toBe(0.7)
  music.stop()
})

test('#879 R2 MASTER moved in the pause menu is heard from the next cue', { tag: '@nodata' }, async () => {
  const cd = createCdPlayer()
  const sting = cd.play(7, 70)
  filesLand()
  await sting
  expect(level()).toBe(0.7)

  cd.pause()
  const pause = pauseOnEngine(1)
  const master = PAUSE_ROWS.findIndex((row) => row.kind === 'master')
  for (let row = 0; row < master; row++) pressOnEngine(pause, 'down')
  for (let press = 0; press < 3; press++) pressOnEngine(pause, 'left')
  // exe: 0x49245A — the MASTER alone is written, 5 less a press; 0x43C720 is
  // not among the pause's calls, and its close only plays the disc on
  // (0x43C6D0 at 0x43A764).
  expect(engineMix().master).toBe(85)
  expect(level()).toBe(0.7)
  cd.resume()
  expect(level()).toBe(0.7)

  const next = cd.play(8, 70)
  // exe: 0x43C605 — the play stops the old piece first of all, so its new
  // level is never heard on it.
  expect(cd.sounding()).toBeNull()
  filesLand()
  await next
  // exe: 0x43E079..0x43E093 — 70 × 85 / 100 is 59.5, rounded toward zero.
  expect(level()).toBe(0.59)
  cd.dispose()
})

test('#879 R3 the program opens on Track02 at full MASTER; the keeper\'s next one takes the menus\'', { tag: '@nodata' }, async () => {
  const music = createFrontMusic(() => false)
  await arriveSounding(music, MusicStage.Title)
  openMenusSound()
  // exe: 0x4398FD — the engine is built at MASTER 100 (0x426D1E); 0x426D36..
  // 0x426D43 plays at 60 on it; 0x426E2F hands it 80 after that, and the line
  // is not set again.
  expect(engineMix().master).toBe(80)
  expect(level()).toBe(0.6)
  // Off the title onto the menus: the same piece, as loud.
  music.arrive(MusicStage.Record)
  expect(level()).toBe(0.6)

  pieceEnds()
  menuFrames(KEEPER_RESTART)
  expect(level()).toBe(0.48)
  music.stop()
})

test('#879 R3 back from every battle the first piece is at full MASTER, whatever the army\'s is', { tag: '@nodata' }, async () => {
  const music = createFrontMusic(() => false)
  music.arrive(MusicStage.Elsewhere)
  Object.assign(armySound, { ...NEW_TEAM, master: 3 })
  startBattleSound(false)
  endBattleSound(null)
  // exe: 0x48491F, 0x43C657 — the debrief is still on the battle's engine, at
  // the army's MASTER: 100 × 30 / 100.
  await arriveSounding(music, MusicStage.Debrief)
  expect(level()).toBe(0.3)

  // exe: 0x47E82E enters the front end's main again, which builds an engine
  // of its own (0x426CE0, 0x426D1E), and 0x426E86 hands it 3 × 8 after the play.
  music.arrive(MusicStage.Elsewhere)
  await arriveSounding(music, MusicStage.Record)
  reopenMenusSound()
  expect(engineMix().master).toBe(24)
  expect(level()).toBe(0.6)

  pieceEnds()
  menuFrames(KEEPER_RESTART)
  // exe: 0x427595 — 60 × 24 / 100, rounded toward zero.
  expect(level()).toBe(0.14)
  music.stop()
})
