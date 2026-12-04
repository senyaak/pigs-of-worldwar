// What a projectile does once the water has PUT IT OUT: it sinks, and is gone.
//
// Every projectile the water douses goes the same way, whatever flew it — a
// gun's round (lib/game/bullets.ts), a thrown or fired lob (lib/game/lobs.ts),
// the jetpack's pack (lib/game/jetpack.ts). The douse (0x437CCE..0x437D4B)
// zeroes the body's velocity and spin (0x4A9EE0), takes it out of the world's
// list (0x4A9E50) and sets the sink counter `[proj+0x86]` to 0x19. The
// projectile update then tests that counter before anything else (0x435F8E):
// while it is above nought it raises the world's wait (0x435F97), counts down
// by one and lowers the body's y by 0x20 (0x435FA8..0x435FE0), and returns
// (0x435FEA); at nought it sets state 6 (0x435FF0), and the destructor takes
// its quiet branch (`[proj+0x84]`, 0x4328C9): no blast, no sound.
// `weapons/fire/water-one-handler-no-depth.md` § And the douse STOPS it.
//
// So a doused thing stops dead where it touched and goes straight down, one
// step a frame, 800 under the water line in 25 frames — through the bed, which
// on the shipped maps is the same plane as the surface (the same note § The
// measurement that matters).
//
// Pure, seconds and game space (Y-down), like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { fromExeY } from './terrain'

/** How far a doused projectile goes down a frame: 0x20 off the body's y
 * (0x435FCA). A height, so through `fromExeY`. */
export const SINK_STEP = fromExeY(0x20)
/** How many frames it sinks: the counter the douse sets, `[proj+0x86]` = 0x19
 * (0x437D3B). */
export const SINK_FRAMES = 0x19

/** A doused projectile's sink: the exe's frames still to go, and the battle's
 * seconds not yet spent as a whole frame. */
export interface Sink {
  frames: number
  carry: number
}

/** The sink a douse starts: every frame still to go, none of them run. The
 * first runs on the frame after the douse's, the update coming after the
 * physics' contact within a frame (0x4A8930). */
export const startSink = (): Sink => ({ frames: SINK_FRAMES, carry: 0 })

/**
 * Run `delta` seconds of a sink on the exe's frames: each whole frame lowers
 * `body` by `SINK_STEP` and takes one off the count. Nothing else moves it —
 * it is out of the world, so neither the ground nor a body stops it.
 *
 * True once the last frame has run: the thing is finished, quietly.
 */
export function sinkFor(body: { y: number }, sink: Sink, delta: number): boolean {
  sink.carry += delta
  // The nudge keeps a sum of the battle's steps from landing a hair short of
  // a frame, as the burst's clock does (lib/game/bullets.ts).
  while (sink.frames > 0 && sink.carry + 1e-9 >= FRAME_SECONDS) {
    sink.carry -= FRAME_SECONDS
    body.y += SINK_STEP
    sink.frames -= 1
  }
  return sink.frames === 0
}
