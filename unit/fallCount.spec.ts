// PHASE 002 (domain) — THE FRAME A PLAIN FALL TURNS INTO FLYING, launch by launch.
//
// The exe counts a plain fall's frames and turns it into FLYING past a count of 25
// (0x46E95D). A running jump and a walk off an edge are counted once before they have
// flown a frame, a standing jump is not (`movement/jump.md` in the disasm repo), so the
// one is FLYING after 25 frames and the other after 26 (senyaak/pigs-of-worldwar#937).

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createLocomotion, isFlying, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { terrain } from './fixture'

const NORTH = 0
const STILL = { walk: 0, turn: 0, jump: false }
const FLAT = terrain(() => 0)
/** Ground no fall here comes down to: the launches fly over it. */
const DEEP = terrain(() => -12000)
/** An object's top 400 up that ends at z = 512, to walk off. */
const DECK: Obstruction = {
  ...NO_OBSTACLES,
  standOn: (_x, z) => (z <= 512 ? -400 : null)
}

const launches: Record<string, { flies: number; launch: () => LocomotionState }> = {
  // exe: movement/jump.md, 0x46E8FA..0x46E8FF — launched in the switch it then leaves.
  'a standing jump': {
    flies: 26,
    launch: () => {
      const state = createLocomotion(FLAT, 0, 0, NORTH)
      updateLocomotion(state, FLAT, { ...STILL, jump: true }, FRAME_SECONDS)
      for (let i = 0; i < 100 && state.airborne === null; i++) updateLocomotion(state, FLAT, STILL, FRAME_SECONDS)
      return state
    }
  },
  // exe: movement/jump.md, 0x46DCD5..0x46DCE4 — launched before the switch, which counts it.
  'a running jump': {
    flies: 25,
    launch: () => {
      const state = createLocomotion(FLAT, 0, 0, NORTH)
      updateLocomotion(state, FLAT, { walk: 1, turn: 0, jump: true }, FRAME_SECONDS)
      return state
    }
  },
  // exe: movement/jump.md, 0x46B969 — `StartFalling` out of the walk, before the switch.
  'a walk off an edge': {
    flies: 25,
    launch: () => {
      const state = createLocomotion(FLAT, 0, 500, NORTH, { y: -400, obstruction: DECK })
      for (let i = 0; i < 10 && state.airborne === null; i++) {
        updateLocomotion(state, FLAT, { ...STILL, walk: 1 }, FRAME_SECONDS, DECK)
      }
      return state
    }
  }
}

for (const [name, { flies, launch }] of Object.entries(launches)) {
  /** Launched, and `frames` flown over ground it does not reach. */
  const flown = (frames: number): LocomotionState => {
    const state = launch()
    expect(state.airborne, 'the fixture launched it').not.toBeNull()
    for (let i = 0; i < frames; i++) updateLocomotion(state, DEEP, STILL, FRAME_SECONDS)
    return state
  }

  test(`#937: ${name} is FLYING after ${flies} frames, and not after ${flies - 1}`, { tag: '@nodata' }, () => {
    // exe: 0x46E95D — the count is past 0x19.
    expect(isFlying(flown(flies - 1).airborne!)).toBe(false)
    expect(isFlying(flown(flies).airborne!)).toBe(true)
  })

  test(`#937: ${name} down in frame ${flies} lands plain, and in the next is answered as FLYING`, { tag: '@nodata' }, () => {
    const downIn = (frame: number): boolean => {
      const state = flown(frame - 1)
      state.y = DEEP.height(state.x, state.z) - 1
      state.airborne!.vy = fromExeSpeed(60)
      updateLocomotion(state, DEEP, STILL, FRAME_SECONDS)
      expect(state.impact, 'the fixture made a contact').not.toBeNull()
      return state.impact!.flying
    }
    // exe: 0x4A8955, 0x4A8982 — a frame's contacts are answered before its count.
    expect(downIn(flies)).toBe(false)
    expect(downIn(flies + 1)).toBe(true)
  })
}

test('#937: the count is of whole frames, whatever steps they are flown in', { tag: '@nodata' }, () => {
  const state = launches['a running jump'].launch()
  let seconds = 0
  while (!isFlying(state.airborne!)) {
    updateLocomotion(state, DEEP, STILL, STEP_SECONDS)
    seconds += STEP_SECONDS
  }
  expect(seconds).toBeCloseTo(25 * FRAME_SECONDS, 6)
})
