// PHASE 002 (domain) — THE ENDING'S TOUR: whom it starts on, whom it goes on to
// and when it stops (#1698). A headless engine plays each battle to its end on
// flat ground, and the scene's own choice of view takes the picture.
//
// The source is the disasm repo's `turns/end-of-game.md` § The tour of the
// survivors, its arm 0x490E7E. Where the cut to each stands is
// unit/livingCut.spec.ts's.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { HAND_LOOK } from '../src/lib/game/handLook'
import { hurtPig, kill, remove } from '../src/lib/game/health'
import { createLocomotion } from '../src/lib/game/locomotion'
import { battleLens } from './battleLens'
import { terrain, terrainBlocks } from './fixture'

const FLAT = (): number => 0
const KEYFRAMES = 15
const TWO = Math.round(2 / STEP_SECONDS)
/** exe: 0x490EFF — the tour's two seconds. */
const STOP_SECONDS = 2

const TANK = {
  id: 1,
  name: 'TANK',
  x: 20000,
  y: 192,
  z: 0,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: 384, z: 384 },
  contents: null,
  fields: []
} as unknown as MapObject
const SHELTER = { ...TANK, name: 'SHELTER', box: { x: 832, y: 384, z: 640 } } as unknown as MapObject

interface Setup {
  /** How many pigs each side has; the list is ours, then theirs. */
  sides?: [number, number]
  /** Which of ours plays the first turn. */
  acting?: number
  scoreGame?: ScoreGame
  objects?: MapObject[]
}

