// PHASE 000 (formats) — the nine films decode, every frame of them, and the
// two one-byte placeholders are no film. The reader is lib/formats/bink.ts
// (docs/facts/films.md); this runs it over the install's own files and its
// own binkw32.dll, whose tables the decoder reads.
//
// Each film is decoded whole, pictures and sound: about 25 s for the nine on
// the development machine, FMV 01 and FMV 08 the longest at about 6 s each.
//
// The expected numbers are measured, never the reader's own output:
// - frames, size and rate: `pigmap/films.md` (`pigmap/films.py`);
// - the MD5s (of frame 0, of the first picture, and one digest of every
//   frame), the first frame that is not flat black, its luma range and the
//   audio length: `pigmap/bink.md` (`pigmap/bink.py films`), FFmpeg's
//   reference decode of the same files.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { binkTables, openFilm, readBinkHeader, type BinkPicture } from '../../src/lib/formats/bink'

const read = (relPath: string): Uint8Array => new Uint8Array(readFileSync(path.join(GAME_DIR, relPath)))
const film = (name: string): Uint8Array => read(`Language/Streams/${name}.bik`)

/** FFmpeg's MD5 of a frame as packed YUV 4:2:0: Y, then U, then V. */
const md5 = (p: BinkPicture): string => createHash('md5').update(p.y).update(p.u).update(p.v).digest('hex')

const flatBlack = (p: BinkPicture): boolean =>
  p.y.every((v) => v === 16) && p.u.every((v) => v === 128) && p.v.every((v) => v === 128)

// pigmap/bink.md: frame 0 of the seven films that open on black.
const BLACK_MD5 = '8e4dd5c5c31a54672e30503f6ee13321'

interface Expected {
  name: string
  /** pigmap/films.md: frames at 25 fps. */
  frames: number
  seconds: number
  /** pigmap/bink.md: the first frame that is not one flat colour. */
  firstPicture: number
  pictureMd5: string
  /** pigmap/bink.md: that frame's darkest and brightest luma. */
  luma: [number, number]
  /** pigmap/bink.md: the MD5 of every frame's MD5, each as hex and a line feed. */
  everyFrame: string
}

const FILMS: Expected[] = [
  { name: 'InfoLogo', frames: 150, seconds: 6.0, firstPicture: 0, pictureMd5: '0d0c29b53d70e50876c1fb16874aa752', luma: [14, 133], everyFrame: 'a2f8fb3a9db91157e944a8a77838e4db' },
  { name: 'Sheff', frames: 88, seconds: 3.52, firstPicture: 0, pictureMd5: 'bb5889ed9b6bc648f6c72dce61248ed9', luma: [16, 228], everyFrame: 'b8e85e6ccf3d4906ce0640ef625f9d00' },
  { name: 'FMV 01', frames: 3031, seconds: 121.24, firstPicture: 251, pictureMd5: '271b239ab42831d17cf492a2fc145d24', luma: [16, 233], everyFrame: 'd35327c0ed3387389cd3f3f1eb8c9903' },
  { name: 'FMV 03', frames: 1150, seconds: 46.0, firstPicture: 4, pictureMd5: 'd6becaffb5c614ecde4d70b96d9def23', luma: [16, 23], everyFrame: 'b00f6207fe88b5d4280c1d4f510e3328' },
  { name: 'FMV 04', frames: 1695, seconds: 67.8, firstPicture: 5, pictureMd5: 'd4b5e7887004e8405a3eb2774b50b7ea', luma: [16, 137], everyFrame: '4da7d6432f8ecd70d298f6ed85cf55d7' },
  { name: 'FMV 05', frames: 1218, seconds: 48.72, firstPicture: 4, pictureMd5: 'd6becaffb5c614ecde4d70b96d9def23', luma: [16, 23], everyFrame: '85d2a717e27f99b9f7777fa2575774a3' },
  { name: 'FMV 06', frames: 1273, seconds: 50.92, firstPicture: 4, pictureMd5: 'f023313dfff02ffb898bc7e2b41a279c', luma: [16, 22], everyFrame: '98eb612e189081d78123b5b28b9c7188' },
  { name: 'FMV 07', frames: 818, seconds: 32.72, firstPicture: 4, pictureMd5: 'd6becaffb5c614ecde4d70b96d9def23', luma: [16, 23], everyFrame: 'd24b8a9d44c8a5e31aaa282df0c60f4d' },
  { name: 'FMV 08', frames: 2261, seconds: 90.44, firstPicture: 4, pictureMd5: 'f023313dfff02ffb898bc7e2b41a279c', luma: [16, 22], everyFrame: 'dac4b32c267e6fc18ab808b0c9915c93' }
]

