// PHASE 002 — the BRIDGE, RAMP, STEP and ROOF pieces: the tilt the exe gives
// them, and walking on them.
//
// Pure, all but the last one: the shipped CAMP and ISLAND files, read through
// the readers, with the same composition `three/props.ts` builds — the yaw about
// the vertical, outside the piece's own turn about its z (lib/game/ramps.ts).
// The last test drives the APP, because the bug it is about was fixed purely
// once already and came back through a second place that builds the same state.
//
// The tilt is the exe's (objects/ramps.md, 0x4AA99A, 0x4AAD65): the piece's
// kind picks it and its box's rise over run is the angle. What this pins
// against the shipped files is that the art, turned so, fills its record's
// box; that CAMP's second bridge and ISLAND's twelve ramps land on their decks
// and on the ground to the unit; and that a pig walks the whole of both
// bridges — up 1024 of ramp, over a ditch, over water, and into the gap the
// tutorial says to jump.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, debugState, hold, hud, releaseAll, skipTurn, tap, warp } from '../controller'
import { advanceUntil, holdClock } from '../heldClock'
import { modelRotationY, parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePmg } from '../../src/lib/formats/pmg'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { createLocomotion, inWater, updateLocomotion } from '../../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField, PIG_HOLD } from '../../src/lib/game/obstacles'
import { isTilted, tiltRadians } from '../../src/lib/game/ramps'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { HEIGHT_SCALE, TerrainQuery } from '../../src/lib/game/terrain'
import { openBattle } from '../load'

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))

/** One model's vertices out of a map's own archive. */
function vertices(map: string, name: string): number[][] {
  const data = mapFile(`${map}.MAD`)
  const { entries } = parseArchive(data)
  const part = (ext: string): Uint8Array => {
    const entry = entries.find((one) => one.name.toLowerCase() === `${name}.${ext}`.toLowerCase())
    if (!entry) throw new Error(`no ${name}.${ext} in ${map}.MAD`)
    return data.subarray(entry.offset, entry.offset + entry.size)
  }
  const model = parseModel(part('VTX'), part('NO2'), part('FAC'))
  const out: number[][] = []
  for (let i = 0; i < model.positions.length; i += 3) {
    out.push([model.positions[i], model.positions[i + 1], model.positions[i + 2]])
  }
  return out
}

/**
 * A placed record's corners in the world: elevation (up-positive, the space
 * the POG and the PMG share) against world x and z.
 *
 * The transform is `props.ts`'s: position, then the yaw about the vertical,
 * then the piece's own tilt inside it, then MODEL_SCALE.
 */
function placed(object: MapObject, model: number[][]): { x: number; z: number; elevation: number }[] {
  // Game space is Y-down: the turn that lifts the art's +x is negative here.
  const tilt = -tiltRadians(object)
  const phi = modelRotationY(object.yaw)
  return model.map(([mx, my, mz]) => {
    // About the model's own z: (x, y) → (x cos − y sin, x sin + y cos).
    const tx = mx * Math.cos(tilt) - my * Math.sin(tilt)
    const ty = mx * Math.sin(tilt) + my * Math.cos(tilt)
    // …then about the vertical, in three's own sense.
    const x = object.x + MODEL_SCALE * (tx * Math.cos(phi) + mz * Math.sin(phi))
    const z = object.z + MODEL_SCALE * (-tx * Math.sin(phi) + mz * Math.cos(phi))
    // Game space is Y-down and the stored y is an elevation, so the model's
    // y comes back off it.
    return { x, z, elevation: object.y * HEIGHT_SCALE - MODEL_SCALE * ty }
  })
}

const span = (values: number[]): { lo: number; hi: number } => ({
  lo: Math.min(...values),
  hi: Math.max(...values)
})

/**
 * Two elevations that are the same place, within slack.
 *
 * `ART` is the models' own vertex noise — BRID2_S is authored a couple of
 * units out of true, so its tilted extent is 512 either side ±2. `PLACED` is
 * the level designer's hand: ISLAND's six ramps are stored at y 377, 383, 384
 * and 394 for the one deck.
 */
const ART = 4
const PLACED = 16

/**
 * Every walk here is driven at `STEP_SECONDS`, the rate the engine actually
 * runs at, and not at the `FRAME_SECONDS` the other locomotion specs use.
 * It matters: at 1/25 a step is 52 units and at 1/60 it is about 22, and the bug
 * play found on this bridge only happens at the small step — the pig leaves the
 * bank's lip two units under the deck, which a 52-unit step jumps straight over.
 */
