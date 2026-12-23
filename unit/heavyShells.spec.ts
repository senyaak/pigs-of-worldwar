// THE BIG_GUN's 43 1000 LBS SHELL and 44 SHOCK SHELL — the biggest blast in
// its magazine, and the one that throws hardest. Pure, no Electron.
//
// The reading is `weapons/artillery.md` § The six shells in the disasm repo:
// both shells are the gun's (their cells are unit/bigGun.spec.ts's), both fly
// off the arm 39 takes (0x47B456), and each destructor is a single blast off
// its own row — 43's 0x434CE7 as effect 0x51, 44's 0x434C5A as effect 0x50,
// both parameter row 1 — with the shells' E_1000P, which the SHOCK SHELL
// opens with a P_BOUNCE.

import { test, expect } from '@playwright/test'

import { FIXED, fromExeSpeed } from '../src/lib/game/ballistics'
import { isEmplaced } from '../src/lib/game/barrel'
import { NO_BODY } from '../src/lib/game/body'
import { createEffectField } from '../src/lib/game/effectField'
import { SHOCK_SHELL_EFFECT, THOUSAND_LBS_EFFECT } from '../src/lib/game/effects'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { lobOf } from '../src/lib/game/grenade'
import type { Lob } from '../src/lib/game/grenade'
import { CLEARS_SEAT, createLobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { projectileCollider } from '../src/lib/game/projectileCollider'
import { trailOf } from '../src/lib/game/trailMap'
import { TrailId } from '../src/lib/game/trail'
import { rowDamage } from '../src/lib/game/shotPrice'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { weaponOf } from '../src/lib/game/weapons'
import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Place } from '../src/renderer/src/audio/ears'
import { terrain } from './fixture'
import { press } from './weapons/kit'
import { earsThat } from './listening'

const THOUSAND = SKILL.THOUSAND_LBS_SHELL
const SHOCK = SKILL.SHOCK_SHELL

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
    health: 150,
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

/** The sounds one event asks the bank for. */
const heardOf = (event: BattleEvent): string[] => {
  const played: string[] = []
  const ears = earsThat((ask) => void played.push(ask.sound))
  createBattleAudio(ears).listen(event)
  return played
}

/**
 * Let `skill`'s shell fall onto a pig from straight above, over flat ground,
 * and hear everything: it touches the body and goes off where the pig is.
 * The pig's health after, the blast, the speed it was thrown at with its up
 * and across parts, and the burst's distance to the body's centre, whole and
 * level.
 */
function dropOnto(skill: number): {
  health: number
  heard: BattleEvent[]
  thrown: number
  up: number
  across: number
  away: number
  level: number
} {
  const heard: BattleEvent[] = []
  const target = pigAt(2000, 0, 3)
  let thrown = 0
  let up = Number.NaN
  let across = Number.NaN
  let away = Number.NaN
  let level = Number.NaN
  const lobs = createLobs(
    {
      pigs: () => [target],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0,
      fling: (_pig, velocity) => {
        thrown = Math.hypot(velocity.vx, velocity.vy, velocity.vz)
        // Game space is Y-down: up is −vy.
        up = -velocity.vy
        across = Math.hypot(velocity.vx, velocity.vz)
      }
    },
    (event) => {
      heard.push(event)
      // How far the burst is from the body's centre (a pig of no body: its
      // position), which is what the throw falls off over, and how far of it
      // is level, which is what the across runs along.
      if (event.kind === 'blasted') {
        const { x, y, z } = target.position
        away = Math.hypot(event.at.x - x, event.at.y - y, event.at.z - z)
        level = Math.hypot(event.at.x - x, event.at.z - z)
      }
    }
  )
  expect(lobs.drop(skill, { x: 2000, y: -1500, z: 0 }, 0, 0, 0)).not.toBeNull()
  for (let i = 0; i < 1200 && !heard.some((one) => one.kind === 'blasted'); i++) lobs.update(1 / 60)
  return { health: target.health, heard, thrown, up, across, away, level }
}

