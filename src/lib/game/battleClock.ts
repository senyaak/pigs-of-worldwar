// The battle clock `[0x520878]` as the exe reads it: WHOLE hundredths of a
// second (`scale/frame-rate.md` § The battle clock).
//
// The remake adds a step's share to a running sum, 100/60 at a time, so a
// reader takes the whole hundredths out of it here.

/** What the sum of steps may fall short of a whole hundredth by in floating
 * point. */
const CLOCK_SLACK = 1e-6

/** The whole hundredths of a running sum of them. */
export const wholeHundredths = (clock: number): number => Math.floor(clock + CLOCK_SLACK)
