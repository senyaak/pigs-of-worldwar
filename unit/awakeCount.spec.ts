// THE COUNT OF BODIES ON THE AWAKE LIST, `[0x4DE944]`: one up at the link
// 0x410BD0, one down at the unlink 0x410C00 (`objects/breakable-wake.md` § The
// wake, in the disasm repo), over every kind of body the remake has on the
// list. Each body here is the real module's, driven the way the battle drives
// it; only a hull's flight is handed in, its start and end being
// lib/game/battle/toss.ts's.
//
// Pure, no Electron: lib/game/battle/awake.ts over the modules themselves.

import { test, expect } from '@playwright/test'

import { createAirDrops } from '../src/lib/game/airDrop'
import { createWokenCrates } from '../src/lib/game/wokenCrates'
import type { Anim } from '../src/lib/game/anim'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { awakeCount } from '../src/lib/game/battle/awake'
import type { AwakeParts } from '../src/lib/game/battle/awake'
import type { BattleCore } from '../src/lib/game/battle/core'
import { fling, still } from '../src/lib/game/battle/flight'
import { createState } from '../src/lib/game/battle/state'
import { createBullets } from '../src/lib/game/bullets'
import { createCorpses } from '../src/lib/game/corpses'
import { createDropIn } from '../src/lib/game/dropIn'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { die } from '../src/lib/game/health'
import { createGuided } from '../src/lib/game/guided'
import { createHoming } from '../src/lib/game/homing'
import { startHullFlight } from '../src/lib/game/hullFlight'
import type { HullFlight } from '../src/lib/game/hullFlight'
import type { Building } from '../src/lib/game/indoors'
import { createJetpack } from '../src/lib/game/jetpack'
import { createLobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import { STILL_STICK } from '../src/lib/game/stick'
import { setDownGround } from '../src/lib/game/hullSetDown'
import { cellsOf } from '../src/lib/game/mapCells'
import { targetsOf } from '../src/lib/game/targets'
import { createTumbles } from '../src/lib/game/tumble'
import { createWokenPieces } from '../src/lib/game/wokenPieces'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { MapObject } from '../src/lib/formats/pog'
import { canopyOver } from './canopyFixture'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

/** 45° up in the aim's own units. */
const AIM_45 = 512
/** Level: a round fired along the ground. */
const FLAT = 0
/** Straight down: a lob dropped into the water plunges and is put out
 * (0x437C92). */
const DOWN = -1024
/** A COMMANDO, whose kit holds the jetpack (lib/game/kits.ts). */
const COMMANDO = 4
/** Within this of the ground at 0, a lob's centre is down on it: more than
 * any lob's half-height. */
const GROUNDED = 64
/** Frames well past the rest rule's twelve quiet ones (0x4154C4) and short of
 * a loose piece's 100 frames awake (0x48EA59). */
const QUIET_PAST = 50
/** Long enough for anything here to come down or run out: a minute. */
const MINUTE = 25 * 60

/** A breakable record of `name` resting on flat ground at 0 at (x, z), with
 * `health` points of its own (field 12, `objects/name-table.md`). */
const piece = (id: number, name: string, x: number, z: number, health: number): MapObject => {
  const fields = new Int16Array(31)
  fields[12] = health
  return {
    id,
    name,
    type: 0,
    x,
    y: 64,
    z,
    yaw: Math.PI / 2,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 128, y: 128, z: 128 },
    flags: 0,
    contents: null,
    fields
  }
}

/** Pigs of one side standing at these points, heading 0. */
const field = (...at: { x: number; z: number }[]): { game: Game; pigs: Pig[] } => {
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, i) => `pig${i}`) }],
    spawns: at.map(({ x, z }) => ({ x, z, heading: 0, pigClass: COMMANDO }))
  })
  return { game, pigs: game.players.flatMap((player) => player.pigs) }
}

/**
 * Every body module the count reads, real, over flat ground at height 0 — a pond
 * when `wet` — with the pigs of `game` on it. `hulls` are the hull flights a
 * spec hands in. Answers the parts, and the events they said.
 */