const field = ({ sides: [ours, theirs] = [3, 1], acting = 0, scoreGame, objects = [] }: Setup = {}) => {
  const names = (side: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${side}${at}`)
  const spot = (x: number, z: number, heading: number) => ({ x, z, heading, body: NO_BODY, pigClass: 0, record: 0 })
  const game = new Game(
    {
      players: [
        { name: 'OURS', pigNames: names('A', ours) },
        { name: 'THEIRS', pigNames: names('B', theirs) }
      ],
      spawns: [
        ...Array.from({ length: ours }, (_, at) => spot(at * 3000, 0, 0.7 + at)),
        ...Array.from({ length: theirs }, (_, at) => spot(at * 3000, 9000, 0.3))
      ]
    },
    scoreGame === undefined ? 1 : 2,
    false,
    scoreGame ?? null
  )
  game.seatPig(acting)
  game.cutTurnStart()
  const bus = createBus()
  let left = false
  let cut = false
  bus.on((event) => {
    // What the scene answers it with (three/battle/listeners.ts).
    if (event.kind === 'cameraReset') cut = true
    if (event.kind === 'missionEnded') left = true
  })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(FLAT),
      terrainArt: [],
      objects,
      clips: Array.from({ length: 128 }, () => ({
        frameCount: KEYFRAMES,
        rotations: new Float32Array(KEYFRAMES * 15 * 3)
      })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(FLAT)
  })
  engine.update(STEP_SECONDS)
  const lens = battleLens({ engine, game })
  const step = (): void => {
    engine.update(STEP_SECONDS)
    lens.picture(cut ? null : STEP_SECONDS)
    cut = false
  }
  const watching = (): Pig['id'] | null => {
    const { ending } = engine.battle.view()
    if (ending === null) throw new Error('the battle is not over')
    return ending.watching
  }
  const until = (what: string, done: () => boolean): void => {
    for (let at = 0; !done(); at++) {
      if (at * STEP_SECONDS > 60) throw new Error(`never came: ${what}`)
      step()
    }
  }
  return {
    game,
    engine,
    bus,
    lens,
    step,
    watching,
    until,
    ours: game.players[0].pigs,
    theirs: game.players[1].pigs,
    left: () => left,
    /** These pigs off the field at once, no dying played. */
    removed: (...pigs: Pig[]): void => {
      for (const pig of pigs) remove(pig, bus.emit)
    },
    /** The turn run out, and on to the first picture of the ending. */
    end: (): void => {
      while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
      until('the ending', () => engine.battle.view().ending !== null)
    },
    /** Whom the camera is on at each stop from here, the one it is on first. */
    stops: (count: number): (Pig['id'] | null)[] => {
      const out = [watching()]
      // Asked halfway through each stop from here on.
      for (let at = 0; at < TWO / 2; at++) step()
      while (out.length < count) {
        for (let at = 0; at < TWO; at++) step()
        out.push(watching())
      }
      return out
    }
  }
}

type Field = ReturnType<typeof field>

const ids = (...pigs: Pig[]): Pig['id'][] => pigs.map(({ id }) => id)

test('#1698 R1, R3 the tour goes on from the acting pig down the list and round it until the ending is left', { tag: '@nodata' }, () => {
  const on = field({ acting: 1 })
  const [a, b, c] = on.ours
  on.removed(...on.theirs)
  on.end()
  // exe: 0x490F0C..0x490FA5 — the next on the list after the pig the camera is
  // on, and the head after the tail; 0x490F04 — the guard of the wrap is down
  // again at each stamp, so there is a second lap and a third.
  expect(on.stops(10)).toEqual(ids(b, c, a, b, c, a, b, c, a, b))
  expect(on.left()).toBe(false)
  // exe: 0x490FDD..0x490FF5 — 1998 hundredths in, with nothing pressed, it is left.
  on.until('the way out', on.left)
  const elapsed = on.engine.battle.view().ending?.elapsed
  expect(elapsed).toBeGreaterThanOrEqual(19.98)
  expect(elapsed).toBeLessThan(20.1)
})

test('#1698 R1 the list is every side’s, the removed passed over', { tag: '@nodata' }, () => {
  const on = field({ sides: [3, 2], acting: 1, scoreGame: { target: 0 } })
  const [a, b, c] = on.ours
  const [d, e] = on.theirs
  on.removed(c)
  on.end()
  // exe: 0x490F46..0x490F4E, 0x490F8E — state 8 passed over, along the one list
  // the pigs of every side are on ([0x51EE18]).
  expect(on.stops(5)).toEqual(ids(b, d, e, a, b))
})

test('#1698 R1 a pig still dying is shown, the camera backing off from it', { tag: '@nodata' }, () => {
  const on = field({ acting: 1 })
  const [, , c] = on.ours
  on.removed(...on.theirs)
  on.end()
  kill(c, on.bus.emit)
  on.until('the first move', () => on.watching() !== on.ours[1].id)
  // exe: 0x490F46, 0x490F50 — states 8 and 1 alone; a dying pig is in 6 or 7.
  expect(on.watching()).toBe(c.id)
  // exe: 0x49F78C..0x49F790 — mode 3 starts on the look mode 4 was leaving.
  expect(on.engine.battle.view().visited).toMatchObject({ pig: c.id, fallen: true, look: HAND_LOOK })
  for (let at = 0; at < 4; at++) on.step()
  expect(on.lens.view()).toBe('backOff')
})

test('#1698 R2 with the camera on no pig the tour goes on from the head of the list', { tag: '@nodata' }, () => {
  const on = field({ sides: [3, 2], acting: 1, scoreGame: { target: 0 } })
  const [a, , c] = on.ours
  on.end()
  on.until('the first move', () => on.watching() === c.id)
  // Taken off the field to come back, as a death match does with its dead.
  on.engine.battle.hitCamera.respawned(c)
  // exe: 0x467245, 0x46724A — a pig taken off the field is the camera's no more…
  expect(on.watching()).toBeNull()
  on.step()
  // exe: 0x4A19EE — …and mode 3 with no subject leaves the picture as it stands.
  expect(on.lens.view()).toBe('rest')
  on.until('the next move', () => on.watching() !== null)
  // exe: 0x490F26..0x490F33 — the walk starts at the head, which is shown itself.
  expect(on.watching()).toBe(a.id)
  expect(on.engine.battle.view().visited?.pig).toBe(a.id)
})

for (const mount of [TANK, SHELTER]) {
  test(`#1698 R4 a pig in a ${mount.name} is on the tour, the camera on the mount's middle`, { tag: '@nodata' }, () => {
    const on = field({ acting: 1, objects: [mount] })
    const [a, b, c] = on.ours
    const { indoors } = on.engine
    indoors.seat(c, indoors.all()[0], createLocomotion(terrain(FLAT), c.position.x, c.position.z, c.heading))
    on.removed(...on.theirs)
    on.end()
    on.until('the first move', () => on.watching() !== b.id)
    // exe: 0x490F46..0x490F53 — a pig in a mount is in state 3 or 4, and only 8
    // and 1 are passed over.
    expect(on.watching()).toBe(c.id)
    const seat = indoors.seatedAt(c)
    if (seat === null) throw new Error('it is not inside')
    // exe: 0x440124..0x44018D, 0x49A5F2..0x49A64D — its body is the mount's.
    expect(on.engine.battle.view().visited?.body).toEqual({ x: seat.x, y: -seat.y, z: seat.z })
    expect(on.stops(3)).toEqual(ids(c, a, b))
  })
}

