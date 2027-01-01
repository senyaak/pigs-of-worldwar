// PHASE 002 (domain) — SPEECH OFF, AND NO LINE OF THE SERGEANT'S OR THE
// INSTRUCTOR'S IS MADE (senyaak/pigs-of-worldwar#1743). The pigs' own lines are
// unit/speechOff.spec.ts; two machines whose SPEECH differs, unit/networkLink.spec.ts.
//
// `[exe]`, in the disasm repo: `speech/sarge-builder.md` and `speech/line-handle.md`
// — each builder tests the speech flag `[mgr+0x18]` before anything else, the
// sergeant's ahead of its own draw (0x43B856, the draw at 0x43B8EE), the
// instructor's at 0x43B539, and a line refused is never made: nothing of it can be
// heard later.

import { expect, test } from '@playwright/test'

import { heard, openKnobs, sources } from './standInAudio'
import { SEEDS, field, files } from './sargeField'
import type { Field } from './sargeField'
import { carrier } from './scriptCarrier'
import type { MapObject } from '../src/lib/formats/pog'
import { createBus } from '../src/lib/game/events'
import { SKILL } from '../src/lib/game/skills'
import { lineFor } from '../src/lib/game/tutorial'
import { VolumeRow } from '../src/lib/game/volumeControl'
import { applyArmySound, armySound } from '../src/renderer/src/audio/armySound'
import { setSpeechOn } from '../src/renderer/src/audio/mixer'
import { createSarge } from '../src/renderer/src/audio/sarge'
import { createSpeech } from '../src/renderer/src/audio/speech'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { listenTutorial } from '../src/renderer/src/ui/battle/tutorial'

/** Every sound file asked for, each there at once. */
const askedFor = (): string[] => {
  const asked: string[] = []
  ;(globalThis as unknown as { window?: unknown }).window = {
    addEventListener: () => {},
    api: {
      loadSound: (path: string) => {
        asked.push(path)
        return Promise.resolve({ ok: true, data: new ArrayBuffer(8) })
      }
    }
  }
  return asked
}

test.beforeEach(openKnobs)

test.afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window
})

/** What a map command does that he has a line for, by its opcode (exe:
 * script/notes.md: 1 makes a crate, 2 a medal, 4 takes medals back). */
const COMMANDS = [
  { what: 'a crate made', opcode: 1, value: 51 },
  { what: 'a medal made', opcode: 2, value: 1 },
  { what: 'medals taken back', opcode: 4, value: 1 }
]

/** The record asked about, and a crate's after it, both out of every pig's way. */
const records = (opcode: number, value: number): MapObject[] => [
  carrier(1, opcode, 0, value, 1, { x: 3000, z: 3000 }),
  carrier(2, 1, 0, 51, 1, { x: -3000, z: 3000 })
]

const made = (on: Field): number => on.heard.filter((event) => event.kind === 'crateMade').length

/** The record broken, and the battle stepped until its command has run: a pickup
 * more made, or the tally moved. */
const breaks = (on: Field, target: number): void => {
  const before = [made(on), on.ours[0].medals]
  on.bus.emit({ kind: 'broke', target, at: { x: 0, y: 0, z: 3000 }, bog: false })
  on.until(`what ${target} carries`, () => made(on) !== before[0] || on.ours[0].medals !== before[1])
}

for (const { what, opcode, value } of COMMANDS) {
  test(`#1743 R1 ${what} with SPEECH off: no line, and no roll taken for one`, { tag: '@nodata' }, () => {
    for (const seed of SEEDS) {
      const off = field(1, seed, { objects: records(opcode, value) })
      off.engine.battle.setSpeechOn(false)
      breaks(off, 1)
      // exe: 0x43B856..0x43B86B — refused.
      expect(files(off)).toEqual([])
      // What the command does is done all the same (script/notes.md).
      expect([made(off), off.ours[0].medals]).toEqual(opcode === 4 ? [0, -value] : [1, 0])

      // The same battle with a line of his up instead, where the speech call is
      // not reached at all and nothing is rolled (exe: 0x4AA2CE, 0x4AA4A5, 0x4AA3D8).
      const talking = field(1, seed, { objects: records(opcode, value) })
      talking.engine.battle.setSargeSpeaking(true)
      breaks(talking, 1)
      expect(files(talking)).toEqual([])

      // Both free to speak: the next line's roll is the same one of the stream.
      off.engine.battle.setSpeechOn(true)
      talking.engine.battle.setSargeSpeaking(false)
      for (const on of [off, talking]) breaks(on, 2)
      expect(files(off), `seed ${seed}`).toHaveLength(1)
      expect(files(off), `seed ${seed}`).toEqual(files(talking))
    }
  })
}

