// PHASE 002 (domain) — #720 R2 and #1130: THE CAMERA ON A PIG A ROUND HAS HIT, and
// what a crate made after a shot does to the camera the shot has left.
//
// `weapons/fire/hit-camera.md` in the disasm repo: every round that reaches a pig
// hands it the camera (0x478977), in mode 3 or in mode 2 by the gun
// (0x47897C..0x4789B4), and `turns/crate-turn-camera.md` § The crate turn. Whole
// headless battles, a step at a time. lib/game/battle/hitCamera.ts.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { hurtPig, kill } from '../src/lib/game/health'
import type { Pig } from '../src/lib/game/game'
import type { Visited } from '../src/lib/game/passCamera'
import { ShotLook, createShotCamera } from '../src/lib/game/shotCamera'
import { PlateCamera, plateCamera } from '../src/lib/game/platesUp'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'
import { carrier } from './scriptCarrier'
import { LENS, camera, letGo, offTheMark, press, shotBattle, views } from './shotBattle'
import type { ShotBattle } from './shotBattle'

const PISTOL = 6
const MACHINE_GUN = 9
const MEDIC_DART = 17
const GRENADE = 19
const LEVEL = 0
/** Where the pig hit stands: ahead of the shooter, off its launch hold. */
const AHEAD = { x: 0, z: 2000 }

const mode3 = (one: ShotBattle): Visited => {
  const { visited } = one.now()
  if (visited === null) throw new Error('mode 3 is on nobody')
  return visited
}

/** A round of `skill` out of nowhere, straight at `pig` from 400 off. */
const roundAt = ({ engine }: ShotBattle, skill: number, pig: Pig): void => {
  const { x, z } = pig.position
  if (!engine.shots.release(skill, { x, y: -160, z: z - 400 }, 0, LEVEL, 0)) throw new Error(`no round of ${skill}`)
}

test.describe('R2.1 the view cuts to the pig hit, and rides with it', () => {
  for (const skill of [6, 7, 8, 11, 12, 17, 18]) {
    test(`${skill}`, { tag: '@nodata' }, () => {
      const one = shotBattle({ others: [AHEAD, { x: 9000, z: -9000 }] })
      const [hit] = one.others
      letGo(one, skill, LEVEL)
      // exe: 0x47897C..0x478993, 0x4789AA — `SetSubject(pig)`, `SetMode(3, 1)`
      one.until('the hit', () => camera(one) === `mode 3 on ${hit.id}`, 5)
      expect(one.now().blast).toBeNull()
      const met = mode3(one)
      expect([met.fallen, met.lying]).toEqual([false, false])
      // exe: 0x4A1C88..0x4A1C8D — alive, the settled flag stays down and the next
      // update cuts again: the subject is where the shove has thrown the pig
      const seen = new Set<number>()
      for (let at = 0; at < 20; at++) {
        one.step()
        const now = mode3(one)
        expect(now.body).toEqual({ x: hit.position.x, y: 160 - hit.position.y, z: hit.position.z })
        seen.add(now.body.z)
      }
      expect(seen.size).toBeGreaterThan(5)
      // exe: 0x434DEB..0x434E0F — the subject is the pig by the time the round ends
      const after = views(one)
      expect(after).toEqual([`mode 3 on ${hit.id}`])
    })
  }

  test("a medic dart's heal takes the camera too", { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD] })
    one.others[0].health = 5
    letGo(one, MEDIC_DART, LEVEL)
    one.until('the heal', () => one.heard.some(({ kind }) => kind === 'healed'), 5)
    // exe: 0x4787F2, 0x47880C → 0x478970
    expect(camera(one)).toBe(`mode 3 on ${one.others[0].id}`)
  })

  test('a pig hit that dies in the wait is looked at as a dying one from then on', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD] })
    letGo(one, PISTOL, LEVEL)
    one.until('the hit', () => one.now().visited !== null, 5)
    kill(one.others[0], one.bus.emit)
    one.step()
    // exe: 0x4A1C7F — state 6 or more: one last cut, and the view settles
    expect(mode3(one).fallen).toBe(true)
  })

  test('in a score game the view stops where it stood as the dead pig is taken away', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 9000, z: -9000 }], scoreGame: { target: 5 } })
    const [hit] = one.others
    letGo(one, PISTOL, LEVEL)
    one.until('the hit', () => one.now().visited !== null, 5)
    one.step(5)
    // An overkill, as by the fall of the throw (0x467CA8..0x467D10).
    const outcome = hurtPig(hit, 200, false, one.bus.emit)
    expect(outcome).toBe('gibbed')
    one.bus.emit({ kind: 'killed', pig: hit.id, gibbed: true })
    // exe: 0x467228..0x46724A — the respawn begins with `SetSubject(0)`, and mode 3
    // with none leaves before it writes anything (0x4A19EE)
    one.until('the pig taken away', () => one.now().visited === null, 5)
    expect(camera(one)).toBe('still')
  })
})

