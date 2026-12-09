// Bink 1 video, revision f: one packet in, one YUV 4:2:0 picture out.
//
// After MultimediaWiki, "Bink Video" (planes, bundles, block types) and the
// decoding FFmpeg's libavcodec/bink.c performs for revisions before `i`,
// which is what the description leaves open. The tables are the install's
// own (`tables.ts`).
//
// A packet is three planes in a row — luma, then the two chroma planes at
// half size (for this revision the blue-difference plane first) — each
// starting on a 32-bit boundary. A plane is cut into 8×8 blocks and coded a
// row of blocks at a time. Before every row the nine BUNDLES may top
// themselves up: each is a queue of values (block types, sub-block types,
// colours, patterns, the two motion offsets, the two DC lists and run
// lengths), and a bundle reads a new batch only once its last batch is
// spent. The blocks then take their values from the bundles in order and
// read the rest — a pattern number, a fill bit, DCT coefficients, residue
// bits — straight from the stream.
//
// The ten block types:
//
//   0 skip      the block as it was in the last picture
//   1 scaled    a 16×16 block drawn as an 8×8 one (sub-type 3, 5, 6, 8 or 9)
//               doubled; it covers the block to its right and the two below
//   2 motion    an 8×8 copy out of the last picture, offset
//   3 run       a pattern order, filled by runs of one colour or of colours
//   4 residue   a motion copy plus a sparse correction, bit plane by bit plane
//   5 intra     an 8×8 inverse DCT
//   6 fill      one colour
//   7 inter     a motion copy plus an inverse DCT added on
//   8 pattern   two colours and a 64-bit mask
//   9 raw       64 colours

import { BitReader } from './bits'
import { idctAdd, idctPut } from './idct'
import type { BinkTables } from './tables'
import { identityTree, readSymbol, readTree, shapeLookups, type ShapeLookups, type Tree } from './trees'

/** One decoded picture: three planes of bytes, the chroma at half size. */
export interface BinkPicture {
  width: number
  height: number
  /** Luma, `width × height`, row after row. */
  y: Uint8Array
  /** Blue-difference chroma, `width/2 × height/2`. */
  u: Uint8Array
  /** Red-difference chroma, `width/2 × height/2`. */
  v: Uint8Array
}

enum Source {
  BlockTypes,
  SubBlockTypes,
  Colours,
  Pattern,
  XOffset,
  YOffset,
  IntraDc,
  InterDc,
  Run
}
const SOURCES = 9

enum Block {
  Skip,
  Scaled,
  Motion,
  Run,
  Residue,
  Intra,
  Fill,
  Inter,
  Pattern,
  Raw
}

/** Bits of the first value of a DC batch. */
const DC_START_BITS = 11

interface Bundle {
  /** Bits of a batch's count. */
  countBits: number
  tree: Tree
  values: Int16Array
  /** Where the next batch is written. */
  filled: number
  /** Where the next value is taken. */
  taken: number
  /** A batch of 0 said the plane needs no more. */
  done: boolean
}

const log2 = (n: number): number => 31 - Math.clz32(n)

