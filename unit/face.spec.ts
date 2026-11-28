// PHASE 002 (domain) — the pig's FACE: which one the picker rolls, which two
// files it is drawn in, and when it rolls. Pure, no Electron.
//
// Every expectation is the exe's (`anim/faces.md` in the disasm repo, the
// picker 0x472A20; `anim/faces.py art` is what the files were described from).
// The rolls are scripted: `scripted(...)` hands the picker the values a
// `Random` would, so each of an arm's branches is reached on purpose.

import { test, expect } from '@playwright/test'

import { faceFiles, wearerOf } from '../src/lib/game/face/art'
import { Eyes, Mouth, pickFace } from '../src/lib/game/face/pick'
import type { Face, FaceCue } from '../src/lib/game/face/pick'
import { restingEyes, restingEyesOf } from '../src/lib/game/face/resting'
import { BLINK_ODDS, clipStarted, stepFace } from '../src/lib/game/face/roll'
import type { FaceRoll } from '../src/lib/game/face/roll'
import { LARD } from '../src/lib/game/nations'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'

/** A `Random` that answers these, in order, and fails a test that asks for more. */
const scripted = (...values: number[]): Random => {
  let next = 0
  return () => {
    if (next >= values.length) throw new Error(`asked for roll ${next + 1} of ${values.length}`)
    return values[next++]
  }
}
/** A roll that comes out `rand() & 1 == 0`, and one that comes out 1. */
const TAILS = 0
const HEADS = 0.75
/** A roll whose `rand() % n` is `k`. */
const mod = (k: number, n: number): number => (k + 0.5) / n

/** A grunt standing about with all its health: the default arm's top band. */
const cue = (over: Partial<FaceCue> = {}): FaceCue => ({
  clip: 27,
  health: 50,
  poisoned: false,
  resting: Eyes.Angry,
  ...over
})

const ILL: Face = { eyes: Eyes.Pained, mouth: Mouth.Frown }

test.describe('the default arm: health and the poison bit', () => {
  test('over 25 and clean: relaxed eyes and a grin, or its own eyes and an open mouth', { tag: '@nodata' }, () => {
    // exe: anim/faces.md, 0x472BFA (rand & 1 clear) and 0x472C00 (set).
    expect(pickFace(cue(), scripted(TAILS))).toEqual({ eyes: Eyes.Relaxed, mouth: Mouth.Grin })
    expect(pickFace(cue(), scripted(HEADS))).toEqual({ eyes: Eyes.Angry, mouth: Mouth.Open })
  })

  test('25 is not over 25: the band below begins there', { tag: '@nodata' }, () => {
    // exe: 0x472BDE — health over 0xC80, which is 25 in 128ths; 25 itself is not.
    expect(pickFace(cue({ health: 26 }), scripted(TAILS))).toEqual({ eyes: Eyes.Relaxed, mouth: Mouth.Grin })
    expect(pickFace(cue({ health: 25 }), scripted(mod(1, 5), TAILS))).toEqual({
      eyes: Eyes.Wide,
      mouth: Mouth.Open
    })
  })

  test('over 10 and clean: wide eyes and an open mouth, or its own eyes and any mouth', { tag: '@nodata' }, () => {
    // exe: 0x472C07..0x472C2E — the mouth `rand % 5` first, then the coin.
    expect(pickFace(cue({ health: 11 }), scripted(mod(4, 5), TAILS))).toEqual({ eyes: Eyes.Wide, mouth: Mouth.Open })
    expect(pickFace(cue({ health: 11 }), scripted(mod(4, 5), HEADS))).toEqual({
      eyes: Eyes.Angry,
      mouth: Mouth.Gritted
    })
  })

  test('ten or under: pained eyes and a frown half the time', { tag: '@nodata' }, () => {
    // exe: 0x472C07 — over 0x500, which is 10, or not — and 0x472C4F.
    expect(pickFace(cue({ health: 10 }), scripted(mod(0, 5), TAILS))).toEqual(ILL)
    expect(pickFace(cue({ health: 10 }), scripted(mod(1, 5), HEADS))).toEqual({
      eyes: Eyes.Angry,
      mouth: Mouth.Flat
    })
  })

  test('POISONED at full health rolls the same as ten points or fewer', { tag: '@nodata' }, () => {
    // exe: bit 8 of [pig+0x3A4], tested at 0x472BE9 and 0x472C0E, sends a
    // healthy pig to the bottom arm 0x472C37.
    const poisoned = cue({ health: 120, poisoned: true })
    expect(pickFace(poisoned, scripted(mod(3, 5), TAILS))).toEqual(ILL)
    expect(pickFace(poisoned, scripted(mod(3, 5), HEADS))).toEqual({ eyes: Eyes.Angry, mouth: Mouth.Open })
  })

  test('the clips a pig spends its time in all take the default arm', { tag: '@nodata' }, () => {
    // exe: the byte map 0x472CB0 sends these to entry 16, 0x472BD3, and a clip
    // outside 5..82 (or none) never reaches the map (0x472A65). 0 run, 4 turn on
    // the spot, 27 idle, 29 Very Wounded, 32 Looking Gormless, 55 the turn's
    // opening, 56 idle.
    for (const clip of [null, 0, 1, 2, 3, 4, 7, 12, 18, 23, 27, 28, 29, 32, 54, 55, 56, 75, 77, 80, 83]) {
      expect(pickFace(cue({ clip, poisoned: true }), scripted(mod(2, 5), TAILS)), `clip ${clip}`).toEqual(ILL)
    }
  })
})

