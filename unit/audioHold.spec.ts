// PHASE 002 (domain) — WHAT HOLDS THE SOUND: the pause and a hidden window,
// each on its own, and the context running only when neither holds it
// (audio/bank.ts, audio/visibility.ts). The wiring into the real app is
// `e2e/002/alt-tab.spec.ts`; this is the two holds crossing, which the app
// cannot be steered into on cue.
//
// The bank keeps ONE context for the app, made on first use, so this file
// hands it a stand-in context before anything asks for one, and every test
// leaves both holds let go. The stand-in stays the bank's for the rest of the
// worker: a later spec in `unit/` that wants the bank's real mixer has none
// to want — Node has no AudioContext — and would find this one.

import { test, expect } from '@playwright/test'

import { audioClock, context, resumeAudio, suspendAudio, wakeAudio } from '../src/renderer/src/audio/bank'
import { followVisibility } from '../src/renderer/src/audio/visibility'
import type { Watched } from '../src/renderer/src/audio/visibility'

/** A context that only keeps its state — all the holds ever touch. */
class StandInContext {
  state: AudioContextState = 'running'
  currentTime = 0
  suspend(): Promise<void> {
    this.state = 'suspended'
    return Promise.resolve()
  }
  resume(): Promise<void> {
    this.state = 'running'
    return Promise.resolve()
  }
}

/** A page whose visibility the test sets, and which says so the way a
 * document does: by `visibilitychange`. */
class Page extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible'
  set(hidden: boolean): void {
    this.visibilityState = hidden ? 'hidden' : 'visible'
    this.dispatchEvent(new Event('visibilitychange'))
  }
}

;(globalThis as unknown as { AudioContext: unknown }).AudioContext = StandInContext
context()

const state = (): AudioContextState | undefined => audioClock()?.state

test('a hidden page holds the sound and a shown one lets it go', { tag: '@nodata' }, () => {
  const page = new Page()
  const unbind = followVisibility(page as unknown as Watched)
  expect(state()).toBe('running')
  page.set(true)
  expect(state()).toBe('suspended')
  page.set(false)
  expect(state()).toBe('running')
  unbind()
})

test('a page shown over an open pause stays held until the pause shuts', { tag: '@nodata' }, () => {
  const page = new Page()
  const unbind = followVisibility(page as unknown as Watched)
  suspendAudio()
  page.set(true)
  page.set(false)
  // The menu is still up: showing the window is not leaving the pause.
  expect(state()).toBe('suspended')
  resumeAudio()
  expect(state()).toBe('running')
  unbind()
})

test('a pause shut while the page is hidden stays held until it is shown', { tag: '@nodata' }, () => {
  const page = new Page()
  const unbind = followVisibility(page as unknown as Watched)
  suspendAudio()
  page.set(true)
  resumeAudio()
  expect(state()).toBe('suspended')
  page.set(false)
  expect(state()).toBe('running')
  unbind()
})

test('a sound cued while the page is hidden does not wake the context', { tag: '@nodata' }, () => {
  const page = new Page()
  const unbind = followVisibility(page as unknown as Watched)
  page.set(true)
  // Every play site wakes the context first (audio/speech.ts) — the speech
  // clip that finished loading behind an alt-tab among them.
  wakeAudio()
  expect(state()).toBe('suspended')
  page.set(false)
  expect(state()).toBe('running')
  unbind()
})
