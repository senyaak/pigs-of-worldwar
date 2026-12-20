// THE TURN CLOCK, HEARD: S_CLOCK looping over a turn's last fifteen seconds,
// and the one P_BOUNCE when the time runs out. `anim/clock-tick.md`.
//
// Which tick sounds and at what volume and pitch is the battle's answer, read
// once a frame (lib/game/battle/clockTick.ts). What is decided here is what
// only the sound domain knows: the cut under a speech line, and the pause.
//
// **It is not in the world.** Pan 50 and no object: both sounds are to the
// right of centre whatever the camera does (0x490924, 0x490049).

import type { ClockTickView } from '../../../lib/game/battle/clockTick'
import { handling } from '../../../lib/game/events'
import type { Emit } from '../../../lib/game/events'
import type { Bank, Loop } from './bank'
import { BATTLE_SOUNDS } from './battle'
import { ducked, loudness } from './placing'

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
  /** Stop it: the battle is put away (0x43C430 at 0x47E466). */
  silence(): void
}

export function createClockTick(
  bank: () => Bank,
  parts: {
    /** Whether a speech line is up — a pig's or the sergeant's. */
    speaking: () => boolean
  }
): ClockTick {
  /** The tick playing, and the bank it plays from: one started before the
   * battle's bank arrived made no sound, and starts over on the real one. */
  let sounding: { tick: number; from: Bank; loop: Loop } | null = null
  let computersTurn = false

  const stop = (): void => {
    sounding?.loop.stop()
    sounding = null
  }

  /** A volume of the exe's as the gain it is heard at: a quarter off while a
   * line is up (0x43A8B9..0x43A8E7, 0x43C48E..0x43C4B7), then the mixer. */
  const gainOf = (volume: number): number => loudness(ducked(volume, parts.speaking()))

  return {
    listen: handling({
      turnBegan: ({ computer }) => {
        computersTurn = computer
      },
      clockRanOut: () => {
        stop()
        const { sound, volume, pitch, pan } = BATTLE_SOUNDS.clockOut
        bank().play(sound, { gain: gainOf(volume), rate: pitch / 100, pan })
      }
    }),
    update(view) {
      if (view === null) {
        stop()
        return
      }
      const gain = gainOf(view.volume)
      const rate = view.pitch / 100
      const from = bank()
      if (sounding !== null && sounding.tick === view.tick && sounding.from === from) {
        sounding.loop.tune(gain, rate)
        return
      }
      stop()
      sounding = { tick: view.tick, from, loop: from.loop(TICK_SOUND, gain, rate, TICK_PAN) }
    },
    pauseOpened() {
      if (!computersTurn) stop()
    },
    silence: stop
  }
}
