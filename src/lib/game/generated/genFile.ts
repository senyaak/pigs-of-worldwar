// A ground set's `.GEN` text, read the way the exe reads it.
//
// `[exe]` `terrain/gen-file.md` § The parse: 0x453FD0 stores `JOINS` and
// `TEXTINFO`; every other keyword is found in the text by the routine that uses
// it (the table there). Each search is `strstr` for the keyword and `strtol`
// right after it (0x452760), so the quirks of the search are kept: `+n` for
// `JOINS` is looked for anywhere past `TEXTURES`, and `TEXTINFO` is read only
// for the terrains below the first `n` with no `+n`.
//
// Pure: text in, numbers out.

/** One `INTERIOR` entry (`terrain/gen-codes.md` § The interior). */
export interface InteriorEntry {
  /** The terrain laid, the number after the entry's `+` (0x451912). */
  terrain: number
  tries: number
  /** The terrain it is laid on. */
  target: number
  /** Out of 100: the growth's chance to go on (0x45182F). */
  spread: number
  /** The edgings, 1 or more (0x451A39..0x451A3E). */
  wiggly: number
}

/** What the generator takes from a `.GEN` (`terrain/gen-file.md`). */
export interface GenSettings {
  /** `TOTAL`, read at the keyword + 5; the flood runs when it is over 24 (0x451C20..0x451C42). */
  total: number
  /** `JOINS[n]` for n = 2.. (slots 0 and 1 are never written nor read); its length is the terrain count. */
  joins: number[]
  /** `TEXTINFO[i]`, the tile type of terrain i, for i below the terrain count. */
  textInfo: number[]
  /** `MINE_TEXTURES` (0x454131..0x454144): the first mine texture. */
  mineTextures: number
  interior: InteriorEntry[]
  /** The text holds `snow` (0x45299A..0x4529B4): a large site may not stand on code 0xB. */
  snow: boolean
  /** The `LARGE` list, the names a large site's object is drawn from (`largeNames`). */
  large: string[]
}

/** The C runtime's `strtol` in base 10 from `at`: spaces, a sign, digits; 0 when none. */
function strtol(text: string, at: number): number {
  let i = at
  while (i < text.length && ' \t\n\v\f\r'.includes(text[i])) i++
  let sign = 1
  if (text[i] === '-' || text[i] === '+') {
    if (text[i] === '-') sign = -1
    i++
  }
  let value = 0
  while (i < text.length && text[i] >= '0' && text[i] <= '9') {
    value = value * 10 + (text.charCodeAt(i) - 48)
    i++
  }
  return sign * value
}

/** 0x452760: the number after `keyword` searched from `from`, or −1 when it is not there. */
function after(text: string, from: number, keyword: string): number {
  const at = text.indexOf(keyword, from)
  return at < 0 ? -1 : strtol(text, at + keyword.length)
}

/** The text as the exe holds it: 4096 bytes at most, up to its first zero (0x453FFB..0x454019). */
function asRead(text: string): string {
  const end = text.indexOf('\0')
  return (end < 0 ? text : text.slice(0, end)).slice(0, 4095)
}

/**
 * The `LARGE` list as 0x452C10 and 0x452B60 take it (`objects/gen-objects.md`
 * § The object list): `LARGE` found past `OBJECTS` (0x4526D0), N the number
 * after it (0x452C16..0x452C1F), and name p (1..N) the text after the p-th `+`
 * from the keyword (0x4527A0) up to the next `/` (0x452B80..0x452BAD).
 */
function largeNames(text: string): string[] {
  const objects = text.indexOf('OBJECTS')
  const at = objects < 0 ? -1 : text.indexOf('LARGE', objects)
  if (at < 0) throw new Error('a .GEN with no LARGE past OBJECTS')
  const count = strtol(text, at + 'LARGE'.length)
  const names: string[] = []
  for (let p = 1; p <= count; p++) {
    let from = at
    for (let k = 0; k < p; k++) {
      const plus = text.indexOf('+', from)
      if (plus < 0) throw new Error(`a .GEN whose LARGE list has no name ${p}`)
      from = plus + 1
    }
    const slash = text.indexOf('/', from)
    if (slash < 0) throw new Error(`a .GEN whose LARGE name ${p} has no /`)
    names.push(text.slice(from, slash))
  }
  return names
}

export function parseGen(source: string): GenSettings {
  const text = asRead(source)
  const textures = text.indexOf('TEXTURES')
  if (textures < 0) throw new Error('a .GEN with no TEXTURES')

  // `JOINS`: for n = 2, 3, … while `+n` is found past TEXTURES, the number
  // after the next `JOINS` past it (0x452720, 0x45403B..0x454072).
  const joins = [0, 0]
  for (let n = 2; ; n++) {
    const plus = text.indexOf(`+${n}`, textures)
    if (plus < 0) break
    joins.push(after(text, plus + 2, 'JOINS'))
  }

  // `TEXTINFO`: from the word, the number after the first `+i:` past it, for
  // i below that count (0x454086..0x4540DD).
  const info = text.indexOf('TEXTINFO')
  if (info < 0) throw new Error('a .GEN with no TEXTINFO')
  const textInfo: number[] = []
  for (let i = 0; i < joins.length; i++) textInfo.push(after(text, info, `+${i}:`))

  // `INTERIOR`: its count, then per entry the next `+` on (0x4527A0) and the
  // keywords searched from there (0x4518B0).
  const interior: InteriorEntry[] = []
  let at = text.indexOf('INTERIOR')
  if (at >= 0) {
    const count = after(text, at, 'INTERIOR')
    for (let k = 0; k < count; k++) {
      at = text.indexOf('+', at) + 1
      interior.push({
        terrain: strtol(text, at),
        tries: after(text, at, 'TRIES'),
        target: after(text, at, 'TARGET'),
        spread: after(text, at, 'SPREAD'),
        wiggly: Math.max(1, after(text, at, 'WIGGLY'))
      })
    }
  }

  return {
    total: strtol(text, text.indexOf('TOTAL', textures) + 5),
    joins,
    textInfo,
    mineTextures: after(text, 0, 'MINE_TEXTURES'),
    interior,
    snow: text.includes('snow'),
    large: largeNames(text)
  }
}
