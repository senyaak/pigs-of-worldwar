// Bink 1 films (`Language/Streams/*.bik`): pictures and sound out of a
// file's bytes. Pure, like the rest of src/lib/formats.
//
// The films are RAD Game Tools' Bink, and the install plays them through its
// own `binkw32.dll`. What the nine real films are is measured
// (`pigmap/films.md`, `pigmap/films.py`): revision `f`, 320×240, 25 fps, video
// flags 0, one audio track at 44 100 Hz, 16-bit stereo, the RDFT coder.
// That is all this reader builds; anything else is refused by name.
//
// The format is the one thing the exe cannot supply. It is built from the
// public descriptions — MultimediaWiki's "Bink Container", "Bink Video" and
// "Bink Audio" pages, and the behaviour of FFmpeg's Bink demuxer and
// decoders (libavformat/bink.c, libavcodec/bink.c, binkaudio.c), whose
// output the films were checked against — written here in our own code. The
// constant tables are read out of the install's `binkw32.dll`
// (`bink/tables.ts`).
//
// The container, all little-endian:
//
//   0  "BIK" and the revision letter     4  file size − 8
//   8  frame count                      12  largest frame, bytes
//  16  frame count again                20  width        24  height
//  28  frame-rate numerator             32  frame-rate denominator
//  36  video flags                      40  audio track count
//  then per track a dword (largest decoded audio packet), per track a word
//  sample rate and a word of flags, per track a dword track id; then the
//  frame index, frame count + 1 dwords, bit 0 of each marking a key frame.
//
// A frame is, per audio track, a dword size and that many bytes of audio
// packet (none when the size is under 4), then the video packet.
//
// A file that is not a Bink file is NO FILM, not an error: two of the
// install's eleven, `FMV 02.bik` and `FMV 09.bik`, are the one byte `#`, and
// the exe plays them as nothing — BinkOpen gives no handle and the player
// returns at once (`pigmap/films.md`, 0x43EF22).

import { Refusal } from '../failures'
import { BinkAudio } from './bink/audio'
import type { BinkTables } from './bink/tables'
import { BinkVideo, type BinkPicture } from './bink/video'

export type { BinkPicture } from './bink/video'
export { binkTables, type BinkTables } from './bink/tables'

/** Audio flag bits (MultimediaWiki, "Bink Container"). */
enum AudioFlag {
  Dct = 0x1000,
  Stereo = 0x2000,
  SixteenBit = 0x4000
}

export interface BinkTrack {
  sampleRate: number
  channels: number
  /** The flag word as stored. */
  flags: number
  id: number
}

export interface BinkFrameEntry {
  offset: number
  size: number
  key: boolean
}

export interface BinkHeader {
  /** The letter after "BIK". */
  revision: string
  width: number
  height: number
  /** Frames per second as the file states it, numerator over denominator. */
  rate: { num: number; den: number }
  videoFlags: number
  tracks: BinkTrack[]
  frames: BinkFrameEntry[]
}

/** One frame: its picture, and per audio track the samples it carries. */
export interface BinkFrame {
  index: number
  /** Good until the next frame is decoded. */
  picture: BinkPicture
  /**
   * Per track, the samples this frame's packet carries, interleaved floats
   * (left, right, left, …) with full scale at ±1 — a 16-bit sample over
   * 32 768. The coder does not clamp: a peak can pass 1 a little, and a
   * player clamps when it converts. The sound runs ahead of the pictures
   * in the file — the first frame carries 0.78 s of it — so it is a stream
   * to queue, not the frame's own 40 ms (docs/facts/films.md).
   */
  audio: Float32Array[]
}

const HEADER_BYTES = 44
const SIGNATURE = 'BIK'

/** The header and frame index, or null when the bytes are no Bink file. */
export function readBinkHeader(bytes: Uint8Array): BinkHeader | null {
  if (bytes.length < HEADER_BYTES) return null
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2]) !== SIGNATURE) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u32 = (at: number): number => view.getUint32(at, true)
  const revision = String.fromCharCode(bytes[3])
  const frameCount = u32(8)
  const trackCount = u32(40)
  let at = HEADER_BYTES + trackCount * 4
  const tracks: BinkTrack[] = []
  for (let t = 0; t < trackCount; t++, at += 4) {
    const flags = view.getUint16(at + 2, true)
    tracks.push({ sampleRate: view.getUint16(at, true), channels: flags & AudioFlag.Stereo ? 2 : 1, flags, id: 0 })
  }
  for (const track of tracks) {
    track.id = u32(at)
    at += 4
  }
  if (at + (frameCount + 1) * 4 > bytes.length) throw new Error('Bink frame index runs past the end of the file')
  const frames: BinkFrameEntry[] = []
  for (let i = 0; i < frameCount; i++, at += 4) {
    const start = u32(at) & ~1
    const next = u32(at + 4) & ~1
    if (next < start || next > bytes.length) throw new Error(`Bink frame ${i} runs past the end of the file`)
    frames.push({ offset: start, size: next - start, key: (u32(at) & 1) === 1 })
  }
  return {
    revision,
    width: u32(20),
    height: u32(24),
    rate: { num: u32(28), den: u32(32) },
    videoFlags: u32(36),
    tracks,
    frames
  }
}

/** A film opened for decoding, frame after frame from the first. */
export class BinkFilm {
  private readonly video: BinkVideo
  private readonly audio: BinkAudio[]
  private next = 0

  constructor(
    private readonly bytes: Uint8Array,
    readonly header: BinkHeader,
    tables: BinkTables
  ) {
    if (header.revision !== 'f') throw new Refusal(`Bink revision ${header.revision} is not built: the install ships only f`)
    if (header.videoFlags !== 0) throw new Refusal(`Bink video flags ${header.videoFlags} are not built: the install's are 0`)
    for (const track of header.tracks) {
      if (track.flags & AudioFlag.Dct) throw new Refusal('Bink DCT audio is not built: the install uses the RDFT coder')
      if (!(track.flags & AudioFlag.SixteenBit)) throw new Refusal('Bink 8-bit audio is not built: the install is 16-bit')
    }
    this.video = new BinkVideo(header.width, header.height, tables)
    this.audio = header.tracks.map((t) => new BinkAudio(t.sampleRate, t.channels, tables))
  }

  get frameCount(): number {
    return this.header.frames.length
  }

  /** Seconds the film runs: its frames at its rate. */
  get seconds(): number {
    return (this.frameCount * this.header.rate.den) / this.header.rate.num
  }

  /** The next frame, or null after the last. */
  nextFrame(): BinkFrame | null {
    if (this.next >= this.frameCount) return null
    const index = this.next++
    const entry = this.header.frames[index]
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset + entry.offset, entry.size)
    let at = 0
    const audio = this.audio.map((decoder) => {
      const size = view.getUint32(at, true)
      at += 4
      if (size > entry.size - at) throw new Error(`Bink frame ${index}: audio packet past the frame`)
      const packet = this.bytes.subarray(entry.offset + at, entry.offset + at + size)
      at += size
      return size >= 4 ? decoder.decode(packet) : new Float32Array(0)
    })
    const picture = this.video.decode(this.bytes.subarray(entry.offset + at, entry.offset + entry.size))
    return { index, picture, audio }
  }
}

/** The film in `bytes`, or null when they hold none (a placeholder). */
export function openFilm(bytes: Uint8Array, tables: BinkTables): BinkFilm | null {
  const header = readBinkHeader(bytes)
  return header ? new BinkFilm(bytes, header, tables) : null
}
