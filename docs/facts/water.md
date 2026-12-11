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
  `skipsOnWater` in `lib/game/waterContact.ts`. `[exe]`
  weapons/fire/contact-speed-and-class.md, 0x437c74. What is still off about
  the skip is in [../todo/water-skip-disagreements.md](../todo/water-skip-disagreements.md).

- **Some kinds never skip: water puts them out however fast and flat they
  come.** Past the speed and the class the arm asks the kind: 0x0C..0x17,
  0x2C, 0x2D and 0x2E, and the rows whose `+0x1C` low byte is 3 or 4 (rows 34
  and 35) all douse. In skills: the rounds of 6..14, 45 and 46, the 15 ROCKET,
  and the 16 GUIDED and 34 HOMING MISSILES. The 29 BAZOOKA (kind 10, `+0x1C`
  of 0) is not among them and skims like a grenade. `dousedWhateverTheSpeed`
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
  world; the update then lowers it 32 a frame (16 in this world) for 25
  frames, 800 under the line, through a bed that is the same plane as the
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
  row 17 ([effects.md](effects.md)). `lib/game/dart.ts` (`dartGrounded`),
  `audio/battle.ts` (`dartGround`). `[exe]` weapons/fire/water-skip.md § What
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

- `[gap]` **Open water is punched, where the original blends it.** The library
  punches water texels only out of MIXED art (kind 1); a kind-2 tile keeps its
  texture and is drawn translucent over the water. `three/terrain.ts` cuts
  every water texel out of every texture, so open water shows the flat sheet
  colour and reads plainer than the original's. Not chased.
- `[play]` **Water renders as: flatten + mask + one plain sheet.** Per water
  REGION (flood-fill of water-flagged tiles — the exe's "Fitting water." JOINS)
  a level is fitted (mode of the region's corner heights; 128 on every shipped
  map's main water); render vertices below their region's level are raised to
  it; shore art gets its water texels punched (cutout); one SEE-THROUGH sheet
  of the map's averaged water colour sits a hair under each region's level
  (`WATER_ALPHA`, 0.62 — it was opaque and play produced a screenshot of the
  shipped game showing a submerged pig through the surface). NO wat01/wat02
  pattern on the surface — the shipped game's footage shows smooth water, and
  every patterned attempt read wrong. What those two grey TIMs and the DLL's
  under-landscape 49×49 water grid are actually FOR is still open (play memory
  says a sink/kill layer, not the visible water).

- `[exe]` **A pig standing in the water fires nothing and opens no skill menu.**
  `Pig::MayAct` refuses every press while the pig's frames in water,
  `[pig+0x384]`, are above 0 (`weapons/fire/may-act.md`, 0x467A88, asked by
  the press handler at 0x493739), SKIP TURN's included (`Pig::Attack`,
  0x46963A); and the menu's opening asks 0x468B90, which refuses the same
  (`turns/kept-turn.md` § The skill menu opens again, 0x492A29). Such a turn
  ends on the clock or once the pig is out. `fireButton`,
  `lib/game/battle/firing.ts`; `menuShut`, `lib/game/battle/view.ts`.
