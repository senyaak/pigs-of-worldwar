// PHASE 002 (domain) — THE EARS: what the battle asks of `Sound::Play` and what
// the bank is told — the duck, the distance, the pan, the channels each cue is
// put on, and the sounds that ride what makes them (audio/ears.ts,
// audio/battle.ts; `anim/audio-events.md` § Where the sound is and
// `anim/sound-placement.md`).

import { test, expect } from '@playwright/test'

import type { BattleEvent, PigId } from '../src/lib/game/events'
import type { Point } from '../src/lib/game/pose'
import { BARREL_SOUND, BATTLE_SOUNDS, DRONE, MOTOR } from '../src/renderer/src/audio/battle'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Pool } from '../src/renderer/src/audio/channels'
import { Place, createEars, ofPig } from '../src/renderer/src/audio/ears'
import type { Ears } from '../src/renderer/src/audio/ears'
import { ThingKind } from '../src/renderer/src/contracts/sound'
import type { Listener } from '../src/renderer/src/contracts/sound'
import type { Play } from '../src/renderer/src/audio/bank'
import { tellingBank } from './listening'
import type { Told } from './listening'

/** The engine steps that bring the battle to its `frame`-th step: 60 a second
 * against 25 (scale/frame-rate.md, 0x48F02B). */
const at = (frame: number): number => Math.ceil((frame * 60) / 25)

interface Field {
  ears: Ears
  told: Told[]
  /** The camera: at the origin and looking along +z unless moved, so +x is on
   * its right (library/handedness.md). */
  camera: Listener
  /** Where each pig stands. */
  pigs: Map<PigId, Point>
  speak: (up: boolean) => void
}

const field = (channel?: (play: Play) => number | null): Field => {
  const { bank, told } = tellingBank(channel)
  let speaking = false
  const ears = createEars(() => bank, { speaking: () => speaking })
  const camera: Listener = { at: { x: 0, y: 0, z: 0 }, yaw: Math.PI / 2 }
  const pigs = new Map<PigId, Point>([[0, { x: 0, y: 0, z: 0 }]])
  ears.attend({
    listener: () => camera,
    acting: () => 0,
    where: ({ kind, id }) => (kind === ThingKind.Pig ? (pigs.get(id) ?? null) : { x: 1000, y: 0, z: 0 }),
    shake: () => {}
  })
  return { ears, told, camera, pigs, speak: (up) => void (speaking = up) }
}

const FAR = { x: 0, y: 0, z: 8192 }
const ON_THE_RIGHT = { x: 1000, y: 0, z: 0 }

const blast = (where: Point): BattleEvent => ({ kind: 'blasted', at: where, effect: 0x57, radius: 1, force: 1 })

test('R1, R2 an explosion far off is quieter, and one at the side is on that side', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  listen(blast({ x: 0, y: 0, z: 100 }))
  listen(blast(FAR))
  listen(blast({ x: 0, y: 0, z: 16384 }))
  listen(blast(ON_THE_RIGHT))
  listen(blast({ x: -1000, y: 0, z: 0 }))
  // exe: 0x43ADA5..0x43ADDA — 100 at the camera, 75 at 8192, 0 from 16384; a
  // thousand off is 99. 0x43AE51..0x43AE86 — the pan by the bearing.
  expect(one.ears.heard().map(({ volume, pan }) => [volume, Math.abs(pan) === 0 ? 0 : pan])).toEqual([
    [100, 0],
    [75, 0],
    [0, 0],
    [99, 100],
    [99, -100]
  ])
  // …and that is what the bank is told, over its own 100.
  expect(one.told[1].first).toMatchObject({ gain: 0.75, pool: Pool.World })
  expect(one.told[3].first).toMatchObject({ gain: 0.99, pan: 100 })
})

test('R3 a sound on a pig goes with it, placed anew every battle step, the camera too', { tag: '@nodata' }, () => {
  const one = field()
  one.ears.update(at(1))
  const { listen } = createBattleAudio(one.ears)
  listen({ kind: 'slammed', pig: 0, at: { x: 0, y: 0, z: 0 } })
  const [cry] = one.told
  // exe: 0x4AA08F — P_LAND1, 90, argument 7 the pig: it rides.
  expect(cry.first).toMatchObject({ gain: 0.9, pool: Pool.World })
  one.pigs.set(0, FAR)
  expect(cry.now.gain, 'not before the step').toBe(0.9)
  one.ears.update(at(2))
  // exe: 0x43CBB0 — once a step, its own volume through the same falloff: 67.
  expect(cry.now.gain).toBe(0.67)
  one.pigs.set(0, ON_THE_RIGHT)
  one.ears.update(at(3))
  expect([cry.now.gain, cry.now.pan]).toEqual([0.89, 100])
  // The camera turned to look along −z has it on its left.
  one.camera.yaw = -Math.PI / 2
  one.ears.update(at(4))
  expect(cry.now.pan).toBe(-100)
  expect(one.ears.heard()[0]).toMatchObject({ volume: 89, pan: -100, riding: true })
})

