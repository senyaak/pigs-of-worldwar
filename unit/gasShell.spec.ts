// THE BIG_GUN's 41 GAS SHELL — its row, its stream, and its last cloud. Pure,
// no Electron.
//
// The reading is `weapons/artillery.md` § The six shells in the disasm repo:
// the shell is the gun's (its cell is unit/bigGun.spec.ts's), it streams the
// POISON canister's 0x5E clouds in flight with kind 28's numbers hard-wired
// (0x4366D6), and its destructor (0x4344F4) is one more 0x5E off its OWN row,
// 2048 of reach, with the shells' E_1000P — no 0x54 blast. The cloud's touch
// is the 0x5E arm's, `weapons/gas.md`: fifteen flat once per throw and the
// poison bit.

import { test, expect } from '@playwright/test'

import { readyAim } from '../src/lib/game/aim'
import { FIXED, fromExeFrames } from '../src/lib/game/ballistics'
import { barrelTilt, isEmplaced } from '../src/lib/game/barrel'
import type { Mounted } from '../src/lib/game/barrel'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import { GAS_OPEN_FRAMES, createGas, streamRow } from '../src/lib/game/gas'
import { GasCloud } from '../src/lib/game/gasCloud'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { catchesPig } from '../src/lib/game/blastCatch'
import { lobOf } from '../src/lib/game/grenade'
import type { Lob, Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createFreeze } from '../src/lib/game/freeze'
import { createMadness } from '../src/lib/game/madness'
import { createPoison } from '../src/lib/game/poison'
import { trailOf } from '../src/lib/game/trailMap'
import { TrailId } from '../src/lib/game/trail'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { weaponOf } from '../src/lib/game/weapons'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { UNTURNED } from '../src/lib/game/projectileBody'
import { terrain } from './fixture'
import { press } from './weapons/kit'
import { earsThat, noted } from './listening'

const SHELL = SKILL.GAS_SHELL

/** A row the spec cannot do without. */
const rowOf = (skill: number): Lob => {
  const row = lobOf(skill)
  if (row === null) throw new Error(`skill ${skill} has no row`)
  return row
}

const pigAt = (x: number, z: number, id: number): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

/** A shell in the air at the origin, `age` seconds into its flight. */
const shellAt = (age: number): Lobbed => ({
  id: 7,
  skill: SHELL,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  heading: 0,
  aim: 0,
  fuse: 0,
  age,
  sinceClick: 0,
  weightless: false,
  gravityCount: 0,
  launchHold: 0,
  spin: { x: 0, y: 0, z: 0 },
  axes: UNTURNED,
  resting: false,
  unturned: false,
  doused: false,
  sink: null,
  owner: 9
})

