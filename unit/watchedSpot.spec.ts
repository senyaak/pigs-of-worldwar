// PHASE 002 (domain): where the look of the wait after a blow is drawn (#1131).
//
// exe: turns/crate-turn-camera.md (disasm repo) § The crate turn. A new subject
// writes its own place into the look point: `SetSubject` (0x49ECEA..0x49ED58) and
// mode 0's arm of `SetMode` (0x49FD12..0x49FD86). Only then does the look ease after
// the subject as that moves, a third of the way a frame (0x4A0A70). So the look
// jumps to another thing and glides after the same one; the remake draws the glide
// between its two last steps (three/tween.ts).

import { expect, test } from '@playwright/test'

import { beginAftermath, watchAftermath } from '../src/lib/game/aftermath'
import type { Aftermath } from '../src/lib/game/aftermath'
import type { Point } from '../src/lib/game/pose'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { marks, watchedSpot } from '../src/renderer/src/three/battle/drawn'
import { createTween } from '../src/renderer/src/three/tween'

const BLOW: Point = { x: 9984, y: -3032, z: 2560 }
const CRATE: Point = { x: 9984, y: -3008, z: 256 }

/** The scene's step boundaries over one wait: `step` moves the wait on, `look` is
 * where the picture has it that far into the step. */
function scene(aftermath: Aftermath): { step: (change: () => void) => void; look: (alpha: number) => Point } {
  let alpha = 0
  const nothing = { bullets: [], lobs: [], missile: null, homing: null, jetpack: { pack: null }, crates: [], pigs: [] }
  const tween = createTween()
  const core = {
    engine: { snapshot: () => ({ ...nothing, aftermath }), alpha: () => alpha },
    tween
  } as unknown as SceneCore
  return {
    step: (change) => {
      tween.from(marks(core))
      change()
      tween.to(marks(core))
    },
    look: (at) => {
      alpha = at
      return watchedSpot(core, aftermath)
    }
  }
}

test('#1131: the look goes to a made crate at once, not over a step', { tag: '@nodata' }, () => {
  const wait = beginAftermath(BLOW)
  const { step, look } = scene(wait)
  step(() => {})
  expect(look(0.5)).toEqual(BLOW)
  step(() => watchAftermath(wait, CRATE, 'crate:137'))
  // exe: 0x49FD12..0x49FD86: the look point is the crate's place in that step.
  for (const alpha of [0, 0.25, 0.9]) expect(look(alpha), `${alpha}`).toEqual(CRATE)
})

test('#1131: and so from one followed thing to another', { tag: '@nodata' }, () => {
  const wait = beginAftermath({ x: 0, y: 0, z: 0 }, 'pig:3')
  const { step, look } = scene(wait)
  step(() => watchAftermath(wait, { x: 60, y: 0, z: 0 }, 'pig:3'))
  step(() => watchAftermath(wait, CRATE, 'crate:137'))
  expect(look(0.25)).toEqual(CRATE)
  step(() => watchAftermath(wait, { x: 4000, y: 0, z: 0 }, 'crate:138'))
  expect(look(0.25)).toEqual({ x: 4000, y: 0, z: 0 })
})

test('#1131: and to a second blow that takes the spot of the first', { tag: '@nodata' }, () => {
  let wait = beginAftermath(BLOW)
  const tween = createTween()
  const core = {
    engine: {
      snapshot: () => ({ bullets: [], lobs: [], missile: null, homing: null, jetpack: { pack: null }, crates: [], pigs: [], aftermath: wait }),
      alpha: () => 0.25
    },
    tween
  } as unknown as SceneCore
  tween.from(marks(core))
  wait = beginAftermath({ x: 0, y: 0, z: 0 })
  tween.to(marks(core))
  expect(watchedSpot(core, wait)).toEqual({ x: 0, y: 0, z: 0 })
})

test('#1131 UNCHANGED: a thing followed as it moves is drawn between its two last steps', { tag: '@nodata' }, () => {
  const wait = beginAftermath(BLOW)
  const { step, look } = scene(wait)
  step(() => watchAftermath(wait, CRATE, 'crate:137'))
  step(() => watchAftermath(wait, { ...CRATE, y: CRATE.y + 40 }, 'crate:137'))
  // exe: 0x4A0A70: the subject the same, the look goes after it bit by bit.
  expect(look(0)).toEqual(CRATE)
  expect(look(0.25)).toEqual({ ...CRATE, y: CRATE.y + 10 })
  expect(look(0.75)).toEqual({ ...CRATE, y: CRATE.y + 30 })
})
