# The walk and the turn

- `[exe]` **A pig in the air moves once a frame of 40 ms: by the speed the frame
  began with, less a 128th, and only then is it pulled** (`movement/physics.md`,
  0x4166A0). The pull is worked out from the speed as it was, (320 down less it)
  over 32 (0x40A950, before the move at 0x410DE0), and moves the pig in the next
  frame. So a launch counts whole: a running jump, 74 a frame (0x46C1E7..0x46C1F8),
  rises 262, a standing one, 48, rises 125, and a grunt's off a step back, 61,
  rises 188; they carry 493, 297 and 401, the last frame's whole move with them
  (0x4167E8). Nothing is made whole on the way.

  **The frame a jump is asked on still takes its walking step, and the launch comes
  behind it** (`movement/jump.md` § The launch, 0x46B6B9, 0x46C199): a running grunt
  moves its 52 and leaves the ground there, one backing away moves its 26 and crouches
  there. A step off an edge starts the fall, and there is no jump (0x46B969, 0x46B974).
  One that ends in the water, forwards or backwards, is a splash and no jump (0x46BC87,
  0x46BCCA). The cooldown is spent both times (0x46AFC0). A mine on the tile it ends on
  goes off, and the pig jumps (0x46BFD9..0x46C169, 0x46C199).
  One refused moves the pig nowhere, and the jump comes all the same, as strong as the
  step asked for makes it (0x46BAC8, 0x46C1D9..0x46C1F8). From a stand there is no step.
  `jumpBehind` in `lib/game/locomotion.ts` is that step under way, in the engine's own
  smaller ones; `unit/jumpStep.spec.ts`.

  **The jump's push goes on when the pig's update has counted three**
  (0x46E92F..0x46E958), after the world's step. A running jump is launched early in
  the update (0x46C22F) and counted in the same one, before it has flown: its push
  comes after two frames and moves it in the third. One from a stand or a step back
  is launched where the count is kept, and the update left (0x46E8FA..0x46E8FF):
  after three frames, in the fourth. A walk off an edge has none (0x46B96E).

  **The push goes along the heading the pig was launched on, and backwards when the pig
  was backing** (`movement/jump.md`): the sign of its step then decides, a step of 0
  going forwards (0x46C1F6..0x46C21A), and the push reads the heading kept, not the
  facing (0x46E94B). `jumpHeading` in `lib/game/locomotion.ts`;
  `unit/airStep.spec.ts`.

  What a pig touches is answered after the move, with the speed the frame ends on
  (0x416896, 0x4168B6), so even a level pig is met at 10 down, and the answer moves
  it from the next frame.

  `lib/game/airStep.ts` works out a frame; `fly` in `lib/game/locomotion.ts` flies it
  as one straight line in pieces, at the engine's own step, and asks at each piece
  what side is in the way, as a lob does ([time.md](time.md)). The ground, or a top,
  is answered at the frame's end, where the exe asks it, with the tile that is under
  the pig there: a settle, a bounce, the water, a mine. A pig whose line goes under
  before that is held on the ground along the way, in its flight's clip, for under a
  frame. Jumps, falls, throws, knocks, a wall's throw, tumbles and bounces all fly by it,
  and so does whatever sinks under a canopy, with the canopy's own pull
  (`lib/game/parachute.ts`). Not yet: a crate whose canopy is cut
  (`lib/game/airDrop.ts`). On a wall flat for ever a pig down at some 57 a frame or
  more would bounce without end by these numbers; the maps' walls slope or are too
  small for most pigs to stay on, but not for all (below, "No timer ends a flight").
- `[CHECK — remake]` **Contact softening is not modelled.** The original lets a
  body penetrate and pushes it out by a decaying bias (0.2 → 0.02); a landing
  here pins to the ground height, so there is nothing to decay. `BOUNCE_CUTOFF`
  stands in.