const near = (a: number, b: number, slack: number): boolean => Math.abs(a - b) <= slack

test("each tilted piece is drawn at its box's own angle, and fills that box", () => {
  // exe: objects/ramps.md § Which pieces, and how far — the kind test
  // 0x4AA9A0..0x4AA9A8 tilts BRID2_S and the six building-set pieces, and
  // 0x4AAD65 turns each by atan2(field 9, field 10) in whole 4096ths: 512 (45°)
  // on the ramps and steps, 302 (26.54°) on the roofs. BRIDGE_S and D_BRID are
  // not turned. Turned so, the art's height is its record's box height within
  // the art's own few units of noise (the table's "art as drawn" column).
  const check = (map: string, name: string, tilted: boolean): void => {
    const record = parsePog(mapFile(`${map}.POG`)).find((one) => one.name === name)
    expect(record, `${name} on ${map}`).toBeDefined()
    const model = vertices(map, name)
    const at = (tilt: number): number[] => {
      const points = model.map(([mx, my, mz]) => [
        mx * Math.cos(tilt) - my * Math.sin(tilt),
        mx * Math.sin(tilt) + my * Math.cos(tilt),
        mz
      ])
      return [0, 1, 2].map((axis) => {
        const { lo, hi } = span(points.map((p) => p[axis]))
        return (hi - lo) * MODEL_SCALE
      })
    }
    expect(isTilted(record!), `${name} is of a tilted kind`).toBe(tilted)
    // The HEIGHT is what the turn moves most; a collider is not the art — a
    // tree's box is its trunk — so x and z are allowed their slack and this is
    // not.
    const drawn = Math.abs(at(-tiltRadians(record!))[1] - record!.box.y)
    expect(drawn, `${name}: ${drawn} off as drawn`).toBeLessThanOrEqual(ART)
  }
  check('CAMP', 'BRID2_S', true)
  check('ICEFLOW', 'M1S_ST01', true)
  check('RIDGE', 'STS_ST01', true)
  check('RUMBLE', 'BRR02PPP', true)
  check('CAMP', 'BRIDGE_S', false)
  check('MASHED', 'D_BRID', false)
  // The three roofs of the ST, W1 and SN building sets, at 26.54°.
  check('MASHED', 'STR06PPP', true)
  check('BAY', 'W1R06PPP', true)
  check('ICEFLOW', 'SNR05PPP', true)

  // The ramp's turn is half a right angle: the art is 1451 model units across
  // and 1451/√2 is the 725 that halves to the box's 512, centred on the
  // record's own place.
  const record = parsePog(mapFile('CAMP.POG')).find((one) => one.name === 'BRID2_S')!
  const origin = { ...record, yaw: 0, x: 0, y: 0, z: 0 }
  const tilted = span(placed(origin, vertices('CAMP', 'BRID2_S')).map((p) => p.elevation))
  expect(near((tilted.lo + tilted.hi) / 2, 0, ART)).toBe(true)
  expect(near(tilted.hi - tilted.lo, 512, ART)).toBe(true)
})

test("CAMP's second bridge is one 45° ramp from the deck to the ground", () => {
  const CAMP = parsePog(mapFile('CAMP.POG'))
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const at = (name: string): MapObject[] =>
    CAMP.filter((object) => object.name === name).sort((a, b) => a.x - b.x)

  const [deck] = at('BRID2_C')
  const ramps = at('BRID2_S')
  const legs = at('M1S_SU03')
  expect(ramps).toHaveLength(2)
  expect(legs).toHaveLength(4)
  // All seven arrive together — one script group, field 15 shared (script.ts).
  for (const one of [deck, ...ramps, ...legs]) expect(one.fields[14]).toBe(23)

  const deckTop = span(placed(deck, vertices('CAMP', 'BRID2_C')).map((p) => p.elevation)).hi
  const model = vertices('CAMP', 'BRID2_S')
  const shape = ramps.map((one) => {
    const points = placed(one, model)
    return { x: span(points.map((p) => p.x)), elevation: span(points.map((p) => p.elevation)) }
  })

  // Each piece is a 512 run — which is the spacing the records are placed at,
  // and only the tilt gives it: untilted the art is 725 across and the two
  // would overlap by 213.
  for (const one of shape) expect(near(one.x.hi - one.x.lo, 512, ART)).toBe(true)
  // They meet, and the high end of the first IS the deck's walking surface.
  expect(near(shape[0].x.hi, shape[1].x.lo, ART)).toBe(true)
  expect(near(shape[0].elevation.hi, deckTop, ART)).toBe(true)
  expect(near(shape[0].elevation.lo, shape[1].elevation.hi, ART)).toBe(true)
  // …and the low end of the second is the ground it arrives on.
  const foot = { x: shape[1].x.hi - 64, z: ramps[1].z }
  expect(near(shape[1].elevation.lo, -query.height(foot.x, foot.z), ART)).toBe(true)

  // The four legs are the first ramp's underside: they stand from the ground
  // to exactly where the two pieces join, under exactly its footprint.
  const legShape = legs.map((one) => {
    const points = placed(one, vertices('CAMP', 'M1S_SU03'))
    return { x: span(points.map((p) => p.x)), elevation: span(points.map((p) => p.elevation)) }
  })
  for (const leg of legShape) {
    expect(near(leg.elevation.hi, shape[0].elevation.lo, ART)).toBe(true)
    expect(leg.x.lo).toBeGreaterThanOrEqual(shape[0].x.lo - ART)
    expect(leg.x.hi).toBeLessThanOrEqual(shape[0].x.hi + ART)
  }
})

