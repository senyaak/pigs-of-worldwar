// The mood's fog: three's scene fog, set once a battle.
//
// The exe calls `afSetFog` once a battle (0x4859E2) and the library keeps the
// fog on for everything it draws but the sky dome (`sky/notes.md`). Three's
// fog is the whole scene's, not an object's, exactly as D3D's render state
// is; what stays out of it opts out on its own material (`three/sky.ts`'s
// dome, `three/shots.ts`'s bullet).

import * as THREE from 'three'
import type { SkyFog } from '../../../lib/game/sky'
import { setByteColour } from './byteColour'

export interface FogParts {
  /** The scene the fog goes on. */
  scene: THREE.Scene
  /** The mood's own fog (lib/game/sky.ts). */
  fog: SkyFog
}

export interface FogArt {
  dispose(): void
}

export function buildFog({ scene, fog }: FogParts): FogArt {
  // The colour goes in as the exe's byte (three/byteColour.ts): handed over
  // bare, three reads it as linear and it comes out several shades light.
  const haze = new THREE.Color()
  setByteColour(haze, [fog.color[0] / 255, fog.color[1] / 255, fog.color[2] / 255])
  scene.fog = new THREE.Fog(haze, fog.near, fog.far)
  return {
    dispose() {
      // The scene outlives the battle — the asset viewers draw in it too, and
      // a fog left behind would follow them in.
      scene.fog = null
    }
  }
}
