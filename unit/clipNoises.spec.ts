// PHASE 002 (domain) — A PIG'S CLIPS MAKE THEIR OWN NOISES: key-frame events
// 16 and 20..66, the groans, sniffs, sighs, shivers, whimpers, mutters, whoops,
// brushes, scratches, scrapes, flaps and claps (#710). Pure, no Electron.
//
// Every number below is `anim/clip-event-sounds.md`'s, in the disasm repo: the
// arms of the 74-way switch 0x4736A0 (§ The arms), and which clips carry them
// at which frames (§ Which clips carry them), measured by
// `anim/clip-event-sounds.js`, which counts the rows the way the clip setter
// does. A row fires on the first frame the clip's cursor reaches it: frame
// `phase × frames / 4096` of the note's table, rounded up.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_NOISE_ROWS, ClipEvent, clipNoiseRowsOf } from '../src/lib/game/clipNoiseRows'
import { ClipNoise, createClipNoises, fireClipNoise, groansAlways } from '../src/lib/game/clipNoises'
import type { ClipNoiseParts } from '../src/lib/game/clipNoises'
import { CLIP_FPS } from '../src/lib/game/clips'
import { bodyPoint } from '../src/lib/game/emitter'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Point, Pose } from '../src/lib/game/pose'

/** The frame counts of the clips these rows are on (`anim/clip-event-sounds.md`
 * § Which clips carry them, "frame/length"); the rest are filler. */
const FRAMES: Readonly<Record<number, number>> = {
  0: 17, 1: 20, 2: 17, 3: 20, 11: 8, 13: 15, 14: 15, 16: 16, 18: 21, 27: 36, 28: 41, 29: 40, 30: 69, 31: 61, 32: 61, 33: 40, 34: 51,
  35: 36, 36: 45, 37: 51, 38: 8, 39: 20, 41: 33, 42: 31, 43: 34, 55: 45, 56: 30, 57: 73, 58: 41, 59: 43,
  74: 69, 75: 56, 76: 66, 78: 74
}
const CLIPS = Array.from({ length: 93 }, (_, i) => ({ frameCount: FRAMES[i] ?? 20 }))
const FRAME = 1 / CLIP_FPS
const GROUND = 777

/** A posed body that puts bone `b` plus a row at the pig's position, `b` along
 * x and the row's z along z, so every point says which bone and row it is. */
const at = (pig: Pig, bone: number, row: Point): Point => ({
  x: pig.position.x + bone,
  y: pig.position.y - 300,
  z: pig.position.z + row.z
})
const POSE: Pose = { boneToWorld: (pig, bone, row) => at(pig, bone, row) }

/** The emitter's points (`anim/clip-event-sounds.md` § How an arm places its
 * sound): the snout bone 2 + (150, 0, 0), the first ear bone 2 + row 0xA
 * (z 70), the hands bone 5 + (0, 0, 100) and bone 8 + (0, 0, −100). */
const snoutOf = (pig: Pig): Point => at(pig, 2, { x: 150, y: 0, z: 0 })
const earOf = (pig: Pig): Point => at(pig, 2, { x: 60, y: -90, z: 70 })
const firstHand = (pig: Pig): Point => at(pig, 5, { x: 0, y: 0, z: 100 })
const secondHand = (pig: Pig): Point => at(pig, 8, { x: 0, y: 0, z: -100 })

const onePig = (exertion = 0): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 1000, z: 2000, heading: 0, pigClass: 0 }]
  })
  const pig = game.players[0].pigs[0]
  pig.exertion = exertion
  return pig
}

/** The battle's stream as a queue: each draw the next value, then 0; `used`
 * counts every draw. */
const draws = (...values: number[]): { roll: () => number; used: () => number } => {
  let next = 0
  return { roll: () => values[next++] ?? 0, used: () => next }
}

interface Setup {
  frames: number
  once?: boolean
  cold?: boolean
  roll?: () => number
  ending?: boolean
  watchingDying?: boolean
}

type Heard = { frame: number; event: BattleEvent }

/** Wear `clip` from its start for `frames` frames; every event, with its frame. */
function run(pig: Pig, clip: number, setup: Setup): Heard[] {
  const anim = createAnim(CLIPS)
  if (setup.once === true) anim.playOnce(pig, clip)
  else anim.setClip(pig, clip)
  const out: Heard[] = []
  let frame = 0
  const noises = createClipNoises(
    {
      pigs: () => [pig],
      anim,
      clips: CLIPS,
      pose: POSE,
      cold: setup.cold === true,
      roll: setup.roll ?? (() => 0),
      ground: () => GROUND,
      watchingDying: () => setup.watchingDying === true,
      ending: () => setup.ending === true
    },
    (event) => out.push({ frame, event })
  )
  for (; frame <= setup.frames; frame++) {
    noises.update()
    anim.update(FRAME)
  }
  return out
}

type Noise = Extract<BattleEvent, { kind: 'clipNoise' }>
const noisesOf = (heard: Heard[]): (Noise & { frame: number })[] =>
  heard.flatMap(({ frame, event }) => (event.kind === 'clipNoise' ? [{ ...event, frame }] : []))
