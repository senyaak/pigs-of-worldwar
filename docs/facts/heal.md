# Healing

- `[exe]` **The HEALING HANDS (52) take a friend at full health when a status
  is on it — poison, freeze or madness — and heal it for nothing, which takes
  the status off.** The charge is spent, no number floats, the pig sighs, and
  the bar does not say "already well". Only a CLEAN body at its ceiling is
  passed over, the charge kept. The deficit test (0x47BD53) is followed by a
  status test (0x47BD57) into the heal path (0x47BD70), inside the 52 arm;
  `Pig::Heal`'s tail clears the status (0x4680A6). `weapons/medic.md` (the
  readers of `[pig+0x3A4]`), `weapons/gas.md`. `lib/game/healing.ts`,
  `unit/healing.spec.ts`.

- `[exe]` **A press of the HEALING HANDS lights `Pig::Fire`'s ten-frame fuse,
  and clip 78 starts on the tenth step after it**: only when the fuse is out
  does the pig update call `Pig::Attack`, which starts the clip (0x46937B,
  0x46DBC3..0x46DBE2, 0x469676..0x469737). **The whole act waits for the
  clip's key-frame event 65, phase 1815 of 4096 — frame 33 of the clip's 74,
  43 steps after the press**: the search for the pig in reach and cone, from
  where the pigs stand then (0x47B8C4), the charge (0x47BD70), P_HEAL
  (0x47BE11) and the points (0x47BF40), all in that step; the clip then plays
  on to its end. Event 65's case in the event switch is the call into the
  fire routine, which runs the skill's arm (0x474DA8). A body that leaves the
  cone, or is healed, before the event is not healed and nothing is spent.
  `weapons/fire/press-camera.md` § How long it lasts, `weapons/healing-hands.md`
  § The arm 0x47B894. `lib/game/healing.ts` (`HEAL_PHASE`),
  `unit/healing.spec.ts`.

- `[exe]` **A press of the HEALING HANDS with nobody to heal is a press like
  any other until the hands land.** Nothing is looked for at the press: the
  pig mutters, the press view goes up ([camera.md](camera.md)) and clip 78
  plays to its end, and only at event 65 does the search find nobody and the
  pig say "oww". The turn goes on and 52 stays in hand, so it can be pressed
  again. `Pig::Fire` 0x469518..0x469547 asks the pig list nothing;
  `weapons/healing-hands.md` § From FIRE to the heal, § After the gesture.
  `lib/game/healing.ts` (`begin`), `unit/healPress.spec.ts`,
  `e2e/002/heal-nobody.spec.ts`.

- `[exe]` **The MEDIC kit (53) heals the pig that uses it: up to fifty points,
  never past its ceiling, and at full health it still runs when a status is
  on the pig — which takes the poison off.** Choosing it in the skill menu is
  what uses it, with no FIRE ([turns.md](turns.md)). No cone and no target. A
  kit used at full health with nothing on the pig is spent and only makes its
  sounds: the use's mutter ([pig-voices.md](pig-voices.md)) and P_HEAL. It
  lands at the END of clip 81, after the ten-frame fuse, and the kit is spent when the clip goes on. `weapons/fire/hero-five.md`, 0x47BF48
  (the cap 0x47BF8A, the status gate 0x47BF7C); the spend `skills/notes.md`,
  0x469751; the clip's end `weapons/espionage.md`, 0x473638.
  `lib/game/firstAid.ts`, `unit/firstAid.spec.ts`.

- `[exe]` **The MEDIC DART (17) heals up to forty points, never past the
  ceiling, deals no damage — and then knocks the pig onto its behind as a
  bullet does.** The heal arm jumps into the common tail of
  `Pig::HitByProjectile` past the damage and the hit counter, and the tail
  shoves the pig a rifle round's 48 along the dart's own line and plays clip
  0x27 "Bouncing on B-Hind". `weapons/medic.md` § The DART's heal: the heal
  0x4787F8, the rejoin 0x478970, the shove 0x478AA1, the clip 0x478AC4.
  `lib/game/bullets.ts` (`knockOver`), `unit/bullets.spec.ts`. It heals a corpse
  still lying as well, which then lands alive
  ([remains.md](remains.md) § A dead pig knocked up).

- `[exe]` **A HEAL WITH NOTHING TO HEAL only says "oww", when the hands land:
  P_OWW at the healer, no line on the bar, and no round of 52 spent.** Laid
  on nobody (nobody within 1024 and 45° of its facing), or on a pig at full
  health with no status, the skill-52 arm plays sound 0x4F, P_OWW, at 100/100
  at the healer and prints nothing; its debit sits on the heal path alone, so
  the healing hands are not used up. `weapons/healing-hands.md` § The arm
  0x47B894: nobody chosen 0x47C6D2, unhurt and clean 0x47C6DC, the mix
  0x47C6EC; no debit off the heal path, 0x47B894..0x47BF43.
  `lib/game/healing.ts` (`healFailed`), `audio/battle.ts` (`healRefused`),
  `unit/healRefused.spec.ts`.

- `[exe]` **The MEDICINE BALL bursts as effect row 4: a slow blue-violet ring
  and twenty blue motes, and no cloud.** The ball's destructor spawns effect
  0x60, which alone reads row 4 (VA 0x4D6424): stages F, K and L, all on frame
  1, every one with age step 1. F is the ring, born 100 over the burst at
  radius 20 and width 20, growing 75 and widening 60 a frame in (4,2,10) — the
  only ring of the table with age step 1, so it runs a hundred frames, to 7520
  units, far past the 2048 field the ball heals; only an eye under it sees it
  ([effects.md](effects.md)). K and L throw ten motes each,
  (4,1,16) and (4,1,9). The row's other authored stages (G, D, E, C, I, J) sit
  under an enable byte of 0 and stay off. `effects/rows.md` § Row 4
  (`python effects/row4.py 4`); the destructor `weapons/medic.md`, 0x4331D1.
  `lib/game/effects.ts` (`HEAL_EFFECT`), `unit/healBurst.spec.ts`,
  `e2e/002/heal-ring.spec.ts`. What the ball heals, and how far, is
  `lib/game/blast.ts` (`mend`).

