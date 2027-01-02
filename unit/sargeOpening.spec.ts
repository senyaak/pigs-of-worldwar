// PHASE 002 (domain) — THE SERGEANT'S REMARK AND THE TURN'S OPENING
// (senyaak/pigs-of-worldwar#1571): his hint or goad as the player's turn starts
// takes the acting pig's opening away, his praise in a game of more than one player
// does not, and a turn that opens on a drop has its opening as the drop ends. Whole
// headless engines on flat ground; what he says and when is unit/sargeHints.spec.ts,
// unit/sargeGoad.spec.ts and unit/sargeMultiplayer.spec.ts.
//
// `[exe]`, in the disasm repo: `turns/sarge-turn-start.md`, `turns/start-waits.md` —
// `Game::NextTurn` asks him first (0x48FBC0) and a yes, the byte `[game+0x537]`,
// jumps the opening (0x48FBC7 → 0x48FC69); then the drop's flag `[game+0x535]` does
// (0x48FBD9), and the end of the drop plays it, asking nothing of him.

import { expect, test } from '@playwright/test'

import './standInAudio'
import { field, files, handOverTo, play } from './sargeField'
import type { Field } from './sargeField'
import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { OPENING_COMPUTER, OPENING_HUMAN } from '../src/lib/game/turnReact'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'

type TurnBegan = Extract<BattleEvent, { kind: 'turnBegan' }>

/** Enough battles that a one in four, and a one in eight, go both ways. */
const MANY = Array.from({ length: 40 }, (_, n) => n + 1)

const gone = (pig: Pig): void => {
  pig.health = 0
  pig.gone = true
}

/** A bazooka's crate that comes down on the battle's `count`th handover, out of
 * every pig's way (exe: objects/pickup-turn.md; unit/countedCrates.spec.ts). */
const counted = (count: number): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 3000
  fields[1] = 24
  fields[2] = 3000
  fields[3] = 1
  fields[7] = 67
  ;[fields[8], fields[9], fields[10]] = [6, 6, 6]
  fields[12] = count
  fields[14] = 19
  fields[15] = 0x300
  fields[16] = 20
  return objectFromFields('CRATE1', fields)
}

/** The turn's card, as it was announced. */
const card = (on: Field): TurnBegan => {
  const began = on.heard.flatMap((event) => (event.kind === 'turnBegan' ? [event] : []))
  expect(began).toHaveLength(1)
  return began[0]
}

const clipOf = (on: Field): number | null => on.engine.anim.wornBy(on.game.currentPig).index

/** The turn given to `side`, heard from its handover to its card. */
const turnOf = (on: Field, side: number): void => {
  if (on.game.starting) play(on)
  on.heard.length = 0
  handOverTo(on, side)
}

/** A one-player battle at the start of our second turn, where the goad of file 04 is
 * one in four: we lead, and the computer is down to two with one gone. */
const ours = (seed: number, objects: MapObject[] = []): Field => {
  const on = field(1, seed, { computer: true, objects })
  gone(on.theirs[0])
  for (const pig of on.theirs.slice(1)) pig.health = 20
  turnOf(on, 1)
  turnOf(on, 0)
  return on
}

test('#1571 R1 his goad takes the opening away; a turn he leaves alone has it', { tag: '@nodata' }, () => {
  const spoke = MANY.map((seed) => {
    const on = ours(seed)
    const said = files(on).length > 0
    // exe: 0x48FBC7 — a yes skips `Pig::React(7)` at 0x48FC02, the clip and the line.
    expect(card(on), `seed ${seed}`).toMatchObject({ player: 0, computer: false, opens: !said })
    if (said) expect(clipOf(on), `seed ${seed}`).not.toBe(OPENING_HUMAN.clip)
    else expect(clipOf(on), `seed ${seed}`).toBe(OPENING_HUMAN.clip)
    return said
  })
  expect(new Set(spoke).size, 'both were met').toBe(2)
})

