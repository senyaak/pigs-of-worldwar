// How a KIND-0 screen — the name entries and the level code — drives on, and
// how it leaves again (0x41B9FD to seed, 0x424EB6 to arrive, 0x4260F0 to
// leave; `frontend/name-entry-motion.md` in the disasm repo).
//
// The screen falls in on TWO axes at once, kicks itself when it lands, walks a
// widget six frames, and only then slides the name field in behind it. It
// leaves in the same order backwards. Nothing else on the screen moves.
//
// All of it is in the frontend's own units (1024×820); `nameScreen.ts` folds
// them to pixels.

import { unsettle } from './settled'
import { launch, spring, still } from './springs'

/** Where the screen starts: kind 0's start pair, (−800, −250) (0x4C09B8 x,
 * 0x4C0A18 y, both indexed by the record's KIND), and the name field's own y
 * (0x41BD68). */
export const START = { x: -800, y: -250, field: -700 }
export const REST = { x: 0, y: 70, field: 0 }
/** Both of the screen's own axes, and the field's slower one. */
const SCREEN_SPRING = { gain: 15, damping: 30, cap: 30 }
const FIELD_SPRING = { gain: 10, damping: 17, cap: 50 }
/** A screen does not spring OUT — it launches, under constant acceleration. */
const LEAVING = { accel: 12, cap: 30 }
/** The kick the arm gives itself the frame it arrives (0x424F32). */
const BOUNCE = { y: 1, velocityY: -40, velocityX: -20 }
/** Widget 18 walks 0 → 6 between the screen arriving and the field moving. */
const GATE = 6
/** Where the field goes when the screen leaves, before the screen follows. */
const FIELD_EXIT = -400

/** What the screen is doing. */
export enum NamePhase {
  Arriving,
  Here,
  Leaving,
  /** The tick the exe hands over on. */
  Gone
}

/** The three numbers the screen is made of, and the widget between them. */
export interface NameCells {
  x: number
  y: number
  field: number
  /** Widget 18's frame: the panel, unrolling. */
  gate: number
}

export interface NameMotion {
  /** One frontend tick, in the exe's own order. */
  tick(): void
  phase(): NamePhase
  /** Come in again from the start pair. */
  restart(): void
  /** Start flying out. Watch `phase()` for `Gone`. */
  leave(): void
  /** Whether anything of the screen is drawn: not while its x and y both
   * still stand on the start pair (0x4278A0..0x4278BB). */
  drawn(): boolean
  /** Whether the typed line and the letter grid stand on the panel: from the
   * tick after the one that opened it to the first of the leave
   * (`[0x512EB0]`). */
  lettered(): boolean
  cells(): NameCells
}

export function nameMotion(): NameMotion {
  let x = still(START.x)
  let y = still(START.y)
  let field = still(START.field)
  let gate = 0
  let bounced = false
  let lettered = false
  let phase: NamePhase = NamePhase.Arriving

  /** Both axes spring together; the frame they land the screen kicks itself
   * and the gate widget starts walking; the field only moves once that widget
   * is at 6. */
  const arrive = (): void => {
    // The update tests the panel before the walker moves it, so the tick that
    // opens it draws it empty (0x424F7F..0x424FA2 before 0x42791C).
    if (gate === GATE) lettered = true
    spring(x, REST.x, SCREEN_SPRING)
    spring(y, REST.y, SCREEN_SPRING)
    if (!bounced && x.value === REST.x && y.value === REST.y) {
      bounced = true
      y.value = BOUNCE.y
      y.velocity = BOUNCE.velocityY
      x.velocity = BOUNCE.velocityX
      // The panel is asked for, once. The exe asks on the entrance's first
      // tick (0x424F50..0x424F7A); ours unrolls from the landing, and the
      // request goes with it, until senyaak/pigs-of-worldwar#1526.
      unsettle()
    }
    if (bounced && gate < GATE) gate++
    if (gate === GATE && spring(field, REST.field, FIELD_SPRING) && phase === NamePhase.Arriving) phase = NamePhase.Here
  }

  /** The field launches out first, the widget walks back, and the screen
   * follows it. */
  const depart = (): void => {
    // The leave's first instructions (0x4260B5..0x4260C3).
    lettered = false
    launch(field, FIELD_EXIT, LEAVING)
    if (gate > 0) {
      gate--
      return
    }
    launch(x, START.x, LEAVING)
    if (launch(y, START.y, LEAVING)) phase = NamePhase.Gone
  }

  return {
    tick() {
      if (phase === NamePhase.Leaving) depart()
      else if (phase !== NamePhase.Gone) arrive()
    },
    phase: () => phase,
    restart() {
      x = still(START.x)
      y = still(START.y)
      field = still(START.field)
      gate = 0
      bounced = false
      lettered = false
      phase = NamePhase.Arriving
    },
    leave() {
      phase = NamePhase.Leaving
    },
    drawn: () => x.value !== START.x || y.value !== START.y,
    lettered: () => lettered,
    cells: () => ({ x: x.value, y: y.value, field: field.value, gate })
  }
}