const kindsOf = (heard: Heard[]): [number, string][] => heard.map(({ frame, event }) => [frame, event.kind])

/** One arm fired by hand, for a pig wearing `clip`. */
function fire(pig: Pig, event: ClipEvent, setup: Omit<Setup, 'frames'> & { clip?: number } = {}): BattleEvent[] {
  const anim = createAnim(CLIPS)
  if (setup.clip !== undefined) anim.setClip(pig, setup.clip)
  const out: BattleEvent[] = []
  const parts: ClipNoiseParts = {
    anim,
    pose: POSE,
    cold: setup.cold === true,
    roll: setup.roll ?? (() => 0),
    ground: () => GROUND,
    watchingDying: () => setup.watchingDying === true,
    ending: () => setup.ending === true
  }
  fireClipNoise(parts, pig, event, (one) => out.push(one))
  return out
}

const eventsOn = (clip: number): ClipEvent[] => clipNoiseRowsOf(clip).map((row) => row.event)

// ——— R1: groans ———

test('R1 the groan rows: the wounded runs, VERY WOUNDED, LOOKING GORMLESS, the second brush-off', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md § Which clips carry them — event 20: "1 wounded
  // run (2, 11 /20), 2 more wounded run (7 /17), 29 VERY WOUNDED (10, 29.9 /40),
  // 32 LOOKING GORMLESS (16, 33.9, 48.9 /61)"; event 21: "35 BRUSHOFF 2 (3, 12.9 /36)"
  expect(clipNoiseRowsOf(1)).toEqual([{ phase: 408, event: ClipEvent.Groan }, { phase: 2244, event: ClipEvent.Groan }])
  expect(clipNoiseRowsOf(2)).toEqual([{ phase: 1680, event: ClipEvent.Groan }])
  expect(eventsOn(29)).toEqual([ClipEvent.Groan, ClipEvent.Groan])
  expect(eventsOn(32)).toEqual([ClipEvent.Groan, ClipEvent.Groan, ClipEvent.Groan])
  expect(eventsOn(35).filter((one) => one === ClipEvent.BrushGroan)).toHaveLength(2)
})

test('R1 a wounded run groans P_MOAN at 25..32 and 100..103, one chance in eight a row', { tag: '@nodata' }, () => {
  // exe: 0x473B19..0x473B20 — `rand & 7`, any bit up leaves for the epilogue
  const lucky = noisesOf(run(onePig(), 1, { frames: 20, roll: () => 8 }))
  // frames 2 and 11 of clip 1 (anim/clip-event-sounds.md)
  expect(lucky.map(({ frame }) => frame)).toEqual([2, 11])
  // exe: 0x473B3A..0x473B58 — `Sound::Play(0x4D, 0x19 + (rand & 7), 0x64 + (rand & 3))`,
  // the pitch drawn first; a draw of 8 is 0 in both masks
  expect(lucky[0]).toMatchObject({ noise: ClipNoise.Moan, volume: 25, pitch: 100 })
  for (const miss of [1, 2, 4, 7]) expect(noisesOf(run(onePig(), 1, { frames: 20, roll: () => miss }))).toEqual([])
  // the chance, then the pitch's draw, then the volume's
  const { roll } = draws(0, 3, 7)
  const [first] = noisesOf(run(onePig(), 2, { frames: 17, roll }))
  expect(first).toMatchObject({ noise: ClipNoise.Moan, pitch: 103, volume: 32, frame: 7 })
})

test('R1 the "always" of event 20 is the brush-offs and the deaths, none of which carry it', { tag: '@nodata' }, () => {
  // exe: 0x473AB4..0x473ACC — the primary clip in 0x22..0x24 or 0x39..0x49
  for (const clip of [0x22, 0x23, 0x24, 0x39, 0x40, 0x49]) expect(groansAlways(clip)).toBe(true)
  for (const clip of [0x21, 0x25, 0x38, 0x4a, 1, 29, 32]) expect(groansAlways(clip)).toBe(false)
  // anim/clip-event-sounds.md: "none of those clips carries event 20"
  for (let clip = 0x22; clip <= 0x49; clip++) {
    if (clip > 0x24 && clip < 0x39) continue
    expect(eventsOn(clip)).not.toContain(ClipEvent.Groan)
  }
  // …so fired by hand on one of them it plays without drawing the chance
  const { roll, used } = draws(5, 5)
  expect(fire(onePig(), ClipEvent.Groan, { clip: 0x23, roll })).toMatchObject([{ kind: 'clipNoise', noise: ClipNoise.Moan }])
  expect(used()).toBe(2)
})

test('R1 the second brush-off groans twice every time, P_MOAN at 30 and 100, drawing nothing', { tag: '@nodata' }, () => {
  const { roll, used } = draws()
  const groans = noisesOf(run(onePig(), 35, { frames: 36, once: true, roll })).filter(({ noise }) => noise === ClipNoise.Moan)
  // exe: 0x473BA2..0x473BA8 — `Sound::Play(0x4D, 0x1E, 0x64)`; frames 3 and 12.9 of 36
  expect(groans.map(({ frame, volume, pitch }) => [frame, volume, pitch])).toEqual([
    [3, 30, 100],
    [13, 30, 100]
  ])
  // the three scratches draw a pitch each; the groans none
  expect(used()).toBe(3)
})