- `[exe]` **A flying pig's contact with the ground climbs one ladder**, and
  every rung asks the full arrival speed, truncated to whole exe units a frame
  (`movement/landing.md`, `lib/game/landing.ts`). A plain jump or a short fall is
  another routine (0x470910) and climbs none of it:

  | arrival | what happens | where |
  | - | - | - |
  | under 50, on blocked ground, the landscape's contact only | thrown out on the landing frame | 0x470fee, 0x471045 |
  | over 75 | a ring of dust, effect 0x1E, row 5, its underside alone drawn ([effects.md](effects.md)) | 0x471052 |
  | over 25 | I_PICKUP at a tenth of the speed up to 60, pitch 100 to 163; on the landscape's contact also the ground's scuff at 40 | 0x471158, 0x4711b3 |
  | 25 or more, or any on blocked ground | bounces; on free ground under 25 it stops dead, in silence | 0x4711d8, 0x471350 |
  | over 70 | 60 on the exertion counter | 0x471325 |

  The dust and the thud share a gate: at least three pig-update frames since the
  last thud (`[pig+0x1b2]`, read at 0x471061 and 0x47115e, zeroed at 0x4711cb,
  counted at 0x46cbd7). The handler's first argument says which contact it is, 1
  from the landscape (0x4772b7) and 0 from an object (0x4777de): a landing on a
  roof or a deck has the thud, the dust, the fork and the fatigue, and no scuff
  and no eject. The landscape's contact on a wet tile climbs none of it: the
  handler's water arm skips it or settles it first (0x470d8a..0x470fc7,
  [water.md](water.md)).
- `[exe]` **A flung pig's bounce is the pig body's own contact response**
  (`movement/pig-contact.md`, `lib/game/pigContact.ts`). The pair is the
  PRODUCT of the pig's and the other body's (0x41209e..0x4120ab): the ground
  gives the tile type's pair under the contact (0x4C0088), or 0.01 / 0.99 on a
  blocked tile; a building 0.6 / 0.4 (0x43F339); anything met at rest — a roof
  piece never woken, a crate, a parked vehicle, a standing pig — the pig's own
  pair, so it is squared and the thing does not move (0x411CD2..0x411CEC,
  0x411662..0x41167C). The normal part comes back at `e` of itself and the
  friction takes `mu (1 + e) |vn|` off the slide, never more than all of it
  (0x412070). On the landscape the bounce arm then adds its kick, straight up on a
  free tile and leaning on a blocked one (below),
  `((arrival >> 3) * restitution) >> 12` of the pig's own restitution, none at
  or under 0xCC (0x471247..0x471305); an object's top gets none (0x471256). A
  flight starts at 0.25 / 0.65 and every contact steps the pig's own pair: off
  free ground or any object friction +0x15E and restitution −0x199, within
  0.85 / 0.05; off a blocked tile the reverse, within 0.15 / 0.85
  (0x4772C0..0x47736E, 0x477718..0x47777A). So a first touch of type-0 ground
  sends back 0.26 of the fall (plus the kick), a wall tile 0.64 with almost all
  the slide kept, a roof or crate 0.42 whatever tile is under it, a building's
  top 0.26; and each touch after leaves the pig deader and grippier, or on a
  wall livelier and more slippery. A plain jump or fall never bounces:
  `Pig::Land` zeroes its velocity (0x47095c).
- `[exe]` **A piece of scenery knocked loose is met with its own pair, and both
  take the impulse** (slot 10's awake arm and the piece's slot 8, one formula,
  `movement/prop-meets-pig.md`): the piece answers it for the two of them
  ([loose-scenery.md](loose-scenery.md) § How it moves).
- `[gap]` **So is any other body on the exe's awake list** (slot 8's awake arm,
  `movement/pig-contact.md`), a hull a pig walking home has thrown among them:
  here ([hull-and-world.md](vehicles/hull-and-world.md) § Thrown by a pig walking home)
  it is a still box to a flying pig. The two-body response of a pig, its
  friction cap's defect included ([exe-fixes.md](exe-fixes.md)), is built
  (`respondPigToBody`) and nothing calls it yet: two pigs meeting in the air is
  #769.
- `[exe]` **On a blocked tile the kick leans** up to 15/4096 of a turn off the
  vertical, on a bearing of its own (0x471247..0x471305, `movement/landing.md`
  § The bounce; `bounceKick` in `lib/game/landing.ts`). Two draws of the battle's
  stream, the bearing (0x4712B4) and then the lean (0x4712BF), made even where the
  kick then comes to nothing. None on a free tile, off an object, or at or under
  0xCC, where there is no kick. A wall's throw on the landing frame has the same
  kick, lean and all. Pinned by `unit/wallKick.spec.ts`.
