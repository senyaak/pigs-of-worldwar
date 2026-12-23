// THE BIG_GUN's 42 FIRE RAIN SHELL — a twenty-point blast that rains eight
// burning droplets. Pure, no Electron.
//
// The reading is in the disasm repo: `weapons/artillery.md` § The six shells
// (the gun's magazine holds one, its arm is 0x47B456, row 5 at 0x4C20F8) and
// `weapons/fire/on-hit-body-switch.md` (kind 5's destructor 0x434543: a 0x4D
// blast off its own row, E_1000P at a jittered pitch, then eight fire-rain
// droplets, id 409 — seven round the shell's own yaw, an eighth straight up
// carrying the camera). What a droplet does once it is let go is
// unit/droplet.spec.ts's; the cell in the gun's magazine is
// unit/bigGun.spec.ts's.

import { test, expect } from '@playwright/test'

import { FIXED } from '../src/lib/game/ballistics'
import { isEmplaced } from '../src/lib/game/barrel'
import { NO_BODY } from '../src/lib/game/body'
import { createEffectField } from '../src/lib/game/effectField'
import { FIRE_RAIN_SHELL_EFFECT } from '../src/lib/game/effects'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { DROPLET, lobOf, shardsOf } from '../src/lib/game/grenade'
import type { Lob } from '../src/lib/game/grenade'
import { CLEARS_SEAT, createLobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { projectileCollider } from '../src/lib/game/projectileCollider'
import { trailOf } from '../src/lib/game/trailMap'
import { TrailId } from '../src/lib/game/trail'
import { rowDamage } from '../src/lib/game/shotPrice'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { ANGLE_UNITS, headingOfYaw, yawOfHeading } from '../src/lib/game/targeting'
import { weaponOf } from '../src/lib/game/weapons'
import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Place } from '../src/renderer/src/audio/ears'
import { terrain } from './fixture'
import { press } from './weapons/kit'
import { earsThat } from './listening'

const SHELL = SKILL.FIRE_RAIN_SHELL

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

interface Field {
  lobs: ReturnType<typeof createLobs>
  pigs: Pig[]
  heard: BattleEvent[]
  gunner: Pig
}

/** Flat ground at zero, real lobs, and a gunner whose shell leaves from 300
 * up at the origin, facing a bearing that is no multiple of 45°. */
function field(more: Partial<Parameters<typeof createLobs>[0]> = {}): Field {
  const heard: BattleEvent[] = []
  const pigs: Pig[] = []
  const from = { x: 0, y: -300, z: 0 }
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => from },
      random: () => 0,
      ...more
    },
    (event) => void heard.push(event)
  )
  const gunner = { ...pigAt(from.x, from.z, 9), holding: SHELL, heading: 0.3 } as Pig
  return { lobs, pigs, heard, gunner }
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

/** Step the lobs until `done`, at the battle's own sixtieths. */
const until = (lobs: Field['lobs'], done: () => boolean): void => {
  for (let i = 0; i < 1200 && !done(); i++) lobs.update(1 / 60)
  expect(done()).toBe(true)
}

/** The sounds one event asks the bank for. */
const heardOf = (event: BattleEvent): string[] => {
  const played: string[] = []
  const ears = earsThat((ask) => void played.push(ask.sound))
  createBattleAudio(ears).listen(event)
  return played
}

/** An engine heading as the exe's yaw, in its 4096 to a turn, unrounded. */
const yawOf = (heading: number): number => {
  const yaw = ((Math.PI / 2 - heading) * ANGLE_UNITS) / (2 * Math.PI)
  return ((yaw % ANGLE_UNITS) + ANGLE_UNITS) % ANGLE_UNITS
}

/** How far yaw `b` is round from yaw `a`, 0..4096. */
const yawFrom = (a: number, b: number): number => (((b - a) % ANGLE_UNITS) + ANGLE_UNITS) % ANGLE_UNITS

