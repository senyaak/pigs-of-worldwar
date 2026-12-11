# The walk and the turn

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
  | over 75 | a ring of dust, effect 0x1E, row 5 | 0x471052 |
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
  (0x412070). On the landscape the bounce arm then adds its kick straight up,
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
- `[gap]` **A body on the exe's awake list is met with its own pair, and both
  take the impulse** (slots 8 and 10's awake arms, `movement/pig-contact.md`):
  a roof piece knocked loose and not yet at rest, a hull a pig walking home has
  thrown. Nothing in the remake's obstacle world is awake (#590, #658), so every
  object's top but a building's is met at rest. The two-body response, its
  friction cap's defect included ([exe-fixes.md](exe-fixes.md)), is built
  (`respondPigToBody`) and nothing calls it yet: two pigs meeting in the air is
  #769.
- `[gap]` **On a blocked tile the kick is tilted** up to 15/4096 of a turn off
  the vertical on a random bearing, two draws of the battle's stream
  (0x471247..0x471305); here it goes straight up. senyaak/pigs-of-worldwar#937.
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
- `[exe]` **A pig a blast throws spins about its own axis**
  (`movement/flight-spin.md`, `lib/game/spin.ts`). `[play]`: "Летящая свинья
  вроде ещё крутится вокруг своей оси." The blast's sweep gives the pig a spin
  of twice the truncated length of the velocity it adds, in 4096ths of a turn
  a frame, its sign a coin off the battle's stream (0x40A3B1..0x40A414); a
  second blast adds its own. Every frame the pig is FLYING its facing moves by
  the spin (0x46EACA), every contact in flight halves it toward zero — the
  ground, a roof, an object, a pig it bowls over (0x47724B..0x47725C,
  0x4776D2..0x4776DF) — and the settle that ends the flight zeroes it
  (0x471600); a landing the wall throws back out does not settle, so the
  halved spin flies on. A grenade under the trotters gives 346, about 30° a
  frame. A blade's, a bullet's or a wall's throw has none, an airship's drop
  turns only after its first touch, and a corpse a blast pushes is not spun:
  in the exe a dead pig never flies, and only the flying arm turns it. The camera on a thrown pig aims at where it is, never at
  its facing (`weapons/fire/shot-camera-modes.md`, 0x4A11E0;
  `weapons/fire/follow-camera.md`, 0x4A1764), so the spin turns no camera.
- `[gap]` **A flight that meets an object's side stalls against it instead of
  bouncing off** (`lib/game/locomotion.ts` `fly`; #771). In the exe the
  meeting is a contact the pig's own methods answer (`movement/pig-contact.md`):
  a body at rest through slot 9 with the pig's pair squared
  (0x411CC2..0x411D1F, 0x411652..0x4116AF), a building with its own 0.6 / 0.4
  (0x412070), and the pig comes off the face. Here the step is refused, and
  the pig hangs there until it clears the thing or comes down beside it. Its
  spin is halved once, at the meeting: every contact in flight halves it
  (0x4776D2..0x4776DF), and the exe's bounce is one contact, so one halving is
  what that bounce gives; the frames of the stall are not contacts.
  **On a slope the stall can last for ever, and the turn with it.** The body
  is held on one spot, so it lands on the same slope every frame, and the
  landing hands back the same speed it arrived with: still over the bounce
  cutoff, so it is thrown again and never settles. Every wait of the turn's
  end holds for a body in the air, as the exe's does
  (`movement/flight-asleep.md`, 0x4952D4), so the turn is never handed over.
  `[measured]` `e2e/002/machine-soak.spec.ts`, its KNOWN HANG cases: two of
  208 machine battles on the 26 campaign maps (TWIN seed 8, SNIPER seed 3,
  and GUNS seed 2 with the acting pig's own flight); with the step let through,
  every one of them hands over (#135).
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
  on it. A pig running from rest is winded after 250 frames of it.
- `[exe]` **At 250 and up an unarmed pig stands WINDED**: clip 29, the stand ten
  points or under also buys — the idle picker's tests 9 and 8 (0x472210,
  `anim/idle.md`). A weapon drawn wins, test 3 before both. Standing drains it,
  so a pig that ran to 260 stands winded for eleven frames. The exe re-picks its
  idle one frame in eight and plays the clip it picks; here the stand is worn
  for as long as the test holds, as test 8's always was.
- `[gap]` **The counter's other writers are not built**: a blow's twice its
  damage, the melee's knockback, event 22 on clips 8, 15, 21, 40, 42 and 43,
  and event 36 — #254. Event 22's 50 (0x473C0F) is built on the throw's clip 19
  (`lib/game/heave.ts`) and the doorway's clip 7 (`lib/game/doorRows.ts`,
  [doors.md](doors.md)).
- `[gap]` **The turn ramp is not modelled.** The original accelerates a turn
  over eight frames to the 32/4096-of-a-circle cap that `TURN_SPEED` now is;
  here the cap applies from the first frame. A tenth of a second. Only the
  computer's fire carries the ramp, in its own hands
  ([computer-aim.md](computer-aim.md) § The fire).
- `[exe]` **The edge look-ahead is the pig's own step.** `TryMove` takes its
  candidate one `nDist` along the heading and looks for ground there
  (`movement/step.md`, steps 1 and 6: 0x478E12..0x478E69, 0x47956F), and
  `nDist` is the request scaled by the pig's record's grant
  (`movement/walk-speed.md`, 0x46AD0D; [class-records.md](class-records.md)).
  So the edge is looked for 52 ahead of a grunt's 13, 56 of a 14 and 60 of a
  15 (`lookAhead` in `src/lib/game/movement.ts`), a whole logic frame's step
  however short the frame's own.
