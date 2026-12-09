// Bink audio, the RDFT coder: one track's packet in, interleaved float
// samples out.
//
// After MultimediaWiki, "Bink Audio", and the decoding FFmpeg's
// libavcodec/binkaudio.c performs for the RDFT variant (audio flag 0x1000
// clear — every film in the install, `pigmap/films.md`). The two lists it
// needs, the run lengths and the band edges, are the install's own
// (`tables.ts`).
//
// The RDFT coder codes the channels INTERLEAVED, as one signal at
// rate × channels: a stereo 44 100 Hz track is one stream at 88 200 whose
// even samples are the left channel and odd ones the right. It is cut into
// blocks of `frameLength` samples (2048 at 44 100 Hz and up, 1024 from
// 22 050, 512 below; doubled per doubling of the channels), each overlapping
// the next by a sixteenth, so a block yields `frameLength × 15/16` new
// samples. A block is:
//
// - two floats (5-bit exponent, 23-bit mantissa, sign bit): the DC and
//   Nyquist terms;
// - one 8-bit quantiser index per band (bands split the spectrum at the
//   critical-band edges), the quantiser being e^(0.15289·index) scaled;
// - the other coefficients in runs: a bit, and if set a 4-bit run code
//   (the run is that entry of the run-length list times 8, else the run is
//   8), then a 4-bit width; width 0 zeroes the run, otherwise each
//   coefficient is `width` bits of magnitude and, if not 0, a sign bit;
// - an inverse real DFT back to samples, the first sixteenth of the block
//   cross-faded linearly with the last sixteenth of the block before.
//
// A packet is a 32-bit count of the bytes of 16-bit samples it decodes to,
// then blocks, each starting on a 32-bit boundary, to the end of the packet.

import { BitReader } from './bits'
import { Fft } from './fft'
import type { BinkTables } from './tables'

/** e-folds per quantiser step: 0.0664 / log10(e), as FFmpeg's decoder documents it. */
const QUANT_STEP = 0.15289164787221953823

export class BinkAudio {
  /** Samples per block of the interleaved signal. */
  readonly frameLength: number
  private readonly overlap: number
  private readonly bands: Int32Array
  private readonly quantTable = new Float32Array(96)
  private readonly root: number
  private readonly coeffs: Float32Array
  private readonly previous: Float32Array
  private readonly fft: Fft
  private readonly re: Float64Array
  private readonly im: Float64Array
  private first = true

  constructor(
    readonly sampleRate: number,
    readonly channels: number,
    private readonly tables: BinkTables
  ) {
    let lengthBits = sampleRate < 22050 ? 9 : sampleRate < 44100 ? 10 : 11
    lengthBits += 31 - Math.clz32(channels)
    const rate = sampleRate * channels
    this.frameLength = 1 << lengthBits
    this.overlap = this.frameLength >> 4
    const halfRate = (rate + 1) >> 1
    this.root = 2 / (Math.sqrt(this.frameLength) * 32768)
    for (let i = 0; i < 96; i++) this.quantTable[i] = Math.fround(Math.exp(Math.fround(i * QUANT_STEP))) * this.root
    const edges = tables.bandEdges
    let bandCount = 1
    while (bandCount <= edges.length && halfRate > edges[bandCount - 1]) bandCount++
    this.bands = new Int32Array(bandCount + 1)
    this.bands[0] = 2
    for (let i = 1; i < bandCount; i++) {
      this.bands[i] = Math.floor((edges[i - 1] * this.frameLength) / halfRate) & ~1
    }
    this.bands[bandCount] = this.frameLength
    this.coeffs = new Float32Array(this.frameLength)
    this.previous = new Float32Array(this.overlap)
    this.fft = new Fft(this.frameLength)
    this.re = new Float64Array(this.frameLength)
    this.im = new Float64Array(this.frameLength)
  }

  /** New interleaved samples a block yields. */
  get blockSamples(): number {
    return this.frameLength - this.overlap
  }