/** The gas and the three statuses it leaves, every event heard. */
const field = (
  pigs: Pig[]
): { gas: ReturnType<typeof createGas>; poison: ReturnType<typeof createPoison>; heard: BattleEvent[] } => {
  const heard: BattleEvent[] = []
  const hear = (event: BattleEvent): void => void heard.push(event)
  const poison = createPoison({ training: false }, hear)
  const gas = createGas(
    { pigs: () => pigs, training: false, poison, freeze: createFreeze(hear, () => 0, false), madness: createMadness(hear) },
    hear
  )
  return { gas, poison, heard }
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

/** Where the canister's cloud no longer reaches and the shell's last one still
 * does: just past the 512-cloud's rim, which is where it stops catching. */
const between = (): number => {
  const small = rowOf(SKILL.POISON_GAS).blast
  const big = rowOf(SHELL).blast
  // exe: movement/box-sphere.md, 0x404200 — a pig's 80 past the radius.
  const at = small + 80 + 100
  const from = { x: 0, y: 0, z: 0 }
  expect(catchesPig({ at: from, radius: small }, { position: { x: at, y: 0, z: 0 } })).toBe(false)
  expect(catchesPig({ at: from, radius: big }, { position: { x: at, y: 0, z: 0 } })).toBe(true)
  return at
}

/** The sounds one event asks the bank for. */
const heardOf = (event: BattleEvent): { name: string; gain: number; rate: number }[] => {
  const played: { name: string; gain: number; rate: number }[] = []
  const ears = earsThat((ask) => void played.push(noted(ask)))
  createBattleAudio(ears).listen(event)
  return played
}

test.describe('the shell itself', () => {
  test('row 4 of 0x4C2030: fifteen points over 2048, contact after two frames, and a press sets it off', { tag: '@nodata' }, () => {
    const row = rowOf(SHELL)
    // exe: weapons/artillery.md § The six shells — record 41 at 0x4D7FD0,
    // +0x10 = 0x188 = 392, kind 4; row 0x4C20D0: +0x00 speed 300, +0x04 2048,
    // +0x08 2600, +0x0C 1920 (fifteen points), +0x14 arming 2, +0x18 fuse 0,
    // +0x1C low byte 0 (contact), +0x1D 1 (hand-detonate, 0x4C20ED),
    // +0x20/+0x22 409/409.
    expect(row.id).toBe(392)
    expect(row.kind).toBe(4)
    expect(row.speed).toBe(300)
    expect(row.blast).toBe(2048)
    expect(row.force).toBe(2600)
    expect(row.damage).toBe(1920)
    expect(row.arming).toBe(2)
    expect(row.fuse).toBe(0)
    expect(row.contact).toBe(true)
    expect(row.handDetonate).toBe(true)
    expect(row.friction).toBeCloseTo(409 / FIXED, 9)
    expect(row.restitution).toBeCloseTo(409 / FIXED, 9)
    // exe: weapons/artillery.md § The six shells — its destructor 0x4344F4
    // spawns 0x5E, the poison cloud, and no 0x54.
    expect(row.gas).toBe(GasCloud.Poison)
    expect(row.effect).toBeUndefined()
  })

  test('it is the gun\'s: inert on foot, a gauge in the seat, nothing in the trotters', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm, 0x47B456 — 41 shares 39's arm,
    // which opens on `[pig+0x170]`: on foot nothing happens.
    expect(isEmplaced(SHELL)).toBe(true)
    expect(press(0, SHELL)).toBe('inert')
    // exe: record 41 at 0x4D7FD0, +0x14 = 1 — the gauge; the press starts it.
    expect(press(0, SHELL, true)).toBe('gauge')
    // exe: record 41 at 0x4D7FD0 — +0x0C model 0, +0x14 gauge 1, +0x15 aims 1,
    // +0x1C 1 (ends the turn), +0x20 attack clip −1.
    const weapon = weaponOf(SHELL)
    expect(weapon.model).toBe(0)
    expect(weapon.attackClip).toBe(-1)
    expect(weapon.power).toBe(true)
    expect(weapon.aims).toBe(true)
    expect(endsTurn(SHELL)).toBe(true)
    // exe: objects/barrels.md § What moves the angle, 0x469281 — anything but
    // 45/46 takes the barrel to 0x200; weapons/emplaced.md, 0x4401F8 — record
    // +0x15 is 1, so the barrel follows the aim.
    expect(readyAim(SHELL)).toBe(0x200)
    expect(barrelTilt(SHELL, 300)).toBe(300)
  })

  test('it lays no trail', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The six shells — the trail map at 0x436D68
    // gives kind 4 slot 16, the exit; kinds 5..9, 39's 6 among them, slot 1,
    // the rocket's 0x14.
    expect(trailOf(rowOf(SHELL).kind)).toBeNull()
    expect(trailOf(rowOf(SKILL.LONG_RANGE_SHELL).kind)).toEqual({ effect: TrailId.Rocket, behind: 0, made: false })
  })

  test('it is heard: L_ARTIL as it leaves, E_1000P as it ends', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm — the arm 39 and 41 share plays
    // Sound::Play(0x23, 100, 100) at 0x47B499, 35 L_ARTIL.
    expect(heardOf({ kind: 'fired', skill: SHELL })).toEqual([{ name: 'L_ARTIL', gain: 1, rate: 1 }])
    // exe: 0x4344F4 jumps into the shells' shared tail, Sound::Play(0x0D, 100,
    // 100) at 0x434D67..0x434D69, 13 E_1000P…
    const at = { x: 0, y: 0, z: 0 }
    expect(heardOf({ kind: 'gasPopped', at, skill: SHELL })).toEqual([{ name: 'E_1000P', gain: 1, rate: 1 }])
    // …where the canister's pop is I_BULIT1 at half volume (weapons/gas.md,
    // 0x432d83).
    expect(heardOf({ kind: 'gasPopped', at, skill: SKILL.POISON_GAS })).toEqual([
      { name: 'I_BULIT1', gain: 0.5, rate: 1 }
    ])
  })
})

