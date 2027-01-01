// PHASE 002 (domain) — SPEECH OFF, FROM THE SETTING TO THE SHOT
// (senyaak/pigs-of-worldwar#1064): a whole headless engine with the battle's
// own sound on its bus and the pause menu's own press, over a stand-in context.
// The gate alone is unit/pigVoice.spec.ts's.
//
// `[exe]`, in the disasm repo: `speech/line-handle.md` — with the speech flag
// `[mgr+0x18]` clear a pig's line is refused (0x43AF9B..0x43AFB0), so the shot
// that waits for `[pig+0x24]` == −1 (0x46DBD6) goes at the end of its fuse;
// `anim/pause-sound.md` — SPEECH turned off in the pause clears the flag
// (0x4923E1) and cuts the manager's one current line, whoever started it
// (0x4923EB..0x492406).

import { expect, test } from '@playwright/test'

import { openKnobs, sourcesInto } from './standInAudio'
import type { StandInSource } from './standInAudio'
import { terrain, terrainBlocks } from './fixture'
import type { Bone } from '../src/lib/formats/hir'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import type { PauseVerb } from '../src/lib/game/pauseMenu'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'
import type { BattleSound } from '../src/renderer/src/audio/battleSound'
import { setSpeechOn, speechIsOn, speechOut } from '../src/renderer/src/audio/mixer'
import { pauseOnEngine } from '../src/renderer/src/audio/pauseLevels'
import { sarge } from '../src/renderer/src/audio/sarge'
import { createSpeech } from '../src/renderer/src/audio/speech'
import type { Speech } from '../src/renderer/src/audio/speech'
import type { UiCore } from '../src/renderer/src/ui/battle/core'

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** exe: 0x46937B — ten frames between the press and the shot. */
const FUSE_STEPS = Math.ceil(FIRE_FUSE / STEP_SECONDS)
/** Long past the fuse, and well inside the turn. */
const LONG_STEPS = FUSE_STEPS * 10

interface Field {
  sound: BattleSound
  instructor: Speech
  bus: BattleBus
  engine: Engine
  /** How many shots have left. */
  shots(): number
  /** One step, the rules told of the sound first (three/battle.ts). */
  step(count?: number): void
  /** FIRE pressed and let go, the rifle in hand. */
  fire(): void
  /** The pause menu opened, walked to SPEECH and worked sideways; it stays
   * open. */
  speechRow(verb: Extract<PauseVerb, 'left' | 'right'>): void
  /** …and closed by the pause button's own giving back. */
  close(): void
}

let up: Field | null = null

/** Every spoken line's source, whoever speaks it. The pause menu clicks at each
 * press as well, on the effects' bus, once its sample is loaded. */
const lines = (): StandInSource[] => sourcesInto(speechOut())

/** The app's own press on the pause menu. Its module brings the controller,
 * which hangs itself on `window` as it is imported. */
const pressOf = async (): Promise<(core: UiCore, verb: PauseVerb) => void> =>
  (await import('../src/renderer/src/ui/battle/pause')).pauseVerb

const field = async (): Promise<Field> => {
  const host = globalThis as unknown as { window?: unknown }
  host.window = {
    addEventListener: () => {},
    api: {
      loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }),
      // The bank of effects never arrives: nothing here is about it.
      loadSoundBank: () => new Promise<never>(() => {})
    }
  }
  const pauseVerb = await pressOf()
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['shooter'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [shooter] = game.players[0].pigs
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const instructor = createSpeech()
  const sound = createBattleSound(bus, { instructor: () => instructor.saying() !== 0 })
  const here = { x: 0, y: 0, z: 0 }
  sound.attend({ listener: () => ({ at: here, yaw: 0 }), acting: () => shooter.id, where: () => here, shake: () => {} })
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: CLIPS, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) {
      engine.battle.setSpeaking(sound.saying())
      engine.battle.setSargeSpeaking(sound.sargeSaying())
      engine.battle.setSpeechOn(sound.speechOn())
      engine.update(STEP_SECONDS)
    }
  }
  give(shooter.carrying, SKILL.RIFLE, 9)
  shooter.holding = SKILL.RIFLE
  step()
  for (let k = 0; engine.battle.view().readying > 0; k++) {
    if (k > 600) throw new Error('the rifle never came out')
    step()
  }
  // Only what the pause menu reads of the battle view (ui/battle/pause.ts).
  const core = { speech: instructor, state: { sound, pause: null } } as unknown as UiCore
  const made: Field = {
    sound,
    instructor,
    bus,
    engine,
    shots: () => heard.filter((event) => event.kind === 'fired').length,
    step,
    fire() {
      engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(false, false)
    },
    speechRow(verb) {
      if (core.state.pause === null) {
        core.state.pause = pauseOnEngine(1)
        sound.pauseOpened()
        instructor.hold()
        // CONTINUE, MASTER, SFX, SPEECH (lib/game/pauseMenu.ts).
        for (let row = 0; row < 3; row++) pauseVerb(core, 'down')
      }
      pauseVerb(core, verb)
    },
    close() {
      core.state.pause = null
      sound.pauseClosed()
      instructor.resume()
    }
  }
  up = made
  return made
}

