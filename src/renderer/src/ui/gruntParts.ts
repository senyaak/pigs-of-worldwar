// The load screen's grunt in a skin and a set of colours, kept between
// crossings: the front end's skins are loaded once and worn by every crossing
// but the one straight after a battle, which wears that battle's
// (./loadingPig.ts, `CrossingRequest`).

import type { PaletteChange } from '../../../lib/formats/repaint'
import type { LoadBodiesResult } from './bodyArts'
import { loadBodies } from './bodyArts'
import type { PigParts } from '../three/overlayPig'
import { GRUNT_ART } from '../three/soldiers'

/** What a pig is asked for by: `loadBodies`'s own skin. */
type Skin = Parameters<typeof loadBodies>[1]

export type GruntResult = { ok: true; parts: PigParts } | Extract<LoadBodiesResult, { ok: false }>

/** The grunt in `skin` and `colours`: the one of the last time while the colours
 * are the same, loaded again when they are others. */
export function createGruntParts(): (skin: Skin, colours: PaletteChange) => Promise<GruntResult> {
  const dressed = new Map<Skin, { parts: PigParts; colours: PaletteChange }>()
  return async (skin, colours) => {
    const known = dressed.get(skin)
    if (known !== undefined && known.colours === colours) return { ok: true, parts: known.parts }
    // Class 0 is kind 1 (0x4C2E50), the grunt.
    const loaded = await loadBodies([GRUNT_ART], skin, colours)
    if (!loaded.ok) return loaded
    const parts = { arts: loaded.arts[0], skeleton: loaded.skeleton }
    dressed.set(skin, { parts, colours })
    return { ok: true, parts }
  }
}
