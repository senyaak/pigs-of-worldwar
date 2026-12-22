# SHOCKWAVE

- `[exe]` **The SHOCKWAVE (56) throws every pig near the one that uses it,
  and never that one.** It is the suicide's burst with the pig left standing:
  the same sound and burst id (0x56), fifteen points over a field of 2048 at
  a FORCE of 9750, the hardest throw in the game. The user is neither hurt
  nor moved: the arm takes its body out of the physics with a flash timer of
  2 (0x47CCC8, 0x47CCD6), and the burst's one sweep comes before that timer
  runs out, so the user is never one of its candidates (0x406A3F). Its press
  only raises the press view (no mutter); it lands at the END of clip 81,
  after the ten-frame fuse, and the slot is spent when the clip goes on,
  which an ACE's unlimited one never runs out of.
  `weapons/fire/hero-five.md` § 56, 0x47CCA0 (the burst 0x47CD06);
  the press `weapons/fire/press-camera.md`, 0x469501; the clip's end
  `weapons/espionage.md`, 0x473638. Only the ACE carries it, the five
  enemy ACEs of FINAL ([reachable.md](reachable.md)). `lib/game/shockwave.ts`,
  `unit/shockwave.spec.ts`. Its camera:
  [../camera.md](../camera.md) § THE BLAST VIEW.
