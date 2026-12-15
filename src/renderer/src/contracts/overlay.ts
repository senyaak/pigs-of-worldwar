// What the 3D scene hands the dashboard once a frame, and nothing else.
//
// These two shapes are the ONLY thing the scene and the HUD have in common:
// the scene owns the camera, so only it can say where a point in the world
// lands on the screen, and the HUD owns the letters, so only it can draw the
// result. Before this module they said so by importing each other — the HUD
// took `FloatingNumber` out of `three/damageNumbers.ts` while `three/squad.ts`
// took `PigPlate` and the plate's own `lift` out of `ui/hud.ts` — which is a
// cycle between two domains that are supposed to be swappable.
//
// So the contract lives on its own, imports nobody, and both sides depend on
// it instead of on each other. Anything that is a NUMBER of the layout stays
// in `ui/hud.ts` and is passed IN: the scene projects, it does not decide how
// far over a pig's head its name floats.

/** Where one living pig's name plate hangs, in CSS pixels. */
export interface PigPlate {
  /** Screen position of the point the name hangs over. */
  x: number
  y: number
  name: string
  /** Points, not a percentage — the maximum is the pig's CLASS's
   * (lib/game/health.ts). Nought or under for a living pig a blow brought
   * there, whose plate says so in words (ui/hud/plates.ts). */
  health: number
  /** The TEAM's colour, by the pig's skin — the same table the exe paints its
   * markers from (lib/game/nations.ts, SKIN_COLOURS). The letters and the
   * number wear it; the heart keeps its own pink — GREEN while poisoned,
   * BLUE while frozen (lib/game/heartTint.ts). */
  colour: readonly [number, number, number]
  /** The gas's bite (lib/game/poison.ts) — the heart goes green with it. */
  poisoned: boolean
  /** …and the freeze's bit (lib/game/freeze.ts), whose blue beats it. */
  frozen: boolean
}

/** One damage number floating off whatever was just hurt. */
export interface FloatingNumber {
  /** Screen position, CSS pixels. */
  x: number
  y: number
  /** The damage, in points — what the exe puts on the effect. */
  value: number
  /** 0 at the moment of the hit, 1 as it goes out. */
  age: number
  /** Which of the exe's two number STYLES it is: a hit takes its colour from the
   * team, a heal a fixed pink and a heart beside it (lib/game/damage.ts). */
  style: 'damage' | 'heal'
}

/**
 * A projectile's mark (lib/game/projectileMark.ts) set in the battle's own
 * letters, for the scene to hang in the world (three/projectileMarks.ts).
 *
 * The scene owns the camera and the depth the mark is tested against; the HUD
 * owns the letters. So the HUD paints and the scene hangs: the canvas is the
 * text in SMALL at its battle stretch, white, one pixel of it one line of the
 * 480-line battle screen. Null while the letters are still loading.
 */
export type MarkLetters = (text: string) => HTMLCanvasElement | null
