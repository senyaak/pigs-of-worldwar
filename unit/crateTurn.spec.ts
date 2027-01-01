// THE CRATE TURN: a crate a map command made waits hidden for the after-blow
// wait to switch it on, and which camera takes it then
// (lib/game/crateTurn.ts, `turns/crate-turn-camera.md` in the disasm repo).
// The made crate's hold and switch-on in the scenery are
// unit/scriptDrop.spec.ts; MASHED's own bridge, blown up in a headless battle,
// is e2e/002/objective-drop.spec.ts.

import { test, expect } from '@playwright/test'

import { beginAftermath, SETTLE } from '../src/lib/game/aftermath'
import { createAirDrops } from '../src/lib/game/airDrop'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { aftermathBeat } from '../src/lib/game/battle/aftermathBeat'
import type { BattleCore } from '../src/lib/game/battle/core'
import { createState } from '../src/lib/game/battle/state'
import { createBlastCamera } from '../src/lib/game/blastCamera'
import { createCrateTurn, crateTurnTakesCamera, HELD_LIFT } from '../src/lib/game/crateTurn'
import { Game } from '../src/lib/game/game'
import { STILL_STICK } from '../src/lib/game/stick'
import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { Place } from '../src/renderer/src/audio/ears'
import { terrain } from './fixture'

/** Whatever part of the battle a spec does not stand up: every method of it
 * answers false. */
const inert: unknown = new Proxy({}, { get: () => () => false })

/** Where the made crate comes to rest, and the blow far from it that broke its
 * carrier: MASHED's figures, e2e/002/objective-drop.spec.ts. */
const REST = { x: 9984, y: -448, z: 256 }
const BLOW = { x: 9984, y: -3032, z: 2560 }

/** The beat after a blow, one step at a time, with one made crate held for the
 * crate turn and nothing else going on. */
function heldCrate(followCameraUp: boolean, subject: number | null = null): { step: () => void; at: () => object | undefined; sent: () => boolean; froze: () => number } {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 14 }]
  })
  const acting = game.currentPig
  const state = createState(game, terrain(() => 0), () => false)
  state.aftermath = beginAftermath(BLOW)
  const airDrops = createAirDrops({ groundOf: () => REST.y, at: () => REST }, () => {})
  const turn = createCrateTurn()
  turn.hold(137)
  let froze = 0
  const real = {
    game,
    state,
    airDrops,
    emit: () => {},
    indoors: { all: () => [], holdsBody: () => false },
    blastCamera: { open: () => followCameraUp, freeze: () => froze++, subject: () => subject, reset: () => {} },
    everyone: () => game.players.flatMap((player) => player.pigs),
    scenery: {
      holding: () => turn.holding(),
      counting: () => false,
      crateTurn: () => {
        const ids = turn.take()
        for (const id of ids) airDrops.send(id, REST.y, HELD_LIFT)
        return ids
      }
    }
  }
  const core = new Proxy(real, {
    get: (target, key) => (Reflect.has(target, key) ? Reflect.get(target, key) : inert)
  }) as unknown as BattleCore
  return {
    step: () => void aftermathBeat(core, acting, FRAME_SECONDS),
    at: () => (state.aftermath === null ? undefined : { ...state.aftermath.at }),
    sent: () => airDrops.falling() > 0,
    froze: () => froze
  }
}

test('R1 the crate turn takes every waiting pickup once, in the order made', { tag: '@nodata' }, () => {
  const turn = createCrateTurn()
  expect(turn.holding()).toBe(false)
  turn.hold(40)
  turn.hold(41)
  expect(turn.holding()).toBe(true)
  expect(turn.held(40)).toBe(true)
  // exe: turns/crate-turn-camera.md § The crate turn — 0x4661A2 walks the
  // pickups for `[obj+0x8F]` = 1, switches each on (0x4661B9) and clears the
  // byte (0x4661DF): a second turn finds none.
  expect(turn.take()).toEqual([40, 41])
  expect(turn.holding()).toBe(false)
  expect(turn.held(40)).toBe(false)
  expect(turn.take()).toEqual([])
})

test('R2 the switch-on sounds the plane drone at 70', { tag: '@nodata' }, () => {
  // exe: objects/vehicle-touch.md § What brings it back — 0x466010, read whole
  // to its `ret` at 0x466168, plays `0x43A780(9 BG_PLANE, 70, 0, 100, …)`
  // (0x46606B): volume 70, pan 0 — the middle, no pan — pitch 100, the
  // entry's argument order (anim/moment-sounds.md § A skill chosen). The made crate is sent down through the same `crateSent` the
  // placer's crate is, which plays this cue (audio/battleAudio.ts).
  expect(BATTLE_SOUNDS.plane).toEqual({ sound: 'BG_PLANE', volume: 70, pitch: 100, place: Place.Flat })
})

