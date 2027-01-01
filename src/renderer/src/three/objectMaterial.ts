// A MODEL'S TEXTURE UNDER THE LIBRARY'S ONE OBJECT LIGHT: each corner gets a
// colour from its normal (three/objectLight.ts), blended across the face, and
// the texture is multiplied by it byte by byte, which is Direct3D's MODULATE of
// texture and diffuse with no gamma anywhere (`objects/prop-texturing.md`).
//
// - The normal is turned by the model's place in the world, whatever its scale:
//   its length is settled before it gets here (three/lightNormals.ts).
// - A skinned model's are all turned by ONE bone, `lightBone` (three/pig.ts).
// - The scene's own lights do not reach it, so neither does the map or the mood.
// - Fog is laid on after, as on everything else.

import * as THREE from 'three'
import { AMBIENT_COLOUR, AMBIENT_LEVEL, LIGHT_DIRECTION, LIGHT_LEVEL, LIT_COLOUR } from './objectLight'

const float = (value: number): string => value.toFixed(6)
const vec3 = (values: readonly number[]): string => `vec3(${values.map(float).join(', ')})`

/** The library's z runs away from the eye and three's toward it. */
const LIGHT_IN_SCENE = [LIGHT_DIRECTION[0], LIGHT_DIRECTION[1], -LIGHT_DIRECTION[2]]

const VERTEX_HEAD = `
varying vec3 vObjectLight;
#ifdef USE_SKINNING
  attribute float lightBone;
#endif
`

/** `lightColour` of three/objectLight.ts, for the graphics card. */
const VERTEX_LIGHT = `
mat3 lightTurn = mat3(modelMatrix);
#ifdef USE_SKINNING
  lightTurn = mat3(modelMatrix * bindMatrixInverse * getBoneMatrix(lightBone) * bindMatrix);
#endif
vec3 lightNormal = lightTurn * normal / length(lightTurn[0]);
float lightAlong = max(0.0, dot(lightNormal, ${vec3(LIGHT_IN_SCENE)}));
float lightLevel = min(${float(AMBIENT_LEVEL)} + lightAlong * ${float(LIGHT_LEVEL)}, ${float(LIGHT_LEVEL)});
vObjectLight = floor(mix(${vec3(AMBIENT_COLOUR)}, ${vec3(LIT_COLOUR)}, lightLevel / 255.0)) / 255.0;
`

/** After three has put the picture's own bytes back, so bytes multiply bytes. */
const ENCODED = '#include <colorspace_fragment>'

/** A class and not a hook on a material, so that a clone — a fading prop's, a
 * spent rocket's — is lit as its original is: three does not copy a hook. */
export class ObjectMaterial extends THREE.MeshBasicMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERTEX_HEAD}void main() {`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERTEX_LIGHT}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec3 vObjectLight;\nvoid main() {')
      .replace(ENCODED, `${ENCODED}\ngl_FragColor.rgb *= vObjectLight;`)
  }
}
