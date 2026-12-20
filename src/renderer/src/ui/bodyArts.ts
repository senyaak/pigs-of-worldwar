// A CLASS'S THREE MODELS in one nation's skins, off the disk: what every pig
// drawn whole is made of, in the battle and on the front end's screens alike
// (three/pigBodies.ts).

import { BodyModel } from '../../../lib/game/detailLevel'
import { SKIN_ARCHIVES } from '../../../lib/game/nations'
import type { skinOf } from '../../../lib/game/nations'
import type { Bone, LoadModelResult } from '../api'
import type { BodyArt, BodyArts } from '../three/pigBodies'
import { bodyNames } from '../three/soldiers'
import type { Dress } from '../three/soldiers'

/** The models' archive, the same one every pig comes out of. */
export const CHAR_ARCHIVE = 'Chars/british.mad'

export type LoadBodiesResult = { ok: true; arts: BodyArts; skeleton: Bone[] } | { ok: false; error: string }

export async function loadBodies(base: Dress, skin: ReturnType<typeof skinOf>): Promise<LoadBodiesResult> {
  const names = bodyNames(base)
  // Skin 0 is British and its archive is the one paired with the models, so it
  // is asked for by omission.
  const skins = skin === 0 ? undefined : SKIN_ARCHIVES[skin]
  const load = (which: BodyModel): Promise<LoadModelResult> =>
    window.api.loadModel(CHAR_ARCHIVE, names[which], skins)
  const [finest, middle, coarsest] = await Promise.all([
    load(BodyModel.Finest),
    load(BodyModel.Middle),
    load(BodyModel.Coarsest)
  ])
  if (!finest.ok) return finest
  if (!middle.ok) return middle
  if (!coarsest.ok) return coarsest
  const art = ({ model, textures }: BodyArt): BodyArt => ({ model, textures })
  return {
    ok: true,
    arts: {
      [BodyModel.Finest]: art(finest),
      [BodyModel.Middle]: art(middle),
      [BodyModel.Coarsest]: art(coarsest)
    },
    // One skeleton for the whole archive.
    skeleton: middle.skeleton
  }
}
