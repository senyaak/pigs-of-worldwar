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
// it instead of on each other. The scene projects and does not decide where by
// its pig a name stands.

/** One pig with a name plate, and where its body is on the screen. */
export interface PigPlate {
  /** Screen position of the body's centre, CSS pixels. */
  x: number
  y: number
  /** How far before the camera it is, in world units (lib/game/plateSpread.ts). */
  depth: number
  name: string
  /** Whole points, the pig's own or its mount's (lib/game/plateHealth.ts).
   * Nought or under for a pig a blow brought there, whose plate says so in words
   * (ui/healthLine.ts); null in the one battle whose plates are the name alone. */
  health: number | null
  /** The TEAM's colour, off the table the exe's words take theirs from
   * (0x4CF1E0; lib/game/nations.ts, TEAM_COLOURS), not the map's marks. The
   * letters, the number and the arrow wear it; the heart takes the pig's status
   * (lib/game/heartTint.ts). */
  colour: readonly [number, number, number]
  /** The gas's bite (lib/game/poison.ts) — the heart goes green with it. */
  poisoned: boolean
  /** …and the freeze's bit (lib/game/freeze.ts), whose blue beats it. */
  frozen: boolean
  /** In a swim clip, so its plate is up at full strength whatever the others'
   * are (0x440D50). */
  swimming: boolean
}

/** How the plates stand as a whole (lib/game/platesUp.ts). */
export interface PlatesFade {
  /** How far faded in, 0 to `FULLY_IN`. */
  level: number
  /** Whether those that would cover each other are spread apart. */
  spread: boolean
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
