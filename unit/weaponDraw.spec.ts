// PHASE 002 (domain) — THE DRAW: a weapon's getting-it-out clip crossing its
// key-frame event 45, the moment the weapon comes out of the holster with
// S_UNHOLS. Pure, no Electron.
//
// The read is `anim/moment-sounds.md` § A skill chosen: the pick calls
// `Pig::ReadyWeapon(1)` only when the skill record's byte +8 is set (0x493BC8),
// which puts the record's draw clip on the pig (0x469111, 0x46911A); every draw
// clip carries event 45 (`anim/key-events.js`), and event 45 drawing is
// Sound::Play(98 S_UNHOLS, 60, 130) (0x474662).

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DRAWS, UNDRAWN, createWeaponDraw, drawsWeapon } from '../src/lib/game/weaponDraw'
import { weaponOf } from '../src/lib/game/weapons'

/** The six draw clips' lengths (anim/key-events.js); the rest are filler. */
const LENGTHS: Record<number, number> = { 12: 16, 13: 15, 14: 15, 15: 28, 17: 12, 18: 21 }
const CLIPS = Array.from({ length: 20 }, (_, i) => ({ frameCount: LENGTHS[i] ?? 20 }))
const FRAME = 1 / CLIP_FPS

const onePig = (holding: number | null): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 1000, z: 2000, heading: 0, pigClass: 0 }]
  })
  const pig = game.players[0].pigs[0]
  pig.holding = holding
  return pig
}

/** Play `clip` once on a pig holding `holding`; every event, with the frame. */
const run = (holding: number | null, clip: number, frames = 40): { frame: number; event: BattleEvent }[] => {
  const pig = onePig(holding)
  const anim = createAnim(CLIPS)
  anim.playOnce(pig, clip)
  const out: { frame: number; event: BattleEvent }[] = []
  let frame = 0
  const draw = createWeaponDraw({ pigs: () => [pig], anim, clips: CLIPS }, (event) => out.push({ frame, event }))
  for (; frame <= frames; frame++) {
    draw.update()
    anim.update(FRAME)
  }
  return out
}

test('R1 every draw clip carries event 45, where anim/key-events.js has it', { tag: '@nodata' }, () => {
  // anim/key-events.js — clip 12: 2816@f11 id 45; 13: 819@f3; 14: 273@f1;
  // 15: 1022@f7; 17: 2046@f6; 18: 1755@f9
  expect(DRAWS).toEqual({
    12: [{ phase: 2816 }],
    13: [{ phase: 819 }],
    14: [{ phase: 273 }],
    15: [{ phase: 1022 }],
    17: [{ phase: 2046 }],
    18: [{ phase: 1755 }]
  })
})

test('R1 the skills whose record byte +8 is clear draw nothing', { tag: '@nodata' }, () => {
  // anim/draw-clips.py over 0x4D7300 + skill * 80, byte +8 (tested at 0x493BC8):
  // clear on 53, 55, 56, 60, 61, 63 and 66 alone
  expect([...UNDRAWN].sort((a, b) => a - b)).toEqual([53, 55, 56, 60, 61, 63, 66])
  for (let skill = 1; skill <= 66; skill++) expect(drawsWeapon(skill), `skill ${skill}`).toBe(!UNDRAWN.has(skill))
  // …and every skill that draws has one of the six clips: its draw clip is the
  // record's own, `readyClip` (anim/draw-clips.py, `drawn on clip`).
  for (let skill = 1; skill <= 66; skill++) {
    if (drawsWeapon(skill)) expect(Object.keys(DRAWS).map(Number), `skill ${skill}`).toContain(weaponOf(skill).readyClip)
  }
})

test('R1 a RIFLE drawn: `drew` once, at frame 3 of clip 13', { tag: '@nodata' }, () => {
  // anim/draw-clips.py — skill 7 draws on clip 13; anim/key-events.js — its event 45 at frame 3
  expect(run(7, 13).map(({ frame, event }) => [frame, event])).toEqual([[3, { kind: 'drew', pig: 0, skill: 7 }]])
})

test('R1 a GRENADE drawn: `drew` once, at frame 6 of clip 17', { tag: '@nodata' }, () => {
  // anim/draw-clips.py — skill 19 draws on clip 17; anim/key-events.js — its event 45 at frame 6
  expect(run(19, 17).map(({ frame, event }) => [frame, event.kind])).toEqual([[6, 'drew']])
})

test('R1 a skill with byte +8 clear wearing the same clip draws nothing', { tag: '@nodata' }, () => {
  // exe: 0x493BC8 — byte +8 clear, no ReadyWeapon: 53 MEDIC's clip 17 sounds no draw
  expect(weaponOf(53).readyClip).toBe(17)
  expect(run(53, 17)).toEqual([])
})

test('R1 only the draw of the skill in hand: another clip with event 45 is not it', { tag: '@nodata' }, () => {
  // A rifle's clip is 13; clip 17 worn while it is in hand is not its draw.
  expect(run(7, 17)).toEqual([])
  expect(run(null, 17)).toEqual([])
})
