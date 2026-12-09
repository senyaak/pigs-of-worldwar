// A radix-2 complex FFT, in place, for the audio's inverse real transform.
// Plain Cooley–Tukey: bit-reversed reordering, then log2(n) butterfly passes.

export class Fft {
  private readonly cos: Float64Array
  private readonly sin: Float64Array
  private readonly reversed: Uint32Array

  constructor(readonly size: number) {
    if (size & (size - 1)) throw new Error(`FFT size ${size} is not a power of two`)
    this.cos = new Float64Array(size >> 1)
    this.sin = new Float64Array(size >> 1)
    for (let i = 0; i < size >> 1; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size)
      this.sin[i] = Math.sin((2 * Math.PI * i) / size)
    }
    const bits = 31 - Math.clz32(size)
    this.reversed = new Uint32Array(size)
    for (let i = 0; i < size; i++) {
      let r = 0
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b)
      this.reversed[i] = r
    }
  }

  /** In place: `re + i·im` becomes Σₖ zₖ·e^{+2πi·k·n/size}, unscaled. */
  inverse(re: Float64Array, im: Float64Array): void {
    const n = this.size
    for (let i = 0; i < n; i++) {
      const j = this.reversed[i]
      if (j > i) {
        let t = re[i]
        re[i] = re[j]
        re[j] = t
        t = im[i]
        im[i] = im[j]
        im[j] = t
      }
    }
    for (let half = 1; half < n; half <<= 1) {
      const step = n / (half * 2)
      for (let start = 0; start < n; start += half * 2) {
        for (let k = 0; k < half; k++) {
          const c = this.cos[k * step]
          const s = this.sin[k * step]
          const a = start + k
          const b = a + half
          const tr = re[b] * c - im[b] * s
          const ti = re[b] * s + im[b] * c
          re[b] = re[a] - tr
          im[b] = im[a] - ti
          re[a] += tr
          im[a] += ti
        }
      }
    }
  }
}
