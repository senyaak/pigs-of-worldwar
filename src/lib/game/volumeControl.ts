// VOLUME CONTROL's rules — record 20, kind 7: MODE, MASTER, SFX, VOICES.
//
// The overlay AUDIO opens on OPTIONS (`frontend/options-family.md`). Its four
// rows are fetext 74's items, 75..78 (`frontend/menus.js`, record 20), and a
// press on them is the one routine 0x42B380(±1), which LEFT and RIGHT call
// (0x42AB50, 0x42A9B0) and SELECT reaches on MODE alone (action 19 →
// 0x42B780). Its four arms are the jump table at 0x42B5C4, one per row.
//
// The values are the TEAM's bytes — mode `+0x0C` 0..2, master `+9` 0..10, sfx
// `+8` 0..10, voices `+0x0A` 0..1 — and each step re-applies its own row's
// to the sound engine: master and sfx times ten, voices as the speech flag. The live copy
// is `renderer/src/audio/armySound.ts`, and SAVE ARMY writes it
// (`lib/game/armySettings.ts`).
//
// Pure: state in, state out. No canvas, no audio, no Electron.

/** fetext: the overlay's title, VOLUME CONTROL (record 20's own). */
export const VOLUME_TITLE = 74

/** The four rows, top to bottom — the jump table's own order (0x42B5C4). */
export enum VolumeRow {
  Mode = 0,
  Master = 1,
  Sfx = 2,
  Voices = 3
}

/** fetext: MODE, MASTER, SFX, VOICES — record 20's four items. */
export const ROW_TEXT: Record<VolumeRow, number> = {
  [VolumeRow.Mode]: 75,
  [VolumeRow.Master]: 76,
  [VolumeRow.Sfx]: 77,
  [VolumeRow.Voices]: 78
}
export const ROW_COUNT = 4

/** The value MODE prints is fetext 334 + mode — MONO, STEREO, SURROUND — and
 * VOICES' is 306 + voices — OFF, ON (the row drawer, 0x4295FD and 0x429639). */
export const MODE_TEXT = 334
export const VOICES_TEXT = 306

/** MODE cycles three (0x42B3B1), the sliders stop at 0 and 10 (0x42B408,
 * 0x42B480), VOICES at 0 and 1 (0x42B533). */
export const MODES = 3
export const SLIDER_MAX = 10
export const VOICES_MAX = 1

/** The engine is handed a slider's value TIMES TEN (`lea eax,[eax+eax*4]; shl
 * eax,1` before 0x43DE40 and 0x43DE90, 0x42B43E and 0x42B4D4). */
export const ENGINE_SCALE = 10

/** …and TIMES EIGHT as the menus open again after a battle (0x426E62,
 * 0x426E82): a defect of the exe (docs/facts/exe-fixes.md). */
export const MENU_SCALE = 8

/**
 * Where a slider's knob is drawn: `230 + trunc(25·v/2)`, v the frame of the
 * slider's widget (0x41EE70..0x41EE7B) — 230 at 0, 355 at 10, so the knob
 * steps 12 and 13 pixels by turns.
 */
export const knobX = (value: number): number => 230 + Math.trunc((25 * value) / 2)

/** The four bytes the overlay works. */
export interface VolumeSettings {
  mode: number
  master: number
  sfx: number
  voices: number
}

/**
 * The SFX row's preview: the next of four sounds every step, FESounds 22..25
 * (0x42B4FF), picked by a counter that starts at 0 and is moved to
 * `(n + 5) % 4` BEFORE it is read (0x42B4B0..0x42B4C5) — so the first one a
 * player hears is COINFLIP. The counter lives in `.bss` and nothing else
 * reads or writes it, so it runs on across visits.
 */
export const PREVIEWS = ['COINDROP', 'COINFLIP', 'SPARKS02', 'STEAM001'] as const

/** The overlay's whole state: which row is lit, the settings, and where the
 * preview counter stands. */
