# The ambient airship

The airship the battle sends over the map by itself, with no skill behind it
and nothing aboard. The reading is `objects/airship.md` § "The ambient airship
— 0x470630, sent by nobody" in the disasm repo; the strike airship the skills
send is [weapons/air-strike.md](weapons/air-strike.md).
`lib/game/ambientAirship.ts` is the gate, the way in and the flight, a frame
at a time (`unit/ambientAirship.spec.ts`); `lib/game/ambientAirships.ts` holds
the one in the air, and `lib/game/battle/ambientGate.ts` says when the battle
is in NORMAL MODE (`unit/ambientAirships.spec.ts`).

The battle sends it and flies it, the scene draws it rolled into its turns
(`three/airshipArt.ts`, the snapshot's `ambient`), and its drone plays on the
strike airships' `drone` event (`unit/ambientAirships.spec.ts`,
`e2e/002/ambient-airship.spec.ts`). Its box is one of the collision world's,
and a hit downs it (`lib/game/ambientBody.ts`, `unit/ambientHits.spec.ts`,
`e2e/002/ambient-airship-hit.spec.ts`); its wreck bangs and lets a crate fall
(§ Its wreck).

## When one is sent

- `[exe]` **On every map, while a pig is in hand.** The battle's mode machine
  tests for it on every pass of NORMAL MODE (mode 6) that reaches 0x491699;
  the test reads no map, no player count and no training flag, and the skill
  menu's arm does not repeat it. So the campaign, skirmish, multi-player on
  one machine and the training ground all get one; **a network game gets
  none** (below). `objects/airship.md` § Who builds it, 0x491699..0x4916D5.
  `sendsAmbient`.
- `[exe]` **Not while the skill menu is up**, and the roll is not drawn
  then: the menu is mode 10 (its opening writes it, 0x492A7B), whose arm
  0x491700..0x491837 has no gate (`objects/airship.md` § Who builds it;
  `turns/kept-turn.md` § Mode 10 and its speech). One already in the air flies
  on under the menu. The battle is told the menu is up by the renderer
  (`Battle.setSkillMenu`); `lib/game/battle/ambientGate.ts`.
- `[exe]` **Not while the fire gauge charges**, and the roll is not drawn
  then (`[game+0x4E4]`, 0x491699).
- `[exe]` **Never in a network game**, and the roll is not drawn there
  either: the gate tests `[game+0x320]` after the gauge and before the roll
  (0x4916A3). That byte is 1 only in the battle's build when `[0x51ABC8]` is
  set (0x485E2F), and `[0x51ABC8]` is 1 only at GAME ENGINE's launch with a
  network session held (0x42DCEF) — `frontend/network-pause.md` § "Which game
  sets `[0x51ABC8]`: the network game". A game on one machine with several
  players still gets one. `sendsAmbient` takes it as `networkGame`, true in
  a battle the NETWORK screens start ([network-battle.md](network-battle.md)).
- `[exe]` **One pass in sixteen**: `(rand() & 0xF) == 0` (0x4916AD).
- `[exe]` **Only while no airship of any sort is alive** — an AIR STRIKE's or
  a SPECIAL OPS's included: the counts of AIRSHIP1 and PP1 the vehicle's
  constructor and destructor keep (0x4916B6, 0x4916BF; 0x4998F8, 0x49A102).
  The roll is drawn before this test.

## NORMAL MODE in the remake

The exe's mode 6 is the stretch of a turn with a pig in hand and nothing of
its own being played out; every battle step of it reaches the gate, after the
press and the sergeant's clock line and before the walk keys (0x491560..0x4916DA,
`turns/kept-turn.md` § Mode 6). `ambientGate` runs at that place of the
battle's frame. What is not NORMAL MODE:

- `[exe]` The level's opening, the card at the top of a turn, a lost turn, the
  beat after a blow, the watch over the hurt and the end of a turn: modes 1 to
  4 and 13 to 16 (`turns/notes.md`). The frame has returned before the gate.