test('#1571 R1 the pig says no opening line on such a turn, and its next is not stepped over', { tag: '@nodata' }, () => {
  const host = globalThis as unknown as { window?: unknown }
  host.window = {
    api: {
      loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }),
      loadSoundBank: () => new Promise<never>(() => {})
    }
  }
  const bus = createBus()
  const sound = createBattleSound(bus, { instructor: () => false })
  const here = { x: 0, y: 0, z: 0 }
  sound.attend({ listener: () => ({ at: here, yaw: 0 }), acting: () => 1, where: () => here, shake: () => {} })
  try {
    const turn: TurnBegan = {
      kind: 'turnBegan', pig: 1, player: 0, computer: false, health: 50, voice: 0, origin: 0, poisoned: false, sheltered: false, opens: false
    }
    const before = sound.rotations(1)
    bus.emit(turn)
    // exe: 0x472570..0x472589 — the rotation is stepped by the call that is skipped.
    expect([sound.spoken(), sound.rotations(1)]).toEqual([[], before])
    bus.emit({ ...turn, opens: true })
    expect(sound.spoken()).toHaveLength(1)
  } finally {
    sound.dispose()
    delete host.window
  }
})

for (const computer of [false, true]) {
  test(`#1571 R2 in a game of two the opening plays under the nation's praise, on ${computer ? "a computer's" : "a player's"} turn`, { tag: '@nodata' }, () => {
    let praised = 0
    for (const seed of MANY) {
      const on = field(2, seed, { computer })
      for (const pig of on.ours) pig.health = 20
      turnOf(on, 1)
      if (files(on).length > 0) praised++
      // exe: 0x4982D2 — the praise raises `[game+0x538]`, and the answer is
      // `[game+0x537]` (0x4982D9): no. A computer's sting goes with the opening
      // (0x48FC12..0x48FC43).
      expect(card(on), `seed ${seed}`).toMatchObject({ player: 1, computer, opens: true })
      expect(clipOf(on), `seed ${seed}`).toBe((computer ? OPENING_COMPUTER : OPENING_HUMAN).clip)
    }
    expect(praised, 'he praised in some').toBeGreaterThan(0)
  })
}

test('#1571 R3 a turn that opens on a drop has its opening as the drop ends, whether he spoke or not', { tag: '@nodata' }, () => {
  const spoke = MANY.map((seed) => {
    // The second handover is the one that gives us the turn again.
    const on = ours(seed, [counted(2)])
    const kinds = (): BattleEvent['kind'][] => on.heard.map((event) => event.kind)
    expect(kinds(), 'the crate is on its way').toContain('crateSent')
    expect(kinds(), 'and the turn waits for it').not.toContain('turnBegan')
    // exe: 0x48FBC0 comes ahead of the drop's flag at 0x48FBD9: he speaks at the
    // handover, over the drop.
    const said = files(on).length
    on.until('the card', () => kinds().includes('turnBegan'))
    expect(on.engine.battle.situation().dropping).toBe(false)
    // exe: 0x491198..0x4911F8 — the flag down, and the opening with nothing asked.
    expect(card(on), `seed ${seed}`).toMatchObject({ player: 0, opens: true })
    expect(clipOf(on), `seed ${seed}`).toBe(OPENING_HUMAN.clip)
    expect(files(on), 'he is not asked again').toHaveLength(said)
    return said > 0
  })
  expect(new Set(spoke).size, 'both were met').toBe(2)
})

test('#1571 R3 the drop waits for his line, and the opening with it', { tag: '@nodata' }, () => {
  const on = MANY.map((seed) => ours(seed, [counted(2)])).find((one) => files(one).length > 0)
  if (on === undefined) throw new Error('he spoke in none of them')
  on.engine.battle.setSargeSpeaking(true)
  for (let at = 0; at < 30 / STEP_SECONDS; at++) on.engine.update(STEP_SECONDS)
  // exe: 0x49118A..0x491192 — 0x43BB10 answers 3, and the flag stays up.
  expect(on.heard.some((event) => event.kind === 'turnBegan')).toBe(false)
  on.engine.battle.setSargeSpeaking(false)
  on.until('the card', () => on.heard.some((event) => event.kind === 'turnBegan'))
  expect(card(on).opens).toBe(true)
})

test("#1571 the battle's first turn has no remark of his", { tag: '@nodata' }, () => {
  for (const seed of MANY) {
    // Our side ahead: the nation's praise is for a side that leads (exe: 0x498276).
    const on = field(2, seed, { theirHealth: 20 })
    // exe: 0x497F80 has one caller, 0x48FBC0 in `Game::NextTurn`; START OF GAME goes
    // to the first card by itself (0x490CF9..0x490DF5).
    expect(files(on)).toEqual([])
  }
})
