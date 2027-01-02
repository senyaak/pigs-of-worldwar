# Water

- **Water is art the artist made SEE-THROUGH** — palette bit 0x8000, the PSX's
  semi-transparency flag. `afIsPointWatery` short-cuts it with a per-texture
  kind computed at upload (dll 0x10007b6c); MIXED art has its translucent texels
  punched out on the way to the surface (dll 0x10007d79) and the probe reads
  those holes back. The tile's water BIT is only a prefilter. `lib/game/watermask.ts`,
  `formats/tim.ts`. `[exe]`

- **A thrown thing that meets water skips when it is fast IN ALL and GRAZING,
  and douses otherwise.** Two separate tests: the contact's speed, the whole
  velocity's length (built at 0x418310), against 150 a frame (0x437c8c); and
  its approach class (built at 0x407772, read at 0x437c92), where a fall at
  least as fast as the travel — steeper than 45° — douses whatever the speed.
  So a skim with 140 in the plane and 190 in all skips.
  `waterArm` in `lib/game/waterContact.ts`. `[exe]`
  weapons/fire/contact-speed-and-class.md, 0x437c74. What is still off about
  the skip is in [../todo/water-skip-disagreements.md](../todo/water-skip-disagreements.md).

- **The skim kicks a thing straight up by a fifth of its WHOLE speed, and
  takes nothing for it.** After the tile's own response, the arm adds
  `ftol(speed) / 5` units a frame straight up, divided as integers: met at
  200 along and 60 down (208.8 in all) a thrown grenade goes up 41 on top of
  what the response left, and keeps the travel the response left. So the hops
  run down only by what the water tile's friction takes at each contact. A
  contact already RISING gets no sound, no spray and no kick, and is not
  doused either: it goes straight on. `skipOffWater` in
  `lib/game/grenade.ts`, `waterArm` in `lib/game/waterContact.ts`. `[exe]`
  weapons/fire/water-skip.md, 0x437ed6..0x437f0b, 0x4A9260, 0x437e68.

- **A ROLLER that skims climbs straight up at the kick for nine physics
  steps, with no gravity, and only then arcs.** The 22 ROLLER GRENADE (kind
  31) is never in state 2, so after the skim — or a rising contact — it runs
  on into the landing code, whose first kind switch takes its gravity off and
  zeroes its count. Its own update counts one a frame and gives gravity back
  when the count is exactly 10. The skim's own update leaves the count at 1,
  so the steps of the nine frames after the skim's have no gravity, and the
  tenth has it again: met at 200 along and 60 down it rises 41 a frame for
  nine frames, then falls back under 10 a frame squared. Every other kind
  that skims has gravity at the kick and arcs at once. `landingDropsGravity`,
  `countGravityFrame` in `lib/game/rollerGravity.ts`; `endLobFrame` in
  `lib/game/lobFlight.ts`. Spec `unit/rollerSkim.spec.ts`. `[exe]`
  weapons/fire/weightless-skim-rows.md § The ROLLER, 0x437F6C..0x437F73,
  0x436316..0x43633F; weapons/fire/water-skip.md, 0x437E70, 0x437F10.
  The same rule on dry ground: [weapons/roller.md](weapons/roller.md).

- **Some kinds never skip: water puts them out however fast and flat they
  come.** Past the speed and the class the arm asks the kind: 0x0C..0x17,
  0x2C, 0x2D and 0x2E, and the rows whose `+0x1C` low byte is 3 or 4 (rows 34
  and 35) all douse. In skills: the rounds of 6..14, 45 and 46, the 15 ROCKET,
  and the 16 GUIDED and 34 HOMING MISSILES. The 29 BAZOOKA (kind 10, `+0x1C`
  of 0) is not among them and skims, by its box and not as a grenade's sphere does
  ([weapons/bazooka-on-water.md](weapons/bazooka-on-water.md)). `dousedWhateverTheSpeed`
  in `lib/game/waterContact.ts`. `[exe]` weapons/fire/water-skip.md § Which
  rows skip, 0x437C9D..0x437CC8.

- **A gun's round meets the water too.** The same arm takes every projectile,
  so a round the water puts out makes the douse's FT_WATER and its 0x0E
  splash, sets nothing off, and sinks like any other. That covers every gun
  but 17 MEDIC DART and 18 TRANQUILLISER DART fired flat. Those two douse only
  when they plunge or arrive under 150. `lib/game/bullets.ts`. `[exe]`
  weapons/fire/water-skip.md, 0x437cce..0x437d4b.

