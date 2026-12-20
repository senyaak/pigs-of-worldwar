// AWAY FROM THE FOREGROUND, EVERY SOUND BUT THE MUSIC GOES QUIET — AND PLAYS ON.
//
// What the original does on alt-tab, read whole in `library/window-focus.md`
// (senyaak/pigs-disasm#648) — `[exe]`:
//
// - The battle does NOT stop. The minimise clears one byte of the host
//   (0x47EA4D) and the battle reads that byte only in a mode it never enters
//   (0x47F9F1), so it steps, draws, counts the turn clock and plays the
//   computer's turns behind the desktop. That half is `src/main/index.ts`,
//   which keeps Chromium from throttling the window.
// - The sound goes silent, and that is Windows', not the game's: no
//   DirectSound buffer the exe makes asks for global focus — a sample's flags
//   are 0x100EA (0x43E15F), a streamed speech line's 0x100E0 (0x43D650) — so
//   while the game is not the foreground window DirectSound silences every
//   one of them, the sergeant's lines included. They keep PLAYING, unheard,
//   and on return each is heard from where it has got to, not from where it
//   was cut.
// - The music is an MCI CD play (`anim/cd-music.md`), which DirectSound's
//   focus does not reach: it stays audible.
//
// So this is a GAIN, not a suspend. A suspended context stops its own clock,
// and every line would come back from where it was cut — the pause's silence
// (`ui/battle/pause.ts`), not this one. A gain at zero lets every source run
// on unheard, exactly as a muted buffer does. The nodes it is handed are the
// DirectSound side of the mix: the bank's effects and speech (audio/mixer.ts)
// and the pause menu's own click (audio/menuClick.ts). The music's path does
// not pass through one.
//
// Nothing of the battle is touched here: no pause, no flag, and nothing that
// asks whether the game is networked — the exe tests for none either
// (`library/window-focus.md` § A network game).

/** The part of a window this listens to: its own focus and blur. */
export type FocusSource = Pick<Window, 'addEventListener' | 'removeEventListener'>

/** Whether the game's window is the one in front. */
let foreground = true

/** The gains that go to zero while it is not. */
const quieted = new Set<GainNode>()

/** Put `node` on the DirectSound side: silent whenever the window is not in
 * front, from now on. */
export function quietWhenAway(node: GainNode): void {
  quieted.add(node)
  node.gain.value = foreground ? 1 : 0
}

/** Whether the window is in front now, as the mix last heard. */
export const inForeground = (): boolean => foreground

/** The window come to the front, or gone from it. */
export function setForeground(front: boolean): void {
  foreground = front
  for (const node of quieted) node.gain.value = front ? 1 : 0
}

/**
 * Follow `source`'s focus from now on, starting from `focused` — whether the
 * window has it at this moment (`document.hasFocus()`). Returns the unbind.
 *
 * A window's focus is what the exe's silence follows: DirectSound mutes a
 * buffer while its window is not the foreground one, and a minimised window
 * has lost it too.
 */
export function followFocus(source: FocusSource, focused: boolean): () => void {
  setForeground(focused)
  const front = (): void => setForeground(true)
  const away = (): void => setForeground(false)
  source.addEventListener('focus', front)
  source.addEventListener('blur', away)
  return () => {
    source.removeEventListener('focus', front)
    source.removeEventListener('blur', away)
  }
}