test('R1 the camera takes the crate in every mode but the follow camera', { tag: '@nodata' }, () => {
  // exe: turns/crate-turn-camera.md § The crate turn — in any mode but 2
  // `SetSubject` writes the crate as the subject (0x49EC7E) and `SetMode(0, 0)`
  // chases it (0x4661D8): the crate is watched.
  expect(crateTurnTakesCamera(false)).toBe(true)
  // …in mode 2 a subject that is not a pig is refused (0x49EC2B..0x49EC3F):
  // the crate is not watched.
  expect(crateTurnTakesCamera(true)).toBe(false)
})

test('R1 the camera is on the crate in the very step that switches it on', { tag: '@nodata' }, () => {
  const beat = heldCrate(false)
  for (let k = 0; k < SETTLE / FRAME_SECONDS + 2 && !beat.sent(); k++) {
    expect(beat.at()).toEqual(BLOW)
    beat.step()
  }
  expect(beat.sent()).toBe(true)
  // exe: turns/crate-turn-camera.md § The crate turn — one pass of 0x4661A0
  // switches the crate on (0x4661B9) and writes it as the camera's subject
  // (0x4661C9 → 0x49EC7E), and the picture is drawn after the step (the camera
  // 0x47FC3E, scale/frame-rate.md): none shows the crate falling and the
  // camera still on the blow. It hangs 0xA00 over its place (0x46450D).
  expect(beat.at()).toEqual({ x: REST.x, y: REST.y - 0xa00, z: REST.z })
  expect(beat.froze()).toBe(0)
})

test('R1 in the follow camera the step that switches the crate on leaves the spot alone', { tag: '@nodata' }, () => {
  const beat = heldCrate(true)
  for (let k = 0; k < SETTLE / FRAME_SECONDS + 2 && !beat.sent(); k++) beat.step()
  expect(beat.sent()).toBe(true)
  // exe: turns/crate-turn-camera.md § The crate turn — mode 2 refuses a subject
  // that is not a pig, with no write (0x49EC2B..0x49EC3F).
  expect(beat.at()).toEqual(BLOW)
  expect(beat.froze()).toBe(1)
})

test('#1130 R2 a follow camera with a pig for its subject leaves the chase on that pig, and the crate comes down unwatched', { tag: '@nodata' }, () => {
  const beat = heldCrate(true, 0)
  for (let k = 0; k < SETTLE / FRAME_SECONDS + 2 && !beat.sent(); k++) beat.step()
  expect(beat.sent()).toBe(true)
  // exe: turns/crate-turn-camera.md, the table of the three pictures — mode 2
  // with a pig in `[cam+0x54]`: the crate is refused (0x49EC2B..0x49EC3F) and the
  // chase takes that pig (0x4661D8).
  const pig = { x: 0, y: 0, z: 0 }
  expect(beat.at()).toEqual(pig)
  expect(beat.froze()).toBe(0)
  for (let k = 0; k < 10; k++) beat.step()
  expect(beat.at()).toEqual(pig)
})

test('R1 refused by the follow camera, the view stops dead where it stands until the reset', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 3000, z: 1500, heading: 0, pigClass: 14 }]
  })
  const [thrown] = game.players[0].pigs
  const blast = createBlastCamera({
    pigs: () => [thrown],
    height: () => 0,
    surface: () => 0,
    aloft: () => true,
    lastMove: () => 24 ** 2 + 36 ** 2,
    motion: () => ({ vx: 600, vy: -900, vz: 0 }),
    walkingHome: () => false,
    inside: () => false,
    pressCut: () => null
  })
  const still = { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK }
  const fly = (frames: number): void => {
    for (let k = 0; k < frames; k++) {
      thrown.position.x += 24
      thrown.position.y -= 36
      blast.update(FRAME_SECONDS, still)
    }
  }
  blast.marker({ x: 0, y: -2000, z: 0 }, { x: 0, y: 0, z: 0 })
  fly(10)
  const before = blast.pose()
  if (before === null) throw new Error('mode 2 did not open')
  // The follow camera moves while the pig flies…
  fly(10)
  expect(blast.pose()).not.toEqual(before)

  // exe: turns/crate-turn-camera.md § The crate turn — `SetMode(0, 0)` with
  // no subject copies nothing (0x49FCF8..0x49FD86), and mode 0's handler with
  // no subject leaves at once, writing nothing (0x4A0EEB..0x4A0EF0): however
  // the pig goes on flying, and whatever the aim-view key does, the view
  // stays where it was.
  blast.freeze()
  const frozen = blast.pose()
  fly(30)
  const looking = { sighting: true, walk: 1, turn: 1, walkKeys: true, stick: STILL_STICK }
  for (let k = 0; k < 10; k++) blast.update(FRAME_SECONDS, looking)
  expect(blast.pose()).toEqual(frozen)
  expect(blast.open()).toBe(true)

  // …until the wait's way out hands the camera on (§ The crate turn: every
  // path calls `SetSubject` before it changes the mode).
  blast.reset()
  expect(blast.open()).toBe(false)
  // A fresh mode 2 moves again.
  blast.marker({ x: 0, y: -2000, z: 0 }, { x: 0, y: 0, z: 0 })
  fly(10)
  const reopened = blast.pose()
  fly(10)
  expect(blast.pose()).not.toEqual(reopened)
})