test.describe('R2.1 a round into a corpse still lying', () => {
  test('one cut as to a dead pig, though the knock gets it up', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 9000, z: -9000 }] })
    const [hit] = one.others
    kill(hit, one.bus.emit)
    letGo(one, PISTOL, LEVEL)
    one.until('the hit', () => one.now().visited !== null, 5)
    // exe: 0x4A1C7F, then 0x470C88 — cut to in state 6, up in state 5
    expect(mode3(one)).toMatchObject({ pig: hit.id, fallen: false, lying: true })
  })

  test('with mode 3 up already it is cut to as the knock has it', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 3000, z: 3000 }] })
    const [hit, dead] = one.others
    kill(dead, one.bus.emit)
    roundAt(one, PISTOL, hit)
    one.until('the hit', () => one.now().visited !== null, 5)
    roundAt(one, PISTOL, dead)
    one.until('the second', () => mode3(one).pig === dead.id, 5)
    // exe: 0x49F753 — `SetMode` returns at once, so no cut before the knock
    expect(mode3(one).lying).toBe(false)
  })

  test('the rig cuts once, stands still while the body flies, and backs off from there when it is dead again', { tag: '@nodata' }, () => {
    const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
    const chase = createChase(lens, terrain(() => 0))
    const lying: Visited = {
      pig: 4,
      body: { x: 0, y: 160, z: 0 },
      heading: Math.PI / 2,
      fallen: false,
      inside: false,
      returns: 0,
      look: 0,
      lying: true
    }
    expect(chase.visit(lying, FRAME_SECONDS)).toBe('cut')
    const stood = lens.position.clone()
    for (let at = 1; at < 40; at++) {
      const flying = { ...lying, body: { x: at * 20, y: 200, z: 0 } }
      // exe: 0x4A1E5F..0x4A1E61 — settled, the state under 6: nothing written
      expect(chase.visit(flying, FRAME_SECONDS), `step ${at}`).toBe('rest')
      expect(lens.position.distanceTo(stood), `step ${at}`).toBe(0)
    }
    const again = { ...lying, body: { x: 300, y: 160, z: 0 }, fallen: true }
    chase.visit(again, FRAME_SECONDS)
    expect(chase.visit(again, FRAME_SECONDS)).toBe('backOff')
    // exe: weapons/fire/hit-camera.md § Mode 3 — no new cut: it goes on from where
    // it stood, a sixth of the way at a time
    expect(lens.position.distanceTo(stood)).toBeLessThan(100)
    for (let at = 0; at < 40; at++) chase.visit(again, FRAME_SECONDS)
    expect(lens.position.distanceTo(stood)).toBeGreaterThan(100)
  })

  test('a living pig\'s cut raises the plates, one a corpse gets does not touch them', { tag: '@nodata' }, () => {
    // exe: 0x4A1C88..0x4A1C8D, 0x4A1C7F
    expect(plateCamera('cut', false)).toBe(PlateCamera.Raises)
    expect(plateCamera('cut', true)).toBe(PlateCamera.Holds)
  })
})

test.describe('R2.2 the view turns onto the pig hit from where it stands', () => {
  for (const skill of [9, 10, 13, 14, 45, 46]) {
    test(`${skill}`, { tag: '@nodata' }, () => {
      const near = skill === 14 || skill === 46 ? { x: 0, z: 900 } : AHEAD
      const one = shotBattle({ others: [near, { x: 9000, z: -9000 }] })
      const [hit] = one.others
      letGo(one, skill, LEVEL)
      one.until('the hit', () => camera(one) === 'mode 2', 10)
      expect(one.now().visited).toBeNull()
      // exe: 0x478995..0x4789A8 — `SetMode(2, 0)`: no cut, from where the camera was
      const opened = one.now().blast
      expect(opened?.camera).toEqual(LENS.camera)
      // exe: 0x4A1668..0x4A1682 — the latch up since the opening, the subject is the
      // pig followed, a sixth of the gap a step
      one.step(90)
      expect(offTheMark(one, hit)).toBeLessThan(60)
      expect(views(one)).toEqual(['mode 2'])
    })
  }
})

