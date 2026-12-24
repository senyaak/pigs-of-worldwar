// PHASE 002 (domain) — THE SERGEANT'S LINE IS UP EXACTLY AS LONG AS ONE OF HIS
// IS LOADING OR PLAYING (audio/sarge.ts), whatever was asked for meanwhile, and
// the turn's card stands no longer than that (#1768).
//
// `[exe]` `speech/line-handle.md`, `speech/sarge-builder.md` (the disasm repo):
// the manager has ONE current line (`[mgr+0x148]`) and the question whether he
// talks (0x43BB10) looks at that one alone. The builder cuts the line up and
// starts the new one in the same call (0x43BAAD..0x43BAEF), so a line cut or
// one that could not start is up for nobody. Here a line's file is loaded on
// the way, which the exe's player never waits for.
//
// The context is the stand-in of `unit/standInAudio.ts`; what the card itself
// asks is `unit/turnStartCard.spec.ts`.

import { test, expect } from '@playwright/test'

import { openKnobs, sources } from './standInAudio'
import { handOverTo, field } from './sargeField'
import { createBus } from '../src/lib/game/events'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { sargeFile } from '../src/lib/game/sergeant'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'
import type { BattleSound } from '../src/renderer/src/audio/battleSound'
import { createSarge, sarge as theSarge } from '../src/renderer/src/audio/sarge'

/** The section of the supply drop's lines (exe: 0x4AA60D). */
const SUPPLY = 4

type Loaded = { ok: true; data: ArrayBuffer } | { ok: false; error: string }

/** The preload's `loadSound`, answering when the test says so. */
const heldFiles = (): {
  arrive(section: number, line: number): void
  missing(section: number, line: number): void
  broken(section: number, line: number): void
} => {
  const waiting = new Map<string, { answer: (file: Loaded) => void; refuse: (error: Error) => void }>()
  const host = globalThis as unknown as { window?: unknown; document?: unknown }
  // A failure is reported on the screen's strip too (failures/strip.ts).
  const element = (): object => ({ style: {}, children: [], append: () => {}, setAttribute: () => {}, addEventListener: () => {} })
  host.document = { createElement: element, body: element() }
  host.window = {
    addEventListener: () => {},
    api: {
      logTelemetry: () => {},
      loadSound: (path: string) =>
        new Promise<Loaded>((answer, refuse) => {
          waiting.set(path, { answer, refuse })
        }),
      loadSoundBank: () => new Promise<never>(() => {})
    }
  }
  const asked = (section: number, line: number) => {
    const path = sargeFile(section, line)
    const one = waiting.get(path)
    if (one === undefined) throw new Error(`${path} was not asked for`)
    return one
  }
  return {
    arrive: (section, line) => asked(section, line).answer({ ok: true, data: new ArrayBuffer(8) }),
    missing: (section, line) => asked(section, line).answer({ ok: false, error: 'no such file' }),
    broken: (section, line) => asked(section, line).refuse(new Error('the road to the files is gone'))
  }
}

/** The line in the air runs to its end, as a real source does. */
const runOut = (): void => {
  const going = sources[sources.length - 1]
  expect(going.playing).toBe(true)
  going.stop()
}

test.beforeEach(openKnobs)

test.afterEach(() => {
  const host = globalThis as unknown as { window?: unknown; document?: unknown }
  delete host.window
  delete host.document
})

for (const { order, lands } of [
  { order: 'in the order asked', lands: [1, 2] },
  { order: 'the second first', lands: [2, 1] }
]) {
  test(`#1768 two lines asked for before a file lands, landing ${order}: the second is heard, and he is quiet after it`, { tag: '@nodata' }, async () => {
    const files = heldFiles()
    const before = sources.length
    const sarge = createSarge()
    const first = sarge.play(SUPPLY, 1)
    const second = sarge.play(SUPPLY, 2)
    for (const line of lands) files.arrive(SUPPLY, line)
    await Promise.all([first, second])
    // exe: 0x43BAAD..0x43BAB7 — the second cut the first, which nothing brings
    // back: one line of his.
    expect(sources).toHaveLength(before + 1)
    expect(sarge.saying(), 'the second plays').toBe(true)
    runOut()
    // exe: 0x43BB10 — no current line, so the answer is 0.
    expect(sarge.saying(), 'nothing of his is loading or playing').toBe(false)
    sarge.dispose()
  })
}

