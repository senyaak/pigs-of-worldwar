# Doors

Getting into and out of a building or a vehicle. The arms are in
`objects/getting-inside.md`: vehicle OUT 0x469BF6, vehicle IN 0x469F21, building
OUT 0x46A0F6, building IN 0x46A228. `lib/game/doorway.ts`,
`lib/game/battle/doors.ts`, `unit/doorway.spec.ts`.

- `[exe]` **Which one a pig may get into is the door scan**, `objects/door-scan.md`:
  the building scan 0x46C8F0 and the vehicle scan 0x46C680, one routine over two
  lists. A mount is a candidate when it is nearer than 1024 centre to centre, height
  included (0x46C90B, 0x44E850), not full (0x46CA50), and either less than 256 from
  the pig on both flat axes (0x46CA7F, 0x46CAA8) or within 45° of the way the pig
  faces (0x46CB09). The nearest candidate wins (0x46CB10). The 256 is positions on
  positions; the scan never reads a box. `lib/game/doorScan.ts`, `indoors.reachable`,
  `unit/doorScan.spec.ts`.
- `[exe]` **A building or vehicle the other side is in is refused**, however much
  room it has: 0x43F910 answers the side of the first pig in it, or nothing when it is
  empty, and the scan skips it when that is not the scanning pig's own (0x46CA6B; the
  vehicle's at 0x46C80C). An empty one, or a friend's with room, is taken.
- `[exe]` **Each pig keeps its own two answers**, `[pig+0x314]` the building and
  `[pig+0x310]` the vehicle, for its two door skills, 61 and 60. The scans run
  only when the pig's place made whole has changed, or on foot its facing
  (0x46D906..0x46D965, 0x46AF86). Otherwise both answers are kept, so a seated
  pig keeps the scan it made getting in. With both found, the building is kept
  only when strictly nearer (0x46DB45..0x46DB55), so a pig in its own building
  with room never has a vehicle named. A broken vehicle clears every answer
  naming it (0x49A1A0..0x49A1A8). The vehicle scan skips kind 6 first
  (0x46C742). `doorScan` in `lib/game/indoors.ts`, run for every pig every frame
  (`lib/game/battle.ts`) and read by the computer's door
  (`askDoor` in `lib/game/battle/doors.ts`; `objects/building-to-vehicle.md`).
- `[gap]` The player's ACTION at a door still runs ONE scan over buildings and vehicles
  together, the nearest of either (`indoors.reachable`), and does not skip kind 6.
  An airship in the air is one of its vehicles
  ([airship-boarding.md](airship-boarding.md)).
  The height in the distance is the remake's own: the body's origin against the
  mount's position.
- `[exe]` **A mount keeps its occupant list**, `[+0x80]`, apart from the pig's own
  `[pig+0x170]`. A pig that goes from a building into a vehicle through 60 stays
  on the building's list, an exe defect ([exe-fixes.md](exe-fixes.md)). The
  computer's 60 from a building runs the vehicle IN arm with no test
  (0x469BF6 → 0x469F21), unseen: the pig is not drawn
  (`objects/building-to-vehicle.md`). `goIn` in `lib/game/indoors.ts`.
- `[exe]` A building's seat 0x4400B0 seats every pig on its list that is in a
  building, with no test of which one (0x4400CE), every frame (0x43FE43). So a
  pig left on one building's list and sitting in another is seated by both,
  and the world step runs them in the object list's order, which for buildings
  is the POG's record order (0x4A895A; `objects/load-order.md`). The pig ends
  every frame at the place and facing of whichever of the two the map lists
  later (`objects/building-to-vehicle.md` § A pig listed in two buildings).
  `seatOf` in `lib/game/indoors.ts`.
- `[exe]` **A mount's position is its body's**: the door IN steps to the object's
  position vector `[[obj+0x18]+4]` (vehicle 0x46A031), OUT stands the pig at the
  hull's height `[body+8]` (0x469C7B), and the start-inside scan reads the same
  vector (0x47D652; `objects/getting-inside.md`). A set-down hull's body is 96 over
  its box's bottom (`objects/vehicle-collision.md`, 0x49E720), not the box's middle;
  a building's is its box's middle. `mountCentre` in `lib/game/mountCentre.ts`, used
  by the door, the scan and the start; spec `unit/hullCollider.spec.ts`, R2.