test.describe('the shell', () => {
  test('row 5 of 0x4C20F8: twenty over 2048, force 2600, contact after two frames, and a press sets it off', { tag: '@nodata' }, () => {
    const row = rowOf(SHELL)
    // exe: weapons/artillery.md § The six shells — record 42 at 0x4D8020
    // names projectile 0x189 = 393, kind 5; row 0x4C20F8: speed 300, range
    // 2048, force 2600, damage 2560 (twenty points), arming 2, fuse 0, the
    // contact state, hand-detonate 1, material 409/409.
    expect(row.id).toBe(393)
    expect(row.kind).toBe(5)
    expect(row.speed).toBe(300)
    expect(row.blast).toBe(2048)
    expect(row.force).toBe(2600)
    expect(row.damage).toBe(2560)
    expect(row.arming).toBe(2)
    expect(row.fuse).toBe(0)
    expect(row.contact).toBe(true)
    expect(row.handDetonate).toBe(true)
    expect(row.friction).toBeCloseTo(409 / FIXED, 9)
    expect(row.restitution).toBeCloseTo(409 / FIXED, 9)
    // exe: the destructor 0x434543 (entry 0x435A80 of 0x435A6C) spawns effect
    // 0x4D off the row's own numbers (0x434595).
    expect(row.effect).toBe(0x4d)
    // exe: weapons/missiles/press-chain.md — kind 5's arm leaves through
    // 0x4357F4 on both paths (0x43485A, 0x434860 → 0x4357F1 → 0x4357F4).
    expect(CLEARS_SEAT.has(row.kind)).toBe(true)
  })

  test('the AI prices it by the same row, as it did before it flew', { tag: '@nodata' }, () => {
    // exe: the scorer's read, `[0x4C203C + (id − 388)·40]` (0x4428BA..0x4428F5):
    // row 393's damage 2560.
    expect(rowDamage(SHELL)).toBe(2560)
  })

  test("it flies as the shells' box and lays the rocket's trail", { tag: '@nodata' }, () => {
    // exe: weapons/fire/collider-by-kind.md — kinds 4..9 take the box of
    // 0x43224A, 128 by 320 by 128.
    expect(projectileCollider(rowOf(SHELL).kind)).toEqual({ box: [128, 320, 128] })
    // exe: weapons/artillery.md § The six shells — kinds 5..9 take slot 1 of
    // the trail map at 0x436D68, the rocket's 0x14.
    expect(trailOf(rowOf(SHELL).kind)).toEqual({ effect: TrailId.Rocket, behind: 0, made: false })
  })

  test("it is the gun's: inert on foot, a gauge in the seat, nothing in the trotters", { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm — the fire table at 0x47CF8C
    // sends 42 (its entry 36) to 0x47B456, which opens on the seat.
    expect(isEmplaced(SHELL)).toBe(true)
    expect(press(0, SHELL)).toBe('inert')
    expect(press(0, SHELL, true)).toBe('gauge')
    // exe: record 42 at 0x4D8020 — model 0, the gauge, the barrel's aim, ends
    // the turn, attack clip −1, as 43's record beside it (0x4D8070).
    const weapon = weaponOf(SHELL)
    expect(weapon.model).toBe(0)
    expect(weapon.attackClip).toBe(-1)
    expect(weapon.power).toBe(true)
    expect(weapon.aims).toBe(true)
    expect(endsTurn(SHELL)).toBe(true)
  })
})

