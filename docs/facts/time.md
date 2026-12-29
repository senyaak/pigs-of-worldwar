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
  rounded frame at a time, which would make every frame two steps. A walk's step is
  settled once a frame and walked in pieces (`lib/game/stride.ts`,
  [walls-and-slopes.md](walls-and-slopes.md)).
- **The display's frame rate does not move the picture.** The scene draws
  between the engine's last two steps (`three/tween.ts`, `engine.alpha()`), so a
  frame that buys no step or two still draws the motion where it is in time.
  The opening drop, watched face on, scores 0.039 on the view's roughness at
  140 fps and 0.008 with the app held to 61. Drawn straight off the steps it
  scores 1.8 at 140 fps but only 0.114 at 61, where nearly every frame buys
  one step: near 60 a stutter hardly shows, so the spec's bar is read at the
  display's own rate. `[measured]` `e2e/002/camera-smooth.spec.ts`, and for
  the held runs the same sampler paced to 60 a second (#124)
- **The world moves once a step, in every beat.** The driver runs the world
  step once per logic step after the mode machine, whatever the mode but 7, 8
  and 9 (0x47FBD4), and that step updates every object once (0x4A8930). So
  the beat after a blow moves the effects, the shots, the lobs, the air drops
  and the damage numbers at their ordinary speed: the engine's `step` moves
  them, and no beat moves them again (#281, `unit/beatSingleStep.spec.ts`).
  `[exe]` `scale/frame-rate.md`, `objects/inside-update.md`
