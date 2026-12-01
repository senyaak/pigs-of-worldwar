# Time

- **`FRAME_SECONDS` is 1/15** (`lib/game/ballistics.ts`) and it is the rate of
  everything counted in frames.
- **A pig walks the exe's own step, 52 units a frame**, with no factor over
  it — request 64, `Pig::Walk` takes `sar eax,4` of it times the grunt's 13,
  and backwards the request is clamped to −32 first, so 26 — against a tile of
  512 (`walkSpeed`, `walkBackSpeed` in `lib/game/movement.ts`). `[exe]`
  `movement/walk-speed.md`, 0x46ad0d, 0x46aa1a
- **25 Hz is an INFERENCE.** Three durations come out round at 25 and awkward
  anywhere else (the turn clock's hundredths, the crush counter's 250 frames =
  10 s, the wedge counter's 25 = 1 s), and 25 is the PAL field rate halved. No
  call site says it: the exe reaches `timeGetTime` indirectly. `[exe]`, inferred

- **Do not re-propose `FRAME_SECONDS` at 1/20 or 1/25, or `HEIGHT_SCALE`
  doubled.** Both were built, shown to play and answered — the reasoning is in
  `docs/history/why.md`.
