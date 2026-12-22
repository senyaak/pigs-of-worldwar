// THE FRONT END'S SETTLED FLAG (src/renderer/src/ui/settled.ts), the exe's
// `[0x512E48]`: who clears it, and what the particles and the squad's award make
// of it (#794). Read in the disasm repo's `frontend/particles.md` and
// `frontend/coins.md`, at the addresses beside each assertion. That the main
// menu's flip really empties the list, and that the award really flies in under
// a squad still arriving, are e2e/001/sparks.spec.ts and
// e2e/002/first-award.spec.ts.
//
// A tick here is the exe's own order: input's requests, the walk of the record
// on show, its update's requests, then whoever reads the flag.

import { expect, test } from '@playwright/test'

import { drive } from '../src/renderer/src/ui/drive'
import { widget } from '../src/renderer/src/ui/frames'
import { NamePhase, nameMotion } from '../src/renderer/src/ui/nameMotion'
import { awardStarts } from '../src/renderer/src/ui/particles/coin'
import { FrontendKind } from '../src/renderer/src/ui/particles/kinds'
import {
  clearParticles,
  particleCounts,
  spawnSparks,
  spawnSteam,
  tickParticles
} from '../src/renderer/src/ui/particles/list'
import { settled, walkRecord } from '../src/renderer/src/ui/settled'

/** A kind neither ambient arm spawns on (0x419320), so the list holds what the
 * spec puts on it. */
const pump = (): void => tickParticles({ kind: FrontendKind.Confirm })
const STILL = { x: 100, y: 50, vx: 0, vy: 0 }

test.beforeEach(clearParticles)
test.afterEach(clearParticles)

test('#794 R1 a widget asked for another frame clears the flag, for that tick', { tag: '@nodata' }, () => {
  // exe: 0x423E10 - the frame asked for against the one it is on, and only a
  // different one writes the flag (0x423E60).
  const plates = widget(0)
  walkRecord(false)
  expect(settled()).toBe(true)
  plates.goTo(0)
  expect(settled(), 'asked for the frame it is on').toBe(true)
  plates.goTo(6)
  expect(settled(), 'asked for another').toBe(false)
  // exe: 0x427879 - the next tick's walk sets it again.
  walkRecord(false)
  expect(settled(), 'the next tick').toBe(true)
})

test('#794 R1 it is the request, not the travel', { tag: '@nodata' }, () => {
  // exe: 0x423F63..0x423F75 - the menu's plates are asked once, while they do
  // not walk (0x420030), so the ticks they are still on their way after it are
  // settled. A step of three ticks here, to have them on their way.
  const plates = widget(0)
  const once: { walking: boolean; settled: boolean }[] = []
  for (let tick = 0; tick < 3; tick++) {
    walkRecord(false)
    if (!plates.walking() && plates.frame() !== 3) plates.goTo(3, 3)
    once.push({ walking: plates.walking(), settled: settled() })
    plates.tick()
  }
  expect(plates.frame()).toBe(3)
  expect(once).toEqual([
    { walking: true, settled: false },
    { walking: true, settled: true },
    { walking: true, settled: true }
  ])

  // exe: 0x425262 - LOAD ARMY's and SAVE ARMY's panel is asked for frame 4 on
  // every tick, so the flag is down on each it is not there yet, and up on the
  // first it is.
  const panel = widget(0)
  for (let tick = 0; panel.frame() !== 4; tick++) {
    walkRecord(false)
    panel.goTo(4)
    panel.tick()
    expect(settled(), `tick ${tick}, on the way`).toBe(false)
  }
  walkRecord(false)
  panel.goTo(4)
  expect(settled(), 'the panel is open').toBe(true)
})

test('#794 R1 on such a tick a cloud does not breathe and its puffs age three', { tag: '@nodata' }, () => {
  const plates = widget(0)
  spawnSteam(STILL)
  walkRecord(false)
  pump()
  // exe: 0x419D96 - a puff a tick while it is settled.
  expect(particleCounts().puffs).toBe(1)
  // exe: 0x419DA0 - and none on a tick it is not. The ages are 0x419AF7's one
  // and 0x419E18's two more, against a life of 25 (0x419E00): the first puff is
  // 24 after eight such ticks and gone on the ninth, where at one a tick it
  // would live 25.
  const puffs: number[] = []
  for (let tick = 0; tick < 9; tick++) {
    walkRecord(false)
    plates.goTo(plates.frame() === 0 ? 1 : 0)
    plates.tick()
    pump()
    puffs.push(particleCounts().puffs)
  }
  expect(puffs).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 0])
})

