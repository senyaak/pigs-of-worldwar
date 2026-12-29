// A TURNING GUN'S MOTOR: turning or tilting a BIG_GUN or a PILLBOX runs a
// tank-engine loop that rises while it moves and fades when it stops
// (lib/game/gunMotor.ts, lib/game/motorRamp.ts, wired by lib/game/battle/gun.ts
// and heard through audio/battleAudio.ts). Driven through the real `turnGun`,
// `tiltBarrel` and sights on a flat map.
//
// Every number here is `objects/buildings.md` § The motor in the disasm repo:
// the building's update 0x43F970, kinds 0 and 3 only (0x43F99D), its turn ramp
// 0x43F9A6..0x43FBCD and its aim ramp 0x43FBD0..0x43FDAA. R2, the jump a weapon
// taken up makes the barrel, is `objects/barrels.md` § What moves the angle
// (0x46927C, 0x469281) and § The motor's key the jumps raise.

import { test, expect } from '@playwright/test'

import { tiltBarrel, turnGun } from '../src/lib/game/battle/gun'
import { advanceHands } from '../src/lib/game/battle/hands'
import type { BattleCore } from '../src/lib/game/battle/core'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { MotorAxis, createGunMotors } from '../src/lib/game/gunMotor'
import type { GunMotors } from '../src/lib/game/gunMotor'
import { HandRow } from '../src/lib/game/handRow'
import { createHiddenBarrel } from '../src/lib/game/hiddenBarrel'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountBarrel } from '../src/lib/game/mounts'
import { ObstacleField } from '../src/lib/game/obstacles'
import { createOwnAim } from '../src/lib/game/ownAim'
import { NOTHING_HIT } from '../src/lib/game/scopeRay'
import { NO_PAIRS } from '../src/lib/game/controls'
import { createSights } from '../src/lib/game/sights'
import { STILL_STICK } from '../src/lib/game/stick'
import { SKILL } from '../src/lib/game/skills'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { Ask } from '../src/renderer/src/audio/ears'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { quietGate, standing } from './quietGate'
import { earsThat } from './listening'

const record = (name: string): MapObject =>
  ({
    id: 1,
    name,
    type: 0,
    x: 0,
    y: 176,
    z: 0,
    yaw: 0.3,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 512, y: 352, z: 256 },
    contents: null
  }) as unknown as MapObject

type Motor = Extract<BattleEvent, { kind: 'gunMotor' }>

interface Scene {
  core: BattleCore
  gun: Building
  gunner: Pig
  motors: GunMotors
  heard: Motor[]
  sights: ReturnType<typeof createSights>
}

/** A gunner seated in a building of this name, alone on a flat map. */
const scene = (name = 'BIG_GUN'): Scene => {
  const objects = [record(name)]
  const query = terrain(() => 0)
  const game = new Game({
    players: [{ name: 'A', pigNames: ['gunner'] }],
    spawns: [{ x: 4000, z: 0, heading: 0 }]
  })
  const gunner = game.players[0].pigs[0]
  const indoors = createIndoors(objects, () => {}, () => 0)
  const gun = indoors.all()[0]
  indoors.seat(gunner, gun, createLocomotion(query, gunner.position.x, gunner.position.z, gunner.heading))
  const heard: Motor[] = []
  const emit = (event: BattleEvent): void => {
    if (event.kind === 'gunMotor') heard.push(event)
  }
  const sights = createSights()
  const core = {
    game,
    query,
    scenery: { obstacles: new ObstacleField(objects), remaining: () => [] },
    indoors,
    tumbles: { aloft: () => false, fling: () => {} },
    corpses: { playingOut: () => false },
    everyone: () => game.players.flatMap((player) => player.pigs),
    intent: { walk: 0, turn: 0, walkKeys: false },
    stick: { now: STILL_STICK, last: STILL_STICK },
    sights,
    ownAim: createOwnAim(),
    attack: { striking: () => false },
    state: { holding: null, ...standing() },
    emit,
    hiddenBarrel: createHiddenBarrel(),
    training: false
  } as unknown as BattleCore
  const motors = createGunMotors({ mounts: () => indoors.all() }, emit)
  return { core, gun, gunner, motors, heard, sights }
}