test.describe('R2.3 several hits of one press', () => {
  test('mode 3: the pig hit last has the camera', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 5000, z: 1000 }] })
    const [first, last] = one.others
    roundAt(one, PISTOL, first)
    one.until('the first', () => camera(one) === `mode 3 on ${first.id}`, 5)
    roundAt(one, PISTOL, last)
    // exe: 0x49EC7E
    one.until('the last', () => camera(one) === `mode 3 on ${last.id}`, 5)
  })

  test('mode 2: the follow goes to the pig hit last', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 5000, z: -3000 }] })
    const [first, last] = one.others
    roundAt(one, MACHINE_GUN, first)
    one.until('the first', () => camera(one) === 'mode 2', 5)
    one.step(90)
    expect(offTheMark(one, first)).toBeLessThan(60)
    roundAt(one, MACHINE_GUN, last)
    one.step(90)
    // exe: 0x49EC45, 0x49EC4B
    expect(offTheMark(one, last)).toBeLessThan(60)
  })

  test("a round that leaves after another of its press has hit does not take the camera back", { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD] })
    letGo(one, 12, LEVEL)
    const [last] = one.engine.shots.live()
    const asked: string[] = []
    const shot = createShotCamera({
      blast: { burst: () => void asked.push('burst'), maddened: () => void asked.push('maddened') },
      shooter: () => one.shooter
    })
    shot.handOver()
    shot.round({ ...last, sink: { frames: 0, carry: 0 } })
    // exe: 0x478977 — the pig hit is the subject, so the pellet's end, in the water
    // here, finds the camera off it (0x435814)
    expect(shot.view()).toBeNull()
    shot.update({ rounds: { live: () => [] }, lobs: one.engine.grenades, mines: one.engine.mines, missile: () => false })
    expect(asked).toEqual([])
  })
})

test.describe('R2 what is no hit of a pig', () => {
  test("a hidden pig's decoy takes the round, and nobody the camera", { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 9000, z: -9000 }] })
    expect(one.engine.hides.concealNow(one.others[0])).toBe(true)
    letGo(one, PISTOL, LEVEL)
    // exe: weapons/hidden-pig-hit.md, 0x43832D — the pig's own hit is not reached
    expect(views(one)).toEqual([`turn ${PISTOL}`, 'still'])
    expect(one.others[0].hidden, 'the round met the decoy and broke it').toBe(false)
  })

  test("a 15 ROCKET's touch: mode 2 on nobody, as at any burst of it", { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [AHEAD, { x: 9000, z: -9000 }] })
    letGo(one, 15, LEVEL)
    one.until('mode 2', () => camera(one) === 'mode 2', 10)
    // exe: 0x47872F..0x478756, before 0x478977 — kind 0x2E is refused; 0x433344
    expect(one.now().visited).toBeNull()
    expect(one.now().blast).toEqual(LENS)
  })
})

/** Where the crate comes down. */
const CRATE = { x: 4096 + 256, z: 4096 + 256 }

/** A battle with a record whose end makes a crate, broken in the wait after the
 * shot, and the step the crate is sent down on. */
const withCrate = (one: ShotBattle): void => {
  one.engine.scenery.advance(3, 0)
  one.until('the crate sent', () => one.now().crates.length > 0)
}
const crateBattle = (others = [{ x: 9000, z: -9000 }], shore?: number): ShotBattle =>
  shotBattle({ others, shore, objects: [carrier(3, 1, 0, 0xff, 10, CRATE)] })

/** What the ordinary chase is on, in the wait. */
const chased = (one: ShotBattle): string | null => one.now().aftermath?.on ?? null

