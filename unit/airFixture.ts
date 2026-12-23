// A pig in the air that ARRIVES at a chosen speed. The exe answers a contact with the
// speed its frame ENDS on, after the frame's drag and pull (`movement/physics.md` § The
// step's order in the disasm repo, 0x4167E8 before 0x416896; lib/game/airStep.ts), so a
// spec about a contact at 50 begins the frame at the speed that comes to 50.

/** What a frame keeps of a speed: less a 128th (0x410DF3) and a 32nd (0x40A950). */
const KEPT = 1 - 1 / 128 - 1 / 32
/** What a frame's pull adds downward: 320 over 32. */
const PULL = 10
/** Over the bar rather than under it by a float's last place: the thresholds cut the
 * speed to a whole number. */
const HAIR = 1e-9

/** The speed across, exe units a frame, a frame begins with to end on `speed`. */
export const acrossTo = (speed: number): number => speed / KEPT

/** …and the speed down, or up when negative: game space, Y-down. */
export const downTo = (speed: number): number => (speed - PULL) / KEPT + HAIR

/** The count at which the ground first lands a plain fall (0x4770DD: not while it is 2 or
 * less), for a spec about the landing and not about the fall's first frames. */
export const LANDS_AT = 3

/** The draws of a kick straight up off a wall tile, no lean at all, for a spec about
 * something else (unit/wallKick.spec.ts has the leaning ones). */
export const UPRIGHT = (): number => 0
