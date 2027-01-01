// A MODEL'S NORMALS AS THE LIBRARY LIGHTS THEM, which is not as the file has
// them: how long one is and which way it faces depends on how the original
// drew the model. Pure, with no three.js in it, so a unit spec can hold it to
// the exe; `three/objectLight.ts` turns what comes out into a colour and
// `three/objectMaterial.ts` draws it.

/** What the original drew a model as, which decides the normals it is lit by. */
export enum LitAs {
  /**
   * An object of the battle: a prop, a building, a vehicle, a pickup, a
   * projectile, an animal. The original turns its VERTICES over as it makes it,
   * y negated (`_d3d.dll` 0x1000D1DF..0x1000D237, asked for at 0x45E3F5), and
   * leaves the normals as the file has them (0x1000D2CE..0x1000D2D3). So its
   * top is lit as if it faced down and its underside as if it faced up. The
   * remake keeps both y-down and turns the whole battle over once, so the one
   * that is not turned over is negated here.
   */
  Thing,
  /**
   * A pig's body, and the canopy over it: the file's own facing, half as long.
   * The library scales every bone by a half (0x1002ECB0) and turns the normals
   * by the scaled bone (0x100114E0), so a normal reaches the light at 0.5.
   */
  Body,
  /**
   * What hangs on a pig's bone — the hat, the weapon in the hand, the pack: a
   * bone's whole matrix again (0x1000DBEF..0x1000DC6B), so half as long. The
   * half turn the original bakes into its vertices on loading (0x486340,
   * 0x486443) does not turn its normals. The remake puts that half turn on the
   * mesh, so it is taken out of the normals here.
   */
  Piece
}

const FACING: Readonly<Record<LitAs, readonly [number, number, number]>> = {
  [LitAs.Thing]: [1, -1, 1],
  [LitAs.Body]: [0.5, 0.5, 0.5],
  [LitAs.Piece]: [-0.5, 0.5, -0.5]
}

/**
 * The longest a normal is handed on. A prop's file has numbers of any size
 * where its author left no normal (docs/formats.md), and the original lights by
 * them all the same. Past this length only the direction can show — the light
 * is full within 0.01° of square to it — and a shader's floats cannot overflow.
 */
const LONGEST = 1000

/** Every normal of a model, corner by corner, turned and sized for the light.
 * One that is not a number faces nowhere: the library's compare fails on it and
 * leaves the corner unlit (`_d3d.dll` 0x10011600). */
export function lightNormals(normals: Float32Array, as: LitAs): Float32Array {
  const facing = FACING[as]
  const out = new Float32Array(normals.length)
  for (let at = 0; at < normals.length; at += 3) {
    const length = Math.hypot(normals[at], normals[at + 1], normals[at + 2])
    if (!Number.isFinite(length)) continue
    const size = length > LONGEST ? LONGEST / length : 1
    for (let axis = 0; axis < 3; axis++) out[at + axis] = normals[at + axis] * facing[axis] * size
  }
  return out
}
