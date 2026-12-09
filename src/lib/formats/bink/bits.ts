// The bit reader every part of a Bink packet is read with.
//
// Bink packs its bits LEAST significant first: the stream is a run of
// little-endian 32-bit words, and a field of n bits is the next n bits counted
// up from bit 0 of the current word, the first bit read landing in bit 0 of the
// value (MultimediaWiki, "Bink Video": "Bits are read LSB-first from 32-bit
// little-endian words"). Reading a byte at a time LSB-first gives the same
// bits, and that is what this does. Past the end of the bytes it reads zeros;
// `left` says how many real bits remain, and a caller that needs more than
// that checks before it reads.

export class BitReader {
  private pos = 0
  private readonly end: number

  constructor(private readonly bytes: Uint8Array) {
    this.end = bytes.length * 8
  }

  /** Bits read so far, from the first bit of the bytes. */
  get position(): number {
    return this.pos
  }

  /** Real bits still unread (0 once the reader is past the end). */
  left(): number {
    return Math.max(0, this.end - this.pos)
  }

  /** The next `n` bits (0..32) without consuming them. */
  peek(n: number): number {
    if (n === 0) return 0
    if (n > 24) {
      const low = this.peek(16)
      this.pos += 16
      const high = this.peek(n - 16)
      this.pos -= 16
      return (low + high * 0x10000) >>> 0
    }
    const bytes = this.bytes
    let at = this.pos >>> 3
    const shift = this.pos & 7
    // Four bytes cover any 24-bit field at any bit offset.
    const word =
      (bytes[at] ?? 0) | ((bytes[++at] ?? 0) << 8) | ((bytes[++at] ?? 0) << 16) | ((bytes[++at] ?? 0) << 24)
    return ((word >>> shift) & (0xffffffff >>> (32 - n))) >>> 0
  }

  /** The next `n` bits (0..32) as an unsigned number. */
  bits(n: number): number {
    const v = this.peek(n)
    this.pos += n
    return v
  }

  /** The next bit. */
  bit(): number {
    const v = ((this.bytes[this.pos >>> 3] ?? 0) >>> (this.pos & 7)) & 1
    this.pos++
    return v
  }

  skip(n: number): void {
    this.pos += n
  }

  /** On to the next multiple of 32 bits from the first byte. */
  alignTo32(): void {
    const over = this.pos & 31
    if (over) this.pos += 32 - over
  }
}