/** One exe frame of the battle: the turn key as `turn` says, then the
 * building's update. */
const turnFrame = ({ core, gun, motors }: Scene, turn: number): void => {
  turnGun(core, gun, turn, FRAME_SECONDS)
  motors.update(FRAME_SECONDS)
}

/** The turn motor's last word: its volume and pitch, or null once stopped. */
const turnLevel = (heard: readonly Motor[]): { volume: number; pitch: number } | null => {
  const last = heard.filter((one) => one.axis === MotorAxis.Turn).at(-1)
  if (last === undefined || !last.playing) return null
  return { volume: last.volume, pitch: last.pitch }
}

test.describe('R1 the motor', () => {
  test('WHEN a BIG_GUN starts turning THEN EN_TANK starts looping at volume 0 and pitch 0x32', { tag: '@nodata' }, () => {
    const one = scene()
    turnFrame(one, 1)
    // exe: objects/buildings.md, 0x43FADC — Sound::Play(0x0B, volume 0, pitch 0x32,
    // repeat) on the first frame of the turn bits with nothing playing.
    expect(one.heard).toEqual([{ kind: 'gunMotor', gun: one.gun.id, axis: MotorAxis.Turn, playing: true, volume: 0, pitch: 0x32 }])
    const asks: Ask[] = []
    const audio = createBattleAudio(earsThat((ask) => void asks.push(ask)))
    for (const event of one.heard) audio.listen(event)
    // exe: 0x43FADC — index 0x0B of Audio/sfxday.srl is EN_TANK; volume and pitch
    // are percentages, 100 nominal.
    expect(asks).toEqual([expect.objectContaining({ sound: 'EN_TANK', volume: 0, pitch: 50, loop: true })])
  })

  test('WHEN it keeps turning THEN the volume rises 5 a frame to 100 and the pitch 4 a frame to 150', { tag: '@nodata' }, () => {
    const one = scene()
    const levels: { volume: number; pitch: number }[] = []
    for (let frame = 0; frame < 30; frame++) {
      turnFrame(one, 1)
      const level = turnLevel(one.heard)
      if (level === null) throw new Error(`the motor stopped on frame ${frame} of the turn`)
      levels.push(level)
    }
    for (const [frame, level] of levels.entries()) {
      // exe: objects/buildings.md, 0x43FB34..0x43FB58 — volume 5 × min(held, 20);
      // 0x43FB5D..0x43FB8B — pitch 0x32 + 4 × min(held, 25), held 0 on the first frame.
      expect(level, `frame ${frame}`).toEqual({ volume: 5 * Math.min(frame, 20), pitch: 0x32 + 4 * Math.min(frame, 25) })
    }
    // exe: 0x43FB50 — so 100 from the 21st frame, 150 from the 26th.
    expect(levels[20]).toEqual({ volume: 100, pitch: 130 })
    expect(levels[25]).toEqual({ volume: 100, pitch: 150 })
    expect(one.heard.filter((event) => event.playing && event.volume === 0).length, 'one start').toBe(1)
  })

  test('WHEN it stops THEN volume and pitch fall back the same way and the loop stops 25 frames later', { tag: '@nodata' }, () => {
    const one = scene()
    for (let frame = 0; frame < 30; frame++) turnFrame(one, 1)
    const fade: ({ volume: number; pitch: number } | null)[] = []
    for (let frame = 0; frame < 27; frame++) {
      turnFrame(one, 0)
      fade.push(turnLevel(one.heard))
    }
    for (let t = 0; t < 25; t++) {
      // exe: objects/buildings.md, 0x43F9C0..0x43F9F4 — the fade counter is
      // 25 − min(held, 25) on the release frame, then counts up; 0x43FA2D..0x43FA53 —
      // volume 5 × (20 − min(t, 20)); 0x43FA58..0x43FA8D — pitch 150 − 4 × min(t, 25).
      expect(fade[t], `frame ${t} of the fade`).toEqual({ volume: 5 * (20 - Math.min(t, 20)), pitch: 150 - 4 * t })
    }
    // exe: 0x43FA10..0x43FA22 — at 25 the loop is stopped and its handle goes.
    expect(fade[25], 'stopped 25 frames after the release').toBeNull()
    expect(one.heard.at(-1)).toEqual(expect.objectContaining({ axis: MotorAxis.Turn, playing: false }))
    let stopped = 0
    const audio = createBattleAudio(
      earsThat(() => ({ tune: () => {}, stop: () => void stopped++, done: () => stopped > 0 }))
    )
    for (const event of one.heard) audio.listen(event)
    expect(stopped, 'the loop the motor started is the one stopped').toBe(1)
  })

  test('…and a press during the fade picks the pitch up where it is, the same loop', { tag: '@nodata' }, () => {
    const one = scene()
    for (let frame = 0; frame < 30; frame++) turnFrame(one, 1)
    for (let frame = 0; frame < 10; frame++) turnFrame(one, 0)
    // t = 9 on the last frame of the fade: pitch 150 − 36 = 114.
    expect(turnLevel(one.heard)).toEqual({ volume: 55, pitch: 114 })
    turnFrame(one, 1)
    // exe: objects/buildings.md, 0x43FAEF..0x43FB21 — held = 25 − min(t, 25) = 16
    // with the loop still sounding: volume 5 × 16, pitch 0x32 + 4 × 16, no new start.
    expect(turnLevel(one.heard)).toEqual({ volume: 80, pitch: 114 })
    expect(one.heard.filter((event) => event.playing && event.volume === 0).length, 'no second start').toBe(1)
  })

  test('…a quarter of a request that turns nothing raises nothing, and a PILLBOX runs it too', { tag: '@nodata' }, () => {
    const one = scene()
    // exe: objects/buildings.md, 0x4402DD — the request over four toward zero;
    // nought returns before the bits are raised (0x4402F2). A request of 0x20 × 0.1
    // = 3 is nought over four.
    turnFrame(one, 0.1)
    expect(one.heard).toEqual([])
    const pillbox = scene('PILLBOX')
    turnFrame(pillbox, 1)
    // exe: 0x43F99D — kind 3, PILLBOX, runs the update's motor like kind 0.
    expect(pillbox.heard).toEqual([expect.objectContaining({ axis: MotorAxis.Turn, playing: true, volume: 0, pitch: 0x32 })])
  })

  test('…and a building of any other kind runs none, whatever its keys', { tag: '@nodata' }, () => {
    const one = scene('M_TENT1')
    for (let frame = 0; frame < 5; frame++) {
      one.gun.motorKeys.add(MotorAxis.Turn)
      one.gun.motorKeys.add(MotorAxis.Aim)
      one.motors.update(FRAME_SECONDS)
    }
    // exe: objects/buildings.md, 0x43F990..0x43F9A0 — only kinds 0 and 3 reach the
    // ramps; every kind's keys are cleared at the end (0x43FDC7).
    expect(one.heard).toEqual([])
    expect(one.gun.motorKeys.size).toBe(0)
  })

  test('WHEN the gun is tilted instead of turned THEN the same loop runs on its own, from the aim keys', { tag: '@nodata' }, () => {
    const one = scene('PILLBOX')
    // 45 HEAVY M-GUN, the pillbox's own (weapons/emplaced.md): its record aims.
    const holding = 45
    one.core.state.holding = holding
    one.core.ownAim.draw(one.gunner, holding, true)
    one.sights.rearm(holding, [-0x200, 0x200])
    const aimFrame = (push: number): void => {
      one.sights.push(push)
      one.sights.advance({ holding, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: FRAME_SECONDS, barrel: [-0x200, 0x200], ray: NOTHING_HIT })
      tiltBarrel(one.core, one.gunner)
      one.motors.update(FRAME_SECONDS)
    }
    aimFrame(1)
    // exe: objects/buildings.md, 0x43FCFB — the aim bits 0x30 start a loop of their
    // own, Sound::Play(0x0B, volume 0, pitch 0x32), into [+0x13C].
    expect(one.heard).toEqual([{ kind: 'gunMotor', gun: one.gun.id, axis: MotorAxis.Aim, playing: true, volume: 0, pitch: 0x32 }])
    // Up to the stop and held against it: `Building::ChangeAim` raises the bits
    // by the sign of the change after its clamp (weapons/emplaced.md, 0x440258..
    // 0x44026D), so the motor goes on rising with the barrel still.
    for (let frame = 1; frame < 200; frame++) aimFrame(1)
    expect(one.sights.angle(), 'at the stop').toBe(0x200)
    expect(one.heard.at(-1)).toEqual(expect.objectContaining({ axis: MotorAxis.Aim, playing: true, volume: 100, pitch: 150 }))
    // …and the turn's own loop never started.
    expect(one.heard.some((event) => event.axis === MotorAxis.Turn)).toBe(false)
  })

  test('…and a weapon that does not aim hands nothing on, and raises nothing', { tag: '@nodata' }, () => {
    const one = scene('PILLBOX')
    one.core.state.holding = SKILL.SKIP_TURN
    one.sights.push(1)
    one.sights.advance({ holding: SKILL.SKIP_TURN, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: FRAME_SECONDS, ray: NOTHING_HIT })
    tiltBarrel(one.core, one.gunner)
    one.motors.update(FRAME_SECONDS)
    // exe: weapons/emplaced.md, 0x4401F8..0x440200 — record +0x15 nought: the angle
    // levelled and no bit raised.
    expect(one.heard).toEqual([])
  })
})

