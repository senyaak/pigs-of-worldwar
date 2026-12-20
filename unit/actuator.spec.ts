// PHASE 002 (domain) — the machine's hands. Pure, no Electron.
//
// The actuator turns one order into the player's own inputs, frame by frame
// (lib/game/actuator.ts). The bench below is a toy pig that answers those
// inputs the way the engine would — turn at TURN_SPEED, walk at its own walk
// along the heading, fill a gauge while fire is held — so what is pinned is
// the steering, not the world.

import { test, expect } from '@playwright/test'

import { ARRIVE_WITHIN, STUCK_SECONDS, createActuator, turnRadius } from '../src/lib/game/actuator'
import { NO_VIEW } from './noView'
import type { Order } from '../src/lib/game/orders'
import { TURN_SPEED } from '../src/lib/game/locomotion'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'

/** The pig under test is a grunt: its record grants 13 (lib/game/walkGrant.ts). */
const WALK_SPEED = walkSpeed(GRUNT_WALK_GRANT)

const STEP = 1 / 60

function bench(
  options: {
    frozen?: boolean
    wet?: (x: number, z: number) => boolean
    swims?: boolean
    /** How fast the toy pig walks — a grunt's unless a test says otherwise. */
    walk?: number
    /** Whether the door scan names a watched mount where the pig stands:
     * never unless a test says so. */
    doorNamed?: (pig: { x: number; z: number }) => boolean
  } = {}
) {
  const pig = { x: 0, z: 0, heading: 0 }
  let aim = 0
  let gauge: number | null = null
  const last = { walk: 0, turn: 0, aim: 0 }
  const fires: { held: boolean; pressed: boolean }[] = []
  let holding: number | null | 'untouched' = 'untouched'
  const doors: number[] = []
  let shores = 0

  const actuator = createActuator({
    at: () => ({ ...pig, y: 0 }),
    wet: options.wet ?? (() => false),
    swims: () => options.swims ?? false,
    walkSpeed: () => options.walk ?? WALK_SPEED,
    aim: () => aim,
    barrel: () => null,
    holding: () => (holding === 'untouched' ? null : holding),
    // `Pig::MayAct`'s empty-hand test alone (exe: weapons/fire/may-act.md,
    // 0x467A49): the toy draws nothing.
    mayAct: () => holding !== 'untouched' && holding !== null,
    gauge: () => gauge,
    intent(walk, turn) {
      last.walk = walk
      last.turn = turn
    },
    aimStep(direction) {
      last.aim = direction
    },
    aimBy(units) {
      aim += units
    },
    fire(held, pressed) {
      fires.push({ held, pressed })
      if (pressed) gauge = 0
      if (!held) gauge = null
    },
    hold(skill) {
      holding = skill
    },
    door(skill) {
      doors.push(skill)
    },
    shore() {
      shores++
    },
    doorNamed: () => (options.doorNamed ?? (() => false))(pig),
    view: NO_VIEW,
    cells: () => ({ flags: () => 0, height: () => 0 }),
    swimming: () => false
  })

  /** One engine step: the actuator writes, then the toy world answers. */
  const tick = (): void => {
    actuator.step(STEP)
    if (options.frozen) return
    pig.heading += last.turn * TURN_SPEED * STEP
    pig.x += Math.sin(pig.heading) * last.walk * (options.walk ?? WALK_SPEED) * STEP
    pig.z += Math.cos(pig.heading) * last.walk * (options.walk ?? WALK_SPEED) * STEP
    aim = Math.max(-1023, Math.min(1023, aim + last.aim * 8))
  }

  const run = (order: Order, atMost = 2000): number => {
    actuator.take(order)
    let ticks = 0
    while (!actuator.idle() && ticks < atMost) {
      tick()
      ticks++
    }
    expect(actuator.idle()).toBe(true)
    return ticks
  }

  return { pig, last, fires, actuator, tick, run, holding: () => holding, doors, shores: () => shores }
}

test('walkTo turns onto the bearing, walks, and arrives stilled', { tag: '@nodata' }, () => {
  const b = bench()
  // The target is square to the RIGHT (+x), a quarter turn off heading 0 —
  // outside the walking cone, so the first step turns on the spot.
  b.actuator.take({ kind: 'walkTo', x: 500, z: 0 })
  b.tick()
  expect(b.last).toMatchObject({ walk: 0, turn: 1 })
  let ticks = 0
  while (!b.actuator.idle() && ticks++ < 2000) b.tick()
  expect(b.actuator.outcome()).toBe('done')
  expect(Math.hypot(b.pig.x - 500, b.pig.z)).toBeLessThanOrEqual(ARRIVE_WITHIN)
  // Arrival lets go of the controls: nothing keeps walking into the point.
  expect(b.last).toMatchObject({ walk: 0, turn: 0 })
})