/** The picture is mode 4's, behind `pig`, through the whole of the first two
 * seconds, and then the tour's. */
const expectTurnsView = (on: Field, pig: Pig): void => {
  for (let at = 0; at * STEP_SECONDS < STOP_SECONDS - 0.1; at++) {
    expect(on.watching()).toBe(pig.id)
    expect(on.engine.battle.view().visited, 'not mode 3').toBeNull()
    // exe: 0x48FB2E, 0x48FB51 — mode 4 on its blade row.
    expect(on.lens.view()).toBe('blade')
    // exe: 0x4A21ED..0x4A2226 — behind it along its own heading, 1500 out under
    // 19.7°, and no lower than 0x300 over the ground (0x4A0BDD..0x4A0C1B).
    expect(Math.cos(on.lens.facing() - pig.heading)).toBeGreaterThan(0.999)
    expect(Math.abs(on.lens.off(pig.position) - Math.hypot(1500 * Math.cos((19.7 * Math.PI) / 180), 0x300))).toBeLessThan(5)
    on.step()
  }
}

test('#1698 R5 the first two seconds are the acting pig’s, in the turn’s own view', { tag: '@nodata' }, () => {
  const on = field({ acting: 2 })
  on.removed(...on.theirs)
  on.end()
  // exe: 0x48FB43 — `SetSubject` of the acting side's cursor.
  expectTurnsView(on, on.ours[2])
})

test('#1698 R5 a view the turn left up is not the ending\'s', { tag: '@nodata' }, () => {
  const on = field({ acting: 2 })
  on.removed(...on.theirs)
  on.end()
  const { snapshot } = on.engine
  on.engine.snapshot = () => {
    const now = snapshot()
    return { ...now, jetpack: { ...now.jetpack, pilot: { pig: on.ours[2].id } as unknown as typeof now.jetpack.pilot } }
  }
  on.step()
  // exe: 0x48FB51 — mode 4 is asked for whatever mode the turn ended in.
  expectTurnsView(on, on.ours[2])
})

test('#1698 R5 after the other side’s turn it is the last of ours to have played', { tag: '@nodata' }, () => {
  const on = field({ sides: [3, 2], acting: 0 })
  while (on.game.timeLeft > STEP_SECONDS) on.game.tick(STEP_SECONDS)
  on.until('their turn', () => on.game.currentPlayer === on.game.players[1])
  on.game.cutTurnStart()
  const last = on.ours[on.game.players[0].activePig]
  on.removed(...on.theirs)
  on.end()
  expect(on.game.currentPig.id, 'the last to play is theirs').not.toBe(last.id)
  // exe: 0x48F9EF, 0x48FB43 — `NextPlayer` has come to our side first.
  expectTurnsView(on, last)
})

test('#1698 R5 a dead acting pig has them too, its body gone', { tag: '@nodata' }, () => {
  const on = field({ sides: [2, 1], acting: 1 })
  const [a, b] = on.ours
  hurtPig(b, b.health, false, on.bus.emit)
  on.removed(b, ...on.theirs)
  on.end()
  // exe: 0x48FB43 — nothing asks the pig's state.
  expectTurnsView(on, b)
  // exe: 0x490F46..0x490F7F — and the first look goes on to the one left.
  on.until('the first move', () => on.watching() !== b.id)
  expect(on.stops(4)).toEqual(ids(a, a, a, a))
})

test('#1698 with nobody left the camera stays on the acting pig until the ending is left', { tag: '@nodata' }, () => {
  const on = field({ sides: [1, 1] })
  const [a] = on.ours
  on.removed(a, ...on.theirs)
  on.end()
  // exe: 0x48FA10, 0x490F98..0x490FA5 — no next side, and one turn of the list
  // that finds nobody.
  on.until('the way out', () => {
    expect(on.watching()).toBe(a.id)
    return on.left()
  })
  expect(on.engine.battle.view().visited).toBeNull()
})
