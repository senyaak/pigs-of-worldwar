// PHASE 002 (domain) — the pig's FACE: which one the picker rolls, which two
// files it is drawn in, when it rolls, how a speaking pig's lips flap and what
// a hit sets. Pure, no Electron.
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
import { hitFace, HitBy, wasHit } from '../src/lib/game/face/hit'
import { pickLips } from '../src/lib/game/face/lips'
import { BLINK_ODDS, clipStarted, firstRoll, stepFace } from '../src/lib/game/face/roll'
import type { FaceFrame, FaceRoll } from '../src/lib/game/face/roll'
import { LARD_ROWS } from '../src/lib/game/lardRoll'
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
/** The coin's two sides: TAILS lands even, HEADS odd (`anim/faces.md`, the over-25 coin 0x472BFA and 0x472C00). */
const TAILS = 0
const HEADS = 0.75
/** A roll that lands on outcome `k` of a one-in-`n` draw (`anim/faces.md`: the mouth's one in five, 0x472C07..0x472C2E). */
const mod = (k: number, n: number): number => (k + 0.5) / n

/** A grunt standing about with all its health: the default arm's top band. */
const cue = (over: Partial<FaceCue> = {}): FaceCue => ({
  clip: 27,
  health: 50,
  poisoned: false,
  mad: false,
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

test.describe('the madness timer comes first, whatever the clip', () => {
  test('R5: a mad pig rolls wide or angry eyes, then an open mouth or gritted teeth', { tag: '@nodata' }, () => {
    // exe: anim/faces.md § The picker 0x472A20, 0x472A23 — `[pig+0x3AE] > 0`:
    // eyes `3 + rand&1` (0x472A3B), then mouth `3 + rand&1` (0x472A4E), and out.
    // The sneeze, the jump, the run, a death clip: the timer is tested before the clip.
    for (const clip of [0, 9, 27, 37, 57]) {
      const mad = cue({ clip, health: 5, poisoned: true, mad: true })
      expect(pickFace(mad, scripted(TAILS, TAILS)), `clip ${clip}`).toEqual({ eyes: Eyes.Wide, mouth: Mouth.Open })
      expect(pickFace(mad, scripted(HEADS, TAILS)), `clip ${clip}`).toEqual({ eyes: Eyes.Angry, mouth: Mouth.Open })
      expect(pickFace(mad, scripted(TAILS, HEADS)), `clip ${clip}`).toEqual({ eyes: Eyes.Wide, mouth: Mouth.Gritted })
      expect(pickFace(mad, scripted(HEADS, HEADS)), `clip ${clip}`).toEqual({ eyes: Eyes.Angry, mouth: Mouth.Gritted })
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
    expect(restingEyesOf({ voice: 9, origin: 0 })).toBe(Eyes.Shut)
    // …of the NATION, so the table's row is not the nation's number: Japanese
    // is nation 4 and row 5, German nation 5 and row 3.
    expect(restingEyesOf({ voice: 1, origin: 4 })).toBe(Eyes.Relaxed)
    expect(restingEyesOf({ voice: 1, origin: 5 })).toBe(Eyes.Angry)
  })

  // exe: 0x472860..0x472922 over Team Lard's twenty rows (anim/faces.md § A
  // Lard pig's R, the R column, in the table's order).
  const LARD_RESTING = [4, 3, 1, 3, 3, 2, 4, 2, 3, 0, 4, 0, 4, 0, 3, 4, 0, 3, 1, 0]

  test('R1: a Lard pig rests in the eyes of its row\'s nation and identity', { tag: '@nodata' }, () => {
    expect(LARD_ROWS.map(({ identity, nation }) => restingEyesOf({ voice: identity + 1, origin: nation }))).toEqual(
      LARD_RESTING
    )
  })

  test('R2: rows 9, 11, 13, 16 and 19 rest relaxed, which Lard is drawn angry in', { tag: '@nodata' }, () => {
    // exe: the eyes setter, n 0 on skin 6 → eyes005 (0x441284); the other
    // rows' eyes are drawn file for file, n + 1 (0x441240).
    const drawn = LARD_ROWS.map(({ identity, nation }) => {
      const eyes = restingEyesOf({ voice: identity + 1, origin: nation })
      return faceFiles({ eyes, mouth: Mouth.Open }, wearerOf(0, LARD)).eyes
    })
    const angry = [9, 11, 13, 16, 19]
    expect(drawn).toEqual(LARD_RESTING.map((n, row) => (angry.includes(row) ? 'eyes005' : `eyes00${n + 1}`)))
    for (const row of angry) expect(LARD_RESTING[row]).toBe(0)
  })
})

test.describe('when the face rolls', () => {
  const healthy: Face = { eyes: Eyes.Relaxed, mouth: Mouth.Grin }
  const still: FaceRoll = firstRoll(healthy)
  const never = (): Face => {
    throw new Error('no roll here')
  }
  /** A silent pig whose rolls come from `pick`. */
  const silent = (pick: () => Face = never): FaceFrame => ({ pick, resting: Eyes.Angry, speaking: false })

  test('a blink starts on one frame in 32: the eyes shut for 3 + rand&3 frames', { tag: '@nodata' }, () => {
    // exe: 0x46DC6B, one frame in 32, then 0x472DA0 — eyes 1 and the counter.
    expect(stepFace(still, silent(), scripted(mod(1, BLINK_ODDS)))).toEqual(still)
    expect(stepFace(still, silent(), scripted(mod(0, BLINK_ODDS), mod(3, 4)))).toEqual({
      face: { eyes: Eyes.Shut, mouth: Mouth.Grin },
      blink: 6,
      lips: null
    })
  })

  test('the frame the blink runs out, the face rolls whole', { tag: '@nodata' }, () => {
    // exe: 0x46DC78..0x46DC9B — the counter falls to nought, the blink is down
    // and a silent pig's picker runs.
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Grin }, blink: 3, lips: null }
    const rolled = { eyes: Eyes.Pained, mouth: Mouth.Frown }
    let rolls = 0
    const frame = silent(() => {
      rolls++
      return rolled
    })
    const one = stepFace(blinking, frame, scripted())
    const two = stepFace(one, frame, scripted())
    expect(two).toEqual({ face: blinking.face, blink: 1, lips: null })
    expect(rolls).toBe(0)
    expect(stepFace(two, frame, scripted())).toEqual({ face: rolled, blink: 0, lips: null })
    expect(rolls).toBe(1)
  })

  test('a clip start rolls the face and leaves a blink running', { tag: '@nodata' }, () => {
    // exe: 0x4735C0 calls the picker; the blink's counter [pig+0x3C3] is not its.
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Grin }, blink: 2, lips: null }
    expect(clipStarted(blinking, silent(() => ILL))).toEqual({ face: ILL, blink: 2, lips: null })
  })

  test('standing still, a poisoned pig looks ill on about half its rolls, a roll every 36 frames or so', { tag: '@nodata' }, () => {
    // exe: one frame in 32 plus a 3..6-frame blink — 32 + 4.5 on average — and
    // the bottom arm's coin (0x472C46).
    const random = seeded(64)
    const sick = cue({ poisoned: true })
    let roll: FaceRoll = firstRoll(pickFace(sick, random))
    let rolls = 0
    let ill = 0
    const frame = silent(() => {
      rolls++
      const face = pickFace(sick, random)
      if (face.eyes === Eyes.Pained && face.mouth === Mouth.Frown) ill++
      return face
    })
    const frames = 200_000
    for (let step = 0; step < frames; step++) roll = stepFace(roll, frame, random)
    expect(frames / rolls).toBeGreaterThan(34)
    expect(frames / rolls).toBeLessThan(39)
    expect(ill / rolls).toBeGreaterThan(0.45)
    expect(ill / rolls).toBeLessThan(0.55)
  })
})