- **A doused projectile stops dead and sinks 32 a frame for 25 frames.** The
  douse zeroes its velocity and spin where it touched and takes it out of the
  world; the update then lowers it 32 a frame for 25 frames, 800 under the line, through a bed that is the same plane as the
  surface, and finishes it with no blast and no sound. The same for every kind
  the water puts out — a round (the 15 ROCKET's included), a lob, the
  jetpack's pack and the 16 GUIDED and 34 HOMING MISSILES: the update's one
  kind test before the sink belongs to the height clamp above 31766, not to
  the sink. `lib/game/waterSink.ts`; `touch` in `lib/game/guided.ts` and
  `lib/game/homing.ts`. `[exe]` weapons/fire/water-one-handler-no-depth.md
  § And the douse STOPS it, 0x4A9EE0, 0x437D3B, 0x435F8E..0x435FF0, 0x4328C9;
  weapons/jetpack-doused.md § The pack sinks and is gone, 0x435F6E.

- **A doused round or lob is already 32 under on the douse's own frame.** The
  world step douses it in the contact pump before the object walk updates it,
  so the sink's first frame is the douse's: frames 1..25 leave it 32 to 800
  under where it touched, it is never seen at the touch itself, and frame 26
  ends it. A camera riding it, as mode 1 rides 58 AIR STRIKE's third bomb,
  turns onto 32, 64, … 800 under the touch. `startSink` in
  `lib/game/waterSink.ts`. `[exe]` weapons/fire/water-douse.md § Step by
  step, 0x4A8955, 0x4A895A, 0x435FC5.

- **A doused projectile fades out as it sinks**, from nearly solid. In flight
  its alpha is 255. Once doused, its draw asks for five times the sink's count,
  120 on the douse's own frame down to 0 on the 25th, and what is drawn goes a
  sixth of the way there each frame, the fraction dropped: 232 of 255 on the
  douse's own frame, 165 on the 5th, 114 on the 10th, 49 on the 20th, 24 on the
  25th, and gone on the 26th. The draw asks no kind, so a round, a lob, a
  missile and the jetpack's pack all fade; the figure over a lob does not.
  `sinkAlpha` in `lib/game/sinkFade.ts`, a step of the sink at a time and not a
  screen refresh, drawn by `three/meshFade.ts` on the sinking mesh's own copies
  of its materials. `[exe]` weapons/fire/water-douse.md § Step by step,
  0x45E1D2, 0x45E1DD..0x45E1F7; frontend/overlay-draw.md § The alpha is eased,
  dll 0x1000D571..0x1000D597.
- `[gap]` **A fading model shows its own far parts through its near ones**, a
  missile's body through its fin: `three/meshFade.ts` writes no depth, where the
  exe's library keeps its depth write on for everything (dll 0x1000638C).

- **What was over it goes down with it**, a figure or a "!" as it stood at the
  splash, for 24 frames or until the water grid covers it
  ([weapons/projectile-mark.md](weapons/projectile-mark.md)). `[exe]`
  weapons/mine-shell-child-doused.md, 0x45E290, dll 0x10003892, 0x1000B39B.

- **Every sinking frame holds the beat after the blow.** The sink raises the
  world's busy byte on each of its 25 frames, and both of the beat's waits stay
  while it is up, so the shot is not over, the world is still settling and the
  stage is not still until the last frame has run — for a drowning grenade as
  for a drowning round or missile. `busy` in `lib/game/bullets.ts`, `live` in
  `lib/game/lobs.ts`, `lib/game/guided.ts` and `lib/game/homing.ts`. `[exe]` weapons/fire/water-douse.md § While it sinks,
  0x435F97; turns/aftermath.md § `[0x537FC0]`, 0x495288, 0x49537E.

- **A thrown pig skips off the water when it comes in at 120 or more and not
  plunging; otherwise it squeals and goes in.** A FLYING pig's contact with a
  wet tile (type 4 or 0xB that `IsInWater` takes) runs the impact handler's
  water arm, which leaves before every rung of the landing ladder: no thud, no
  dust, no winding, and no fall damage, whose arm is passed by on a water tile.
  With the contact's approach class not plunging (its fall less than its
  travel) and its speed, truncated, at 120 a frame or more, it skips: the 0x0E
  splash, FT_MUD at volume 60 and pitch 100, clip 39, and a fifth of the speed,
  a whole unit, added straight up to what the contact's response left.
  Otherwise one of the squeal pair at 60/100 and the settle into the swim. A
  plain fall or jump has no such arm and always goes in. `skipsOffWater`,
  `answerWater` in `lib/game/landing.ts`, the water branch of `fly` in
  `lib/game/locomotion.ts`. `[exe]` movement/landing.md § The water arm,
  0x470d8a..0x470fc7, 0x470ed1, 0x470edd, 0x470f1d, 0x470f42, 0x470f62..0x470f86,
  0x470fa7..0x470fb9; movement/falling.md, 0x47726c..0x477274.

