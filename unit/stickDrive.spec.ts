// PHASE 002 (domain) — the joystick in play: the stick walks and turns the
// pig, and a hull or a gun the way it takes the keys. Pure, no Electron:
// `lib/game/stickDrive.ts` through the control set (`lib/game/controls.ts`),
// and on into the pig's, the hull's and the gun's own frame.
//
// Every number is the exe's, read in `frontend/analog-input.md` § The readers,
// axis by axis (the disasm repo), and cited beside its assertion. A turn is
// asserted in 4096ths of a circle a frame, the exe's unit.

import { test, expect } from '@playwright/test'

import { NO_PAIRS, readControls } from '../src/lib/game/controls'
import type { ControlMode, Held } from '../src/lib/game/controls'
import { driveStep } from '../src/lib/game/drive'
import { gunTurnStep } from '../src/lib/game/gunTurn'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STILL_STICK, readStick } from '../src/lib/game/stick'
import type { StickBytes } from '../src/lib/game/stick'
import { stickDrive, stickTurn, stickWalk } from '../src/lib/game/stickDrive'
import type { HullTilt } from '../src/lib/game/hullFrame'
import { terrain } from './fixture'

const still: Held = {
  walk: 0,
  turn: 0,
  walkKeys: false,
  pairs: NO_PAIRS,
  stick: STILL_STICK,
  aim: 0,
  sighting: false,
  idle: false,
  firing: false,
  fired: false
}
/** The stick alone, no key down. */
const stick = (x: number, y: number): Held => ({ ...still, stick: [x, y, 0, 0] })
/** The walk keys as the battle input collects them. */
const keys = (walk: number, turn: number): Held => ({
  ...still,
  walk,
  turn,
  walkKeys: walk !== 0 || turn !== 0
})

/** 4096ths of a circle, in the remake's radians. */
const circle = (n: number): number => (n / 4096) * 2 * Math.PI

const flat = terrain(() => 0)

/** One frame of the pig on foot, from heading 0: where it ends up. */
const pigFrame = (held: Held): { x: number; z: number; heading: number } => {
  const intent = readControls('battle', held)
  const pig = createLocomotion(flat, 0, 0, 0)
  updateLocomotion(pig, flat, { walk: intent.walk, turn: intent.turn, jump: false }, FRAME_SECONDS)
  return { x: pig.x, z: pig.z, heading: pig.heading }
}

const LEVEL: HullTilt = { pitch: 0, roll: 0 }
const keepLean = (_x: number, _z: number, _heading: number, from: HullTilt): HullTilt => from
const nowhere = { query: flat, blocked: (): boolean => false, setDown: (): number => 0, lean: keepLean }
/** 4 CARRY: a kind that takes the request whole (lib/game/drive.ts). */
const CARRY = 4

/** One frame of a hull driven by what the control set makes of `held`. */
const hullFrame = (held: Held): { x: number; z: number; heading: number } => {
  const intent = readControls('battle', held)
  const at = { kind: CARRY, x: 0, y: 0, z: 0, heading: 0, lean: LEVEL }
  driveStep(at, nowhere, { walk: intent.walk, turn: intent.turn }, FRAME_SECONDS)
  return { x: at.x, z: at.z, heading: at.heading }
}

