// PHASE 002 (audio) — EIGHT SOUNDS AT THE EXE'S OWN VOLUME AND PITCH (#1333): the
// pig in and out of the water, the squeal by the arm that struck, a blade on a
// disguise, a round's end on a building, a mine laid — and the camera that shakes
// by the SOUND of a bang. From the engine's event, or from the engine itself, to
// what `Sound::Play` is asked for. Pure, no Electron. The menu's opening is in
// `momentSounds.spec.ts`, a crate's landing in `silentMoments.spec.ts`.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import { HEAL_EFFECT_ID, LOB_EFFECT_ID } from '../src/lib/game/blast'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { scorch } from '../src/lib/game/droplet'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { DROPLET, lobOf } from '../src/lib/game/grenade'
import { die } from '../src/lib/game/health'
import { SKILL } from '../src/lib/game/skills'
import { createStrikes } from '../src/lib/game/strikes'
import { BATTLE_SOUNDS, createBattleSounds } from '../src/renderer/src/audio/battle'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Place, createEars, ofPig } from '../src/renderer/src/audio/ears'
import type { Ask, From } from '../src/renderer/src/audio/ears'
import { listen } from '../src/renderer/src/three/battle/listeners'
import type { SceneListeners } from '../src/renderer/src/three/battle/listeners'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { soundWorld } from '../src/renderer/src/three/battle/soundWorld'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'
import { earsThat, tellingBank } from './listening'
import { CAP, pressFire, twoSappers } from './twoSappers'
import { INLAND, SHORE, scene, swimming } from './waterScene'
import type { Scene } from './waterScene'

const HERE = { x: 0, y: 0, z: 0 }

interface Asked extends Ask {
  from: From
}

/** Everything these events ask to have played. */
const askedOf = (events: readonly BattleEvent[]): Asked[] => {
  const asked: Asked[] = []
  const audio = createBattleAudio(earsThat((ask, from) => void asked.push({ ...ask, from })))
  for (const event of events) audio.listen(event)
  return asked
}

/** Enough plays that every pitch of a roll of 32 has come up. */
const MANY = 2000
const SQUEALS = ['P_SQUEA1', 'P_SQUEA2']

/** The one volume, the lowest and the highest pitch, and the samples, of `event`
 * played over and over: its squeals alone. */
const squealsOf = (event: BattleEvent): { names: string[]; volumes: number[]; low: number; high: number; asked: Asked[] } => {
  const asked = askedOf(Array.from({ length: MANY }, () => event)).filter(({ sound }) => SQUEALS.includes(sound))
  expect(asked, 'one squeal a blow').toHaveLength(MANY)
  const pitches = asked.map(({ pitch }) => pitch)
  return {
    names: [...new Set(asked.map(({ sound }) => sound))].sort(),
    volumes: [...new Set(asked.map(({ volume }) => volume))],
    low: Math.min(...pitches),
    high: Math.max(...pitches),
    asked
  }
}

const pigAt = (id: number, z: number, over: Partial<Pig> = {}): Pig =>
  ({
    id,
    name: `PIG ${id}`,
    holding: null,
    carrying: [],
    position: { x: 0, y: 0, z },
    body: NO_BODY,
    heading: 0,
    health: 100,
    hidden: false,
    gone: false,
    ...over
  }) as unknown as Pig

/** What a whole swing of the knife says over `target`, the blade on its body. */
const stabbed = (target: Pig): BattleEvent[] => {
  const heard: BattleEvent[] = []
  const swinger = pigAt(0, 0, { holding: 2, carrying: [{ skill: 2, amount: 9 }] })
  const strikes = createStrikes(
    {
      pigs: () => [swinger, target],
      targets: [],
      present: () => true,
      training: false,
      pose: { boneToWorld: () => ({ ...target.position }) },
      clips: Array.from({ length: 100 }, (_, index) => ({ frameCount: index === 21 ? 48 : 36 }))
    },
    (event) => heard.push(event)
  )
  strikes.begin(swinger)
  for (let step = 0; step < 200 && strikes.running(); step++) strikes.update(FRAME_SECONDS, swinger)
  return heard
}

const only = <K extends BattleEvent['kind']>(events: readonly BattleEvent[], kind: K): Extract<BattleEvent, { kind: K }> => {
  const found = events.filter((one): one is Extract<BattleEvent, { kind: K }> => one.kind === kind)
  expect(found, kind).toHaveLength(1)
  return found[0]
}

