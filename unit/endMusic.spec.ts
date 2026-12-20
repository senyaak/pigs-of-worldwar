// PHASE 002 (domain) — THE MUSIC AT THE END OF A BATTLE: a win plays Track31
// at 80, every other end silences whatever was playing (#712). A headless
// engine on fixture ground ends the battle at a handover, and the battle's
// own sound domain listens on the same bus, over a stand-in context.
//
// `[exe]`:
// - `turns/notes.md` § THE GAME ENDS AT THE HANDOVER: `Game::NextTurn` asks
//   0x4966A0, and its 1, 2 and 3 end the game; 3 is the win.
// - `turns/game-over-counters.md` § What 0x4966A0 answers: with one player, 3
//   when only the player's side is left, 2 when only the computer's is or when
//   both go at once; in a hot-seat game 3 whichever side is left alone, and 1
//   when the last pigs of every side go at once.
// - `anim/cd-music.md` § Every play: 1 and 2 play the empty range 2..2
//   (0x48FA6F), which stops what was playing (0x43C605) and plays nothing; 3
//   plays clip 28, Track31, at 0x50 (0x48FB04, 0x48FB08), or on the training
//   ground the sergeant (`speech/pigs.md`, 0x48FA81).

import { test, expect } from '@playwright/test'

import { heard } from './standInAudio'
import { terrain, terrainBlocks } from './fixture'
import { musicOut, setMasterVolume } from '../src/renderer/src/audio/mixer'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { LEAVE_SECONDS } from '../src/lib/game/endOfGame'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { kill } from '../src/lib/game/health'

/** A computer's sting: the American set's first, clip 4 (unit/turnMusic.spec.ts). */
const STING = 4
/** The computer's pig comes from America, by NATION index (lib/game/nations.ts). */
const AMERICAN = 2
/** exe: 0x48FB08 pushes 0x1C, clip 28, and clip N is Track{N+3} (0x43B4E2). */
const END = { clip: 28, track: 'MUSIC/Track31.ogg' }

/** The most steps a spec waits: ten seconds for the beat at a turn's end, and
 * the end of the game's own twenty with a second over. */
const TURN_END_STEPS = 10 / STEP_SECONDS
const LEAVE_STEPS = (LEAVE_SECONDS + 1) / STEP_SECONDS

/** Where the fallen die: in the pass at the turn's end, which finishes a pig a
 * blow left on nothing (0x467EC0), or at the hit itself, as an overkill does
 * (0x467CB1), with no turn-end beat running yet (`damage/dying-body.md`). */
enum Death {
  Pass,
  Hit
}

interface MusicConsole {
  now(): { clip: number | null; track: string | null; played: number[] }
}

/** Let the stand-in's load and decode land: promises only, no clock. */
const loaded = (): Promise<void> => new Promise((done) => setImmediate(done))

/**
 * One pig a side in a game for `players`, a computer's sting playing; then the
 * sides in `fallen` lose theirs and the turn is handed over. What the music
 * does with it.
 */
async function endBattle(
  players: number,
  fallen: number[],
  { training = false, death = Death.Pass, computer = (side: number): boolean => side < 0 } = {}
) {
  const host = globalThis as unknown as { window?: unknown }
  const pow: { music?: MusicConsole } = {}
  host.window = {
    pow,
    api: {
      loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }),
      // The bank of effects never arrives: nothing here is about it.
      loadSoundBank: () => new Promise<never>(() => {})
    }
  }
  setMasterVolume(100)
  const game = new Game(
    {
      players: [
        { name: 'A', pigNames: ['a'] },
        { name: 'B', pigNames: ['b'] }
      ],
      spawns: [
        { x: 2048, z: 2048 },
        { x: 4096, z: 4096 }
      ]
    },
    players
  )
  const bus = createBus()
  const events: BattleEvent['kind'][] = []
  bus.on((event) => events.push(event.kind))
  const sound = createBattleSound(bus, { training, instructor: () => false })
  try {
    const flat = (): number => 0
    const engine = createEngine({
      world: {
        game,
        blocks: terrainBlocks(flat),
        terrainArt: [],
        objects: [],
        clips: [],
        skeleton: [],
        map: 'SPEC',
        parachutes: false
      },
      bus,
      onChanged: () => {},
      query: terrain(flat),
      computer
    })
    // The opening's frame: nothing drops, the first card goes up.
    engine.update(STEP_SECONDS)
    const music = pow.music
    if (!music) throw new Error('the battle put no music on the console')
    // The computer's turn opened on its sting, and it is still sounding.
    const [b] = game.players[1].pigs
    bus.emit({ kind: 'turnBegan', pig: b.id, player: 1, computer: true, health: b.health, voice: b.voice, origin: AMERICAN, poisoned: false, sheltered: false })
    await loaded()
    expect(music.now().clip, 'the sting is playing').toBe(STING)

    game.cutTurnStart()
    for (const side of fallen) {
      const [pig] = game.players[side].pigs
      if (death === Death.Hit) kill(pig, bus.emit, { gibbed: true })
      else pig.health = 0
    }
    // A pig dead at the hit ends its own turn; for the rest the clock is cut to
    // nothing. The beat at the end of the turn plays out either way.
    if (death === Death.Pass) game.hurryTurn(STEP_SECONDS / 2)
    const step = (until: BattleEvent['kind'], steps: number): void => {
      while (!events.includes(until) && steps-- > 0) engine.update(STEP_SECONDS)
      expect(events, `${until} comes`).toContain(until)
    }
    step('missionOver', TURN_END_STEPS)
    await loaded()
    const { clip, track, played } = music.now()
    // …and the end of the game's beat runs out and puts the battle away, with
    // somebody left to look at or nobody (lib/game/endOfGame.ts).
    step('missionEnded', LEAVE_STEPS)
    // Over once, and nobody is handed a turn after it.
    for (let more = 0; more < TURN_END_STEPS; more++) engine.update(STEP_SECONDS)
    expect(events.filter((kind) => kind === 'missionOver' || kind === 'missionEnded')).toEqual(['missionOver', 'missionEnded'])
    expect(events.slice(events.indexOf('missionOver'))).not.toContain('turnBegan')
    return { clip, track, asked: played.slice(played.indexOf(STING) + 1), level: heard(musicOut()) }
  } finally {
    sound.dispose()
    delete host.window
  }
}