const world = (
  game: Game,
  pigs: Pig[],
  wet = false,
  hulls: { flight: HullFlight | null }[] = [],
  pieces: MapObject[] = []
) => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    events.push(event)
  }
  const query = wet ? terrain(() => 0, () => ({ type: TILE_WATER | 4 })) : terrain(() => 0)
  const hand = { boneToWorld: (pig: Pig) => ({ x: pig.position.x, y: pig.position.y - 300, z: pig.position.z }) }
  const blastWorld = { pigs: () => pigs, targets: [], present: () => true, training: false, query, random: () => 0.5 }
  const mines = createMines({ ...NO_SHELLS, ...blastWorld, pose: hand }, emit)
  const crates = { touching: () => null, touched: () => {} }
  const missileWorld = { ...blastWorld, obstacles: NO_OBSTACLES, crates, mines, pose: hand, shells: () => [] }
  const lobWorld = { ...blastWorld, pose: hand, obstacles: new ObstacleField([]), mines }
  const state = createState(game, query, () => false)
  const tumbles = createTumbles({ query, pigs: () => pigs, obstacles: new ObstacleField([]), mines, training: false, random: () => 0 }, emit)
  const clip = dyingClip()
  const parts = {
    game,
    everyone: () => pigs,
    state,
    emit,
    tumbles,
    dropIn: createDropIn([], canopyOver(query), emit),
    jetpack: createJetpack({ ...missileWorld, knock: () => {}, canopy: canopyOver(query) }, emit),
    shots: createBullets(lobWorld, emit),
    grenades: createLobs(lobWorld, emit),
    guided: createGuided(missileWorld, emit),
    homing: createHoming(missileWorld, emit),
    indoors: { all: () => hulls as unknown as Building[] },
    airDrops: createAirDrops({ groundOf: () => 0, at: () => ({ x: 0, y: 0, z: 0 }) }, emit),
    wokenCrates: createWokenCrates(
      {
        ground: { height: () => 0, normal: () => ({ x: 0, y: -1, z: 0 }), tileType: () => 0 },
        isWater: () => false,
        bodyOf: (id) => ({ id, at: { x: 0, y: -1000, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, half: [96, 96, 128] }),
        sweepable: () => [],
        solids: () => [],
        pigs: () => [],
        woke: () => 0,
        moved: () => {},
        touched: () => {},
        met: () => false,
        landed: () => {},
        sank: () => {},
        rand: () => 0
      },
      emit
    ),
    woken: createWokenPieces(
      {
        targets: targetsOf(pieces),
        objects: pieces,
        obstacles: new ObstacleField(pieces),
        ground: {
          height: setDownGround(cellsOf(query)),
          normal: (x: number, z: number) => query.normal(x, z),
          tileType: (x: number, z: number) => query.tileType(x, z)
        },
        turned: () => null,
        crates: () => [],
        vehicles: () => new Set(),
        buildings: () => new Set()
      },
      emit
    ),
    // The real deaths, a blast's throw the real tumble's and the water's stop
    // the battle's `still` for a pig not acting (lib/game/battle/flight.ts).
    corpses: createCorpses(
      {
        anim: clip,
        query,
        tumbling: (pig: Pig) => tumbles.has(pig),
        still: (pig: Pig) => tumbles.drop(pig),
        roll: () => 0,
        sideOf: () => 0,
        poisoned: () => false,
        blast: () => {},
        handOut: () => {},
        leaveBoots: () => 0,
        runScript: () => {},
        scoreGame: null,
        respawn: () => {}
      },
      emit
    )
  }
  return { parts: parts as unknown as AwakeParts & BattleCore, events, clip }
}

/** The clip calls the deaths make, with a hand on whether the dying clip still
 * runs. */
const dyingClip = (): Anim & { busy: boolean } => {
  const clip = {
    busy: false,
    setClip: () => {},
    playOnce: () => {
      clip.busy = true
    },
    overlay: () => {},
    animating: () => clip.busy,
    replay: () => {},
    hold: () => {},
    pace: () => {},
    update: () => {},
    wornBy: () => ({ index: null, once: false, revision: 0, left: 0, elapsed: 0, passes: 1 }),
    overlayOf: () => ({ index: -1, phase: 0 }),
    clear: () => {}
  }
  return clip
}