- `[exe]` **No timer ends a flight** (`movement/landing.md` § What ends the
  bouncing). The flying arm has no count (0x46EA21..0x46EB22), its clip never runs
  out, the rest rule passes a flying body over (`movement/flight-asleep.md`), and the
  turn's wait has no clock and stands while a pig is up (0x495240..0x49533D,
  0x415428). A pig comes to rest under 25 on a free tile or on an object's top,
  whatever the tile under it, or in water; getting into a vehicle or a building, the
  carrier's pick-up and leaving the map cut a flight off too. The acting pig, outside
  mode 13, is put back at the line at ±12288 and stilled (0x46D56F..0x46D726;
  `flightStep` in `lib/game/locomotion.ts`, [map-limit.md](map-limit.md)), so it
  cannot bounce on out there; a blow on it starts mode 13 and lets it go.
- `[exe]` **A wall tile keeps a bounce going.** It gives back at most 0.84 of the
  speed into it, its 0.99 by the pig's own highest 0.85 (0x41564C..0x415669, 0xD99 at
  0x477350), and the kick adds about a tenth of the arrival's whole speed. The slide
  is kept nearly whole: friction there is 0.01 by the pig's own.
- `[measured]` **A few flung pigs bounce on for half a minute and more here.** By a
  throwaway run of the remake's own `fly` over the shipped maps, pigs thrown up off
  their wall tiles, with the ground met by the box's corners (#798): 28 of 151,396 from
  the tiles' corners were still up after 30 s, 3 of them inside the line at ±12288, and
  32 of 154,252 from elsewhere, 1 inside it, in CAMP's pit at 5722, −7540. The rest
  are outside the line, where nobody holds them.
- `[gap]` **Open: whether the exe's own pig can go on without end.** Nothing read
  forbids it (above), and nobody has run the exe's own arithmetic over such a pit.
- `[exe]` **A plain fall is FLYING after 25 frames off a run or an edge, and after
  26 from a standing jump** (0x46E95D, `movement/jump.md`; `Airborne.counted` in
  `lib/game/locomotion.ts`): the count past 25 is the push's own, and starts the
  same frame apart. The ground is answered before the count (0x4A8955, 0x4A8982),
  so a landing in that very frame is still a plain one. Pinned by
  `unit/fallCount.spec.ts`.
- `[exe]` **A plain jump or fall lands dead, with a ring, a sound and a scuff,
  at any speed** (`movement/landing.md` § A plain landing is another routine,
  `lib/game/landing.ts` `answerPlain`). It comes down through `Pig::Land`
  (0x470910), which asks no speed and has no gate: the velocity zeroed
  (0x47095c), clip 10, effect 0x1E at the feet — the same small grey ring as a
  hard flying landing's dust (0x470ae9) — I_PICKUP at volume 40 and pitch 150
  (0x470b0c), and a whole-body footstep at volume 60 (0x470b19), the tile's file
  over the sand with the ground's hoof puff (`effects/hoof-puff.md`). On an
  object's top it is the same routine (0x4775a6), and the scuff is the tile's
  under it. No bounce, and no eject on a wall tile ([walls-and-slopes.md](walls-and-slopes.md)).
  A plain fall into wet water is another routine again, 0x470B80, with a splash
  and none of these (`water/notes.md`).
- `[exe]` **Past 200 a flying contact HURTS, and sounds like it**
  (`movement/falling.md`, `lib/game/falling.ts`): the damage arm (0x4aa010) is
  gated on the same truncated speed, and over it plays P_LAND1 at volume 90
  (0x4aa08f) before it charges the flat four points (0x4aa0a4); the ladder
  above runs after it. At 200 or under the arm does nothing at all, so a soft
  landing has only the ladder's thud. On an object's top the gate is **250**
  and the price five points, 635/128: the object hit calls the same arm with
  0xfa (0x47770b, 0x477713), so it charges only from a whole 251.
  **The ground of a water or swamp tile, type 4 or 11, never charges**, wet or
  dry, and plays no P_LAND1: the type alone is asked (0x47726c..0x477274,
  `water/see-through-dry.md`). On a dry point the ladder runs as on land, and
  an object's top over such a tile charges as any top (0x4776e5..0x477713).
