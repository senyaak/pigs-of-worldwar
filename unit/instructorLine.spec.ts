// PHASE 002 (domain) — THE TRAINING INSTRUCTOR'S LINE IS UP FROM THE ASK
// (audio/speech.ts), and a newer one has the voice whichever file arrives first.
//
// `[exe]` `speech/line-handle.md` (the disasm repo): his builder 0x43B530 cuts
// the line up (0x43B7FC) and starts the new one in the call that asks for it,
// so the next question whether he is talking (0x43BB10) is already answered
// yes, and a pig's line asked then is refused (0x43AF85..0x43AF98). Here a
// line's file is loaded on the way, which the exe's player never waits for.
//
// The context is the stand-in of `unit/standInAudio.ts`.

import { test, expect } from '@playwright/test'

import './standInAudio'
import { context } from '../src/renderer/src/audio/mixer'
import { createSpeech } from '../src/renderer/src/audio/speech'

/** The preload's `loadSound`, answering when the test says so. */
const heldFiles = (): { arrive(clip: number): void } => {
  const waiting = new Map<string, (file: { ok: true; data: ArrayBuffer }) => void>()
  const host = globalThis as unknown as { window?: unknown }
  host.window = {
    api: {
      loadSound: (path: string) =>
        new Promise((resolve) => {
          waiting.set(path, resolve)
        })
    }
  }
  return {
    arrive(clip) {
      const path = `Speech/Sku1/Train1/tr1_en${String(clip).padStart(2, '0')}.wav`
      const answer = waiting.get(path)
      if (answer === undefined) throw new Error(`${path} was not asked for`)
      answer({ ok: true, data: new ArrayBuffer(8) })
    }
  }
}

test.afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window
})

test('he is talking from the moment a line is asked, its file still on the way', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const speech = createSpeech()
  expect(speech.saying()).toBe(0)
  const started = speech.play(2)
  // exe: speech/line-handle.md, 0x43BB10 — the manager's current line is his.
  expect(speech.saying(), 'asked, and not loaded yet').toBe(2)
  files.arrive(2)
  await started
  expect(speech.saying()).toBe(2)
  speech.dispose()
})

test('a newer line has the voice, though the older file arrives last', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const speech = createSpeech()
  const older = speech.play(1)
  const newer = speech.play(2)
  files.arrive(2)
  await newer
  expect(speech.saying()).toBe(2)
  // exe: speech/line-handle.md § How a line ends, 0x43B7FC — the new line cut
  // the old one; nothing brings it back.
  files.arrive(1)
  await older
  expect(speech.saying(), 'the older line spoke over the newer').toBe(2)
  speech.dispose()
})

test('stopped while its file is on the way, a line never starts', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const speech = createSpeech()
  const givenUp = speech.play(2)
  speech.stop()
  files.arrive(2)
  await givenUp
  expect(speech.saying()).toBe(0)
  speech.dispose()
})

test('a line asked twice while its file is on the way is spoken once', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const speech = createSpeech()
  const ctx = context()
  if (ctx === null) throw new Error('the stand-in context was not taken')
  let sources = 0
  const make = ctx.createBufferSource.bind(ctx)
  ctx.createBufferSource = () => {
    sources++
    return make()
  }
  try {
    const first = speech.play(2)
    files.arrive(2)
    const second = speech.play(2)
    await first
    files.arrive(2)
    await second
    expect(speech.saying()).toBe(2)
    // exe: speech/line-handle.md § How a line ends, 0x43B7FC — one line of his
    // at a time.
    expect(sources, 'two of him at once').toBe(1)
  } finally {
    ctx.createBufferSource = make
  }
  speech.dispose()
})