// ——— R2: the brush-off ———

test('R2 BRUSHOFF 1 brushes one hand then the other loudly, a dust puff at each hand', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 34, { frames: 51, once: true })
  // anim/clip-event-sounds.md: 47 at 12 and 30.9, 48 at 18.9 and 32.9, 49 at 38.8, of 51
  const brushes = noisesOf(heard)
  expect(brushes.map(({ frame }) => frame)).toEqual([12, 19, 31, 33, 39])
  // exe: 0x47470A — `Sound::Play(0x32 P_BRUSH, 0x64, 0x5F + (rand & 0xF))`
  for (const one of brushes) expect(one).toMatchObject({ noise: ClipNoise.Brush, volume: 100, pitch: 95 })
  // exe: 0x4746CB, 0x474723 — the first hand, then the second; 0x47477B: the
  // second, with puffs at both (`0x4754F0(3, 2, 2)`)
  expect(brushes.map(({ at: point }) => point)).toEqual([
    firstHand(pig),
    secondHand(pig),
    firstHand(pig),
    secondHand(pig),
    secondHand(pig)
  ])
  const dust = heard.flatMap(({ event }) => (event.kind === 'dusted' ? [event.at] : []))
  expect(dust).toEqual([firstHand(pig), secondHand(pig), firstHand(pig), secondHand(pig), firstHand(pig), secondHand(pig)])
  // …each puff before its sound (the emitter, then Sound::Play)
  expect(kindsOf(heard).slice(0, 2)).toEqual([
    [12, 'dusted'],
    [12, 'clipNoise']
  ])
})

test('R2 BRUSHOFF 3 ends with a mutter half the time; the coin comes before the snout\'s puff', { tag: '@nodata' }, () => {
  const pig = onePig()
  // exe: 0x474023..0x47402A — the coin first; a set bit leaves before the emitter
  const tails = run(pig, 36, { frames: 45, once: true, cold: true, roll: () => 1 })
  expect(noisesOf(tails).map(({ noise }) => noise)).toEqual([ClipNoise.Brush, ClipNoise.Brush, ClipNoise.Brush])
  expect(tails.some(({ event }) => event.kind === 'breathed')).toBe(false)
  // exe: 0x474079 — `Sound::Play(0x4E P_MUTTER, 0x28 + (rand & 0xF), 0x5F + (rand & 0x1F))`, frame 36
  const heads = noisesOf(run(pig, 36, { frames: 45, once: true, roll: () => 0 }))
  expect(heads.at(-1)).toMatchObject({ noise: ClipNoise.Mutter, volume: 40, pitch: 95, frame: 36, at: bodyPoint(pig) })
})

test('R2 BRUSHOFF 2 is two groans and three scratches at the first hand', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = noisesOf(run(pig, 35, { frames: 36, once: true }))
  // anim/clip-event-sounds.md: 21 at 3 and 12.9; 50 at 22.8, 25.8 and 29.8, of 36
  expect(heard.map(({ frame, noise }) => [frame, noise])).toEqual([
    [3, ClipNoise.Moan],
    [13, ClipNoise.Moan],
    [23, ClipNoise.Itch],
    [26, ClipNoise.Itch],
    [30, ClipNoise.Itch]
  ])
  // exe: 0x474812 — `Sound::Play(0x46 P_ITCH, 0x64, 0x5F + (rand & 0xF))` at the first hand
  expect(heard[2]).toMatchObject({ volume: 100, pitch: 95, at: firstHand(pig) })
})

// ——— R3: the sneeze ———

test('R3 the sneeze is four sniffs at the body and a snort in the middle', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = noisesOf(run(pig, 37, { frames: 51, once: true, cold: true }))
  // anim/clip-event-sounds.md: 23 at 6, 27.9, 34.9, 40.8 and 24 at 20.9, of 51
  expect(heard.map(({ frame, noise }) => [frame, noise])).toEqual([
    [6, ClipNoise.Sniff],
    [21, ClipNoise.Snort1],
    [28, ClipNoise.Sniff],
    [35, ClipNoise.Sniff],
    [41, ClipNoise.Sniff]
  ])
  // exe: 0x473C2A..0x473C5C — no emitter: P_SNIFF at the body's own point,
  // `0x14 + (rand & 0xF)`, `0x5A + (rand & 0x1F)`
  expect(heard[0]).toMatchObject({ volume: 20, pitch: 90, at: bodyPoint(pig) })
  // exe: 0x473C87 — the snort through the snout's emitter: on a cold map, at the snout
  expect(heard[1]).toMatchObject({ volume: 40, pitch: 90, at: snoutOf(pig) })
})

