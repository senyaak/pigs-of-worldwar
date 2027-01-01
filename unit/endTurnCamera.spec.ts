// PHASE 002 (domain) — WHERE THE CAMERA GOES WHEN THE PLAYED PIG IS HIT, OR ITS DEATH
// ENDS THE TURN (#1614; lib/game/battle/endTurnCamera.ts). Headless engines on flat
// ground, one with a pond; no installation. What is asserted is what the snapshot tells
// the screen.
//
// `Game::EndTurn` (0x494430) asks whether the camera is on the pig being played
// (0x494434..0x494459), sends it to mode 2 then (0x49445E), and puts the weapon away
// (0x494466): `turns/run-out-camera.md`, `damage/hit-cancels-attack.md` § The turn.

import { test, expect } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { HandRow } from '../src/lib/game/handRow'
import { hurtPig, isDead } from '../src/lib/game/health'
import type { TargetPose } from '../src/lib/game/homingAim'
import { noShoreDeath } from '../src/lib/game/noShore'
import { SKILL } from '../src/lib/game/skills'
import { crushWedged } from '../src/lib/game/crush'
import { POND, blowApart, field } from './sargeField'
import type { Field } from './sargeField'
import { camera, press, shotBattle } from './shotBattle'
import type { ShotBattle } from './shotBattle'

/** Where the screen's camera is told to stand, near ABLE's corner: x and z the
 * ground, y height up; 4096ths. Anywhere the engine could not have worked out. */
const LENS: TargetPose = { camera: { x: -7044, y: 1111, z: -7444 }, yaw: 800, pitch: 4000 }

const MINE = 35

const told = (on: Field, kind: BattleEvent['kind']): number => on.heard.filter((event) => event.kind === kind).length

/** ABLE's turn with `skill` out, the screen's camera told to stand at the lens. */
const turn = (skill: number | null = null, pond = false): { on: Field; able: Pig } => {
  const on = field(1, 1, { pond })
  const [able] = on.ours
  if (skill !== null) {
    able.carrying.push({ skill, amount: 2 })
    able.holding = skill
    on.engine.update(STEP_SECONDS)
    on.until('the weapon drawn', () => on.engine.battle.view().mayAct)
  }
  on.engine.battle.setLens(LENS)
  on.heard.length = 0
  return { on, able }
}

/** A weapon's blow of 10 points on `pig`, as every weapon deals one, and the throw. */
const blow = (on: Field, pig: Pig, amount = 10): void => {
  hurtPig(pig, amount, false, on.bus.emit)
  on.bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
}

/** The follow camera just up, standing where the screen's camera stood. */
const followed = (on: Field): void => {
  expect(on.engine.snapshot().blast?.camera).toEqual(LENS.camera)
  expect(told(on, 'cameraReset'), 'no cut').toBe(0)
}

/** The view cut to behind the pig, on mode 4's blade row, and nobody else's. */
const cutBehind = (on: Field): void => {
  const { blast, aftermath, handRow, target } = on.engine.snapshot()
  expect({ blast, aftermath, target }).toEqual({ blast: null, aftermath: null, target: null })
  expect(handRow).toBe(HandRow.Blade)
  expect(told(on, 'cameraReset')).toBe(1)
}

test('R1 WHEN the played pig is hit with empty hands THEN the follow camera takes it from where the view stands, and turns with it', { tag: '@nodata' }, () => {
  const { on, able } = turn()
  blow(on, able)
  // exe: 0x467C6B, 0x49445E — at once, and with no cut.
  followed(on)
  on.engine.battle.fling(able, { vx: 1500, vy: -3000, vz: 0 })
  const start = on.engine.snapshot().blast?.yaw ?? 0
  const { x } = able.position
  for (let step = 0; step < 25; step++) on.engine.update(STEP_SECONDS)
  expect(able.position.x).toBeGreaterThan(x + 500)
  const pose = on.engine.snapshot().blast
  // exe: 0x4A1538 — nothing within 7000 of it moves the camera.
  expect(pose?.camera).toEqual(LENS.camera)
  // exe: 0x4A17DB — a sixth of what is left a frame, so on a pig still flying it is a
  // few frames behind.
  const { camera } = LENS
  const bearing = (Math.atan2(able.position.z - camera.z, able.position.x - camera.x) * 4096) / (2 * Math.PI)
  const left = Math.abs((pose?.yaw ?? 0) - bearing)
  expect(left).toBeLessThan(100)
  expect(Math.abs(start - bearing)).toBeGreaterThan(3 * left)
  blow(on, able, 1)
  // exe: 0x49F753 — a second end of the turn asks for the mode that is up.
  expect(on.engine.snapshot().blast).toEqual(pose)
  on.until('the other side on turn', () => on.game.currentPlayer === on.game.players[1])
  expect(on.engine.snapshot().blast).toBeNull()
})