- `[exe]` **From the shot to the turn's end, or to the pig handed back.** A
  skill used goes to mode 11 until its clip has run and then to 13 until
  everything is still (0x494570); one that keeps the turn comes back to mode 6
  from there (0x494729). So does the jetpack's whole ride
  (`weapons/jetpack-let-go.md`), and a carrier's passenger on the way out
  holds mode 11 (0x47CAFE).
- `[exe]` A blow on the acting pig: `Game::EndTurn` writes mode 13 at once
  (0x467D4F, 0x494430).

The gauge filling and the targeting view of 34 and 57 to 59 ARE mode 6; the
gate asks after the gauge itself (0x491699), and the view's input is handed
over only after the gate (0x4916DA).

## What it leaves alone

- `[exe]` **Nothing waits for it and nothing else counts it.** It raises no
  hold on the turn, takes no camera and carries nobody; the counts of airships
  alive have one reader besides the constructor and destructor, and that is
  the gate (`[0x537F78]` at 0x4916B7, `[0x537F7C]` at 0x4916C0). So a strike or
  a SPECIAL OPS can be called under it, and it flies on from one turn into the
  next. It is kept apart from the strike airships (`lib/game/airships.ts`) for
  that reason.

## Where it comes in

- `[exe]` **On the edge of the ±12288 square**, a random side and a random
  place along it: one roll picks x = ±12288 with z = `rand % 12288`, or the
  other way round, and two more each negate x and z on an even roll
  (0x47068A..0x4706FB).
- `[exe]` **4608 over the map's highest ground**, `[map+0x30] + 0x1200`
  (0x4706CF) — 2560 higher than the strike airship. Taken whole, in object
  units, for the reason [weapons/air-strike.md](weapons/air-strike.md) gives
  for the strike airship's 2048.
- `[exe]` **No pig ever boards it**: the door scan offers it, and at that height
  no pig comes within the scan's 1024
  ([airship-boarding.md](airship-boarding.md)); 0x4706C5..0x4706CF.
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

## On screen

- `[exe]` **`AIRSHIP1`, the strike airship's art**: kind 5 is object 450
  out of the map's own archive at half size, drawn at the body's centre
  (`objects/vehicle-art.md`, 0x45E3A0, 0x45E443; the frame's object loop
  sends every vehicle to 0x45E110 at 0x44E476).
- `[exe]` **Turned by its heading and rolled by its bank**: the flight hands
  the hull `0x4A9660(−heading, 2·bank, 0)` (0x49CB25), `Ry(−heading) ·
  Rx(2·bank)` (`movement/turned-bodies.md`). Its +x is forward, so the second
  turn is a roll of up to 22.5°, and the side it tips down is the inside of a
  turn that only ever goes one way: it banks into its turns. The remake's
  game space is the exe's world turned over (Y-down, [space-and-scale.md](space-and-scale.md)),
  where that roll is `−2·bank`; `AmbientView.roll`.
- `[exe]` **No shadow**: the generic draw lays the round spot for a pickup
  or a projectile only, and every other type, a vehicle among them, leaves at
  0x45E26A with none (`library/shadow.md` § A pickup and a projectile).
- `[exe]` **Not on the battle map**: the object constructor registers a
  marker only for ids 20..23 (0x45DFCA, `scanner/blips.md`), and the vehicle
  constructor hands it 0x1BD + kind (0x4998C8, `objects/vehicle-art.md`).
  **No name plate**: 0x459B20 walks the pigs and nothing else
  (`library/shadow.md` § A swimming pig).
- `[exe]` **The camera is left alone**: 0x470670 seats no camera, unlike
  the strikes' 0x470430 (`objects/airship.md`). It is seen when the view
  happens to take it in, high over the map.
- `[exe]` **Its drone** is `EN_BIP` looping, started at volume 0 and pitch
  112 when its ramp reaches 0x18 and faded in to 32 a step a frame
  (0x49C8FB..0x49C950, 0x499ECA), on the same `drone` event as a strike
  airship's (`audio/battleAudio.ts`), and placed on the vehicle as that one is
  (`three/battle/soundWorld.ts`).

## The remake's own