- **A dart flies weightless for its first 30 frames, and its life never ends
  it.** 17 MEDIC DART and 18 TRANQUILLISER DART fly a straight line at their
  launch speed, with no gravity and no drag, until their age passes the life of
  30; from the step after the update that brings it to 31, plain gravity, 10 a
  frame squared, for good. Only the ground, a body, water that douses it, or
  the map's edge (±15871 on x and z) ends one. `lib/game/dart.ts`. `[exe]`
  weapons/fire/water-skip.md § After the kick, 0x4C25F4, 0x410DEA,
  0x4368F5..0x436917, 0x436044..0x43614C.

- **A dart that ends on dry ground plays I_BULIT1 at full volume and leaves a
  small pale-green ring.** Not the impact noise of the other rounds: the
  landscape handler sends both darts' kinds to an arm of their own, sound 0x1C
  at 100/100 on the spot, and their destructor puts down effect 0x3F, parameter
  row 17, as it does however a dart ends but in water
  ([effects.md](effects.md)). `lib/game/dart.ts` (`dartGrounded`, the sound),
  `lib/game/roundPuff.ts` (the ring), `audio/battle.ts` (`dartGround`). `[exe]` weapons/fire/water-skip.md § What
  ends it, map 0x4381C4, 0x43806C..0x4380FC, 0x434D73. The ring goes down in
  the world update that finds the contact, where its step left the dart: the
  contact pump (0x4A8955) sets state 6 before the object loop, whose update
  finishes the dart (0x43614C, 0x4A8982) and runs the destructor straight after
  (0x4A8985..0x4A8990). `[exe]` weapons/fire/blast-push-projectile.md § When it
  runs.

- **A dart skims at its frame's end, and the skim usually leaves it falling.**
  The ground test walks the frame's segment; a crossing of water, fast and
  grazing, first takes the physics' response, whose contact point lies back
  along the frame's travel by where in the frame the dart crossed, and then a
  fifth of the contact's speed is ADDED straight up — 59 at 299. Crossing at
  the very end of its frame a dart at 10° leaves 289.7 along and 0.5 + 59 up;
  crossing halfway, 294.3 along and −50.5 + 59. A dart the skim leaves heading
  down goes on under the surface, where there is no floor, and is not seen over
  the water again; one left climbing under it comes out with no sound, spray or
  kick. `lib/game/dart.ts`, `lib/game/contactResponse.ts`. `[exe]`
  weapons/fire/water-skip.md § Under the surface,
  weapons/fire/static-contact-response.md (0x414010), 0x437ED6..0x437F0B,
  0x40778E, 0x437E70.

- `[exe]` **A shipped map's ground is drawn as its PMG holds it, and open
  water is a hole in it.** Nothing fits a water level to a shipped map or
  flattens its ground: "Setting Water Level.", "Fitting water." and the
  flattening run only for a generated level (`GEN`). The ground batcher skips
  every tile whose art is all translucent (kind 2); a tile of mixed art (kind
  1) is drawn with its translucent texels and its zero colour cut, every other
  texel opaque. `buildTerrain`, `uploadedArt` in `three/terrain.ts`. Specs
  `unit/waterGrid.spec.ts` R1, `e2e/002/water-drawing.spec.ts` (CAMP: 80
  tiles left out, its raised channel a hole at 1216 between banks drawn at
  1216). `water/drawing.md` § The water level is the level generator's, exe
  0x4A5359..0x4A539C; § The water pass in the DLL, dll 0x10003892,
  0x10003B3D; `water/mask.md`, dll 0x10007D79, 0x10007DA9.