test('R3 a sound at a point keeps what it was given, whoever moves', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  listen({ kind: 'healed', at: ON_THE_RIGHT, amount: 1, pig: 0 })
  one.camera.at = FAR
  one.ears.update(at(5))
  // exe: 0x43CBB0 — only a channel with its object's flag up is gone through.
  expect(one.told[0].tuned).toEqual([])
})

test('a heal of nothing, which only cures, sighs as any other', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  listen({ kind: 'healed', at: { x: 0, y: 0, z: 0 }, amount: 0, pig: 0 })
  // exe: damage/notes.md § `Pig::Heal`, 0x46806E..0x4680A1 — an amount of
  // nothing goes past the number alone; sound 0x53, P_SIGH, is played at 100.
  expect(one.told).toHaveLength(1)
  expect(one.told[0]).toMatchObject({ name: 'P_SIGH', first: { gain: 1 } })
})

test('R3 an airship\'s drone set louder is ducked and placed as it is', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  const drone = (playing: boolean, volume: number): BattleEvent => ({ kind: 'drone', ship: 4, playing, volume, pitch: 90 })
  listen(drone(true, 0))
  // exe: 0x49D001 — index 10, looping, argument 5 at −1: a kept channel.
  expect(one.told[0]).toMatchObject({ name: 'EN_BIP', first: { loop: true, pool: Pool.Kept } })
  one.speak(true)
  listen(drone(true, 80))
  // exe: 0x43C48E..0x43C4B7 — three quarters at the set: 60, 99% of it 59.
  expect(one.told[0].now).toMatchObject({ gain: 0.59, rate: 0.9, pan: 100 })
  listen(drone(false, 0))
  expect(one.told[0].stopped).toBe(true)
  expect(one.told).toHaveLength(1)
})

test('R5 while somebody speaks every effect is at three quarters, the menu\'s too', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  one.speak(true)
  listen(blast({ x: 0, y: 0, z: 0 }))
  listen({ kind: 'chose', skill: 7 })
  listen({ kind: 'slammed', pig: 0, at: { x: 0, y: 0, z: 0 } })
  // exe: 0x43AB2D..0x43AB5D, and 0x43A8B9..0x43A8E7 in the panned entry —
  // 100 → 75, 90 → 67 (rounded down).
  expect(one.told.map((told) => told.first.gain)).toEqual([0.75, 0.67, 0.67, 0.67])
  // exe: 0x43CBB0 — what is kept is the volume after the cut: placing it again
  // neither lifts it nor cuts it twice.
  one.speak(false)
  one.ears.update(at(2))
  expect(one.told[3].now.gain).toBe(0.67)
})

test('R4 a sound with no channel is dropped, and the battle goes on', { tag: '@nodata' }, () => {
  const one = field((play) => (play.pool === Pool.World ? null : 12))
  const { listen } = createBattleAudio(one.ears)
  listen(blast({ x: 0, y: 0, z: 0 }))
  listen({ kind: 'healed', at: ON_THE_RIGHT, amount: 1, pig: 0 })
  expect(one.ears.heard().map(({ sound, channel }) => [sound, channel])).toEqual([
    ['E_1000P', null],
    ['P_SIGH', 12]
  ])
})

test('a mad pig\'s shriek waits for whatever is riding the pig', { tag: '@nodata' }, () => {
  const one = field()
  one.pigs.set(1, ON_THE_RIGHT)
  const { listen } = createBattleAudio(one.ears)
  const shriek = (pig: PigId): void => listen({ kind: 'madShriek', pig })
  shriek(0)
  shriek(0)
  // exe: 0x46D371 — nothing while the pig's own handle `[pig+0x20]` is taken.
  expect(one.told).toHaveLength(1)
  shriek(1)
  expect(one.told, 'another pig has its own').toHaveLength(2)
  one.told[0].ended = true
  shriek(0)
  expect(one.told).toHaveLength(3)
})

