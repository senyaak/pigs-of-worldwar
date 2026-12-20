// A BITMAP RESOURCE read out of an executable (lib/formats/exeBitmap.ts): the
// launcher's picture is resource 109 of the game's own exe
// (`library/launcher-box.md` in the disasm repo). The container is Microsoft's:
// this builds the least of one, with one bitmap in it, and asks for it back.

import { test, expect } from '@playwright/test'

import { exeBitmap } from '../src/lib/formats/exeBitmap'

const PE = 0x40
const OPTIONAL = PE + 24
const OPTIONAL_BYTES = 224
const SECTION = OPTIONAL + OPTIONAL_BYTES
/** Where the resources lie in memory, and in the file. */
const ADDRESS = 0x1000
const RAW = 0x200

/** An info header of `bits` a pixel, its palette, and four bytes of texels. */
function dib(bits: number, used: number, palette: number): Uint8Array {
  const bytes = new Uint8Array(40 + palette * 4 + 4)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 40, true)
  view.setInt32(4, 4, true)
  view.setInt32(8, 1, true)
  view.setUint16(14, bits, true)
  view.setUint32(32, used, true)
  bytes.set([1, 2, 3, 4], bytes.length - 4)
  return bytes
}

/** An executable whose one resource is `picture`, a bitmap under `id`. */
function exeWith(id: number, picture: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(RAW + 0x100 + picture.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0x3c, PE, true)
  view.setUint16(PE + 6, 1, true)
  view.setUint16(PE + 20, OPTIONAL_BYTES, true)
  view.setUint32(OPTIONAL + 96 + 2 * 8, ADDRESS, true)
  view.setUint32(SECTION + 12, ADDRESS, true)
  view.setUint32(SECTION + 16, bytes.length - RAW, true)
  view.setUint32(SECTION + 20, RAW, true)
  /** One directory of one entry, at `at` inside the resources. */
  const directory = (at: number, key: number, next: number): void => {
    view.setUint16(RAW + at + 14, 1, true)
    view.setUint32(RAW + at + 16, key, true)
    view.setUint32(RAW + at + 20, next, true)
  }
  directory(0, 2, 0x8000_0000 + 0x20)
  directory(0x20, id, 0x8000_0000 + 0x40)
  directory(0x40, 2057, 0x60)
  view.setUint32(RAW + 0x60, ADDRESS + 0x100, true)
  view.setUint32(RAW + 0x64, picture.length, true)
  bytes.set(picture, RAW + 0x100)
  return bytes
}

test('the resource comes back as a BMP file, its texels where the header says', { tag: '@nodata' }, () => {
  // The BMP format: 'BM', the file's size, and at byte 10 where the texels
  // start — past 14 bytes of file header, the info header and the palette.
  for (const [bits, used, palette] of [
    [8, 0, 256],
    [8, 16, 16],
    [24, 0, 0]
  ]) {
    const picture = dib(bits, used, palette)
    const file = exeBitmap(exeWith(109, picture), 109)
    if (file === null) throw new Error('no bitmap came back')
    const header = new DataView(file.buffer)
    expect(String.fromCharCode(file[0], file[1])).toBe('BM')
    expect(header.getUint32(2, true)).toBe(14 + picture.length)
    const texels = header.getUint32(10, true)
    expect(texels, `${bits} bits, ${used} colours`).toBe(14 + 40 + palette * 4)
    expect([...file.subarray(texels)]).toEqual([1, 2, 3, 4])
  }
})

test('an exe without that bitmap has none', { tag: '@nodata' }, () => {
  expect(exeBitmap(exeWith(109, dib(8, 0, 256)), 110)).toBeNull()
})
