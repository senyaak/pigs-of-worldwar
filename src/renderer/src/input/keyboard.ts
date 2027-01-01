// THE KEYBOARD AS THE WINDOW SEES IT, for the whole session — which physical
// keys are down, and the key-up latch the window procedure keeps
// (`lib/game/keyUpLatch.ts`, `pigmap/films.md` § How a film is left).
//
// The exe's window procedure sees every key of the session whatever screen
// is up, and so does this: it listens in the capture phase and only looks,
// so no view's own binding (`input/controller.ts`, which stops an event it
// consumes) hides a key from it. The keys DOWN are DirectInput's key state,
// by scan code (`input/scanCodes.ts`); a film reads them once as it starts,
// so a bound key already held ends it on its first pass.

import { KeyUpLatch } from '../../../lib/game/keyUpLatch'
import type { ScanCode } from '../../../lib/game/controlBindings'
import { SCAN_CODES } from './scanCodes'

const latch = new KeyUpLatch()
const down = new Set<ScanCode>()
type CountedKey = (code: ScanCode | undefined, event: KeyboardEvent) => void
const counted = new Set<CountedKey>()
const escapes = new Set<() => void>()

const keyDown = (event: KeyboardEvent): void => {
  const code = SCAN_CODES.get(event.code)
  if (code !== undefined) down.add(code)
  // ESC raises the skip-the-rest flag BEFORE the latch is tested, armed or
  // not (0x47EB5D..0x47EB62, `lib/game/coldStart.ts`).
  if (event.code === 'Escape') for (const listener of escapes) listener()
  if (!latch.keyDown()) return
  for (const listener of counted) listener(code, event)
}
const keyUp = (event: KeyboardEvent): void => {
  const code = SCAN_CODES.get(event.code)
  if (code !== undefined) down.delete(code)
  latch.keyUp()
}
// A window that loses focus never sees its keys come up: nothing is down
// once it is away (the controller drops its own the same way).
const away = (): void => down.clear()

/** Look at every key `source` gets from here on. The app calls it once, with
 * its window, before any screen binds keys of its own; returns the unwatch. */
export function watchKeyboard(source: Window): () => void {
  source.addEventListener('keydown', keyDown, true)
  source.addEventListener('keyup', keyUp, true)
  source.addEventListener('blur', away)
  return () => {
    source.removeEventListener('keydown', keyDown, true)
    source.removeEventListener('keyup', keyUp, true)
    source.removeEventListener('blur', away)
    away()
  }
}

/** The keys down now, by scan code. */
export const keysDown = (): ReadonlySet<ScanCode> => down

/** Hear every key press the latch counts, with its scan code (undefined for
 * a key DirectInput has none for) and its event; returns the unsubscribe. */
export function onCountedKey(listener: CountedKey): () => void {
  counted.add(listener)
  return () => counted.delete(listener)
}

/** Hear every ESC key-down, auto-repeats too, latch or no latch — the
 * window procedure's skip-the-rest flag (0x47EB5D..0x47EB62); returns the
 * unsubscribe. */
export function onEscape(listener: () => void): () => void {
  escapes.add(listener)
  return () => escapes.delete(listener)
}