/** Kill `pig` and leave its corpse lying, as a lost turn leaves one
 * (`turns/lost-turn-corpse.md`): dead, not yet marked. */
const lieDead = (parts: AwakeParts & BattleCore, pig: Pig): void => {
  die(pig)
  parts.corpses.claim(pig, null)
}

/** A blast's sweep finds that corpse, wakes it and throws it, as
 * lib/game/blast.ts does. */
const blastWakes = (parts: AwakeParts & BattleCore, pig: Pig): void => {
  expect(parts.corpses.wake(pig)).toBe(true)
  parts.tumbles.fling(pig, { vx: 0, vy: -fromExeSpeed(64), vz: 0 })
}

/** One frame of the throws and then the deaths, in the battle's order
 * (lib/game/engine.ts). */
const deathStep = (parts: AwakeParts & BattleCore) => (): void => {
  parts.tumbles.update(FRAME_SECONDS)
  parts.corpses.update(FRAME_SECONDS)
}

/** Run `step` a frame at a time while `going` holds, and answer the count seen
 * on each of those frames. */
const countWhile = (parts: AwakeParts, going: () => boolean, step: () => void): number[] => {
  const seen: number[] = []
  for (let frame = 0; going() && frame < MINUTE; frame++) {
    seen.push(awakeCount(parts))
    step()
  }
  return seen
}

test('nothing in the air: nothing on the list', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 }, { x: 2000, z: 0 })
  // exe: movement/born-off-height.md, 0x4A8D2B and 0x410AFC — a body is born
  // asleep; a standing pig is never linked.
  expect(awakeCount(world(game, pigs).parts)).toBe(0)
})

test('R1: a pig thrown joins the list, and leaves it at its landing, not after its get-up', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 }, { x: 2000, z: 0 })
  const { parts } = world(game, pigs)
  const other = pigs[1]
  // exe: movement/flight-asleep.md, the throw 0x470C70 wakes the body
  // (0x470CFC) and clears its rest bit (0x470CE4): on the list from the throw.
  parts.tumbles.fling(other, { vx: 0, vy: -fromExeSpeed(64), vz: 0 })
  expect(awakeCount(parts)).toBe(1)
  const flying = countWhile(parts, () => parts.tumbles.aloft(other), () => parts.tumbles.update(FRAME_SECONDS))
  expect(flying.length).toBeGreaterThan(1)
  expect(flying.every((count) => count === 1)).toBe(true)
  // exe: movement/flight-asleep.md, the settle 0x471350 takes it off
  // (0x47152D) at the landing: the get-up that follows is asleep.
  expect(parts.tumbles.has(other)).toBe(true)
  expect(awakeCount(parts)).toBe(0)
})