test('#1743 R1 a line asked of him with SPEECH off is not made, and SPEECH on again brings nothing', { tag: '@nodata' }, async () => {
  const asked = askedFor()
  const before = sources.length
  const sarge = createSarge()
  setSpeechOn(false)
  await sarge.play(4, 1)
  // exe: 0x43B856 — −1 before the name of the file is put together.
  expect([asked, sarge.spoken(), sarge.saying()]).toEqual([[], [], false])
  setSpeechOn(true)
  expect(sources).toHaveLength(before)
  await sarge.play(4, 2)
  expect(sources, 'UNCHANGED: with SPEECH on he speaks').toHaveLength(before + 1)
  sarge.dispose()
})

test("#1743 R2 with SPEECH off the instructor's words come up on the bar, and no clip of his starts", { tag: '@nodata' }, async () => {
  const asked = askedFor()
  const before = sources.length
  const speech = createSpeech()
  const bar: string[] = []
  // exe: tutorial/voice.md — clip N goes with `gtext` 209 + N.
  const battleText = Array.from({ length: 240 }, (_, index) => `gtext ${index}`)
  // exe: clip 21's text is one space, which the bar refuses (0x45EB9B..0x45EBB0).
  battleText[230] = ' '
  // Only what the script reads of the battle view (ui/battle/tutorial.ts).
  const core = {
    speech,
    hud: { say: (text: string) => bar.push(text) },
    state: { map: 'CAMP', battleText, step: 0, mineLineArmed: true }
  } as unknown as UiCore
  const bus = createBus()
  listenTutorial(core, bus)
  setSpeechOn(false)
  // exe: 0x465AD2..0x465C40 — the rifle's crate put down, clip 6.
  bus.emit({ kind: 'placed', id: 1, skill: SKILL.RIFLE, amount: 1 })
  // exe: 0x497F38..0x497F72 — a mine, clip 21: nobody is talking over it.
  bus.emit({ kind: 'mineTripped', at: { x: 0, y: 0, z: 0 } })
  // The bar has its text before the clip is asked for, and its own call tests no
  // switch (exe: 0x45EB10 at 0x465B99, ahead of 0x43B530 at 0x465BAB; the same at
  // each of the instructor's fifteen calls).
  expect(bar).toEqual([lineFor(battleText, 6), ''])
  // exe: 0x43B539..0x43B54B — refused.
  expect([asked, speech.spoken(), speech.saying()]).toEqual([[], [], 0])
  setSpeechOn(true)
  await Promise.resolve()
  expect(sources).toHaveLength(before)
  speech.dispose()
})

test('#1743 R3 VOICES turned off in VOLUME CONTROL leaves the line in the air to its end', { tag: '@nodata' }, async () => {
  askedFor()
  const voices = armySound.voices
  const sarge = createSarge()
  await sarge.play(21, 1)
  const line = sources[sources.length - 1]
  const level = heard(line.to as unknown as AudioNode)
  expect(level).toBeGreaterThan(0)
  armySound.voices = 0
  applyArmySound([VolumeRow.Voices])
  // exe: 0x42B5B0 — the flag written, and nothing else.
  expect([line.playing, heard(line.to as unknown as AudioNode), sarge.saying()]).toEqual([true, level, true])
  // …while the next one asked for is refused, and cuts nothing (0x43B856 comes
  // ahead of the cut at 0x43BAB7).
  await sarge.play(21, 2)
  expect(line.playing).toBe(true)
  armySound.voices = voices
  sarge.dispose()
})