test.describe('the two rows', () => {
  test('43 is row 9 of 0x4C2030: a hundred points over 2048, force 5200, contact after two frames', { tag: '@nodata' }, () => {
    const row = rowOf(THOUSAND)
    // exe: weapons/artillery.md § The six shells — record 43 at 0x4D8070,
    // +0x10 = 0x18D = 397, kind 9; row 0x4C2198: +0x00 speed 300, +0x04 2048,
    // +0x08 5200, +0x0C 12800 (a hundred points), +0x14 arming 2, +0x18 fuse 0,
    // +0x1C 0 (contact), +0x1D 0 (no hand-detonate), +0x20/+0x22 409/409.
    expect(row.id).toBe(397)
    expect(row.kind).toBe(9)
    expect(row.speed).toBe(300)
    expect(row.blast).toBe(2048)
    expect(row.force).toBe(5200)
    expect(row.damage).toBe(12800)
    expect(row.arming).toBe(2)
    expect(row.fuse).toBe(0)
    expect(row.contact).toBe(true)
    expect(row.handDetonate).toBe(false)
    expect(row.friction).toBeCloseTo(409 / FIXED, 9)
    expect(row.restitution).toBeCloseTo(409 / FIXED, 9)
    // exe: destructor 0x434CE7 (entry 9 of 0x435A6C) pushes 0x51 (0x434D2B).
    expect(row.effect).toBe(0x51)
  })

  test('44 is row 8 of 0x4C2030: fifteen points over 2048, force 6500, contact after two frames', { tag: '@nodata' }, () => {
    const row = rowOf(SHOCK)
    // exe: weapons/artillery.md § The six shells — record 44 at 0x4D80C0,
    // +0x10 = 0x18C = 396, kind 8; row 0x4C2170: +0x00 speed 300, +0x04 2048,
    // +0x08 6500 (the biggest force of the six), +0x0C 1920 (fifteen points),
    // +0x14 arming 2, +0x18 fuse 0, +0x1C 0, +0x1D 0, +0x20/+0x22 409/409.
    expect(row.id).toBe(396)
    expect(row.kind).toBe(8)
    expect(row.speed).toBe(300)
    expect(row.blast).toBe(2048)
    expect(row.force).toBe(6500)
    expect(row.damage).toBe(1920)
    expect(row.arming).toBe(2)
    expect(row.fuse).toBe(0)
    expect(row.contact).toBe(true)
    expect(row.handDetonate).toBe(false)
    expect(row.friction).toBeCloseTo(409 / FIXED, 9)
    expect(row.restitution).toBeCloseTo(409 / FIXED, 9)
    // exe: destructor 0x434C5A (entry 8 of 0x435A6C) pushes 0x50 (0x434CA6).
    expect(row.effect).toBe(0x50)
  })

  test('the AI prices them by these rows, as it did before they flew', { tag: '@nodata' }, () => {
    // exe: the scorer's read, `[0x4C203C + (id − 388)·40]` (0x4428BA..0x4428F5):
    // row 397's damage 12800, row 396's 1920.
    expect(rowDamage(THOUSAND)).toBe(12800)
    expect(rowDamage(SHOCK)).toBe(1920)
  })

  test('both end at 0x4357F9 and hand the owner\'s pointer on', { tag: '@nodata' }, () => {
    // exe: 0x434CE5 jumps to 0x434D53 and 0x434D6E to 0x4357F9, the tail with
    // `[esp+0x13]` still set (weapons/missiles/press-chain.md: kinds 8 and 9
    // are not among the ten that clear it).
    expect(CLEARS_SEAT.has(rowOf(THOUSAND).kind)).toBe(false)
    expect(CLEARS_SEAT.has(rowOf(SHOCK).kind)).toBe(false)
  })

  test('both fly as the shells\' box and lay the rocket\'s trail', { tag: '@nodata' }, () => {
    // exe: weapons/fire/collider-by-kind.md — kinds 4..9 take the box of
    // 0x43224A, 128 by 320 by 128.
    expect(projectileCollider(rowOf(THOUSAND).kind)).toEqual({ box: [128, 320, 128] })
    expect(projectileCollider(rowOf(SHOCK).kind)).toEqual({ box: [128, 320, 128] })
    // exe: weapons/artillery.md § The six shells — kinds 5..9 take slot 1 of
    // the trail map at 0x436D68, the rocket's 0x14.
    expect(trailOf(rowOf(THOUSAND).kind)).toEqual({ effect: TrailId.Rocket, behind: 0, made: false })
    expect(trailOf(rowOf(SHOCK).kind)).toEqual({ effect: TrailId.Rocket, behind: 0, made: false })
  })
})

test.describe("they are the gun's", () => {
  for (const skill of [THOUSAND, SHOCK]) {
    test(`${skill}: inert on foot, a gauge in the seat, nothing in the trotters`, { tag: '@nodata' }, () => {
      // exe: weapons/artillery.md § The fire arm — 0x47B456 serves 39, 41, 42,
      // 43 and 44 and opens on `[pig+0x170]`.
      expect(isEmplaced(skill)).toBe(true)
      expect(press(0, skill)).toBe('inert')
      expect(press(0, skill, true)).toBe('gauge')
      // exe: records 43 at 0x4D8070 and 44 at 0x4D80C0 — +0x0C model 0, +0x14
      // gauge 1, +0x15 aims 1, +0x1C 1 (ends the turn), +0x20 attack clip −1.
      const weapon = weaponOf(skill)
      expect(weapon.model).toBe(0)
      expect(weapon.attackClip).toBe(-1)
      expect(weapon.power).toBe(true)
      expect(weapon.aims).toBe(true)
      expect(endsTurn(skill)).toBe(true)
    })
  }
})

