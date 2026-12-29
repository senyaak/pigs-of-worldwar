// PHASE 002 (domain) — a shot spares its shooter for ten steps or until its first
// touch, and hits it after that like any pig (#739). The shooter, or the mount whose
// own gun it was, is out of the world for that long: for every round and every blast.
//
// Read in `weapons/projectile-contacts.md` § Meeting its own shooter (the disasm
// repo): the count and the bit the fire arms write (0x47A241..0x47B796), 0x476CE0,
// which takes the bit back down, and its four callers.
// lib/game/launchHold.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { barrelBearing, barrelOf, barrelTip } from '../src/lib/game/barrel'
import type { Mounted } from '../src/lib/game/barrel'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import type { Lobbed } from '../src/lib/game/grenade'
import { SHOCKWAVE_HOLD, createLaunchHolds } from '../src/lib/game/launchHold'
import type { LaunchHolds } from '../src/lib/game/launchHold'
import { mountCentre } from '../src/lib/game/mountCentre'
import type { Building } from '../src/lib/game/indoors'
import { provingGroundObjects } from '../src/lib/game/provingGround'
import type { Shot } from '../src/lib/game/projectile'
import { SKILL } from '../src/lib/game/skills'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'
import { restMine } from './mineWorld'

const PISTOL = 6
const RIFLE_BURST = 8
const SHOTGUN = 12
const FLAME_THROWER = 14
const ROCKET = 15
const HOMING = 34
/** 4096ths of a turn: straight up. */
const UP = 0x400
/** Ten of the exe's frames (0x47A241 writes 0x0A), in the engine's own shorter steps:
 * 24 of them, to the last. */
const HELD = Math.round((10 * FRAME_SECONDS) / STEP_SECONDS)
/** …and one frame, rounded up to a whole step. */
const FRAME = Math.ceil(FRAME_SECONDS / STEP_SECONDS)

interface Battle {
  engine: Engine
  shooter: Pig
  /** Another side's pig, 500 along +z: inside the blasts below, clear of the rounds. */
  other: Pig
  heard: BattleEvent[]
  step(count?: number): void
  /** A burst's sweep, as the engine hears one. */
  sweep(at: { x: number; y: number; z: number }, radius: number): void
  /** What each damage to this pig came to. */
  hurt(pig: Pig): number[]
}

/** Two pigs on flat ground at 0, the shooter's hand in the middle of its own body. */
function battle(objects: MapObject[] = []): Battle {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['a'] }, { name: 'B', pigNames: ['b'] }],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 0, z: 500, heading: 0 }
    ]
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects,
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query: terrain(() => 0),
    pose: { boneToWorld: ({ position: { x, y, z } }) => ({ x, y: y - 160, z }) }
  })
  const shooter = game.players[0].pigs[0]
  const other = game.players[1].pigs[0]
  // Health enough that nothing below is anybody's death.
  shooter.health = 900
  other.health = 900
  // Their origins over the ground, as a clip's stance puts them: a blast's sight lines
  // run to a body's origin, and one on the ground is hidden by it.
  for (const pig of [shooter, other]) pig.body = { footOffset: 160 }
  return {
    engine,
    shooter,
    other,
    heard,
    step(count = 1) {
      for (let i = 0; i < count; i++) engine.update(STEP_SECONDS)
    },
    sweep: (at, radius) => bus.emit({ kind: 'blasted', at, effect: 0x54, radius, force: 0 }),
    hurt: (pig) => heard.flatMap((event) => (event.kind === 'damaged' && event.pig === pig.id ? [event.amount] : []))
  }
}

/** The shooter lets one of `skill` go, straight up. */
const letFly = ({ engine, shooter }: Battle, skill: number): void => {
  shooter.holding = skill
  const gone =
    skill === SKILL.GRENADE
      ? engine.grenades.throwOne(shooter, UP, GAUGE_FULL)
      : skill === SKILL.GUIDED_MISSILE
        ? engine.guided.launch(shooter, UP)
        : engine.shots.fire(shooter, UP)
  expect(gone, `skill ${skill}`).toBe(true)
}