test('a pig\'s handle is free once any sound riding it is over, another still sounding', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  const shriek = (): void => listen({ kind: 'madShriek', pig: 0 })
  listen({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, amount: 10, pig: 0, blow: true })
  listen({ kind: 'slammed', pig: 0, at: { x: 0, y: 0, z: 0 } })
  shriek()
  expect(one.told, 'both still sound').toHaveLength(2)
  // exe: 0x43C912..0x43C919 — a channel let go puts −1 into its object's
  // `[obj+0x20]` without asking whose handle stands there, and the shriek asks
  // for that −1 alone (0x46D371..0x46D37B): the squeal ends, the thud goes on.
  one.told[0].ended = true
  shriek()
  expect(one.told).toHaveLength(3)
  // …the shriek has taken it again, and the older thud's end frees it again.
  shriek()
  expect(one.told, 'the shriek rides it now').toHaveLength(3)
  one.told[1].ended = true
  shriek()
  expect(one.told).toHaveLength(4)
})

test('a riding sound dropped for want of a channel neither takes the handle nor frees it', { tag: '@nodata' }, () => {
  let channel: number | null = null
  const one = field(() => channel)
  const { listen } = createBattleAudio(one.ears)
  const slam = (): void => listen({ kind: 'slammed', pig: 0, at: { x: 0, y: 0, z: 0 } })
  const shriek = (): void => listen({ kind: 'madShriek', pig: 0 })
  // exe: 0x43AAF5 — it leaves before 0x43AD01 writes the handle on the object.
  slam()
  expect(one.ears.ridden(ofPig(0))).toBe(false)
  channel = 4
  slam()
  channel = null
  slam()
  channel = 5
  shriek()
  expect(one.told, 'the second thud still rides the pig').toHaveLength(3)
  one.told[1].ended = true
  shriek()
  expect(one.told).toHaveLength(4)
})

test('a streaming canister hisses round and round, and stops with it', { tag: '@nodata' }, () => {
  const one = field()
  const audio = createBattleAudio(one.ears)
  audio.gasHissing([7])
  audio.gasHissing([7, 8])
  // exe: 0x4365EC — BG_GAS at 100/100, looping (argument 4 is 1), argument 5
  // at −1 and the canister as its object: one sound a canister.
  expect(one.told.map((told) => [told.name, told.first.loop, told.first.pool])).toEqual([
    ['BG_GAS', true, Pool.Kept],
    ['BG_GAS', true, Pool.Kept]
  ])
  audio.gasHissing([8])
  expect(one.told.map((told) => told.stopped)).toEqual([true, false])
})

test('a round\'s squeal stays where the pig was hit, and any other goes with it', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  const hurt = { kind: 'damaged', at: { x: 0, y: 0, z: 0 }, amount: 10, pig: 0, blow: true } as const
  listen({ ...hurt, round: true })
  listen(hurt)
  // exe: 0x478885 — arguments 4..8 all 0; 0x477D87 — argument 7 the pig.
  expect(one.ears.heard().map(({ riding }) => riding)).toEqual([false, true])
  expect(one.told.map((told) => told.first.pool)).toEqual([Pool.Ring, Pool.World])
})

test('the battle put away cuts everything still sounding', { tag: '@nodata' }, () => {
  const one = field()
  const { listen } = createBattleAudio(one.ears)
  listen(blast(FAR))
  listen({ kind: 'slammed', pig: 0, at: { x: 0, y: 0, z: 0 } })
  one.ears.silence()
  // exe: 0x43C430 at 0x47E466 — the level loop's exit stops every channel.
  expect(one.told.map((told) => told.stopped)).toEqual([true, true])
})

