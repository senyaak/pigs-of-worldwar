// PHASE 002 (domain) — #548: A PIG WITH NO SHORE IN REACH dies on the spot, no
// dying clip, its kind taken from the exe's wrong tile, and it is nobody's kill.
//
// The read is `water/notes.md` § Out of the water and `damage/remains.md` § The
// drowning with no way out picks it from the wrong tile (0x4730D5..0x47321E), and
// `damage/kill-handler.md` § The deaths that reach none of them, in the disasm
// repo. The build is lib/game/noShore.ts, met by the swim ashore and the walk home
// (lib/game/walkHome.ts, one search for both). The death is
// driven through the engine's own wiring of `killed` to the corpse list
// (lib/game/engine.ts) and the battle's own listener (lib/game/battle/listeners.ts).
// The turn handed on is unit/wade.spec.ts's (#519 R1, #548 R3).

import { expect, test } from '@playwright/test'

import type { Anim } from '../src/lib/game/anim'
import type { BattleCore } from '../src/lib/game/battle/core'
import { listen } from '../src/lib/game/battle/listeners'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { DeathKind, createCorpses, dispatchedAtOnce } from '../src/lib/game/corpses'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus, handling } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import type { Slot } from '../src/lib/game/inventory'
import { createLocomotion } from '../src/lib/game/locomotion'
import { noShoreKind, wrongTile } from '../src/lib/game/noShore'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { createWalkHome } from '../src/lib/game/walkHome'
import { terrain } from './fixture'

const TILE = 512
/** The column or row a world coordinate is on: (v + 0x4000) >> 9 (0x472DD0). */
const tileOf = (at: number): number => Math.floor((at + 0x4000) / TILE)

/** Open water: type 4 under the water bit. */
const WATER = 0x24
/** The swamp's wet: type 0x0B under the water bit, as nearly every one on the
 * shipped maps is (lib/game/terrain.ts, `tileType`). */
const SWAMP = 0x2b

/** Flat ground at 0 whose tiles are told apart by column and row. */
const grid = (type: (col: number, row: number) => number): TerrainQuery =>
  terrain(() => 0, (x, z) => ({ type: type(tileOf(x), tileOf(z)) }))

/** A pig inside the box whose own tile and the exe's wrong tile are far apart, and
 * on no ray of each other: it stands on column 33, row 35, and x & 0x3F, z & 0x3F
 * of 1000 and 2000 are column 40, row 16. */
const AT = { x: 1000.6, z: 2000.4 }
const REAL = { col: 33, row: 35 }
const WRONG = { col: 40, row: 16 }

/** Every tile `rest`, the wrong tile `wrong`. */
const withWrong = (wrong: number, rest: number): TerrainQuery =>
  grid((col, row) => (col === WRONG.col && row === WRONG.row ? wrong : rest))

// ---- R2: the kind ----

test('R2 the wrong tile is the low six bits of the position, not its tile', { tag: '@nodata' }, () => {
  // The fixture's own arithmetic, so the tiles below are the ones meant.
  expect({ col: tileOf(AT.x), row: tileOf(AT.z) }).toEqual(REAL)
  // exe: damage/remains.md, 0x473152..0x47316B — `ftol` truncates, then `and eax,0x3F`
  // on x and on z, put through the tile index.
  expect(wrongTile(AT.x, AT.z)).toEqual(WRONG)
  // …and a negative coordinate keeps its two's complement low bits: −600 is 40 and
  // −13000 is 56, past truncating −600.7 and −13000.2 toward zero.
  expect(wrongTile(-600.7, -13000.2)).toEqual({ col: 40, row: 56 })
})

test('R2 the wrong tile’s water bit gives kind 1', { tag: '@nodata' }, () => {
  // exe: damage/remains.md, 0x473170..0x47317E — bit 5 of the wrong tile -> 0x4680E0(1).
  expect(noShoreKind(withWrong(WATER, WATER), AT.x, AT.z)).toBe(DeathKind.Water)
  // …the bit alone: a tile of type 0 carrying it is enough (`shr al,5; test al,1`).
  expect(noShoreKind(withWrong(0x20, 0), AT.x, AT.z)).toBe(DeathKind.Water)
  // …and it is asked first: the swamp under the pig does not come into it.
  expect(noShoreKind(withWrong(WATER, SWAMP), AT.x, AT.z)).toBe(DeathKind.Water)
  // …at a negative position too: the water is on column 40, row 56 alone.
  const far = grid((col, row) => (col === 40 && row === 56 ? WATER : 0))
  expect(noShoreKind(far, -600.7, -13000.2)).toBe(DeathKind.Water)
})

