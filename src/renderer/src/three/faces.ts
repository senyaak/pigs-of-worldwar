// Every pig's FACE, rolled and drawn.
//
// The exe draws a battle pig's eyes and mouth out of `Chars/FACES.MTD`, never
// the pair its head bakes in, and picks them afresh at every clip start and
// every blink's end, flaps a speaking pig's lips and lets a hit set the face
// (`anim/faces.md` in the disasm repo). Which face is lib/game/face/pick.ts,
// when it changes lib/game/face/roll.ts, a hit's lib/game/face/hit.ts, which
// two files lib/game/face/art.ts; this module keeps each pig's roll and hands
// the two textures to its soldier.
//
// WHO is speaking is sound's to say (contracts/sound.ts, `speakers`), handed
// in once a frame; a HIT comes off the bus (three/battle/listeners.ts) and is
// held until the frame's draw, where it lands after the clip's own roll, as
// the exe's two hit routines set the face after the clip they start
// (lib/game/face/hit.ts).
//
// The rolls come from `Math.random`, not the battle's stream: a face changes
// nothing in the battle, and a roll taken out of the seeded stream would shift
// every roll after it (three/hoofPuffs.ts does the same). The frames are
// counted in battle time, so a paused battle's faces stand still.

import * as THREE from 'three'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { FACE_FILES, faceFiles, wearerOf } from '../../../lib/game/face/art'
import type { EyesFile, MouthFile, Wearer } from '../../../lib/game/face/art'
import { wasHit } from '../../../lib/game/face/hit'
import type { HitBy } from '../../../lib/game/face/hit'
import { pickFace } from '../../../lib/game/face/pick'
import type { Eyes } from '../../../lib/game/face/pick'
import { restingEyesOf } from '../../../lib/game/face/resting'
import { clipStarted, firstRoll, stepFace } from '../../../lib/game/face/roll'
import type { FaceFrame, FaceRoll } from '../../../lib/game/face/roll'
import type { PigId } from '../../../lib/game/events'
import { skinOf } from '../../../lib/game/nations'
import type { Random } from '../../../lib/game/random'
import type { PigShot } from '../../../lib/game/snapshot'
import type { TimImage } from '../api'
import type { Squad } from './squad'

export interface Faces {
  /** Roll and draw every pig's face; `seconds` of battle time ran since the
   * last call, and `speakers` are the pigs with a line of their own in the
   * air. Once a frame, after the snapshot is read. */
  draw(pigs: readonly PigShot[], seconds: number, speakers: ReadonlySet<PigId>): void
  /** A blow landed on this pig (lib/game/events.ts, `hit`). */
  hit(pig: PigId, by: HitBy): void
  /** For a paint check: every roll the faces take comes out `roll`, in
   * [0, 1), until it is put back with null — so a spec knows which face the
   * exe's arithmetic gives (e2e/002/hit-face.spec.ts). */
  pin(roll: number | null): void
  /** For a paint check: draw this pig's face in these files, the part not
   * named in the one it has rolled — or, with neither, the rolled face again.
   * The next frame's `draw` puts the rolled face back whatever this did. */
  paint(pig: PigId, eyes?: EyesFile, mouth?: MouthFile): void
  dispose(): void
}

/** No face art in the install: every pig keeps the face its head bakes in. */
const NOTHING: Faces = { draw: () => {}, hit: () => {}, pin: () => {}, paint: () => {}, dispose: () => {} }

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

export function createFaces(squad: Squad, art: readonly TimImage[], stream: Random = Math.random): Faces {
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

  /** The roll a paint check has pinned, or null for the stream's own. */
  let pinned: number | null = null
  const random: Random = () => pinned ?? stream()

  const kept = new Map<PigShot['id'], Kept>()
  /** The blows since the last draw, in the order they landed. */
  const hits: { pig: PigId; by: HitBy }[] = []
  /** Battle time not yet a whole frame. */
  let carry = 0

  return {
    draw(pigs, seconds, speakers) {
      carry += seconds
      const frames = Math.floor(carry / FRAME_SECONDS)
      carry -= frames * FRAME_SECONDS
      for (const one of pigs) {
        const soldier = squad.of(one.id)
        if (!soldier) continue
        let pig = kept.get(one.id)
        const resting = pig ? pig.resting : restingEyesOf(soldier.pig.voice, skinOf(soldier.nation))
        const frame: FaceFrame = {
          pick: () => pickFace({ clip: one.clip, health: one.health, poisoned: one.poisoned, mad: one.mad, resting }, random),
          resting,
          speaking: speakers.has(one.id)
        }
        if (!pig) {
          // Its first clip is its first roll, as the exe's spawn sets one.
          pig = {
            roll: firstRoll(frame.pick()),
            wearer: wearerOf(soldier.pig.pigClass, skinOf(soldier.nation)),
            resting,
            clip: one.clip,
            elapsed: one.clipElapsed
          }
          kept.set(one.id, pig)
        } else if (one.clip !== pig.clip || one.clipElapsed < pig.elapsed) {
          // A different clip, or the same one asked for again (lib/game/anim.ts).
          pig.roll = clipStarted(pig.roll, frame)
        }
        pig.clip = one.clip
        pig.elapsed = one.clipElapsed
        // …then the blows, which set the face after the clip they start.
        for (const blow of hits) if (blow.pig === one.id) pig.roll = wasHit(pig.roll, blow.by, random)
        for (let step = 0; step < frames; step++) pig.roll = stepFace(pig.roll, frame, random)
        const files = faceFiles(pig.roll.face, pig.wearer)
        soldier.wearFace(texture(files.eyes), texture(files.mouth))
      }
      hits.length = 0
    },
    hit(pig, by) {
      hits.push({ pig, by })
    },
    pin(roll) {
      pinned = roll
    },
    paint(id, eyes, mouth) {
      const pig = kept.get(id)
      const soldier = squad.of(id)
      if (!pig || !soldier) throw new Error(`pig ${id} has no face drawn`)
      const files = faceFiles(pig.roll.face, pig.wearer)
      soldier.wearFace(texture(eyes ?? files.eyes), texture(mouth ?? files.mouth))
    },
    dispose() {
      for (const one of textures.values()) one.dispose()
    }
  }
}
