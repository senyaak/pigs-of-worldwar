# Time

- **A battle step is 40 ms, 25 a second, and `FRAME_SECONDS` is 1/25**
  (`lib/game/ballistics.ts`). The battle runs a fixed step of 40 against a
  millisecond clock: the game's constructor sets it (0x48F02B) and every turn
  sets it again, 4 × 10 (0x48F5AF); the driver 0x47F930 reads the clock
  (0x47F9DE, 0x47FB45), runs every step that is due and draws once after them.
  `[exe]` `scale/frame-rate.md`
- **It is the one clock.** Every per-frame number read off the exe — a
  distance or speed a step, gravity a step squared, a counter in steps — runs
  at it: `fromExeSpeed`, `fromExeAccel` and `fromExeFrames` all convert at
  `FRAME_SECONDS`, and there is no second rate beside it. The crush counter's
  250 is ten seconds and the wedge counter's 25 one. `[exe]`
  `scale/frame-rate.md`, 0x48F02B
- **A pig walks the exe's own step, 52 units a frame**, with no factor over
  it — request 64, `Pig::Walk` takes `sar eax,4` of it times the grunt's 13,
  and backwards the request is clamped to −32 first, so 26 — against a tile of
  512 (`walkSpeed`, `walkBackSpeed` in `lib/game/movement.ts`): 1300 units a
  second forward. `[exe]` `movement/walk-speed.md`, 0x46ad0d, 0x46aa1a
- **A throw's arc does not depend on the step; its flight time does.** Speed
  is a distance a step and gravity ten a step squared, so the range (v²/g) is
  the same at any rate and the flight is a fixed number of steps.
- The engine integrates at its own fixed `STEP_SECONDS`, 1/60
  (`lib/game/engine.ts`), and counts the exe's frames against `FRAME_SECONDS`
  inside it. A frame is 2.4 of those steps, not a whole number: a count of
  frames becomes steps as a whole (`Math.round(frames × 2.4)`), never one
  rounded frame at a time, which would make every frame two steps.
