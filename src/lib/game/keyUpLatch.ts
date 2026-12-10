// THE KEY-UP LATCH — when the window procedure counts a key press
// (`pigmap/films.md` § How a film is left, 0x47EA10).
//
// A key-down acts only if the latch `[0x520894]` is armed: every key-up arms
// it (0x47F043), and a key-down that finds it clear does nothing more
// (0x47EB6F). An armed key-down disarms it (0x47EB7B) and counts — which,
// while a film plays, ends that film (0x47EB98..0x47EB9E).
//
// The latch starts clear (zero-initialised `.data`), so the first key of a
// session only arms it; and a key held down counts once, since auto-repeat
// sends key-downs and no key-up. It lives for the whole session, every
// screen's keys included.

export class KeyUpLatch {
  private armed = false

  /** A key came up: the next key-down counts (0x47F043). */
  keyUp(): void {
    this.armed = true
  }

  /** A key went down — an auto-repeat too. Whether it counted. */
  keyDown(): boolean {
    if (!this.armed) return false
    this.armed = false
    return true
  }
}
