// CLASSES' THREE MODELS in one nation's skins, off the disk: what every pig
// drawn whole is made of, in the battle and on the front end's screens alike
// (three/pigBodies.ts).
//
// A nation is ONE read, whatever classes of it are wanted: its skin archive is
// decoded whole for each read, and that is what the stage costs
// (docs/facts/loading-page.md § What a load costs).

import type { PaletteChange } from '../../../lib/formats/repaint'
import { BodyModel, threeBodies } from '../../../lib/game/detailLevel'
import { SKIN_ARCHIVES, skinOf } from '../../../lib/game/nations'
import type { Bone } from '../api'
import type { BodyArts } from '../three/pigBodies'
import { artFor, bodyNames } from '../three/soldiers'
import type { Dress } from '../three/soldiers'
import type { SoldierArt } from '../three/squad'

/** The models' archive, the same one every pig comes out of. */
export const CHAR_ARCHIVE = 'Chars/british.mad'

/** The three of a class, in the order they are asked for. */
const THREE = [BodyModel.Finest, BodyModel.Middle, BodyModel.Coarsest] as const

export type LoadBodiesResult =
  | {
      ok: true
      /** One for each class asked for, in that order. */
      arts: BodyArts[]
      skeleton: Bone[]
    }
  | { ok: false; error: string }

/** The bodies of `bases` in one skin, in the colours its loader was handed: the
 * battle's, or the front end's (lib/game/missionColours.ts). */
export async function loadBodies(
  bases: readonly Dress[],
  skin: ReturnType<typeof skinOf>,
  colours: PaletteChange
): Promise<LoadBodiesResult> {
  // Skin 0 is British and its archive is the one paired with the models, so it
  // is asked for by omission.
  const loaded = await window.api.loadModels(
    CHAR_ARCHIVE,
    bases.flatMap((base) => THREE.map((which) => bodyNames(base)[which])),
    skin === 0 ? undefined : SKIN_ARCHIVES[skin],
    colours
  )
  if (!loaded.ok) return loaded
  // One archive of skins dresses them all, so one copy of it is kept.
  const { models, textures, skeleton } = loaded
  return {
    ok: true,
    arts: bases.map((_, at) =>
      threeBodies((which) => ({ model: models[at * THREE.length + THREE.indexOf(which)], textures }))
    ),
    // One skeleton for the whole archive.
    skeleton
  }
}

/** A pig as far as its art goes: what it is and whose uniform it wears. */
export interface DressedPig {
  pigClass: number
  nation: SoldierArt['nation']
}

export type LoadSoldiersResult = { ok: true; soldiers: SoldierArt[]; skeleton: Bone[] } | { ok: false; error: string }

/** The nations of `pigs`, each once. */
export const wornBy = (pigs: readonly DressedPig[]): DressedPig['nation'][] => [...new Set(pigs.map((pig) => pig.nation))]

/**
 * What every pig of a battle is dressed in: the classes each nation fields, in
 * that nation's skins. One set PER NATION wearing it, since two uniforms share
 * the same geometry and must not share the same `SoldierArt` (three/squad.ts).
 * Asked pig by pig, because FINAL's six enemies wear six.
 *
 * One nation after another: asked for together, two could be decoded in one
 * piece of the main process's time, and nothing is won by it, because it does
 * them in turn anyway.
 */
export async function loadSoldiers(
  pigs: readonly DressedPig[],
  colours: PaletteChange
): Promise<LoadSoldiersResult> {
  const soldiers: SoldierArt[] = []
  let skeleton: Bone[] = []
  for (const nation of wornBy(pigs)) {
    const bases = artFor(pigs.filter((pig) => pig.nation === nation).map((pig) => pig.pigClass))
    const loaded = await loadBodies(bases, skinOf(nation), colours)
    if (!loaded.ok) return loaded
    soldiers.push(...bases.map((base, at) => ({ base, nation, models: loaded.arts[at] })))
    skeleton = loaded.skeleton
  }
  return { ok: true, soldiers, skeleton }
}