test.describe('where they land', () => {
  test('a 1000 LBS SHELL on a pig takes a hundred off at the core', { tag: '@nodata' }, () => {
    const { health, heard } = dropOnto(THOUSAND)
    const blast = heard.find((one) => one.kind === 'blasted')
    // exe: 0x434D39 — 0x487AD0(x, z, 0x51, row+0x04, 1, row+0x08, row+0x0C).
    expect(blast).toMatchObject({ effect: 0x51, force: 5200 })
    // exe: row 9's +0x0C, 12800 = a hundred points, inside the 512 core.
    const hurt = heard.find((one) => one.kind === 'damaged' && one.pig === 3)
    expect(hurt).toMatchObject({ amount: 100 })
    expect(health).toBe(150 - 100)
  })

  test('a SHOCK SHELL takes fifteen and throws harder than any shell', { tag: '@nodata' }, () => {
    const shock = dropOnto(SHOCK)
    const blast = shock.heard.find((one) => one.kind === 'blasted')
    // exe: 0x434CAC — 0x487AD0(x, z, 0x50, row+0x04, 1, row+0x08, row+0x0C).
    expect(blast).toMatchObject({ effect: 0x50, force: 6500 })
    // exe: row 8's +0x0C, 1920 = fifteen points.
    expect(shock.health).toBe(150 - 15)
    // The throw is the force: 6500 against the 1000 LBS SHELL's 5200, each
    // pushing with a strength falling off from the burst over the rows' 2048
    // (exe: weapons/fire/blast-push-projectile.md, 0x40A726..0x40A7D5 —
    // `M = F − 3·F·d / 4R`, over a pig's mass of 30, 0x40A356).
    const thousand = dropOnto(THOUSAND)
    const flung = (force: number, d: number): number => fromExeSpeed((force / 30) * (1 - (3 * d) / (4 * 2048)))
    for (const [shell, force] of [
      [shock, 6500],
      [thousand, 5200]
    ] as const) {
      // exe: same note, 0x40A82A..0x40A83A — the push's vertical is REPLACED
      // by 2M upward, whatever the bearing from the burst to the pig.
      expect(shell.up).toBeCloseTo(2 * flung(force, shell.away), 6)
      // exe: same note, 0x40A7DC..0x40A81F (0x40A5C0..0x40A629 for a burst on
      // the centre) — across is M along the bearing: its level share of d.
      const share = shell.away === 0 ? 0 : shell.level / shell.away
      expect(shell.across).toBeCloseTo(flung(force, shell.away) * share, 6)
    }
    expect(shock.thrown).toBeGreaterThan(thousand.thrown)
  })
})

test.describe('what is seen and heard', () => {
  test('0x50 and 0x51 are parameter row 1 — the bazooka\'s smoke', { tag: '@nodata' }, () => {
    // exe: effects/parameters.md § Which ids read which row — 0x50 and 0x51
    // are among row 1's ids, with the bazooka's 0x53.
    expect(SHOCK_SHELL_EFFECT.kind).toBe(1)
    expect(THOUSAND_LBS_EFFECT.kind).toBe(1)
    const drawn = (effect: number): unknown => {
      const field = createEffectField(() => 0)
      field.blast({ x: 0, y: 0, z: 0 }, effect)
      field.update(0.2)
      return field.all().map(({ row, ...rest }) => ({ ...rest, kind: row === null ? null : row.kind }))
    }
    expect(drawn(0x50)).toEqual(drawn(0x53))
    expect(drawn(0x51)).toEqual(drawn(0x53))
    expect(drawn(0x51)).not.toEqual(drawn(0x54))
  })

  test('both leave with L_ARTIL; 43 goes off with E_1000P, 44 with P_BOUNCE then E_1000P', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm — Sound::Play(0x23, 100, 100)
    // at 0x47B499, 35 L_ARTIL.
    expect(heardOf({ kind: 'fired', skill: THOUSAND })).toEqual(['L_ARTIL'])
    expect(heardOf({ kind: 'fired', skill: SHOCK })).toEqual(['L_ARTIL'])
    const at = { x: 0, y: 0, z: 0 }
    // exe: 0x434D69 — Sound::Play(0x0D, 100, 100), 13 E_1000P, after 0x51.
    expect(heardOf({ kind: 'blasted', at, effect: 0x51, radius: 1, force: 5200 })).toEqual(['E_1000P'])
    // exe: 0x434CDE — Sound::Play(0x2E, 100, 100), 46 P_BOUNCE, after 0x50;
    // then 0x434CE5 → the same tail's E_1000P at 0x434D69.
    expect(heardOf({ kind: 'blasted', at, effect: 0x50, radius: 1, force: 6500 })).toEqual(['P_BOUNCE', 'E_1000P'])
    expect(BATTLE_SOUNDS.shockBounce).toEqual({ sound: 'P_BOUNCE', volume: 100, pitch: 100, place: Place.World })
    expect(BATTLE_SOUNDS.shellBlast).toEqual({ sound: 'E_1000P', volume: 100, pitch: 100, place: Place.World })
  })
})
