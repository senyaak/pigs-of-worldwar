// THE LIBRARY'S ONE OBJECT LIGHT — how `afDrawObj` colours every 3D object it
// draws: a battle's pigs, props and projectiles, and the debrief's token
// (`[exe]` debrief/token.md § The light: `_d3d.dll` 0x1000D440, per-normal
// intensity 0x10011600, per-vertex colour 0x100082CB..0x10008331).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/tokenScene.ts` writes what this returns into the vertex colours, and
// `three/objectMaterial.ts` works the same sum out on the graphics card.
//
// Every normal, already turned by the object's own matrix (not by the view),
// gets an intensity from one fixed direction; the intensity then blends two
// fixed colours. Both colours are written once, at start-up, so the light is the
// same on every map and in every mood.

/** A direction in the library's world: x right, y UP, z away from the eye. */
export type Direction = readonly [number, number, number]

/** A vertex colour, 0..255 a channel, red first. */
export type Rgb = readonly [number, number, number]

/** The light's length, √337903616 — the double at `_d3d.dll` 0x10020298,
 * square-rooted at 0x100112F7. */
const LIGHT_LENGTH = Math.sqrt(337903616)

/**
 * The light's direction, NOT unit length (|L| = 3.70): from ABOVE, a little from
 * the left and a little from behind. Written only at `_d3d.dll`
 * 0x10011410..0x1001141E out of the constants 16384 and 64000 (0x100202A0..
 * 0x100202A8) over LIGHT_LENGTH: (−0.891, 3.482, 0.891).
 */
export const LIGHT_DIRECTION: Direction = [
  -16384 / LIGHT_LENGTH,
  64000 / LIGHT_LENGTH,
  16384 / LIGHT_LENGTH
]

/** The intensity a face turned away gets: 917504 / 8192 (`[0x11C94B70]`,
 * written at `_d3d.dll` 0x10011356; ×1/8192 at 0x100116E8). */
export const AMBIENT_LEVEL = 917504 / 8192
/** The gain on N·L and the ceiling of the intensity: 2031616 / 8192
 * (`[0x11C94BBC]` and the clamp at 0x100116D3..0x100116E0). */
export const LIGHT_LEVEL = 2031616 / 8192

/** The two colours the intensity blends — the exe writes them once at start-up
 * (0x47F1B6..0x47F206) and the library captures them as the ground light's
 * pair (0x10004DEB..0x10004E71). */
export const LIT_COLOUR: Rgb = [255, 219, 167]
export const AMBIENT_COLOUR: Rgb = [43, 91, 168]

/**
 * How lit a normal is: AMBIENT_LEVEL facing away, LIGHT_LEVEL once it is
 * within 81.5° of the light, a narrow gradient between (`_d3d.dll`
 * 0x10011624..0x100116F5). `normal` is in the library's world, and that angle
 * is a unit one's: one half as long is fully lit within 72.8°.
 */
export function lightLevel(normal: Direction): number {
  const along =
    normal[0] * LIGHT_DIRECTION[0] + normal[1] * LIGHT_DIRECTION[1] + normal[2] * LIGHT_DIRECTION[2]
  return Math.min(AMBIENT_LEVEL + Math.max(0, along) * LIGHT_LEVEL, LIGHT_LEVEL)
}

/**
 * The vertex colour a normal is drawn with: the ambient colour moved toward the
 * lit one by level/255, each channel cut to a whole number toward zero — the
 * library's float-to-int at `_d3d.dll` 0x10014210 sets the round-toward-zero
 * control bits.
 */
export function lightColour(normal: Direction): Rgb {
  const t = lightLevel(normal) / 255
  const channel = (i: number): number =>
    Math.trunc(AMBIENT_COLOUR[i] + t * (LIT_COLOUR[i] - AMBIENT_COLOUR[i]))
  return [channel(0), channel(1), channel(2)]
}
