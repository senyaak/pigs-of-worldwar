// THE EFFECTS' OWN TRIG: a cosine and a sine at 4096, made whole by truncation, of an
// angle in 4096ths of a turn.
//
// `[exe]` A target marker's ring (0x488435, `effects/marker.md`) and a chimney's wind
// (0x487971..0x487A23, `effects/chimney-smoke.md`) are placed with the runtime's cosine
// and sine on four doubles, 0x4BD3D0..0x4BD3E8. They are not the angle tables' (0x4BC710,
// `TWO_PI_EXE` in lib/game/targetView.ts), and the two make their radians differently.
//
// Pure arithmetic.

/** 1/4096 (0x4BD3E0). */
const QUARTER = 1 / 4096
/** The exe's 2π, to the bit (0x4BD3E8). */
const TURN = 6.2831854
/** 2π/8192 (0x4BD3D0). */
const HALF_TURN_UNIT = 0.0007669904052734375
/** 4096 (0x4BD3D8). */
const TRIG_SCALE = 4096

export const cosWord = (angle: number): number => Math.trunc(Math.cos(angle * QUARTER * TURN) * TRIG_SCALE)

export const sinWord = (angle: number): number => Math.trunc(Math.sin(2 * angle * HALF_TURN_UNIT) * TRIG_SCALE)