test.describe('R2 the acting pig and the water', () => {
  /** What the pig's own movement plays from here on, the footsteps apart. */
  const listening = (one: Scene): { played: Ask[]; step: () => void } => {
    const played: Ask[] = []
    const sounds = createBattleSounds(earsThat((ask) => void played.push(ask)))
    const follow = (): void => {
      const { loco } = one.engine.battle.view()
      sounds.follow(loco, loco.swimming)
    }
    follow()
    return {
      played,
      step: () => {
        one.step()
        follow()
      }
    }
  }
  const walkTill = (one: Scene, step: () => void, wet: boolean): void => {
    one.engine.battle.setIntent(1, 0, true)
    for (let k = 0; swimming(one) !== wet; k++) {
      if (k > CAP) throw new Error('the pig never crossed the shore')
      step()
    }
  }

  test('WHEN it walks in THEN FT_WATER at 100/100, once, where it stands', { tag: '@nodata' }, () => {
    const one = scene(SHORE + 300, { facing: 'water' })
    const { played, step } = listening(one)
    walkTill(one, step, true)
    // exe: water/splash.md, 0x470272 — sound 0x19 at 100/100; index 25 of
    // Audio/sfxday.srl is FT_WATER. No object of its own: a point on the ring.
    expect(played).toEqual([{ sound: 'FT_WATER', volume: 100, pitch: 100, place: Place.Point }])
  })

  test('WHEN it swims ashore THEN the same again', { tag: '@nodata' }, () => {
    const one = scene(SHORE - 300)
    one.step()
    expect(swimming(one)).toBe(true)
    const { played, step } = listening(one)
    walkTill(one, step, false)
    // exe: 0x46BE16 — the step ashore; 0x46BF86, the lift off, passes the same.
    expect(played).toEqual([{ sound: 'FT_WATER', volume: 100, pitch: 100, place: Place.Point }])
  })

  test('WHEN it stays on dry ground THEN nothing', { tag: '@nodata' }, () => {
    const one = scene(INLAND)
    const { played, step } = listening(one)
    one.engine.battle.setIntent(1, 0, true)
    for (let k = 0; k < 60; k++) step()
    expect(played).toEqual([])
  })
})

test.describe('R4 the squeal of the arm that struck', () => {
  test('a bullet squeals at 100/100, where the pig was hit', { tag: '@nodata' }, () => {
    const got = squealsOf({ kind: 'damaged', at: HERE, amount: 10, pig: 1, blow: true, round: true })
    // exe: 0x478885 — 0x59 + (rand & 1) at volume 100, pitch 100, no object.
    expect(got).toMatchObject({ names: SQUEALS, volumes: [100], low: 100, high: 100 })
    expect(got.asked[0]).toMatchObject({ place: Place.Point, from: HERE })
  })

  for (const [what, kind] of [
    ['a living pig', 'damaged'],
    ['a dead one', 'squealed']
  ] as const) {
    test(`a blade on ${what} squeals at 90, pitch 100 to 115, and the squeal rides the pig`, { tag: '@nodata' }, () => {
      const struck = pigAt(1, 100)
      if (kind === 'squealed') die(struck)
      const got = squealsOf(only(stabbed(struck), kind))
      // exe: 0x476079..0x476097 — volume 90, pitch 100 + (rand & 15), argument 7 the pig.
      expect(got).toMatchObject({ names: SQUEALS, volumes: [90], low: 100, high: 115 })
      expect(got.asked[0]).toMatchObject({ place: Place.Riding, from: ofPig(1) })
    })
  }

  test('a fire-rain droplet squeals at 100/100, riding the pig', { tag: '@nodata' }, () => {
    const row = lobOf(DROPLET)
    if (row === null) throw new Error('the droplet has no row')
    const events: BattleEvent[] = []
    scorch(pigAt(1, 100), HERE, row, { training: false }, (event) => events.push(event), undefined)
    const got = squealsOf(only(events, 'damaged'))
    // exe: movement/pig-onhit.md, 0x477E51..0x477EA5 — volume 100, pitch 100, the pig.
    expect(got).toMatchObject({ names: SQUEALS, volumes: [100], low: 100, high: 100 })
    expect(got.asked[0]).toMatchObject({ place: Place.Riding, from: ofPig(1) })
  })

  test('UNCHANGED: any other arm squeals at 70/100, riding the pig', { tag: '@nodata' }, () => {
    const got = squealsOf({ kind: 'damaged', at: HERE, amount: 10, pig: 1, blow: true })
    // exe: 0x4779F5, 0x477B04, 0x477C12, 0x477D87, 0x47843F — volume 0x46, pitch 0x64.
    expect(got).toMatchObject({ names: SQUEALS, volumes: [70], low: 100, high: 100 })
    expect(got.asked[0]).toMatchObject({ place: Place.Riding, from: ofPig(1) })
  })
})