- **Named apart from the strike airships**: the ambient ones count from −1
  down and the strikes' from 0 up, so a strike called under it is a second
  drone loop and a second drawn hull (`FIRST_NAME`).

- **The exe's `rand()` is handed in**, a whole number in
  0..0x7FFF (`exeRand`, off a `Random`), so the module draws in the exe's
  order and a spec can script each draw. In a battle it is the battle's one
  seeded stream (`lib/game/random.ts`), the gate's roll included: a battle
  replays the same from its seed, and one more roll a NORMAL MODE frame stands
  between any two others.
- **One pass an exe frame.** The engine steps at a sixtieth; the gate and the
  flight each run once per 40 ms of it ([time.md](time.md)), and the frame that
  sends one flies it too, the exe's mode machine running before its world step
  (0x47FB35, 0x47FBD4).
- **Two single frames differ.** The exe's press that puts 57, 58, 59 away, or
  any skill put away inside a vehicle or a building, leaves the arm before the
  gate on that one frame (0x491592..0x4915C9), and the remake's does not; the
  remake's door press leaves before the gate, and the exe's comes after it.
  Either is one roll in sixteen taken or missed, once.

## What hits it

- `[exe]` **Its body is solid, and it is a box of 1024 each way.** Sent with
  no cargo, the vehicle constructor leaves its body in the physics (0x499ECA),
  where the strike airship's is taken out (0x499EE1,
  `objects/airship-hits.md`); kind 5's collider is 1024 each way about the
  body (0x499D5B). So from the frame it comes in, a round is stopped in it, a
  grenade bounces off it, a pig on a jetpack runs into it and a blast's sweep
  finds it, and the box goes where the airship flies, turned and rolled as the
  hull is. `ObstacleField.add`, `ambientPose`.
- `[exe]` **One point**: kind 5's health is 128 in the stat table
  (0x4D94DC, read at 0x49991D), taken by the vehicle's TakeDamage, which
  makes a wreck of anything left under a point (0x49A2D8..0x49A2E4).
- `[exe]` **A round downs it if its gun hurts a hull**: a round stopped in its
  box hands it the row's whole damage for the gun kinds, 20 points for a
  rifle (0x43832D, `objects/vehicle-wreck.md` § A bullet); its number floats
  over it (0x49A20E). The medic dart's row is 0 and leaves it its point; a
  grenade, shell, rocket or missile does nothing by its touch, only by its
  blast.
- `[exe]` **A blast downs it if its share is a point or more**: the falloff
  from its body, cut to whole points, through `Vehicle::OnHit` (0x49C699..0x49C6B1),
  with the metal clang on every blast that reaches it, even one that takes
  nothing (0x49C744). Gas and the medicine ball do not reach it (0x49C68A).
- `[exe]` **Downed, it goes on its next update**: its flight takes that
  frame's step first (0x49ABB4), the wreck arm runs (0x49ABB9) and ends
  `[veh+0x31] = 1` (0x49AFE5), and the world step deletes it in the same pass
  (0x4A8985..0x4A899F): its box goes with it, its drone stops — the object
  base's destructor stops the handle it keeps in `[veh+0x20]`
  (0x4A7F02..0x4A7F0B, `objects/airship-drone-stop.md`) — and the gate may
  send the next one (0x49A0EA).

## Its wreck

The wreck arm, `objects/airship.md` § The wreck and
`objects/airship-crate-fall.md` in the disasm repo. `lib/game/ambientWreck.ts`
is the arm, run from `go` in `lib/game/ambientAirships.ts`;
`lib/game/wreckCrates.ts` is its crate's fall (`unit/ambientWreck.spec.ts`,
`e2e/002/ambient-airship-wreck.spec.ts`).

- `[exe]` **E_1, at 100 and pitch 90** (0x49AC56), at the hull, the sound a
  wrecked ground hull makes (`ambientWrecked`, `BATTLE_SOUNDS.wreck`).