for (const [name, skill] of [
  ['7 RIFLE', SKILL.RIFLE],
  ['19 GRENADE', SKILL.GRENADE]
] as const) {
  test(`R2 WHEN it is hit with ${name} in hand THEN the view cuts to behind it and stays there`, { tag: '@nodata' }, () => {
    const { on, able } = turn(skill)
    on.engine.battle.setSighting(true)
    for (let step = 0; step < 10; step++) on.engine.update(STEP_SECONDS)
    blow(on, able)
    // exe: 0x494466, 0x493D38.
    cutBehind(on)
    expect(on.engine.snapshot().scoped).toBe(false)
    // …and the place a blast left is not gone to: nothing in the wait moves mode 4.
    on.bus.emit({ kind: 'blasted', at: { x: 0, y: 0, z: 0 }, radius: 800 } as BattleEvent)
    on.until('the turn over', () => {
      const { blast, aftermath, visited } = on.engine.snapshot()
      if (on.game.currentPlayer === on.game.players[1]) return true
      if (visited === null) expect({ blast, aftermath }).toEqual({ blast: null, aftermath: null })
      return false
    })
  })
}

test('R2 WHEN its gauge is filling THEN the weapon is put away all the same', { tag: '@nodata' }, () => {
  const { on, able } = turn(SKILL.GRENADE)
  on.engine.battle.setFiring(true, true)
  for (let step = 0; step < 5; step++) on.engine.update(STEP_SECONDS)
  expect(on.engine.battle.situation().charging).toBe(true)
  blow(on, able)
  // exe: 0x493D18 — the press flag goes up with the shot, not with the gauge.
  cutBehind(on)
})

test('R2 WHEN its shot is in the fuse THEN no weapon is put away and the follow camera takes it', { tag: '@nodata' }, () => {
  const { on, able } = turn(SKILL.RIFLE)
  on.engine.battle.setFiring(true, true)
  on.engine.update(STEP_SECONDS)
  expect(on.engine.battle.view().firing?.phase).toBe('fuse')
  blow(on, able)
  // exe: 0x493D18, 0x4944F0 — the flag is up until the shot's own put-away.
  followed(on)
})

/** A mine laid with `left` seconds on the clock, and the pig handed back with the next
 * one in its hand. */
const mineLeft = (left: number): { on: Field; able: Pig } => {
  const { on, able } = turn(MINE)
  on.game.hurryTurn(left)
  on.engine.battle.setFiring(true, true)
  on.engine.update(STEP_SECONDS)
  on.engine.battle.setFiring(false, false)
  on.until('handed back', () => !on.engine.battle.situation().locked)
  expect(able.holding).toBe(MINE)
  on.heard.length = 0
  return { on, able }
}

test('R2 WHEN the turn\'s first mine has left the next in its hand THEN that one is put away, and the view cuts', { tag: '@nodata' }, () => {
  const { on, able } = mineLeft(30)
  on.until('the press view down', () => !on.engine.battle.view().pressing)
  blow(on, able)
  // exe: 0x4947DD, 0x493D18, `turns/mine-four-seconds.md` — the press is over.
  cutBehind(on)
})

test('R2 WHEN that first mine was a late one THEN its press is still up and the follow camera takes the pig', { tag: '@nodata' }, () => {
  const { on, able } = mineLeft(3)
  // Off its feet it cannot lay the next one yet (0x467A28).
  on.engine.battle.fling(able, { vx: 0, vy: -3000, vz: 0 })
  on.until('the press view down', () => !on.engine.battle.view().pressing)
  expect(able.holding).toBe(MINE)
  blow(on, able)
  // exe: 0x493B57, 0x493D20 — the press flag is still up.
  followed(on)
})

/** The played pig's own shell of `skill` in the air, fired as a player fires it, and the
 * camera on it. */
const ridden = (skill: number): ShotBattle => {
  const one = shotBattle()
  press(one, skill)
  one.until('the camera on it', () => camera(one) !== 'the turn')
  one.step(3)
  one.heard.length = 0
  return one
}

