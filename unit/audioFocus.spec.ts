// PHASE 002 (domain) — THE WINDOW'S FOCUS AND THE MIX: away from the front,
// every sound but the music is silent and plays on (audio/focus.ts,
// audio/mixer.ts). The wiring into the real app is `e2e/002/alt-tab.spec.ts`.
//
// The source, `[exe]`, `library/window-focus.md` § The sound: no DirectSound
// buffer the exe makes asks for global focus (a sample's flags 0x100EA at
// 0x43E15F, a speech line's 0x100E0 at 0x43D650), so while the game is not the
// foreground window every effect and every spoken line is silenced, and keeps
// playing; the music is an MCI CD play, which that does not reach.
//
// The context is the stand-in of `unit/standInAudio.ts`.

import { test, expect } from '@playwright/test'

import { audioClock, context, musicOut, resumeAudio, speechOut, effectsOut, suspendAudio, wakeAudio } from '../src/renderer/src/audio/mixer'
import { followFocus, setForeground } from '../src/renderer/src/audio/focus'
import type { FocusSource } from '../src/renderer/src/audio/focus'
import { heard } from './standInAudio'

// The mixer is built on first use; every test starts with it built, so each
// stands on its own in a worker Playwright has restarted.
test.beforeEach(() => {
  if (effectsOut() === null) throw new Error('the stand-in context was not taken')
})

test.afterEach(() => {
  setForeground(true)
  resumeAudio()
})

test('away from the front, the effects and the speech are silent and the music is not', { tag: '@nodata' }, () => {
  const window = new EventTarget()
  const unbind = followFocus(window as unknown as FocusSource, true)
  const music = heard(musicOut())
  expect(heard(effectsOut())).toBe(1)
  expect(heard(speechOut())).toBe(1)

  window.dispatchEvent(new Event('blur'))
  // exe: library/window-focus.md § The sound — no buffer has GLOBALFOCUS, so
  // every effect and spoken line, the sergeant's included, goes silent.
  expect(heard(effectsOut())).toBe(0)
  expect(heard(speechOut())).toBe(0)
  // …and the CD music plays on, heard (anim/cd-music.md, an MCI play).
  expect(heard(musicOut())).toBe(music)
  expect(heard(musicOut())).toBeGreaterThan(0)
  // They play on unheard: the context is not stopped, its clock runs.
  expect(audioClock()?.state).toBe('running')

  window.dispatchEvent(new Event('focus'))
  expect(heard(effectsOut())).toBe(1)
  expect(heard(speechOut())).toBe(1)
  unbind()
})

test('a window that starts without the focus starts silent', { tag: '@nodata' }, () => {
  const window = new EventTarget()
  const unbind = followFocus(window as unknown as FocusSource, false)
  expect(heard(effectsOut())).toBe(0)
  expect(audioClock()?.sound).toBe(0)
  window.dispatchEvent(new Event('focus'))
  expect(audioClock()?.sound).toBe(1)
  unbind()
})

test('a cue fired while away still plays, unheard', { tag: '@nodata' }, async () => {
  const window = new EventTarget()
  const unbind = followFocus(window as unknown as FocusSource, true)
  window.dispatchEvent(new Event('blur'))
  // Chromium's autoplay gate holds a fresh context suspended, and every play
  // site wakes it. Away from the front the cue still starts — a muted buffer
  // plays — so it has got on by the time the window is back
  // (library/window-focus.md § What the player sees).
  const ctx = context()
  if (ctx === null) throw new Error('the stand-in context was not made')
  await ctx.suspend()
  wakeAudio()
  expect(audioClock()?.state).toBe('running')
  expect(audioClock()?.sound).toBe(0)
  unbind()
})

test('the pause is a suspend of its own, and the focus does not lift it', { tag: '@nodata' }, () => {
  const window = new EventTarget()
  const unbind = followFocus(window as unknown as FocusSource, true)
  suspendAudio()
  window.dispatchEvent(new Event('blur'))
  window.dispatchEvent(new Event('focus'))
  expect(audioClock()?.state).toBe('suspended')
  wakeAudio()
  expect(audioClock()?.state).toBe('suspended')
  resumeAudio()
  expect(audioClock()?.state).toBe('running')
  unbind()
})