/** Nobody's rocket, put in the ground: it goes off in the coming step. */
const blastAt = ({ engine }: Battle, x: number, z: number): void => {
  engine.shots.release(ROCKET, FAR, 0, 0, undefined)
  const rocket = engine.shots.live().find(({ skill, x: at }) => skill === ROCKET && at === FAR.x)
  if (rocket === undefined) throw new Error('no rocket')
  put(rocket, { x, y: 5, z })
}

/** Put a round in the middle of a pig, going nowhere. */
const put = (shot: Shot | Lobbed, at: { x: number; y: number; z: number }): void => {
  Object.assign(shot, at, { vx: 0, vy: 0, vz: 0 })
}

/** Put a round before a body and send it to the body's `middle` in the coming step: it
 * goes in by a face, which is met at once. One put inside would be met only where its
 * frame ends (exe: weapons/fire/muzzle-in-box.md, 0x41688B). */
const sendInto = (shot: Shot, middle: { x: number; y: number; z: number }, reach = PIG_REACH): void => {
  Object.assign(shot, middle, { x: middle.x - reach, vx: reach / STEP_SECONDS, vy: 0, vz: 0 })
}
/** Clear of a pig's box, 80 to a side. */
const PIG_REACH = 100
const MIDDLE = { x: 0, y: -160, z: 0 }
const FAR = { x: 6000, y: -6000, z: 6000 }

// ── R3 ──────────────────────────────────────────────────────────────────────

test('#739 R3 WHEN a round fired straight up comes down on its shooter THEN it hits it for all it has, and knocks it', { tag: '@nodata' }, () => {
  const one = battle()
  letFly(one, SKILL.RIFLE)
  for (let i = 0; i < 1500 && one.engine.shots.busy(); i++) one.step()
  // exe: weapons/projectile-contacts.md § Meeting its own shooter — no test of the
  // owner on the way to 0x478710, so the rifle's row whole: 2560 (0x4C1EF8 + 0x0C),
  // twenty points.
  expect(one.hurt(one.shooter)).toEqual([20])
  expect(one.heard.filter((event) => event.kind === 'shotLanded')).toEqual([expect.objectContaining({ hit: 'flesh' })])
  // exe: 0x478AA1 — thrown by the knock, along the line the round was sent on: up.
  expect(one.engine.battle.motion(one.shooter).vy).toBeLessThan(0)
})

// ── R1 ──────────────────────────────────────────────────────────────────────

test('#739 R1 WHEN a pig fires THEN ten frames pass it and the eleventh does not', { tag: '@nodata' }, () => {
  for (let step = 1; step <= HELD + FRAME; step++) {
    const one = battle()
    letFly(one, PISTOL)
    const [shot] = one.engine.shots.live()
    put(shot, FAR)
    one.step(step - 1)
    sendInto(shot, MIDDLE)
    one.step()
    // exe: 0x47A241 writes ten after the step's updates, 0x46D17F..0x46D19A counts
    // one down after each step's physics (0x4A8945, then 0x4A8982).
    expect(one.hurt(one.shooter).length, `step ${step}`).toBe(step > HELD ? 1 : 0)
  }
})

test('#739 R1 WHEN the shot touches something first THEN its shooter is back from the next step', { tag: '@nodata' }, () => {
  const touches: [string, (shot: Shot) => void][] = [
    // exe: 0x437869..0x43787D the ground, 0x43828C..0x4382A0 an object.
    ['the ground', (shot) => put(shot, { x: 3000, y: 5, z: 0 })],
    ['a pig', (shot) => sendInto(shot, { x: 0, y: -160, z: 500 })]
  ]
  for (const [what, touch] of touches) {
    const one = battle()
    letFly(one, PISTOL)
    touch(one.engine.shots.live()[0])
    one.step()
    expect(one.engine.shots.live(), what).toHaveLength(0)
    expect(one.hurt(one.shooter), what).toEqual([])
    one.engine.shots.release(PISTOL, { ...MIDDLE, x: -PIG_REACH }, Math.PI / 2, 0, one.other.id)
    one.step()
    expect(one.hurt(one.shooter), what).toHaveLength(1)
  }
})