for (const [name, skill] of [
  ['its own shell', SKILL.GRENADE],
  ['its own missile', SKILL.GUIDED_MISSILE]
] as const) {
  test(`R3 WHEN the camera is on ${name}, or on what it left, THEN a hit does not move the view`, { tag: '@nodata' }, () => {
    const one = ridden(skill)
    const before = camera(one)
    const hit = (): void => {
      hurtPig(one.shooter, 10, false, one.engine.battle.announce)
      one.engine.battle.announce({ kind: 'damaged', at: { ...one.shooter.position }, amount: 10, pig: one.shooter.id, blow: true })
    }
    hit()
    // exe: 0x494434..0x494459 — the camera's subject is not the pig.
    expect(camera(one)).toBe(before)
    expect(one.now().blast).toBeNull()
    one.until('the burst', () => one.now().blast !== null)
    const held = one.now().blast
    hit()
    expect(one.now().blast).toEqual(held)
    expect(one.heard.filter(({ kind }) => kind === 'cameraReset'), 'no cut').toEqual([])
  })
}

test('R3, R4 WHEN it dies with the camera on its own shell THEN the view stays on the shell', { tag: '@nodata' }, () => {
  for (const die of [
    ({ shooter, bus }: ShotBattle): void => crushWedged(shooter, { wedgedFrames: 251, wedgeCarry: 0 }, bus.emit),
    ({ shooter, bus }: ShotBattle): void => blowApart({ bus }, shooter)
  ]) {
    const one = ridden(SKILL.GRENADE)
    const before = camera(one)
    die(one)
    expect(isDead(one.shooter)).toBe(true)
    // exe: 0x494434..0x494459, 0x468AD4 — the death's own call asks for mode 2 too.
    expect(camera(one)).toBe(before)
    expect(one.now().blast).toBeNull()
    expect(one.heard.filter(({ kind }) => kind === 'cameraReset'), 'no cut').toEqual([])
  }
})

/** The deaths that end the turn, each on ABLE. */
const DEATHS: readonly [string, boolean, (on: Field, able: Pig) => void][] = [
  // exe: 0x467D4F — the water's bite.
  [
    'drowns',
    true,
    (on, able) => {
      able.health = 1 / 128
      able.position = { ...POND }
      on.engine.battle.warp(POND.x, POND.z, 0)
      on.engine.battle.setLens(LENS)
      on.heard.length = 0
      on.until('the water taking it', () => isDead(able))
    }
  ],
  // exe: 0x47320F.
  ['dies for want of a shore', true, (on, able) => on.bus.emit(noShoreDeath(on.engine.query, able))],
  // exe: 0x46D7BB.
  ['is crushed in a wall', false, (on, able) => crushWedged(able, { wedgedFrames: 251, wedgeCarry: 0 }, on.bus.emit)],
  // exe: 0x46D039 — put back at its own cell, and dead there.
  [
    'goes past the map\'s edge',
    false,
    (on, able) => {
      able.position = { x: -16000, y: 0, z: able.position.z }
      on.until('the edge taking it', () => isDead(able))
    }
  ],
  // exe: 0x467CC5 — and by then the blow has ended the turn once.
  ['is blown apart', false, (on, able) => blowApart(on, able)]
]

for (const [name, pond, die] of DEATHS) {
  test(`R4 WHEN it ${name} with empty hands THEN the follow camera has it`, { tag: '@nodata' }, () => {
    const { on, able } = turn(null, pond)
    die(on, able)
    followed(on)
    on.until('the other side on turn', () => on.game.currentPlayer === on.game.players[1])
  })
}

test('R4 WHEN it is crushed with a weapon in hand THEN the view cuts to behind it', { tag: '@nodata' }, () => {
  const { on, able } = turn(SKILL.RIFLE)
  crushWedged(able, { wedgedFrames: 251, wedgeCarry: 0 }, on.bus.emit)
  // exe: 0x46D7BB, 0x494466.
  cutBehind(on)
})

test('R4 WHEN it is blown apart with a weapon in hand THEN the second end of the turn has the follow camera take it', { tag: '@nodata' }, () => {
  const { on, able } = turn(SKILL.RIFLE)
  blowApart(on, able)
  // exe: 0x467C6B then 0x467CC5 — the weapon is away already, so 0x49445E stands.
  expect(told(on, 'cameraReset')).toBe(1)
  expect(on.engine.snapshot().blast?.camera).toEqual(LENS.camera)
})

test('UNCHANGED WHEN a pig not on turn is hit THEN the view stays as it is', { tag: '@nodata' }, () => {
  const { on } = turn(SKILL.RIFLE)
  blow(on, on.theirs[0])
  expect(on.engine.snapshot().blast).toBeNull()
  expect(told(on, 'cameraReset')).toBe(0)
})