test('how each cue stands in the world is its call site\'s own', { tag: '@nodata' }, () => {
  /** Every cue's place, by the arguments its call site passes. */
  const placed = (place: Place): string[] =>
    Object.entries(BATTLE_SOUNDS)
      .filter(([, cue]) => cue.place === place)
      .map(([moment]) => moment)
      .sort()
  // exe: anim/sound-placement.md § The table — argument 7, the object that
  // makes it: the pig.
  expect(placed(Place.Riding)).toEqual(
    [
      'jump', // 0x4708F7
      'ready', // 0x4725FF
      'sick', // 0x47262C
      'sickSheltered', // 0x4725B4
      'land', // 0x470B0C, 0x4719DC
      'slammed', // 0x4AA08F
      'wetSqueal', // 0x470FB9
      'wetSqueal2',
      'ejected', // 0x46FD3D
      'targetSqueal', // 0x497F06
      'squeal', // 0x477D87, 0x477B04, 0x477C12, 0x47843F, 0x4779F5
      'squeal2',
      'bladeSqueal', // 0x476097
      'bladeSqueal2',
      'dropletSqueal', // 0x477EA5
      'dropletSqueal2',
      'knockSqueal', // 0x47612F
      'knockSqueal2',
      'mad1', // 0x46D3B5
      'mad2',
      'sickDying', // 0x46F920
      'flame', // 0x479E3C
      'swampSqueal', // 0x468A0A..0x468AA3
      'swampSqueal2'
    ].sort()
  )
  // exe: the same — argument 4 at 1 and argument 5 at −1.
  expect(placed(Place.RidingKept)).toEqual(['gasHiss']) // 0x4365EC
  expect(DRONE.place).toBe(Place.RidingKept) // 0x49D001
  // …argument 5 at 0xFFFF, which as a dword is not −1.
  expect(MOTOR.place).toBe(Place.Riding) // 0x43FADC, 0x43FCFB
  // exe: the same — argument 6 at 2, no object: the bangs, the single shots
  // and a few of the pig's own.
  expect(placed(Place.World)).toEqual(
    [
      'blast', // 0x432998..0x43555A
      'bombBlast', // 0x4341A0
      'fireBombBurst', // 0x434270
      'fireRainShellBlast', // 0x4345CD
      'shellBlast', // 0x434934, 0x434D69
      'shockBounce', // 0x434CDE
      'jetpackBurst', // 0x434E68
      'sacrifice', // 0x47CBCF
      'deathSplash', // 0x468950..0x468AA3
      'hullClang', // 0x49C744
      'pistol', // 0x47A26F
      'rifle', // 0x47A32B
      'sniper', // 0x47A501
      'shotgun', // 0x47A7AB
      'rocket', // 0x47AA49
      'guided', // 0x47AB40
      'homing', // 0x47B01B
      'mortar', // 0x47ADE7
      'bazooka', // 0x47AEA3, 0x47B143
      'airburst', // 0x47AF5F
      'artillery', // 0x47B499, 0x47B564
      'jetpack', // 0x47C72A
      'mineLaid', // 0x47B2F6
      'healHands', // 0x47BE11, 0x47BF68
      'laugh1', // 0x47C4F1
      'laugh2',
      'laugh3',
      'airliftWhistle' // 0x469574
    ].sort()
  )
  // exe: the panned entry 0x43A780, which places nothing: the plane 0x46606B
  // and 0x4678D6, the run-out 0x490049, the skill menu shut by its gate 0x493555
  // and by the turn's end 0x49449D; the menu's own 0x492A5F, 0x4930BF,
  // 0x493355, 0x49336E, 0x4934D8 with argument 8 at 2.
  expect(placed(Place.Flat)).toEqual(['clockOut', 'menuShut', 'menuShutTurnEnd', 'plane'])
  expect(placed(Place.FlatWorld)).toEqual(['choseOpen', 'choseSelect', 'menuCancel', 'menuMove', 'menuOpen'])
  // exe: 0x47A41F, 0x47A5BD, 0x47A6B2, 0x47B62F — a gun that fires a burst
  // passes no argument 6: its reports take the 2D ring and cut one another.
  for (const gun of [8, 9, 10, 45]) {
    const barrel = BARREL_SOUND[gun]
    if (barrel === null) throw new Error(`skill ${gun} makes no report`)
    expect(BATTLE_SOUNDS[barrel].place, `skill ${gun}`).toBe(Place.Point)
  }
  // exe: 0x468A70, 0x468A91 — the gibbing's two sounds pass 1; nothing else on the
  // ring does.
  const priorities = Object.entries(BATTLE_SOUNDS).filter(([, cue]) => cue.priority !== undefined)
  expect(priorities.map(([moment, cue]) => [moment, cue.priority])).toEqual([['gibStab', 1], ['gibFart', 1]])
})

test('a sound from nowhere is not played', { tag: '@nodata' }, () => {
  const one = field()
  one.ears.play({ sound: 'P_SIGH', volume: 100, pitch: 100, place: Place.Point }, ofPig(99))
  expect(one.told).toEqual([])
})
