# When a pig may act

One gate stands before every press of every pig, the player's and the
computer's: `Pig::MayAct` (`weapons/fire/may-act.md`, 0x467A10..0x467ABD).
`lib/game/mayAct.ts` is the gate and `lib/game/battle/mayAct.ts` reads it off
the battle; the player's press, the aim keys, the aim view and the computer's
arms all ask that one answer.

- `[exe]` **A pig may not act** while:
  - it is in the air: a jump from the frame it is asked on, a fall, a flight, a jetpack's
    ride, a canopy (0x467A28, the crouch 0x46C243);
  - its landing's clip plays, or its get-up's after a flight (0x467A35,
    0x467A41). A move key ends either at once, a turn key too (0x46AF7F);
  - it holds nothing, or 64, which nothing gives (0x467A49..0x467A56);
  - it holds 50 JETPACK with no pack on its back (0x467A58..0x467A65);
  - on foot, its weapon is still being drawn, from the pick to the draw
    clip's end (0x467A67..0x467A7C, 0x467A92..0x467AA2). One taken in hand off
    the ground, in the water or inside a mount is out at once, with no clip
    (0x4690D5..0x4690E7, 0x4691B1; `drawsAtOnce`). A skill that plays
    no draw, 53, 55, 56, 60, 61, 63 and 66, has nothing to wait for
    (`anim/draw-clips.py`, 0x493BC8);
  - it is wedged in a wall (0x467A7E) or in water (0x467A88);
  - it has pressed FIRE and the shot has not gone, or the attack's clip still
    plays (0x467AA4, 0x467AAC).

  `unit/mayAct.spec.ts`, `unit/pressGate.spec.ts`, `e2e/002/may-act.spec.ts`.
- `[exe]` **The water puts no weapon away.** None of the callers of the routine
  that does, 0x469090, stands on a water arm
  (`weapons/fire/weapon-in-hand-stamp.md`): a pig swims with whatever it held in
  its hand, may not use it there (0x467A88), and has it when it climbs out, with
  nothing to draw again. The splash (`water/splash.md`, 0x470190) ends a draw
  under way at once with the weapon in the hand (0x4702B1..0x4702E9,
  `lib/game/battle/hands.ts`) and takes the aim pose off the arms
  (0x47030A..0x470313). ACTION still
  puts the weapon away in the water, in silence. What takes it out of a drowned
  pig's hand is its dying clip's start, as on land (`damage/dying-body.md`,
  0x46F711, 0x46F72D). `unit/armedInWater.spec.ts`,
  `e2e/002/armed-in-water.spec.ts`.
- `[exe]` **The way out of the water settles the aim pose.** A step to dry ground
  puts it back on the arms (0x46BE63), and so does a lift-off whose new point is
  dry (0x46BFCF). A climb onto a thing with the water still under it does not,
  and the pig is out of the water from then on (0x46BC61..0x46BC6E): the arms
  hang, on dry ground after it too, until something else poses them. That is the
  aim moved (0x492D30, 0x492DCA), 8's own rounds, which climb (0x479CBD), another
  weapon drawn (0x46E7EE), the end of a stab or of the get-up after a flight
  (0x46E757, 0x46ECA2). A plain landing (0x46E9B2..0x46EA16) and any other gun's
  shot pose nothing. `lib/game/battle/armsPose.ts`,
  `unit/aimAfterWater.spec.ts`.
- `[exe]` **All of it holds while nobody drives, too**: the pig's update runs in every
  mode (0x4A8982). A pig sent off another it was pressed into, with the turn kept
  ([../turns.md](../turns.md)), or thrown by its own blast, swims with its weapon in
  its hand and its arms down, its draw over (0x4714AF, 0x4702B1), and has the weapon
  up ashore. At the turn's end the weapon is away before the wait sends anybody off
  (0x494466, 0x49530B). `restHands`, `lib/game/battle/hands.ts`;
  `unit/thrownArmed.spec.ts`.
- `[exe]` **A pig in a mount that stands on water is not in the water**: it is in
  state 3 or 4, whose update asks no ground (`objects/inside-update.md`,
  0x46D74F..0x46D761), so it does not swim, keeps its weapon and may fire, an
  AM_TANK's gun afloat among them, in every beat of the turn, its first and its
  last included. `lib/game/battle/swimmer.ts`, `unit/armedInWater.spec.ts`,
  `unit/mountOnWater.spec.ts`.
- `[gap]` **An empty-handed swimmer has a clip of its own in the exe**: 5 with a
  model in the hand, 6 without (`water/splash.md`, 0x470289..0x4702A3), asked
  again at each step it swims (0x46C26E..0x46C2DB), so a weapon put away in the
  water changes it. Here every swimmer wears 5:
  [#1780](https://github.com/senyaak/pigs-of-worldwar/issues/1780).
- `[exe]` **The pause is not a test of ours**: the exe's first one is the game
  state 8 (0x467A1A), and here nothing presses, aims or thinks in the pause.
- `[exe]` **A refused press is lost.** The key held through the refusal starts
  nothing when it ends; it has to come up and go down again (0x493739).
  `fireButton`, `lib/game/battle/firing.ts`.
- `[exe]` **And so is the charge.** The press handler asks the gate on every
  frame the gauge fills, before it looks at the button: a pig thrown off its
  feet mid-charge throws nothing, its gauge empties (0x49376D), the turn's
  clock runs again (0x493752) and the turn is still its own, the fire routine
  (0x493E40) never having run. `refuseCharge`, `lib/game/battle/firing.ts`;
  a gauge weapon is counted as used at the release, `useWeapon`.
- `[exe]` **The gauge itself holds nobody.** No test reads it, and the shot
  pending rises at `Pig::Fire` (0x469374), which the release calls.
- `[exe]` **A press that goes to what the pig has out is not asked.** A parked
  grenade, a ridden jetpack, a guided missile in flight take the press before
  the pig does (0x494829, 0x494839). `elsewhere`, `lib/game/attack.ts`.
- `[exe]` **The aim keys do nothing** for a pig that may not act (0x46A803),
  and **the aim view stays off the sights**: the view key then shows the throw
  camera whatever the gun (0x492DF1, 0x492E3D → 0x492E7A;
  `weapons/fire/aim-camera-held.md`). `lib/game/sights.ts`.
- `[exe]` **The computer waits.** An arm refused answers no FIRE that frame and
  asks again on the next: the shot ([../computer-aim.md](../computer-aim.md)),
  the blow (0x444FA5), the mine and the charge (0x446367), the step after a
  heal and the give-up ([../computer-walk.md](../computer-walk.md),
  [../computer-plan.md](../computer-plan.md)). `mayAct` in `lib/game/ai.ts`.
- `[gap]` **Putting a weapon away has no clip here**: the exe plays the draw
  backwards and refuses to its end, the remake empties the hand at once and
  refuses by the empty hand. When the weapon goes away is
  [#1009](https://github.com/senyaak/pigs-of-worldwar/issues/1009).
- `[gap]` **The get-up is clip 10's length after every landing**: after a
  flight the exe has clip 40 too, which is
  [#903](https://github.com/senyaak/pigs-of-worldwar/issues/903).