- `[exe]` **The doors make no sound of their own; clip 7's rows do**
  (`anim/moment-sounds.md` § Going in and coming out): the four arms reach no
  play site. Going in, at frames 4, 13, 24 and 44 of the 54: event 16, 88
  `P_SNORT2` at volume 40..55 and pitch 90..121 (0x473999 → 0x473DEB..0x473E49);
  event 22, the heave — 61 `P_EXERT` at the same and 50 on the fatigue (0x473C0A,
  0x473C0F); event 43, half the time one of `P_FART1..3` at 50..65, pitch
  100..115 (0x474432); and event 3, the scuff, foot 0 at 45. Events 16 and 22
  each breathe a puff at the snout first on a cold map (the emitter
  0x4754F0(0, 0, 5)). Coming out, the arm writes the cursor straight to 1950
  (0x46A1F9..0x46A20B, the vehicle's 0x469EF8..0x469F05) and the pump fires one
  row a frame (0x473467..0x473498), so the snort, the effort and the coin flip
  come on the first three frames out, and the scuff when the cursor reaches
  3300, eighteen frames on. A pig going in from the air has its cursor jumped
  the same way (0x46A238..0x46A25C) and sounds the same as one coming out; so
  does the passenger the remake's EJECT PIG puts out on clip 7 from 1950
  (`lib/game/ejectPig.ts`). `lib/game/doorRows.ts`
  (the `clipNoise` of `snort`, `exerted`, `strained`), the scuff `FOOTFALLS[7]` in
  `lib/game/footsteps.ts`; the cues `exert`, `fart1..3` in
  `audio/battle.ts`, the snort's in `audio/clipNoiseSounds.ts`. Specs `unit/doorRows.spec.ts`, `unit/momentSounds.spec.ts`,
  `e2e/002/audio.spec.ts`.
- `[exe]` **Event 43's fart lets a green puff go off the rump**, on the same
  half of the coin, before the sound (0x4754F0(4, 0, 6) at 0x474451, effect
  0x24; `effects/coloured-puffs.md` § Who makes them): for the doorway and the
  disguise's clip 81 alike, and none from a hidden pig. The coin is the
  battle's stream's. `lib/game/fart.ts`; what the puff looks like is
  [weapons/gas.md](weapons/gas.md) § 25 MADNESS. Specs `unit/doorRows.spec.ts`,
  `unit/colouredPuffs.spec.ts`.
- `[exe]` **The glide runs between clip 7's events 68 and 69**, phases 1950 and
  3300 (0x4734B0; the test at 0x46E148). The same for all four arms.
- `[exe]` **Each step is a seventeenth of the way, and eighteen of them land.** The
  cursor moves 76 a frame (the library's 75 for clip 7, plus one at 0x440E6D), the
  divisor is 1350 over 76 truncated (0x46A2DA), and the window includes both ends
  (0x46E157, 0x46E166). So a pig finishes a seventeenth past what the arm aimed it
  at.
- `[exe]` **IN is one behaviour for both classes**: all three axes to the object's
  own transform (building 0x46A338, 0x46A392, 0x46A3EA; vehicle 0x46A031, 0x46A08B,
  0x46A0E3), after the crouch. A pig falling or flying skips the crouch (0x46A24A,
  0x469F43).
- `[exe]` **A pig going in stays where the glide ended for the rest of the clip**:
  its body is out of the physics from the press (0x46A3F4, 0x46A0ED), so nothing
  drops it to the ground before the clip's end seats it. **One coming out hangs where
  its glide ended just so**, over the roof or the ground, until the clip's end gives its
  body back (0x47CB2E..0x47CB34). `glideOn` in `lib/game/battle/doorClip.ts`.
- `[exe]` **OUT has no crouch at all**: both arms put the clip's cursor on event 68
  (0x46A200, 0x469EFF), so the pig moves on the first frame and the clip plays only
  from there.
- `[exe]` **OUT of a building is straight up**: the horizontal steps are written as
  zero (0x46A150, 0x46A15E). `[play]` "должен прыгать в центр строения и выпрыгивать
  из центра строения наверх."
- `[exe]` **OUT of a vehicle is 1024 units off its side** (0x469C9B, 0x469C8C through
  0x44E620), held inside ±0x2FF6 when it would pass ±0x3000 (0x469CF9..0x469E31). The
  arm's angle is `−0x400` less the hull's matrix yaw (0x469C87), which for a hull
  stored at yaw F is F itself (0x499C76): the pig goes along `(cos F, sin F)`, square
  to the hull's own turned axis. No shipped vehicle is stored at yaw zero
  (`[measured]`, `objects/vehicle-yaws.py`): out of BAY's AMLAUNCH that is (−100,
  −1019) off its centre, all but straight along −z, and every other vehicle's is in
  the table of `objects/vehicle-yaws.md`. `exitSpot` in `lib/game/doorway.ts`;
  `unit/doorway.spec.ts` § coming OUT of a VEHICLE. At the clip's end a pig within
  0x20 of the ground, or under it, is stood on it (0x47C94D..0x47C9C1).
- `[exe]` **How high is the same question for both**: `0x479690` at the spot being
  gone to (0x46A1CF, 0x469EC3), the ground there raised 128 at a time until the
  pig's body is clear of every object.
- `[exe]` **The pig comes out facing off the mount's own angle**, a quarter on from it
  (0x46A123, 0x469C23): the record's yaw as the pig's own angle for a building
  (0x43F3A3), and the yaw negated for a vehicle (0x499C76), so a pig out of a vehicle
  stored at yaw F faces `(cos F, −sin F)`, the way he was carried mirrored across the
  x axis: out of BAY's AMLAUNCH (−100, 1019), back across the hull
  (`objects/vehicle-yaws.md` § What the player sees). `exitHeading` in
  `lib/game/doorway.ts`.
- `[exe]` **Going in or out is settled when the clip ends**: 60 and 61 go from the
  end of the sequence (0x46E3E9, 0x473600) to the toggles in the fire table (0x47C8A6,
  0x47CB13). That is where a pig going in stops being drawn (`objects/inside-not-drawn.md`,
  0x47CAB0, 0x47CB64).
- `[exe]` **Stood on a wall tile, a pig is thrown off it on the next frame**: inside the
  same test that stands him on the ground, the vehicle's toggle asks whether the spot
  is wall (0x47CA0E) and sets the wedge count to 26 (0x47CA1E), one past the 25 the
  pig update throws at (0x46D8A9). So he gets at once the hop off a wall that a pig
  walking in gets after 25 frames ([walls-and-slopes.md](walls-and-slopes.md)). A pig
  left higher than 0x20 over the ground is not asked, and a building's toggle has no
  such test.
  `wedgeOnLeaving` in `lib/game/doorway.ts`.
- `[exe]` **Some pigs open the level inside**, `objects/getting-inside.md` § Some
  pigs start inside. A spawn marker's field 28 bit 5 (0x4A5D0F) becomes the pig's
  `[+0x3C0]`, and the loader's tail (0x4A6842) calls 0x47D4E0, which puts each such
  pig in the nearest mount nearer than 4096 (0x47D584), the buildings asked before
  the vehicles and only a strictly nearer one replacing the best (0x47D633,
  0x47D702), measured as the door scan measures (0x44E850). No capacity test, no
  side test, no clip and no glide: the pig is simply in from the first frame, not
  drawn, at the mount's position. Nothing in range and it stays on its marker
  (0x47D767). `lib/game/startInside.ts`, `indoors.seat`, `unit/startInside.spec.ts`.
- `[measured]` **Twenty pigs on eight campaign maps start inside**, every one in a
  building of its own and none in a vehicle (`objects/start-inside.py` over all 61
  POGs): BRIDGE's four commandos in the M_TENT1s, gunners in the PILLBOXes of FJORDS
  and FINAL and the BIG_GUNs of GUNS and KEEP, KEEP's hero in its SHELTER, SNAKE's
  pyrotechnic and TWIN's two grunts in PILLBOXes, and the player's own pig on two
  maps, in an M_TENT2 on GUNS and a SHELTER on LIBERATE — whichever of the squad is
  put on that marker. `e2e/002/start-inside.spec.ts`.
- `[exe]` **A pig that starts inside is never disguised at the start and never
  drops in.** The machine's load-time disguise (0x47D790) skips a pig with
  `[+0x3C0]` set (0x47D7AB), which keeps BRIDGE's commandos and KEEP's hero, who
  carry HIDE, out of it (`lib/game/hide.ts`, `startsHidden`). No marker with the
  bit carries the parachute bit (`start-inside.py`), so the `[play]` rule that drops
  a whole battle when one marker flags it (`lib/game/muster.ts`) leaves these pigs
  on their markers.
- `[exe]` Not built, because the remake has none of them: in the exe the player's
  markers lose the bit in a game of two or more players (0x4A644C), on a `GEN` map
  (0x4A6322) and in DEMO MODE (0x4A5D5A); the machine's keep it in all three.
- `[exe]` **A pig inside faces the way its mount points**, `objects/getting-inside.md`
  § The angle a pig sits at. The clip's end gives it the mount's matrix yaw (building
  0x47CB98, vehicle 0x47CAE4), but the mount's own update seats every pig inside at
  that yaw negated, every frame: a building's 0x4400B0 (0x4401AB) and a ground
  vehicle's 0x49A490 (0x49A659), the driver and the passengers alike. So the clip's
  angle lasts until the mount's next update, at most a frame in which the pig is
  not drawn, and what stays is the bearing the mount's round leaves along. A gun or
  a hull turned with a pig in it turns the pig with it. `seatHeading` in
  `lib/game/doorway.ts`, set by `indoors` on the way in and on every move of the
  mount; `unit/doorway.spec.ts` § sitting INSIDE.
- `[exe]` **A vehicle stands at its yaw negated**, `objects/getting-inside.md` § What
  `yaw` is differs by class: its constructor turns the record's field 5 into
  `−0x400 − F` (0x499C76), where a building's turns it into `F − 0x400` (0x43F3A3).
  Its art, its box and its hull all take that turn: `recordTurn` in
  `lib/game/recordTurn.ts`, which `boxOf` and `three/props.ts` both go through;
  `unit/recordTurn.spec.ts` on SNAKE's CARRY 20, stored at 2736.
- `[exe]` Five simplifications of what is known: the steps are not truncated to whole
  units, the exit's angle is the hull's own where the exe reads it back out of the
  hull's matrix, one 4096th off on six shipped vehicles (`objects/vehicle-yaws.md`,
  0x44EA30, about 1.5 units at the spot), a pig coming out starts from the mount's exact position rather than the
  seventeenth past it the glide in left it at, the glide moves the pig's soles
  where the exe moves its body's origin, and the wall-tile exit's "something changed"
  flag (0x47CA17, the one every wedged frame raises, 0x46FE83) is not raised: the
  remake's waits do not count a wedged frame, and see the hop from the frame after.