test('a pig walks up the ramp and onto the deck', () => {
  // The other half of what play asked for, and the reason the geometry had to
  // be right first. exe: objects/ramps.md § The tilted piece's box,
  // 0x4AAD65..0x4AAF3E — what a pig walks on is a plank 16 thick turned with
  // the art, and the ordinary step-up takes it over the lower edge
  // (movement/step.md, 0x478EF9..0x4790D4; unit/plank.spec.ts has its heights).
  const CAMP = parsePog(mapFile('CAMP.POG'))
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(CAMP)
  const ramps = CAMP.filter((one) => one.name === 'BRID2_S').sort((a, b) => a.x - b.x)
  const deck = CAMP.find((one) => one.name === 'BRID2_C')!

  // At the foot of the lower ramp, facing up it: the run is along −x, so the
  // heading whose forward is (sin h, cos h) = (−1, 0). From here a step of 52 ends
  // low enough on the slope; one begun nearer the plank's edge ends over the
  // step-up's reach, and the pig goes aside (unit/walkLook.spec.ts).
  const foot = { x: 4190, z: ramps[1].z }
  const state = createLocomotion(query, foot.x, foot.z, -Math.PI / 2)
  expect(near(-state.y, -query.height(foot.x, foot.z), ART), 'starts on the ground').toBe(true)

  // Driven by DISTANCE, not by a clock: the two ramps are 1024 of run and the
  // deck 512 more, and how long that takes is the walk's business, not this
  // spec's. Stop on the deck rather than walking off the plateau behind it.
  let highest = state.y
  for (let i = 0; i < 4000; i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, field)
    highest = Math.min(highest, state.y)
    if (state.x < deck.x) break
  }
  // It got up, it got ALL the way up, and it is standing on the deck rather
  // than hanging in the air over it.
  const deckTop = span(placed(deck, vertices('CAMP', 'BRID2_C')).map((p) => p.elevation)).hi
  expect(near(-highest, deckTop, ART), `climbed to ${-highest} of ${deckTop}`).toBe(true)
  expect(state.x, 'and it is past the ramps').toBeLessThan(ramps[0].x - 256 + ART)
  expect(state.airborne, 'on its feet').toBeNull()

  // …and without the ramps it cannot: the same walk against the terrain alone
  // stops at the foot of a 1024-unit face. The face throws it off again and again, and it
  // touches the face on its way, whose kick draws (exe: 0x4712B4, 0x4712BF).
  const bare = createLocomotion(query, foot.x, foot.z, -Math.PI / 2)
  for (let i = 0; i < 4000 && bare.x > deck.x; i++) {
    updateLocomotion(bare, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, NO_OBSTACLES, () => 0)
  }
  expect(-bare.y, 'the bare terrain is 1024 lower').toBeLessThan(deckTop - 512)
})

