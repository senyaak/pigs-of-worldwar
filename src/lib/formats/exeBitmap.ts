// A BITMAP RESOURCE out of a Windows executable: the start-up launcher's
// picture is kept in the game's own exe and nowhere else. Pure, like the rest
// of src/lib/formats: it takes bytes.
//
// The container is Microsoft's published one (the PE header and its resource
// directory: type, then id, then language). A bitmap resource is a BMP file
// without its 14-byte file header, so the header put back is all it takes.

/** `RT_BITMAP`, the resource directory's number for the kind. */
const RT_BITMAP = 2
/** The optional header's data directory, and the resources' place in it. */
const DATA_DIRECTORY = 96
const RESOURCES = 2
const SECTION_BYTES = 40
/** A directory entry whose high bit is set leads on to another directory. */
const DEEPER = 0x8000_0000

const FILE_HEADER = 14

/** The bitmap resource `id` as a whole BMP file, or null where the exe has
 * none. */
export function exeBitmap(exe: Uint8Array, id: number): Uint8Array<ArrayBuffer> | null {
  const view = new DataView(exe.buffer, exe.byteOffset, exe.byteLength)
  const u16 = (at: number): number => view.getUint16(at, true)
  const u32 = (at: number): number => view.getUint32(at, true)

  const pe = u32(0x3c)
  const sectionCount = u16(pe + 6)
  const optional = pe + 24
  const sections = optional + u16(pe + 20)
  const fileOffset = (address: number): number | null => {
    for (let index = 0; index < sectionCount; index++) {
      const section = sections + index * SECTION_BYTES
      const start = u32(section + 12)
      const size = u32(section + 16)
      if (address >= start && address < start + size) return u32(section + 20) + address - start
    }
    return null
  }

  const root = fileOffset(u32(optional + DATA_DIRECTORY + RESOURCES * 8))
  if (root === null) return null
  /** The entry of one directory under `key`, or its first whatever the key. */
  const entry = (directory: number, key: number | null): number | null => {
    const count = u16(directory + 12) + u16(directory + 14)
    for (let index = 0; index < count; index++) {
      const at = directory + 16 + index * 8
      if (key === null || u32(at) === key) return u32(at + 4)
    }
    return null
  }
  const below = (found: number | null, key: number | null): number | null =>
    found === null || found < DEEPER ? null : entry(root + (found - DEEPER), key)

  const leaf = below(below(entry(root, RT_BITMAP), id), null)
  if (leaf === null || leaf >= DEEPER) return null
  const from = fileOffset(u32(root + leaf))
  if (from === null) return null
  const size = u32(root + leaf + 4)

  // Where the texels start, which is what the file header says and the
  // resource leaves out: past the info header and its palette.
  const bits = u16(from + 14)
  const used = u32(from + 32)
  const palette = bits <= 8 ? (used === 0 ? 1 << bits : used) : 0
  const file = new Uint8Array(FILE_HEADER + size)
  const header = new DataView(file.buffer)
  header.setUint16(0, 0x4d42, true)
  header.setUint32(2, file.length, true)
  header.setUint32(10, FILE_HEADER + u32(from) + palette * 4, true)
  file.set(exe.subarray(from, from + size), FILE_HEADER)
  return file
}