test('R3 the snort is P_SNORT1 or P_SNORT2 by a third draw, after the pitch and the volume', { tag: '@nodata' }, () => {
  // exe: 0x473CA0..0x473CC8 — pitch `0x5A + (rand & 0x1F)`, volume `0x28 + (rand & 0xF)`,
  // then the index `0x57 + (rand & 1)`
  expect(fire(onePig(), ClipEvent.Snort, { roll: draws(31, 15, 0).roll })).toMatchObject([
    { noise: ClipNoise.Snort1, pitch: 121, volume: 55 }
  ])
  expect(fire(onePig(), ClipEvent.Snort, { roll: draws(0, 0, 1).roll })).toMatchObject([{ noise: ClipNoise.Snort2 }])
})

for (const { clip, phase, frame, drawn } of [
  { clip: 13, phase: 2730, frame: 10, drawn: 'a rifle' },
  { clip: 14, phase: 2457, frame: 9, drawn: 'a machine gun' }
]) {
  test(`#773 ${drawn} drawn, clip ${clip}, snorts P_SNORT2 once at frame ${frame}, breathing when it is cold`, { tag: '@nodata' }, () => {
    // anim/key-events.js, this clip — its one id 16, of 15 frames; exe: 0x473999
    expect(clipNoiseRowsOf(clip)).toEqual([{ phase, event: ClipEvent.NoseSnort }])
    const pig = onePig()
    const warm = run(pig, clip, { frames: 30, once: true })
    expect(kindsOf(warm)).toEqual([[frame, 'clipNoise']])
    expect(noisesOf(warm)).toMatchObject([{ noise: ClipNoise.Snort2 }])
    expect(kindsOf(run(pig, clip, { frames: 30, once: true, cold: true }))).toEqual([
      [frame, 'breathed'],
      [frame, 'clipNoise']
    ])
    expect(pig.exertion).toBe(0)
  })
}
test('#773 a pistol drawn, clip 12, makes no noise of its own', { tag: '@nodata' }, () => {
  // anim/draw-clips.py — skill 6 draws on clip 12; anim/key-events.js 12 — no id 16
  expect(kindsOf(run(onePig(), 12, { frames: 30, once: true, cold: true }))).toEqual([])
})
test('#773 STANDING 2 snorts P_SNORT2 at frame 15, the pitch drawn before the volume, breathing when it is cold', { tag: '@nodata' }, () => {
  // anim/key-events.js 28 — 1485@f14.9 id 16, of 41 frames
  expect(clipNoiseRowsOf(28)).toEqual([{ phase: 1485, event: ClipEvent.NoseSnort }])
  const pig = onePig()
  // exe: 0x4739AB — the snout's emitter first, whose breath waits for a cold map
  expect(kindsOf(run(pig, 28, { frames: 40 }))).toEqual([[15, 'clipNoise']])
  expect(kindsOf(run(pig, 28, { frames: 40, cold: true }))).toEqual([
    [15, 'breathed'],
    [15, 'clipNoise']
  ])
  // exe: 0x473DF5..0x473E49 — `0x5A + (rand & 0x1F)`, then `0x28 + (rand & 0xF)`,
  // and index 0x58, 88 P_SNORT2, with no draw to pick it
  const loud = draws(31, 15)
  expect(fire(pig, ClipEvent.NoseSnort, { roll: loud.roll })).toMatchObject([
    { noise: ClipNoise.Snort2, pitch: 121, volume: 55, at: bodyPoint(pig) }
  ])
  expect(loud.used()).toBe(2)
  expect(fire(pig, ClipEvent.NoseSnort, { cold: true })[1]).toMatchObject({ pitch: 90, volume: 40, at: snoutOf(pig) })
  // …and it tires nobody: the arm ends at the sound (0x473E4E..0x473E5F).
  expect(pig.exertion).toBe(0)
})

// ——— R4: cowering ———

test('R4 a cowering pig has three chances a pass, each half the time, mostly P_COWER1', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md: 31 on 33 COWERING at 7, 19.9, 32.9 of 40
  expect(noisesOf(run(onePig(), 33, { frames: 40 })).map(({ frame }) => frame)).toEqual([7, 20, 33])
  // exe: 0x473F21..0x473F28 — the coin after the emitter: a set bit, nothing
  expect(noisesOf(run(onePig(), 33, { frames: 40, roll: () => 1 }))).toEqual([])
  // exe: 0x473F2E..0x473F40 — then `rand & 7`: 0 P_COWER2, 1 P_COWER3, 2..7 P_COWER1
  const pick = (draw: number): BattleEvent[] => fire(onePig(), ClipEvent.Whimper, { roll: draws(0, draw).roll })
  expect(pick(0)).toMatchObject([{ noise: ClipNoise.Cower2 }])
  expect(pick(1)).toMatchObject([{ noise: ClipNoise.Cower3 }])
  for (const draw of [2, 5, 7]) expect(pick(draw)).toMatchObject([{ noise: ClipNoise.Cower1 }])
  // exe: 0x473F56..0x473F74 — pitch `0x5F + (rand & 0x1F)`, volume `0x14 + (rand & 0xF)`
  expect(fire(onePig(), ClipEvent.Whimper, { roll: draws(0, 3, 31, 15).roll })).toMatchObject([
    { noise: ClipNoise.Cower1, pitch: 126, volume: 35 }
  ])
})

