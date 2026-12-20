// The mood's fog: three's scene fog and the background behind everything,
// set once a battle.
//
// The exe calls `afSetFog` once a battle (0x4859E2) and the library keeps the
// fog on for everything it draws but the sky dome (`sky/notes.md`). Three's
// fog is the whole scene's, not an object's, exactly as D3D's render state
// is; what stays out of it opts out on its own material (`three/sky.ts`'s
// dome, `three/shots.ts`'s bullet).
//
// **The background is the fog colour.** Behind everything the library's flush
// lays a quad in the colour `afSetFog` keeps (`_d3d.dll` 0x1000B6E0, the
// colour read at 0x1000B6E9), at a w of 5, inside every fog's start
// (`sky/fog-distance.md` § What the fog does not touch): wherever nothing
// else is drawn the screen is a flat field of the fog colour. Three's scene
// background is that quad.

import * as THREE from 'three'
import type { SkyFog } from '../../../lib/game/sky'
import { SKY_FADE_CLEAR, fogAtFade, type SkyFadeLevel } from '../../../lib/game/skyFade'
import { setByteColour } from './byteColour'

export interface FogParts {
  /** The scene the fog goes on. */
  scene: THREE.Scene
  /** The mood's own fog (lib/game/sky.ts). */
  fog: SkyFog
}

export interface FogArt {
  /** Set the fog at a sky-fade level (lib/game/skyFade.ts): both ends pushed
   * out as the targeting view's fade steps, back where the mood put them at
   * 255, and the background dimmed to black on the same level. Once a drawn
   * frame, by whatever steps the level. */
  fade(level: SkyFadeLevel): void
  dispose(): void
}

export function buildFog({ scene, fog }: FogParts): FogArt {
  // The colour goes in as the exe's byte (three/byteColour.ts): handed over
  // bare, three reads it as linear and it comes out several shades light.
  const haze = new THREE.Color()
  setByteColour(haze, [fog.color[0] / 255, fog.color[1] / 255, fog.color[2] / 255])
  const sceneFog = new THREE.Fog(haze, fog.near, fog.far)
  scene.fog = sceneFog
  // The background the scene had before the battle: the asset viewers' own.
  const before = scene.background
  const background = haze.clone()
  scene.background = background
  return {
    fade(level) {
      const now = fogAtFade(fog, level)
      sceneFog.near = now.near
      sceneFog.far = now.far
      // While the level is under 255 the backdrop routine lays its quad a
      // second time, black at an alpha of 255 less the level
      // (`library/sky-fade.md` § L's other readers, 0x1000B809..0x1000B841):
      // the fog colour times level/255 on the screen, which is the byte times
      // it (three/byteColour.ts).
      const lit = level / SKY_FADE_CLEAR
      setByteColour(background, [(fog.color[0] / 255) * lit, (fog.color[1] / 255) * lit, (fog.color[2] / 255) * lit])
    },
    dispose() {
      // The scene outlives the battle — the asset viewers draw in it too, and
      // a fog or a background left behind would follow them in.
      scene.fog = null
      scene.background = before
    }
  }
}
