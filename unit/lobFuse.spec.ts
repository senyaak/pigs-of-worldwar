// PHASE 002 (domain) — THE FRAME a fused lob goes off on, and the frame one is
// armed from. #901.
//
// exe: weapons/fire/grenade-state-machine.md. The update counts the timer up
// and then tests it (0x436944): state 0 ends on the update that finds it past
// the arming (`jbe`, 0x436967), state 1 on the one that finds it past the fuse
// (0x436A62..0x436A6E), and state 6 finishes it on the next (0x43614C). So it
// goes off on its update arming + fuse + jitter + 3.
//
// `lobs.update` counts from the throw. The exe's first update is in the
// throw's own step, a projectile being put at the end of the list the world is
// walking (0x4A7DDC..0x4A7E00, 0x4A896B; effects/child-first-update.md), and
// its first physics step is the next one's: update n + 1 ends frame n here.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { DROPLET, FIRE_BOMB, FUSE_JITTER, MINE_LAYER, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import { projectileMarks } from '../src/lib/game/projectileMark'
import { terrain } from './fixture'

const GRENADE = 19
const MEDICINE_BALL = 33
const TNT = 37
const SUPER_TNT = 38
/** The BIG GUN's shell: a contact round of five arming frames. */
const BIG_GUN = 39

function battle(roll: number, pigs: Pig[] = []): { lobs: Lobs; heard: BattleEvent[] } {
  const heard: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false, laid: () => [] } as never,
      pose: { boneToWorld: () => ({ x: 0, y: 0, z: 0 }) },
      random: () => roll
    },
    (event) => void heard.push(event)
  )
  return { lobs, heard }
}

const loose = (lobs: Lobs, skill: number, up: number): Lobbed => {
  const shot = lobs.drop(skill, { x: 0, y: -up, z: 0 }, 0, 0, 0)
  if (shot === null) throw new Error(`skill ${skill} has no row`)
  return shot
}

/** The frame `shot` leaves the air on, counted from the throw. */
const frameOf = (lobs: Lobs, shot: Lobbed): number => {
  for (let frame = 1; frame < 400; frame++) {
    lobs.update(FRAME_SECONDS)
    if (!lobs.all().includes(shot)) return frame
  }
  throw new Error('it never went off')
}

for (const [name, skill, update] of [
  // exe: rows 24, 37, 53, 52, 3 and 21 of 0x4C2030, +0x14 and +0x18:
  // 3 + 150, 2 + 150, 50 + 125 twice, 3 + 5, 2 + 100, each and three more.
  ['19 GRENADE', GRENADE, 156],
  ['33 MEDICINE BALL', MEDICINE_BALL, 155],
  ['37 TNT', TNT, 178],
  ['38 SUPER TNT', SUPER_TNT, 178],
  ["59's FIRE BOMB", FIRE_BOMB, 11],
  ["42's droplet", DROPLET, 105]
] as const) {
  test(`R1 R2: ${name} goes off on its update ${update}, with no jitter`, { tag: '@nodata' }, () => {
    // Update n ends frame n − 1 (above). The fire bomb is high enough that it
    // meets no ground first; the rest lie out their fuse on it.
    const { lobs } = battle(0)
    expect(frameOf(lobs, loose(lobs, skill, 3000))).toBe(update - 1)
  })
}

test('R1 R2: the jitter is so many frames more, a frame each', { tag: '@nodata' }, () => {
  for (let jitter = 0; jitter <= FUSE_JITTER; jitter++) {
    // exe: 0x432080..0x43208B, `rand() & 7` over the row's +0x18.
    const { lobs } = battle(jitter / (FUSE_JITTER + 1))
    expect(frameOf(lobs, loose(lobs, GRENADE, 3000))).toBe(155 + jitter)
  }
})

test("R1: on the battle's own steps it is the same moment", { tag: '@nodata' }, () => {
  for (const [skill, frames] of [[GRENADE, 155], [TNT, 177]] as const) {
    const { lobs } = battle(0)
    const shot = loose(lobs, skill, 3000)
    let steps = 0
    while (lobs.all().includes(shot) && steps < 1000) {
      lobs.update(STEP_SECONDS)
      steps++
    }
    // The first of the battle's steps to reach that frame's end.
    expect(steps).toBe(Math.ceil((frames * FRAME_SECONDS) / STEP_SECONDS))
  }
})

test('R1: the countdown over a grenade is the exe\'s picture for picture, and gone for one before the burst', { tag: '@nodata' }, () => {
  const { lobs } = battle(0)
  const shot = loose(lobs, GRENADE, 3000)
  const seen: (string | null)[] = []
  for (;;) {
    lobs.update(FRAME_SECONDS)
    if (!lobs.all().includes(shot)) break
    const marks = projectileMarks(lobs.all(), [], [])
    seen.push(marks.length === 0 ? null : marks[0].text)
  }
  // exe: state 0 prints nothing (0x45E290) through frame 2; frame 3's update is
  // the fourth, which makes it state 1 with the timer at 0 (0x4369E3); then
  // `(150 − timer) / 25 + 1` (0x45E2D5..0x45E2EA) for the timer 0..150; and
  // state 6 prints nothing.
  const figures = Array.from({ length: 151 }, (_, timer) => String(Math.floor((150 - timer) / 25) + 1))
  expect(seen).toEqual([null, null, ...figures, null])
})

test('R3: a contact round is armed for what it touches from frame arming + 1', { tag: '@nodata' }, () => {
  // exe: 0x438462 asks for state 2 in the contact pump, ahead of the frame's
  // update (0x4A8955, then 0x4A895A): state 0 ends on update 6, frame 5's, so
  // frame 6's contact is the first to find it.
  expect(lobOf(BIG_GUN)).toMatchObject({ contact: true, arming: 5 })
  const pig = {
    id: 1,
    health: 80,
    gone: false,
    hidden: false,
    body: NO_BODY,
    position: { x: 0, y: 0, z: 0 },
    heading: 0
  } as unknown as Pig
  const { lobs, heard } = battle(0, [pig])
  const shot = loose(lobs, BIG_GUN, 300)
  const bursts = (): number => heard.filter((one) => one.kind === 'blasted').length
  for (let frame = 1; frame <= 5; frame++) {
    // Held inside the pig, off the ground.
    Object.assign(shot, { x: 0, y: -300, z: 0, vx: 0, vy: 0, vz: 0 })
    lobs.update(FRAME_SECONDS)
    expect(bursts(), `frame ${frame}`).toBe(0)
  }
  Object.assign(shot, { x: 0, y: -300, z: 0, vx: 0, vy: 0, vz: 0 })
  lobs.update(FRAME_SECONDS)
  expect(bursts()).toBe(1)
})

test("R3: a mine-layer clicks with its 26th update, frame 25's, and its \"!\" comes with the click", { tag: '@nodata' }, () => {
  // exe: 0x436967 → 0x43699D..0x4369C6, the arming of 25 passed.
  const { lobs, heard } = battle(0)
  loose(lobs, MINE_LAYER, 20000)
  for (let frame = 1; frame <= 24; frame++) lobs.update(FRAME_SECONDS)
  expect(heard.filter((one) => one.kind === 'mineArmed')).toHaveLength(0)
  expect(projectileMarks(lobs.all(), [], [])).toHaveLength(0)
  lobs.update(FRAME_SECONDS)
  expect(heard.filter((one) => one.kind === 'mineArmed')).toHaveLength(1)
  expect(projectileMarks(lobs.all(), [], []).map((one) => one.text)).toEqual(['!'])
})