- `[exe]` **What the game does while the clip runs, and after a way out**, is the
  turn's: [turns.md](turns.md) § A door takes the pig out of the player's hands.

## A door clip cut short

`objects/climb-hit.md` (the arm 0x467BAA), `objects/climb-thrown.md` (0x47D800
during a climb in). `lib/game/battle/doorCut.ts`; spec `unit/climbHit.spec.ts`.

- `[exe]` **Going in, the pig is on the mount's list from the press**, not from
  the clip's end: the IN arm adds it (building 0x46A2BB → 0x46A2C1, vehicle
  0x469FB4 → 0x469FBA), and the toggle's IN half at the clip's end only seats
  it, adding nothing (0x47CB5B..0x47CB9B, vehicle 0x47CAB0). Going out the OUT
  arm takes it off at the press. `list` and `settle` in `lib/game/indoors.ts`,
  `climbInto` in `lib/game/battle/doors.ts`.
- `[exe]` **A pig climbing in is out of every blast**: the IN arm raises its
  body's bit 0 as its last write (building 0x46A3F4, vehicle 0x46A0ED), and the
  blast's sweep skips such a body (0x406A3F, 0x416867). A blast that goes off
  during the climb does nothing to it, and the climb goes on. `climbingIn`,
  read by the wrecks' `inside` in `lib/game/engine.ts`.
