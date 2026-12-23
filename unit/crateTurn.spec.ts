// THE CRATE TURN: a crate a map command made waits hidden for the after-blow
// wait to switch it on, and which camera takes it then
// (lib/game/crateTurn.ts, `turns/crate-turn-camera.md` in the disasm repo).
// The made crate's hold and switch-on in the scenery are
// unit/scriptDrop.spec.ts; MASHED's own bridge, blown up in a headless battle,
// is e2e/002/objective-drop.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBlastCamera } from '../src/lib/game/blastCamera'
import { createCrateTurn, crateTurnTakesCamera } from '../src/lib/game/crateTurn'
import { Game } from '../src/lib/game/game'
import { STILL_STICK } from '../src/lib/game/stick'
import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { Place } from '../src/renderer/src/audio/ears'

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
