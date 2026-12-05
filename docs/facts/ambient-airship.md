# The ambient airship

The airship the battle sends over the map by itself, with no skill behind it
and nothing aboard. The reading is `objects/airship.md` § "The ambient airship
— 0x470630, sent by nobody" in the disasm repo; the strike airship the skills
send is [weapons/air-strike.md](weapons/air-strike.md).
`lib/game/ambientAirship.ts`; spec `unit/ambientAirship.spec.ts`.

What is built so far is the flight as a pure engine module: nothing sends one
in a battle yet, nothing draws it and nothing can hit it
([../todo/ambient-airship.md](../todo/ambient-airship.md)).

## When one is sent

- `[exe]` **On every map, while a pig is in hand.** The battle's mode machine
  tests for it on every pass of NORMAL MODE (mode 6) that reaches 0x491699;
  the test reads no map, no player count and no training flag, and the skill
  menu's arm does not repeat it. So the campaign, skirmish, multi-player on
  one machine and the training ground all get one; **a network game gets
  none** (below). `objects/airship.md` § Who builds it, 0x491699..0x4916D5.
  `sendsAmbient`.
- `[exe]` **Not while the fire gauge charges**, and the roll is not drawn
  then (`[game+0x4E4]`, 0x491699).
- `[exe]` **Never in a network game**, and the roll is not drawn there
  either: the gate tests `[game+0x320]` after the gauge and before the roll
  (0x4916A3). That byte is 1 only in the battle's build when `[0x51ABC8]` is
  set (0x485E2F), and `[0x51ABC8]` is 1 only at GAME ENGINE's launch with a
  network session held (0x42DCEF) — `frontend/network-pause.md` § "Which game
  sets `[0x51ABC8]`: the network game". A game on one machine with several
  players still gets one. The remake has no network game yet
  ([../netplay.md](../netplay.md)); `sendsAmbient` takes it as `networkGame`.
- `[exe]` **One pass in sixteen**: `(rand() & 0xF) == 0` (0x4916AD).
- `[exe]` **Only while no airship of any sort is alive** — an AIR STRIKE's or
  a SPECIAL OPS's included: the counts of AIRSHIP1 and PP1 the vehicle's
  constructor and destructor keep (0x4916B6, 0x4916BF; 0x4998F8, 0x49A102).
  The roll is drawn before this test.

## Where it comes in

- `[exe]` **On the edge of the ±12288 square**, a random side and a random
  place along it: one roll picks x = ±12288 with z = `rand % 12288`, or the
  other way round, and two more each negate x and z on an even roll
  (0x47068A..0x4706FB).
- `[exe]` **4608 over the map's highest ground**, `[map+0x30] + 0x1200`
  (0x4706CF) — 2560 higher than the strike airship. Taken whole, in object
  units, for the reason [weapons/air-strike.md](weapons/air-strike.md) gives
  for the strike airship's 2048.
- `[exe]` **Headed for the middle of the map, give or take 45°**: the bearing
  to (0, 0, 0) plus `(rand & 0x3FF) − 0x200` (0x47072B..0x47074A).
- `[exe]` **At 64 a frame**, the vehicle constructor's speed (0x470796), half
  the strike airship's inbound 128, and nothing in its flight changes it.
- `[exe]` **Its first waypoint** is the constructor's: `((rand % 48) − 24) <<
  9` on x, then on z (0x499E53..0x499E80) — a point of a 512 grid over
  [−12288, 11776].

## How it flies

The whole of 0x49C850..0x49CBD7, every frame (`stepAmbient`).

- `[exe]` **Waypoint to waypoint, for ever.** Within 512 of its waypoint on x
  and on z it draws the next one by the constructor's formula, zeroes its turn
  count, and does not move that frame (0x49C955..0x49CA06). It has no bounds
  test, never leaves and never holds the turn.
- `[exe]` **It always turns the same way.** While its heading is more than 32
  4096ths off the bearing to the waypoint (0x49C760, the difference wrapped to
  ±2048; 0x49CA14) a turn count goes up by one a frame, back to 0 past 378
  (0x49CA1D..0x49CA33), and the heading grows by `min(count, 127) / 8` cut
  toward zero (0x49CAA7..0x49CAD2). The sign of the difference is used
  nowhere. Within 32 the count is zeroed (0x49CAE5).
- `[exe]` **It banks into its turns**: the bank eases toward `min(count, 127)`
  by one a frame — down by four when the count is 0, and by four a frame while
  aligned — held in [0, 128] (0x49CA39..0x49CAA1, 0x49CAF5..0x49CB02); the hull
  is turned by `0x4A9660(−heading, 2·bank, 0)`, a roll of up to 22.5°
  (0x49CB25). `ambientRoll`.
- `[exe]` **It flies level**: x and z move `64` along the heading, whole
  units (0x49CB28..0x49CBCE); y is never written.
- `[exe]` **Its drone fades in to 32 and stays there, at one pitch**: the
  ramp starts at 0 and steps 4 a frame (0x499A20, 0x49C877), `EN_BIP` starts
  looping at volume 0 when it reaches 24, at pitch `min(speed/2 + 80, 160)` =
  112 (0x49C8FB..0x49C930), each step sets the volume to the ramp less 24
  (0x49C950), and with no cargo the ramp stops at 56 (`[veh+0x176]` = 0x1E,
  0x499ECA). Nothing sets its pitch again.

## The remake's own

- **The exe's `rand()` is handed in**, a whole number in
  0..0x7FFF (`exeRand`, off a `Random`), so the module draws in the exe's
  order and a spec can script each draw.

## Not built yet

- `[gap]` Sending it in a battle, drawing it, its drone in the mixer, the hits
  that down it and its wreck with its crate:
  [../todo/ambient-airship.md](../todo/ambient-airship.md).