/** Every system the hands step that R2 does not watch: each of its methods
 * answers null — nothing running, nothing settled, nothing firing. */
const idle = new Proxy({}, { get: () => () => null })

/** One exe frame of the battle's hands for the gunner holding `holding`, its
 * aim keys pushing `push`: the real `advanceHands` (where a change of hand
 * readies the barrel), then `tiltBarrel`, then the building's update. */
const handsFrame = (one: Scene, holding: Pig['holding'], push = 0): void => {
  const core = Object.assign(one.core, {
    ...quietGate(),
    indoors: one.core.indoors,
    anim: idle,
    swings: idle,
    heals: idle,
    pockets: idle,
    hides: idle,
    sacrifice: idle,
    firstAid: idle,
    shockwave: idle,
    airStrike: idle,
    attack: idle,
    homingAim: idle,
    grenades: idle,
    shots: idle,
    scopeEye: idle,
    dropIn: idle,
    computerTurn: () => false,
    clips: []
  })
  core.state.handRow = HandRow.Blade
  core.state.readying = 0
  one.gunner.holding = holding
  one.sights.push(push)
  advanceHands(core, one.gunner, FRAME_SECONDS, 0, mountBarrel(one.gun.mount, one.gun.kind))
  tiltBarrel(core, one.gunner)
  one.motors.update(FRAME_SECONDS)
}