/** The music is cut, and nothing is asked for in its place. */
const SILENCE = { clip: null, track: null, asked: [] }

test('#712 R1 a battle won plays Track31 at 80', { tag: '@nodata' }, async () => {
  // exe: 0x4966A0 answers 3 with the human side in and no computer's
  // (0x49676F..0x496784); 0x48FB04 pushes 0x50, 80, where the stings push 70.
  expect(await endBattle(1, [1])).toEqual({ ...END, asked: [END.clip], level: 0.8 })
})

test('#712 R1 the training ground won plays no track: the sergeant speaks instead', { tag: '@nodata' }, async () => {
  // exe: speech/pigs.md § The MUSIC — 0x48FA81 tests `[0x5207A8]`, and the
  // training arms take the sergeant's 0x1B or 0x1C in place of the clip.
  expect((await endBattle(1, [1], { training: true })).asked).toEqual([])
})

test('#712 R2 a battle lost stops the music and plays nothing', { tag: '@nodata' }, async () => {
  // exe: 2 when only the computer's side is left (0x49675F..0x49676E), and, in
  // a game of one player, when both go at once (0x496750..0x49675E); then
  // 0x43C5F0(2, 2, 0) at 0x48FA6F, whose stop is 0x43C605.
  expect(await endBattle(1, [0])).toMatchObject(SILENCE)
  expect(await endBattle(1, [0, 1])).toMatchObject(SILENCE)
})

test('#712 R2 a multi-player game emptied stops the music; one side left alone, whichever, is a win', { tag: '@nodata' }, async () => {
  // exe: 1 when no side is left in a game of more players than one
  // (0x496750..0x49675E), whose arm jumps to the same empty play (0x48F9D8).
  expect(await endBattle(2, [0, 1])).toMatchObject(SILENCE)
  // exe: 3 when exactly one human side is left, the second as much as the
  // first (0x49676F..0x496784).
  expect(await endBattle(2, [1])).toMatchObject(END)
  expect(await endBattle(2, [0])).toMatchObject(END)
})

test('#693 R5 a multi-player game whose computer side is left alone is lost: the music stops', { tag: '@nodata' }, async () => {
  // exe: 2 when one computer side is left and no human's (0x49675F..0x49676E),
  // whatever the number of players; 0x48FA6F stops the music for it.
  expect(await endBattle(2, [0], { computer: (side) => side === 1 })).toMatchObject(SILENCE)
  // …and the human side left alone against it is still the win (0x49676F..0x496784).
  expect(await endBattle(2, [1], { computer: (side) => side === 1 })).toMatchObject(END)
})

test('#712 R2 the last pig of every side killed at the hit ends the battle too, with one player and with two', { tag: '@nodata' }, async () => {
  // exe: turns/notes.md § THE GAME ENDS AT THE HANDOVER — 0x4966A0 is asked by
  // `Game::NextTurn` alone, and a dead acting pig's turn ends (0x467CA8, the
  // overkill's own EndTurn), so the question comes: 2 with one player, 1 with
  // more (0x496750..0x49675E), both silent (0x48FA6F).
  expect(await endBattle(1, [0, 1], { death: Death.Hit })).toMatchObject(SILENCE)
  expect(await endBattle(2, [0, 1], { death: Death.Hit })).toMatchObject(SILENCE)
})