- `[exe]` **A blast of id 0x43 for one point** (0x49ACC3): reach 0x800, force
  1500, 0x80 of damage, the kinds 5 and 6 row; the bang is E_1, id 0x43
  playing nothing of its own (`effects/system.md`).
  Then **effect 2, one streamer** (0x49ACFD; `effects/streamers.md` § A
  broken building and a wrecked hull). The blast sweeps on its own first
  update, after the world walk has deleted the hull (0x4A8985): the remake
  makes the blast (`announceBurst`), throws the streamer, rolls and makes the
  crate, and only then sweeps (`sweepBurst`), on the frame the hull goes,
  after its box is out of the collision world — the order `goUp` keeps for a
  building or a ground hull. So the streamer's draws and the crate's
  `rand() % 3` come before the sweep's spin coins.
- `[exe]` **A crate of 57, 58 or 59, when the map is not the training ground
  and fewer than five pickups are alive** (0x49AD4A..0x49AD69, the count
  `[0x51ED94]`). `rand() % 3`: 0 is 58 AIR STRIKE and 1 is 59 F-RAIN
  AIRSTRIKE, born 1024 under the hull (0x49AF9F, 0x49AEDF); 2 is 57 SPECIAL
  OPS, born at the hull's centre (0x49AE11..0x49AE2A). It holds one, and it
  is a CRATE1 like every made crate (0x464150).
- `[exe]` **It falls straight down from rest, with no parachute**: plain
  gravity, 10 a frame squared (0x4AA0EC), 1/128 of its speed off each frame
  (0x410DF3), no cap. Born in the world walk, its first step down is the next
  frame's physics (`effects/child-first-update.md`). Falling, the turn's
  after-shot wait holds (0x415428), it being on the awake list from its wake
  (0x49AFE0) to its landing (0x46640E).
- `[exe]` **It stops dead and silent at its first touch of the ground**
  (0x466407, 0x46640E): no thud, no dust, no bounce.
- `[exe]` **Where it stops is where the step's box test left it**: each
  step ends with the heightfield's box test 0x40E6D0 on its box, 192 × 192 ×
  256 (the constructor's kind-0 arm, 0x4643AF; `objects/pickup-box.md`),
  unturned; the first step a corner is at or under the ground, the box is
  lifted until its deepest corner is 1 to 2 under (0x40E875..0x40E8C2), and
  the landing slot writes no position (`objects/pickup-height.md`, "A woken
  pickup lands and stops"; `movement/collision-box.md` § Heightfield and
  box). So on flat ground its centre stands 94 to 95 over the ground, and on
  a slope it rests on its highest corner's ground, level, its downhill side
  over the ground. `lib/game/boxGround.ts` is the test, on the exe's own
  whole ground (`setDownGround`); the scenery's place and box for the crate
  are moved to that height (`Scenery.land`).
- `[exe]` **In water it splashes and sinks**: on a water tile with the water
  verdict (0x46642F), FT_WATER at 80 and a pitch of 95 + (`rand()` & 31)
  (0x46646E, 0x466482), that `rand` drawn off the battle's seeded stream at
  the landing and carried on `wreckCrateSplashed` for the ear to play, and
  effect 0x0E at the contact point (0x4664B5); it sinks 48 a frame for 25
  frames from where it stopped, holding mode 13's wait (0x4648F2), and is
  gone (0x464956).
- `[exe]` **Blasts pass it by until its first touch** (0x49AFDC). The
  remake's blasts reach no crate at all ([remains.md](remains.md)), so the
  bit has nothing to do here yet.

## Not built yet

- `[gap]` The wreck crate meeting anything but the ground: a pig or a hull it
  falls on, a building, a prop or another crate it would land on, and the
  map's lines (`objects/airship-crate-fall.md` § The landing, § Past the
  map's lines). It falls through to the ground under it.
- `[gap]` The nudge 0x4A9800 at the wake (0x4A97DF) is not read for what it
  does to the crate.
- `[gap]` The computer's own copy of the collision world
  (`lib/game/aiGround.ts`, sent `ObstacleField.changes`) is told of no box
  that no record placed, so nothing the brain asks of its boxes meets the
  airship: [#1409](https://github.com/senyaak/pigs-of-worldwar/issues/1409).