test("CAMP's first bridge is walked over, and the gap in it is not", () => {
  // The bridge the tutorial says JUMP THE GAP at. Its abutments are `BRIDGE_S`
  // — flat-topped, untilted (0x4AA9AA), standing on their record's own
  // box — and there is a 512 hole between its two
  // deck sections that no piece covers at all.
  const CAMP = parsePog(mapFile('CAMP.POG'))
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(CAMP)
  // The FIRST bridge only — the second one's pieces are the BRID2_ family.
  const run = CAMP.filter((one) => /^BRID/.test(one.name) && !/^BRID2/.test(one.name)).sort(
    (a, b) => b.x - a.x
  )
  expect(run.map((one) => one.name)).toEqual(['BRIDGE_S', 'BRIDGE_C', 'BRIDG_C2', 'BRIDGE_S'])

  // From the bank on the +x side, walking west onto the bridge. The bank climbs
  // to 1728 and the abutment's own top is 1724, so this is a walk ON, not up.
  const state = createLocomotion(query, 800, run[0].z, -Math.PI / 2)
  const deck = 1728
  let onDeck = 0
  let fell = false
  for (let i = 0; i < Math.round(3 / STEP_SECONDS); i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, field)
    // Over the ditch, at deck height, on its feet: that is being ON the bridge.
    if (near(-query.height(state.x, state.z), 1216, ART) && near(-state.y, deck, 8)) onDeck++
    if (state.airborne !== null) fell = true
  }
  // It crossed the near deck — 1024 units of it at 52 a frame is 20 frames —
  // without once dropping to the ditch floor.
  expect(onDeck, 'frames spent walking over the ditch').toBeGreaterThan(15)
  // …and then the GAP took it: nothing covers x −1536..−1024, so the far side
  // is a jump and the walk ends in the air.
  expect(fell, 'the gap let it walk straight across').toBe(true)
  expect(-state.y, 'and it went down the ditch, not through the deck').toBeLessThan(deck)
})

test("…and the gap IS jumpable, which is what settles how a pig is held up", () => {
  // The tutorial says JUMP THE GAP, so the step has to be possible — and that
  // is the whole argument for holding a pig up by its own BODY rather than by
  // its feet (lib/game/obstacles.ts `PIG_HOLD`). The gap is 512 and a running
  // jump carries 493: by the feet it cannot be done at any launch the exe gives,
  // and by the pig's own LENGTH it is 512 less 196 either side, which the jump
  // clears. The exe's own reach, its box's 80 a side, clears it too (#1301).
  const CAMP = parsePog(mapFile('CAMP.POG'))
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(CAMP)
  const far = CAMP.find((one) => one.name === 'BRIDG_C2')!
  const state = createLocomotion(query, 800, far.z, -Math.PI / 2)
  let jumped = false
  let flew = false
  for (let i = 0; i < 220; i++) {
    // Run west and jump at the lip: late, but a step short of where nothing holds the
    // pig up, for it takes that frame's 52 before it leaves the ground, and off the edge
    // it falls with no jump (exe: movement/jump.md, 0x46B6B9, 0x46B969).
    const wantJump = !jumped && state.x < -1030 && state.airborne === null
    if (wantJump) jumped = true
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: wantJump }, STEP_SECONDS, field)
    if (state.airborne !== null) flew = true
    if (jumped && flew && state.airborne === null) break
  }
  expect(jumped, 'it never reached the lip').toBe(true)
  expect(flew, 'it never left the ground').toBe(true)
  // Down on the FAR deck, at deck height, past the gap's far edge.
  expect(near(-state.y, 1728, 8), `landed at ${-state.y}`).toBe(true)
  // Standing ON it means its own box is over it, which is the rule under test:
  // the deck's near edge plus a pig's half-width.
  expect(state.x, `landed at x ${state.x}`).toBeLessThan(far.x + far.box.x / 2 + PIG_HOLD)
  expect(state.swimming, 'it did not go in the ditch').toBe(false)
})

test('a pig on a bridge is not in the water it crosses', () => {
  // ISLAND's spans are all over open water, so the deck is the case CAMP has
  // not got: everything the engine asks the LANDSCAPE says water, and the pig
  // is forty feet above it.
  const ISLAND = parsePog(mapFile('ISLAND.POG'))
  const query = new TerrainQuery(parsePmg(mapFile('ISLAND.PMG')))
  const field = new ObstacleField(ISLAND)
  // Ramp #6 at (6912, −6400) climbs +z, and the shore at its foot is exactly
  // its own low end — so this is a walk from the beach onto the bridge.
  const state = createLocomotion(query, 6912, -6900, 0)
  const frames = Math.round(1.8 / STEP_SECONDS)
  for (let i = 0; i < frames; i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, field)
  }
  expect(query.isWater(state.x, state.z), 'over water').toBe(true)
  expect(near(-state.y, 640, ART), `on the deck at ${-state.y}`).toBe(true)
  // Running, not swimming — the swim clip and its 16-a-frame cap belong to the
  // pig that is actually in the water.
  expect(state.clip, 'running').toBe(0)
  expect(state.z, 'and it got a walk’s worth of distance').toBeGreaterThan(-6000)
})