test.beforeEach(openKnobs)

test.afterEach(() => {
  if (up !== null) {
    up.sound.dispose()
    up.instructor.dispose()
    up = null
  }
  delete (globalThis as unknown as { window?: unknown }).window
})

test('#1064 R1 with SPEECH off the attack line does not start and the shot goes at the end of its fuse', { tag: '@nodata' }, async () => {
  setSpeechOn(false)
  const one = await field()
  one.fire()
  // exe: speech/line-handle.md, 0x43AF9B..0x43AFB0 — the builder returns −1
  // before anything of the line is made: nothing said, no handle, no mouth
  // moving (0x46DBEC). The turn's own opening line (0x47256B) as the attack's.
  expect(one.sound.spoken()).toEqual([])
  expect(one.sound.speakers().size).toBe(0)
  one.step(FUSE_STEPS - 2)
  expect(one.shots(), 'the ten frames still run').toBe(0)
  one.step(2)
  // exe: 0x46DBD6 — the handle is −1, so `Pig::Attack` is called as the fuse
  // reads 0 (0x46DBCC).
  expect(one.shots()).toBe(1)
})

test('#1064 R2 a shot held by its line goes once SPEECH is turned off in the pause, and the line does not come back', { tag: '@nodata' }, async () => {
  const before = lines().length
  const one = await field()
  // The turn's opening line, which the attack's cuts.
  await expect.poll(() => lines().length).toBe(before + 1)
  one.fire()
  // UNCHANGED, SPEECH on: the line is up, and the shot waits for all of it.
  expect(one.sound.spoken()).toHaveLength(2)
  expect(one.sound.speakers().size).toBe(1)
  await expect.poll(() => lines().length).toBe(before + 2)
  const line = lines()[before + 1]
  expect(line.playing).toBe(true)
  one.step(LONG_STEPS)
  expect(one.shots(), 'held by the line').toBe(0)

  one.speechRow('left')
  // exe: 0x4923E1, 0x4923EB..0x492406 — the flag cleared and the line cut.
  expect(speechIsOn()).toBe(false)
  expect(one.sound.speakers().size).toBe(0)
  one.speechRow('right')
  one.close()
  // exe: anim/pause-sound.md § The unmute — the line test 0x43BB10 answers 0
  // at 0x43A712, so there is nothing to play on, SPEECH on again or not.
  expect(speechIsOn()).toBe(true)
  expect(line.playing).toBe(false)
  expect(lines()).toHaveLength(before + 2)
  one.step()
  // exe: 0x43DE26, 0x46DBD6 — the cut wrote −1 into the handle.
  expect(one.shots()).toBe(1)
})

for (const { who, starts, saying } of [
  {
    who: 'the sergeant',
    // The battle's own road to him: the `sergeant` event.
    starts: (one: Field) => {
      one.bus.emit({ kind: 'sergeant', section: 2, line: 1 })
      return sarge().started()
    },
    saying: (one: Field) => one.sound.sargeSaying()
  },
  {
    who: 'the training instructor',
    starts: (one: Field) => one.instructor.play(1),
    saying: (one: Field) => one.instructor.saying() !== 0
  }
]) {
  test(`#1064 R2 SPEECH turned off in the pause cuts the line of ${who}, and turned on again does not bring it back`, { tag: '@nodata' }, async () => {
    const before = lines().length
    const one = await field()
    // The turn's opening line has arrived, so the next source is this speaker's.
    await expect.poll(() => lines().length).toBe(before + 1)
    await starts(one)
    const made = lines().length
    expect(made).toBe(before + 2)
    const line: StandInSource = lines()[made - 1]
    expect(line.playing).toBe(true)
    one.speechRow('left')
    // exe: 0x4923EB..0x492406 — any answer of 0x43BB10 but 0 cuts the current
    // line: 1 a pig's, 2 the instructor's, 3 the sergeant's (0x43BB5F..0x43BB7A).
    expect(saying(one)).toBe(false)
    one.speechRow('right')
    one.close()
    // exe: 0x43A712..0x43A754 — nothing current, nothing played on.
    expect(line.playing).toBe(false)
    expect(lines()).toHaveLength(made)
    expect(saying(one)).toBe(false)
  })
}