test('R5 a blade that knocks on a disguised pig is the wood and a low squeal, pitch 90 to 121', { tag: '@nodata' }, () => {
  const events = stabbed(pigAt(1, 100, { hidden: true }))
  expect(events.some((one) => one.kind === 'damaged' || one.kind === 'squealed')).toBe(false)
  const knock = only(events, 'struckWood')
  // exe: 0x4760F1 — 26 FT_WOOD at 100/100; 0x47612F — 0x59 + (rand & 1) at volume 40,
  // pitch 90 + (rand & 31), argument 7 the pig.
  const [wood, squeal, ...more] = askedOf([knock])
  expect(more).toEqual([])
  expect(wood).toMatchObject({ sound: 'FT_WOOD', volume: 100, pitch: 100 })
  expect(squeal).toMatchObject({ place: Place.Riding, from: ofPig(1) })
  expect(squealsOf(knock)).toMatchObject({ names: SQUEALS, volumes: [40], low: 90, high: 121 })
})

test('R6 a round that ends on something hard is I_BUILD at 100/100 every time', { tag: '@nodata' }, () => {
  const landed: BattleEvent = { kind: 'shotLanded', at: HERE, hit: 'hard', ownSound: false }
  const asked = askedOf(Array.from({ length: 200 }, () => landed))
  // exe: 0x438351..0x438371 — sound 0x1B at 0x64, 0x64, no roll; index 27 of
  // Audio/sfxday.srl is I_BUILD.
  expect([...new Set(asked.map(({ sound, volume, pitch }) => `${sound} ${volume}/${pitch}`))]).toEqual(['I_BUILD 100/100'])
})

test.describe('R7 the shake rides the bang\'s sound', () => {
  /** Real ears, the camera at the origin: what each sound shakes the camera by. */
  const shaken = (events: readonly BattleEvent[], channel?: () => number | null): { shakes: number[]; sounds: string[] } => {
    const { bank, told } = tellingBank(channel)
    const shakes: number[] = []
    const ears = createEars(() => bank, { speaking: () => false })
    ears.attend({
      listener: () => ({ at: HERE, yaw: 0 }),
      acting: () => 0,
      where: () => HERE,
      shake: (amount) => void shakes.push(amount)
    })
    const audio = createBattleAudio(ears)
    for (const event of events) audio.listen(event)
    return { shakes, sounds: told.map(({ name }) => name) }
  }
  const bang = (z: number): BattleEvent => ({ kind: 'blasted', at: { x: 0, y: 0, z }, effect: LOB_EFFECT_ID, radius: 1, force: 1 })

  test('E_1 shakes by half the falloff at the place, and by 1 at the least, however far', { tag: '@nodata' }, () => {
    const got = shaken([bang(0), bang(8192), bang(10000), bang(16384), bang(60000)])
    expect(got.sounds).toEqual(['E_1', 'E_1', 'E_1', 'E_1', 'E_1'])
    // exe: 0x43ADDD..0x43AE06 — the falloff there, 100, 75, 62, 0 and 0
    // (0x43ADA5..0x43ADDA), halved toward zero and held to 1.
    expect(got.shakes).toEqual([50, 37, 31, 1, 1])
  })

  test('so does E_1000P, and a bang no blast raises, whatever its own volume', { tag: '@nodata' }, () => {
    const shell = shaken([{ kind: 'gasPopped', at: HERE, skill: SKILL.GAS_SHELL }])
    expect(shell).toEqual({ sounds: ['E_1000P'], shakes: [50] })
    const crate = shaken([{ kind: 'crateBurst', at: HERE, drum: false }])
    // A crate's E_1 is asked for at 80: the shake is the falloff's alone.
    expect(crate).toEqual({ sounds: ['E_1'], shakes: [50] })
  })

  test('no other sound shakes it, nor a blast that plays none of its own', { tag: '@nodata' }, () => {
    // exe: 0x43ADDD — the index is 12 or 13, or the call is passed by.
    const got = shaken([
      { kind: 'shotLanded', at: HERE, hit: 'hard', ownSound: false },
      { kind: 'mineTripped', at: HERE },
      { kind: 'menuOpened', first: null },
      { kind: 'blasted', at: HERE, effect: LOB_EFFECT_ID, radius: 1, force: 1, quiet: true },
      { kind: 'blasted', at: HERE, effect: HEAL_EFFECT_ID, radius: 1, force: 0 }
    ])
    expect(got.sounds).toEqual(['I_BUILD', 'L_MINETR', 'S_OPEN'])
    expect(got.shakes).toEqual([])
  })

  test('a bang dropped for want of a channel does not shake it', { tag: '@nodata' }, () => {
    // exe: 0x43AAF5 — Sound::Play leaves before it comes to the falloff.
    expect(shaken([bang(0)], () => null).shakes).toEqual([])
  })

  test('the blast\'s event alone moves nothing: the scene shakes off the sound', { tag: '@nodata' }, () => {
    const bus = createBus()
    const shakes: unknown[] = []
    // The blast needs none of the scene's other parts.
    listen({ bus, chase: { shake: (by: unknown) => void shakes.push(by) } } as unknown as SceneListeners)
    bus.emit(bang(0))
    // exe: 0x4A0520 has one caller, 0x43AE06.
    expect(shakes).toEqual([])
  })

  test('the sound\'s shake reaches the camera, but not in a network game', { tag: '@nodata' }, () => {
    const shakes: number[] = []
    const core = { chase: { shake: (by: number) => void shakes.push(by) } } as unknown as SceneCore
    soundWorld(core, false).shake(37)
    // exe: frontend/network-game-flag.md, 0x4A0520 — with [0x51ABC8] up it writes nothing.
    soundWorld(core, true).shake(50)
    expect(shakes).toEqual([37])
  })

  test('the camera rattles by up to twice the amount, two less a frame, the last bang over the one before', { tag: '@nodata' }, () => {
    const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
    const chase = createChase(lens, terrain(() => 0))
    const eye = { x: 0, y: -2000, z: 0 }
    const look = { x: 1000, y: 0, z: 0 }
    chase.seat(eye, look, null)
    const still = lens.position.clone()
    const random = Math.random
    /** How far off its seat one frame throws the lens, every roll at its top. */
    const off = (): number => {
      chase.seat(eye, look, FRAME_SECONDS)
      return Math.round(lens.position.x - still.x)
    }
    Math.random = () => 1
    try {
      chase.shake(50)
      // exe: 0x4A0520 — the amplitude is twice what it is handed, the decay 2 a frame.
      expect([off(), off(), off()]).toEqual([100, 98, 96])
      // exe: the same — written over what stood there, the smaller over the greater.
      chase.shake(1)
      expect([off(), off(), off()]).toEqual([2, 0, 0])
    } finally {
      Math.random = random
    }
  })
})

