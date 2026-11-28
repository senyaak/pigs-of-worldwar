// Which two files of `Chars/FACES.MTD` a face is drawn in.
//
// Every pig model carries its eyes in one texture and its mouth in another
// (`eyes000`, `gobs000`), and the library swaps those two at draw time for
// `0x78 + eye` and `0x7F + mouth`, the seven eyes and seven mouths of
// FACES.MTD (`anim/faces.md` in the disasm repo, dll 0x100081CB, 0x100081DB).
// So the two the model bakes in are never drawn on a battle pig.
//
// The setters (0x441240 the eyes, 0x4412D0 the mouth) take the picker's `n`
// (./pick.ts) and draw file `n + 1`, with two exceptions:
//
// - a COMMANDO, class 4 (`[pig+0x19C]`), wears the black-masked 006 and 007
//   and nothing else, so he cannot frown;
// - a LARD pig, skin 6 (`[pig+0x1E4]`), has angry eyes where others are
//   relaxed, gritted teeth where others grin, and a frown where others are flat.
//
// The class test comes first: a Lard commando is a commando.
//
// Pure: names out, which the renderer looks up in the archive.

import type { Pig } from '../game'
import { LARD } from '../nations'
import { Eyes, Mouth } from './pick'
import type { Face } from './pick'

type FileNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type EyesFile = `eyes00${FileNumber}`
export type MouthFile = `gobs00${FileNumber}`

/** The fourteen entries of FACES.MTD a battle pig can wear. */
export const FACE_FILES: readonly (EyesFile | MouthFile)[] = [
  'eyes001',
  'eyes002',
  'eyes003',
  'eyes004',
  'eyes005',
  'eyes006',
  'eyes007',
  'gobs001',
  'gobs002',
  'gobs003',
  'gobs004',
  'gobs005',
  'gobs006',
  'gobs007'
]

/** The class whose face is a mask: COMMANDO, row 4 of lib/game/health.ts. */
const COMMANDO = 4

/** What the setters ask of a pig before they draw. */
export interface Wearer {
  commando: boolean
  lard: boolean
}

/** A pig's class and the skin it wears (lib/game/nations.ts, `skinOf`). */
export const wearerOf = (pigClass: Pig['pigClass'], skin: number): Wearer => ({
  commando: pigClass === COMMANDO,
  lard: skin === LARD
})

/** The file number the eyes setter draws (0x441240). */
function eyesNumber(eyes: Eyes, wearer: Wearer): FileNumber {
  // The Commando's table 0x4412B0: shut and pained are `eyes007` shut, the
  // rest `eyes006` open.
  if (wearer.commando) return eyes === Eyes.Shut || eyes === Eyes.Pained ? 7 : 6
  // Lard: relaxed becomes `eyes005` angry (0x441284).
  if (wearer.lard && eyes === Eyes.Relaxed) return 5
  return (eyes + 1) as FileNumber
}

/** The file number the mouth setter draws (0x4412D0). */
function mouthNumber(mouth: Mouth, wearer: Wearer): FileNumber {
  // The Commando's table 0x44135C: flat is `gobs007`, the rest `gobs006` grin.
  if (wearer.commando) return mouth === Mouth.Flat ? 7 : 6
  // Lard: a grin becomes `gobs005` gritted (0x44132D), flat `gobs003` the
  // frown (0x441321).
  if (wearer.lard && mouth === Mouth.Grin) return 5
  if (wearer.lard && mouth === Mouth.Flat) return 3
  return (mouth + 1) as FileNumber
}

/** The two files this face is drawn in, on this pig. */
export const faceFiles = (face: Face, wearer: Wearer): { eyes: EyesFile; mouth: MouthFile } => ({
  eyes: `eyes00${eyesNumber(face.eyes, wearer)}`,
  mouth: `gobs00${mouthNumber(face.mouth, wearer)}`
})