test('the arc a walking turn rides is the ACTING pig’s own, as wide as its walk', { tag: '@nodata' }, () => {
  // #322: a pig walks at its record's grant, and a walking turn rides a circle
  // of walk / TURN_SPEED — a commando's 15 a wider one than a grunt's 13. A
  // bend 50° off, at a distance a grunt's arc reaches and a commando's does
  // not (the arc misses exactly when d < 2R·sin|off|): the grunt steers
  // through it, the commando turns on the spot first, and both arrive.
  const off = (50 * Math.PI) / 180
  const reach = (walk: number): number => 2 * turnRadius(walk) * Math.sin(off)
  const d = (reach(WALK_SPEED) + reach(walkSpeed(15))) / 2
  const order = { kind: 'walkTo', x: d * Math.sin(off), z: d * Math.cos(off) } as const
  const grunt = bench()
  grunt.actuator.take(order)
  grunt.tick()
  expect(grunt.last, 'a grunt steers through').toMatchObject({ walk: 1 })
  const commando = bench({ walk: walkSpeed(15) })
  commando.actuator.take(order)
  commando.tick()
  expect(commando.last, 'a commando turns first').toMatchObject({ walk: 0, turn: 1 })
  for (const b of [grunt, commando]) {
    let ticks = 0
    while (!b.actuator.idle() && ticks++ < 2000) b.tick()
    expect(b.actuator.outcome()).toBe('done')
  }
})

test('a walk that stops progressing finishes blocked', { tag: '@nodata' }, () => {
  // The toy world refuses to move the pig at all — a wall by any other name.
  const b = bench({ frozen: true })
  const ticks = b.run({ kind: 'walkTo', x: 0, z: 500 })
  expect(b.actuator.outcome()).toBe('blocked')
  // …and it takes STUCK_SECONDS of no progress to say so, not one frame.
  expect(ticks * STEP).toBeGreaterThanOrEqual(STUCK_SECONDS)
})

test('the walk STOPS at the waterline, blocked — never a stride into it', { tag: '@nodata' }, () => {
  // Water from z=500 on; the order wants z=1000. The guard is the hands',
  // so it holds whatever planned the walk.
  const b = bench({ wet: (_x, z) => z >= 500 })
  b.run({ kind: 'walkTo', x: 0, z: 1000 })
  expect(b.actuator.outcome()).toBe('blocked')
  expect(b.pig.z).toBeLessThan(500)
  expect(b.last).toMatchObject({ walk: 0, turn: 0 })
})

test('a SWIMMER walks straight through — the water guard stands down', { tag: '@nodata' }, () => {
  // Same waterline as above, but the pig's class swims: the stride into
  // the water is a road for it, and the order finishes where it was sent.
  const b = bench({ wet: (_x, z) => z >= 500, swims: true })
  b.run({ kind: 'walkTo', x: 0, z: 1000 })
  expect(b.actuator.outcome()).toBe('done')
  expect(Math.abs(b.pig.z - 1000)).toBeLessThanOrEqual(ARRIVE_WITHIN)
})

test('a pig already IN the water is allowed to walk OUT', { tag: '@nodata' }, () => {
  // Wet up to z=400, the pig starts wet at the origin: the guard only
  // holds a stride FROM dry INTO wet, or it would drown what it protects.
  const b = bench({ wet: (_x, z) => z < 400 })
  b.run({ kind: 'walkTo', x: 0, z: 600 })
  expect(b.actuator.outcome()).toBe('done')
  expect(b.pig.z).toBeGreaterThan(400)
})

test('hold is a one-step order through the skill menu write', { tag: '@nodata' }, () => {
  const b = bench()
  b.run({ kind: 'hold', skill: 7 })
  expect(b.holding()).toBe(7)
})

test('watch touches nothing and is done at once', { tag: '@nodata' }, () => {
  const b = bench()
  const ticks = b.run({ kind: 'watch' })
  expect(ticks).toBe(1)
  expect(b.fires).toEqual([])
  expect(b.actuator.outcome()).toBe('done')
})

test('fire presses and lets go on the next step', { tag: '@nodata' }, () => {
  // A SKIP TURN, a blow, a laid charge, a hand-detonation: none charges a
  // gauge (lib/game/gauge.ts), so the press is the whole of it.
  const b = bench()
  b.run({ kind: 'fire' })
  expect(b.fires).toEqual([
    { held: true, pressed: true },
    { held: false, pressed: false }
  ])
})

test('a gun answers the press itself: no gauge, one press, straight out', { tag: '@nodata' }, () => {
  const b = bench()
  // The toy gauge only exists while fire is held AND the bench fills it; a
  // null gauge is the engine saying nothing in hand charges.
  b.fires.length = 0
  b.actuator.take({ kind: 'fire' })
  b.tick()
  b.tick()
  expect(b.actuator.idle()).toBe(true)
  expect(b.actuator.outcome()).toBe('done')
  expect(b.fires.map((f) => f.pressed)).toEqual([true, false])
})