test('R2 a dry wrong tile over type-4 water gives kind 0, the land death', { tag: '@nodata' }, () => {
  // exe: damage/remains.md, 0x4731F1 — no bit 5 on the wrong tile, and the tile under
  // the pig is type 4, not 0x0B: 0x4680E0(0), though the pig is in the water.
  expect(noShoreKind(withWrong(0, WATER), AT.x, AT.z)).toBe(DeathKind.Land)
  // …the water under the pig itself is never asked for its bit.
  const own = grid((col, row) => (col === REAL.col && row === REAL.row ? WATER : 0))
  expect(noShoreKind(own, AT.x, AT.z)).toBe(DeathKind.Land)
})

test('R2 the swamp under the pig gives kind 2', { tag: '@nodata' }, () => {
  // exe: damage/remains.md, 0x4731B0..0x4731ED — the real tile, `((x − 0x4000) >> 9) &
  // 0x3F`, its type `and al,0x1F`, 0x0B -> 0x4680E0(2).
  expect(noShoreKind(withWrong(0, SWAMP), AT.x, AT.z)).toBe(DeathKind.Swamp)
  // …the type alone, the water bit not asked (`and al,0x1F` before `cmp al,0xB`).
  expect(noShoreKind(withWrong(0, 0x0b), AT.x, AT.z)).toBe(DeathKind.Swamp)
})

// ---- R1 and R2 through the engine's wiring ----

interface Death {
  victim: Pig
  heard: BattleEvent[]
  /** The clips the corpse list put on a body, and the beat's own. */
  clips: number[]
  /** The crates handed out. */
  crates: Slot['skill'][]
  /** Whose kill the scoreboard was told of. */
  credited: Pig['id'][]
  core: BattleCore
  corpses: ReturnType<typeof createCorpses>
}

/** Two sides, the acting pig of side 0 and a pig of side 1 at `at`, which carries a
 * grenade it picked up in the battle; the battle's listener and the engine's wiring
 * of `killed` to the corpse list on one bus. */
const field = (query: TerrainQuery, at: { x: number; z: number }): Death => {
  const game = new Game(
    {
      players: [
        { name: 'ours', pigNames: ['a'], nation: 0 },
        { name: 'theirs', pigNames: ['b'], nation: 1 }
      ],
      spawns: [
        { x: -8000, z: -8000, y: 0, heading: 0, body: NO_BODY },
        { x: at.x, z: at.z, y: 0, heading: 0, body: NO_BODY }
      ]
    },
    2
  )
  const everyone = (): Pig[] => game.players.flatMap((player) => player.pigs)
  const victim = everyone()[1]
  victim.position = { x: at.x, y: 0, z: at.z }
  victim.carrying = [{ skill: SKILL.GRENADE, amount: 2, gained: true }]
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const credited: Pig['id'][] = []
  const core = {
    game,
    bus,
    emit: bus.emit,
    everyone,
    state: createState(game, query, () => false),
    scoreboard: { killed: (acting: Pig) => void credited.push(acting.id), hurt: () => undefined }
  } as unknown as BattleCore
  listen(core)
  const clips: number[] = []
  const anim = {
    setClip: (_pig: Pig, clip: number) => void clips.push(clip),
    overlay: () => {},
    playOnce: (_pig: Pig, clip: number) => void clips.push(clip),
    animating: () => false
  } as unknown as Anim
  const crates: Slot['skill'][] = []
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 1,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: (skill) => void crates.push(skill),
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    bus.emit
  )
  // The engine's own wiring of a death to the corpse list (lib/game/engine.ts).
  bus.on(
    handling({
      killed: ({ pig, gibbed, crushed, noShore }) => {
        const one = everyone().find((candidate) => candidate.id === pig)
        if (one) corpses.claim(one, dispatchedAtOnce(gibbed === true, crushed === true, noShore))
      }
    })
  )
  return { victim, heard, clips, crates, credited, core, corpses }
}

/** The walk home over the victim alone, `soaked` seconds in the water, for `steps` or
 * until it dies: in the middle of the acting pig's turn. */
const lookForShore = (query: TerrainQuery, death: Death, soaked: number, steps: number): void => {
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => [death.victim],
    query,
    obstacles: { ...NO_OBSTACLES, live: () => [] },
    training: false,
    riding: () => false,
    tumbles: { has: () => false, aloft: () => false, adopt: () => {}, flight: () => undefined, drop: () => {} },
    wear: (_pig, clip) => void death.clips.push(clip),
    worn: () => null,
    soaked: () => soaked,
    mad: () => false,
    asks: () => null,
    emit: death.core.emit
  })
  const acting = death.core.game.currentPig
  for (let step = 0; step < steps && !isDead(death.victim); step++) {
    home.update(STEP_SECONDS, { acting, walkAway: false, loco: createLocomotion(query, 0, 0, 0), fall: () => {}, stepsTo: () => {} })
  }
}