test('…and NOTHING may take it for a swimmer, not just the pig being driven', () => {
  // The same deck, asked the way a pig NOBODY is driving has to be asked. The
  // driven one settles it against the obstacles (`swimming` above); the water's
  // damage and the end-of-turn swim have only a position, and `inWater` is that
  // rule — the feet against the waterline.
  //
  // Play found the hole: "кончился ход, я провалился на мосту в текстуры". Asking
  // the LANDSCAPE alone, the beat took a pig standing on the deck for a swimmer
  // and dropped it to the waterline (lib/game/drowning.ts, walkHome.ts).
  const query = new TerrainQuery(parsePmg(mapFile('ISLAND.PMG')))
  const field = new ObstacleField(parsePog(mapFile('ISLAND.POG')))
  const state = createLocomotion(query, 6912, -6900, 0)
  const frames = Math.round(1.8 / STEP_SECONDS)
  for (let i = 0; i < frames; i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, field)
  }
  expect(query.isWater(state.x, state.z), 'the tile under it is water').toBe(true)
  expect(inWater(query, state.x, state.z, state.y), 'the pig is not in it').toBe(false)
  // …and a pig that really is gets the same answer as the driven one does.
  const swimming = createLocomotion(query, state.x, state.z, 0)
  expect(swimming.swimming || query.isWater(swimming.x, swimming.z)).toBe(true)
  expect(inWater(query, swimming.x, swimming.z, swimming.y), 'in the drink').toBe(true)
})

test('a turn that STARTS on a bridge does not start by falling off it', () => {
  // Play, after the end-of-turn half of this was fixed: "если начинаю ход на
  // мосту — нажимаю любую кнопку и он проваливается."
  //
  // A turn builds the acting pig's locomotion state from scratch (`focus`,
  // lib/game/battle.ts) and that state used to take its height off the
  // LANDSCAPE, which under a deck is the ditch floor. The beat at the top of the
  // turn hides it — the scene draws the pig out of its own position while "press
  // any key" is up — so the drop landed on the first frame the player drove.
  const CAMP = parsePog(mapFile('CAMP.POG'))
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(CAMP)
  const run = CAMP.filter((one) => /^BRID/.test(one.name) && !/^BRID2/.test(one.name)).sort(
    (a, b) => b.x - a.x
  )
  const deck = 1728

  // Walk on from the +x bank and stop the moment the pig is over the ditch at
  // deck height — the same "on the bridge" test the crossing above makes.
  const walked = createLocomotion(query, 800, run[0].z, -Math.PI / 2)
  let over = false
  for (let i = 0; i < Math.round(3 / STEP_SECONDS) && !over; i++) {
    updateLocomotion(walked, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, field)
    over = near(-query.height(walked.x, walked.z), 1216, ART) && near(-walked.y, deck, 8)
  }
  expect(over, `never got onto the deck (${-walked.y} over ${-query.height(walked.x, walked.z)})`).toBe(true)

  // The turn hands over and the next one starts right there: `focus`'s own call,
  // the pig's position and the objects under it.
  const started = createLocomotion(query, walked.x, walked.z, walked.heading, {
    y: walked.y,
    obstruction: field
  })
  expect(near(-started.y, -walked.y, 1), `started at ${-started.y}, standing at ${-walked.y}`).toBe(true)
  expect(started.swimming, 'and not in the ditch').toBe(false)
  // …and the first frame the player drives leaves it on the deck. THAT is the
  // frame play watched it disappear on.
  updateLocomotion(started, query, { walk: 0, turn: 1, jump: false }, STEP_SECONDS, field)
  expect(near(-started.y, deck, 8), `still on the deck at ${-started.y}`).toBe(true)
  expect(started.airborne, 'on its feet').toBeNull()

  // Asked the way it used to be — the landscape alone — the very same spot is
  // the ditch, which is the drop play fell down.
  const blind = createLocomotion(query, walked.x, walked.z, walked.heading)
  expect(-blind.y, `the ground under the deck is at ${-blind.y}`).toBeLessThan(deck - 256)
})