- `[exe]` **A blast's hurt reaches the pig a step late**: the sweep queues the
  contact (0x40A296), and the next step's pump delivers it after that step's
  game logic (0x4A8955). So a door pressed in the one exe step (40 ms) right
  after a blast swept the acting pig starts the climb, and the hurt arrives
  in the climb. Pressed later, the blast has ended the turn and the press is
  not taken. `doorAfterBlow`, the `swept` mark on `damaged`
  (`lib/game/events.ts`, `lib/game/blast.ts`).
- `[exe]` **A hurt during a door clip cuts it**: `Pig::TakeDamage`'s arm
  0x467BAA..0x467BD1, for any hurt above 0 while the pig holds 60 or 61 in its
  climb, puts the skill away and throws the pig into the flying state with
  clip 0x26 (the tumble) and no velocity (0x470C70, 0x470CF5). It drops where
  it stood, lands at once, gets up outside, and the blow ends its turn
  (0x467C56). The push the blast gave was stilled by the IN arm (0x46A264).
  `cutDoorClip`.
- `[exe]` **Cut going in, the pig stays on the mount's list, on foot**: nothing
  removes it (the removers 0x43F880 and 0x49A3D0 are not called), an exe
  defect ([exe-fixes.md](exe-fixes.md)). The list's readers all count it: the
  door scan's full test (building 0x46CA50, vehicle 0x46C7ED..0x46C802), so a
  BIG_GUN, a TENT_S, a tank or a boat stays full for good, that pig included,
  and every other mount has one place fewer; the holder's side (0x43F910,
  0x46CA4B..0x46CA6B, vehicle 0x46C808..0x46C816), so while it heads the list
  the other side is refused; the building's finish, which puts it out wherever
  it stands, dead or alive (0x43F68F → 0x46A5B0; [buildings.md](buildings.md)
  § A building breaks); and the name plate, drawn only for the
  list's head (0x459BC9..0x459C0D), so the pigs seated in a carrier it heads
  show none. A carrier's EJECT that picks it sends it climbing in
  ([vehicles/magazine-and-eject.md](vehicles/magazine-and-eject.md)).
