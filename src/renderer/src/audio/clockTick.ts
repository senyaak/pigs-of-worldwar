// THE TURN CLOCK, HEARD: S_CLOCK looping over a turn's last fifteen seconds,
// and the one P_BOUNCE when the time runs out. `anim/clock-tick.md`.
//
// Which tick sounds and at what volume and pitch is the battle's answer, read
// once a frame (lib/game/battle/clockTick.ts). What is decided here is what
// only the sound domain knows: the pause. The cut under a speech line is every
// sound's (audio/ears.ts).
//
// **It is not in the world.** Pan 50 and no object: both sounds are to the
// right of centre whatever the camera does (0x490924, 0x490049).

import type { ClockTickView } from '../../../lib/game/battle/clockTick'
import { handling } from '../../../lib/game/events'
import type { Emit } from '../../../lib/game/events'
import { BATTLE_SOUNDS, playCue } from './battle'
import { Place } from './ears'
import type { Ears, Sounding } from './ears'

/** The tick's file: bank index 0x5F, S_CLOCK, 1.06 s (0x490924). */
export const TICK_SOUND = 'S_CLOCK'
/** …and where it is between the speakers (`push 0x32`). */
export const TICK_PAN = 50

export interface ClockTick {
  /** The battle's events it hears: whose turn it is, and the time run out. */
  listen: Emit
  /** The tick as it stands this frame, or null while none sounds. */
  update(view: ClockTickView | null): void
  /**
   * The pause opens. **In a player's own turn it stops the tick**, and the first
   * frame after it starts a new one from the top of the file (0x4907F5,
   * 0x4908E8). **In a computer's turn it does not**: the tick is only silenced,
   * and CONTINUE carries the same one on (0x4903C1, 0x490402, 0x43A701) — which
   * the suspended context does by itself (audio/mixer.ts, `suspendAudio`).
   */
  pauseOpened(): void
}

export function createClockTick(ears: Ears): ClockTick {
  /** The tick playing. One that never began — the battle's bank still on its
   * way, no channel free — is started again, as the exe starts one whenever it
   * holds no handle (0x4908E8). */
  let sounding: { tick: number; loop: Sounding } | null = null
  let computersTurn = false

  const stop = (): void => {
    sounding?.loop.stop()
    sounding = null
  }

  return {
    listen: handling({
      turnBegan: ({ computer }) => {
        computersTurn = computer
      },
      clockRanOut: () => {
        stop()
        playCue(ears, BATTLE_SOUNDS.clockOut, null)
      }
    }),
    update(view) {
      if (view === null) {
        stop()
        return
      }
      const { tick, volume, pitch } = view
      if (sounding !== null && sounding.tick === tick && !sounding.loop.done()) {
        sounding.loop.tune(volume, pitch)
        return
      }
      stop()
      const ask = { sound: TICK_SOUND, volume, pitch, pan: TICK_PAN, place: Place.FlatKept, loop: true }
      sounding = { tick, loop: ears.play(ask, null) }
    },
    pauseOpened() {
      if (!computersTurn) stop()
    }
  }
}