export interface VolumeState {
  row: VolumeRow
  settings: VolumeSettings
  preview: number
}

/** A sound out of `FESounds/Fesounds.srl`, by name, at a gain out of 1. */
export interface MenuSound {
  name: string
  gain: number
}

/**
 * The frontend's own sounds this overlay makes, at the volumes it pushes.
 * Index 0 is INDU006 and 21 is Crunch (0x420060's first argument); the
 * previews go through the engine's own player at volume 99 (0x43A780's
 * second argument, 0x42B502 and 0x42B577).
 */
const STEP_MODE: MenuSound = { name: 'INDU006', gain: 0.5 }
const CRUNCH: MenuSound = { name: 'CRUNCH', gain: 1 }
const PREVIEW_GAIN = 99 / 100
/** VOICES turned ON previews STEAM002 (index 26, 0x42B579). */
const VOICES_ON = 'STEAM002'

/** What one press did, for whoever owns the sound. */
export interface VolumeOutcome {
  /** A frontend click to play, or null. */
  sound: MenuSound | null
  /**
   * A preview to play through the effects — `full` when the exe forces the
   * engine's sfx to 100 around it (VOICES ON, 0x42B55E..0x42B597), so it is
   * heard whatever the SFX knob says.
   */
  preview: { name: string; gain: number; full: boolean } | null
  /** The rows whose setting the engine is handed: each row's step its own and
   * no other's, and VOICES' step to ON the army's SFX too, put back after the
   * preview at full (0x42B580..0x42B597). */
  apply: readonly VolumeRow[]
}

const NOTHING: VolumeOutcome = { sound: null, preview: null, apply: [] }

/** What a player can do to the overlay. */
export enum VolumeVerb {
  Up = 'up',
  Down = 'down',
  Left = 'left',
  Right = 'right',
  Select = 'select'
}

/** A clamped step, and whether it ran into the stop — what the exe's arms
 * test before they play Crunch. */
const clamp = (value: number, by: number, max: number): { value: number; stopped: boolean } => {
  const wanted = value + by
  if (wanted < 0) return { value: 0, stopped: true }
  if (wanted > max) return { value: max, stopped: true }
  return { value: wanted, stopped: false }
}

/**
 * One press of LEFT (−1) or RIGHT (+1) on the lit row: 0x42B380.
 *
 * - MODE wraps round its three and plays INDU006 at 50 — but only for a real
 *   step; a step of nothing re-applies silently (0x42B3CB).
 * - MASTER clamps, plays Crunch at 100 when the press runs into a stop, and
 *   re-applies whatever it holds (0x42B3F0..0x42B456).
 * - SFX clamps the same way, but a press into a stop is Crunch and NOTHING
 *   else; an ordinary step re-applies and plays the next preview
 *   (0x42B467..0x42B505).
 * - VOICES clamps 0..1: Crunch at a stop, and stepping it to ON previews
 *   STEAM002 at full sfx (0x42B51B..0x42B5B0). OFF is silent.
 */
export function volumeStep(state: VolumeState, by: number): VolumeOutcome {
  const { settings } = state
  switch (state.row) {
    case VolumeRow.Mode:
      settings.mode = (settings.mode + by + MODES) % MODES
      return { ...NOTHING, apply: [VolumeRow.Mode], sound: by !== 0 ? STEP_MODE : null }
    case VolumeRow.Master: {
      const step = clamp(settings.master, by, SLIDER_MAX)
      settings.master = step.value
      return { ...NOTHING, apply: [VolumeRow.Master], sound: step.stopped ? CRUNCH : null }
    }
    case VolumeRow.Sfx: {
      const step = clamp(settings.sfx, by, SLIDER_MAX)
      settings.sfx = step.value
      if (step.stopped) return { ...NOTHING, sound: CRUNCH }
      state.preview = (state.preview + 5) % PREVIEWS.length
      return {
        ...NOTHING,
        apply: [VolumeRow.Sfx],
        preview: { name: PREVIEWS[state.preview], gain: PREVIEW_GAIN, full: false }
      }
    }
    case VolumeRow.Voices: {
      const step = clamp(settings.voices, by, VOICES_MAX)
      settings.voices = step.value
      if (step.stopped) return { ...NOTHING, apply: [VolumeRow.Voices], sound: CRUNCH }
      if (step.value === 0) return { ...NOTHING, apply: [VolumeRow.Voices] }
      return {
        ...NOTHING,
        apply: [VolumeRow.Sfx, VolumeRow.Voices],
        preview: { name: VOICES_ON, gain: PREVIEW_GAIN, full: true }
      }
    }
  }
}