test.describe('a speaking pig: the lips flap', () => {
  const never = (): Face => {
    throw new Error('no roll while the pig is talking')
  }
  /** A speaking pig with angry resting eyes. */
  const talking: FaceFrame = { pick: never, resting: Eyes.Angry, speaking: true }
  /** A blink roll that starts no blink. */
  const NO_BLINK = mod(1, BLINK_ODDS)

  test('after a grin or an open mouth: the frown for two frames, or the open mouth for 2..5', { tag: '@nodata' }, () => {
    // exe: anim/faces.md, the lip picker 0x472D00 — mouth 0 or 3 (0x472D0A,
    // 0x472D0F), its coin at 0x472D83: even is mouth 2 held 2 (0x472D68), odd
    // mouth 3 held `2 + rand&3` (0x472D22..0x472D2E).
    for (const mouth of [Mouth.Grin, Mouth.Open]) {
      expect(pickLips(mouth, scripted(TAILS))).toEqual({ mouth: Mouth.Frown, frames: 2 })
      expect(pickLips(mouth, scripted(HEADS, mod(0, 4)))).toEqual({ mouth: Mouth.Open, frames: 2 })
      expect(pickLips(mouth, scripted(HEADS, mod(3, 4)))).toEqual({ mouth: Mouth.Open, frames: 5 })
    }
  })

  test('after any other mouth: the flat mouth for 2..5 frames, or gritted teeth for two', { tag: '@nodata' }, () => {
    // exe: 0x472D00, the coin at 0x472D19 — even is mouth 1 held `2 + rand&3`,
    // odd mouth 4 held 2 (0x472D43..0x472D68).
    for (const mouth of [Mouth.Flat, Mouth.Frown, Mouth.Gritted]) {
      expect(pickLips(mouth, scripted(TAILS, mod(1, 4)))).toEqual({ mouth: Mouth.Flat, frames: 3 })
      expect(pickLips(mouth, scripted(HEADS))).toEqual({ mouth: Mouth.Gritted, frames: 2 })
    }
  })

  test('the first change comes on the third frame of the line, and the eyes go back to rest', { tag: '@nodata' }, () => {
    // exe: 0x46DBFA — a line not yet counted (0xFF) starts the counter at 3,
    // and it falls one a frame (0x46DC0B); at nought the eyes go to the
    // resting eyes, no blink being up (0x46DC2A), and 0x472D00 sets the mouth.
    let roll = firstRoll({ eyes: Eyes.Relaxed, mouth: Mouth.Grin })
    roll = stepFace(roll, talking, scripted(NO_BLINK))
    expect(roll).toEqual({ face: { eyes: Eyes.Relaxed, mouth: Mouth.Grin }, blink: 0, lips: 2 })
    roll = stepFace(roll, talking, scripted(NO_BLINK))
    expect(roll.lips).toBe(1)
    roll = stepFace(roll, talking, scripted(TAILS, NO_BLINK))
    expect(roll).toEqual({ face: { eyes: Eyes.Angry, mouth: Mouth.Frown }, blink: 0, lips: 2 })
  })

  test('a lip change keeps a blink\'s shut eyes, and takes the blink down', { tag: '@nodata' }, () => {
    // exe: the eyes are left alone while `[pig+0x3C1]` is up (0x46DC1D), and
    // the lip picker clears that flag on every arm (0x472D39, 0x472D5B,
    // 0x472D74) — so the blink never runs out into a roll.
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Flat }, blink: 3, lips: 1 }
    expect(stepFace(blinking, talking, scripted(HEADS, NO_BLINK))).toEqual({
      face: { eyes: Eyes.Shut, mouth: Mouth.Gritted },
      blink: 0,
      lips: 2
    })
  })

  test('a blink\'s end gives a speaking pig its resting eyes instead of a roll', { tag: '@nodata' }, () => {
    // exe: 0x46DC8F — the speech handle is up, so the resting eyes (0x46DCAD)
    // and not the picker.
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Open }, blink: 1, lips: 4 }
    expect(stepFace(blinking, talking, scripted())).toEqual({
      face: { eyes: Eyes.Angry, mouth: Mouth.Open },
      blink: 0,
      lips: 3
    })
  })

  test('a clip that starts while the pig speaks does not roll its face', { tag: '@nodata' }, () => {
    // exe: the picker is called only while no line is up (0x4735D7).
    const roll: FaceRoll = { face: { eyes: Eyes.Angry, mouth: Mouth.Flat }, blink: 0, lips: 2 }
    expect(clipStarted(roll, talking)).toEqual(roll)
  })

  test('at the end of the line the face rolls, then the flat mouth goes on top', { tag: '@nodata' }, () => {
    // exe: 0x46DC38 — no speech handle and the counter still up: the picker
    // (0x46DC47), mouth 1 (0x46DC50), the counter back to 0xFF (0x46DC55).
    const roll: FaceRoll = { face: { eyes: Eyes.Angry, mouth: Mouth.Gritted }, blink: 0, lips: 2 }
    const ended: FaceFrame = { pick: () => ILL, resting: Eyes.Angry, speaking: false }
    expect(stepFace(roll, ended, scripted(NO_BLINK))).toEqual({
      face: { eyes: Eyes.Pained, mouth: Mouth.Flat },
      blink: 0,
      lips: null
    })
  })

  test('through a long line the mouth changes every 2..5 frames and never grins', { tag: '@nodata' }, () => {
    // exe: 0x472D00 never sets mouth 0, every hold it sets is 2..5 frames, and
    // after mouths 1, 2 and 4 it sets only 1 or 4 (0x472D14..0x472D74).
    const random = seeded(261)
    let roll = firstRoll({ eyes: Eyes.Relaxed, mouth: Mouth.Grin })
    let since = 0
    let changes = 0
    const holds = new Set<number>()
    const mouths = new Set<Mouth>()
    for (let frame = 0; frame < 10_000; frame++) {
      const before = roll.lips
      roll = stepFace(roll, talking, random)
      since++
      if (before !== null && roll.lips !== null && roll.lips > before) {
        if (changes > 0) holds.add(since)
        changes++
        since = 0
      }
      if (frame >= 2) mouths.add(roll.face.mouth)
    }
    expect([...holds].sort()).toEqual([2, 3, 4, 5])
    // Once out of the grin and the open mouth it never comes back to them: a
    // long line is the flat mouth and gritted teeth, turn about.
    expect(mouths.has(Mouth.Grin)).toBe(false)
    expect(mouths.has(Mouth.Flat) && mouths.has(Mouth.Gritted)).toBe(true)
    expect(changes).toBeGreaterThan(10_000 / 5)
  })
})