- `[exe]` **What shows through is ONE grid under the whole map.** 33×33
  records 1024 apart, x −16384..16384 and z −16380..16388; its border ring at
  the map's lowest vertex, its inside 256 under that; 32×32 quads, each wearing the whole of `wat02`
  (`Language/Tims/wat02.tim`, never `wat01`, in the
  [mission's colours](mission-colours.md)), mirrored along x, times the
  diffuse (132, 132, 255) at alpha 0x80, blended half over what lies behind.
  It is drawn first of the world, after the sky, with its depth written, so
  the ground always lies in front of it and whatever lies deeper than it is
  not drawn. On most maps that is 320 under the water's bed, on CAMP's raised
  channel 1408. `lib/game/waterGrid.ts`,
  `three/waterGrid.ts`. Specs `unit/waterGrid.spec.ts` R2,
  `e2e/002/water-paint.spec.ts` (the canvas: CAMP's pond and channel change
  with the grid on and off, a dry bank does not). `water/drawing.md` § The
  ripple TIMs, § The water pass in the DLL, § What the water hides; dll
  0x1000B330, 0x1000B440, 0x1000B3DD..0x1000B3F2, 0x1000B557..0x1000B643,
  0x10003505.

- `[exe]` **The grid moves on the battle clock.** Its inside drifts +4 along
  z a picture — one picture a 40 ms step — and is set back by 1020 every 255
  pictures, seamless since every quad wears the same cell; every record sways
  128 · cos((4t mod 4095) + x + 16384) across x and 100 · sin((2t mod 4095) +
  x + 16384) across z, t the clock in hundredths, 4096 a turn; the height
  never moves. `gridRecords` in `lib/game/waterGrid.ts`, off the snapshot's
  `clock`. Spec `unit/waterGrid.spec.ts` R3. `water/drawing.md` § The drift,
  § The wobble, dll 0x1000B4C2..0x1000B513, 0x10013F3A..0x10013FF0;
  `scale/frame-rate.md`, 0x47FC49.

- `[exe]` **On a map with any swamp the water is green** — (0, 255, 0)
  instead of (132, 132, 255), all of it, swamp or not. And it stays green on
  every later map of the run, and once a watery map has been played every
  later map builds the grid, under its ground where it has no water: two
  defects of the exe, built as it has them ([exe-fixes.md](exe-fixes.md)).
  `enterMap` in `lib/game/waterGrid.ts`. Spec `unit/waterGrid.spec.ts` R4.
  `water/drawing.md` § The swamp is green, dll 0x1000B3CB, 0x100027C1.

- Not read yet, and so left as three draws it: what lies behind the grid on
  the frame besides the sky (the flush's first draws, `water/drawing.md`
  § Open) and whether the haze touches the grid (the grid takes the scene's
  fog as the ground does).

- `[gap]` **Gameplay still has a water level of the remake's**: one per
  region of water-flagged tiles, at the mode of its corner heights
  (`waterLevelGrid`, `TerrainQuery.surface` in `lib/game/terrain.ts`) — where
  a pig swims, a round meets the water and the camera keeps its floor. The
  exe has none; a swimming pig standing on the bed is
  [#793](https://github.com/senyaak/pigs-of-worldwar/issues/793).

- `[exe]` **A pig in the water makes for the nearest shore by itself, whoever's turn
  it is.** After more than five frames in it (0x47004A) and not while mad (0x470053), any
  pig but the acting one is sent, in every mode, by `Pig::MakeForShore` 0x472DD0; the
  acting pig only in mode 13, at its turn's end (0x47005C..0x470075). A class the water
  spares goes too: the class is asked after (0x470087). It walks there as a pig walks home
  from past the line, the search, the way and the end of it the same
  ([map-limit.md](map-limit.md)), and with no dry tile in reach it dies on the spot, in the
  middle of anybody's turn ([remains.md](remains.md)). Every wait for a still world, the one
  after a blow included, holds for it from its first frame in the water, a mad one that
  stays in included (0x47000D, 0x495288). `water/notes.md` § Out of the water;
  `lib/game/walkHome.ts`; `unit/swimAshore.spec.ts`, `unit/walkHome.spec.ts`,
  `e2e/002/swim-ashore.spec.ts`.
- `[exe]` **That wait has no limit of its own; what holds it has.** A pig comes ashore,
  drowns, or dies for want of a shore. A mad one's timer runs in the wait as anywhere
  else (0x46D214..0x46D23D): 250 frames from the end of the canister, or 25 for a pig
  the water has bitten, from the bite or, when that came first, from the canister's end;
  and then it is sent. A pig less than 64 inside an object's near side swims out through it
  ([map-limit.md](map-limit.md)). Deeper in, it knocks the object loose; but not
  one the map fixes, nor a building, and there a pig the water spares stays until another
  pig's plain landing or way out of a mount shoves it clear (0x47D800): the exe's defect
  ([exe-fixes.md](exe-fixes.md)). `lib/game/walkHome.ts`, `lib/game/battle/pieceBump.ts`,
  `lib/game/battle/dropAndShove.ts`, `lib/game/madness.ts`; `unit/swimHold.spec.ts`.
- `[gap]` The splash is itself the first of those frames in the exe (0x47031C), and here
  the count starts on the frame after: the swim and every step of the bite's ramp come one
  frame, 40 ms, late.

- `[exe]` **A pig standing in the water fires nothing and opens no skill menu.**
  `Pig::MayAct` refuses every press while the pig's frames in water,
  `[pig+0x384]`, are above 0 (`weapons/fire/may-act.md`, 0x467A88, asked by
  the press handler at 0x493739), SKIP TURN's included (`Pig::Attack`,
  0x46963A); and the menu's opening asks 0x468B90, which refuses the same
  (`turns/kept-turn.md` § The skill menu opens again, 0x492A29). Such a turn
  ends on the clock or once the pig is out. `fireButton`,
  `lib/game/battle/firing.ts`; `menuShut`, `lib/game/battle/view.ts`.
