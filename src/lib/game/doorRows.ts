// THE DOORWAY'S OWN NOISES: clip 7's key-frame rows, the snort, the effort and
// the coin-flip fart of a pig going into a building or a vehicle, or coming out.
//
// `[exe]` `anim/moment-sounds.md` § Going in and coming out. The four door arms
// of `Pig::Attack` play nothing of their own (`reach 46A0F6 46A3FD`,
// `reach 469BF6 46A0F6`); what is heard is clip 7's rows, the clip the arms put
// on for skills 60 and 61:
//
// | phase | frame of 54 | event | what |
// | ----- | ----------- | ----- | ---- |
// | 300 | 4 | 16 | the snout's emitter, then 88 `P_SNORT2` (0x473999 → 0x473DEB) |
// | 975 | 13 | 22 | the heave: `P_EXERT` and 50 on the fatigue (lib/game/heave.ts) |
// | 1800 | 24 | 43 | the coin-flip fart (0x474432) |
// | 1950 | 26 | 68 | nothing: the glide's marker (lib/game/doorway.ts) |
// | 3300 | 44 | 3 + 69 | the landing's scuff, foot 0 at 45 (lib/game/footsteps.ts) |
//
// **Going in**, they play on those frames. **Coming out**, the arm writes the
// cursor straight to 1950 (0x46A1F9..0x46A20B for a building, 0x469EF8..0x469F05
// for a vehicle) after the clip was put on with its row index at 0 (0x4735C0 at
// 0x46973E), and the pump fires ONE row a frame (0x473467..0x473498), so the
// first three come on the first three frames out and the marker on the fourth.
// A pig going in from the air has its cursor jumped the same way (0x46A238..
// 0x46A25C) and sounds the same as one coming out.
//
// The fifth row, the scuff, is left to the footsteps' own cursor: this pump has
// stepped past the first four by the fourth frame, long before the cursor can
// reach 3300 from 1950, so it fires on the frame the exe fires it.
//
// Pure, like the rest of lib/game: clips, the pose and the battle's stream in,
// events out.

import type { Anim } from './anim'
import { INOUT_CLIP } from './buildings'
import { snort } from './clipNoises'
import type { ClipTiming } from './clips'
import { DOOR_FROM } from './doorway'
import type { Emit } from './events'
import type { Pig } from './game'
import { strain } from './fart'
import type { StrainParts } from './fart'
import { heave } from './heave'
import { createRowPump } from './keyFrames'
import type { KeyRow } from './keyFrames'
import type { BreathParts } from './snoutBreath'

/** The event ids clip 7 carries before its scuff, as the 74-way switch 0x4736A0
 * takes them. */
export enum DoorEvent {
  /** 0x473999: the snort, 88 `P_SNORT2` (lib/game/clipNoises.ts, `snort`). */
  Snort = 16,
  /** 0x473BC1: the heave (lib/game/heave.ts). */
  Heave = 22,
  /** 0x474432: half the time one of `P_FART1..3` and a puff (lib/game/fart.ts). */
  Fart = 43,
  /** An empty arm, the epilogue 0x474ECB: where the glide starts. */
  Leap = 68
}

export interface DoorRow extends KeyRow {
  event: DoorEvent
}

/** Clip 7's rows from its first, in the library's order (`anim/moment-sounds.md`
 * § Going in and coming out; `anim/key-events.js`). */
export const DOOR_ROWS: readonly DoorRow[] = [
  { phase: 300, event: DoorEvent.Snort },
  { phase: 975, event: DoorEvent.Heave },
  { phase: 1800, event: DoorEvent.Fart },
  { phase: DOOR_FROM, event: DoorEvent.Leap }
]

/** Clip 7's rows, or nothing for any other clip. */
export const doorRowsOf = (clip: number | null): readonly DoorRow[] => (clip === INOUT_CLIP ? DOOR_ROWS : [])

export interface DoorRows {
  /** Pump every pig's clip 7 one row on and do what it fired. Once a frame,
   * AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts extends BreathParts, StrainParts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
}

export function createDoorRows({ pigs, anim, clips, pose, cold, random }: Parts, emit: Emit): DoorRows {
  const pump = createRowPump(anim, clips, doorRowsOf)
  /** What the snort and the heave roll off: the same stream as the coin. */
  const snout = { pose, cold, roll: () => Math.floor(random() * 0x8000) }

  const fire = (pig: Pig, row: DoorRow): void => {
    switch (row.event) {
      case DoorEvent.Snort:
        snort(snout, pig, emit)
        return
      case DoorEvent.Heave:
        heave(snout, pig, emit)
        return
      case DoorEvent.Fart:
        strain({ pose, random }, pig, emit)
        return
      case DoorEvent.Leap:
        return
    }
  }

  return {
    update() {
      for (const pig of pigs()) for (const row of pump.crossed(pig)) fire(pig, row)
    }
  }
}