- `[exe]` **A pig a blast throws spins about its own axis**
  (`movement/flight-spin.md`, `lib/game/spin.ts`). `[play]`: "Летящая свинья
  вроде ещё крутится вокруг своей оси." The blast's sweep gives the pig a spin
  of twice the truncated length of the velocity it adds, in 4096ths of a turn
  a frame, its sign a coin off the battle's stream (0x40A3B1..0x40A414); a
  second blast adds its own. Every frame the pig is FLYING its facing moves by
  the spin (0x46EACA), every contact in flight halves it toward zero — the
  ground, a roof, an object, another pig (0x47724B..0x47725C,
  0x4776D2..0x4776DF) — and the settle that ends the flight zeroes it
  (0x471600); a landing the wall throws back out does not settle, so the
  halved spin flies on. A grenade under the trotters gives 346, about 30° a
  frame. A blade's, a bullet's or a wall's throw has none, an airship's drop
  turns only after its first touch. A corpse a blast pushes takes the spin and
  is not seen to turn: it is in state 6, and only the flying arm turns a pig. It
  shows when something gets that corpse up ([remains.md](remains.md) § A dead
  pig knocked up). The camera on a thrown pig aims at where it is, never at
  its facing (`weapons/fire/shot-camera-modes.md`, 0x4A11E0;
  `weapons/fire/follow-camera.md`, 0x4A1764), so the spin turns no camera.
- `[exe]` **A pig in the air bounces off an object's side**
  (`movement/pig-contact.md`; `lib/game/flightContact.ts` and `bounceOff` in
  `lib/game/locomotion.ts`). The meeting is a contact the pig's own methods
  answer: a body at rest with the pig's pair squared (0x411CC2..0x411D1F,
  0x411652..0x4116AF), so a first touch sends back 0.42 of the speed into the
  face, and a building with its own 0.6 / 0.4 (0x412070), 0.26. The object does
  not move. The face is the one the exe's box test names (0x402610,
  `movement/box-box.md`), so a pig rising past the edge of a crate's top goes
  on over it, one coming down onto that edge lands on the top, and one thrown
  up under an overhang comes back down. Nothing is answered unless the pig is
  going into the face (0x41211D..0x41212C), so a body already in an object
  always gets out. A side is no landing: the gate 0x479AD0 refuses a face that
  does not look up, so there is no thud, no dust, no clip 39 and no settle.
  The spin halves (0x4776D2..0x4776DF) and the pair steps
  (0x477718..0x47777A), once a meeting. A plain jump bounces off a side the
  same way, its pair unstepped.
- `[gap]` **The exe can count one meeting more than once.** Its response writes
  the velocity and never the place (0x4122E0), and the contact is queued on
  every step the two boxes still overlap, parting or not (0x407A6C,
  `movement/pairing.md`), so a pig still in the box a step later has its spin
  halved and its pair stepped again. Here the pig is put back on the face and a
  meeting is one contact; senyaak/pigs-of-worldwar#1337.
- `[gap]` **Two things a side contact does in the exe are not built.** A
  FLYING pig's fall damage over 250 is charged on any object contact that is
  not a grazing one, a side's included (0x47770B, 0x477713); here only a top
  charges it. And a plain jump that touches any object loses its push and has
  its frame count set back to 3 (0x47754B..0x477558).
  senyaak/pigs-of-worldwar#1337.
- `[exe]` **A MAD pig thrown out of a wall faces the way it was thrown**
  (`movement/flight-spin.md` § The other turns, 0x46FC85..0x46FCAB); a sane
  one keeps its facing ([weapons/gas.md](weapons/gas.md) § 25 MADNESS).
- `[exe]` **On flat wall ground the throw is +x or −x, by where on the tile
  the pig stands**, never backwards: the eject's bearing is 0 in a tile's
  triangle through (x0 + 512, z0) and 2048 in the one through (x0, z0 + 512),
  the diagonal included, from the signs of the flat normal's zeros
  (`movement/walls.md` § The hop out, `movement/eject-flat.py`;
  `TerrainQuery.ejectBearing` in `lib/game/terrain.ts`).
- `[gap]` **The other turn in flight is not built**
  (`movement/flight-spin.md` § The other turns): a flying pig landing on
  another is turned by up to 255/4096 (0x47781D..0x47785F, #769).
- `[gap]` **The counter wraps in the original.** That byte wraps at 256, which
  shuts the gate for three frames in each lap. Not kept: a countdown stands in.
- `[exe]` **A pig's legs wind it, a frame at a time** (`movement/walk-speed.md`,
  `weapons/fire/blast-fatigue-retraction.md`, `lib/game/exertion.ts`). Every
  pig-update frame, every pig: a forward step adds 1 (0x46b254), a step in the
  water or the wall slot adds 2 (0x46b287), a backward step neither adds nor
  drains (0x46b257), and a pig nobody walked — standing, or in the air, where
  `Pig::Walk` raises nothing (0x46aa32) — loses 1 (0x46d563, 0x46d73b). The
  counter is held between 0 and 300 (0x46dcb2), and a hard landing's 60 rides
  on it. A sound pig running from rest is winded after 250 frames of it, ten
  seconds.