test("R1: the acting pig's own flight is on the list too, until it stops", { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts } = world(game, pigs)
  // exe: movement/flight-asleep.md, 0x470CFC — the same wake whoever is thrown.
  fling(parts, game.currentPig, { vx: 0, vy: -fromExeSpeed(64), vz: 0 })
  expect(awakeCount(parts)).toBe(1)
  // exe: movement/flight-asleep.md, 0x47152D — and the same unlink.
  still(parts, game.currentPig)
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a pig coming in under its canopy is on the list until it lands', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 }, { x: 2000, z: 0 })
  const { parts } = world(game, pigs)
  // exe: movement/flight-asleep.md, `Pig::StartParachuting` wakes it
  // (0x47179E); the arrival calls it (0x4678DD).
  parts.dropIn.arrive(pigs[1], 0)
  const falling = countWhile(parts, () => parts.dropIn.running(), () => parts.dropIn.update(FRAME_SECONDS, false))
  expect(falling.length).toBeGreaterThan(1)
  expect(falling.every((count) => count === 1)).toBe(true)
  // exe: movement/flight-asleep.md, the parachute's landing takes it off
  // (0x471820).
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a round fired joins the list and leaves it when it ends', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts } = world(game, pigs)
  const shooter = pigs[0]
  shooter.holding = SKILL.RIFLE
  expect(parts.shots.fire(shooter, FLAT)).toBe(true)
  // exe: objects/awake-unlink-callers.md — the projectile's constructor wakes it
  // (0x4322BF) and nothing but its own handlers or its end takes it off.
  const flying = countWhile(parts, () => parts.shots.live().length > 0, () => parts.shots.update(FRAME_SECONDS))
  expect(flying.length).toBeGreaterThan(1)
  expect(flying.every((count) => count === 1)).toBe(true)
  // exe: movement/physics-teardown.md, 0x410BA5 — its body's destructor unlinks
  // it.
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a round the water puts out leaves the list at the douse, though it still sinks', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts, events } = world(game, pigs, true)
  const shooter = pigs[0]
  shooter.holding = SKILL.RIFLE
  expect(parts.shots.fire(shooter, DOWN)).toBe(true)
  expect(awakeCount(parts)).toBe(1)
  for (let frame = 0; !events.some((one) => one.kind === 'doused') && frame < MINUTE; frame++) {
    parts.shots.update(FRAME_SECONDS)
  }
  // exe: weapons/fire/water-douse.md, 0x437D4B — the douse takes it off the
  // list; it goes on existing, sinking, for its 25 frames (0x437D3B).
  expect(parts.shots.live().length).toBe(1)
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a lob, a missile and a jetpack the water puts out each leave the list at the douse, though they still sink', { tag: '@nodata' }, () => {
  /** Step `frame` until `sinking`, and answer the count then. */
  const atDouse = (parts: AwakeParts, sinking: () => boolean, frame: () => void): number => {
    for (let k = 0; !sinking() && k < MINUTE; k++) frame()
    expect(sinking()).toBe(true)
    return awakeCount(parts)
  }
  // exe: weapons/fire/water-douse.md, 0x437D4B — the douse takes any
  // projectile off the list; every kind it takes sinks for 25 frames first
  // (0x437D3B; weapons/jetpack-doused.md § The pack sinks and is gone).
  const lob = field({ x: 0, z: 0 })
  const lobs = world(lob.game, lob.pigs, true).parts
  lob.pigs[0].holding = SKILL.GRENADE
  expect(lobs.grenades.throwOne(lob.pigs[0], DOWN, GAUGE_FULL)).toBe(true)
  expect(awakeCount(lobs)).toBe(1)
  const sunk = (): boolean => lobs.grenades.all().some((one) => one.doused)
  expect(atDouse(lobs, sunk, () => lobs.grenades.update(FRAME_SECONDS))).toBe(0)

  const guided = field({ x: 0, z: 0 })
  const steered = world(guided.game, guided.pigs, true).parts
  expect(steered.guided.launch(guided.pigs[0], AIM_45)).toBe(true)
  // Nosed down hard into the pond.
  steered.guided.steer({ walk: 1, turn: 0, walkKeys: true, stick: STILL_STICK })
  const down = (): boolean => {
    const missile = steered.guided.state().missile
    return missile !== null && missile.sinking
  }
  expect(atDouse(steered, down, () => steered.guided.update(FRAME_SECONDS))).toBe(0)

  const homing = field({ x: 0, z: 0 })
  const seeker = world(homing.game, homing.pigs, true).parts
  // Launched 45° down at a point beyond the pond.
  const muzzle = { x: 0, y: -500, z: 0 }
  expect(seeker.homing.launch(homing.pigs[0], muzzle, -AIM_45, GAUGE_FULL, { x: 0, y: 0, z: 20000 })).toBe(true)
  const under = (): boolean => {
    const missile = seeker.homing.state().missile
    return missile !== null && missile.sinking
  }
  expect(atDouse(seeker, under, () => seeker.homing.update(FRAME_SECONDS))).toBe(0)

  const ride = field({ x: 0, z: 0 })
  const ridden = world(ride.game, ride.pigs, true).parts
  expect(ridden.jetpack.begin(ride.pigs[0], AIM_45)).toBe(true)
  const pack = (): boolean => {
    const one = ridden.jetpack.state().pack
    return one !== null && one.doused
  }
  expect(atDouse(ridden, pack, () => ridden.jetpack.update(FRAME_SECONDS))).toBe(0)
})

