// THE SERGEANT'S HINTS, as the battle gathers them at the top of a turn.
//
// `turns/sarge-turn-start.md` in the disasm repo, 0x497F80: in a one-player
// battle, at the start of the player's own turn, once the computer's first side
// is down to its last pig on the map, file 11 the first time an object still
// carries a command of opcode 2 or 8, else file 12 the first time a PROPOINT
// lies on the map — each once a battle — and a hint said is the turn's one
// remark. The pure decision is pinned in unit/sergeant.spec.ts; this is what
// it is fed: the live commands, who carries them, the pickups, the counts.
// The records are built in the shape the shipped maps store.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { BattleCore } from '../src/lib/game/battle/core'
import { announceTurn } from '../src/lib/game/battle/handover'
import { hintField } from '../src/lib/game/battle/hintField'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { ARRIVAL_COUNT } from '../src/lib/game/crateCountdown'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import { createScenery } from '../src/lib/game/scenery'
import { createScript } from '../src/lib/game/script'
import { MEDAL_OPCODES, SARGE_LYING_ABOUT, SARGE_PROMOTION } from '../src/lib/game/sergeant'
import { terrain } from './fixture'

/** A record carrying one command: field 14 the opcode, field 15's high byte
 * the value, fields 25/27 the command's tile (the layout 0x4A7130 builds
 * from, `script/notes.md`). */
const carrier = (id: number, opcode: number, name: string, at = { x: -8458, z: 9420 }): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 640 * id
  fields[3] = id
  fields[14] = opcode
  fields[15] = 1 << 8
  fields[25] = at.x
  fields[27] = at.z
  if (name.endsWith('_ME')) fields[28] = 17
  return objectFromFields(name, fields)
}

/** A PROPOINT as the shipped maps place one: type 395, box (3, 6, 3), field
 * 14 = 19, weapon 1 × 1 (LIBERATE's record 22, measured). */
const propoint = (id: number): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 3000
  fields[3] = id
  fields[7] = PROPOINT_TYPE
  ;[fields[8], fields[9], fields[10]] = [3, 6, 3]
  fields[14] = 19
  fields[15] = 1 << 8
  fields[16] = 1
  return objectFromFields('PROPOINT', fields)
}

/** FOOT's own marker, GR_ME of opcode 8 (`[measured]`, docs/facts/objectives.md). */
const MARKER = 1

test('the live medal commands are opcodes 2 and 8, unspent', { tag: '@nodata' }, () => {
  // exe: turns/sarge-turn-start.md, 0x4980A8 and 0x4980AE — the command's
  // first word 2 or 8; 14, the medal behind a group, is not looked for.
  expect(MEDAL_OPCODES).toEqual([2, 8])
  const gun = carrier(6, 2, 'BIG_GUN')
  const tent = carrier(7, 14, 'M_TENT1')
  const marker = carrier(MARKER, 8, 'GR_ME')
  const script = createScript([gun, tent, marker], false)
  expect(script.live(MEDAL_OPCODES).sort()).toEqual([MARKER, 6])
  // exe: `[obj+0x48] = 0` once the command has run (script/notes.md;
  // 0x4A7CD3 for the arrival) — a finished gun and an arrived pig carry none.
  script.finish(gun.id)
  expect(script.live(MEDAL_OPCODES)).toEqual([MARKER])
  script.arrive(MARKER, -8458, 9420)
  expect(script.live(MEDAL_OPCODES)).toEqual([])
})

interface Bench {
  core: BattleCore
  heard: BattleEvent[]
  ours: Pig
  theirs: Pig[]
  /** Whose pig is inside a building or a vehicle. */
  inside: Set<Pig>
}

/**
 * A one-player battle: our one pig built from FOOT's marker, the computer's
 * five with all but one GONE, flat ground, our turn starting. `objects` is
 * what the map carries; `roll` the battle's stream.
 */
const bench = (objects: MapObject[], roll: () => number, standing = 1): Bench => {
  const game = new Game({
    players: [
      { name: 'ours', pigNames: ['a'] },
      { name: 'theirs', pigNames: ['b', 'c', 'd', 'e', 'f'] }
    ],
    spawns: [
      { x: 0, z: 0, y: 0, heading: 0, body: NO_BODY, record: MARKER },
      ...[1, 2, 3, 4, 5].map((n) => ({ x: 4000, z: 600 * n, y: 0, heading: 0, body: NO_BODY }))
    ]
  })
  const [ours, ...theirs] = game.players.flatMap((player) => player.pigs)
  for (const pig of theirs.slice(standing)) pig.gone = true
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
  }
  const scenery = createScenery(
    objects,
    false,
    false,
    () => ours,
    // A made medal's descent, its count over, is not this spec's.
    () => {},
    () => 0,
    roll,
    emit,
    () => false
  )
  const computer = (side: number): boolean => side === 1
  const inside = new Set<Pig>()
  const core = {
    game,
    emit,
    scenery,
    computer,
    computerTurn: () => false,
    everyone: () => game.players.flatMap((player) => player.pigs),
    training: false,
    random: roll,
    state: createState(game, terrain(() => 0), computer),
    poison: { poisoned: () => false },
    indoors: { inside: (pig: Pig) => (inside.has(pig) ? {} : null), holdsBody: (pig: Pig) => inside.has(pig) },
    // The card's clip (lib/game/turnReact.ts) is not this spec's.
    anim: { replay: () => undefined }
  } as unknown as BattleCore
  return { core, heard, ours, theirs, inside }
}