test.describe('R8 a mine laid is heard', () => {
  /** What is asked for from the press until `skill`'s charge is down and armed. */
  const laid = (skill: number): { one: ReturnType<typeof twoSappers>; clicks: () => Asked[] } => {
    const one = twoSappers()
    one.heard.length = 0
    pressFire(one, skill)
    return { one, clicks: () => askedOf(one.heard).filter(({ sound }) => sound === 'L_MINETR') }
  }
  const until = (one: ReturnType<typeof twoSappers>, done: () => boolean): void => {
    for (let k = 0; !done(); k++) {
      if (k > CAP) throw new Error('not in a minute')
      one.engine.update(1 / 60)
    }
  }

  for (const [skill, name] of [
    [35, '35 MINE'],
    [36, '36 ANTI-P MINE']
  ] as const) {
    test(`${name}: L_MINETR at 100/100 as it goes down, at the pig, and again when it arms`, { tag: '@nodata' }, () => {
      const { one, clicks } = laid(skill)
      expect(clicks(), 'not at the press').toEqual([])
      until(one, () => clicks().length > 0)
      // exe: 0x47B2F6 — sound 0x28 at 100/100, argument 6 at 2, a positional channel, at
      // the pig that lays it; index 40 of Audio/sfxday.srl is L_MINETR.
      const [down] = clicks()
      expect(down).toMatchObject({ sound: 'L_MINETR', volume: 100, pitch: 100, place: Place.World })
      const { x, z } = one.able.position
      expect(down.from).toMatchObject({ x, z })
      expect(one.heard.some((event) => event.kind === 'mineArmed')).toBe(false)
      until(one, () => one.heard.some((event) => event.kind === 'mineArmed'))
      // exe: 0x43699D — the arming's own.
      expect(clicks().map(({ place }) => place)).toEqual([Place.World, BATTLE_SOUNDS.mine.place])
    })
  }

  test('37 TNT goes down with no such sound', { tag: '@nodata' }, () => {
    const { one, clicks } = laid(SKILL.TNT)
    until(one, () => one.engine.snapshot().lobs.length > 0)
    // exe: 0x47B2F6 stands on the mines' arm alone.
    expect(clicks()).toEqual([])
  })
})
