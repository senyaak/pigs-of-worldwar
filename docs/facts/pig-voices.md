# The pigs' own lines: the attack's

What a pig SAYS when it attacks — not the sergeant, the pig itself, in its own
voice and its side's tongue. The file-name builder, the voices and the turn
and death lines are written up where they are built,
`src/renderer/src/audio/pigVoice.ts`.

## A shot and a swing say the same line, from one rotation

- **A swing shouts, at the press.** The melee arm of `Pig::Fire` (weapons 1..5,
  0x469415) swings the camera and then asks for the pig's line, before the
  ten-frame wind-up and the clip. `[exe]` `weapons/melee.md`,
  `speech/pigs.md`, 0x469444. Code: `src/lib/game/attack.ts`, the blade
  branch of `begin`, which emits the battle's `bark`.
- **It is the gun's call, word for word**: category 1 and the pig's own
  rotation counter plus one, the counter stepped and wrapped past 11 right
  after — the gun arm at 0x46949C does exactly this. So a pig's swings and
  shots walk ONE list of twelve lines (files 02 and 03): a fresh pig that
  swings and then fires says 0201 and then 0202. `[exe]` `speech/pigs.md`,
  0x469444 and 0x46949C. Code: the one `bark` event, spoken by
  `PigVoice.fire`. Spec: `unit/battleCry.spec.ts`, and end to end in
  `e2e/002/shoot.spec.ts`.
- **The swing does not wait for its line; the shot does.** The shot holds its
  fuse until the pig has finished speaking, which is play's rule for firing
  (`src/lib/game/shot.ts`). The exe waits for neither, and play's words are
  about the shot, so the swing goes in over its cry the way the exe's does:
  the melee arm returns right after the call (0x46946A, 0x469585) and the
  ten-frame fuse runs down in `Pig::Update` (0x46DBB1) into `Pig::Attack`.
  `[exe]` `weapons/melee.md` for the swing; the shot's wait is `[play]`.
- **A line already playing does not stop a new one.** The head of 0x43AF70
  refuses while a line is up; the remake speaks every one it is asked for.
  `[gap]` `speech/pigs.md`.