test('R4 R6 on a cold map the whimper\'s breath shows whether or not it plays', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 33, { frames: 40, cold: true, roll: () => 1 })
  // exe: 0x473F1C — the emitter before the coin at 0x473F21
  expect(kindsOf(heard)).toEqual([
    [7, 'breathed'],
    [20, 'breathed'],
    [33, 'breathed']
  ])
})

// ——— R5: looking around ———

test('R5 LOOKING AROUND mutters half the time, once a pass', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md: 32 on 31 LOOKING AROUND at 19 of 61
  expect(noisesOf(run(onePig(), 31, { frames: 61 }))).toMatchObject([{ frame: 19, noise: ClipNoise.Mutter }])
  // exe: 0x47402A — a set bit, nothing
  expect(noisesOf(run(onePig(), 31, { frames: 61, roll: () => 1 }))).toEqual([])
})

// ——— R6: cold and hot ———

test('R6 on a cold map a snout noise breathes a grey puff at the snout and plays there; a hidden pig\'s does not', { tag: '@nodata' }, () => {
  const pig = onePig()
  // exe: anim/clip-event-sounds.md § How an arm places its sound — a3 = 5, effect
  // 0x10, only while `[game+0x328]` is set and the pig is not hidden (0x4755C9..0x4755E8)
  const cold = fire(pig, ClipEvent.BrushGroan, { cold: true })
  expect(cold).toMatchObject([
    { kind: 'breathed', at: snoutOf(pig) },
    { kind: 'clipNoise', noise: ClipNoise.Moan, at: snoutOf(pig) }
  ])
  // refused, both points stay the body's centre (0x475905)
  expect(fire(pig, ClipEvent.BrushGroan, { cold: false })).toEqual([
    { kind: 'clipNoise', pig: pig.id, noise: ClipNoise.Moan, volume: 30, pitch: 100, at: bodyPoint(pig) }
  ])
  pig.hidden = true
  expect(fire(pig, ClipEvent.BrushGroan, { cold: true })).toMatchObject([{ kind: 'clipNoise', at: bodyPoint(pig) }])
})

test('R6 the cold idle shivers twice, rubs its trotters loudly, mutters half the time', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 75, { frames: 56, cold: true })
  const noises = noisesOf(heard)
  // anim/clip-event-sounds.md: 30 at 6 and 36.9, 60 at 23, 32 at 46.9 of 56 (its
  // 26 at 20 is silent for a fresh pig, R8)
  expect(noises.map(({ frame, noise }) => [frame, noise])).toEqual([
    [6, ClipNoise.Brrr],
    [23, ClipNoise.Hand],
    [37, ClipNoise.Brrr],
    [47, ClipNoise.Mutter]
  ])
  // exe: 0x473EF1 — `Sound::Play(0x31 P_BRRR, 0x1E, 0x62 + (rand & 7))`
  expect(noises[0]).toMatchObject({ volume: 30, pitch: 98, at: snoutOf(pig) })
  // exe: 0x474C50 — `Sound::Play(0x42 P_HAND1, 0x64, 0x5F + (rand & 0xF))` at the first hand, dust there
  expect(noises[1]).toMatchObject({ volume: 100, pitch: 95, at: firstHand(pig) })
  expect(heard.filter(({ event }) => event.kind === 'dusted')).toMatchObject([{ frame: 23, event: { at: firstHand(pig) } }])
  // …and every snout noise breathes on the cold map, the sigh's included (R8)
  expect(heard.filter(({ event }) => event.kind === 'breathed').map(({ frame }) => frame)).toEqual([6, 20, 37, 47])
})

test('R6 the hot idle pants once, then fans: a quiet flap at the second hand', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 76, { frames: 66 })
  // anim/clip-event-sounds.md: 29 at 10 and 56 at 41 of 66
  expect(noisesOf(heard)).toMatchObject([
    // exe: 0x473E99 — `Sound::Play(0x50 P_PANT, 0x1E, 0x64)`
    { frame: 10, noise: ClipNoise.Pant, volume: 30, pitch: 100, at: bodyPoint(pig) },
    // exe: 0x474A12 — `Sound::Play(0x41 P_FLAP1, 0x14, 0x63 + (rand & 3))` at the second hand
    { frame: 41, noise: ClipNoise.Flap, volume: 20, pitch: 99, at: secondHand(pig) }
  ])
  expect(heard.filter(({ event }) => event.kind === 'dusted')).toMatchObject([{ frame: 41, event: { at: secondHand(pig) } }])
})

// ——— R7: the itch ———