test.describe("the stream is the POISON canister's", () => {
  test("the shell's clouds carry kind 28's numbers, not its own", { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The six shells and weapons/gas.md — the
    // byte map 0x436D08 sends kind 4 to 0x4366D6, which spawns 0x5E with the
    // words at 0x4C2494/98/9C, kind 28's row: radius 512, force 0, damage
    // 1920.
    const streamed = streamRow(rowOf(SHELL))
    const canister = rowOf(SKILL.POISON_GAS)
    expect(streamed).toBe(canister)
    expect({ blast: streamed.blast, force: streamed.force, damage: streamed.damage, gas: streamed.gas }).toEqual({
      blast: 512,
      force: 0,
      damage: 1920,
      gas: GasCloud.Poison
    })
    // …while the FREEZE and MADNESS arms read the projectile's own row
    // (0x436649, 0x436692).
    expect(streamRow(rowOf(24))).toBe(rowOf(24))
    expect(streamRow(rowOf(25))).toBe(rowOf(25))
  })

  test('from frame 15 a green cloud every 5th frame, reaching only as far as a canister\'s', { tag: '@nodata' }, () => {
    const near = pigAt(300, 0, 1)
    const far = pigAt(between(), 0, 2)
    const { gas, poison, heard } = field([near, far])
    const shot = shellAt(fromExeFrames(GAS_OPEN_FRAMES - 1))
    gas.stream(shot)
    // exe: weapons/artillery.md § The six shells — 0x4365AB, nothing before
    // frame 15.
    expect(heard).toHaveLength(0)
    shot.age = fromExeFrames(GAS_OPEN_FRAMES)
    gas.stream(shot)
    // exe: 0x4365C5..0x4365EC — at frame 15 BG_GAS starts on the shell, and
    // the first 0x5E goes.
    expect(count(heard, 'gasStreaming')).toBe(1)
    // exe: weapons/gas.md § The stream — the cloud's phantom is kind 28's
    // radius 512 and force 0, hard-wired (0x4366EF..0x4366FD), not the
    // shell's 2048 and 2600.
    expect(heard.filter((one) => one.kind === 'gasPuffed')).toEqual([
      { kind: 'gasPuffed', at: { x: 0, y: 0, z: 0 }, cloud: GasCloud.Poison, radius: 512, force: 0, reached: false }
    ])
    // exe: weapons/gas.md § The touch, 0x477b25 — fifteen flat and the bit,
    // inside the 512-cloud only.
    expect(near.health).toBe(75 - 15)
    expect(poison.poisoned(near)).toBe(true)
    expect(far.health).toBe(75)
    expect(poison.poisoned(far)).toBe(false)
  })
})