test('#505 R2: stepBack holds BACK and its turn key for one exe frame, and the next order lets go', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — 0x44A9E0 answers
  // the frame's input word, BACK (2) with a turn bit or none, once an exe
  // frame (ai/walk.md § The turn: the input routine is asked once a step).
  const b = bench()
  b.actuator.take({ kind: 'stepBack', turn: -1 })
  b.tick()
  expect(b.last).toMatchObject({ walk: -1, turn: -1 })
  let ticks = 1
  while (!b.actuator.idle()) {
    b.tick()
    ticks++
  }
  expect(b.actuator.outcome()).toBe('done')
  // One exe frame, 1/25 s, of the bench's 1/60 steps.
  expect(ticks).toBe(Math.ceil(FRAME_SECONDS / STEP - 1e-9))
  // The keys stay down past it, so the next frame's word follows with no gap…
  expect(b.last).toMatchObject({ walk: -1, turn: -1 })
  expect(b.pig.z).toBeLessThan(0)
  // …and whatever order comes next starts from still legs.
  b.actuator.take({ kind: 'watch' })
  expect(b.last).toMatchObject({ walk: 0, turn: 0 })
})

test('#438: a door order asks for the door and is done at once', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445072 and 0x445222 — the arm answers
  // the request with no walk and no FIRE.
  const { run, doors, fires } = bench()
  expect(run({ kind: 'door', skill: 61 })).toBe(1)
  expect(doors).toEqual([61])
  expect(fires).toEqual([])
})

test('#1002 R1: a shore order makes for the shore and is done at once, no key pressed', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x4462FD..0x44630C — the arm calls
  // `Pig::MakeForShore` on its pig and answers 0: no input word that frame.
  const { run, shores, fires, last } = bench()
  expect(run({ kind: 'shore' })).toBe(1)
  expect(shores()).toBe(1)
  expect(fires).toEqual([])
  expect(last).toEqual({ walk: 0, turn: 0, aim: 0 })
})

test('#438: a walk watching a door ends the exe frame the door scan names it', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445065..0x445070 and
  // 0x445200..0x44520B — the door scan is asked before the walk on every step.
  const named = (pig: { x: number; z: number }): boolean => pig.z >= 300
  const { run, pig, last } = bench({ doorNamed: named })
  run({
    kind: 'walkPath',
    points: [
      { x: 0, z: 0 },
      { x: 0, z: 3000 }
    ],
    radius: 0,
    step: 52,
    door: { mount: 'vehicle', id: 9 },
    frames: null
  })
  // Stopped within the one exe frame after the scan named it, far short of 3000.
  expect(pig.z).toBeGreaterThanOrEqual(300)
  expect(pig.z).toBeLessThan(300 + WALK_SPEED * FRAME_SECONDS + 1)
  expect(last.walk).toBe(0)
})

test('#635: a walk the arm calls for one exe frame is that frame of its word, then done', { tag: '@nodata' }, () => {
  // exe: ai/shot-arm.md § The heavy family's second try — the arm calls the
  // walk 0x447A50 once (0x445D28) and answers −2 on the next step
  // (0x445C8F..0x445C9A): the walk's word for one frame and no more
  // (ai/walk/turn.md: the controller is asked once a fixed step, 0x490547).
  // A leg straight ahead whose first waypoint is short of the pig, so its
  // first frame walks (on its own start the first frame takes the waypoint and
  // walks nothing, 0x444B33..0x444B6C).
  const leg = { kind: 'walkPath' as const, points: [{ x: 0, z: 600 }, { x: 0, z: 3000 }], radius: 1, step: 52, door: null }
  const once = bench()
  once.actuator.take({ ...leg, frames: 1 })
  once.tick()
  // Facing the leg, the walk walks on its first frame (0x444C22..0x444C53).
  expect(once.last.walk).toBeGreaterThan(0)
  let ticks = 1
  while (!once.actuator.idle()) {
    once.tick()
    ticks++
  }
  expect(once.actuator.outcome()).toBe('done')
  // Spent with the frame: the next exe frame lets go of the keys.
  expect(ticks).toBe(Math.ceil(FRAME_SECONDS / STEP - 1e-9))
  expect(once.last.walk).toBe(0)
  expect(once.pig.z).toBeLessThanOrEqual(WALK_SPEED * FRAME_SECONDS + 1)
  // The same leg with no count is walked to its end.
  const whole = bench()
  whole.run({ ...leg, frames: null })
  expect(whole.pig.z).toBeGreaterThan(2900)
})

test('#440: a keys order holds the arm’s word for one exe frame', { tag: '@nodata' }, () => {
  // exe: ai/jetpack-arm.md — the jetpack's arm answers the frame's input word
  // once an exe frame, FORWARD, BACK, a turn bit or none (0x446AA6, 0x446B43).
  const b = bench()
  b.actuator.take({ kind: 'keys', walk: 1, turn: 1 })
  b.tick()
  expect(b.last).toMatchObject({ walk: 1, turn: 1 })
  let ticks = 1
  while (!b.actuator.idle()) {
    b.tick()
    ticks++
  }
  expect(b.actuator.outcome()).toBe('done')
  expect(ticks).toBe(Math.ceil(FRAME_SECONDS / STEP - 1e-9))
  // No input is a frame of still keys.
  b.actuator.take({ kind: 'keys', walk: 0, turn: 0 })
  b.tick()
  expect(b.last).toMatchObject({ walk: 0, turn: 0 })
})
