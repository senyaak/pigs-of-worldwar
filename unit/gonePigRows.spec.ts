// PHASE 002 (domain) — a pig gibbed where it lay in clip 39 holds nobody's turn
// (#1394). A whole headless engine on flat ground; no installation.
//
// `anim/clip-event-sounds.md` § Which rows fire at all, in the disasm repo: the
// key-frame pumps run only inside the pig update 0x46CB50, past its state-8
// exit (0x46CBF9..0x46CC05), so a removed pig keeps the clip it wore and fires
// none of its rows. A pig gibbed on the spot skips its dying clip and keeps
// clip 39, BOUNCING ON B-HIND, whose row at 1 of 20 is the thud and its dust
// (event 44); were that row to fire, its dust would keep the field busy and the
// fifteen quiet frames of the wait at the turn's end would never come round.

import { test, expect } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { DeathKind } from '../src/lib/game/corpses'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { terrain, terrainBlocks } from './fixture'

/** Clip 39, BOUNCING ON B-HIND (`anim/clip-event-sounds.md` § Which clips
 * carry them: event 44 at 1 of 20). */
const BOUNCE_CLIP = 39

test('R2 a pig lying in clip 39 gibbed on the spot: the wait for stillness ends and the turn hands over', { tag: '@nodata' }, () => {
  const spot = (x: number, z: number) => ({ x, z, body: NO_BODY })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(0, 0), spot(1024, 0), spot(-6144, -4096), spot(6144, 4096)]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const clips = Array.from({ length: 128 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 15 * 3) }))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  engine.update(STEP_SECONDS)

  // The other side's first pig dies bouncing on its behind, and the map's bound
  // takes it at once, kind 3 (`terrain/boundary.md`, 0x46CEB6): gone, in clip 39.
  const gibbed = game.players[1].pigs[0]
  die(gibbed)
  engine.anim.setClip(gibbed, BOUNCE_CLIP)
  engine.corpses.claim(gibbed, DeathKind.Gibbed)
  expect(gibbed.gone).toBe(true)
  expect(engine.anim.wornBy(gibbed).index).toBe(BOUNCE_CLIP)

  // Our turn runs out on its clock, and mode 13 follows.
  heard.length = 0
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  let handedOver = false
  for (let at = 0; at < 20 / STEP_SECONDS && !handedOver; at++) {
    engine.update(STEP_SECONDS)
    handedOver = game.currentPlayer === game.players[1]
  }
  // exe: turns/aftermath.md, 0x4952BC — mode 13 waits for fifteen quiet
  // frames, which come: the removed pig raised no dust (0x46CBF9..0x46CC05).
  expect(handedOver, 'the other side\'s turn').toBe(true)
  const fromIt = heard.filter((event) => 'pig' in event && event.pig === gibbed.id)
  expect(fromIt.filter((event) => event.kind === 'thudDust' || event.kind === 'clipNoise')).toEqual([])
})