/** The aim motor's last word: its volume and pitch, or null once stopped. */
const aimLevel = (heard: readonly Motor[]): { volume: number; pitch: number } | null => {
  const last = heard.filter((one) => one.axis === MotorAxis.Aim).at(-1)
  if (last === undefined || !last.playing) return null
  return { volume: last.volume, pitch: last.pitch }
}

test.describe('R2 the jump a weapon taken up makes', () => {
  test('WHEN a BIG_GUN gunner takes up a shell THEN the barrel jumps and keys the motor for one frame: a silent loop the next frame stops', { tag: '@nodata' }, () => {
    const one = scene()
    handsFrame(one, null)
    expect(one.heard, 'nothing in hand, nothing heard').toEqual([])
    handsFrame(one, SKILL.LONG_RANGE_SHELL)
    // exe: objects/barrels.md, 0x469281 — `Building::ChangeAim(0x200 − [+0xE2])`, the
    // jump to 45° up; weapons/emplaced.md, 0x44025C — a positive change raises 0x10.
    expect(one.gun.tilt, 'the barrel at 45° up').toBe(0x200)
    // exe: objects/buildings.md, 0x43FCFB — the aim bits with nothing playing start
    // EN_TANK at volume 0 and pitch 0x32.
    expect(one.heard).toEqual([{ kind: 'gunMotor', gun: one.gun.id, axis: MotorAxis.Aim, playing: true, volume: 0, pitch: 0x32 }])
    handsFrame(one, SKILL.LONG_RANGE_SHELL)
    // exe: objects/buildings.md, 0x43F9C0..0x43F9F2 — released after a hold of 0 the
    // fade counter is 25 − 0 = 25, and at 25 the loop is stopped (0x43FA10, 0x43FA1D).
    expect(one.heard.at(-1)).toEqual({ kind: 'gunMotor', gun: one.gun.id, axis: MotorAxis.Aim, playing: false, volume: 0, pitch: 0x32 })
    expect(one.heard.length, 'a start and a stop, nothing else').toBe(2)
    expect(one.heard.some((event) => event.axis === MotorAxis.Turn)).toBe(false)
  })

  test('WHEN a PILLBOX gunner takes up 45 THEN the barrel stays level and nothing is keyed', { tag: '@nodata' }, () => {
    const one = scene('PILLBOX')
    // 45 HEAVY M-GUN, the pillbox's own (weapons/emplaced.md).
    const heavyMGun = 45
    handsFrame(one, null)
    handsFrame(one, heavyMGun)
    handsFrame(one, heavyMGun)
    // exe: objects/barrels.md, 0x46927C — 45 and 46 jump to level, `ChangeAim(−[+0xE2])`;
    // from level that hands 0, and ChangeAim returns at once on nought (0x4401D8).
    expect(one.gun.tilt).toBe(0)
    expect(one.heard).toEqual([])
  })

  test('WHEN the weapon is put away THEN the barrel levels and nothing is keyed', { tag: '@nodata' }, () => {
    const one = scene()
    handsFrame(one, SKILL.LONG_RANGE_SHELL)
    for (let frame = 0; frame < 30; frame++) handsFrame(one, SKILL.LONG_RANGE_SHELL)
    const before = one.heard.length
    handsFrame(one, null)
    // exe: objects/barrels.md § The motor's key the jumps raise — the acting pig's
    // skill goes to 0 first (0x4944F0 at 0x469307), record 0 does not aim
    // (0x4D7315), so the level at 0x46934E takes 0x440202: [+0xE2] = 0, no bit.
    expect(one.gun.tilt).toBe(0)
    expect(one.heard.length, 'the loop was already stopped; nothing new').toBe(before)
  })

  test('…and a shell taken up again while the aim loop fades lifts it for a frame', { tag: '@nodata' }, () => {
    const one = scene()
    handsFrame(one, SKILL.LONG_RANGE_SHELL)
    // Aimed down for 30 frames: the aim keys held from the first, the loop at its top.
    for (let frame = 0; frame < 30; frame++) handsFrame(one, SKILL.LONG_RANGE_SHELL, -1)
    expect(aimLevel(one.heard)).toEqual({ volume: 100, pitch: 150 })
    // Put away — silent — and 10 frames of fade: t = 9, volume 5 × 11, pitch 150 − 36.
    for (let frame = 0; frame < 10; frame++) handsFrame(one, null)
    expect(aimLevel(one.heard)).toEqual({ volume: 55, pitch: 114 })
    handsFrame(one, SKILL.LONG_RANGE_SHELL)
    // exe: objects/buildings.md, 0x43FAEF..0x43FB21 — the jump's key with the loop still
    // sounding: held = 25 − min(9, 25) = 16, volume 5 × 16, pitch 0x32 + 4 × 16.
    expect(aimLevel(one.heard)).toEqual({ volume: 80, pitch: 114 })
    handsFrame(one, SKILL.LONG_RANGE_SHELL)
    // exe: 0x43F9C0..0x43F9F2 — let go, the fade counter is 25 − 16 = 9 again.
    expect(aimLevel(one.heard)).toEqual({ volume: 55, pitch: 114 })
    expect(one.heard.filter((event) => event.playing && event.volume === 0).length, 'no second start').toBe(1)
  })
})