const hints = (heard: BattleEvent[]): number[] =>
  heard.flatMap((event) => (event.kind === 'sergeant' ? [event.section] : []))

test('the top of our turn says file 11, once a battle, then file 12', { tag: '@nodata' }, () => {
  // A roll of a half: every line is line 5, and neither the repeat nor the
  // goad (one in four each) ever comes up.
  const { core, heard } = bench([carrier(MARKER, 8, 'GR_ME'), propoint(30)], () => 0.5)
  // exe: turns/sarge-turn-start.md, 0x4980E2 — the medal our marker still
  // owes; 0x498114 — the PROPOINT on the ground, the next turn.
  announceTurn(core)
  announceTurn(core)
  announceTurn(core)
  expect(hints(heard)).toEqual([SARGE_LYING_ABOUT, SARGE_PROMOTION])
  // exe: 0x4980DC — the line rolled from 1..8.
  expect(heard.filter((event) => event.kind === 'sergeant').map((event) => ('line' in event ? event.line : 0))).toEqual([5, 5])
})

test('a pig inside, a spent command or a collected medal hint at nothing', { tag: '@nodata' }, () => {
  // exe: 0x4980B4 — `[obj+0x30]`, 0 for a pig inside (objects/inside-not-drawn.md).
  const shut = bench([carrier(MARKER, 8, 'GR_ME')], () => 0.5)
  shut.inside.add(shut.ours)
  expect(hintField(shut.core).medalCommand).toBe(false)
  announceTurn(shut.core)
  expect(hints(shut.heard)).toEqual([])
  // …and a map object carrying opcode 2 needs no pig: it is on the map.
  expect(hintField(bench([carrier(6, 2, 'BIG_GUN')], () => 0.5).core).medalCommand).toBe(true)
  // exe: 0x4A7CD3 — the marker's command spent on arrival.
  const spent = bench([carrier(MARKER, 8, 'GR_ME')], () => 0.5)
  expect(hintField(spent.core).medalCommand).toBe(true)
  spent.core.scenery.moved(spent.ours, MARKER)
  spent.ours.position = { x: -8458, y: 0, z: 9420 }
  spent.core.scenery.moved(spent.ours, MARKER)
  expect(hintField(spent.core).medalCommand).toBe(false)
  // exe: 0x49805C..0x49808E asks `[+0x30]`, down while the medal counts its
  // fifty frames (0x46450D..0x464559; unit/arrivalDrop.spec.ts)…
  expect(hintField(spent.core).point).toBe(false)
  spent.core.scenery.countDown(ARRIVAL_COUNT)
  // …and once it is switched on it is the PROPOINT file 12 is about.
  expect(hintField(spent.core).point).toBe(true)
})

test('the gate is the computer side down to its LAST pig on the map', { tag: '@nodata' }, () => {
  // exe: 0x499070 counts the pigs not in state 8, 0x4990A0 the ones in it
  // (`Pig.gone`, damage/remains.md 0x468232).
  const last = bench([propoint(30)], () => 0.5)
  expect(hintField(last.core).computer).toEqual({ standing: 1, gone: 4 })
  expect(hintField(last.core).point).toBe(true)
  // exe: 0x498043 — two still on the map: nothing yet.
  const two = bench([propoint(30)], () => 0.5, 2)
  announceTurn(two.core)
  expect(hints(two.heard)).toEqual([])
  // exe: 0x498009 — never over the computer's own turn.
  const theirs = bench([propoint(30)], () => 0.5)
  ;(theirs.core as { computerTurn: () => boolean }).computerTurn = () => true
  announceTurn(theirs.core)
  expect(hints(theirs.heard)).toEqual([])
})

test('with SPEECH off or a line of his still playing, no hint and no latch', { tag: '@nodata' }, () => {
  // exe: turns/sarge-turn-start.md, 0x497FCE — the sound manager's byte
  // `[[0x51BBD4]+0x18]` clear leaves the whole arm; it is the pause menu's
  // SPEECH switch (frontend/escape-and-pause.md, written at 0x4923E1 and
  // 0x492529). 0x497FDC — `0x43BB10() == 3`, a line of his still playing,
  // leaves it the same way. Both come before anything is looked at or rolled.
  let draws = 0
  const roll = (): number => {
    draws += 1
    return 0.5
  }
  const { core, heard } = bench([carrier(MARKER, 8, 'GR_ME')], roll)
  core.state.speechOn = false
  announceTurn(core)
  core.state.speechOn = true
  core.state.sargeSpeaking = true
  announceTurn(core)
  expect(hints(heard)).toEqual([])
  expect(draws).toBe(0)
  expect(core.state.sargeHints).toEqual({ lyingAbout: false, promotion: false })
  // …so the hint owed is said its first time on the turn he is quiet at.
  core.state.sargeSpeaking = false
  announceTurn(core)
  expect(hints(heard)).toEqual([SARGE_LYING_ABOUT])
  expect(core.state.sargeHints.lyingAbout).toBe(true)
})
