// MULTI-PLAYER's four plates at the left of the screen, one a slot: a gamepad
// for PLAYER, a chip for CPU, nothing for OFF.
//
// Every number is the exe's, read in `frontend/multi-player-pieces.md` (disasm
// repo) and proved tick by tick by `frontend/multi-player-pieces.py` beside it.
// Record 16 alone draws them (0x41D099..0x41D282).
//
// A plate has one spring, its distance from home in PIXELS, and carries one
// picture. The slot's state alone sets where it goes; the lit row plays no
// part. A plate whose picture is not the one its slot asks for goes out to the
// left, changes the picture there and comes back.
//
// Pure: what is drawn comes out as a list of blits, `ui/multiPlayer.ts` draws it.

import { springSilent, still } from './springs'
import type { Motion, Spring } from './springs'
import { SlotState } from '../../../lib/game/multiPlayerSlots'
import type { Slots } from '../../../lib/game/multiPlayerSlots'

/** The FEBMP entries the plates are made of: slots 25..27 of the kind's art
 * (0x41B8CF..0x41B94A). */
export enum PlateArt {
  Plate = 'com_man',
  Chip = 'pcchip',
  Pad = 'pcpad'
}
export const PLATE_ART: readonly PlateArt[] = Object.values(PlateArt)

/** What is on a plate. */
export type PlatePicture = PlateArt.Chip | PlateArt.Pad

/** The picture a slot's state asks for, none for OFF (0x4242AD..0x4242BD). */
const WANTED: Record<SlotState, PlatePicture | null> = {
  [SlotState.Player]: PlateArt.Pad,
  [SlotState.Cpu]: PlateArt.Chip,
  [SlotState.Off]: null
}

/** Both the update's spring and the leave's, called with no sound
 * (0x4242E6..0x4242EE, 0x42570A). */
const PLATE: Spring = { gain: 6, damping: 15, cap: 10 }
/** Off the screen, where a plate waits and changes its picture (0x424314). */
const HIDDEN = -250
/** Where the leave sends every plate (0x425702). */
const GONE = -300

/** A turn of the pictures is 4096, and they go 70 of it a tick
 * (0x424331..0x42435E). */
const TURN = 4096
const TURN_STEP = 70
/** The exe's 2π (0x4BC438). */
const TAU = 6.2831854

const trunc = Math.trunc

/** How the pictures stand: left edge, width, and how far the top is off. */
export interface PictureTurn {
  left: number
  width: number
  top: number
}

/**
 * The pictures at `phase` of their turn (0x41D0AE..0x41D1CA): a flat card
 * turning an eighth of a turn to one side and back, then to the other, about
 * its own middle. Every step is cut to a whole number, as the exe cuts it.
 */
export function pictureTurn(phase: number): PictureTurn {
  const swing = trunc(trunc(Math.sin((TAU * phase) / TURN) * TURN) / 8)
  const edge = trunc((trunc(Math.sin((TAU * swing) / TURN) * TURN) * 12) / TURN)
  const across = trunc((trunc(Math.cos((TAU * swing) / TURN) * TURN) * 30) / TURN)
  return { left: 124 - trunc(across / 2), width: 32 + across, top: edge - 2 * trunc(edge / 2) }
}

/** A plate as it stands: its distance from home, and what it carries. */
export interface Plate {
  x: number
  picture: PlatePicture
}

/** One stretched blit: the art from (`inset`, `inset`) to its far corner, into
 * the box. */
export interface PlateBlit {
  art: PlateArt
  inset: number
  x: number
  y: number
  width: number
  height: number
}

/** The first plate's top, and from one plate to the next (0x41D25B, 0x41D264). */
const FIRST_Y = 114
const PITCH = 78

/**
 * What the plates draw, lowest first. For each: `com_man` squeezed to 40 wide
 * between the screen's edge and the plate (0x41D256), the plate (0x41D1ED), and
 * the picture in its window (0x41D1D3), which alone turns.
 */
export function plateBlits(plates: readonly Plate[], turn: PictureTurn): PlateBlit[] {
  return plates.flatMap(({ x, picture }, slot): PlateBlit[] => {
    const y = FIRST_Y + PITCH * slot
    return [
      { art: PlateArt.Plate, inset: 0, x: x - 32, y, width: 40, height: PITCH },
      { art: PlateArt.Plate, inset: 0, x: x + 8, y, width: 203, height: PITCH },
      { art: picture, inset: 2, x: x + turn.left, y: y + 14 + turn.top, width: turn.width, height: 50 }
    ]
  })
}

export interface SlotPlates {
  /** The screen comes in: every plate off it with a chip on
   * (0x41B391..0x41B3A3, 0x41B954..0x41B989). */
  enter(): void
  /** One frontend tick while the screen comes in or stands. */
  tick(slots: Slots): void
  /** One frontend tick of the leave: the slots are not read and the pictures
   * do not turn (0x4256ED..0x42571A). */
  leave(): void
  plates(): Plate[]
  blits(): PlateBlit[]
}

export function slotPlates(): SlotPlates {
  const hidden = (): { motion: Motion; picture: PlatePicture } => ({ motion: still(HIDDEN), picture: PlateArt.Chip })
  let four = [hidden(), hidden(), hidden(), hidden()]
  let phase = 0

  const plates = (): Plate[] => four.map(({ motion, picture }) => ({ x: motion.value, picture }))

  return {
    enter() {
      four = [hidden(), hidden(), hidden(), hidden()]
      phase = 0
    },
    tick(slots) {
      four.forEach((plate, slot) => {
        const wanted = WANTED[slots[slot]]
        if (plate.picture === wanted) springSilent(plate.motion, 0, PLATE)
        // The change takes the tick: the plate moves from the next one on
        // (0x4242F7..0x424307).
        else if (wanted !== null && plate.motion.value <= HIDDEN) plate.picture = wanted
        else springSilent(plate.motion, HIDDEN, PLATE)
      })
      phase = (phase + TURN_STEP) % TURN
    },
    leave() {
      for (const { motion } of four) springSilent(motion, GONE, PLATE)
    },
    plates,
    blits: () => plateBlits(plates(), pictureTurn(phase))
  }
}