test.describe('a clip with an arm of its own wins, whatever the health', () => {
  const poisoned = (clip: number): FaceCue => cue({ clip, health: 5, poisoned: true })

  test('the sneeze: shut eyes, and a frown or an open mouth', { tag: '@nodata' }, () => {
    // exe: 0x472AA2 — eyes 1; mouth 2 on an odd roll, 3 on an even one.
    expect(pickFace(poisoned(37), scripted(HEADS))).toEqual({ eyes: Eyes.Shut, mouth: Mouth.Frown })
    expect(pickFace(poisoned(37), scripted(TAILS))).toEqual({ eyes: Eyes.Shut, mouth: Mouth.Open })
  })

  test('the parachute and the swim: wide eyes, a flat mouth', { tag: '@nodata' }, () => {
    // exe: 0x472BC4, reached from map entries 0 (clips 5, 6) and 15 (clip 82).
    for (const clip of [5, 6, 82]) {
      expect(pickFace(poisoned(clip), scripted()), `clip ${clip}`).toEqual({ eyes: Eyes.Wide, mouth: Mouth.Flat })
    }
  })

  test('every other arm, as the table 0x472C6C reads', { tag: '@nodata' }, () => {
    // exe: anim/faces.md's table of arms; each case's rolls in the arm's order.
    const cases: [number[], number[], Face][] = [
      [[8, 10], [], { eyes: Eyes.Angry, mouth: Mouth.Gritted }], // 0x472ABC
      [[9], [], { eyes: Eyes.Wide, mouth: Mouth.Gritted }], // 0x472ABC, wide in clip 9
      [[11], [], { eyes: Eyes.Shut, mouth: Mouth.Gritted }], // 0x472A93
      [[19, 20, 21, 22], [mod(2, 5)], { eyes: Eyes.Angry, mouth: Mouth.Frown }], // 0x472A7A
      [[33], [mod(2, 3), mod(0, 3)], { eyes: Eyes.Pained, mouth: Mouth.Open }], // 0x472AFD
      [[34, 35, 36, 40], [mod(2, 3)], { eyes: Eyes.Angry, mouth: Mouth.Gritted }], // 0x472B24
      [[38, 39], [mod(0, 3), mod(3, 4)], { eyes: Eyes.Wide, mouth: Mouth.Frown }], // 0x472AD3
      [[41, 47, 53], [HEADS], { eyes: Eyes.Pained, mouth: Mouth.Grin }], // 0x472B40
      [[41, 47, 53], [TAILS], { eyes: Eyes.Relaxed, mouth: Mouth.Grin }], // 0x472B40
      [[57, 65, 73], [mod(1, 3), mod(3, 4)], { eyes: Eyes.Angry, mouth: Mouth.Open }], // 0x472B54
      [[74], [], { eyes: Eyes.Shut, mouth: Mouth.Open }], // 0x472B7F
      [[78], [mod(3, 4)], { eyes: Eyes.Shut, mouth: Mouth.Gritted }], // 0x472B8E
      [[79], [], { eyes: Eyes.Angry, mouth: Mouth.Grin }], // 0x472BAC
      [[81], [], { eyes: Eyes.Shut, mouth: Mouth.Flat }] // 0x472BB8
    ]
    for (const [clips, rolls, face] of cases) {
      for (const clip of clips) expect(pickFace(poisoned(clip), scripted(...rolls)), `clip ${clip}`).toEqual(face)
    }
  })
})