test("#1768 the turn's card after two lines asked for at once ends on a key", { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const sarge = createSarge()
  const on = field(1, 1)
  handOverTo(on, 1)
  /** A second of the card, a key on every step of it. */
  const second = (): void => {
    for (let at = 0; at < 1 / STEP_SECONDS && on.game.starting; at++) {
      on.engine.battle.setSargeSpeaking(sarge.saying())
      on.engine.battle.beginTurn()
      on.engine.update(STEP_SECONDS)
    }
  }
  const both = [sarge.play(SUPPLY, 1), sarge.play(SUPPLY, 2)]
  files.arrive(SUPPLY, 1)
  files.arrive(SUPPLY, 2)
  await Promise.all(both)
  second()
  // exe: 0x4912FA..0x491308 — his line plays, and no key ends the card.
  expect(on.game.starting).toBe(true)
  runOut()
  second()
  // exe: 0x4912E0..0x491366 — half a second past, a key, and no line of his.
  expect(on.game.starting, 'START OF TURN stands for ever').toBe(false)
  sarge.dispose()
})

test('a line that cannot be had is up for nobody', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const sarge = createSarge()
  const absent = sarge.play(SUPPLY, 1)
  files.missing(SUPPLY, 1)
  await absent
  // exe: speech/sarge-builder.md, 0x43BB80 — no file, no slot: the builder
  // keeps −1 for the current line (0x43BAEF).
  expect(sarge.saying(), 'the file is missing').toBe(false)
  const refused = sarge.play(SUPPLY, 2)
  files.broken(SUPPLY, 2)
  await refused
  expect(sarge.saying(), 'the load itself failed').toBe(false)
  // One that fails under another takes nothing from it.
  const lost = sarge.play(SUPPLY, 3)
  const heard = sarge.play(SUPPLY, 4)
  files.arrive(SUPPLY, 4)
  await heard
  files.missing(SUPPLY, 3)
  await lost
  expect(sarge.saying()).toBe(true)
  runOut()
  expect(sarge.saying()).toBe(false)
  sarge.dispose()
})

test('a line whose file lands under the pause waits for its end, and is over once it has run', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const sarge = createSarge()
  const line = sarge.play(SUPPLY, 1)
  sarge.hold()
  files.arrive(SUPPLY, 1)
  await line
  // exe: anim/pause-sound.md, 0x43A659..0x43A69F — a held line is still up.
  expect(sarge.saying()).toBe(true)
  sarge.resume()
  runOut()
  expect(sarge.saying()).toBe(false)
  sarge.dispose()
})

for (const { what, line, cut } of [
  // exe: 0x4923EB..0x492406 — SPEECH off cuts the current line.
  { what: 'SPEECH turned off in the pause', line: 5, cut: (sound: BattleSound) => sound.speechOff() },
  // exe: anim/pause-sound.md — the mission left from the pause.
  { what: 'the mission aborted in the pause', line: 6, cut: (sound: BattleSound) => sound.pauseAborted() },
  // exe: 0x43C5A0 — every line stopped at the battle's end.
  { what: "the battle's end", line: 7, cut: (sound: BattleSound) => sound.dispose() }
]) {
  for (const landed of [true, false]) {
    test(`${what} ends his line for good, ${landed ? 'playing' : 'its file still on the way'}`, { tag: '@nodata' }, async () => {
      const files = heldFiles()
      const section = landed ? SUPPLY : SUPPLY + 1
      const bus = createBus()
      const sound = createBattleSound(bus, { instructor: () => false })
      const before = sources.length
      bus.emit({ kind: 'sergeant', section, line })
      if (landed) {
        files.arrive(section, line)
        await theSarge().started()
        expect(sources).toHaveLength(before + 1)
      }
      expect(sound.sargeSaying()).toBe(true)
      cut(sound)
      expect(theSarge().saying(), 'cut').toBe(false)
      if (!landed) {
        files.arrive(section, line)
        await theSarge().started()
        expect(sources, 'a line cut on its way was heard after all').toHaveLength(before)
      }
      expect(theSarge().saying()).toBe(false)
      sound.dispose()
    })
  }
}