test.describe('the eight droplets', () => {
  test('they are fire-rain droplets, id 409, kind 21, the thrower\'s', { tag: '@nodata' }, () => {
    const scatter = rowOf(SHELL).scatter
    // exe: weapons/fire/on-hit-body-switch.md — `push 0x199` at 0x4346D4 and
    // 0x4347B4, the shell's own owner pushed with each (0x4346CB, 0x4347AA).
    expect(scatter?.child).toBe(DROPLET)
    expect(scatter?.ownerless).toBeUndefined()
    expect(rowOf(DROPLET).id).toBe(409)
    expect(rowOf(DROPLET).kind).toBe(21)
  })

  test('seven round the shell\'s own yaw at 0x3B6, 45° apart with none at 315°, and an eighth straight up, 40 apart', { tag: '@nodata' }, () => {
    for (const heading of [0.3, 2.1, -1.4]) {
      const own = yawOf(heading)
      const shards = shardsOf(rowOf(SHELL), heading)
      if (shards === null) throw new Error('no shards')
      expect(shards).toHaveLength(8)
      // exe: weapons/artillery.md § The six shells — the loop's last pass
      // (offset 0xE00, 0x4345E5 → 0x434701) is aim 0x400, yaw 0 (0x43474D,
      // 0x434748), charge 0xFFF (0x43473F), born 7 × 40 = 280 above, and the
      // one the camera re-seats on (0x43480C): the head.
      expect(shards[0]).toEqual({ skill: DROPLET, heading: 0, aim: 0x400, rise: 280, charge: 0xfff })
      const ring = shards.slice(1)
      ring.forEach((one, i) => {
        // exe: 0x4346A0 — aim 0x3B6; 0x434634 — charge 0xFFF; 0x4346B2..0x4346C1
        // — the i-th made 40·i above the burst.
        expect(one.skill).toBe(DROPLET)
        expect(one.aim).toBe(0x3b6)
        expect(one.charge).toBe(0xfff)
        expect(one.rise).toBe(40 * i)
        // exe: 0x43468C — the i-th at the shell's yaw + i·0x200 (& 0xFFF), as
        // the exe turns yaw (lib/game/targeting.ts `headingOfYaw`).
        expect(yawFrom(own, yawOf(one.heading))).toBeCloseTo(i * 0x200, 6)
      })
      // …so the one bearing round the shell with no droplet is its yaw + 0xE00,
      // 315° the exe's way round: 45° the other side of straight on.
      const offsets = ring.map((one) => Math.round(yawFrom(own, yawOf(one.heading))))
      expect(offsets).not.toContain(0xe00)
    }
  })

  test('the gap is on the exe\'s side: a droplet at the shell\'s yaw + 45°, none at its yaw − 45°', { tag: '@nodata' }, () => {
    // exe: 0x43468C — yaws own + 0, 0x200, …, 0xC00: own − 0x200 is own + 0xE00,
    // which no pass makes, and own + 0x200 is the second. Measured in the
    // remake's own heading through the conversion every airship drop uses
    // (`headingOfYaw`): the droplet at yaw own + 0x200 flies along that heading.
    const own = 0x123
    const heading = headingOfYaw(own)
    const shards = shardsOf(rowOf(SHELL), heading)
    if (shards === null) throw new Error('no shards')
    const plus = headingOfYaw(own + 0x200)
    const minus = headingOfYaw(own - 0x200)
    const near = (a: number, b: number): boolean => Math.abs(Math.sin((a - b) / 2)) < 1e-9
    expect(shards.slice(1).some((one) => near(one.heading, plus))).toBe(true)
    expect(shards.slice(1).some((one) => near(one.heading, minus))).toBe(false)
    expect(yawOfHeading(shards[2].heading)).toBe((own + 0x200) & 0xfff)
  })
})

