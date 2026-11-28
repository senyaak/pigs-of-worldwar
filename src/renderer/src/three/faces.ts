// Every pig's FACE, rolled and drawn.
//
// The exe draws a battle pig's eyes and mouth out of `Chars/FACES.MTD`, never
// the pair its head bakes in, and picks them afresh at every clip start and
// every blink's end (`anim/faces.md` in the disasm repo). Which face is
// lib/game/face/pick.ts, when it rolls lib/game/face/roll.ts, which two files
// lib/game/face/art.ts; this module keeps each pig's roll and hands the two
// textures to its soldier.
//
// The rolls come from `Math.random`, not the battle's stream: a face changes
// nothing in the battle, and a roll taken out of the seeded stream would shift
// every roll after it (three/hoofPuffs.ts does the same). The frames are
// counted in battle time, so a paused battle's faces stand still.

import * as THREE from 'three'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { FACE_FILES, faceFiles, wearerOf } from '../../../lib/game/face/art'
import type { Wearer } from '../../../lib/game/face/art'
import { pickFace } from '../../../lib/game/face/pick'
import type { Eyes } from '../../../lib/game/face/pick'
import { restingEyesOf } from '../../../lib/game/face/resting'
import { clipStarted, stepFace } from '../../../lib/game/face/roll'
import type { FaceRoll } from '../../../lib/game/face/roll'
import { skinOf } from '../../../lib/game/nations'
import type { Random } from '../../../lib/game/random'
import type { PigShot } from '../../../lib/game/snapshot'
import type { TimImage } from '../api'
import type { Squad } from './squad'

export interface Faces {
  /** Roll and draw every pig's face; `seconds` of battle time ran since the
   * last call. Once a frame, after the snapshot is read. */
  draw(pigs: readonly PigShot[], seconds: number): void
  dispose(): void
}

/** No face art in the install: every pig keeps the face its head bakes in. */
const NOTHING: Faces = { draw: () => {}, dispose: () => {} }

/** The same upload the model's own skins get (three/modelMesh.ts) — the
 * alternates are drop-in replacements at identical sizes, so the UVs hold.
 * Named after its entry, which is what the debug surface reads back. */
function upload(image: TimImage, name: string): THREE.Texture {
  const map = new THREE.DataTexture(image.rgba, image.width, image.height, THREE.RGBAFormat)
  map.name = name
  map.flipY = false
  map.magFilter = THREE.NearestFilter
  map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

/** One pig's face as it stands, and what it last saw of its clip. */
interface Kept {
  roll: FaceRoll
  wearer: Wearer
  resting: Eyes
  clip: PigShot['clip']
  elapsed: PigShot['clipElapsed']
}

export function createFaces(squad: Squad, art: readonly TimImage[], random: Random = Math.random): Faces {
  const textures = new Map<string, THREE.Texture>()
  for (const name of FACE_FILES) {
    const image = art.find((one) => one.name.toLowerCase().startsWith(name))
    if (image) textures.set(name, upload(image, name))
  }
  if (textures.size < FACE_FILES.length) {
    for (const texture of textures.values()) texture.dispose()
    return NOTHING
  }
  const texture = (name: string): THREE.Texture => {
    const found = textures.get(name)
    if (!found) throw new Error(`no face texture ${name}`)
    return found
  }

  const kept = new Map<PigShot['id'], Kept>()
  /** Battle time not yet a whole frame. */
  let carry = 0

  return {
    draw(pigs, seconds) {
      carry += seconds
      const frames = Math.floor(carry / FRAME_SECONDS)
      carry -= frames * FRAME_SECONDS
      for (const one of pigs) {
        const soldier = squad.of(one.id)
        if (!soldier) continue
        let pig = kept.get(one.id)
        const resting = pig ? pig.resting : restingEyesOf(soldier.pig.voice, skinOf(soldier.nation))
        const pick = () =>
          pickFace({ clip: one.clip, health: one.health, poisoned: one.poisoned, resting }, random)
        if (!pig) {
          // Its first clip is its first roll, as the exe's spawn sets one.
          pig = {
            roll: { face: pick(), blink: 0 },
            wearer: wearerOf(soldier.pig.pigClass, skinOf(soldier.nation)),
            resting,
            clip: one.clip,
            elapsed: one.clipElapsed
          }
          kept.set(one.id, pig)
        } else if (one.clip !== pig.clip || one.clipElapsed < pig.elapsed) {
          // A different clip, or the same one asked for again (lib/game/anim.ts).
          pig.roll = clipStarted(pig.roll, pick)
        }
        pig.clip = one.clip
        pig.elapsed = one.clipElapsed
        for (let frame = 0; frame < frames; frame++) pig.roll = stepFace(pig.roll, pick, random)
        const files = faceFiles(pig.roll.face, pig.wearer)
        soldier.wearFace(texture(files.eyes), texture(files.mouth))
      }
    },
    dispose() {
      for (const one of textures.values()) one.dispose()
    }
  }
}