test('…and the APP hands the turn over on the deck, which is where play watched it fail', async ({
  app
}) => {
  // The one test in this file that runs the game, and it is here because the
  // pure half of this bug was fixed BEFORE — "кончился ход, я провалился на
  // мосту" — and came straight back in the next thing that built a locomotion
  // state (lib/game/battle.ts `focus`). What has to hold is the whole chain: the
  // walk onto the deck, the handover, the beat, and the first press after it.
  const { page } = app
  // Measured with the walk above: the near deck's z, and 1.4 s of walking west
  // from the bank puts the pig well onto it and well short of the gap.
  const onto = { x: 800, z: 7424, heading: -Math.PI / 2 }
  await openBattle(page)
  await warp(page, onto.x, onto.z, onto.heading)
  await beginTurn(page)
  await holdClock(page)
  await hold(page, 'walkForward', 1400)

  // Where it is standing — the DRAWN height, which is what play was looking at.
  const deck = await debugState(page)
  expect(deck.x, 'it walked onto the bridge').toBeLessThan(256)
  expect((await hud(page)).swimming, 'on the deck, not in the ditch').toBe(false)

  // Hand the turn over. CAMP fields one pig, so the pig that comes up next is
  // this one, standing exactly here — which is `focus` rebuilding its state.
  await skipTurn(page)
  await advanceUntil(page, "the next turn's card", async () => (await hud(page)).starting)
  const waiting = await debugState(page)
  expect(Math.abs(waiting.nodeY - deck.nodeY), 'the beat left it where it stood').toBeLessThan(32)

  // ANY BUTTON — once the card takes one (docs/facts/turn-start-card.md). The
  // beat ends and the turn is played, and this is the frame the pig used to be
  // written back to the ground under the bridge — 512 down.
  await advanceUntil(page, 'the card to take a press', async () => (await hud(page)).startingSettled)
  await tap(page, 'turnRight')
  expect((await hud(page)).starting, 'the press ended the beat').toBe(false)
  const driven = await debugState(page)
  expect(
    Math.abs(driven.nodeY - deck.nodeY),
    `dropped ${Math.abs(driven.nodeY - deck.nodeY)} on the first press`
  ).toBeLessThan(32)
  expect((await hud(page)).swimming, 'and it is still not in the ditch').toBe(false)

  await releaseAll(page)
  expect(app.errors()).toEqual([])
})

test("ISLAND's ramps all climb to their own deck's surface", () => {
  // Six of them, at both ends of two bridges, and the yaw is what picks which
  // way each climbs — so this is the sign of the tilt as much as its size.
  const ISLAND = parsePog(mapFile('ISLAND.POG'))
  const model = vertices('ISLAND', 'BRID2_S')
  const decks = ISLAND.filter((object) => object.name.startsWith('BRIDGE_C'))
  const deckTop = span(
    decks.flatMap((one) => placed(one, vertices('ISLAND', 'BRIDGE_C')).map((p) => p.elevation))
  ).hi

  const ramps = ISLAND.filter((object) => object.name === 'BRID2_S')
  expect(ramps.length).toBeGreaterThanOrEqual(6)
  for (const ramp of ramps) {
    const points = placed(ramp, model)
    const elevation = span(points.map((p) => p.elevation))
    expect(near(elevation.hi, deckTop, PLACED), `ramp ${ramp.id} tops out at ${elevation.hi}`).toBe(true)
    expect(near(elevation.hi - elevation.lo, 512, ART), `ramp ${ramp.id} rise`).toBe(true)
    // Its high end faces the deck: the nearest deck section along the run.
    const phi = modelRotationY(ramp.yaw)
    const run = { x: Math.cos(phi), z: -Math.sin(phi) }
    const high = points.reduce((best, p) => (p.elevation > best.elevation ? p : best), points[0])
    // The deck sections on this ramp's OWN line: near it along the run, and
    // on it across. ISLAND carries three separate bridges, so without the
    // across test a ramp finds the deck of a bridge half the map away.
    const toDeck = decks
      .map((one) => ({
        along: (one.x - ramp.x) * run.x + (one.z - ramp.z) * run.z,
        across: (one.x - ramp.x) * run.z - (one.z - ramp.z) * run.x
      }))
      .filter((one) => Math.abs(one.along) < 4096 && Math.abs(one.across) < 512)
      .map((one) => one.along)
    expect(toDeck.length, `ramp ${ramp.id} has a deck`).toBeGreaterThan(0)
    const nearest = toDeck.reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b))
    const towardHigh = (high.x - ramp.x) * run.x + (high.z - ramp.z) * run.z
    expect(Math.sign(nearest), `ramp ${ramp.id} climbs at its deck`).toBe(Math.sign(towardHigh))
  }
})