export class BinkVideo {
  private readonly lookups: ShapeLookups
  private readonly bundles: Bundle[]
  private readonly colourHigh: Tree[] = Array.from({ length: 16 }, identityTree)
  private colourLast = 0
  private current: BinkPicture
  private last: BinkPicture
  private readonly dct = new Int32Array(64)
  private readonly coefIndex = new Int32Array(64)
  private readonly small = new Uint8Array(64)
  private readonly residue = new Int16Array(64)

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly tables: BinkTables
  ) {
    this.lookups = shapeLookups(tables)
    const capacity = ((width + 7) >> 3) * ((height + 7) >> 3) * 64 + 64
    this.bundles = Array.from({ length: SOURCES }, () => ({
      countBits: 0,
      tree: identityTree(),
      values: new Int16Array(capacity),
      filled: 0,
      taken: 0,
      done: false
    }))
    this.current = blankPicture(width, height)
    this.last = blankPicture(width, height)
  }

  /** Decodes one packet; the picture is good until the next call. */
  decode(packet: Uint8Array): BinkPicture {
    const bits = new BitReader(packet)
    const pic = this.current
    this.plane(bits, pic.y, this.last.y, this.width, this.height, false)
    this.plane(bits, pic.u, this.last.u, this.width >> 1, this.height >> 1, true)
    this.plane(bits, pic.v, this.last.v, this.width >> 1, this.height >> 1, true)
    this.current = this.last
    this.last = pic
    return pic
  }

  private plane(
    bits: BitReader,
    dst: Uint8Array,
    prev: Uint8Array,
    width: number,
    height: number,
    chroma: boolean
  ): void {
    const stride = width
    const bw = chroma ? (this.width + 15) >> 4 : (this.width + 7) >> 3
    const bh = chroma ? (this.height + 15) >> 4 : (this.height + 7) >> 3
    this.startPlane(bits, Math.max(width, 8), bw)
    const lastRef = (bw - 1) * 8 + (bh - 1) * 8 * stride
    const b = this.bundles
    for (let by = 0; by < bh; by++) {
      this.readBlockTypes(bits, b[Source.BlockTypes])
      this.readBlockTypes(bits, b[Source.SubBlockTypes])
      this.readColours(bits, b[Source.Colours])
      this.readPatterns(bits, b[Source.Pattern])
      this.readMotion(bits, b[Source.XOffset])
      this.readMotion(bits, b[Source.YOffset])
      this.readDcs(bits, b[Source.IntraDc], false)
      this.readDcs(bits, b[Source.InterDc], true)
      this.readRuns(bits, b[Source.Run])
      for (let bx = 0; bx < bw; bx++) {
        const at = by * 8 * stride + bx * 8
        let type = take(b[Source.BlockTypes])
        // The lower half of a scaled block above: already drawn.
        if (by & 1 && type === Block.Scaled) {
          bx++
          continue
        }
        const motionRef = (): number => {
          const ref = at + take(b[Source.XOffset]) + take(b[Source.YOffset]) * stride
          if (ref < 0 || ref > lastRef) throw new Error(`Bink motion copy out of the picture at block ${bx},${by}`)
          return ref
        }
        switch (type) {
          case Block.Skip:
            copy8(dst, at, prev, at, stride)
            break
          case Block.Scaled: {
            type = take(b[Source.SubBlockTypes])
            const small = this.small
            switch (type) {
              case Block.Run:
                this.runFill(bits, small, 0, 8)
                break
              case Block.Intra:
                this.readDct(bits, b[Source.IntraDc], this.tables.intraQuant)
                idctPut(this.dct, small, 0, 8)
                break
              case Block.Fill:
                fill(dst, at, stride, 16, take(b[Source.Colours]))
                break
              case Block.Pattern:
                this.patternFill(small, 0, 8)
                break
              case Block.Raw:
                for (let i = 0; i < 64; i++) small[i] = take(b[Source.Colours])
                break
              default:
                throw new Error(`Bink scaled block of sub-type ${type}`)
            }
            if (type !== Block.Fill) scaleUp(small, dst, at, stride)
            bx++
            break
          }
          case Block.Motion:
            copy8(dst, at, prev, motionRef(), stride)
            break
          case Block.Run:
            this.runFill(bits, dst, at, stride)
            break
          case Block.Residue: {
            copy8(dst, at, prev, motionRef(), stride)
            this.readResidue(bits, bits.bits(7))
            const r = this.residue
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) dst[at + y * stride + x] += r[y * 8 + x]
            break
          }
          case Block.Intra:
            this.readDct(bits, b[Source.IntraDc], this.tables.intraQuant)
            idctPut(this.dct, dst, at, stride)
            break
          case Block.Fill:
            fill(dst, at, stride, 8, take(b[Source.Colours]))
            break
          case Block.Inter:
            copy8(dst, at, prev, motionRef(), stride)
            this.readDct(bits, b[Source.InterDc], this.tables.interQuant)
            idctAdd(this.dct, dst, at, stride)
            break
          case Block.Pattern:
            this.patternFill(dst, at, stride)
            break
          case Block.Raw:
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) dst[at + y * stride + x] = take(b[Source.Colours])
            break
          default:
            throw new Error(`Bink block of type ${type}`)
        }
      }
    }
    bits.alignTo32()
  }

  /** Each bundle's count width and tree, at the head of a plane. */
  private startPlane(bits: BitReader, width: number, bw: number): void {
    const b = this.bundles
    b[Source.BlockTypes].countBits = log2((width >> 3) + 511) + 1
    b[Source.SubBlockTypes].countBits = log2((width >> 4) + 511) + 1
    b[Source.Colours].countBits = log2(bw * 64 + 511) + 1
    b[Source.IntraDc].countBits = log2((width >> 3) + 511) + 1
    b[Source.InterDc].countBits = log2((width >> 3) + 511) + 1
    b[Source.XOffset].countBits = log2((width >> 3) + 511) + 1
    b[Source.YOffset].countBits = log2((width >> 3) + 511) + 1
    b[Source.Pattern].countBits = log2((bw << 3) + 511) + 1
    b[Source.Run].countBits = log2(bw * 48 + 511) + 1
    for (let s = 0; s < SOURCES; s++) {
      if (s === Source.Colours) {
        for (const tree of this.colourHigh) readTree(bits, tree)
        this.colourLast = 0
      }
      if (s !== Source.IntraDc && s !== Source.InterDc) readTree(bits, b[s].tree)
      b[s].filled = 0
      b[s].taken = 0
      b[s].done = false
    }
  }

  /** The size of the bundle's next batch, or 0 when it reads none now. */
  private batch(bits: BitReader, b: Bundle): number {
    if (b.done || b.filled > b.taken) return 0
    const count = bits.bits(b.countBits)
    if (count === 0) {
      b.done = true
      return 0
    }
    if (b.filled + count > b.values.length) throw new Error('Bink bundle overflows its plane')
    return count
  }

  private symbol(bits: BitReader, tree: Tree): number {
    return readSymbol(bits, this.lookups, tree)
  }

  private readRuns(bits: BitReader, b: Bundle): void {
    const count = this.batch(bits, b)
    if (!count) return
    if (bits.bit()) {
      b.values.fill(bits.bits(4), b.filled, b.filled + count)
      b.filled += count
    } else {
      for (let i = 0; i < count; i++) b.values[b.filled++] = this.symbol(bits, b.tree)
    }
  }

  private readMotion(bits: BitReader, b: Bundle): void {
    const count = this.batch(bits, b)
    if (!count) return
    if (bits.bit()) {
      let v = bits.bits(4)
      if (v && bits.bit()) v = -v
      b.values.fill(v, b.filled, b.filled + count)
      b.filled += count
    } else {
      for (let i = 0; i < count; i++) {
        let v = this.symbol(bits, b.tree)
        if (v && bits.bit()) v = -v
        b.values[b.filled++] = v
      }
    }
  }

  private readBlockTypes(bits: BitReader, b: Bundle): void {
    const count = this.batch(bits, b)
    if (!count) return
    const end = b.filled + count
    if (bits.bit()) {
      b.values.fill(bits.bits(4), b.filled, end)
      b.filled = end
      return
    }
    let last = 0
    while (b.filled < end) {
      const v = this.symbol(bits, b.tree)
      if (v < 12) {
        last = v
        b.values[b.filled++] = v
      } else {
        const run = this.tables.blockTypeRuns[v - 12]
        if (end - b.filled < run) throw new Error('Bink block-type run past its batch')
        b.values.fill(last, b.filled, b.filled + run)
        b.filled += run
      }
    }
  }

  private readPatterns(bits: BitReader, b: Bundle): void {
    const count = this.batch(bits, b)
    for (let i = 0; i < count; i++) {
      const low = this.symbol(bits, b.tree)
      b.values[b.filled++] = low | (this.symbol(bits, b.tree) << 4)
    }
  }

  /** A colour: its high nibble through the tree the last high nibble picks,
   * its low nibble through the bundle's tree; the byte is sign-and-magnitude
   * around 128 in this revision. */
  private colour(bits: BitReader, b: Bundle): number {
    this.colourLast = this.symbol(bits, this.colourHigh[this.colourLast])
    const v = (this.colourLast << 4) | this.symbol(bits, b.tree)
    return v & 0x80 ? 0x80 - (v & 0x7f) : 0x80 + v
  }

  private readColours(bits: BitReader, b: Bundle): void {
    const count = this.batch(bits, b)
    if (!count) return
    if (bits.bit()) {
      b.values.fill(this.colour(bits, b), b.filled, b.filled + count)
      b.filled += count
    } else {
      for (let i = 0; i < count; i++) b.values[b.filled++] = this.colour(bits, b)
    }
  }

  /** DCs: a first value, then deltas in groups of eight, each group with its
   * own bit width (0 = the group repeats the running value). */
  private readDcs(bits: BitReader, b: Bundle, signed: boolean): void {
    const count = this.batch(bits, b)
    if (!count) return
    let v = bits.bits(DC_START_BITS - (signed ? 1 : 0))
    if (v && signed && bits.bit()) v = -v
    b.values[b.filled++] = v
    for (let i = 0; i < count - 1; i += 8) {
      const group = Math.min(count - 1 - i, 8)
      const width = bits.bits(4)
      for (let j = 0; j < group; j++) {
        if (width) {
          let d = bits.bits(width)
          if (d && bits.bit()) d = -d
          v += d
          if (v < -32768 || v > 32767) throw new Error('Bink DC out of range')
        }
        b.values[b.filled++] = v
      }
    }
  }

  /** A run block: a pattern order, filled run by run. */
  private runFill(bits: BitReader, dst: Uint8Array, at: number, stride: number): void {
    const colours = this.bundles[Source.Colours]
    const order = this.tables.patterns
    let p = bits.bits(4) * 64
    let i = 0
    const put = (v: number): void => {
      const pos = order[p++]
      dst[at + (pos >> 3) * stride + (pos & 7)] = v
    }
    do {
      const run = take(this.bundles[Source.Run]) + 1
      i += run
      if (i > 64) throw new Error('Bink run block past 64 pixels')
      if (bits.bit()) {
        const v = take(colours)
        for (let j = 0; j < run; j++) put(v)
      } else {
        for (let j = 0; j < run; j++) put(take(colours))
      }
    } while (i < 63)
    if (i === 63) put(take(colours))
  }

  private patternFill(dst: Uint8Array, at: number, stride: number): void {
    const c0 = take(this.bundles[Source.Colours])
    const c1 = take(this.bundles[Source.Colours])
    for (let y = 0; y < 8; y++) {
      let mask = take(this.bundles[Source.Pattern])
      for (let x = 0; x < 8; x++, mask >>= 1) dst[at + y * stride + x] = mask & 1 ? c1 : c0
    }
  }

  /**
   * DCT coefficients into `this.dct`, dequantised. The DC comes from its
   * bundle; the 63 others are coded as a bit-plane walk over a list of
   * coefficient groups (from the top bit width down, each listed group
   * either splits into four or yields its coefficients), then a 4-bit
   * quantiser picks the matrix row.
   */
  private readDct(bits: BitReader, dcs: Bundle, quant: Uint32Array): void {
    const block = this.dct
    block.fill(0)
    block[0] = take(dcs)
    const scan = this.tables.scan
    const idx = this.coefIndex
    let found = 0
    const list = new Int32Array(128)
    const mode = new Int32Array(128)
    let start = 64
    let end = 64
    const push = (c: number, m: number): void => {
      list[end] = c
      mode[end++] = m
    }
    push(4, 0)
    push(24, 0)
    push(44, 0)
    push(1, 3)
    push(2, 3)
    push(3, 3)
    const value = (width: number): number => {
      if (!width) return bits.bit() ? -1 : 1
      const t = bits.bits(width) | (1 << width)
      return bits.bit() ? -t : t
    }
    for (let width = bits.bits(4) - 1; width >= 0; width--) {
      let pos = start
      while (pos < end) {
        if (!(mode[pos] | list[pos]) || !bits.bit()) {
          pos++
          continue
        }
        let c = list[pos]
        const m = mode[pos]
        if (m === 1) {
          mode[pos] = 2
          for (let i = 0; i < 3; i++) {
            c += 4
            push(c, 2)
          }
        } else if (m === 3) {
          block[scan[c]] = value(width)
          idx[found++] = c
          list[pos] = 0
          mode[pos++] = 0
        } else {
          if (m === 0) {
            list[pos] = c + 4
            mode[pos] = 1
          } else {
            list[pos] = 0
            mode[pos++] = 0
          }
          for (let i = 0; i < 4; i++, c++) {
            if (bits.bit()) {
              list[--start] = c
              mode[start] = 3
            } else {
              block[scan[c]] = value(width)
              idx[found++] = c
            }
          }
        }
      }
    }
    // The DLL's matrices are in pixel order, so a coefficient's dequantiser
    // is found at its place in the block, not at its place in the scan.
    const row = bits.bits(4) * 64
    block[0] = Math.imul(block[0], quant[row]) >> 11
    for (let i = 0; i < found; i++) {
      const at = scan[idx[i]]
      block[at] = Math.imul(block[at], quant[row + at]) >> 11
    }
  }

  /** A residue: `masks` signed powers of two, top bit plane first, into
   * `this.residue` — the same group walk as the DCT, plus a pass that
   * grows the coefficients already found. */
  private readResidue(bits: BitReader, masks: number): void {
    const block = this.residue
    block.fill(0)
    const scan = this.tables.scan
    const nonzero = new Int32Array(64)
    let found = 0
    const list = new Int32Array(128)
    const mode = new Int32Array(128)
    let start = 64
    let end = 64
    const push = (c: number, m: number): void => {
      list[end] = c
      mode[end++] = m
    }
    push(4, 0)
    push(24, 0)
    push(44, 0)
    push(0, 2)
    let left = masks
    for (let mask = 1 << bits.bits(3); mask; mask >>= 1) {
      for (let i = 0; i < found; i++) {
        if (!bits.bit()) continue
        const at = nonzero[i]
        block[at] += block[at] < 0 ? -mask : mask
        if (--left < 0) return
      }
      let pos = start
      while (pos < end) {
        if (!(list[pos] | mode[pos]) || !bits.bit()) {
          pos++
          continue
        }
        let c = list[pos]
        const m = mode[pos]
        if (m === 1) {
          mode[pos] = 2
          for (let i = 0; i < 3; i++) {
            c += 4
            push(c, 2)
          }
        } else if (m === 3) {
          nonzero[found++] = scan[c]
          block[scan[c]] = bits.bit() ? -mask : mask
          list[pos] = 0
          mode[pos++] = 0
          if (--left < 0) return
        } else {
          if (m === 0) {
            list[pos] = c + 4
            mode[pos] = 1
          } else {
            list[pos] = 0
            mode[pos++] = 0
          }
          for (let i = 0; i < 4; i++, c++) {
            if (bits.bit()) {
              list[--start] = c
              mode[start] = 3
            } else {
              nonzero[found++] = scan[c]
              block[scan[c]] = bits.bit() ? -mask : mask
              if (--left < 0) return
            }
          }
        }
      }
    }
  }
}

function take(b: Bundle): number {
  if (b.taken >= b.filled) throw new Error('Bink bundle read past what it holds')
  return b.values[b.taken++]
}

function blankPicture(width: number, height: number): BinkPicture {
  const chroma = (width >> 1) * (height >> 1)
  return { width, height, y: new Uint8Array(width * height), u: new Uint8Array(chroma), v: new Uint8Array(chroma) }
}

function copy8(dst: Uint8Array, at: number, src: Uint8Array, from: number, stride: number): void {
  for (let y = 0; y < 8; y++) dst.set(src.subarray(from + y * stride, from + y * stride + 8), at + y * stride)
}

function fill(dst: Uint8Array, at: number, stride: number, size: number, v: number): void {
  for (let y = 0; y < size; y++) dst.fill(v, at + y * stride, at + y * stride + size)
}

/** An 8×8 block drawn as 16×16, each pixel doubled both ways. */
function scaleUp(small: Uint8Array, dst: Uint8Array, at: number, stride: number): void {
  for (let y = 0; y < 16; y++) {
    const row = at + y * stride
    const from = (y >> 1) * 8
    for (let x = 0; x < 16; x++) dst[row + x] = small[from + (x >> 1)]
  }
}
