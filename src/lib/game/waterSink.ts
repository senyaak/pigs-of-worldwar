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
// The first of those frames is the douse's own: the world step runs the
// contact pump, where the douse happens, before the object walk that updates
// it (0x4A8955, then the walk from 0x4A895A). So the douse's frame already
// leaves it 32 under where it touched, the 25th leaves it 800 under, and the
// 26th, the whole update with state 6, ends it.
// `weapons/fire/water-douse.md` § Step by step.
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

/** A doused projectile's sink: the exe's count `[proj+0x86]` as its last
 * frame left it, and the battle's seconds not yet spent as a whole frame. */
export interface Sink {
  frames: number
  carry: number
}

/** One frame of the sink arm: the body 0x20 lower and the count one down
 * (0x435FA1, 0x435FC5). */
const sinkFrame = (body: { y: number }, sink: Sink): void => {
  body.y += SINK_STEP
  sink.frames -= 1
}

/**
 * The sink a douse starts, with the douse's own frame already run on `body`,
 * which must stand where it touched: the count set to 0x19 (0x437D3B) and the
 * sink arm run once in the same world step, the contact pump coming before the
 * object walk (0x4A8955, then 0x4A895A; `weapons/fire/water-douse.md` § Step
 * by step). It leaves the body 32 under the touch and 24 frames to go.
 */
export function startSink(body: { y: number }): Sink {
  const sink = { frames: SINK_FRAMES, carry: 0 }
  sinkFrame(body, sink)
  return sink
}

/**
 * Run `delta` seconds of a sink on the exe's frames. A whole frame with the
 * count above nought lowers `body` by `SINK_STEP` and takes one off; the
 * frame after the one that brought it to nought is the whole update, whose
 * state 6 ends it (0x435FF0, 0x43614C). Nothing else moves it — it is out of
 * the world, so neither the ground nor a body stops it.
 *
 * True on that last frame: the thing is finished, quietly.
 */
export function sinkFor(body: { y: number }, sink: Sink, delta: number): boolean {
  sink.carry += delta
  // The nudge keeps a sum of the battle's steps from landing a hair short of
  // a frame, as the burst's clock does (lib/game/bullets.ts).
  while (sink.carry + 1e-9 >= FRAME_SECONDS) {
    sink.carry -= FRAME_SECONDS
    if (sink.frames === 0) return true
    sinkFrame(body, sink)
  }
  return false
}
