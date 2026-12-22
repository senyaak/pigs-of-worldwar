// PHASE 002 (domain) — A BROKEN BUILDING AND A WRECKED VEHICLE EACH THROW ONE
// GREY STREAMER, AND THE CAMERA DOES NOT FOLLOW IT.
//
// `[exe]` in the disasm repo: `objects/buildings.md` § The second effect is one
// streamer and § The camera arm never runs, `objects/vehicle-wreck.md` § The
// wreck and § The camera on a hull, `effects/streamers.md` § A broken building
// and a wrecked hull. The wreck's own frame makes its blast and then effect 2 at
// its position (0x440039, 0x49ACFD); the arm that would hand that effect the
// camera in mode 0x0A (0x440067..0x440077, 0x49AD28..0x49AD38) never runs, since
// no building or wreckable hull is ever the camera's subject. So the camera holds
// on the spot as for any break. The order and the draws are pinned on the pure
// modules (unit/wreck.spec.ts, unit/hullWreck.spec.ts); this is the whole engine:
// a laid TNT charge breaks the thing in front of the acting pig.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

/** A building or a vehicle standing 400 ahead, its box 640 by 640, as
 * unit/clockTick.spec.ts stands one; field 12 as given (255: the row's health,
 * `objects/name-table.md` § A record may carry its own health). */
const inFront = (name: string, field12: number): MapObject => {
  const fields = new Int16Array(31)
  fields[12] = field12
  return {
    id: 1,
    name,
    x: 0,
    y: 176,
    z: 400,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields
  } as unknown as MapObject
}

interface Scene {
  engine: Engine
  events: BattleEvent[]
  step: () => void
  until: (what: string, done: () => boolean, seconds?: number) => void
}

/** The acting pig at (0, 0) with a TNT charge in hand, `thing` in front of it, the
 * other side's pig far off. */
const scene = (thing: MapObject): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 0, z: 6000, heading: 0 }
    ],
    turnSeconds: 60
  })
  const [pig] = game.players[0].pigs
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [thing],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 28 })) as never,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (): void => {
    engine.update(STEP_SECONDS)
  }
  // The opening's frame puts the first card up; the card is cut.
  step()
  game.cutTurnStart()
  pig.carrying.push({ skill: SKILL.TNT, amount: 2 })
  pig.holding = SKILL.TNT
  return {
    engine,
    events,
    step,
    until(what, done, limit = 60) {
      for (let spent = 0; spent < limit; spent += STEP_SECONDS) {
        if (done()) return
        step()
      }
      throw new Error(`${what}: not in ${limit} s`)
    }
  }
}

/** Lay the charge: press FIRE once the pig may act, and let go a step later
 * (exe: weapons/fire/may-act.md, 0x467A92..0x467AA2). */
const lay = (one: Scene): void => {
  one.step()
  one.until('the charge in hand', () => one.engine.battle.view().mayAct, 5)
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
  one.step()
}

/** The effects running that carry a streamer, and how many each carries. */
const streamers = (one: Scene): number[] =>
  one.engine
    .snapshot()
    .effects.filter((effect) => effect.streamers.length > 0)
    .map((effect) => effect.streamers.length)

for (const [what, thing] of [
  // TENT_S off its row; the AM_TANK with GENMUD's 25 (objects/vehicle-health.py).
  ['a TENT_S', inFront('TENT_S', 255)],
  ['an AM_TANK', inFront('AM_TANK', 25)]
] as const) {
  test(`#799 R1, R2, R3: ${what} broken throws one streamer, and the camera holds on the spot`, { tag: '@nodata' }, () => {
    const one = scene(thing)
    lay(one)
    one.until('the thing broken', () => one.events.some((event) => event.kind === 'wrecked'))
    const wrecked = one.events.find((event) => event.kind === 'wrecked')
    if (wrecked === undefined || wrecked.kind !== 'wrecked') throw new Error('no wreck')
    const spot = wrecked.at
    // exe: 0x440039, 0x49ACFD — one effect 2 from the thing's own position, right
    // after its blast.
    const thrown = one.events.filter((event) => event.kind === 'streamerThrown')
    expect(thrown).toEqual([{ kind: 'streamerThrown', at: spot }])
    expect(streamers(one)).toEqual([1])
    // exe: 0x440067..0x440077, 0x49AD28..0x49AD38 never run — nothing hands the
    // streamer the camera: through the streamer's whole flight the beat after the
    // break stays on the spot, as for any break. The mode 2 that is up by then is
    // the CHARGE's: its layer's four seconds ran out over it, so the camera was on
    // it as it went off and holds where it stood (exe: 0x49007B, 0x4357F9..0x435886;
    // lib/game/chargeCamera.ts). It never sets off after the streamer.
    const held = one.engine.snapshot().blast
    if (held === null) throw new Error('the camera is not on the charge\'s blast')
    let flown = 0
    while (streamers(one).length > 0 && flown < 400) {
      const now = one.engine.snapshot()
      if (now.aftermath !== null) expect(now.aftermath.at).toEqual(spot)
      if (now.blast !== null) expect(now.blast.camera).toEqual(held.camera)
      one.step()
      flown++
    }
    // exe: effects/streamers.md § How long it lasts — the last puff is gone by step
    // 58, 2.3 s, sooner when the head falls under y = −5000 (0x48A760).
    expect(streamers(one)).toEqual([])
    expect(flown * STEP_SECONDS).toBeLessThanOrEqual(58 * FRAME_SECONDS + STEP_SECONDS)
  })
}