test('#739 R1 WHEN the hold runs THEN no other round meets the shooter either', { tag: '@nodata' }, () => {
  for (const [before, met] of [
    [HELD - 1, false],
    [HELD, true]
  ] as const) {
    const one = battle()
    letFly(one, PISTOL)
    one.step(before)
    // Through the body and out of it in one step: 300 a frame.
    one.engine.shots.release(PISTOL, { x: -150, y: -160, z: 0 }, Math.PI / 2, 0, one.other.id)
    one.step()
    // exe: 0x416867, 0x4171A8 — a body with bit 0 up is no candidate of the step's
    // pairing, whoever fired.
    expect(one.hurt(one.shooter).length, `after ${before}`).toBe(met ? 1 : 0)
  }
})

for (const [name, skill] of [
  ['a PISTOL', PISTOL],
  ['a GRENADE (R4, the thrower of a lob)', SKILL.GRENADE],
  ['a GUIDED MISSILE', SKILL.GUIDED_MISSILE]
] as const) {
  test(`#739 R1 WHEN a blast goes off beside a pig that has just let go ${name} THEN it misses that pig until the hold is out`, { tag: '@nodata' }, () => {
    for (const [before, met] of [
      [0, false],
      [HELD - 2, false],
      // exe: the tenth frame's update counts to 0 and puts the body back
      // (0x46D19A) before the new effect at the list's end sweeps (0x48A579).
      [HELD - 1, true]
    ] as const) {
      const one = battle()
      letFly(one, skill)
      one.step(before)
      blastAt(one, 300, 250)
      one.step()
      expect(one.hurt(one.other).length, `${before}: the blast went off`).toBe(1)
      // exe: 0x406A3F — the sweep's candidates leave a body with bit 0 up out.
      expect(one.hurt(one.shooter).length, `after ${before}`).toBe(met ? 1 : 0)
      // …and it is not thrown (0x40A364 is reached by a candidate alone).
      if (!met) expect(one.shooter.position).toMatchObject({ x: 0, z: 0 })
    }
  })
}

test('#739 R1 WHEN a mine goes off at a pig that has just fired THEN it misses it', { tag: '@nodata' }, () => {
  for (const fired of [true, false]) {
    const one = battle()
    if (fired) letFly(one, PISTOL)
    one.engine.mines.setOff(restMine(one.engine.mines, { x: 200, y: 0, z: 200 }, { age: 100 }))
    // exe: 0x406A3F, whatever made the blast.
    expect(one.hurt(one.other)).toHaveLength(1)
    expect(one.hurt(one.shooter)).toHaveLength(fired ? 0 : 1)
  }
})

test('#739 R1 WHEN a rocket goes off at its shooter’s feet THEN its own touch has put the shooter back for the blast', { tag: '@nodata' }, () => {
  const one = battle()
  letFly(one, ROCKET)
  put(one.engine.shots.live()[0], { x: 300, y: 5, z: 0 })
  one.step()
  expect(one.heard.filter((event) => event.kind === 'blasted')).toHaveLength(1)
  // exe: 0x43787D in the pump (0x4A8955), ahead of the destructor's effect and its
  // sweep in the walk after it (0x4A8982, 0x48A579).
  expect(one.hurt(one.shooter)).toHaveLength(1)
})

