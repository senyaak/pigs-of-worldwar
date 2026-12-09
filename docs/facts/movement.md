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
  and no eject.
- `[exe]` **Past 200 a flying contact HURTS, and sounds like it**
  (`movement/falling.md`, `lib/game/falling.ts`): the damage arm (0x4aa010) is
  gated on the same truncated speed, and over it plays P_LAND1 at volume 90
  (0x4aa08f) before it charges the flat four points (0x4aa0a4); the ladder
  above runs after it. At 200 or under the arm does nothing at all, so a soft
  landing has only the ladder's thud.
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
- `[gap]` **Two other turns in flight are not built**
  (`movement/flight-spin.md` § The other turns): a MAD pig thrown out of a wall
  faces the way it was thrown (0x46FCAB, #537), and a flying pig landing on
  another is turned by up to 255/4096 (0x47781D..0x47785F, #769).
- `[gap]` **The fall gate is not truncated here.** `FALL_GATE` compares the
  full speed, where the arm truncates it first (0x4aa01e), so an arrival
  between 200 and 201 hurts, and sounds, here and not in the original.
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
  damage, the melee's knockback and the key-frame events 22 and 36 — #254.
- `[gap]` **The turn ramp is not modelled.** The original accelerates a turn
  over eight frames to the 32/4096-of-a-circle cap that `TURN_SPEED` now is;
  here the cap applies from the first frame. A tenth of a second.
- `[gap]` **The edge look-ahead is a grunt's step.** A pig walks at its
  record's grant ([class-records.md](class-records.md)), but the test one
  step ahead (`TryMove`) still looks a grunt's 52 out (`LOOK_AHEAD` in
  `src/lib/game/movement.ts`), where a 15's step is 60 — #348.
