// PHASE 002 (audio): THE OPENING OF A BATTLE plays one of the four event
// stings, once (#1276). A headless engine on fixture ground opens the battle,
// and the battle's own sound domain listens on the same bus, over a stand-in
// context.
//
// `[exe]` `turns/pregame-card.md` § PLAY THIS LEVEL: `StartGame` 0x496850, run
// once by the mode machine's first pass (0x48FCFF) and again as the pregame card
// closes (0x490B2D), plays 0x43B4C0(24 + rand & 3, 70) off the training ground
// (0x496C0F..0x496C25) and the instructor's first line on it (0x496BC2..0x496BF7).

import { expect, test } from '@playwright/test'

import { heard, openKnobs } from './standInAudio'
import { terrain, terrainBlocks } from './fixture'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { EMPTY_WORD, PregameItem } from '../src/lib/game/pregameCard'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'
import { musicOut } from '../src/renderer/src/audio/mixer'
import { createSpeech } from '../src/renderer/src/audio/speech'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { cue } from '../src/renderer/src/ui/battle/tutorial'

/** exe: 0x496C1E..0x496C21, `rand & 3` and 0x18. */
const EVENT_STINGS = [24, 25, 26, 27]

/** Longer than START OF TURN's card and the sting's own beat ever stand. */
const A_WHILE = Math.ceil(30 / STEP_SECONDS)

interface MusicConsole {
  now(): { played: number[] }
  started(): Promise<void>
}

interface Opened {
  engine: Engine
  kinds: BattleEvent['kind'][]
  /** Every clip asked for, once the newest has started. */
  played(): Promise<number[]>
}

let putBack = (): void => {}

/** A battle built and not yet stepped. */
const battle = ({ training = false, pregame = false, computer = [] as number[] } = {}): Opened => {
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
  const bus = createBus()
  const kinds: BattleEvent['kind'][] = []
  bus.on((event) => kinds.push(event.kind))
  const sound = createBattleSound(bus, { training, instructor: () => false })
  putBack = () => {
    sound.dispose()
    delete host.window
  }
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game: new Game({
        players: [
          { name: 'A', pigNames: ['a'] },
          { name: 'B', pigNames: ['b'] }
        ],
        spawns: [
          { x: 2048, z: 2048 },
          { x: 4096, z: 4096 }
        ]
      }),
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
    computer: (side) => computer.includes(side),
    pregame
  })
  const { music } = pow
  if (music === undefined) throw new Error('the battle put no music on the console')
  return {
    engine,
    kinds,
    async played() {
      await music.started()
      return music.now().played
    }
  }
}

const step = ({ engine }: Opened, count = 1): void => {
  for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
}

test.beforeEach(openKnobs)
test.afterEach(() => {
  putBack()
  putBack = () => {}
})

test('#1276 R1 a battle opens on one of Track27 to Track30 at 70, once', { tag: '@nodata' }, async () => {
  const one = battle()
  expect(await one.played(), 'nothing before the first step').toEqual([])
  step(one)
  const [sting, ...more] = await one.played()
  expect(EVENT_STINGS).toContain(sting)
  expect(more).toEqual([])
  // exe: 0x496C11 pushes 0x46.
  expect(heard(musicOut())).toBe(0.7)
  // exe: 0x48FCF6..0x48FD04, ahead of the mode's own arm, and latched.
  expect(one.kinds.indexOf('battleOpened')).toBeLessThan(one.kinds.indexOf('turnBegan'))
  step(one, A_WHILE)
  expect(await one.played()).toEqual([sting])
})

test('#1276 R1 a computer that opens the battle plays its own sting over it', { tag: '@nodata' }, async () => {
  const one = battle({ computer: [0] })
  step(one)
  const played = await one.played()
  // exe: 0x490DC9 after 0x496C25, and each play first stops the last (0x43C605).
  expect(played).toHaveLength(2)
  expect(EVENT_STINGS).toContain(played[0])
  expect(EVENT_STINGS).not.toContain(played[1])
})

test('#1276 R1 a RETRY, which is a battle built anew, opens on a sting again', { tag: '@nodata' }, async () => {
  for (let time = 0; time < 2; time++) {
    const one = battle()
    step(one)
    // exe: 0x48EFD2, the latch cleared by the game object's constructor.
    expect(await one.played()).toHaveLength(1)
    putBack()
  }
})

test('#1276 R1 under the pregame card nothing plays, and the sting comes as it closes, once', { tag: '@nodata' }, async () => {
  const one = battle({ pregame: true })
  step(one, A_WHILE)
  // exe: 0x496C58, the empty range.
  expect(await one.played()).toEqual([])
  expect(one.engine.snapshot().pregame).toBe(PregameItem.Play)
  one.engine.battle.pregamePass({ acting: { ...EMPTY_WORD, freshFire: true }, waiting: EMPTY_WORD })
  step(one, A_WHILE)
  const played = await one.played()
  expect(played).toHaveLength(1)
  expect(EVENT_STINGS).toContain(played[0])
})

test('#1276 R2 the training ground opens on the instructor and no sting', { tag: '@nodata' }, async () => {
  const one = battle({ training: true })
  step(one, A_WHILE)
  expect(one.kinds).toContain('battleOpened')
  expect(await one.played()).toEqual([])
  const speech = createSpeech()
  const core = { hud: { say: () => {} }, speech, state: { map: 'CAMP', battleText: [], cued: new Set() } } as unknown as UiCore
  cue(core, 'drop')
  // exe: 0x496BF3 pushes 1, the training set's first clip (0x43B530).
  expect(speech.spoken()).toEqual([1])
  speech.dispose()
})