test('R7 the itch is five loud scratches and two brushes, a dust puff at the hand each', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 56, { frames: 30 })
  const noises = noisesOf(heard)
  // anim/clip-event-sounds.md: 50 on 56 at 5, 10, 14.9, 19.9, 28.9; 48 at 14.9, 28.9, of 30
  expect(noises.map(({ frame, noise }) => [frame, noise])).toEqual([
    [5, ClipNoise.Itch],
    [10, ClipNoise.Itch],
    [15, ClipNoise.Itch],
    [15, ClipNoise.Brush],
    [20, ClipNoise.Itch],
    [29, ClipNoise.Itch],
    [29, ClipNoise.Brush]
  ])
  // exe: 0x4747D3 — the scratch at the first hand; 0x474723 — the brush at the second
  expect(noises.filter(({ noise }) => noise === ClipNoise.Itch).every(({ at: point }) => point.z === firstHand(pig).z)).toBe(true)
  expect(noises.filter(({ noise }) => noise === ClipNoise.Brush).every(({ at: point }) => point.z === secondHand(pig).z)).toBe(true)
  expect(noises.every(({ volume }) => volume === 100)).toBe(true)
  expect(heard.filter(({ event }) => event.kind === 'dusted')).toHaveLength(7)
})

// ——— R8: tired ———

test('R8 the sigh rows: the run, the backward walk, the two draws, the stands, the cold idle, the deaths', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md, event 26: "0 run, 3 backwards, 16 punch draw, 18
  // blade draw, 27 STANDING 1, 30 FLASH-HEART, the death clips 57, 58, 59, 74
  // drowning, 75 IDLE COLD"
  const sighing = Object.entries(CLIP_NOISE_ROWS)
    .filter(([, rows]) => rows.some(({ event }) => event === ClipEvent.Sigh))
    .map(([clip]) => Number(clip))
  expect(sighing).toEqual([0, 3, 16, 18, 27, 30, 57, 58, 59, 74, 75])
})

test('R8 past fatigue 201 the pig sighs P_BREAT1, louder the more tired, at most 40; a fresh pig makes none', { tag: '@nodata' }, () => {
  // exe: 0x473D67 — `cmp esi, 0xC9` / `jle`: 201 and under, nothing
  expect(noisesOf(run(onePig(0), 0, { frames: 17 }))).toEqual([])
  expect(noisesOf(run(onePig(201), 0, { frames: 17 }))).toEqual([])
  // exe: 0x473D73..0x473DB1 — volume `min((fatigue − 200) / 2, 40)`, pitch
  // `0x5F + (rand & 0xF)`; the run's row at 12.9 of 17
  expect(noisesOf(run(onePig(240), 0, { frames: 17 }))).toMatchObject([
    { frame: 13, noise: ClipNoise.Breath, volume: 20, pitch: 95 }
  ])
  expect(noisesOf(run(onePig(300), 0, { frames: 17, roll: () => 15 }))).toMatchObject([{ volume: 40, pitch: 110 }])
})

test('R8 the sigh\'s gate is after the emitter: a fresh pig breathes on a cold map, silent', { tag: '@nodata' }, () => {
  const { roll, used } = draws()
  // exe: 0x473D5C then 0x473D67 — the emitter, then the fatigue's test
  expect(fire(onePig(0), ClipEvent.Sigh, { cold: true, roll })).toMatchObject([{ kind: 'breathed' }])
  expect(used()).toBe(0)
})

// ——— R9: the wall scramble ———

test('R9 scrambling at a wall scrapes sand high at each hand, two a pass', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 11, { frames: 16 })
  // anim/clip-event-sounds.md: 52 at 2 and 53 at 6 of 8, looping
  const scrapes = noisesOf(heard)
  // (a later pass's row on an exact frame may come a frame late: the remake's
  // cursor is a sum of float frames, lib/game/keyFrames.ts)
  expect(scrapes.map(({ frame }) => frame).slice(0, 2)).toEqual([2, 6])
  expect(scrapes).toHaveLength(4)
  // exe: 0x4748C2 — `Sound::Play(0x15 FT_SAND, 0x3C, 0x78 + (rand & 0xF))`, the first
  // hand; 0x47491A the second
  expect(scrapes[0]).toMatchObject({ noise: ClipNoise.Sand, volume: 60, pitch: 120, at: firstHand(pig) })
  expect(scrapes[1]).toMatchObject({ at: secondHand(pig) })
  expect(noisesOf(run(onePig(), 11, { frames: 8, roll: () => 15 }))[0]).toMatchObject({ pitch: 135 })
  expect(heard.filter(({ event }) => event.kind === 'dusted')).toHaveLength(4)
})

// ——— R10: flight ———

test('R10 a flying pig flaps quietly once every eight frames at the second hand', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = noisesOf(run(pig, 38, { frames: 24 }))
  // anim/clip-event-sounds.md: 56 on 38 FLYING at 4 of 8, the clip on for ever
  expect(heard[0].frame).toBe(4)
  expect(heard).toHaveLength(3)
  expect(heard[0]).toMatchObject({ noise: ClipNoise.Flap, volume: 20, pitch: 99, at: secondHand(pig) })
})