test.describe('a hit sets the face on the spot', () => {
  test('hand to hand: shut eyes, and the mouth 2 + rand%3', { tag: '@nodata' }, () => {
    // exe: the tail of Pig::HitByHandToHand — shut eyes (0x4786D1), then the
    // mouth 2 + rand%3 (0x4786E9).
    expect(hitFace(HitBy.HandToHand, scripted(mod(0, 3)))).toEqual({ eyes: Eyes.Shut, mouth: Mouth.Frown })
    expect(hitFace(HitBy.HandToHand, scripted(mod(2, 3)))).toEqual({ eyes: Eyes.Shut, mouth: Mouth.Gritted })
  })

  test('a round: the eyes rand%5, then the mouth 2 + rand%3', { tag: '@nodata' }, () => {
    // exe: the tail of Pig::HitByProjectile — the eyes rand%5 (0x478AD9), then
    // the mouth 2 + rand%3 (0x478AF1).
    expect(hitFace(HitBy.Projectile, scripted(mod(3, 5), mod(1, 3)))).toEqual({ eyes: Eyes.Wide, mouth: Mouth.Open })
    expect(hitFace(HitBy.Projectile, scripted(mod(0, 5), mod(0, 3)))).toEqual({
      eyes: Eyes.Relaxed,
      mouth: Mouth.Frown
    })
  })

  test('the blow leaves the blink and the lips running, and holds until the blink ends', { tag: '@nodata' }, () => {
    // exe: the two setters write the face and nothing else (0x441240,
    // 0x4412D0); the next silent roll is the blink's end (0x46DC9B).
    const blinking: FaceRoll = { face: { eyes: Eyes.Shut, mouth: Mouth.Grin }, blink: 2, lips: null }
    const struck = wasHit(blinking, HitBy.HandToHand, scripted(mod(1, 3)))
    expect(struck).toEqual({ face: { eyes: Eyes.Shut, mouth: Mouth.Open }, blink: 2, lips: null })
    const frame: FaceFrame = { pick: () => ILL, resting: Eyes.Angry, speaking: false }
    const held = stepFace(struck, frame, scripted())
    expect(held.face).toEqual(struck.face)
    expect(stepFace(held, frame, scripted()).face).toEqual(ILL)
  })
})