test('R1: a grenade stays on the list on the ground with its fuse running; a charge at rest leaves it', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts } = world(game, pigs)
  const thrower = pigs[0]
  thrower.holding = SKILL.GRENADE
  expect(parts.grenades.throwOne(thrower, AIM_45, GAUGE_FULL / 8)).toBe(true)
  // exe: weapons/fire/projectile-spin.md § A grenade after a bounce — nothing
  // stills a grenade (0x43804B); movement/prop-contact.md, its rest bit is
  // cleared (0x4322C7): awake from the throw to the burst, the frames it lies
  // on the ground included.
  let lowest = -Infinity
  const live = countWhile(
    parts,
    () => parts.grenades.all().length > 0,
    () => {
      parts.grenades.update(FRAME_SECONDS)
      const [lob] = parts.grenades.all()
      if (lob !== undefined) lowest = Math.max(lowest, lob.y)
    }
  )
  expect(lowest).toBeGreaterThan(-GROUNDED)
  expect(live.length).toBeGreaterThan(1)
  expect(live.every((count) => count === 1)).toBe(true)
  expect(awakeCount(parts)).toBe(0)

  thrower.holding = SKILL.TNT
  expect(parts.grenades.plant(thrower, GAUGE_FULL)).toBe(true)
  // exe: weapons/laid-charge-rest.md — born awake, it drops…
  expect(awakeCount(parts)).toBe(1)
  for (let frame = 0; !parts.grenades.all()[0].resting && frame < MINUTE; frame++) parts.grenades.update(FRAME_SECONDS)
  // exe: weapons/fire/projectile-spin.md, 0x437FAE — …and its landing takes it
  // off the list, its fuse still running.
  expect(parts.grenades.all().length).toBe(1)
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a guided and a homing missile are each on the list from the launch to the end', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts } = world(game, pigs)
  const pig = pigs[0]
  // exe: objects/awake-unlink-callers.md, 0x4322BF — every projectile's
  // constructor wakes it.
  expect(parts.guided.launch(pig, AIM_45)).toBe(true)
  expect(awakeCount(parts)).toBe(1)
  expect(parts.homing.launch(pig, { x: 0, y: -500, z: 0 }, AIM_45, GAUGE_FULL, { x: 8000, y: 0, z: 0 })).toBe(true)
  expect(awakeCount(parts)).toBe(2)
  countWhile(
    parts,
    () => parts.guided.live() || parts.homing.live(),
    () => {
      parts.guided.update(FRAME_SECONDS)
      parts.homing.update(FRAME_SECONDS)
    }
  )
  // exe: movement/physics-teardown.md, 0x410BA5 — gone, unlinked.
  expect(awakeCount(parts)).toBe(0)
})