test('R10 a pig bouncing on its behind thuds on the ground under it every twenty frames', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 39, { frames: 40 })
  // anim/clip-event-sounds.md: 44 on 39 BOUNCING ON B-HIND at 1 of 20
  // exe: 0x474534 — `Sound::Play(0x1E I_PICKUP, 0x32, 0x5F + (rand & 0x1F))` at
  // `Map::SampleHeight` under the body's x and z (0x474506)
  expect(noisesOf(heard)).toMatchObject([
    { frame: 1, noise: ClipNoise.Thud, volume: 50, pitch: 95, at: { x: pig.position.x, y: GROUND, z: pig.position.z } },
    { frame: 21 }
  ])
  // exe: 0x47457A — then effect 0x1E at that same point, through the spawner
  // 0x487620 with the id and arguments `Pig::Land` gives its ring of dust
  // (0x470AE9, `parachute/object-landing.md`): the thud, then the dust
  const under = { x: pig.position.x, y: GROUND, z: pig.position.z }
  expect(heard.map(({ frame, event }) => [frame, event.kind])).toEqual([
    [1, 'clipNoise'],
    [1, 'thudDust'],
    [21, 'clipNoise'],
    [21, 'thudDust']
  ])
  expect(heard[1].event).toEqual({ kind: 'thudDust', pig: pig.id, at: under })
})

test('R1 a gone pig left bouncing on its behind neither thuds nor raises dust', { tag: '@nodata' }, () => {
  const pig = onePig()
  pig.gone = true
  // exe: anim/clip-event-sounds.md § Which rows fire at all — no row fires for a
  // pig in state 8, which leaves the pig update at 0x46CBF9..0x46CC05 before any
  // pump: clip 39's row at 1 of 20 (event 44) makes no sound and no dust
  expect(run(pig, 39, { frames: 60 })).toEqual([])
})

test('R10 a human pig opening its turn flaps twice', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md: 56 on 55 at 14 and 29 of 45
  expect(noisesOf(run(onePig(), 55, { frames: 45, once: true })).map(({ frame, noise }) => [frame, noise])).toEqual([
    [14, ClipNoise.Flap],
    [29, ClipNoise.Flap]
  ])
})

// ——— R11: death, and the healing hands ———

test('R11 deaths 57 and 59 end with a thud on the ground and a breath; no death clip groans', { tag: '@nodata' }, () => {
  const pig = onePig()
  // anim/clip-event-sounds.md: 66 on 57 at 47.9 of 73 and on 59 at 35.9 of 43
  const events = run(pig, 57, { frames: 73, once: true, cold: true })
  // exe: 0x474E45 — between the thud and the breath, effect 0x1E on the ground
  // under the body, `Pig::Land`'s ring of dust (0x470AE9, the same spawner
  // 0x487620, id and arguments; `parachute/object-landing.md`)
  const kinds = events.map(({ event }) => (event.kind === 'clipNoise' ? event.noise : event.kind))
  expect(kinds.filter((kind) => kind !== 'breathed')).toEqual([ClipNoise.Thud, 'thudDust', ClipNoise.Breath])
  expect(events.find(({ event }) => event.kind === 'thudDust')).toMatchObject({
    frame: 48,
    event: { pig: pig.id, at: { x: pig.position.x, y: GROUND, z: pig.position.z } }
  })
  const heard = noisesOf(events)
  expect(heard.map(({ frame, noise }) => [frame, noise])).toEqual([
    [48, ClipNoise.Thud],
    [48, ClipNoise.Breath]
  ])
  // exe: 0x474E03 — I_PICKUP at 0x32 on the ground; 0x474E9B — P_BREAT1 at
  // `0x28 + (rand & 0xF)`, `0x5A + (rand & 0x1F)` through the snout's emitter
  expect(heard[0]).toMatchObject({ volume: 50, pitch: 95, at: { y: GROUND } })
  expect(heard[1]).toMatchObject({ volume: 40, pitch: 90, at: snoutOf(pig) })
  expect(noisesOf(run(onePig(), 59, { frames: 43, once: true })).map(({ frame }) => frame)).toEqual([36, 36])
  // the deaths 57..73 carry no groan (anim/clip-event-sounds.md, event 20)
  for (let clip = 57; clip <= 73; clip++) {
    expect(eventsOn(clip)).not.toContain(ClipEvent.Groan)
    expect(eventsOn(clip)).not.toContain(ClipEvent.BrushGroan)
  }
})

test('R11 the deaths breathe hard only when tired', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md: 26 on 58 at 2 of 41; the gate 0x473D67
  expect(noisesOf(run(onePig(0), 58, { frames: 41, once: true }))).toEqual([])
  expect(noisesOf(run(onePig(260), 58, { frames: 41, once: true }))).toMatchObject([
    { frame: 2, noise: ClipNoise.Breath, volume: 30 }
  ])
})

test('R11 HEALING HANDS claps once, at full volume', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = noisesOf(run(pig, 78, { frames: 74, once: true }))
  // anim/clip-event-sounds.md: 59 on 78 at 4 of 74; exe: 0x474B86..0x474BB7 — the
  // primary clip 0x4E: `Sound::Play(0x37 P_CLAP, 0x64, 0x5F + (rand & 0xF))` at the first hand
  expect(heard).toMatchObject([{ frame: 4, noise: ClipNoise.Clap, volume: 100, pitch: 95, at: firstHand(pig) }])
  // exe: 0x474BF4 — any other clip, 0x32
  expect(fire(onePig(), ClipEvent.Clap, { clip: 27 })).toMatchObject([{ kind: 'dusted' }, { volume: 50 }])
})