test.describe('the last cloud is the shell\'s own', () => {
  test('2048 of reach, fifteen flat, once per throw, and no blast', { tag: '@nodata' }, () => {
    const near = pigAt(300, 0, 1)
    const far = pigAt(between(), 0, 2)
    const { gas, poison, heard } = field([near, far])
    const shot = shellAt(fromExeFrames(GAS_OPEN_FRAMES))
    gas.stream(shot)
    expect(near.health).toBe(75 - 15)
    gas.pop(shot)
    // exe: weapons/artillery.md § The six shells — 0x4344F4 spawns 0x5E with
    // the shell's own row +0x04 (2048) and +0x0C (1920), so the pig past the
    // canister's rim is caught by it: fifteen flat and the bit (0x477b25).
    expect(far.health).toBe(75 - 15)
    expect(poison.poisoned(far)).toBe(true)
    // exe: weapons/gas.md § The touch — `[pig+0x3b1] & 8` is set by the first
    // cloud of the attack, so the stream's pig is not paid again.
    expect(near.health).toBe(75 - 15)
    expect(count(heard, 'gassed')).toBe(2)
    expect(heard.filter((one) => one.kind === 'gasPopped')).toEqual([
      { kind: 'gasPopped', at: { x: 0, y: 0, z: 0 }, skill: SHELL }
    ])
    // No 0x54: the destructor spawns the cloud and nothing else.
    expect(count(heard, 'blasted')).toBe(0)
  })
})

test.describe('the shell in flight', () => {
  /** A battle's lobs over flat ground, the gas wired, one pig in the gun. */
  const flight = (): { lobs: ReturnType<typeof createLobs>; gunner: Pig; heard: BattleEvent[] } => {
    const game = new Game({ players: [{ name: 'A', pigNames: ['gunner'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
    const gunner = game.players[0].pigs[0]
    gunner.holding = SHELL
    const pigs: Pig[] = []
    const { gas, heard } = field(pigs)
    const lobs = createLobs(
      {
        pigs: () => pigs,
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: NO_OBSTACLES,
        mines: { tread: () => false } as never,
        gas,
        pose: { boneToWorld: () => null },
        random: () => 0
      },
      (event) => heard.push(event)
    )
    return { lobs, gunner, heard }
  }

  /** Out of the barrel's tip a little above the ground, at 45°. */
  const MUZZLE: Mounted = { from: { x: 0, y: -400, z: 0 }, heading: 0, aim: 0x200, carrier: 1 }

  test('it streams on the way and ends on the ground in one last cloud, with no blast', { tag: '@nodata' }, () => {
    const { lobs, gunner, heard } = flight()
    expect(lobs.throwOne(gunner, 0, GAUGE_FULL, MUZZLE)).toBe(true)
    for (let i = 0; i < 2000 && lobs.live() > 0; i++) lobs.update(fromExeFrames(1))
    expect(lobs.live()).toBe(0)
    // exe: weapons/artillery.md § The six shells — the stream from frame 15
    // (0x4366D6), then the destructor's one 0x5E on contact (state 2 → 6,
    // 0x437F31; 0x4344F4) with no 0x54.
    expect(count(heard, 'gasStreaming')).toBe(1)
    const pop = heard.findIndex((one) => one.kind === 'gasPopped')
    expect(pop).toBeGreaterThan(0)
    expect(heard[pop]).toMatchObject({ skill: SHELL })
    expect(heard.slice(0, pop).filter((one) => one.kind === 'gasPuffed').length).toBeGreaterThan(1)
    expect(count(heard, 'blasted')).toBe(0)
  })

  test('a second FIRE press after its two arming frames ends it where it flies', { tag: '@nodata' }, () => {
    const { lobs, gunner, heard } = flight()
    expect(lobs.throwOne(gunner, 0, GAUGE_FULL, MUZZLE)).toBe(true)
    lobs.update(fromExeFrames(1))
    // exe: weapons/missiles.md § The HAND-DETONATE, 0x435BB3..0x435BC0 — a
    // shot still in state 0, its +0x14 = 2 arming frames, is turned away.
    lobs.detonateNow(gunner.id)
    expect(count(heard, 'gasPopped')).toBe(0)
    lobs.update(fromExeFrames(2))
    // exe: row 0x4C20D0 +0x1D = 1 (0x4C20ED) — the press reaches it (0x494839).
    lobs.detonateNow(gunner.id)
    expect(count(heard, 'gasPopped')).toBe(1)
    expect(count(heard, 'blasted')).toBe(0)
    expect(lobs.live()).toBe(0)
  })
})
