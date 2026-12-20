// The sniper's magnification.
//
// It comes from the view manager, not from the camera: `afSetZoom` is a
// library entry the exe looks up by name (0x4ad14b) and keeps, and thin
// wrappers drive it (weapons/fire/sniper-magnification.md): a setter that
// clamps the zoom to 0..0x1000 and hands it on (0x44f7f0), an adder (0x44f790)
// and a getter (0x44f7e0). The input handler creeps it in, once a frame, for
// exactly two skills: with the SNIPER RIFLE (11) or the BINOCULARS (64) in
// hand (0x495e59, 0x495e64) it adds 32 a frame (0x495e5f, 0x495e75).
//
// Nobody ever calls the setter with anything but zero, so the ONLY way the
// view zooms is this creep, and letting the aim view go resets it (0x492907).
//
// ## How far: the scope's ray
//
// The adder clamps to what the camera answers, 0x4A0550
// (`weapons/fire/scope-zoom-limit.md`; lib/game/scopeRay.ts): the distance to
// the first body down the sights within 8192, or −1 for nothing, which takes
// 0x1000 (0x44F79E). The answer is the only bound (0x44F7BC): nothing takes
// the smaller of it and 0x1000, so a body farther than 4096 lets the zoom
// past it, and a nearer one pulls it straight back to its distance.
//
// ## What a zoom magnifies
//
// `afSetZoom` (`Data/_d3d.dll` 0x1000FB60) sets a target focal of
// `15 + trunc(45·z/4096)` against 15 at rest, and every frame the library
// eases the live focal toward it by a third of the gap, truncated, or by one
// when that truncates to nothing (0x10006696..0x10006703; `library/notes.md`
// § `afSetZoom`). The view magnifies `live / 15`: four times at 0x1000, seven
// at 8192. Leaving the rifle cam puts both back to 15 at once (`afResetZoom`,
// `library/sights-switches.md`).
//
// ## …and the aim slows down as it closes in
//
// The same handler scales the aim step by what is left of the zoom
// (0x495df4): `((0x1000 − zoom) × step) >> 12`, never less than the base step
// (weapons/fire/sniper-magnification.md § …and the aim gets finer). Past
// 0x1000 the product turns negative, so every step sits on its floor, as at
// 0x1000 exactly (`weapons/fire/scope-zoom-limit.md` § The cap).
//
// Pure. What the live focal does to a field of view is the renderer's
// (three/battle/show.ts).

import { NOTHING_HIT } from './scopeRay'

/** The limit with nothing down the sights: 0x4A0550's −1 taken as 0x1000
 * (0x44F79E). */
export const ZOOM_FULL = 0x1000
/** `edi` at 0x495e5f: what one frame of holding adds. */
export const ZOOM_STEP = 0x20
/** 11 SNIPER RIFLE and 64 BINOCULARS — the whole list (0x495e64). */
export const ZOOMS = [11, 64]
/** The library's focal at rest, and `afResetZoom`'s (dll 0x1000FB90). */
export const FOCAL_REST = 15
/** What a whole 4096 of zoom adds to the target focal: `[0x10020218]` = −45,
 * subtracted (dll 0x1000FB6A..0x1000FB7A). */
const FOCAL_SPAN = 45
/** `[0x100200E0]`: the share of the gap the live focal closes in a frame
 * (dll 0x100066E8). */
const FOCAL_EASE = 0.333

/** Whether what is in hand magnifies. */
export const zoomsIn = (skill: number | null): boolean => skill !== null && ZOOMS.includes(skill)

export interface ZoomState {
  /** `[view+0x1172c]`, 0 up to whatever the ray allows. */
  value: number
  /** The library's live focal `[0x1002C518]`, 15 at rest. */
  live: number
  /** The part of a 40 ms frame stepped since the glide last ran: the library
   * glides once a drawn frame, the engine may step in pieces of one. */
  owed: number
}

export const createZoom = (): ZoomState => ({ value: 0, live: FOCAL_REST, owed: 0 })

/** The limit an answer of 0x4A0550 sets: −1 is 0x1000 (0x44F79E). */
export const zoomLimit = (answer: number): number => (answer === NOTHING_HIT ? ZOOM_FULL : answer)

/** `afSetZoom`'s target focal for a zoom: `15 − ftol(z × 1/4096 × −45)`
 * (dll 0x1000FB60..0x1000FB7C). */
export const targetFocal = (value: number): number => FOCAL_REST - Math.trunc(value * (1 / 4096) * -FOCAL_SPAN)

/** One frame of the library's glide toward `target`: a third of the gap,
 * truncated, or one when that is nothing (dll 0x100066DC..0x10006702). */
const glide = (live: number, target: number): number => {
  if (live === target) return live
  const step = Math.trunc((target - live) * FOCAL_EASE)
  if (step !== 0) return live + step
  return target < live ? live - 1 : live + 1
}

/**
 * One frame. `holding` is whether the sights are up on something that
 * magnifies; letting go puts it straight back to zero, which is what
 * `0x44f7f0(0)` does on the frame the pad bit rises (0x492907), and the focal
 * to rest. `answer` is 0x4A0550's this frame (lib/game/scopeRay.ts): the zoom
 * adds 32 a frame and is then held to it, down as well as up (0x44F7AC..
 * 0x44F7C1).
 */
export function updateZoom(zoom: ZoomState, frames: number, holding: boolean, answer: number): void {
  if (!holding) {
    zoom.value = 0
    zoom.live = FOCAL_REST
    zoom.owed = 0
    return
  }
  zoom.value = Math.min(zoomLimit(answer), zoom.value + ZOOM_STEP * frames)
  const target = targetFocal(zoom.value)
  zoom.owed += frames
  for (; zoom.owed >= 1; zoom.owed -= 1) zoom.live = glide(zoom.live, target)
}

/**
 * What the zoom does to an aim step: `((0x1000 - zoom) * step) >> 12`, never
 * below `floor` (0x495e08, 0x495e1b) — past 0x1000 always the floor.
 */
export const zoomedStep = (zoom: ZoomState, step: number, floor: number): number => {
  const scaled = (Math.abs(step) * (ZOOM_FULL - zoom.value)) / ZOOM_FULL
  return Math.sign(step) * (scaled < floor ? floor : scaled)
}

/** How far in it is, in 4096ths of the zoom with nothing down the sights:
 * 1 at 0x1000, more past it. */
export const zoomFraction = (zoom: ZoomState): number => zoom.value / ZOOM_FULL

/** How many times the view magnifies: the live focal over 15. */
export const magnification = (zoom: ZoomState): number => zoom.live / FOCAL_REST