- `[exe]` **A player's medic is offered no heal in a vehicle.** The skill menu
  there is the vehicle's own weapons, the pig's own 57..59 and SKIP TURN
  (0x468C26, 0x468DEF..0x468DFC; `skills/menu.md` § The builder), so only the
  computer ever uses 17, 33 or 52 from inside one
  (`weapons/heal-from-vehicle.md`). `lib/game/indoors.ts` (`choosableIn`),
  `unit/healFromVehicle.spec.ts` R1.

- `[exe]` **A computer medic lays the HEALING HANDS on from the middle of its
  vehicle, the way the hull faces.** The pig in a seat has the hull's place and
  heading (0x49A5F2..0x49A652), and the arm measures its 1024 and its 45° from
  there and makes its sounds there (0x47B894). The gesture is not seen, the pig
  being hidden, and afterwards the medic backs the vehicle off
  ([computer-vehicle.md](computer-vehicle.md)). `weapons/heal-from-vehicle.md`.
  `lib/game/healing.ts`, `unit/healFromVehicle.spec.ts` R2.

- `[exe]` **No heal reaches a pig inside a vehicle or a building**, a fellow
  passenger of the medic's included: the hands pass over it
  (0x47B8E6..0x47B90A), and its body is no candidate for the dart or the ball's
  burst (0x406A3F). `weapons/heal-from-vehicle.md` § To whom.
  `lib/game/healing.ts`, `lib/game/blast.ts` (`mend`), `lib/game/bullets.ts`,
  `unit/healFromVehicle.spec.ts` R3.

- `[exe]` **The MEDIC DART and the MEDICINE BALL leave a tank from its middle,
  not from its gun.** Taking either up lifts the gun to 45°
  (0x469228..0x469250; [barrels.md](barrels.md)), but the round leaves the
  hidden pig's hand, the pig standing at the hull's middle, along the hull's
  heading and at the pig's OWN aim (0x47A0A7, 0x47ACB0, 0x47B24E). The ball starts
  35 behind the middle and 160 over it, the dart 143 ahead and 192.5 under it, the
  hull's very bottom (`weapons/heal-from-vehicle.py`); a dart fired in the turn the
  pig got in starts 8 less to the side in the exe, which is not told apart (`[gap]`).
  `weapons/heal-from-vehicle.md`. `lib/game/seatShot.ts`,
  `unit/healFromVehicle.spec.ts` R4.

- `[exe]` **The pig's own aim outlives its seat, and is not the gun's.** One byte
  says whether the weapon is out, `[pig+0x2FD]`, and one angle is the pig's,
  `[pig+0x304]`. A draw on foot sets the angle, 45° up for a thrown weapon and level
  for a gun and for all that does not aim (0x46E7C6..0x46E7EE → 0x46A942,
  `weapons/draw-end-aim.py`), and a put-away on foot levels it; in a vehicle the draw lifts the gun to 45°
  and the put-away lowers it, and neither writes the pig's angle. The pitch keys
  move both by the same change (0x46A821, 0x46A8B6). So the first round a pig fires
  after getting in level leaves 45° under the gun it was aimed with, and one after
  the weapon was taken up again there by 45° less what the pig's angle has kept
  ([exe-fixes.md](exe-fixes.md)). Getting in and out writes nothing.
  `lib/game/ownAim.ts`, `lib/game/battle/weaponOut.ts`,
  `unit/healFromVehicle.spec.ts` R4.

- `[exe]` **The last MEDICINE BALL leaves the gun up.** The throw of a last round
  takes the weapon out of the hand itself (0x47B287..0x47B298), and every put-away
  after it asks for that byte and leaves (0x46915C, 0x4692B6): the gun stays where it
  was, into later turns, until a weapon drawn in that vehicle is put away. On foot
  the pig's own angle stays the same way, and is carried in. A charge laid, a turn's
  second mine and the calls of 58 and 59 take the weapon out of the hand too, but the
  pig's angle is level under them since the draw. The last dart's put-away finds
  the weapon out, and lowers the gun in the step it is fired (0x46A4CB..0x46A4FB); a
  mount's own shells do the same, and the pillbox's 45 and 46 at the end of the burst
  (0x479E96..0x479EC3). `weapons/heal-from-vehicle.md` § The clip runs in the vehicle.
  A hit that knocks the weapon out of the hand lowers the byte too (0x4723DE,
  0x472439, 0x472494): `[gap]`, the remake puts the weapon away there.
  `lib/game/battle/weaponOut.ts`, `unit/healFromVehicle.spec.ts`.

- `[exe]` **Both rounds can meet the tank they leave.** Nothing takes the hull out of
  the physics (0x47AC0F, 0x47B1DB), and it is asked once a frame. The dart ends in it
  when its first frame ends inside: aimed from 46° up in a TANK, from 54° in an
  AM_TANK; and on ground that lies high, where its start is cut to just under the
  bottom, at any aim over level. It also starts under flat ground, so fired level or
  down it goes on under it and heals nobody. The least throw of the ball at a level aim
  comes back off the nose of either; half the gauge is out. `lib/game/lobs.ts`
  (`meetSeat`), `lib/game/bullets.ts` (`leavesSeat`), `unit/healFromVehicle.spec.ts`
  R4.
