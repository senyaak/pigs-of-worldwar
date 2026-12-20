// WHAT THE START-UP LAUNCHER OFFERS AND REMEMBERS: the display adaptor, the
// size a battle runs at and the detail level (`[exe]` `library/display-mode.md`
// § The launcher, at every start; `frontend/detail-level.md` § The setting).
//
// The rules of it only. The dialog is src/main/launcher.ts, the file it is kept
// in src/main/launchFile.ts.

import { DetailLevel } from './detailLevel'

/** A picture size, in pixels. */
export interface DisplayMode {
  readonly width: number
  readonly height: number
}

export interface LaunchSettings {
  /** Which of the machine's displays, by its place in the launcher's list. */
  readonly adaptor: number
  /** What the BATTLE is drawn at. */
  readonly mode: DisplayMode
  readonly detail: DetailLevel
}

/** What the front end runs at whatever was chosen: the films, the menus, the
 * world map and the debrief (0x47F126..0x47F168). */
export const FRONT_END_MODE: DisplayMode = { width: 640, height: 480 }

/**
 * The sizes offered. The exe lists every 16-bit mode its adaptor reports that
 * is 640..1024 wide and 480..768 tall (0x48171B..0x48174C), so the list is the
 * machine's. The remake draws into a picture of its own and scales it to the
 * window, so no display has to report a mode: it offers the 4:3 sizes of that
 * range every adaptor has, smallest first.
 */
export const DISPLAY_MODES: readonly DisplayMode[] = [
  FRONT_END_MODE,
  { width: 800, height: 600 },
  { width: 1024, height: 768 }
]

/** A mode's line in the list: `%dx%dx%dbpp` with the 16 bits every listed mode
 * has (0x4D2354, 0x481764). */
export const modeLabel = ({ width, height }: DisplayMode): string => `${width}x${height}x16bpp`

/** The Detail Level list's words, in its order (0x481FEB). */
export const DETAIL_LABELS: Readonly<Record<DetailLevel, string>> = {
  [DetailLevel.High]: 'High Detail',
  [DetailLevel.Medium]: 'Medium Detail',
  [DetailLevel.Low]: 'Low Detail'
}

/** The list's first adaptor: DirectDraw's own name for the primary display
 * (`library/launcher-box.md`). */
export const PRIMARY_ADAPTOR = 'Primary Display Driver'

/** What the launcher opens with. */
export interface LauncherOffer {
  /** One name per display, the primary one first. */
  readonly adaptors: readonly string[]
  readonly settings: LaunchSettings
  /** The box's picture as a URL, or null for none. */
  readonly picture: string | null
}

/** The whole setting as `launch.bin` writes it, `d%d x%d y%d l%d` (0x4D236C). */
export const formatLaunch = ({ adaptor, mode, detail }: LaunchSettings): string =>
  `d${adaptor} x${mode.width} y${mode.height} l${detail}`

/** The file's value under one of its letters, or `absent` when it has none. */
const tokenOf = (text: string, letter: 'd' | 'x' | 'y' | 'l', absent: number): number => {
  const found = new RegExp(`(?:^|\\s)${letter}(-?\\d+)`).exec(text)
  return found === null ? absent : Number(found[1])
}

/**
 * The settings a launcher opens with: what the file remembers, where the list
 * still has it, and the list's first item where it has not (0x4817A7..0x4817FC).
 * No file at all is the first start: 640x480 (0x4815F8, 0x481600) at High
 * Detail (0x481608).
 */
export function parseLaunch(text: string | null, adaptors: number): LaunchSettings {
  const file = text ?? ''
  const adaptor = tokenOf(file, 'd', 0)
  const width = tokenOf(file, 'x', FRONT_END_MODE.width)
  const height = tokenOf(file, 'y', FRONT_END_MODE.height)
  const detail = tokenOf(file, 'l', DetailLevel.High)
  return {
    adaptor: adaptor >= 0 && adaptor < adaptors ? adaptor : 0,
    mode: DISPLAY_MODES.find((mode) => mode.width === width && mode.height === height) ?? DISPLAY_MODES[0],
    // Only the launcher writes the file, so a level it has no item for is a
    // file somebody else wrote; it reads as a first start's.
    detail: detail === DetailLevel.Medium || detail === DetailLevel.Low ? detail : DetailLevel.High
  }
}
