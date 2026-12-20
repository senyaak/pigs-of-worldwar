// The load's sweep that disguises a computer side's spies before the first turn
// (lib/game/engine.ts), asked of the sides a MULTI-PLAYER game set up (issue
// #693 R5, R7): it goes by whether the MACHINE plays the side, not by the
// side's place. Headless, flat ground, no Electron.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { isComputers, newSides } from '../src/lib/game/multiPlayerSetup'
import type { SidePlayedBy } from '../src/lib/game/multiPlayerSlots'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { seeded } from '../src/lib/game/random'
import { SKILL } from '../src/lib/game/skills'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
const TEAMS = Array.from({ length: 6 }, (_, nation) => ({
  name: `T${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `P${nation}${row}`)
}))

/** Two sides of one spy each, holding HIDE, played as `playedBy` says; which of
 * them stand disguised once the battle is built. */
const hiddenAtStart = (playedBy: SidePlayedBy[]): boolean[] => {
  const sides = newSides(playedBy, TEAMS, seeded(1))
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  for (const player of game.players) for (const pig of player.pigs) pig.carrying = [{ skill: SKILL.HIDE, amount: 1 }]
  const flat = (): number => 0
  createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => isComputers(sides[side])
  })
  return game.players.map((player) => player.pigs[0].hidden)
}

test('R5: a computer side left alone starts its spy disguised, whichever place it has', { tag: '@nodata' }, () => {
  // exe: frontend/multi-player-setup.md § The order, and weapons/espionage.md —
  // the load's sweep 0x47D790 hides every pig of a computer side that holds 55
  // and does not start inside (0x47D7A6..0x47D7D2).
  expect(hiddenAtStart([SlotState.Player, SlotState.Cpu])).toEqual([false, true])
  expect(hiddenAtStart([SlotState.Cpu, SlotState.Player])).toEqual([true, false])
})

test('R7: with both sides a player\'s, nobody starts disguised', { tag: '@nodata' }, () => {
  // exe: the human flag +0x2A0, read by the battle's build alone (0x485A7F,
  // 0x485C02), keeps the sweep off both.
  expect(hiddenAtStart([SlotState.Player, SlotState.Player])).toEqual([false, false])
})