test('R1: the jetpack is on the list, its pilot not while he rides it, and again under his canopy', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts } = world(game, pigs)
  const pilot = pigs[0]
  expect(parts.jetpack.begin(pilot, AIM_45)).toBe(true)
  // exe: objects/awake-unlink-callers.md — the pack is a projectile, woken by
  // its constructor (0x4322BF); `Pig::Shoot`'s jetpack arm takes the pilot off
  // the list (0x47C87B).
  expect(awakeCount(parts)).toBe(1)
  for (let frame = 0; !parts.jetpack.bailable() && frame < MINUTE; frame++) parts.jetpack.update(FRAME_SECONDS)
  expect(parts.jetpack.bail()).toBe(true)
  // exe: objects/hull-wake.md, 0x47179E called on the pack's rider (0x435DB0):
  // the canopy wakes him, and the pack flies on.
  expect(awakeCount(parts)).toBe(2)
  countWhile(parts, () => parts.jetpack.live(), () => parts.jetpack.update(FRAME_SECONDS))
  // exe: movement/flight-asleep.md, 0x471820 — his landing takes him off; the
  // pack's end took it off (0x410BA5).
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a hull a pig walking home throws is on the list until the rest rule sleeps it', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const hull: { flight: HullFlight | null } = { flight: null }
  const { parts } = world(game, pigs, false, [hull, { flight: null }])
  // exe: objects/hull-wake.md — born asleep (0x4A8D2B): a parked hull is not
  // counted.
  expect(awakeCount(parts)).toBe(0)
  // exe: objects/hull-wake.md, 0x47740A — the one wake that takes a hull.
  hull.flight = startHullFlight({ x: 0, y: -96, z: 0, turn: 0 })
  expect(awakeCount(parts)).toBe(1)
  // exe: objects/hull-wake.md, the rest rule's unlink (0x4154DA).
  hull.flight = null
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a crate under its canopy is on the list until it lands, or is taken', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  const { parts } = world(game, pigs)
  // exe: weapons/jetpack-shove-airborne.md § 3 — the drop wakes it (0x4644CD,
  // 0x466037).
  parts.airDrops.send(7, 0, 3072)
  parts.airDrops.send(8, 0, 3072)
  expect(awakeCount(parts)).toBe(2)
  // exe: the pickup's `OnHit` finishes a crate taken in the air (0x466717), and
  // its body's destructor unlinks it (0x410BA5).
  parts.airDrops.taken(8)
  const falling = countWhile(parts, () => parts.airDrops.falling() > 0, () => parts.airDrops.update(FRAME_SECONDS))
  expect(falling.length).toBeGreaterThan(1)
  expect(falling.every((count) => count === 1)).toBe(true)
  // exe: weapons/jetpack-shove-airborne.md § 3, 0x46640E — its landing takes it
  // off.
  expect(awakeCount(parts)).toBe(0)
})

test('R1: a piece knocked loose is on the list, lying still or not, until it breaks', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 })
  // A wall of a building set, which has the heal-back and so lives past its
  // first update (`objects/breakable-wake.md` § The heal-back); and the dummy of
  // one point, which the first contact breaks (0x48DB23).
  const { parts } = world(game, pigs, false, [], [piece(1, 'STW04PPP', 2000, 0, 60), piece(2, 'DUMMY', -2000, 0, 1)])
  // exe: objects/breakable-wake.md — a breakable is born asleep, never on the
  // list until the wake.
  expect(awakeCount(parts)).toBe(0)
  // exe: objects/breakable-wake.md § The wake, 0x4A97CE — the wake links it.
  expect(parts.woken.wake(1)).not.toBeNull()
  expect(awakeCount(parts)).toBe(1)
  // exe: objects/woken-life.md, 0x48E77E and 0x415477 — the rest rule never puts
  // it to sleep: lying where it fell for longer than the rest rule's 12 quiet
  // frames, it is still on the list.
  let frames = 0
  const lying = countWhile(parts, () => frames++ < QUIET_PAST, () => parts.woken.update(FRAME_SECONDS))
  expect(lying.length).toBe(QUIET_PAST)
  expect(lying.every((count) => count === 1)).toBe(true)
  expect(parts.woken.wake(2)).not.toBeNull()
  expect(awakeCount(parts)).toBe(2)
  for (let frame = 0; frame < 3; frame++) parts.woken.update(FRAME_SECONDS)
  // exe: objects/woken-life.md § What ends it, 0x4A8985 — broken at its first
  // contact, it is deleted, and its body's destructor unlinks it (0x410BA5).
  expect(parts.woken.drawn().map((one) => one.id)).toEqual([1])
  expect(awakeCount(parts)).toBe(1)
})

