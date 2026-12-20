// The library's field of view: how tall the picture is, in degrees.
//
// `[exe]` `Data/_d3d.dll` projects the world itself, in software, and its focal
// length on a 4:3 screen at rest is the screen's HEIGHT on both axes
// (`library/projection.md`): the models through `f = ⌊2·cy/15⌋·live` with the
// unzoomed `live` of 15 (dll 0x10006709..0x10006731), the ground through the
// window call's two factors (dll 0x100076A5..0x100076C7). Half the height over
// a focal length of the whole height is a half, so the view is 2·atan(1/2) =
// 53.13° tall — 67.38° wide at 4:3 — at every 4:3 resolution. The π/4 matrix
// the library hands Direct3D (`scale/notes.md`) places no vertex.
//
// Every camera that stands in for the library's sees through it: the battle's
// (three/battle.ts) and the 2D pages' whole-model overlays (three/tokenScene.ts,
// three/overlayPig.ts).

/** The vertical field of view, degrees: `2·atan(1/2)`, the focal length the
 * screen's height. */
export const FIELD_OF_VIEW = (2 * Math.atan(0.5) * 180) / Math.PI

/**
 * The view down the scope: the focal length is `base × live/15`
 * (dll 0x10006709..0x10006731; `library/projection.md`), so a magnification
 * of `magnify` = live/15 divides the tangent of the half-height by it —
 * 14.25° tall at the full ×4 (lib/game/zoom.ts).
 */
export const magnifiedFieldOfView = (open: number, magnify: number): number =>
  (2 * Math.atan(Math.tan((open * Math.PI) / 360) / magnify) * 180) / Math.PI
