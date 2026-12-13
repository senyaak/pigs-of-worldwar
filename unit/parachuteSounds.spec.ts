// PHASE 002 (audio) — what a level's parachute drop is HEARD as: nothing as
// the canopies open, nothing while they hang, nothing when they are cut, and
// the landing's own pair at the ground, or a splash in water. Heard end to
// end: the engine's drop-in (lib/game/dropIn.ts) raises its events, and the
// battle's listener (audio/battleAudio.ts) asks the bank for what they play.
// Pure, no Electron.
//
// The read is `anim/moment-sounds.md` § The parachute (senyaak/pigs-disasm#17,
// corrected by #451 for the hanging) and `parachute/notes.md` § Landing.
// `Sound::Play` (0x43A9D0) takes the index, the volume, then the pitch; the
// bank's gain is the volume over 100 and its rate the pitch over 100.

import { test, expect } from '@playwright/test'

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createDropIn } from '../src/lib/game/dropIn'
import type { DropIn } from '../src/lib/game/dropIn'
import { Game } from '../src/lib/game/game'
import { DropLift } from '../src/lib/game/parachute'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'

interface Heard {
  name: string
  gain: number
  rate: number
}

/** Type 1, grass: what the footstep's switch plays FT_GRASS for
 * (`anim/audio-events.md` § The ground, the table at 0x4754B8). */
const GRASS = 1
/** Type 4 with the water bit: a lake tile, where `IsInWater` agrees
 * (lib/game/terrain.ts `isWater`). */
const LAKE = TILE_WATER | 4

/** A one-pig opening drop from the loader's pass over ground of one tile
 * type, the events it raises kept, and the bank's plays for each batch. */