test.describe('#1130 and R2.4 a crate made after the shot', () => {
  test('after a grenade it is not watched, the view stands', { tag: '@nodata' }, () => {
    const one = crateBattle()
    press(one, GRENADE)
    one.until('mode 2', () => camera(one) === 'mode 2')
    withCrate(one)
    const stood = one.now().blast
    // exe: 0x49EC2B..0x49EC3F, 0x4A0EEB..0x4A0EF0
    one.step(20)
    expect(camera(one)).toBe('mode 2')
    expect(one.now().blast).toEqual(stood)
  })

  test('after a round that ended on land it is watched', { tag: '@nodata' }, () => {
    const one = crateBattle()
    press(one, PISTOL)
    one.until('the round over', () => camera(one) === 'still')
    withCrate(one)
    // exe: 0x4661C9 → 0x49EC7E, 0x4661D8 — any mode but 2: the chase on the crate
    expect(camera(one)).toBe('the turn')
    expect(chased(one)).toMatch(/^crate:/)
  })

  test('after a round the water took it is not', { tag: '@nodata' }, () => {
    const one = crateBattle([{ x: 9000, z: -9000 }], 400)
    press(one, PISTOL)
    one.until('mode 2', () => camera(one) === 'mode 2')
    withCrate(one)
    one.step(5)
    // exe: 0x4328C9, 0x435814..0x435886 — mode 2 with no subject, as after a shell
    expect(camera(one)).toBe('mode 2')
  })

  test('after a round that cut to a pig the chase takes the crate', { tag: '@nodata' }, () => {
    const one = crateBattle([AHEAD])
    press(one, PISTOL)
    one.until('the hit', () => one.now().visited !== null)
    withCrate(one)
    expect(camera(one)).toBe('the turn')
    expect(chased(one)).toMatch(/^crate:/)
  })

  test('after a round that turned the view the chase goes behind the pig hit, and stays there', { tag: '@nodata' }, () => {
    const one = crateBattle([AHEAD])
    press(one, 13)
    one.until('the hit', () => camera(one) === 'mode 2')
    withCrate(one)
    // exe: 0x49EC38 — mode 2 keeps its pig, and mode 0 chases it (0x4661D8)
    expect(camera(one)).toBe('the turn')
    expect(chased(one)).toBe(`pig:${one.others[0].id}`)
    one.step(20)
    expect(chased(one)).toBe(`pig:${one.others[0].id}`)
  })

  test('after 25 MADNESS the chase goes behind the last pig gone mad', { tag: '@nodata' }, () => {
    const one = crateBattle([{ x: 2000, z: 9000 }, { x: 4000, z: -2000 }, { x: 9000, z: 9000 }])
    press(one, 25)
    one.engine.madness.afflict(one.others[0])
    one.engine.madness.afflict(one.others[1])
    one.until('mode 2', () => camera(one) === 'mode 2')
    withCrate(one)
    // exe: 0x437600 → 0x49EC20, the last with a running timer; 0x49EC38, 0x4661D8
    expect(camera(one)).toBe('the turn')
    expect(chased(one)).toBe(`pig:${one.others[1].id}`)
  })

  /** The big gun's shell from no gun, after a pistol's press, which is what ends
   * the turn; as far as its mines on the ground. */
  const mineShell = (one: ShotBattle): void => {
    press(one, PISTOL)
    one.until('the pistol round over', () => camera(one) === 'still')
    letGo(one, 40, 0x200)
    one.until('the burst', () => camera(one).startsWith('turn'))
    one.until('the mines down', () => one.engine.grenades.live() === 0)
  }

  test("after a 15 ROCKET that touched a pig it is not: the touch hands the view nobody", { tag: '@nodata' }, () => {
    const one = crateBattle([AHEAD])
    press(one, 15)
    one.until('mode 2', () => camera(one) === 'mode 2')
    withCrate(one)
    // exe: 0x47872F..0x478756, 0x433344
    expect(camera(one)).toBe('mode 2')
  })

  test("after 40's watched mine is planted it is watched", { tag: '@nodata' }, () => {
    const one = crateBattle()
    mineShell(one)
    // exe: 0x4952B7 before 0x4952DD — the plant pass comes before the crate turn
    withCrate(one)
    expect(one.engine.mines.laid()).toHaveLength(0)
    expect(one.engine.mines.live()).toBe(0)
    expect(camera(one)).toBe('the turn')
    expect(chased(one)).toMatch(/^crate:/)
  })

  test("after 40's watched mine is refused and goes off it is not", { tag: '@nodata' }, () => {
    const one = crateBattle()
    mineShell(one)
    const { shot } = one.now()
    const watched = one.engine.mines.laid().find(({ id }) => shot !== null && shot.look === ShotLook.Turn && id === shot.id)
    if (watched === undefined) throw new Error('the watched mine is not on the ground')
    // exe: weapons/mines/plant-pass.md, 0x4370C5 — a pig in its reach refuses it
    one.others[0].position = { x: watched.x + 300, y: 0, z: watched.z }
    withCrate(one)
    // exe: 0x4375B8, 0x4357F9..0x435886 — gone off before the crate turn, mode 2 up
    expect(one.engine.mines.live()).toBe(0)
    expect(camera(one)).toBe('mode 2')
    one.step(5)
    expect(camera(one)).toBe('mode 2')
  })
})
