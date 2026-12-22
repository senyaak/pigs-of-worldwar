// THE BIG_GUN's 40 MINE SHELL — a 25-point blast and a minefield nobody owns.
// Pure, no Electron.
//
// The reading is in the disasm repo: `weapons/artillery.md` § The six shells
// (the gun's magazine holds one, its arm 0x47B521 is 39's twin, row 7 at
// 0x4C2148) and `weapons/cluster.md` § 40 ARTILLERY CLUSTER (its destructor
// 0x4348B4: a 0x4F blast off its own row, E_1000P, then five children that are
// the MINE-LAYER, id 426, kind 38 — the projectile skill 35 lays). What a
// mine-layer does once it touches something is `weapons/laid-charge-rest.md`,
// and what it does at the turn's end is `weapons/mines.md` § When it becomes
// the ground. The cell in the gun's magazine is unit/bigGun.spec.ts's.

import { test, expect } from '@playwright/test'

import { AIM_UNITS } from '../src/lib/game/aim'
import { FIXED, fromExeFrames } from '../src/lib/game/ballistics'
import { isEmplaced } from '../src/lib/game/barrel'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { MINE_LAYER, lobOf, shardsOf } from '../src/lib/game/grenade'
import type { Lob } from '../src/lib/game/grenade'
import { CLEARS_SEAT, createLobs } from '../src/lib/game/lobs'
import { ARM_FRAMES, PLANT_OFF_GROUND, SHELL_MINE, createMines } from '../src/lib/game/mines'
import { laidDamage, TrippedBy } from '../src/lib/game/trippedMine'
import { ObstacleField } from '../src/lib/game/obstacles'
import { PARKED_MARK, laidMark, lobMark } from '../src/lib/game/projectileMark'
import { trailOf } from '../src/lib/game/trailMap'
import { TrailId } from '../src/lib/game/trail'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { weaponOf } from '../src/lib/game/weapons'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { press } from './weapons/kit'
import { earsThat } from './listening'
import { NO_SHELLS } from './mineWorld'

const SHELL = SKILL.MINE_SHELL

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

/** A box the map stands for, its centre at (x, 0, z): 352 tall, so its top is
 * 176 over flat ground. */
const boxAt = (x: number, z: number): MapObject =>
  ({
    id: 1,
    name: 'BIG_GUN',
    x,
    y: 0,
    z,
    yaw: 0,
    shape: SHAPE_BOX,
    box: { x: 1024, y: 352, z: 352 },
    contents: null
  }) as unknown as MapObject

interface Field {
  lobs: ReturnType<typeof createLobs>
  mines: ReturnType<typeof createMines>
  pigs: Pig[]
  heard: BattleEvent[]
  gunner: Pig
}

/** Flat ground at zero, real lobs over real mines, a gunner whose shell leaves
 * from `from`, and whoever else `pigs` gets. */