test('#794 R1 and every burst of sparks dies on it', { tag: '@nodata' }, () => {
  const plates = widget(0)
  spawnSparks(STILL)
  for (let tick = 0; tick < 2; tick++) {
    walkRecord(false)
    pump()
  }
  expect(particleCounts()).toMatchObject({ bursts: 1, sparks: 8 })
  // exe: 0x41A0C6 - a burst whose pump finds the flag clear is dead, one thrown
  // on the same tick with it.
  walkRecord(false)
  plates.goTo(6)
  spawnSparks(STILL)
  pump()
  expect(particleCounts()).toMatchObject({ bursts: 0, sparks: 0 })
})

test('#794 R1 what a key asks for never reaches the particles', { tag: '@nodata' }, () => {
  // exe: 0x418350 moves the light, and asks the needle and the lamps for their
  // frames (0x427C90), ahead of the walker, whose 0x427879 sets the flag again.
  const needle = widget(0)
  const lamp = widget(2)
  spawnSteam(STILL)
  needle.goTo(3)
  lamp.goTo(0)
  expect(settled(), 'cleared by the request').toBe(false)
  walkRecord(false)
  needle.tick()
  lamp.tick()
  expect(settled(), 'and set again by the walk').toBe(true)
  pump()
  expect(particleCounts().puffs, 'the cloud breathes').toBe(1)
})

test('#794 R1 the name entry drops it on the tick its panel is asked to unroll', { tag: '@nodata' }, () => {
  // exe: 0x424F50..0x424F7A - widget 18, built on frame 0 (0x41BD53) and
  // walking nowhere (0x41B3BB), is asked for frame 6, once, on the entrance's
  // first tick. The remake unrolls it from the landing, and the drop is there
  // with it until senyaak/pigs-of-worldwar#1526: what is held here is that the
  // two come together.
  const motion = nameMotion()
  const dropped: number[] = []
  let tick = 0
  for (; motion.phase() !== NamePhase.Here; tick++) {
    const before = motion.cells().gate
    walkRecord(false)
    motion.tick()
    if (settled()) continue
    dropped.push(tick)
    expect([before, motion.cells().gate], 'the panel takes its first step').toEqual([0, 1])
  }
  expect(dropped).toHaveLength(1)
})

test('#794 R2 the award starts on the first tick of the squad\'s arrival', { tag: '@nodata' }, () => {
  // exe: 0x4287CB..0x428830 - an award waiting and the flag set, no test of
  // where the squad stands; the walker sets the flag all through the slide-in.
  const squad = drive(-700)
  squad.restart()
  squad.tick()
  walkRecord(false)
  expect(squad.phase()).toBe('arriving')
  expect(awardStarts(2)).toBe(true)
  expect(awardStarts(0), 'nothing was won').toBe(false)
})

test('#794 R2 a widget re-aimed on that tick puts the award off by one', { tag: '@nodata' }, () => {
  const furniture = widget(0)
  walkRecord(false)
  furniture.goTo(6)
  furniture.tick()
  // exe: 0x423E60 before 0x4287D4.
  expect(awardStarts(1)).toBe(false)
  walkRecord(false)
  furniture.tick()
  expect(awardStarts(1)).toBe(true)
})

test('#794 UNCHANGED a record that is leaving holds it clear', { tag: '@nodata' }, () => {
  // exe: 0x42A27A - on every tick of the way out: no breath, the sparks dead,
  // and no award starts.
  spawnSteam(STILL)
  spawnSparks(STILL)
  for (let tick = 0; tick < 3; tick++) {
    walkRecord(true)
    expect(settled()).toBe(false)
    expect(awardStarts(1)).toBe(false)
    pump()
    expect(particleCounts()).toMatchObject({ clouds: 1, puffs: 0, bursts: 0 })
  }
})
