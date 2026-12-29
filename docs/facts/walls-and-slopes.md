# Walls and slopes

- `[exe]` **The ground never refuses a step, a wall tile's included.** Wall
  geometry is not in the exe's collision world: a wall is a face of the landscape
  (`movement/sweep.md`, 0x406bb0), and a step that meets the landscape alone is the
  walk: the pig is put on the ground at the spot its step reaches, however high
  (0x46B3E3..0x46B52C, `movement/walls.md` § A wall is a material, not a wall).
  Only the edge of the world and an object refuse a step, and the step-up of 128
  (`WALL_CLIMB`) and the sidestep answer an object alone (0x478E78,
  `movement/step.md`); to them too a wall tile beside the object is clear ground
  (0x479222..0x479239). `lib/game/locomotion.ts`, pinned in
  `unit/locomotion.spec.ts` (R1 and R3 #685) and on CAMP's own cliff in
  `e2e/002/wedge.spec.ts`.

- `[exe]` **Nobody climbs a wall all the same.** The step in is a whole one, 52 for
  a grunt; from there the wall slot crawls at 4 a frame in the Scramble, and the
  wedge count throws the pig out downhill on its 26th frame, 100 further up
  (0x46ABFD..0x46ACF3, 0x46D8A9; the count and the slot are below). What is left
  of a wall that is under those 100 is climbed over: a corner of a tile, or the
  last of a face a pig was dropped on. The wall's material, friction 0.01 and
  restitution 0.99, shows nothing on a walking pig, whose probe queues no contact
  (0x478C12..0x478C24); it is a thrown pig's, below.

- `[exe]` **What meets an object, or another pig, is the pig's box: 160 × 320 ×
  160 from its feet up, along the world's axes whichever way it looks.** So it
  stops with 80 to a face square to the world, with its corner, 113 out, on one
  at 45 degrees, and at two pigs' 160 from another. It is the one box a pig has,
  whatever meets it: a round, a blast, a vehicle, a crate, the shadow's size.
  `movement/collision-box.md` § A pig's box, § Where the box stands, § A pig's
  box is not turned (0x466F19, 0x479860, 0x4065FA). `lib/game/pigBox.ts`, spec
  `unit/pigBox.spec.ts`.
- `[exe]` **A placed prop's, a building's and a vehicle's box stands turned
  about the vertical by its record's field 5; a pig's never turns.** A prop's
  constructor writes its body's 3×3 as Ry((field 5 − 0x400) & 0xFFF) of 4096 a
  turn (0x48D54C), a building's the same (0x43F3B8), and a vehicle hull's as
  Ry((−0x400 − field 5) & 0xFFF) (0x499C90); the box's own x then lies along
  (cos a, 0, −sin a). So a fence stored at 0x400 runs along the world's x, and
  at 0x800 along its z. A pig's body keeps the identity 3×3 from birth to its
  end: whichever way it faces, walking, thrown or landing, the box anything
  meets lies along the world's axes, against a turned post as against a square
  one. `movement/turned-bodies.md` § A placed prop, § The other classes, § A
  pig: never. `lib/game/recordTurn.ts` (through `boxOf` in
  `lib/game/obstacles.ts`) and `lib/game/pigBox.ts`, spec
  `unit/turnedBoxes.spec.ts` (#791).
- `[exe]` **A map's pickup is born turned by field 5 as it is, no quarter taken
  off**, and a crate or a drum on the ground from the start lies so, its model and its box alike: the two skill crates, the health crate, the
  drums and the promotion point, whether or not they hold anything. The loader
  hands the constructor the field (0x4A5BD5, 0x4A5BF0), which writes the 3×3 as
  Ry(field 5 & 0xFFF) (0x46443A..0x46444D). So a skill crate stored at 0 lies with
  its 256 along the world's z and its 192 along x.
  `movement/turned-bodies.md` § The other classes, `skills/crate-makers.md` § How a
  crate is turned at birth. `lib/game/recordTurn.ts`, spec `unit/pickupTurn.spec.ts`
  (#1670). One the battle makes: [thrown-crate.md](thrown-crate.md).
- `[gap]` A pickup its record holds back by field 12 (244 of the 627 on the shipped
  maps; the training ground alone, CAMP with five of them, holds none back,
  0x4A5BA0..0x4A5BB5; [counted-crates.md](counted-crates.md)) does not come to lie at
  field 5 in the exe: it comes down turning on from it, 0x40 a frame (0x464C16), and
  lies as it was turned at its first touch. Here it comes down at field 5: #1690.
  `movement/turned-bodies.md` § The other classes.
- `[gap]` A promotion point never lies still at that turn in the exe. One that
  stands on the ground from the start spins from its first update by a count of its
  own that starts at 0, less a quarter, whatever its record says (0x46456C,
  0x464EBC..0x464EEC). One held back (EMPLACE's 29 and 30, BAY's 32) comes down
  turning as any such pickup does, and goes over to the count, with a jump, after its
  first touch (0x466318, 0x4665D6). Here every one stands still: #1654.
  `movement/turned-bodies.md` § The other classes.
- `[exe]` **A pig held against a free-standing object goes ROUND it, however
  small.** A step that hits an object gets the step-up and then the sidestep,
  and nothing else: `Pig::TryMove`, dispatch 0x478e78, sidestep
  0x4790d9..0x47956c (`movement/step.md`). Nothing on that path reads the
  object's record type, its size, its
  health or whether it stands alone; the one question put to what a probe hit
  is whether it is the landscape. So a pig walked into a training dummy
  scrapes to its corner and walks on, exactly as it does along a pillbox, and
  there is no wall-only rule that would stop it at a small box. The wedge
  counter has no part in it: it runs only while the pig stands on a tile that
  is not walkable, so a box cannot start it. Pinned in
  `unit/obstacles.spec.ts`, where a pig
  rounds the end of a box 256 thick and carries on. `[play]` saw the same
  thing in the remake and called it right: "это потому что постепенно сдвиг в
  бок идёт и обход цели — не проход насквозь." That corrects "passes through"
  to "goes round"; it does not say the original stops.
- `[exe]` **It looks a whole request ahead, 64, and with that spot clear takes the step
  whatever stands where it ends**, its feet on the ground there, also inside something
  low. The step up, the sides and the refusal are asked only when that spot is met or the
  feet are up, and then of the place where the whole step ends, 52 on for a grunt
  (0x46AB36..0x46AC1B, 0x46B3E3..0x46B52C, 0x478E73; `movement/pig-ground-step.md` § In
  the walk, `movement/step.md`). So a pig brushes through a thin corner, a tree's or a
  sign's mostly, and stops 0 to 52 short of what it cannot pass. The look meets no body
  the sweep leaves out: one in a mount or climbing in, a hidden one, a dying one
  (0x406A3F, `movement/sweep.md`). `beginStride` in `lib/game/locomotion.ts`, spec
  `unit/walkLook.spec.ts` (#1801).
- `[exe]` **All of that is settled once a frame of 40 ms**, and here too: the engine
  steps a sixtieth, and asking at the end of each such step, 22 on, sent the pig other
  ways than the exe's. The frame's step is settled whole and then walked in pieces, on
  the facing it was settled on (`lib/game/stride.ts`). `[measured]` 25706 walks of 4 s at
  every solid object of the 61 maps, against the same rules run in whole frames: of the
  18145 that neither fall nor come to the world's limit, 18140 end within 1 of where whole
  frames end; asked every sixtieth it was about 2200. In a tall object's box at one of the
  instants both share: 8.5 walks of 100, 8.5 in whole frames, 4.4 asked every sixtieth.
  Left standing for good with the spot 64 ahead clear: none, where it was 30.
- `[gap]` A walk off an object's edge is still found at the end of an engine's step, up to
  a frame before the exe's, and there 113 of those 25706 walks part from the whole frames:
  one falls where the other does not.
- `[exe]` **At the map's limit it slides on along the line.** The acting pig's step is
  cut to ±12288 on x and on z, each by itself, so a pig that walks over the line at a
  slant goes up to it and on beside it with the part of its step that runs along it. The
  step is refused only with neither axis left: straight at the line, or in a corner of it,
  where the pig runs on the spot (0x46B461..0x46B494, 0x478D40..0x478DD2, 0x46B76E,
  0x46C35C; `terrain/boundary.md` § What stops a pig at the limit). What the cut leaves
  goes by the rules here: the spot 64 ahead is asked about uncut, past the line too, and
  the step up, the sides and the refusal are asked of the cut spot. A pig stopped there
  keeps its height, or with the spot ahead clear has its feet put on the ground
  (0x46B499..0x46B52C): it is never lifted onto a low thing it stands in. A pig on its way
  home, and any but the acting one, is not held ([map-limit.md](map-limit.md)). `step` in
  `lib/game/movement.ts`, spec `unit/limitSlide.spec.ts` (#1800).
- `[exe]` **It goes to its left first, and keeps to the side it took.** Both sides
  are probed from where it stands, at the height it has, twice the step out,
  square to the way it faces, walking backwards too (0x47911A..0x47912C). With no
  side remembered it takes the left if that is clear, else the right; with one
  remembered, that side or none (0x479383..0x4793A8). When the kept side closes
  and the other is clear it stands pushing for 26 tries, about a second, and goes
  the other way on the next (0x4794F8..0x47950C); with both blocked it stands for as
  long as it pushes. A plain step, a step up or down, a fall and the world's limit
  forget the side (0x46B535, 0x479649, 0x47967A, 0x478DCB); standing about and the
  turn's end do not. The left is a quarter more in the exe's angle, which its left
  key raises (0x492C46, 0x46AFA8): a pig facing +z goes to −x. For the acting pig in
  its turn a side whose probe is past ±12288 is blocked (0x4791A9, 0x4792EC).
  `movement/sidestep.md`; `lib/game/sidestep.ts`, spec `unit/sidestep.spec.ts`
  (#941).
- `[exe]` **The slide is 8 a frame, sideways only**, each axis cut to a whole number
  (0x4793F4, 0x44E620): 8 along an axis, 5 and 5 on a diagonal. The product is rounded
  to 24 bits before the cut, the precision the battle's x87 stands at (0x4820A0,
  `library/device-teardown.md`), which is `alongInSingle` in `lib/game/sidestep.ts`.
  The other rules that cut such a product still reckon it in double, one short along
  three of the axes (#1790). The spot is
  not probed and not held at the edge of the world (0x4794C4, 0x4794D1).
- `[exe]` **So a pig slides into a corner and through it.** Only the spot twice the step
  out is asked about, 104 for a grunt, and past that corner it is clear; the pig then
  goes 8 at a time through what lies between. It is seen where a face stands at a slant
  to the way the pig faces: at a tree's, a sign's or a wall end's corner it goes in by its
  side and comes out behind, mostly within 90 of slide, along a wall's end in some hundreds.
- `[exe]` **A sliding pig keeps the height it had** (0x4793BC..0x4794E1), so beside a
  wall on a slope it hovers over ground that falls away and sinks into ground that
  rises, and stays so when it stops, turns or its turn ends. Its next plain step puts
  it on the ground (0x46B52C, 0x478EF1); 32 or more over it, that step is a fall
  (0x479B30, 0x47956F), and so is the end of the turn
  ([turns.md](turns.md), 0x47D9CD).
- `[exe]` **At the water the height kept is the feet's on the bed**, where a swimmer
  stands as a walker does (0x479860, 0x46B511; `water/notes.md` § The height a pig
  swims at), and the step up and both sides are probed from it (0x478F6C, 0x47913A,
  0x47927E): a swimmer gets onto a top less than 128 over the bed. A pig left 32 or
  more over a wet tile does not swim, for the swim asks for the feet down first
  (0x46AD7A, 0x46C39B): it runs at its full step. The remake's own sink
  (`SWIM_SINK`) is put on only while the pig is in the water, and is no part of the
  height it carries across the edge (`Kept.foot`, `lib/game/sidestep.ts`; the sink
  itself is #793).
- `[exe]` **One frame in 256 a pig that walks into an object stands.** Each pig
  counts its updates in a byte, walking or not (0x46CBED), and a try at the step up
  puts it to 0 (0x478F81). An object met with the byte come round to 0 stops the pig
  for that frame, with neither step up nor slide (0x478F02..0x478F4F), the side kept.
  A pig that goes on pushing tries every frame and never stands for it, and a pig new
  on the field has 1 there before its first step.
- `[exe]` **A top exactly 128 over the feet is gone round, not stepped onto.** The step
  up's first probe has its bottom at 128 (0x478F6C), and in the exe two boxes that only
  touch are met: an edge that ends on the other's face counts
  (0x4010F0..0x401114, 0x401227..0x401291; `movement/box-box.md`). 127 is stepped onto. A
  top narrower than the pig is a hit too, by its own upright edges (0x4BC020..0x4BC03C).
  With the pig's whole footprint over a wider top the exe has none and steps up; here
  that is a wall like the rest, for no walk or slide gets there: a step is shorter than
  the pig's box, so its outline is across the top's first.
  `tooTall` in `lib/game/obstacles.ts`, spec `unit/sidestep.spec.ts`.
- `[gap]` The exe's pig stands on whole numbers, x and z cut before the slide is added
  (0x4794C4); this one's position keeps its fractions, on the slide as in the walk
  (#1791).
- `[gap]` The exe's step up tries heights 32 apart and leaves the pig on the last clear
  one, up to 32 over the top it stepped onto (0x478F9A..0x47904A, `movement/step.md`);
  this one's pig stands on the top itself (#1795).

- `[exe]` **A dead pig is in a walker's way only until its dying starts.** The
  walk's sweep takes its candidates off the map's grid and drops every body
  with bit 0 of `[body+0x44]` (`movement/sweep.md` § The candidates,
  0x406A3C..0x406A42). A death raises that bit on the way into the dying clip,
  state 7 (`damage/dying-body.md`, 0x46F6EF..0x46F6F9), and again on the way
  off the map, state 8 (`damage/remains.md`, 0x4682D5). So a corpse still
  lying (state 6, the one a lost turn left: [remains.md](remains.md)) is gone
  round like a living pig, and once its dying is on or over a
  pig walks straight across where it lay. The same
  holds for the way out of a door and a carrier's eject. `outByDeath`
  (`lib/game/battle/bodies.ts`) in `lib/game/battle/driving.ts`,
  `lib/game/battle/doors.ts` and `lib/game/battle/core.ts`; spec
  `e2e/002/dead-pig-walk.spec.ts`, on ESTU. While the clip plays nobody walks
  (the battle watches the dying pig), so the spec walks across a finished
  death. The BOOTS a land death leaves are a prop with a box of their own in
  the exe (`damage/remains.md` § The boots' body); this engine keeps them as a
  breakable without a box, which no walker meets ([remains.md](remains.md)).

- `[exe]` **Landing on blocked ground answers to the full arrival speed.**
  Under 50 exe units a frame the pig is thrown out on the landing frame; at 50 or
  over it bounces off the wall material, 0.01 / 0.99 times its own pair, keeps
  almost all its speed along the slope and is thrown out once drag has it under;
  every touch of a wall tile leaves it more slippery and livelier, toward 0.15 /
  0.85 (`movement/pig-contact.md`, 0x477313..0x477350; [movement.md](movement.md)). `movement/landing.md`, 0x471045. The remake's
  own second test on the normal part of the arrival is gone; CAMP's tile 43,17
  still ends, at any entry speed (`e2e/002/wedge.spec.ts`). The eject is the
  landscape's contact alone (0x470fee): a roof over a blocked tile is landed on
  like any other. And it is a FLYING pig's alone: a plain fall or jump lands
  through `Pig::Land` (0x470910), which asks no `IsBlocked`, so it rests on the
  wall tile and the wedge counter throws it out 25 frames later
  (`movement/landing.md` § A plain landing is another routine; pinned in
  `unit/landing.spec.ts` and `e2e/002/wedge.spec.ts`).

- `[exe]` **A landing eject also takes the bounce arm: a small kick and clip
  39.** The eject does not leave the impact handler, and under 50 on blocked
  ground every way down its ladder ends in the bounce arm (0x4711d8, 0x471231 →
  0x471247). So the kick, `((arrival >> 3) · restitution) >> 12` exe units a
  frame and so at most 6, is added to the eject's launch (0x471305), none at or
  under a restitution of 0xCC; and clip 39 "Bouncing on B-Hind" replaces the
  eject's 38 (0x471320) and loops for the rest of the flight
  (`movement/flight-clip.md`), as it does after any bounce. A pig landing on a
  wall tile is thrown out with a little extra lift. Only a FLYING pig's: a plain
  fall lands through `Pig::Land`. Like any kick off a wall tile it leans up to
  15/4096 of a turn on a bearing of its own ([movement.md](movement.md)).
  `movement/landing.md` § Blocked ground never settles. `fly` in
  `lib/game/locomotion.ts`; pinned in `unit/landing.spec.ts`.

- `[exe]` **Wedged past 250 frames, a pig is CRUSHED.** `movement/walls.md`, §
  Wedged in a wall. The wedge count runs only while the pig's own point is in a
  wall AND its feet are down — within 0x20 of its resting height (0x479b30,
  tested at 0x46fe0b) — and is zeroed otherwise (0x46ff52, 0x470149). The pig
  update reads it in this order (0x46d79e): past 250 (0x46d7a4) the pig dies —
  `Game::EndTurn` first if it is the acting pig (0x46d7bb), sound 12 `E_1` at
  100/100 (0x46d857), the scoreboard with no attacker (0x46d85f) and the turn's
  kill counters; only under that, past 25 and NOT in the air (state 5, 0x46d8ae),
  is it thrown out. An eject puts the count back to 1 (0x46fc92). So a pig on
  the ground is always thrown out long before 250, and the crush is for a body
  in the air with its feet down — skimming a wall tile — for 250 frames running;
  no blow, no number, and the proving ground crushes too (the arm has no
  training test). The death is the dispatcher's kind 2, the swamp's, at once
  ([remains.md](remains.md)). `crushed` in `lib/game/wedge.ts`, the death in
  `lib/game/crush.ts`; pinned in `unit/crush.spec.ts`.

- `[exe]` **The wedge count is a whole number of frames: thrown out on the 26th
  frame in the wall, never the 25th.** `[pig+0x388]` goes up by one a frame
  (0x46fe8a) and the eject's test is `cmp eax,19h ; jle` (0x46d8a9), so 25 is
  not past it and 26 is; the crush's is `cmp eax,0FAh ; jle` (0x46d7a4), so 251.
  The engine steps a sixtieth and a frame is 2.4 of those steps
  ([time.md](time.md)): the steps are carried until a whole frame has run, so
  the 26th frame is the 63rd step, however the sixtieths add up.
  `movement/walls.md` § Wedged in a wall. `lib/game/wedge.ts`; pinned in
  `unit/locomotion.spec.ts` (R1 #238).

- `[exe]` **Every pig is on the wedge count, the ones standing about included.**
  `Pig::UpdateGroundState` (0x46fd50) runs off every pig's own update
  (0x46cb50), so a pig that is not acting and stands still in a wall is thrown
  out on its 26th frame there like the acting one (0x46d8a9..0x46d8b9), and
  crushed past 250 if it stays in the wall with its feet down (0x46d7a4).
  There is one count per pig: whatever steps the pig keeps it — the acting
  pig's walk, a flight, a mad pig's legs — and a pig nothing steps is counted by
  `lib/game/standingWedge.ts`, which goes on from the count it was let go at and
  hands a pig past 25 to the flights, whose first step throws it out.
  `movement/walls.md` § Wedged in a wall; pinned in `unit/standingWedge.spec.ts`
  (R2 #238).

- `[exe]` **The wedge count is kept across a turn's handover, both ways.**
  `[pig+0x388]` is the pig's own field and none of its writers is the turn's
  (`movement/walls.md` § What 250 needs lists them all), so a pig wedged for n
  frames while it stood by is thrown out 26 − n frames into its own turn, and the
  pig whose turn is over goes on from its own count. The world step runs every
  pig's update in every mode (0x4A8982), so the count goes on under the START OF
  TURN card and the pig may be thrown out from under it. `focus` in
  `lib/game/battle/handover.ts` takes the count over, `wallAtTurnStart` in
  `lib/game/battle/flight.ts` steps the pig under the card; pinned in
  `unit/wedgeHandover.spec.ts`. Not built (#1283): the beats that end a turn and
  the card of a missed one do not count the acting pig's frames in a wall, where
  the exe's update does.

- `[exe]` **A hill at any grade and a cliff face are walked DOWN; the walk
  leaves the ground only off an object.** The walk's probe 0x478B80 passes the
  landscape at any slope, and `UpdateMovement` puts the pig on the ground under
  the candidate, its centre at that ground + 160, however far down the step goes
  (0x46B511, written 0x46B52C): a cliff face is walked down in one frame, up to
  504 in a single step on the shipped maps (ARTGUN), and the pig is never hurt
  by it. The walk's one fall is `TryMove` returning 2 (0x4795B2), which a pig
  reaches standing on an object — a bridge deck, a roof, a crate — more than 32
  over the ground: a step whose box, 32 lower, meets no ground under any of its
  four bottom corners and no object (0x47956F). It leaves level, forward at 1.5
  times its step (0x46B945..0x46B96E), and past 25 frames in the air it yelps
  and the landing can hurt (0x46E95D..0x46E992). `movement/walk-off.md`.
  `lib/game/movement.ts`, `lib/game/nothingUnder.ts`, `lib/game/locomotion.ts`;
  pinned in `unit/locomotion.spec.ts` (R1..R3 #647) and `unit/nothingUnder.spec.ts`.
- `[exe]` **A pig left on a knife-edge crest or a peak stands there through its turn, and
  is dropped at the turn's end or when a plain fall lands** (0x47D800,
  `movement/walk-off.md` § Thrown afterwards; [turns.md](turns.md)).
- `[exe]` **A pig in the air meets the ground with the eight corners of its box**,
  half-sides 80, 160, 80, never turned (`movement/pig-ground-step.md`, 0x40E6D0).
  On a slope its uphill edge touches while its middle is still over the ground, by
  the rise over 80.
  - The deepest corner 2 or more under lifts it by that depth less 1; less than 2
    lifts nothing (0x40E875..0x40E88C). It is a contact either way, and whichever
    way the pig is going.
  - The contact is the mean of the corners still under after the lift
    (0x40E8C7..0x40E91E). The ground's normal (0x40E936) and what it is made of
    (0x40E986) are taken there, so at a cliff's foot it is thrown off the cliff's
    face. Whether it is in a wall, in water or on a mine is asked under its own
    centre (0x47103C, 0x476D62).
  - When it stops it is put on the ground under its centre at once (0x4709BF,
    0x4715A0..0x4715BB, under a canopy 0x47188F): it drops by what its corners held
    it up, in one frame.
  - A plain jump or fall is not landed while its count is 2 or less (0x4770DD),
    only lifted and turned, so a jump up a hillside goes.
  - With an object's top in the same frame the ground is answered first
    ([exe-fixes.md](exe-fixes.md), the deck's end), and the top after it, if the pig is
    still in the air: a plain fall at a count of 2 or less is landed on the top
    (0x4775A6), and a thrown pig is charged again by the object, five points (635/128)
    over 250 unless it came in grazing (0x4776EA, 0x477713) and the fatigue over 70
    (0x471325), and stopped under 25 a frame whatever the tile (0x4711DE). A face that
    does not look up charges it and stops nobody (0x477783).
  - The one a top stops so is lifted clear of all its box is in, the ground counted: 32
    at a time, 128 at most (0x4709E1, 0x4715C2, 0x4798B0; `movement/landing.md` § A top
    and the ground in one frame). `lib/game/liftClear.ts`.

  Jumps, falls, throws, knocks, a wall's throw, bounces, a pig dropped by an
  airship, a dead pig thrown, and a landing under a canopy take it. A pig on its
  feet, a swimmer, a ridden jetpack, an object's top and a hull's roof do not.
  `lib/game/pigGround.ts`, `lib/game/boxGround.ts`, `lib/game/locomotion.ts`,
  `lib/game/canopyLanding.ts`; pinned by `unit/pigGround.spec.ts` and
  `unit/canopyLanding.spec.ts`. The normal's length is #943.
- `[exe]` **A pig the ground has put under a deck's end is hopped out of the deck**, at
  once when a plain fall lands and at the turn's end for a thrown pig, with a squeal,
  where the deck is more than 32 into its box (0x470B20, 0x49530B, 0x4953D5; 0x47DA73,
  0x47DDBC, 0x47DDE3; [turns.md](turns.md)). `[measured]` That was 3,765 of the 5,365
  jumps that ended under a deck. One the deck is less into stays: here a pig whose feet
  are at most 128 under the deck's top is stood on it by its next step (`WALL_CLIMB`).
- `[gap]` **A pig that comes down on an object's top alone is put on it here.** The
  exe's `Pig::Land` and settle lift it too, by 32s from where its last step left it sunk
  in the top (0x4709E1, 0x4715C2). And a pig lifted off a top is stood on it again by
  its next step here (`ground` in `lib/game/locomotion.ts`).
- `[exe]` **The Scramble is the walk in a wall**, not a property of the ground.
  `Pig::Walk` puts a forward step in the wall slot when the feet are down, the
  spot a full request ahead holds nothing but landscape, the ground there is
  higher than here, and the pig's own point is blocked (0x46abfd..0x46acf3);
  the run-cycle picker answers that bit with clip 11 (0x46c49a..0x46c511).
  `movement/walls.md`, `movement/clips.md`. So terrain type 11 scrambles nobody,
  a pig walking out of a wall downhill or over flat wall runs, and a pig backing
  or standing there does not scramble; nor does the step that enters the wall,
  taken from a free point. `lib/game/locomotion.ts`, pinned in
  `unit/locomotion.spec.ts`.
- `[exe]` **A step in the wall slot is 4 units a frame, whatever the pig.** The
  slot caps the step at 4 (0x46acee) and skips the class scale and the wound
  (0x46ad09), so every pig the player drives crawls up a wall face at 4 units a
  frame, a grunt or a commando, sound or crippled; the computer's request is
  smaller near a waypoint, and under 4 it is its own. `movement/walls.md`,
  `movement/walk-speed.md`. `wallSlotStep` in `lib/game/locomotion.ts`.
- `[exe]` **A pig backing up a wall face stands.** The same branch asks about
  the spot the request reaches, which for a backward request is up to 32 units
  BEHIND the pig (0x46aa1a, 0x46ab37), zeroes a backward step (0x46ace5), and a
  zero step leaves with no bit raised (0x46ae14): the pig does not move, wears
  no gait and pays no exertion. Backing down out of a wall is an ordinary
  backward walk. `movement/walls.md`. `lib/game/locomotion.ts`.
- `[exe]` **The Scramble's legs go by the distance walked.** Its cursor advances
  the slot's step over 4 of a rate-1 frame (0x46C55F..0x46C573,
  `movement/clips.md`; `[pig+0x84]` is one keyframe a frame,
  `damage/dying-body.md`), so at the cap it plays at the clip's own rate and a
  smaller step plays it slower. The only clip whose cursor the remake drives by
  distance; the run cycles keep the flat rate (`movement/walk-speed.md`, "In the
  remake"). `scrambleRate` in `lib/game/locomotion.ts`, `pace` in
  `lib/game/anim.ts`.