function field(
  options: { from?: { x: number; y: number; z: number }; wet?: boolean; boxes?: MapObject[] } = {}
): Field {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const pigs: Pig[] = []
  const from = options.from ?? { x: 0, y: -300, z: 0 }
  const query = terrain(
    () => 0,
    () => (options.wet === true ? { type: TILE_WATER | 4 } : {})
  )
  const shared = {
    pigs: () => pigs,
    targets: [],
    present: () => true,
    training: false,
    query,
    pose: { boneToWorld: () => from },
    random: () => 0
  }
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  const lobs = createLobs({ ...shared, obstacles: new ObstacleField(options.boxes ?? []), mines }, emit)
  const gunner = { ...pigAt(from.x, from.z, 9), holding: SHELL, heading: 0.3 } as Pig
  return { lobs, mines, pigs, heard, gunner }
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

/** A bearing in [−π/4, 7π/4), so a ring a quarter turn apart sorts from the
 * one straight ahead even when it comes out a hair under zero. */
const turn = (angle: number): number => {
  const whole = 2 * Math.PI
  return ((((angle + Math.PI / 4) % whole) + whole) % whole) - Math.PI / 4
}

test.describe('the shell and its children', () => {
  test('row 7 of 0x4C2148: twenty-five over 1024, contact after five frames, and a press sets it off', { tag: '@nodata' }, () => {
    const row = rowOf(SHELL)
    // exe: weapons/artillery.md § The six shells — record 40 at 0x4D7F80,
    // +0x10 = 0x18B = 395, kind 7; row 0x4C2148: +0x00 speed 300, +0x04 1024,
    // +0x08 3900, +0x0C 3200 (twenty-five points), +0x14 arming 5, +0x18 fuse 0,
    // +0x1C low byte 0 (contact), +0x1D 1 (hand-detonate), +0x20/+0x22 409/409.
    expect(row.id).toBe(395)
    expect(row.kind).toBe(7)
    expect(row.speed).toBe(300)
    expect(row.blast).toBe(1024)
    expect(row.force).toBe(3900)
    expect(row.damage).toBe(3200)
    expect(row.arming).toBe(5)
    expect(row.fuse).toBe(0)
    expect(row.contact).toBe(true)
    expect(row.handDetonate).toBe(true)
    expect(row.friction).toBeCloseTo(409 / FIXED, 9)
    expect(row.restitution).toBeCloseTo(409 / FIXED, 9)
    // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — the destructor 0x4348B4
    // spawns effect 0x4F off the row's own numbers (0x434908).
    expect(row.effect).toBe(0x4f)
    // exe: the arm leaves through 0x4357F4, the tail that leaves the owner's
    // pointer nil (`weapons/missiles.md` § Which shots one press reaches).
    expect(CLEARS_SEAT.has(row.kind)).toBe(true)
  })

  test("its five children are the MINE-LAYER, kind 38 — skill 35's own row, nobody's", { tag: '@nodata' }, () => {
    const shell = rowOf(SHELL)
    // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — every child is
    // `0x431F00(0x1AA, …)`, id 426 (0x434A37, 0x434B5B), with a NULL owner
    // pushed (0x434A33/35, 0x434B57/59).
    expect(shell.scatter?.child).toBe(MINE_LAYER)
    expect(shell.scatter?.ownerless).toBe(true)
    const child = rowOf(MINE_LAYER)
    // exe: weapons/mines.md § Laying one — row 38 at 0x4C2620: speed 512,
    // +0x04 1024, +0x08 3900, +0x0C 2560, arming 25, fuse 25, +0x1C 1 (the
    // click and state 3, 0x43699D); weapons/laid-charge-rest.md — material
    // 3686/40.
    expect(child.id).toBe(426)
    expect(child.kind).toBe(38)
    expect(child.speed).toBe(512)
    expect(child.blast).toBe(1024)
    expect(child.force).toBe(3900)
    expect(child.damage).toBe(2560)
    expect(child.arming).toBe(25)
    expect(child.lays).toBe(true)
    expect(child.contact).toBe(false)
    expect(child.handDetonate).toBe(false)
    expect(child.friction).toBeCloseTo(3686 / FIXED, 9)
    expect(child.restitution).toBeCloseTo(40 / FIXED, 9)
    // exe: weapons/mines.md — 0x4373CF writes the anti-personnel flavour for
    // kind 0x27 alone, so kind 38 lays the plain MINE: 35's, and 35's 2560
    // when its tile refuses it.
    expect(SHELL_MINE).toBe(35)
    expect(laidDamage(SHELL_MINE)).toBe(child.damage)
  })

  test("four round the shell's own yaw at 0x226 and 0x200, one straight up at 0x80, 128 apart", { tag: '@nodata' }, () => {
    const heading = 0.3
    const shards = shardsOf(rowOf(SHELL), heading)
    if (shards === null) throw new Error('the mine shell scatters nothing')
    expect(shards).toHaveLength(5)
    expect(shards.every((one) => one.skill === MINE_LAYER)).toBe(true)
    // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — the fifth pass
    // (`ebp` = 0x1000) is aim 0x400, yaw 0 (0x434AF6, 0x434AF1), charge 0x80
    // (0x434AE8), born 4 × 128 up (`shl ebp, 7`, 0x434B42); it is the one the
    // camera re-seats on (0x434BEF), so it comes first here.
    expect(shards[0]).toEqual({ skill: MINE_LAYER, heading: 0, aim: 0x400, rise: 512, charge: 0x80 })
    // exe: the four before it are aim 0x226 (0x434A05), charge 0x200
    // (0x434999), yaw `[proj+0x94] + i·0x400` (0x4349D7..0x4349F7) — the
    // SHELL's own yaw — and born i × 128 up (0x434A1B).
    const quarter = (0x400 / AIM_UNITS) * 2 * Math.PI
    shards.slice(1).forEach((one, i) => {
      expect(one.aim).toBe(0x226)
      expect(one.charge).toBe(0x200)
      expect(one.rise).toBe(128 * i)
      expect(one.heading).toBeCloseTo(heading + i * quarter, 12)
    })
  })

  test("it is the gun's: inert on foot, a gauge in the seat, nothing in the trotters", { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm — 0x47B521 is 39's arm with
    // another try level; it opens on `[pig+0x170]` (0x47B521..0x47B529).
    expect(isEmplaced(SHELL)).toBe(true)
    expect(press(0, SHELL)).toBe('inert')
    expect(press(0, SHELL, true)).toBe('gauge')
    // exe: record 40 at 0x4D7F80 — +0x0C model 0, +0x14 gauge 1, +0x15 aims
    // 1, +0x1C 1 (ends the turn), +0x20 attack clip −1.
    const weapon = weaponOf(SHELL)
    expect(weapon.model).toBe(0)
    expect(weapon.attackClip).toBe(-1)
    expect(weapon.power).toBe(true)
    expect(weapon.aims).toBe(true)
    expect(endsTurn(SHELL)).toBe(true)
  })

  test('it is heard: L_ARTIL as it leaves, E_1000P as it bursts', { tag: '@nodata' }, () => {
    // exe: 0x47B562..0x47B564 — Sound::Play(0x23, 100, 100), 35 L_ARTIL.
    expect(heardOf({ kind: 'fired', skill: SHELL })).toEqual(['L_ARTIL'])
    // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — Sound::Play(0x0D, 100,
    // 100) after the 0x4F (0x434934), 13 E_1000P.
    const at = { x: 0, y: 0, z: 0 }
    expect(heardOf({ kind: 'blasted', at, effect: 0x4f, radius: 1, force: 3900 })).toEqual(['E_1000P'])
  })

  test('its children fly with the rocket trail the shell hangs on each', { tag: '@nodata' }, () => {
    // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — 0x487620(child, 0x14, …)
    // at 0x434A99 for the ring and 0x434BBD for the upright; the update's map
    // gives kind 38 none of its own ([0x436D68 + 0x26] = 0x10).
    expect(trailOf(rowOf(MINE_LAYER).kind)).toEqual({ effect: TrailId.Rocket, behind: 0, made: true })
  })
})

test.describe('where it lands', () => {
  test('a shell that comes down on a pig takes twenty-five off at the core', { tag: '@nodata' }, () => {
    const { lobs, pigs, heard } = field()
    const target = pigAt(2000, 0, 3)
    pigs.push(target)
    // Let go from straight above the pig with nothing behind it: it falls onto
    // the body and goes off on the touch (0x438462), where the pig is.
    expect(lobs.drop(SHELL, { x: 2000, y: -1500, z: 0 }, 0, 0, 0)).not.toBeNull()
    until(lobs, () => count(heard, 'blasted') > 0)
    const blast = heard.find((one) => one.kind === 'blasted')
    expect(blast).toMatchObject({ effect: 0x4f })
    // exe: row 7's +0x0C, 3200 = twenty-five points, inside the 512 core
    // (weapons/cluster.md § 40 ARTILLERY CLUSTER; 0x48CBA0's core).
    const hurt = heard.find((one) => one.kind === 'damaged' && one.pig === target.id)
    expect(hurt).toMatchObject({ amount: 25 })
    expect(target.health).toBe(75 - 25)
  })

  test('…and leaves five mines round where it landed, nobody\'s, live for anyone', { tag: '@nodata' }, () => {
    const { lobs, mines, heard, gunner } = field()
    expect(lobs.throwOne(gunner, 0x200, GAUGE_FULL / 2)).toBe(true)
    const shell = lobs.all()[0]
    expect(shell.owner).toBe(gunner.id)
    until(lobs, () => count(heard, 'blasted') > 0)
    const blast = heard.find((one) => one.kind === 'blasted')
    if (blast?.kind !== 'blasted') throw new Error('no blast')
    expect(blast.effect).toBe(0x4f)
    // exe: 0x434A33/35 — the five are pushed with a NULL owner.
    const children = lobs.all()
    expect(children).toHaveLength(5)
    expect(children.every((one) => one.skill === MINE_LAYER && one.owner === undefined)).toBe(true)

    until(lobs, () => lobs.all().length === 0)
    const laid = mines.laid()
    expect(laid).toHaveLength(5)
    // exe: weapons/laid-charge-rest.md — the ground arm seats each on the
    // ground under it (0x437FA5..0x438048).
    expect(laid.every((one) => one.y === 0 && one.skill === SHELL_MINE)).toBe(true)
    // The upright one drops on the spot: aim 0x400, charge 0x80 (0x434AF6,
    // 0x434AE8).
    // exe: 0x434A0A..0x434A2D — each is made at the shell's own centre with
    // every coordinate cut toward zero, which is where the blast stands too.
    const off = laid.map((one) => ({ dx: one.x - blast.at.x, dz: one.z - blast.at.z }))
    const upright = off.filter((one) => Math.hypot(one.dx, one.dz) < 1e-6)
    expect(upright).toHaveLength(1)
    // The four round it a quarter turn apart off the SHELL's own yaw
    // (0x4349D7..0x4349F7), and each born 128 higher than the last lands
    // further out (0x434A1B).
    const ring = off
      .filter((one) => Math.hypot(one.dx, one.dz) >= 1e-6)
      .map((one) => ({ bearing: turn(Math.atan2(one.dx, one.dz) - shell.heading), range: Math.hypot(one.dx, one.dz) }))
      .sort((a, b) => a.bearing - b.bearing)
    expect(ring).toHaveLength(4)
    ring.forEach((one, i) => expect(one.bearing).toBeCloseTo((i * Math.PI) / 2, 9))
    for (let i = 1; i < 4; i++) expect(ring[i].range).toBeGreaterThan(ring[i - 1].range)

    // Each clicks once, 25 frames from its birth (0x436961, 0x43699D), and
    // shows the "!" from then on (0x45E299).
    for (let i = 0; i < 120; i++) mines.update(1 / 60)
    expect(count(heard, 'mineArmed')).toBe(5)
    expect(laid.every((one) => laidMark(one) === PARKED_MARK)).toBe(true)

    // At the turn's end, with nobody near, all five become the ground
    // (weapons/mines.md § When it becomes the ground) — and a buried mine
    // asks nobody's side when it is trodden on (0x46BFD9..0x46C169).
    const where = laid.map((one) => ({ x: one.x, z: one.z }))
    mines.bedAll()
    expect(mines.laid()).toHaveLength(0)
    for (const one of where) expect(mines.buried(one.x, one.z)).toBe(true)
    expect(mines.tread(where[0].x, where[0].z, TrippedBy.Pig)).toBe(true)
    expect(mines.buried(where[0].x, where[0].z)).toBe(false)
  })

  test('a second FIRE press bursts it in the air, and the five come down from there', { tag: '@nodata' }, () => {
    const { lobs, mines, heard, gunner } = field()
    expect(lobs.throwOne(gunner, 0x200, GAUGE_FULL / 2)).toBe(true)
    // Past its five frames of arming, which a press does not reach (0x435BB3).
    for (let i = 0; i < 30; i++) lobs.update(1 / 60)
    expect(count(heard, 'blasted')).toBe(0)
    // exe: row 7's +0x1D = 1 (weapons/artillery.md § The six shells).
    lobs.detonateNow(gunner.id)
    expect(count(heard, 'blasted')).toBe(1)
    expect(lobs.all()).toHaveLength(5)
    until(lobs, () => lobs.all().length === 0)
    expect(mines.laid()).toHaveLength(5)
  })
})

test.describe('what a mine-layer comes down on', () => {
  test('in the air it shows nothing while it arms, then the "!"', { tag: '@nodata' }, () => {
    const { lobs } = field()
    const child = lobs.drop(MINE_LAYER, { x: 0, y: -5000, z: 0 }, 0, 0, 0)
    if (child === null) throw new Error('no mine-layer')
    // exe: weapons/fire/mark-over-projectile.md — state 0 prints nothing,
    // state 3 (after the 25 frames, 0x4369C6) prints "!" (0x45E299).
    expect(lobMark(child)).toBeNull()
    child.age = fromExeFrames(ARM_FRAMES)
    expect(lobMark(child)).toBe(PARKED_MARK)
  })

  test('one that flies past its arming clicks in the air and lies down armed', { tag: '@nodata' }, () => {
    const { lobs, mines, heard } = field()
    // A long fall, far longer than 25 frames.
    expect(lobs.drop(MINE_LAYER, { x: 0, y: -20000, z: 0 }, 0, 0, 0)).not.toBeNull()
    until(lobs, () => lobs.all().length === 0)
    // exe: state 0 counts from the birth and its a2 of 1 clicks as it parks
    // (0x436961, 0x43699D), wherever it is.
    expect(count(heard, 'mineArmed')).toBe(1)
    expect(mines.laid()).toHaveLength(1)
    expect(mines.laid()[0].arming).toBe(0)
    for (let i = 0; i < 60; i++) mines.update(1 / 60)
    expect(count(heard, 'mineArmed')).toBe(1)
  })

  test('on a pig it stays on top of it, and at the turn\'s end blows instead of planting', { tag: '@nodata' }, () => {
    const { lobs, mines, pigs, heard } = field()
    pigs.push(pigAt(0, 0, 3))
    expect(lobs.drop(MINE_LAYER, { x: 0, y: -600, z: 0 }, 0, 0, 0)).not.toBeNull()
    until(lobs, () => lobs.all().length === 0)
    // exe: weapons/laid-charge-rest.md § A body — 0x4384DF stills it where it
    // touched and takes no height: on top of the pig, nothing gone off.
    expect(count(heard, 'blasted')).toBe(0)
    const [laid] = mines.laid()
    expect(laid.y).toBeLessThan(-PLANT_OFF_GROUND)
    // exe: weapons/mines.md — the plant pass refuses it (a pig within 512,
    // 0x4370C5; off the ground, 0x436F4D) and the refusal is the fuse.
    mines.bedAll()
    expect(mines.laid()).toHaveLength(0)
    expect(mines.live()).toBe(1)
    expect(mines.buried(laid.x, laid.z)).toBe(false)
  })

  test('on a box it stays on top of it, and at the turn\'s end blows: off the ground', { tag: '@nodata' }, () => {
    const box = boxAt(0, 0)
    const { lobs, mines, heard } = field({ boxes: [box] })
    expect(lobs.drop(MINE_LAYER, { x: 0, y: -600, z: 0 }, 0, 0, 0)).not.toBeNull()
    until(lobs, () => lobs.all().length === 0)
    expect(count(heard, 'blasted')).toBe(0)
    const [laid] = mines.laid()
    // On the box's top, 176 over the ground — not seated on the ground.
    expect(new ObstacleField([box]).stopper(0, 0, 0)).not.toBeNull()
    expect(laid.y).toBeLessThanOrEqual(-176)
    expect(laid.y).toBeGreaterThan(-176 - 40)
    // exe: weapons/mines.md, 0x436F25..0x436F4D — the plant pass refuses a
    // mine whose centre is over the ground by more than its box's half and
    // 0x20, and nobody is near to refuse it otherwise.
    mines.bedAll()
    expect(mines.live()).toBe(1)
    expect(mines.buried(laid.x, laid.z)).toBe(false)
  })

  test('the plant pass takes a mine on the ground and refuses one 0x20 over it', { tag: '@nodata' }, () => {
    const { mines } = field()
    // exe: weapons/mines.md, 0x436F3D..0x436F4B — `ground + half + 0x20`
    // against the centre, `jle` to plant.
    expect(PLANT_OFF_GROUND).toBeGreaterThan(0)
    expect(mines.put({ x: 256, y: 0, z: 256 }, 0)).toBe(true)
    expect(mines.put({ x: 256 + 2048, y: -PLANT_OFF_GROUND, z: 256 }, 0)).toBe(true)
    expect(mines.put({ x: 256 + 4096, y: -PLANT_OFF_GROUND - 1, z: 256 }, 0)).toBe(true)
    mines.bedAll()
    expect(mines.buried(256, 256)).toBe(true)
    expect(mines.buried(256 + 2048, 256)).toBe(true)
    expect(mines.buried(256 + 4096, 256)).toBe(false)
    expect(mines.live()).toBe(1)
  })

  test('in water it sinks and lays nothing', { tag: '@nodata' }, () => {
    const { lobs, mines, heard } = field({ wet: true })
    expect(lobs.drop(MINE_LAYER, { x: 0, y: -300, z: 0 }, 0, 0, 0)).not.toBeNull()
    until(lobs, () => lobs.all().length === 0)
    // exe: weapons/laid-charge-rest.md § Water — slower than 150 a frame it is
    // the douse at 0x437CCE: the splash, the sink, no blast.
    expect(count(heard, 'doused')).toBe(1)
    expect(count(heard, 'blasted')).toBe(0)
    expect(mines.laid()).toHaveLength(0)
  })
})