- `[exe]` **A wounded run winds a pig twice as fast** (`movement/walk-speed.md`
  § The wound). The run cycles of 25 points and under, clips 1 and 2, add 1 of
  their own to the forward step's: on the frame one is picked (0x46C4DA,
  0x46C4F3), and where its cursor moves on every later one (0x46C5C6), never
  both on one frame (0x46C533). So it is winded in 125 frames, five seconds, and
  since the wound cuts its stride too, after a third of a sound pig's ground, or
  a sixth. The extra goes with the CLIP and not with the health: the test that
  keeps clip 1 or 2 asks no madness (0x46C452..0x46C474), and only the pick gives
  a mad pig the healthy cycle (0x46C4AF). `runCycle` in `lib/game/locomotion.ts`,
  `Effort.Limping` in `lib/game/exertion.ts`; `unit/exertion.spec.ts`,
  `e2e/002/wounded-run.spec.ts`.
- `[exe]` **At 250 and up an unarmed pig stands WINDED**: clip 29, the stand ten
  points or under also buys — the idle picker's tests 9 and 8 (0x472210,
  `anim/idle.md`). A weapon drawn wins, test 3 before both. Standing drains it,
  so a pig that ran to 260 stands winded for eleven frames. The exe re-picks its
  idle one frame in eight and plays the clip it picks; here the stand is worn
  for as long as the test holds, as test 8's always was.
- `[exe]` **A blow winds the pig it lands on** (`weapons/fire/blast-fatigue-retraction.md`,
  `lib/game/exertion.ts`). A blast adds twice the damage it deals, counted in
  the 128ths `TakeDamage` is handed (0x477C54): a blow of one point gives 256,
  already winded, and two points or more meet the 300. A disguised pig is
  not winded by a blast: its body is out of the sweep's candidates
  (0x406A3F, `weapons/fire/phantom-sweep.md`), so the arm is never reached
  and the decoy takes the share ([weapons/hide-and-pickpocket.md](weapons/hide-and-pickpocket.md)). A round that hits a pig directly adds twice its damage
  the same way (0x47883E, and 0x4788B5 for a later pellet that pays its own); an
  absorbed pellet adds nothing (0x478893), and a round into a disguised pig
  winds nobody, the decoy handing what breaks through to `TakeDamage` alone
  (0x48DB4E, `weapons/espionage.md`). A blade adds its weapon's knockback,
  100, 125, 75, 150 or 200 for weapons 1 to 5 (0x478621, the table 0x4786F4).
  The whoop of the celebrations 41 to 43, clip event 36, adds 8 (0x474243),
  behind the same end-of-game gate and one-in-four roll as its sound
  (0x4741BA..0x4741E5; `lib/game/clipNoises.ts`).
- `[exe]` **A heave tires a pig by 50** (0x473C0F), clip event 22: at a throw, a
  standing jump, a blade's blow, a heavy weapon drawn, the doorway and three
  clips more ([heave.md](heave.md)). It is the only charge a jump makes: no other
  write of the counter is on its way (`weapons/fire/blast-fatigue-retraction.md`
  lists them all), and the crouch and the flight drain it a frame at a time, as
  standing does. So a jump off the run, which has no crouch, costs nothing.
- `[gap]` **The turn ramp is not modelled.** The original accelerates a turn
  over eight frames to the 32/4096-of-a-circle cap that `TURN_SPEED` now is;
  here the cap applies from the first frame. A tenth of a second. Only the
  computer's fire carries the ramp, in its own hands
  ([computer-aim.md](computer-aim.md) § The fire).
- `[exe]` **No edge is looked for ahead.** The walk tests the ground at the
  candidate only to put the pig on it (`movement/walk-off.md`, 0x478B80,
  0x46B511); the one fall, `TryMove`'s step down, sweeps the moved box itself 32
  lower (0x47956F) and is reached only off an object
  ([walls-and-slopes.md](walls-and-slopes.md)).