const tables = binkTables(read('binkw32.dll'))

for (const expected of FILMS) {
  test(`${expected.name} decodes to ${expected.frames} frames of 320×240 and its length of stereo sound`, () => {
    const opened = openFilm(film(expected.name), tables)
    expect(opened).not.toBeNull()
    if (!opened) return
    // pigmap/films.md: BIKf, 320×240, 25/1 fps, one 44 100 Hz stereo track.
    expect(opened.header.revision).toBe('f')
    expect(opened.header.rate).toEqual({ num: 25, den: 1 })
    expect(opened.header.tracks.map((t) => [t.sampleRate, t.channels])).toEqual([[44100, 2]])
    expect(opened.frameCount).toBe(expected.frames)
    expect(opened.seconds).toBeCloseTo(expected.seconds, 6)

    let samples = 0
    let peak = 0
    let frameMd5s = ''
    for (let i = 0; i < expected.frames; i++) {
      const frame = opened.nextFrame()
      if (!frame) throw new Error(`${expected.name} ended at frame ${i}`)
      const p = frame.picture
      expect([p.width, p.height, p.y.length, p.u.length, p.v.length]).toEqual([320, 240, 76800, 19200, 19200])
      frameMd5s += `${md5(p)}
`
      if (i === 0) {
        // pigmap/bink.md: FFmpeg's frame 0 — a picture, or the flat black seven open on.
        expect(md5(p)).toBe(expected.firstPicture === 0 ? expected.pictureMd5 : BLACK_MD5)
      }
      // pigmap/bink.md: every frame before the first picture is flat black.
      if (i < expected.firstPicture) expect(flatBlack(p)).toBe(true)
      if (i === expected.firstPicture) {
        expect(md5(p)).toBe(expected.pictureMd5)
        // The first picture, checked on its pixels: not one colour, and the
        // luma range FFmpeg's decode of it has.
        expect(flatBlack(p)).toBe(false)
        expect([p.y.reduce((a, v) => Math.min(a, v), 255), p.y.reduce((a, v) => Math.max(a, v), 0)]).toEqual(expected.luma)
      }
      for (const v of frame.audio[0]) {
        samples++
        peak = Math.max(peak, Math.abs(v))
      }
    }
    expect(opened.nextFrame()).toBeNull()
    // pigmap/bink.md: every frame as FFmpeg decodes it, to the bit.
    expect(createHash('md5').update(frameMd5s).digest('hex')).toBe(expected.everyFrame)
    // pigmap/bink.md: the stated audio sizes sum to frames × 44 100 / 25
    // sample pairs, two interleaved floats each.
    expect(samples).toBe((expected.frames * 44100 * 2) / 25)
    // pigmap/films.md: each film plays "with its own stereo soundtrack".
    expect(peak).toBeGreaterThan(0)
  })
}

test('the two one-byte placeholders are no film, not an error', () => {
  for (const name of ['FMV 02', 'FMV 09']) {
    const bytes = film(name)
    // pigmap/films.md: the one byte `#` (0x23), which the exe plays as nothing.
    expect([...bytes]).toEqual([0x23])
    expect(readBinkHeader(bytes)).toBeNull()
    expect(openFilm(bytes, tables)).toBeNull()
  }
})