  /**
   * The interleaved samples a packet holds. Its blocks yield whole blocks of
   * samples; the packet's leading count says how many of them are the film's
   * (bytes of 16-bit samples), and the rest — only ever in a film's last
   * audio packet — is cut. Over each of the nine films the counts add up to
   * exactly the film's frames at 44 100 Hz (`docs/facts/films.md`).
   */
  decode(packet: Uint8Array): Float32Array {
    const bits = new BitReader(packet)
    const stated = bits.bits(32) >>> 1
    const blocks: Float32Array[] = []
    while (bits.left() > 0) {
      blocks.push(this.block(bits))
      bits.alignTo32()
    }
    const samples = new Float32Array(blocks.length * this.blockSamples)
    blocks.forEach((b, i) => samples.set(b, i * this.blockSamples))
    if (stated > samples.length) throw new Error(`Bink audio packet states ${stated} samples and holds ${samples.length}`)
    return samples.subarray(0, stated)
  }

  private block(bits: BitReader): Float32Array {
    const n = this.frameLength
    const coeffs = this.coeffs
    coeffs[0] = readFloat(bits) * this.root
    coeffs[1] = readFloat(bits) * this.root
    const bandCount = this.bands.length - 1
    if (bits.left() < bandCount * 8) throw new Error('Bink audio block cut short')
    const quant = new Float32Array(bandCount)
    for (let i = 0; i < bandCount; i++) quant[i] = this.quantTable[Math.min(bits.bits(8), 95)]
    let k = 0
    let q = quant[0]
    let i = 2
    while (i < n) {
      let j = i + 8
      if (bits.bit()) j = i + this.tables.audioRuns[bits.bits(4)] * 8
      if (j > n) j = n
      const width = bits.bits(4)
      if (width === 0) {
        coeffs.fill(0, i, j)
        i = j
        while (this.bands[k] < i) q = quant[k++]
      } else {
        for (; i < j; i++) {
          if (this.bands[k] === i) q = quant[k++]
          const c = bits.bits(width)
          coeffs[i] = c === 0 ? 0 : bits.bit() ? -q * c : q * c
        }
      }
    }
    const out = this.inverse()
    const count = this.overlap
    if (!this.first) {
      for (let s = 0; s < count; s++) out[s] = (this.previous[s] * (count - s) + out[s] * s) / count
    }
    this.previous.set(out.subarray(n - count, n))
    this.first = false
    return out.slice(0, this.blockSamples)
  }

  /**
   * The inverse real DFT of `coeffs` — c₀ the DC term, c₁ the Nyquist term,
   * then (a_k, b_k) pairs for k = 1 … n/2 − 1:
   *
   *   x[t] = ½·c₀ + ½·(−1)ᵗ·c₁ + Σₖ (a_k·cos(2πkt/n) + b_k·sin(2πkt/n))
   *
   * The sine terms' sign and the halves are FFmpeg's RDFT as its Bink audio
   * decoder uses it; its output for InfoLogo, Sheff and FMV 03 agrees with
   * this to float precision.
   */
  private inverse(): Float32Array {
    const n = this.frameLength
    const c = this.coeffs
    const re = this.re
    const im = this.im
    re[0] = c[0]
    im[0] = 0
    re[n >> 1] = c[1]
    im[n >> 1] = 0
    for (let k = 1; k < n >> 1; k++) {
      re[k] = c[2 * k]
      im[k] = -c[2 * k + 1]
      re[n - k] = re[k]
      im[n - k] = -im[k]
    }
    this.fft.inverse(re, im)
    const out = new Float32Array(n)
    for (let s = 0; s < n; s++) out[s] = re[s] * 0.5
    return out
  }
}

/** Bink's packed float: 5-bit power, 23-bit mantissa, a sign bit. */
function readFloat(bits: BitReader): number {
  const power = bits.bits(5)
  const f = bits.bits(23) * 2 ** (power - 23)
  return bits.bit() ? -f : f
}
