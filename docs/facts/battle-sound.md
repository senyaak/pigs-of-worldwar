# The battle's sound

What the battle plays that no event on the field causes, and the arithmetic
`Sound::Play` (0x43A9D0) puts between a volume asked for and the buffer.

## Where a sound is

`src/renderer/src/audio/placing.ts`, `[exe]` `anim/audio-events.md` § Where
the sound is and the pan setter in `anim/moment-sounds.md`. Today the ambience
goes through all of it, and the turn clock's tick through the duck, the pan and
the loudness; the rest of the battle's sounds are #711's.

- **The speech duck**: while a pig's or the sergeant's line is up, a volume is
  cut to three quarters, rounded down, at least 1, before the falloff
  (0x43AB2D..0x43AB5D).
- **The falloff** is a percentage of the volume: 100 at the camera, 62 at 10000
  units, 0 from 16384 on — `d² × 0x4E1FA955 >> 45` held to 10000, then
  `(10000 − that) / 100` (0x43ADA5..0x43ADDA); the volume handed on is
  `volume × factor / 100` toward zero (0x43AE0B..0x43AE2C).
- **The pan** is `−100 sin(bearing − camera yaw)` in 4096ths of a turn, made
  whole toward zero (0x43AE51..0x43AE86). The pan setter holds it to −100..100,
  takes ×40 as DirectSound's hundredths of a decibel off one side, and snaps
  past ±3500 to that side silent (0x43CA6F..0x43CAD6). The remake plays it as
  the two channels' gains of a stereo merger (`panGains`, `audio/bank.ts`
  `placed`).
- The MONO sound mode, which centres every pan (0x43CA96, `anim/sound-mode.md`),
  is not held by the remake yet (#983).
- **The loudness** of a volume is silence under 10 and
  `(volume − 100) × 35` hundredths of a decibel from there (0x43DFBE..0x43DFDA,
  `loudness`): −31.5 dB at 10, −14 dB at 60. Only the turn clock's tick and its
  bounce are played by it; every other effect's volume still reaches the effects
  bus as a linear `volume / 100` (#711). The exe takes the MASTER and SFX levels
  into the volume before the curve, so a lower level there also moves the point
  where a sound falls silent; the remake's levels are gains after it (#711).

## The turn clock's tick

`src/lib/game/battle/clockTick.ts` says which tick sounds and at what level,
`src/renderer/src/audio/clockTick.ts` plays it; `[exe]` `anim/clock-tick.md`, the
block 0x4907E6..0x490960, run once a battle step.

- **S_CLOCK loops from 15 s left**, to the right of centre (pan 50) and not
  placed in the world (0x4908F2..0x490924). With `L` hundredths left its volume
  is `(1500 − L) / 5`, at most 100 (0x49082D..0x490875), so it is first heard at
  14.5 s and is full at 10 s; its pitch is `100 + (500 − L) / 10` over the last
  5 s (0x49087E..0x4908A9), up to 149. Both are rounded down.
- **The run-out** stops it and plays P_BOUNCE once, at 100, pan 50, pitch 130
  (0x48FFF9..0x490050).
- **What stops it for good**: the clock's hold going up (0x490807) — the press
  of FIRE for a skill that keeps the hold to the end of the turn, a blow on the
  acting pig — the handover (0x48F53F) and the battle's end (0x47E466).
- **What it starts over from**, from the top of the file at the level of the
  time left (0x4908E8..0x490929): the hold let go again by a mine, 52 HEALING
  HANDS, 54 PICK POCKET or 50 JETPACK; a charge's last four seconds; and the
  pause in a PLAYER's own turn (0x4907F5). The pause in a COMPUTER's turn only
  silences it, and CONTINUE carries the same tick on (0x4903C1, 0x490402,
  0x43A701); the exe lets it run on unheard meanwhile and the remake freezes it
  with the rest of the mixer, so it comes back at another point of its 1.06 s.
- **53 MEDIC and 55 HIDE** stop it for one step and it sounds on, at a level
  that follows the clock, to the next turn: the menu's SELECT fires them, and
  the press that raises the hold is never passed (0x4942A2..0x4942C9,
  `turns/clock-hold.md` § 53 MEDIC and 55 HIDE). The computer's own 55 stops and
  restarts it on one step (0x4906A7). `[gap]` The exe's clock runs on through
  both, and the remake's stands still, so here the level stands too (#959).
- Going into or out of a building or a vehicle (60, 61) does not touch it.
- It plays on every side's turn, and is ducked like any other sound while a line
  is up (0x43C48E..0x43C4B7).
- **A laid charge's fuse is silent**: 37 TNT and 38 SUPER TNT play nothing while
  they burn (0x4369E3, 0x436A62, `weapons/laid-charge-rest.md`). The tick over a
  charge's last four seconds is the turn clock's.

`unit/clockTick.spec.ts`, `e2e/002/turn-clock-tick.spec.ts`.

## The ambience

`src/renderer/src/audio/ambience.ts`, `[exe]` `anim/ambience.md`, the routine
0x491B00, run once a battle step (25 a second, [time.md](time.md)).

- **Three families, three counters**, all −1 when the battle is built
  (0x48F3B4..0x48F3C2): the beds `AMB_1D`/`AMB_2D`, the large guns
  `BATT_L1..3`, the small guns `BATT_S1..3`. Each step tests ONE counter, the
  first that is due, in that order: the beds past 250 steps (0x491B0A) then 1 in
  16 (0x491B2D), the large guns past 100 (0x491C1F) then 1 in 2 (0x491C32), the
  small past 125 (0x491D2D) then 1 in 2 (0x491D40). The counter tested is zeroed
  whether its coin fell or not (0x491C13, 0x491D21, 0x491E2E), and then all
  three step (0x491E35..0x491E43). On average a bed every 2 min 41 s (never
  closer than 10.04 s), a large gun every 8.1 s (4.04 s), a small one every
  10.1 s (5.04 s).
- **One play**: the file `rand & 1` of the beds or `rand % 3` of a gun family;
  the volume 25..40 (0x491BF3..0x491BFB), 62% of it after the falloff of its
  10000 units, so 15..24, and three quarters of that first while a line is up;
  the pitch 90..105% for a bed (0x491BE9..0x491BF0) and 90..121% for a gun
  (0x491CEF..0x491CF6); the pan of a bearing rolled at random round the camera
  (0x44E620 at 0x491B55), held for the whole play. The bearing is rolled
  relative to the camera's yaw: the exe's world bearing is uniform and
  independent of the yaw, so the pan is the same.
- **It counts the battle's own steps** (`snapshot.step`, 60 a second, turned
  into the exe's 25), so whatever stops the battle stepping holds the counters
  where they are: the pause, and the battle being left — the exe skips the
  routine in modes 7..9 and 17..20 (0x4907BD..0x4907DD, 0x48FCCE..0x48FCF0)
  without stepping the counters. The end of the game's beat, mode 2, runs it,
  and so does the remake's.
- **What ends one**: its own end; the pause opening, which cuts it for good —
  the exe releases the 2D channels and gives back only the others on close
  (0x43A5F0 at 0x491FB0, 0x43A6D0); the battle's end (0x43C430 at 0x47E466).
- The roll is the wall clock's 15-bit one, never the battle's stream: the
  ambience is not simulation.
- Not built: the 2D ring of 12 channels cutting a play when it comes round
  (0x43AAB9..0x43AB18), with the rest of the channel limits (#711).