// ——— R12: the winners ———

test('R12 three of the thirteen end-of-battle clips whoop; the other ten are silent', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md: 36 on 41 (9 /33), 42 (16 /31), 43 (14.9 /34), 37 on 41 (27)
  expect(eventsOn(41)).toEqual([ClipEvent.Whoop, ClipEvent.EarHiss])
  expect(eventsOn(42)).toEqual([ClipEvent.Whoop])
  expect(eventsOn(43)).toEqual([ClipEvent.Whoop])
  // `rand() % 13 + 0x29`, 41..53 (0x472466..0x472480): 44..53 carry no event below 0x4A
  for (let clip = 44; clip <= 53; clip++) expect(eventsOn(clip)).toEqual([])
})

test('R12 at the end of the game each pass whoops one time in four, and tires the pig by 8', { tag: '@nodata' }, () => {
  // exe: 0x4741D4..0x4741E5 — mode 2, END OF GAME: `rand & 3`, any bit up, nothing
  for (const miss of [1, 2, 3]) {
    const pig = onePig()
    expect(noisesOf(run(pig, 42, { frames: 31, ending: true, roll: () => miss }))).toEqual([])
    expect(pig.exertion).toBe(0)
  }
  const pig = onePig()
  const heard = noisesOf(run(pig, 42, { frames: 62, ending: true, roll: () => 16 }))
  // exe: 0x47423E — `Sound::Play(0x5D + (rand & 1), 0x14 + (rand & 0xF), 0x5F + (rand & 0xF))`;
  // a draw of 16 is 0 in every mask: P_WHOHO at 20 and 95, frame 16 of 31, each pass
  expect(heard).toMatchObject([
    { frame: 16, noise: ClipNoise.WhooHoo, volume: 20, pitch: 95 },
    { frame: 47, noise: ClipNoise.WhooHoo }
  ])
  // exe: 0x474243 — `add [esi+0x1B8], 8`, each whoop
  expect(pig.exertion).toBe(16)
})

test('R12 the crate\'s "whoopee" by the last draw; no whoop while the dying pig is watched', { tag: '@nodata' }, () => {
  // exe: 0x47422C..0x47423A — `0x5D + (rand & 1)`: 1 is 94 P_WHOOPE
  expect(fire(onePig(), ClipEvent.Whoop, { roll: draws(0, 0, 1).roll })).toMatchObject([{ noise: ClipNoise.Whoopee }])
  // exe: 0x4741C5..0x4741C8 — mode 15, WATCHING DYING PIG: straight to the epilogue
  const { roll, used } = draws()
  expect(fire(onePig(), ClipEvent.Whoop, { watchingDying: true, ending: true, roll })).toEqual([])
  expect(used()).toBe(0)
  // any other mode: every time, no chance drawn
  expect(fire(onePig(), ClipEvent.Whoop, { roll: () => 3 })).toMatchObject([{ kind: 'clipNoise' }])
})

test('R12 the first celebration also hisses from one ear, with a puff there whatever the map', { tag: '@nodata' }, () => {
  const pig = onePig()
  const heard = run(pig, 41, { frames: 33 })
  // exe: 0x4742DF — `0x4754F0(2, 0, 1)`: the first ear and effect 0x10 always;
  // 0x474316 — `Sound::Play(0x25 L_FLAME, 0x14 + (rand & 0xF), 0x73 + (rand & 0x1F))`
  expect(heard.filter(({ frame }) => frame === 27).map(({ event }) => event)).toMatchObject([
    { kind: 'breathed', at: earOf(pig) },
    { kind: 'clipNoise', noise: ClipNoise.Flame, volume: 20, pitch: 115, at: earOf(pig) }
  ])
})

// ——— R13: never from a clip ———

test('R13 never from a clip: the events no counted row carries, and the lone phase-0 rows of 80 and 82', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.md, "none: 27, 28, 33, 34, 38..42, 51, 54, 55, 57, 58, 73"
  const never = [27, 28, 33, 34, 38, 39, 40, 41, 42, 51, 54, 55, 57, 58, 73]
  const carried = new Set(Object.values(CLIP_NOISE_ROWS).flatMap((rows) => rows.map(({ event }) => event as number)))
  for (const id of never) expect(carried.has(id), `event ${id}`).toBe(false)
  // exe: 0x440EED..0x440EF6 — a clip whose one row is at phase 0 counts none:
  // 80 (event 55, the flap) and 82 (event 54, the canopy's rustle)
  expect(clipNoiseRowsOf(80)).toEqual([])
  expect(clipNoiseRowsOf(82)).toEqual([])
  expect(run(onePig(), 80, { frames: 40 })).toEqual([])
  expect(run(onePig(), 82, { frames: 40 })).toEqual([])
})