test.describe('the two files a face is drawn in', () => {
  const grunt = wearerOf(0, 0)

  test('a pig wears file n + 1 of FACES.MTD: poison is eyes003 over gobs003, and nothing green', { tag: '@nodata' }, () => {
    // exe: the setters 0x441240 / 0x4412D0 keep n + 1; the library swaps
    // texture 0x76 for 0x78 + eye and 0x77 for 0x7F + mouth (dll 0x100081CB).
    expect(faceFiles(ILL, grunt)).toEqual({ eyes: 'eyes003', mouth: 'gobs003' })
    expect(faceFiles({ eyes: Eyes.Relaxed, mouth: Mouth.Grin }, grunt)).toEqual({ eyes: 'eyes001', mouth: 'gobs001' })
  })

  test('the parachute face is wide eyes over the FLAT mouth, gobs002', { tag: '@nodata' }, () => {
    // exe: 0x472BC4 — eyes 3, mouth 1 — drawn as files 004 and 002.
    expect(faceFiles(pickFace(cue({ clip: 82 }), scripted()), grunt)).toEqual({ eyes: 'eyes004', mouth: 'gobs002' })
  })

  test('a Commando cannot frown: poison shows on him as shut eyes and a grin', { tag: '@nodata' }, () => {
    // exe: class 4 at 0x441240 / 0x4412D0 — eyes table 0x4412B0 (n 1, 2 → 007,
    // the rest 006), mouth table 0x44135C (n 1 → 007, the rest 006).
    const commando = wearerOf(4, 0)
    expect(faceFiles(ILL, commando)).toEqual({ eyes: 'eyes007', mouth: 'gobs006' })
    expect(faceFiles({ eyes: Eyes.Shut, mouth: Mouth.Flat }, commando)).toEqual({ eyes: 'eyes007', mouth: 'gobs007' })
    expect(faceFiles({ eyes: Eyes.Angry, mouth: Mouth.Gritted }, commando)).toEqual({
      eyes: 'eyes006',
      mouth: 'gobs006'
    })
    // …and the class test comes before the skin's: a Lard commando is masked.
    expect(faceFiles({ eyes: Eyes.Relaxed, mouth: Mouth.Grin }, wearerOf(4, LARD))).toEqual({
      eyes: 'eyes006',
      mouth: 'gobs006'
    })
  })

  test('Lard is angry where others are relaxed, gritted where others grin, frowning where others are flat', { tag: '@nodata' }, () => {
    // exe: skin 6 — eyes n 0 → 005 (0x441284); mouth n 0 → 005 (0x44132D),
    // n 1 → 003 (0x441321); the rest n + 1.
    const lard = wearerOf(0, LARD)
    expect(faceFiles({ eyes: Eyes.Relaxed, mouth: Mouth.Grin }, lard)).toEqual({ eyes: 'eyes005', mouth: 'gobs005' })
    expect(faceFiles({ eyes: Eyes.Wide, mouth: Mouth.Flat }, lard)).toEqual({ eyes: 'eyes004', mouth: 'gobs003' })
    expect(faceFiles(ILL, lard)).toEqual({ eyes: 'eyes003', mouth: 'gobs003' })
  })
})