/** The search in the water, one step, for a pig that has been in it long enough to
 * look for a shore (0x47004A). */
const swimFor = (query: TerrainQuery): Death => {
  const death = field(query, AT)
  lookForShore(query, death, 1, 1)
  return death
}

const kinds = (heard: BattleEvent[]): BattleEvent['kind'][] =>
  heard.filter((event) => event.kind !== 'blasted').map((event) => event.kind)

test('R1 with no shore in reach it goes from alive to removed with no dying clip', { tag: '@nodata' }, () => {
  const { victim, heard, clips, corpses } = swimFor(withWrong(WATER, WATER))
  // exe: water/notes.md, 0x4730D5..0x47321E — states 6 and 7 skipped, no clip set
  // anywhere on the path, and the dispatcher called at once (0x4731F5): no `dying`, no
  // body left riding, nothing worn, and the remains on the same step.
  expect(isDead(victim)).toBe(true)
  expect(victim.gone).toBe(true)
  expect(kinds(heard)).toEqual(['killed', 'remains'])
  expect(clips).toEqual([])
  expect(corpses.live()).toBe(0)
})

test('R2 kind 1 leaves nothing', { tag: '@nodata' }, () => {
  const { heard, crates } = swimFor(withWrong(WATER, WATER))
  // exe: damage/remains.md, 0x47317E — the wrong tile is water: 0x4680E0(1), the wet
  // arm, which jumps over the boots and the crates (0x468335 → 0x468837).
  expect(heard.filter((event) => event.kind === 'remains')).toMatchObject([{ death: DeathKind.Water, boots: null }])
  expect(crates).toEqual([])
})

test('R2 kind 0 leaves the boots and its crates', { tag: '@nodata' }, () => {
  const { heard, crates } = swimFor(withWrong(0, WATER))
  // exe: damage/remains.md, 0x4731F1 — no bit 5 on the wrong tile, type 4 under the pig:
  // 0x4680E0(0), the land death, inside ±0x3000: its boots (0x468634) and a crate of the
  // slot it filled in the battle (0x468477..0x4684F7).
  const remains = heard.filter((event) => event.kind === 'remains')
  expect(remains).toMatchObject([{ death: DeathKind.Land }])
  expect(remains[0].kind === 'remains' && remains[0].boots !== null).toBe(true)
  expect(crates).toEqual([SKILL.GRENADE])
})

test('R2 kind 2 burns, in the swamp', { tag: '@nodata' }, () => {
  const { heard, crates } = swimFor(withWrong(0, SWAMP))
  // exe: damage/remains.md, 0x4731E9..0x4731ED — the tile under it is 0x0B: 0x4680E0(2),
  // the swamp's arm with its streamers (0x4689DD) and no boots.
  expect(kinds(heard)).toEqual(['killed', 'streamersThrown', 'remains'])
  expect(heard.filter((event) => event.kind === 'remains')).toMatchObject([{ death: DeathKind.Swamp, boots: null }])
  expect(crates).toEqual([])
})

// ---- nobody's kill ----

test('#548 the swim’s no-shore death steps the side counters and is nobody’s kill', { tag: '@nodata' }, () => {
  const { core, credited } = swimFor(withWrong(WATER, WATER))
  // exe: damage/kill-handler.md § The deaths that reach none of them — the arm bumps
  // `[0x537F14]` for a pig of another side than the acting one's (0x47310D)…
  expect(core.state.tally.sites).toEqual({ foes: 1, own: 0 })
  // …and never calls the kill handler 0x467DB0 (0x4730D5..0x4731F5): no kill and no
  // damage dealt for the acting pig.
  expect(credited).toEqual([])
})

test('#548 the walk home’s no-shore death is nobody’s kill either', { tag: '@nodata' }, () => {
  // Outside the box, a wall column across every ray in and nothing out there to find
  // (unit/walkHome.spec.ts, `no ray finding a tile`).
  const query = grid((col) => (col === 8 ? 0x80 : 0))
  const death = field(query, { x: -13000, z: 300 })
  lookForShore(query, death, 0, 300)
  // exe: terrain/boundary.md — past fifty frames the search, and no ray found a tile:
  // the same arm (0x4730D5..0x47320F). The wrong tile, column 56 row 44, is dry and the
  // one under it is not 0x0B: the land death, outside ±0x3000, so nothing is left.
  expect(isDead(death.victim)).toBe(true)
  expect(kinds(death.heard)).toEqual(['killed', 'remains'])
  expect(death.heard.filter((event) => event.kind === 'remains')).toMatchObject([{ death: DeathKind.Land, boots: null }])
  // damage/kill-handler.md, 0x4730D5..0x4731F5 — the counters, no kill handler.
  expect(death.core.state.tally.sites).toEqual({ foes: 1, own: 0 })
  expect(death.credited).toEqual([])
})
