// PHASE 002 (domain) — ONE VOICE, INSIDE ONE FRAME (#1768): a line of the
// sergeant's is up from the moment the rules ask for it, before the sound has
// been asked anything. A whole headless engine on flat ground; no installation.
//
// `[exe]` `speech/sarge-builder.md`, `script/notes.md` (the disasm repo): the
// builder has the line up as it returns (`[slot+9]` = 1 at 0x43BCC5, the current
// line at 0x43BAEF), so the next asker in the same step hears 3 from 0x43BB10 and
// passes its own line over, roll and all (0x4AA2CE, 0x4AA5DB). Here the sound
// tells the rules once a frame (`setSargeSpeaking`), so within a frame the
// engine knows it by itself (lib/game/battle/sargeVoice.ts).
//
// The real map it was found on is e2e/002/two-crates-one-line.spec.ts; the
// gates one by one, on what the sound told, are unit/scriptDrop.spec.ts and
// unit/medalTally.spec.ts.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { field, files, handOverTo } from './sargeField'
import type { Field } from './sargeField'
import { carrier } from './scriptCarrier'

/** exe: script/notes.md — opcode 1 makes a crate at once; 51 is any weapon's
 * crate byte. Two of them, out of every pig's way. */
const pair = (): MapObject[] => [
  carrier(1, 1, 0, 51, 1, { x: 3000, z: 3000 }),
  carrier(2, 1, 0, 51, 1, { x: -3000, z: 3000 })
]

/** Both carriers broken by one blow. */
const breakBoth = (on: Field): void => {
  for (const target of [1, 2]) on.bus.emit({ kind: 'broke', target, at: { x: 0, y: 0, z: 3000 }, bog: false })
}

const kinds = (on: Field, kind: BattleEvent['kind']): number => on.heard.filter((event) => event.kind === kind).length

test('two crates made in one step have one line between them', { tag: '@nodata' }, () => {
  const on = field(1, 1, { objects: pair() })
  breakBoth(on)
  on.until('the crates', () => kinds(on, 'crateMade') > 0)
  expect(kinds(on, 'crateMade'), 'both in the same step').toBe(2)
  // exe: 0x4AA2CE — the second is made all the same, and nothing said of it.
  expect(files(on)).toHaveLength(1)
})

test('a line asked for holds the card in the steps left of its frame', { tag: '@nodata' }, () => {
  const on = field(1, 1)
  handOverTo(on, 1)
  for (let at = 0; at < 1 / STEP_SECONDS; at++) on.engine.update(STEP_SECONDS)
  let step = 0
  // A frame of three steps: his line in the first, a key in the third.
  on.engine.update(3 * STEP_SECONDS + STEP_SECONDS / 2, () => {
    step++
    if (step === 1) on.bus.emit({ kind: 'sergeant', section: 4, line: 1 })
    if (step === 3) on.engine.battle.beginTurn()
  })
  expect(step).toBe(3)
  // exe: 0x4912FA..0x491308 — his line is up: the key does nothing.
  expect(on.game.starting).toBe(true)
  // The next frame goes by what the sound tells, and here it tells of no line.
  on.engine.battle.setSargeSpeaking(false)
  on.engine.update(STEP_SECONDS)
  on.engine.battle.beginTurn()
  expect(on.game.starting).toBe(false)
})

test('with SPEECH off a line asked for is up for nobody', { tag: '@nodata' }, () => {
  const on = field(1, 1)
  handOverTo(on, 1)
  for (let at = 0; at < 1 / STEP_SECONDS; at++) on.engine.update(STEP_SECONDS)
  on.engine.battle.setSpeechOn(false)
  on.bus.emit({ kind: 'sergeant', section: 4, line: 1 })
  on.engine.battle.beginTurn()
  // exe: 0x43B856..0x43B86B — the builder refuses, and no line is made.
  expect(on.game.starting).toBe(false)
})

test('a battle nobody tells of any sound plays on after a line', { tag: '@nodata' }, () => {
  const on = field(1, 1, { objects: pair() })
  breakBoth(on)
  on.until('his line', () => files(on).length > 0)
  // The turn ends, and its card on a key: nothing waits for a line no sound will
  // ever say is over.
  handOverTo(on, 1)
  expect(on.game.starting).toBe(true)
  for (let at = 0; at < 1 / STEP_SECONDS; at++) {
    on.engine.battle.beginTurn()
    on.engine.update(STEP_SECONDS)
  }
  expect(on.game.starting).toBe(false)
})

test('the frames run again at another machine say the same one line, to the same battle', { tag: '@nodata' }, () => {
  // Three steps a frame, his line up for forty frames from the one it is asked in.
  const STEPS = 3
  const LINE = 40
  const acting = field(1, 1, { objects: pair() })
  const other = field(1, 1, { objects: pair() })
  for (const on of [acting, other]) breakBoth(on)
  let left = 0
  acting.bus.on((event) => {
    if (event.kind === 'sergeant') left = LINE
  })
  for (let frame = 0; frame < 600; frame++) {
    // The turn run out after ten seconds, and a key on every frame from there:
    // what the controls did crosses with the frame.
    for (const on of [acting, other]) {
      if (frame === 200) on.game.hurryTurn(STEP_SECONDS / 2)
      if (frame > 200) on.engine.battle.beginTurn()
    }
    const sargeSpeaking = left > 0 && left-- > 0
    acting.engine.battle.setSargeSpeaking(sargeSpeaking)
    const ran = acting.engine.update(STEPS * STEP_SECONDS)
    // What crosses: the acting machine's flag and its steps, never the other's
    // own sound (lib/game/network/frameRecord.ts).
    other.engine.battle.setSargeSpeaking(sargeSpeaking)
    other.engine.advance(ran)
  }
  expect(files(acting)).toHaveLength(1)
  expect(files(other)).toEqual(files(acting))
  expect(acting.game.players.indexOf(acting.game.currentPlayer), 'the turn passed').toBe(1)
  expect(acting.game.starting, 'and its card is over').toBe(false)
  expect(JSON.stringify(other.engine.snapshot())).toBe(JSON.stringify(acting.engine.snapshot()))
})