- `[exe]` **Cut going out, the pig leaves cleanly**: the OUT arm has already
  taken it off the list.
- `[exe]` **Another pig's plain fall throws a climber out of its climb in**, whoever
  climbs, a chum a carrier picked up and EJECT's phantom too: `Pig::Land` (0x470B20)
  looks for pigs on nothing ([turns.md](turns.md)), and a pig climbing in, its body out
  of the physics, is one (0x47D800), thrown into the same flying state (0x47D9E6).
  Unhurt, it drops straight down, lands, gets up (clip 10), and the climb goes on to the toggle's IN half: it is inside all
  the same, listed once, and its turn goes on (`objects/climb-thrown.md`
  § The turn). Hurt while it drops, it is the arm above instead. Its own
  landing does not throw it. `throwDown` in `lib/game/battle/dropAndShove.ts`,
  `throwClimb` in `lib/game/ejectPig.ts`; `unit/climbHit.spec.ts`,
  `unit/dropAndShove.spec.ts`.
- `[exe]` **A pig the door's clip carries over a mine does not tread on it**: the tread's
  arm (0x46BFD9) is in the update of a pig that was asked to move (`[pig+0x318]`,
  0x46D550..0x46D55C, 0x46D728..0x46D734). `lib/game/battle/driving.ts`.
- `[exe]` **The door clip runs on through a blow's aftermath**: the exe's door
  sequence is the pig's own update (0x46E704, 0x473600), not stopped by what a
  blast does elsewhere. The remake's aftermath beat would otherwise hold the
  climb and its wait forever. `doorThroughBlow` in `lib/game/battle/doors.ts`.
- `[exe]` **A crate the carrier is thrown into is the acting pig's** from the first
  frame of its climb in, and while a phantom keeps it on the list
  ([vehicles/hull-and-crates.md](vehicles/hull-and-crates.md)).
- `[exe]` **…nor does a hull, a turning building, a loose piece, a thrown pig, one
  walking home, a gun's round, a fire-rain droplet or a gas cloud
  ([weapons/gas.md](weapons/gas.md)) meet a climber**, by the same bit (0x406A3F): the acting pig at
  a door, a chum a carrier picked up and EJECT's phantom alike. So the carrier a
  chum climbs into settles onto its ground through him. `outOfPhysics` in
  `lib/game/battle/bodies.ts`; `unit/climbingBody.spec.ts`,
  `unit/plantedChargeModes.spec.ts`.
- `[gap]` A lob, a guided or a homing missile, a jetpack's pack and what comes
  down under a canopy still meet a climber
  ([#1498](https://github.com/senyaak/pigs-of-worldwar/issues/1498)).
- `[gap]` A pig climbing out stays in the remake's sweeps, a blast's and a gas
  cloud's among them. In the exe the OUT arm leaves bit 0 up (vehicle 0x469EEF,
  `objects/ai-vehicle-out.md`; building 0x46A1F5) and the clip's end takes it
  down (0x47C8D3, 0x47CB31)
  ([#1499](https://github.com/senyaak/pigs-of-worldwar/issues/1499)).
- `[gap]` The computer's door request after a blast and the blasts of a
  turn-keeping shot are not read (`objects/climb-hit.md` § Open).