/** What the shooter lets go below, and how. */
interface Flyer {
  /** Which one it is, among its kind. */
  id: number
  /** Frames flown, by the count this kind keeps itself. */
  frames: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

/** The newest thing in the air, on its own clock: a round counts its age in frames, a
 * lob in seconds, a missile by its own counter. */
function flyerOf({ engine }: Battle): Flyer | null {
  const round = engine.shots.live()[engine.shots.live().length - 1]
  if (round !== undefined) return { ...round, frames: round.age }
  const lob = engine.grenades.all()[0]
  if (lob !== undefined) return { ...lob, frames: lob.age / FRAME_SECONDS }
  const a = engine.guided.state().missile
  if (a !== null) return { ...a, id: 0, frames: a.timer, vx: a.vx / FRAME_SECONDS, vy: a.vy / FRAME_SECONDS, vz: a.vz / FRAME_SECONDS }
  const b = engine.homing.state().missile
  if (b !== null) return { ...b, id: 0, frames: b.age, vx: b.vx / FRAME_SECONDS, vy: b.vy / FRAME_SECONDS, vz: b.vz / FRAME_SECONDS }
  return null
}

/** Let `skill` go with the shooter carried along in its way, and say on which of the
 * flyer's OWN frames the two first meet. */
function firstMeeting(skill: number): number {
  const one = battle()
  one.shooter.holding = skill
  // A burst's flame goes along the level sights, and its ball of 64 would brush the other
  // pig 500 off (0x4322AE).
  one.other.position = { x: 3000, y: 0, z: 3000 }
  const gone =
    skill === SKILL.GUIDED_MISSILE
      ? one.engine.guided.launch(one.shooter, UP)
      : skill === HOMING
        ? one.engine.homing.fire(one.shooter, UP, GAUGE_FULL, { x: 0, y: -20000, z: 0 })
        : one.engine.shots.fire(one.shooter, UP) || one.engine.grenades.throwOne(one.shooter, UP, GAUGE_FULL)
  expect(gone, `skill ${skill}`).toBe(true)
  for (let step = 0; step < 400; step++) {
    const was = flyerOf(one)
    if (was === null) {
      one.step()
      continue
    }
    // Its feet a quarter of a frame up the way: none is so far under them that it does
    // not come into the body on the step its frame's move is made.
    const ahead = FRAME_SECONDS / 4
    one.shooter.position = { x: was.x + was.vx * ahead, y: was.y + was.vy * ahead, z: was.z + was.vz * ahead }
    one.step()
    const now = flyerOf(one)
    const frame = Math.floor(was.frames + 1e-6) + 1
    // It has gone off on the body, or ended there; a burst's next round is not that.
    const rounds = one.engine.shots.live()
    if (now === null || (now.id !== was.id && !rounds.some(({ id }) => id === was.id))) return frame
  }
  throw new Error(`skill ${skill}: they never met`)
}

/** …the same of a lob on its fuse, which bounces off a pig on its feet (0x414010): it is
 * brought up to the shooter's side afresh at every step, 20 a frame, 3 short of it. */
function firstBounce(skill: number): number {
  const one = battle()
  one.shooter.holding = skill
  expect(one.engine.grenades.throwOne(one.shooter, UP, GAUGE_FULL)).toBe(true)
  const [lob] = one.engine.grenades.all()
  for (let step = 0; step < 100; step++) {
    Object.assign(lob, { x: 0, y: -160, z: -(80 + 64 + 3), vx: 0, vy: 0, vz: 20 / FRAME_SECONDS })
    const frame = Math.floor(lob.age / FRAME_SECONDS + 1e-6) + 1
    one.step()
    if (lob.vz < 0) return frame
  }
  throw new Error(`skill ${skill}: they never met`)
}

for (const [name, skill] of [
  ['6 PISTOL', PISTOL],
  ['7 RIFLE', SKILL.RIFLE],
  ['the last round of 8 RIFLE BURST', RIFLE_BURST],
  ['12 SHOTGUN', SHOTGUN],
  ['the last flame of 14 FLAME THROWER', 14],
  ['15 ROCKET', ROCKET],
  ['16 GUIDED MISSILE', SKILL.GUIDED_MISSILE],
  ['17 MEDIC DART', SKILL.MEDIC_DART],
  ['19 GRENADE', SKILL.GRENADE],
  ['28 MORTAR', 28],
  ['29 BAZOOKA', SKILL.BAZOOKA],
  ['31 AIRBURST', 31],
  ['33 MEDICINE BALL', SKILL.MEDICINE_BALL],
  ['34 HOMING MISSILE', HOMING]
] as const) {
  test(`#739 R1 WHEN ${name} has its shooter in its way THEN its own tenth frame passes it and the eleventh meets it`, { tag: '@nodata' }, () => {
    // exe: 0x46D17F..0x46D19A — ten steps of the physics are out by the count of ten.
    const bounces = skill === SKILL.GRENADE || skill === SKILL.MEDICINE_BALL
    expect(bounces ? firstBounce(skill) : firstMeeting(skill)).toBe(11)
  })
}

// …let go for as many steps as its burst's 2048 still reaches down to the firer.
for (const [name, skill, last] of [
  ['16 GUIDED MISSILE', SKILL.GUIDED_MISSILE, 14],
  ['34 HOMING MISSILE', HOMING, 10]
] as const) {
  test(`#739 R4 WHEN a blast sets the ${name} off inside the hold THEN its burst, a frame later, reaches its firer`, { tag: '@nodata' }, () => {
    for (let before = 3; before <= last; before++) {
      const one = battle()
      one.shooter.holding = skill
      const gone =
        skill === HOMING
          ? one.engine.homing.fire(one.shooter, UP, GAUGE_FULL, { x: 0, y: -20000, z: 0 })
          : one.engine.guided.launch(one.shooter, UP)
      expect(gone).toBe(true)
      one.step(before)
      const missile = flyerOf(one)
      if (missile === null) throw new Error('no missile')
      // Somebody's burst beside it, wide enough for the frame it may yet fly first; what
      // it does to the pigs is not asked.
      one.sweep({ x: missile.x + 100, y: missile.y, z: missile.z }, 600)
      one.step(1 + FRAME)
      expect(flyerOf(one), `${before}: it went off`).toBeNull()
      // exe: 0x40A3F1 files the contact, and the next step's pump ends the hold
      // (0x4A8955 → 0x43828C) ahead of the burst the same step's update makes.
      expect(one.hurt(one.shooter).length, `after ${before}`).toBe(1)
    }
  })
}

// ── R2 ──────────────────────────────────────────────────────────────────────

test('#739 R2 WHEN a burst fires THEN each round renews the window', { tag: '@nodata' }, () => {
  /** Whether a round in the shooter on the `step`th step of a burst hits it. */
  const hits = (step: number): boolean => {
    const one = battle()
    letFly(one, RIFLE_BURST)
    for (let i = 1; i < step; i++) {
      one.step()
      for (const shot of one.engine.shots.live()) put(shot, FAR)
    }
    one.engine.shots.release(PISTOL, { ...MIDDLE, x: -PIG_REACH }, Math.PI / 2, 0, one.other.id)
    one.step()
    return one.hurt(one.shooter).length > 0
  }
  // exe: weapons/fire/burst.md — 8's three rounds leave on frames 0, 10 and 20, each
  // through its own arm's write (0x47A3F1), so the last write is frame 20's.
  for (const step of [HELD, HELD + 2, 2 * HELD + 2, 3 * HELD - 1]) expect(hits(step), `step ${step}`).toBe(false)
  expect(hits(3 * HELD + 1)).toBe(true)
})

test('#1583 WHEN a burst’s round hits as the next one leaves THEN the next one does not burn its own shooter', { tag: '@nodata' }, () => {
  // exe: weapons/projectile-contacts.md § When the shooter is back — every round's arm
  // raises the bit again, and the round's first sweep (0x4A8945) comes before the pump
  // hands over that step's touches (0x4A8955). Fired across the world's axes, a flame
  // is 105 along each a frame on, where its 64 still touches the shooter's 80.
  for (let off = 440; off <= 780; off += 10) {
    const one = battle()
    one.shooter.heading = Math.PI / 4
    one.other.position = { ...one.other.position, x: off, z: off }
    one.shooter.holding = FLAME_THROWER
    expect(one.engine.shots.fire(one.shooter, 0)).toBe(true)
    one.step(5 * HELD)
    expect(one.hurt(one.other).length, `a pig at ${off}`).toBeGreaterThan(0)
    expect(one.hurt(one.shooter), `with a pig at ${off}`).toEqual([])
  }
})

test('#739 R2 WHEN a shotgun fires THEN one window covers its ten pellets, and the last one’s touch alone ends it', { tag: '@nodata' }, () => {
  const LAST = 9
  for (const [grounded, met] of [
    [[0, 1, 2, 3, 4, 5, 6, 7], false],
    [[LAST], true]
  ] as const) {
    const one = battle()
    letFly(one, SHOTGUN)
    const pellets = [...one.engine.shots.live()]
    expect(pellets).toHaveLength(10)
    for (const [i, pellet] of pellets.entries()) put(pellet, (grounded as readonly number[]).includes(i) ? { x: 3000, y: 5, z: 0 } : FAR)
    // Past the pellet's own first frame, which its shooter is out for whatever has touched.
    one.step(FRAME)
    const eighth = pellets[8]
    sendInto(eighth, MIDDLE)
    one.step()
    // exe: weapons/fire/shotgun.md, 0x47A87B — nine are built with no owner, and
    // 0x43828C / 0x437869 test the owner before they call 0x476CE0.
    expect(one.hurt(one.shooter).length > 0, `grounded ${grounded}`).toBe(met)
  }
  // …and with none of them down, for ten steps like any shot's (0x47A77D).
  const one = battle()
  letFly(one, SHOTGUN)
  const [first, ...rest] = [...one.engine.shots.live()]
  for (const pellet of [first, ...rest]) put(pellet, FAR)
  one.step(HELD - 1)
  sendInto(first, MIDDLE)
  one.step()
  expect(one.hurt(one.shooter)).toEqual([])
  sendInto(first, MIDDLE)
  one.step()
  expect(one.hurt(one.shooter)).toHaveLength(1)
})

// ── R4 ──────────────────────────────────────────────────────────────────────

/** A lone mount's record out of the proving ground, and the battle round it. */
function mounted(name: 'BIG_GUN' | 'TANK' | 'PILLBOX'): { one: Battle; seat: Building; gun: Mounted } {
  const placed = provingGroundObjects().find((object) => object.name === name)
  if (placed === undefined) throw new Error(`no ${name}`)
  // Brought down to this ground: the BIG_GUN's there is a hill.
  const fields = Int16Array.from(placed.fields)
  // …and at the health its row gives it (field 12, 0x4A6179..0x4A61AA).
  fields[12] = 0xff
  const record = { ...placed, y: placed.box.y / 2, fields }
  const one = battle([record])
  const seat = one.engine.indoors.all().find(({ id }) => id === record.id)
  if (seat === undefined) throw new Error(`${name} is no mount`)
  const hangs = barrelOf(seat.mount, seat.kind)
  if (hangs === null) throw new Error(`${name} has no barrel`)
  const lean = { pitch: 0, roll: 0 }
  const from = barrelTip(mountCentre(seat), seat.box.turn, hangs, UP, lean)
  return { one, seat, gun: { from, ...barrelBearing(seat.mount, seat.box, UP, lean), carrier: seat.id } }
}

for (const [name, skill] of [
  ['BIG_GUN', 39],
  ['TANK', SKILL.TANK_BAZOOKA]
] as const) {
  test(`#739 R4 WHEN a ${name}'s own gun has fired THEN no blast reaches it and no round stops in it until the hold is out`, { tag: '@nodata' }, () => {
    for (const [before, met] of [
      [0, false],
      // The round's step and then the blast's, the hold's last but one.
      [HELD - 3, false],
      [HELD, true]
    ] as const) {
      const { one, seat, gun } = mounted(name)
      const { box } = seat
      const struck = (): number =>
        one.heard.filter((event) => event.kind === 'damaged' && event.structure === true).length
      one.shooter.holding = skill
      expect(one.engine.grenades.throwOne(one.shooter, UP, GAUGE_FULL, gun)).toBe(true)
      one.step(before)
      const reach = Math.hypot(box.halfX, box.halfZ)
      const middle = (box.top + box.bottom) / 2
      one.engine.shots.release(PISTOL, { x: box.x - reach - 50, y: middle, z: box.z }, Math.PI / 2, 0, undefined)
      const [round] = one.engine.shots.live()
      // exe: 0x47B46D, 0x47B6CE — the bit goes up on the MOUNT's body; 0x4171A8 the
      // step's candidates.
      sendInto(round, { x: box.x, y: middle, z: round.z }, reach + 1)
      one.step()
      expect(one.engine.shots.live().length, `${before}: the round`).toBe(met ? 0 : 1)
      const already = struck()
      // exe: 0x406A3F the blast's.
      blastAt(one, box.x + reach + 100, box.z)
      one.step()
      expect(struck() - already > 0, `${before}: the blast`).toBe(met)
    }
  })
}

test('#739 R4 WHEN a mount’s own gun fires THEN it is the mount that is out, not the pig', { tag: '@nodata' }, () => {
  const { one, gun } = mounted('BIG_GUN')
  // Stood beside it, as nothing seats it here: what the arm raises is all this asks.
  one.shooter.holding = 39
  expect(one.engine.grenades.throwOne(one.shooter, UP, GAUGE_FULL, gun)).toBe(true)
  blastAt(one, 300, 250)
  one.step()
  // exe: 0x47B46D writes the bit on `[[pig+0x170]]`'s body, not on the pig's.
  expect(one.hurt(one.shooter)).toHaveLength(1)
})

test('#739 R4 WHEN a pig sits in a PILLBOX as it fires THEN nothing reaches it, before the hold is out or after', { tag: '@nodata' }, () => {
  const { one, seat, gun } = mounted('PILLBOX')
  const { box } = seat
  one.engine.indoors.seat(one.shooter, seat, one.engine.battle.view().loco)
  one.shooter.position = { x: box.x, y: box.bottom, z: box.z }
  one.shooter.holding = 45
  expect(one.engine.shots.fire(one.shooter, UP, gun)).toBe(true)
  const blast = (): BattleEvent[] => {
    const before = one.heard.length
    blastAt(one, box.x + Math.hypot(box.halfX, box.halfZ) + 300, box.z)
    one.step()
    return one.heard.slice(before).filter((event) => event.kind === 'damaged')
  }
  // exe: weapons/fire/burst.md — 45's rounds leave on frames 20 to 60, and the mount is
  // out from the first of them.
  while (one.engine.shots.live().length === 0) one.step()
  expect(blast()).toEqual([])
  while (one.engine.shots.bursting()) one.step()
  expect(blast()).toEqual([])
  one.step(HELD)
  // Now it reaches the pillbox, and it alone.
  expect(blast()).toEqual([expect.objectContaining({ structure: true })])
  expect(one.engine.indoors.inside(one.shooter)).toBe(seat)
  // exe: 0x46A3F4 — its own body is out for as long as it sits there; its burst
  // neither puts it back nor needs to.
  expect(one.hurt(one.shooter)).toEqual([])
})

for (const [name, skill] of [
  ['16 GUIDED MISSILE', SKILL.GUIDED_MISSILE],
  ['34 HOMING MISSILE', HOMING]
] as const) {
  test(`#739 R4 WHEN the ${name} touches the ground inside the hold THEN its burst reaches its firer`, { tag: '@nodata' }, () => {
    const one = battle()
    one.shooter.holding = skill
    const gone =
      skill === HOMING
        ? one.engine.homing.fire(one.shooter, -UP, GAUGE_FULL, { x: 0, y: 0, z: 3000 })
        : one.engine.guided.launch(one.shooter, -UP + 4096)
    expect(gone).toBe(true)
    const down = (): boolean => one.heard.some((event) => event.kind === 'blasted')
    let steps = 0
    while (!down() && steps < HELD) {
      one.step()
      steps++
    }
    expect(down()).toBe(true)
    expect(steps).toBeLessThan(HELD - FRAME)
    // exe: weapons/missiles.md — the landscape handler puts the firer back
    // (0x437869..0x43787D) ahead of the destructor's effect.
    expect(one.hurt(one.shooter)).toHaveLength(1)
  })
}

test('#739 R4 WHEN its firer sets the GUIDED MISSILE off inside the hold THEN the burst reaches it', { tag: '@nodata' }, () => {
  const one = battle()
  letFly(one, SKILL.GUIDED_MISSILE)
  one.step(2)
  expect(one.engine.guided.detonate()).toBe(true)
  // exe: weapons/missiles/hand-detonate.md, 0x435E57..0x435E6A — at once.
  expect(one.hurt(one.shooter)).toHaveLength(1)
})

test('#739 R4 WHEN a grenade is set off by hand inside the hold THEN the burst reaches its thrower', { tag: '@nodata' }, () => {
  const one = battle()
  letFly(one, SKILL.GRENADE)
  // Past its three frames of arming (0x435BB3..0x435BC0).
  one.step(5 * FRAME)
  put(one.engine.grenades.all()[0], { x: 300, y: -200, z: 0 })
  one.engine.grenades.detonateNow(one.shooter.id)
  expect(one.hurt(one.shooter)).toHaveLength(1)
})

// ── The count itself ────────────────────────────────────────────────────────

test('#739 R1 a blast that reaches the shot ends the hold with the NEXT step’s touches', { tag: '@nodata' }, () => {
  const holds = createLaunchHolds()
  const pig = { id: 3 }
  holds.raise(pig)
  holds.begin(FRAME_SECONDS)
  holds.reached(pig.id)
  // exe: 0x40A3F1's sweep files the contact, and the pump that hands it over
  // (0x4A8955) is the next step's, after its physics.
  expect([holds.passes(pig), holds.misses(pig)]).toEqual([true, true])
  holds.end()
  holds.begin(FRAME_SECONDS)
  expect([holds.passes(pig), holds.misses(pig)]).toEqual([true, false])
  holds.end()
  expect([holds.passes(pig), holds.misses(pig)]).toEqual([false, false])
})

test('#739 R1 SHOCKWAVE’s count of two passes two frames and not the third, in the engine’s own steps', { tag: '@nodata' }, () => {
  const holds = createLaunchHolds()
  const pig = { id: 3 }
  // exe: 0x47CCC8 — two. The user is back for the blasts of its second frame's update
  // (0x46D17F ahead of the sweep), and for the touches of the third frame.
  holds.raise(pig, undefined, SHOCKWAVE_HOLD)
  const inStep: [boolean, boolean][] = []
  for (let step = 1; step <= 6; step++) {
    holds.begin(STEP_SECONDS)
    inStep.push([holds.passes(pig), holds.misses(pig)])
    holds.end()
  }
  // A frame is 2.4 steps: the second ends in the fifth.
  expect(inStep).toEqual([[true, true], [true, true], [true, true], [true, true], [true, false], [false, false]])
})

test('#739 R2 nobody’s shot ends no hold, and another pig’s ends only its own', { tag: '@nodata' }, () => {
  const holds = createLaunchHolds()
  const run = (act: (one: LaunchHolds) => void): boolean => {
    holds.raise({ id: 1 })
    holds.begin(FRAME_SECONDS)
    act(holds)
    holds.end()
    return holds.passes({ id: 1 })
  }
  // exe: 0x43828C, 0x437869 — `[proj+0x80]` tested against none first.
  expect(run((one) => one.touched(undefined))).toBe(true)
  expect(run((one) => one.touched(2))).toBe(true)
  expect(run((one) => one.touched(1))).toBe(false)
})