test.describe('where it lands', () => {
  test('a shell that comes down on a pig takes twenty off at the core', { tag: '@nodata' }, () => {
    const { lobs, pigs, heard } = field()
    const target = pigAt(2000, 0, 3)
    pigs.push(target)
    // Let go from straight above the pig: it falls onto the body and goes off
    // on the touch, where the pig is.
    expect(lobs.drop(SHELL, { x: 2000, y: -1500, z: 0 }, 0, 0, 0)).not.toBeNull()
    until(lobs, () => count(heard, 'blasted') > 0)
    // exe: 0x434595 — the blast, effect 0x4D, off the row's range, force and
    // damage.
    expect(heard.find((one) => one.kind === 'blasted')).toMatchObject({ effect: 0x4d, force: 2600 })
    // exe: row 5's damage, 2560 = twenty points, inside the 512 core. The
    // droplets are let go with it but touch nobody yet.
    const hurt = heard.filter((one) => one.kind === 'damaged' && one.pig === target.id)
    expect(hurt).toHaveLength(1)
    expect(hurt[0]).toMatchObject({ amount: 20 })
    expect(target.health).toBe(75 - 20)
  })

  test('…and lets eight droplets go where it burst, the gunner\'s, the camera on the upright one', { tag: '@nodata' }, () => {
    const { lobs, heard, gunner } = field()
    expect(lobs.throwOne(gunner, 0x200, GAUGE_FULL / 2)).toBe(true)
    const shell = lobs.all()[0]
    expect(lobs.head()).toBe(shell)
    until(lobs, () => count(heard, 'blasted') > 0)
    const blast = heard.find((one) => one.kind === 'blasted')
    if (blast?.kind !== 'blasted') throw new Error('no blast')
    // exe: weapons/fire/on-hit-body-switch.md — 42 sows EIGHT, all id 409, all
    // with the shell's owner (0x4346CB, 0x4347AA).
    const children = lobs.all()
    expect(children).toHaveLength(8)
    expect(children.every((one) => one.skill === DROPLET && one.owner === gunner.id)).toBe(true)
    // exe: 0x4347FD..0x43480C — the shell was the camera's subject, so the
    // camera re-seats on the eighth, the one straight up.
    const upright = lobs.head()
    if (upright === null) throw new Error('the camera lost the shot')
    expect(upright.aim).toBe(0x400)
    expect(lobs.heir(shell)).toBe(upright)
    // exe: 0x43468C — the seven round the SHELL's own yaw, none at +315°.
    const ring = children.filter((one) => one !== upright)
    const offsets = ring.map((one) => Math.round(yawFrom(yawOf(shell.heading), yawOf(one.heading)))).sort((a, b) => a - b)
    expect(offsets).toEqual([0, 0x200, 0x400, 0x600, 0x800, 0xa00, 0xc00])
  })

  test('#807: the droplets are made one after another, after the blast: two fuse rolls, then its flame, then the next', { tag: '@nodata' }, () => {
    let rolls = 0
    const made: { aim: number; heading: number; rolls: number; blasted: number }[] = []
    const { lobs, heard } = field({
      random: () => {
        rolls++
        return 0
      },
      hangs: {
        made: ({ skill, aim, heading }) => {
          if (skill !== DROPLET) return
          made.push({ aim, heading, rolls, blasted: count(heard, 'blasted') })
          rolls = 0
        },
        landed: () => {}
      }
    })
    lobs.drop(SHELL, { x: 0, y: -900, z: 0 }, 0, 0, 0)
    rolls = 0
    until(lobs, () => count(heard, 'blasted') > 0)
    // exe: 0x4345E5..0x434847 — the seven of the ring, then the upright one (0x4347BB),
    // each by a constructor that rolls its fuse twice (0x432080, 0x43209D) and hangs its
    // flame (0x4324ED) before the loop's next; the 0x4D is made ahead of them (0x434595).
    expect(made.map(({ aim }) => aim)).toEqual([...Array<number>(7).fill(0x3b6), 0x400])
    expect(made.slice(0, 7).map(({ heading }) => Math.round(yawFrom(yawOf(0), yawOf(heading))))).toEqual([
      0, 0x200, 0x400, 0x600, 0x800, 0xa00, 0xc00
    ])
    expect(made.map((one) => one.rolls)).toEqual(Array(8).fill(2))
    expect(made.map((one) => one.blasted)).toEqual(Array(8).fill(1))
  })

  test('a second FIRE press bursts it in the air, and the eight are let go from there', { tag: '@nodata' }, () => {
    const { lobs, heard, gunner } = field()
    expect(lobs.throwOne(gunner, 0x200, GAUGE_FULL / 2)).toBe(true)
    // Past its two frames of arming, which a press does not reach (0x435BB3).
    for (let i = 0; i < 10; i++) lobs.update(1 / 60)
    expect(count(heard, 'blasted')).toBe(0)
    // exe: row 5's hand-detonate byte is 1 (0x4C2115, weapons/artillery.md §
    // The six shells).
    lobs.detonateNow(gunner.id)
    expect(count(heard, 'blasted')).toBe(1)
    expect(lobs.all()).toHaveLength(8)
    expect(lobs.all().every((one) => one.skill === DROPLET)).toBe(true)
  })
})

test.describe('what is seen and heard', () => {
  test("0x4D is parameter row 1 — the bazooka's smoke", { tag: '@nodata' }, () => {
    // exe: effects/parameters.md § Which ids read which row — 0x4D is among
    // row 1's ids (byte 0x34 at 0x489680 + 0x4C, the arm 0x488FAA).
    expect(FIRE_RAIN_SHELL_EFFECT.kind).toBe(1)
    const drawn = (effect: number): unknown => {
      const field = createEffectField(() => 0)
      field.blast({ x: 0, y: 0, z: 0 }, effect)
      field.update(0.2)
      return field.all().map(({ row, ...rest }) => ({ ...rest, kind: row === null ? null : row.kind }))
    }
    expect(drawn(0x4d)).toEqual(drawn(0x53))
    expect(drawn(0x4d)).not.toEqual(drawn(0x54))
  })

  test('it leaves with L_ARTIL and goes off with E_1000P at a pitch of 0x54 + (rand & 0x20)', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm — Sound::Play(0x23, 100, 100)
    // at 0x47B499, 35 L_ARTIL.
    expect(heardOf({ kind: 'fired', skill: SHELL })).toEqual(['L_ARTIL'])
    // exe: 0x4345B9..0x4345CD — after the 0x4D, Sound::Play(0x0D, 100,
    // 0x54 + (rand & 0x20)), 13 E_1000P.
    const at = { x: 0, y: 0, z: 0 }
    expect(heardOf({ kind: 'blasted', at, effect: 0x4d, radius: 1, force: 2600 })).toEqual(['E_1000P'])
    expect(BATTLE_SOUNDS.fireRainShellBlast).toEqual({ sound: 'E_1000P', volume: 100, pitch: 0x54, jitter: 0x20, place: Place.World })
  })
})