test('R1: a corpse a blast wakes is on the list through its throw, and on land until the rest rule sleeps it', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 }, { x: 2000, z: 0 })
  const { parts } = world(game, pigs)
  const corpse = pigs[1]
  const step = deathStep(parts)
  lieDead(parts, corpse)
  for (let frame = 0; frame < QUIET_PAST; frame++) step()
  // exe: damage/dying-body.md § The one awake corpse found — a corpse's body is
  // asleep when it dies, and nothing in state 6 wakes it but a blast.
  expect(awakeCount(parts)).toBe(0)
  blastWakes(parts, corpse)
  // exe: the sweep's wake 0x40A309 → 0x4A9720, which links the body at
  // 0x4A97CE: on the list from the blast, one body all through its throw.
  const thrown = countWhile(parts, () => parts.tumbles.has(corpse), step)
  expect(thrown.length).toBeGreaterThan(1)
  expect(thrown.every((count) => count === 1)).toBe(true)
  // exe: damage/dying-body.md § The one awake corpse found — no corpse flies,
  // so no landing takes it off; the rest rule does, its count of quiet steps
  // passing twelve (0x4154C4..0x4154D0, `cmp eax, 0xc` / `jle`) before the
  // unlink 0x4154DA: twelve frames lying still on the list, off on the
  // thirteenth.
  const lying = countWhile(parts, () => awakeCount(parts) > 0, step)
  expect(lying).toEqual(new Array(12).fill(1))
  expect(awakeCount(parts)).toBe(0)
  // …and it lies on, asleep, waiting for the pass's mark (0x46F62B).
  expect(parts.corpses.live()).toBe(1)
  expect(parts.corpses.playingOut(corpse)).toBe(false)
})

test('R1: a corpse a blast wakes into wet water stays on the list through its whole dying clip', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 }, { x: 2000, z: 0 })
  const { parts, clip } = world(game, pigs, true)
  const corpse = pigs[1]
  const step = deathStep(parts)
  lieDead(parts, corpse)
  blastWakes(parts, corpse)
  // exe: the wake 0x40A309 → 0x4A97CE links it; thrown, it is one body on the
  // list until its feet are down on the bed.
  const thrown = countWhile(parts, () => !parts.corpses.playingOut(corpse), step)
  expect(thrown.length).toBeGreaterThan(1)
  expect(thrown.every((count) => count === 1)).toBe(true)
  // exe: damage/dying-body.md § The one awake corpse found — the water branch
  // marks it (0x46F60D) and zeroes its velocity (0x46F614) without taking it off
  // the list, and it falls through the bed for the whole clip: clip 74's 69
  // keyframes (§ The physics moves an awake body).
  let frames = 0
  const falling = countWhile(parts, () => frames++ < 69, step)
  expect(falling).toEqual(new Array(69).fill(1))
  // exe: damage/remains.md, 0x4682CB → 0x4A9E50 — the dispatcher at the clip's
  // end takes the body off the list (the unlink 0x4A9EC1).
  clip.busy = false
  step()
  expect(corpse.gone).toBe(true)
  expect(awakeCount(parts)).toBe(0)
})

test('R1: bodies of every kind at once add up, one each', { tag: '@nodata' }, () => {
  const { game, pigs } = field({ x: 0, z: 0 }, { x: 2000, z: 0 }, { x: -2000, z: 0 })
  const hull = { flight: startHullFlight({ x: 4000, y: -96, z: 0, turn: 0 }) }
  const { parts } = world(game, pigs, false, [hull], [piece(1, 'STW04PPP', 0, 4000, 60)])
  parts.woken.wake(1)
  parts.tumbles.fling(pigs[1], { vx: 0, vy: -fromExeSpeed(64), vz: 0 })
  parts.dropIn.arrive(pigs[2], 0)
  pigs[0].holding = SKILL.RIFLE
  parts.shots.fire(pigs[0], FLAT)
  pigs[0].holding = SKILL.GRENADE
  parts.grenades.throwOne(pigs[0], AIM_45, GAUGE_FULL)
  parts.airDrops.send(7, 0, 3072)
  // exe: 0x410BD0 — one up for each link, whatever the body: two pigs, a round,
  // a grenade, a hull, a crate and a piece of scenery.
  expect(awakeCount(parts)).toBe(7)
})