test.describe('R1: the stick walks and turns in play', () => {
  test('pushed forward any amount, it walks at the full walk request, as the forward key does', { tag: '@nodata' }, () => {
    // exe: frontend/analog-input.md, 0x492D55..0x492D6E — a side played at
    // this machine gets ±0x40 by the sign of −Y/2, the walk keys' own 0x40
    // (0x492BCC). The smallest push past the dead centre is byte 8
    // (0x45D953..0x45D9F5), and full is 127.
    const forward = pigFrame(keys(1, 0))
    expect(forward.z).toBeGreaterThan(0)
    for (const y of [-8, -63, -127]) {
      expect(stickWalk(y), `Y ${y}`).toBe(1)
      expect(pigFrame(stick(0, y)), `Y ${y}`).toEqual(forward)
    }
    // …and back is the back key's −0x40 (0x492D68, 0x492BDF).
    const back = pigFrame(keys(-1, 0))
    for (const y of [8, 127]) {
      expect(stickWalk(y), `Y ${y}`).toBe(-1)
      expect(pigFrame(stick(0, y)), `Y ${y}`).toEqual(back)
    }
    // A stick at rest walks nothing: a half of 0 calls nothing (0x492D3E).
    expect(stickWalk(0)).toBe(0)
    expect(pigFrame(stick(0, 0))).toEqual(pigFrame(still))
  })

  test('pushed fully right it turns 31 a frame, and 2 at the smallest push', { tag: '@nodata' }, () => {
    // exe: frontend/analog-input.md, 0x492D84..0x492D9E — X halved, then
    // halved again toward zero, into `Pig::Turn`: 127 → 63 → 31, and byte 8
    // → 4 → 2. The right key passes its 0x20 as it is (0x492C8D), so right
    // on the stick turns the way the right key does.
    expect(pigFrame(stick(127, 0)).heading).toBeCloseTo(circle(31), 12)
    expect(pigFrame(stick(-127, 0)).heading).toBeCloseTo(circle(-31), 12)
    expect(pigFrame(stick(8, 0)).heading).toBeCloseTo(circle(2), 12)
    expect(pigFrame(stick(-8, 0)).heading).toBeCloseTo(circle(-2), 12)
    // exe: 0x492BF5 — a held key's top is 0x20, so the stick's 31 is as fast
    // as a held key, short of it by one.
    expect(pigFrame(keys(0, 1)).heading).toBeCloseTo(circle(32), 12)
    // A whole push through the device reads the same (0x45D9C3..0x45D9F5).
    expect(stickDrive(readStick(32767, 0, false).bytes)).toEqual({ walk: 0, turn: 31 / 32 })
    expect(stickTurn(0)).toBe(0)
  })

  test('a walk key held means the stick is not read that frame', { tag: '@nodata' }, () => {
    // exe: frontend/analog-input.md, 0x492D35 — any of the four direction
    // bits (0xF) skips the stick's walk and turn whole.
    const full: StickBytes = [127, -127, 0, 0]
    // A key on the other axis: the stick's own axis is not read either.
    expect(readControls('battle', { ...keys(1, 0), stick: full })).toMatchObject({ walk: 1, turn: 0 })
    expect(readControls('battle', { ...keys(0, -1), stick: full })).toMatchObject({ walk: 0, turn: -1 })
    // A pair that cancels is still two bits down.
    const pair: Held = { ...still, walkKeys: true, stick: full }
    expect(readControls('battle', pair)).toMatchObject({ walk: 0, turn: 0 })
    // …and with no key down, the same bytes walk and turn.
    expect(readControls('battle', { ...still, stick: full })).toMatchObject({ walk: 1, turn: 31 / 32 })
  })

  test('pushed up or down, the aim does not move', { tag: '@nodata' }, () => {
    // exe: frontend/analog-input.md, 0x492DAF..0x492DC9 — the aim takes
    // byte 3, which the PC never fills (0x45D9F0).
    for (const y of [-127, -8, 8, 127]) {
      expect(readControls('battle', stick(0, y)).aim, `Y ${y}`).toBe(0)
      expect(readStick(0, y * 258, false).bytes[3]).toBe(0)
    }
  })

  test('only the battle set reads it', { tag: '@nodata' }, () => {
    // exe: frontend/analog-input.md — the walk and the turn are the battle
    // input handler's, NORMAL's (0x492820); the menu, the beats and the
    // waits after a blow run other arms. The sights' own readers are #430's.
    const full = stick(127, -127)
    const others: ControlMode[] = [
      'ending',
      'dropping',
      'starting',
      'charging',
      'armed',
      'inventory',
      'locked',
      'sights',
      'throwView'
    ]
    for (const mode of others) expect(readControls(mode, full), mode).toMatchObject({ walk: 0, turn: 0 })
  })
})

test.describe('R2: a hull turns and drives by the stick as a pig does', () => {
  test('it drives at the walk keys\' request, however far the stick is pushed', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md § Where the input reaches it — the stick's
    // ±0x40 goes in at 0x492D81, the same slot +4 the keys reach (0x492BEC).
    const forward = hullFrame(keys(1, 0))
    expect(forward.z).toBeGreaterThan(0)
    expect(hullFrame(stick(0, -8))).toEqual(forward)
    expect(hullFrame(stick(0, -127))).toEqual(forward)
    expect(hullFrame(stick(0, 127))).toEqual(hullFrame(keys(-1, 0)))
  })

  test('it turns by half the stick\'s request, toward zero', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md, 0x49B9E5 — the hull's slot +0x20 halves the
    // pig's turn request toward zero: a full stick's 31 is 15, a held key's
    // 32 is 16, the smallest push's 2 is 1.
    expect(hullFrame(stick(127, 0)).heading).toBeCloseTo(circle(15), 12)
    expect(hullFrame(stick(-127, 0)).heading).toBeCloseTo(circle(-15), 12)
    expect(hullFrame(keys(0, 1)).heading).toBeCloseTo(circle(16), 12)
    expect(hullFrame(stick(8, 0)).heading).toBeCloseTo(circle(1), 12)
  })

  test('a gun the pig sits at turns by a quarter of it, toward zero', { tag: '@nodata' }, () => {
    // exe: objects/buildings.md, 0x4402DD..0x4402E5 — the building's slot
    // +0x20 takes the request over four toward zero: 31 → 7, 32 → 8, 2 → 0.
    const turn = (held: Held): number => gunTurnStep(0, readControls('battle', held).turn, FRAME_SECONDS)
    expect(turn(stick(127, 0))).toBeCloseTo(circle(7), 12)
    expect(turn(stick(-127, 0))).toBeCloseTo(circle(-7), 12)
    expect(turn(keys(0, 1))).toBeCloseTo(circle(8), 12)
    expect(turn(stick(8, 0))).toBe(0)
  })
})