test.describe('a pig\'s own resting eyes', () => {
  test('the table over language and identity', { tag: '@nodata' }, () => {
    // exe: 0x472860, rows 0x47293C..0x4729F0 (anim/faces.md's table).
    expect(restingEyes(0, 0)).toBe(Eyes.Wide)
    expect(restingEyes(0, 8)).toBe(Eyes.Shut)
    expect(restingEyes(4, 2)).toBe(Eyes.Shut)
    expect(restingEyes(5, 6)).toBe(Eyes.Angry)
    expect(restingEyes(3, 1)).toBe(Eyes.Pained)
  })

  test('relaxed outside the table', { tag: '@nodata' }, () => {
    // exe: a language past 5 (0x472870) or an identity past 8 (0x472888)
    // leaves the resting eyes as cleared at 0x47286A.
    expect(restingEyes(6, 0)).toBe(Eyes.Relaxed)
    expect(restingEyes(0, 9)).toBe(Eyes.Relaxed)
  })

  test('the identity is the voice less one, the language the skin', { tag: '@nodata' }, () => {
    // speech/pigs.md: the builder reads [pig+0x1E8] + 1 for Pig01..Pig09 and
    // [pig+0x1E9] is Team::SkinOf. JONES, row 8 of the British, is voice 9.
    expect(restingEyesOf(9, 0)).toBe(Eyes.Shut)
    expect(restingEyesOf(1, 5)).toBe(Eyes.Relaxed)
    // Lard reads the English row its remake voice speaks (lib/game/nations.ts).
    expect(restingEyesOf(1, LARD)).toBe(Eyes.Wide)
  })
})

test.describe('when the face rolls', () => {
  const healthy: Face = { eyes: Eyes.Relaxed, mouth: Mouth.Grin }
  const still: FaceRoll = { face: healthy, blink: 0 }

  test('a blink starts on one frame in 32: the eyes shut for 3 + rand&3 frames', { tag: '@nodata' }, () => {
    // exe: 0x46DC6B, one frame in 32, then 0x472DA0 — eyes 1 and the counter.
    const never = (): Face => {
      throw new Error('no roll while a blink is merely starting')
    }
    expect(stepFace(still, never, scripted(mod(1, BLINK_ODDS)))).toBe(still)
    expect(stepFace(still, never, scripted(mod(0, BLINK_ODDS), mod(3, 4)))).toEqual({
      face: { eyes: Eyes.Shut, mouth: Mouth.Grin },
      blink: 6
    })
  })

  test('the frame the blink runs out, the face rolls whole', { tag: '@nodata' }, () => {
    // exe: 0x46DC78..0x46DC9B — the counter falls to nought, the blink is down
    // and a silent pig's picker runs.
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Grin }, blink: 3 }
    const rolled = { eyes: Eyes.Pained, mouth: Mouth.Frown }
    let rolls = 0
    const pick = (): Face => {
      rolls++
      return rolled
    }
    const one = stepFace(blinking, pick, scripted())
    const two = stepFace(one, pick, scripted())
    expect(two).toEqual({ face: blinking.face, blink: 1 })
    expect(rolls).toBe(0)
    expect(stepFace(two, pick, scripted())).toEqual({ face: rolled, blink: 0 })
    expect(rolls).toBe(1)
  })

  test('a clip start rolls the face and leaves a blink running', { tag: '@nodata' }, () => {
    // exe: 0x4735C0 calls the picker; the blink's counter [pig+0x3C3] is not its.
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Grin }, blink: 2 }
    expect(clipStarted(blinking, () => ILL)).toEqual({ face: ILL, blink: 2 })
  })

  test('standing still, a poisoned pig looks ill on about half its rolls, a roll every 36 frames or so', { tag: '@nodata' }, () => {
    // exe: one frame in 32 plus a 3..6-frame blink — 32 + 4.5 on average — and
    // the bottom arm's coin (0x472C46).
    const random = seeded(64)
    const sick = cue({ poisoned: true })
    let roll: FaceRoll = { face: pickFace(sick, random), blink: 0 }
    let rolls = 0
    let ill = 0
    const frames = 200_000
    for (let frame = 0; frame < frames; frame++) {
      roll = stepFace(
        roll,
        () => {
          rolls++
          const face = pickFace(sick, random)
          if (face.eyes === Eyes.Pained && face.mouth === Mouth.Frown) ill++
          return face
        },
        random
      )
    }
    expect(frames / rolls).toBeGreaterThan(34)
    expect(frames / rolls).toBeLessThan(39)
    expect(ill / rolls).toBeGreaterThan(0.45)
    expect(ill / rolls).toBeLessThan(0.55)
  })
})