/**
 * One key against the overlay. UP and DOWN are the frontend's default arms,
 * which WRAP and make no sound of their own (0x42A739, 0x42A8A9: kind 7 takes
 * the default through the table at 0x42A80C). LEFT and RIGHT are
 * `volumeStep`. SELECT is MODE's action 19 — one step forward — and nothing
 * on the other three rows, whose action is 0 (`frontend/menus.js`, record
 * 20).
 */
export function volumePress(state: VolumeState, verb: VolumeVerb): VolumeOutcome {
  switch (verb) {
    case VolumeVerb.Up:
      state.row = (state.row + ROW_COUNT - 1) % ROW_COUNT
      return NOTHING
    case VolumeVerb.Down:
      state.row = (state.row + 1) % ROW_COUNT
      return NOTHING
    case VolumeVerb.Left:
      return volumeStep(state, -1)
    case VolumeVerb.Right:
      return volumeStep(state, 1)
    case VolumeVerb.Select:
      return state.row === VolumeRow.Mode ? volumeStep(state, 1) : NOTHING
  }
}

/** The sound engine's side of the four: master and sfx in its own 0..100, the
 * speech flag and the mode. */
export interface EngineLevels {
  master: number
  sfx: number
  speech: boolean
  mode: number
}

/** What the engine is built with, before a menu or a battle hands it anything
 * (0x4398E6..0x43992C). */
export const BUILT_LEVELS: EngineLevels = { master: 100, sfx: 80, speech: true, mode: 1 }

/** The level a step of MASTER on OPTIONS puts the music at, whatever its cue
 * asked for (0x42B44F..0x42B451): a defect of the exe
 * (docs/facts/exe-fixes.md). */
export const MASTER_STEP_MUSIC = 100

/** What the engine is handed for the settings: master and sfx in its own
 * 0..100, the speech flag, and the mode as it stands (0x42B43E, 0x42B4D4,
 * 0x42B5A3, 0x42B3C6). */
export const engineLevels = (settings: VolumeSettings): EngineLevels => ({
  master: settings.master * ENGINE_SCALE,
  sfx: settings.sfx * ENGINE_SCALE,
  speech: settings.voices !== 0,
  mode: settings.mode
})

/** What the engine is handed as the menus open again: only the two levels are
 * at the menus' scale, MODE and VOICES are copied (0x426E43..0x426EA3). */
export const menuLevels = (settings: VolumeSettings): EngineLevels => ({
  ...engineLevels(settings),
  master: settings.master * MENU_SCALE,
  sfx: settings.sfx * MENU_SCALE
})

/** …and as they open for the first time, at the program's start: SFX and
 * MASTER at 80, STEREO, the speech on (0x426E09..0x426E39). */
export const COLD_LEVELS: EngineLevels = { master: 80, sfx: 80, speech: true, mode: 1 }

/** The team's bytes off the engine, as a new team and a battle's end read them
 * (0x4822C6..0x48231B, 0x430A40): the levels as whole steps of ten, whatever
 * is over a step dropped. */
export const settingsOf = (levels: EngineLevels): VolumeSettings => ({
  mode: levels.mode,
  master: Math.trunc(levels.master / ENGINE_SCALE),
  sfx: Math.trunc(levels.sfx / ENGINE_SCALE),
  voices: levels.speech ? 1 : 0
})