function opening(type: number): {
  dropIn: DropIn
  events: BattleEvent[]
  hear: (batch: BattleEvent[]) => Heard[]
} {
  const ground = terrain(
    () => 0,
    () => ({ type })
  )
  const game = new Game({
    players: [{ name: 'A', pigNames: ['A1'] }],
    spawns: [{ x: 1000, z: 1000, drop: DropLift.Pass }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const events: BattleEvent[] = []
  const dropIn = createDropIn(pigs, { query: ground, obstruction: NO_OBSTACLES }, (event) => events.push(event), () => 0)
  const hear = (batch: BattleEvent[]): Heard[] => {
    const played: Heard[] = []
    const bank: Bank = {
      ...SILENT,
      play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
    }
    const audio = createBattleAudio(() => bank)
    for (const event of batch) audio.listen(event)
    return played
  }
  return { dropIn, events, hear }
}

/** Run the drop a frame at a time until the pig is down, `cut` on the frame
 * `cutAt` (never, by default); the events of each stretch apart. */
function descend(
  dropIn: DropIn,
  events: BattleEvent[],
  cutAt = -1
): { hanging: BattleEvent[]; cut: BattleEvent[]; falling: BattleEvent[]; landing: BattleEvent[] } {
  const hanging: BattleEvent[] = []
  const cut: BattleEvent[] = []
  const falling: BattleEvent[] = []
  let landing: BattleEvent[] = []
  let frame = 0
  while (dropIn.running() && frame < 5000) {
    const from = events.length
    dropIn.update(FRAME_SECONDS, frame === cutAt)
    const batch = events.slice(from)
    if (!dropIn.running()) landing = batch
    else if (frame === cutAt) cut.push(...batch)
    else if (cutAt >= 0 && frame > cutAt) falling.push(...batch)
    else hanging.push(...batch)
    frame++
  }
  expect(dropIn.running(), 'the pig came down').toBe(false)
  return { hanging, cut, falling, landing }
}

// The footstep takes `rand & 15` off its volume (0x4753B3): held at 0 here so
// the volume the exe pushes is what is heard.
let random: () => number
test.beforeEach(() => {
  random = Math.random
  Math.random = () => 0
})
test.afterEach(() => {
  Math.random = random
})

test('R1 the level\'s opening drop opens its canopy in silence', { tag: '@nodata' }, () => {
  const { events, hear } = opening(GRASS)
  // exe: anim/moment-sounds.md § The parachute — `StartParachuting` plays 53
  // P_CHUTE only when its argument is 1 (0x471737, the skip 0x471755, the play
  // 0x471777); the loader's drop-in pass pushes 0 (0x4A67BC, the call 0x4A67CF).
  expect(events.map((event) => event.kind)).toContain('dropOpened')
  expect(hear(events)).toEqual([])
})

test('R2 the canopy hangs in silence: clip 82\'s event 54 never fires', { tag: '@nodata' }, () => {
  const { dropIn, events, hear } = opening(GRASS)
  const opened = [...events]
  const { hanging } = descend(dropIn, events)
  // exe: anim/moment-sounds.md § Under the canopy, nothing — clip 82's one row
  // is event 54 at phase 0, which would play 54 P_CHUTE1 at 50 (0x474962), but
  // the clip setter counts a lone phase-0 row as none (0x440EED..0x440EF6) and
  // the pump never reads past the count (0x473427..0x47342F). The canopy's
  // clip goes on for ever (0x471789), and from its first frame through every
  // lap to the touchdown nothing plays.
  expect(opened).toContainEqual(expect.objectContaining({ kind: 'clip', index: 82, once: false }))
  expect(hear([...opened, ...hanging])).toEqual([])
})

test('R3 the cut is silent, the fall after it too, and the ground plays the landing', { tag: '@nodata' }, () => {
  const { dropIn, events, hear } = opening(GRASS)
  const { cut, falling, landing } = descend(dropIn, events, 10)
  // exe: anim/moment-sounds.md § Cutting plays nothing — the cut 0x4678F0 and
  // the FIRE press's blocks around it (0x490C20, 0x491160) reach no play site,
  // and its clip 9 has no rows.
  expect(cut.map((event) => event.kind)).toContain('dropCut')
  expect(hear(cut)).toEqual([])
  expect(hear(falling)).toEqual([])
  // exe: parachute/notes.md § Landing, 0x4717D0 — Sound::Play(30 I_PICKUP, 40,
  // 150) at 0x4719DC, then Pig::Footstep(0, 0x3C, 1, 0) at 0x4719E9: foot 0 is
  // pitch 100 (0x475275), grass is FT_GRASS (table 0x4754B8), and FT_SAND
  // under it at the same mix (0x4753FD).
  expect(hear(landing)).toEqual([
    { name: 'I_PICKUP', gain: 0.4, rate: 1.5 },
    { name: 'FT_GRASS', gain: 0.6, rate: 1 },
    { name: 'FT_SAND', gain: 0.6, rate: 1 }
  ])
})

test('R3 a canopy that comes down whole lands the same way', { tag: '@nodata' }, () => {
  const { dropIn, events, hear } = opening(GRASS)
  const { landing } = descend(dropIn, events)
  // exe: parachute/notes.md § Landing — the ground's end is 0x4717D0 whether
  // the canopy was cut or not; 0x4719DC and 0x4719E9 as above.
  expect(hear(landing)).toEqual([
    { name: 'I_PICKUP', gain: 0.4, rate: 1.5 },
    { name: 'FT_GRASS', gain: 0.6, rate: 1 },
    { name: 'FT_SAND', gain: 0.6, rate: 1 }
  ])
})

test('R3 in water the landing is FT_WATER at 100/100 and nothing else', { tag: '@nodata' }, () => {
  const { dropIn, events, hear } = opening(LAKE)
  const { landing } = descend(dropIn, events)
  // exe: parachute/notes.md § Landing — `IsInWater` sends the landscape's end
  // to 0x471BE0 (0x477186), which calls 0x470190 (0x471C19), and that plays
  // Sound::Play(25 FT_WATER, 100, 100) at 0x470272 and nothing else on the way
  // (anim/moment-sounds.md, `reach 471BE0 471D0A`).
  expect(hear(landing)).toEqual([{ name: 'FT_WATER', gain: 1, rate: 1 }])
})
