# The computer's aim

How the computer works out its aim, whether it takes the shot, and how far
the shot strays from that aim. Whom it shoots
and with what is [../ai.md](../ai.md); how it walks to shoot is
[computer-walk.md](computer-walk.md).

## There is no level

- `[exe]` **No screen offers a difficulty, and the computer's controller is
  built without one.** Its constructor keeps the nation and nothing else, and
  none of the level-setup bytes is read by its code (`ai/aim-error.md` § The
  controller is built without a level, 0x441370, 0x4413AC; § What was
  searched for a level setting).
- `[exe]` **The computer's one skill is its aim error.** Once the aim is
  solved, the charge, the pitch and the bearing each get a random push, and
  one divisor sizes all three (`ai/aim-error.md` § 0x446DF0, the error).
  `lib/game/aimError.ts`, applied by the brain's shot in `lib/game/grunt.ts`.

## A gun is aimed straight, and taken only on a clear line

- `[exe]` **The computer does not search a gun's aim.** For a gun, skills
  6..18, 45 and 46, its aim solver points the shot at the target's body: the
  bearing to it, the pitch of the straight line to it, and a full charge
  (`ai/aim-solver.md` § The straight branch, 0x415767, 0x4157F3, 0x4157F7).
  `lib/game/gunLine.ts`, `gunAim`. The fire turns and pitches onto that
  bearing and pitch (§ The fire).
- `[exe]` **It keeps the shot only when two unseen test flights of that aim
  pass** (0x41587D, 0x4158B5..0x4158C3; `ai/aim-solver.md` § The flight
  0x415E30, § For an unaimed weapon). Both fly at the gun's real speed, 299 a
  frame for a speed-300 gun, straight for its life and then falling under
  gravity 10. A flight stops at the first frame end under the ground plus its
  margin, outside ±16384, or under the target's height after having been at
  or above it. The margin is the shot's collider's `[collider+0xC]` made whole
  plus 32 (0x415F59..0x415F64, 0x4161C5; `ai/aim-solver.md` § For an unaimed
  weapon): 48 for a bullet's null point, 96 for the sphere of 14 FLAME THROWER
  and 46, 87 for the box of 15 ROCKET. `lib/game/gunLine.ts`, `groundMargin`.
  - The first must stop no nearer the shooter than the target. So a rise of
    the ground under the line, or a target past the gun's straight range,
    declines the shot: the level RIFLE reaches 33 × 299 = 9867, worked from
    the loop.
  - The second also tests, from its 6th frame end on, the pigs, boxes and
    crates filed in the 3 × 3 block of 2048-unit grid cells round the
    shooter's cell, and must stop no nearer than √(d² − 256²). Something
    standing where a frame end falls in that band declines the shot — the
    target itself too, when a frame end lands on the near side of its box.
    Anything nearer than the 6th frame end, or filed beyond the block, is shot
    through. A pig in a building or a vehicle, or hidden, is never found.
  - A frame end meets a pig or a box by the pair test of the shot's shape
    with a box, the shape standing still (`ai/aim-solver.md` § When flight 2
    stops in a box): a bullet's point when it is inside the box or on a face,
    every face counted (0x403ED0, its static test 0x4063A2..0x40640C); the
    sphere of 14 and 46 when it comes within 64 of a face, out to a square
    past the edges (0x404200); the box of 15 when the two boxes overlap
    (0x402610), flying level in the pose it was fired in (0x432371). Only a
    thing whose centre is within its own corner radius plus the shot's is
    tested at all (`movement/sweep.md` § The candidates, 0x406985..0x406A36),
    which keeps the sphere off a box's far corners.
- `[exe]` A declined shot is given up: the kind-1 arm answers −2
  (0x445C93..0x445C9A) and the turn drops the plan for the next in its list
  ([computer-plan.md](computer-plan.md)). The brain tests once a plan, from
  where the walk left the pig (`lib/game/grunt.ts`). None of it is seen: the
  shot actually fired flies as `lib/game/bullets.ts` has it.
- `[exe]` **The points are the pigs' bodies, 160 over their feet** — inside a
  building or a vehicle the first is its barrel's hinge
  ([computer-plan.md](computer-plan.md) § A shot from a mount) — and a
  pig on the line is its box: 80 either side along x and along z, never
  turned, and 160 above and below the body (`Pig::Pig` resizes it to 160 ×
  320 × 160 at 0x466F19; `Pig::GetGroundY` puts the body 160 over the ground,
  0x479878; `movement/collision-box.md` § A pig's box, § Where the box
  stands). `lib/game/aiGround.ts`, `exeBodyY`; `lib/game/gunLine.ts`,
  `lineWorldFor`.
- `[exe]` **A ramp on the line** is its turned plank, met like any box
  ([bridges-and-ramps.md](bridges-and-ramps.md)).
- `[gap]` **What is awake during the test**: the exe steps every awake body
  with the second flight (`ai/aim-flight-awake.md`); the flights here treat
  the world as standing still. Owned by #833 (R2, a flying body carried
  along its flight for the length of the check).

## A throw is searched, and taken only when it lands

- `[exe]` **The computer searches a throw's aim** (`ai/aim-solver.md` § The
  lobbed branch, 0x4158D2..0x415BC6). Every weapon whose row's +0x10 is not
  1 — the grenades, the shells, the MORTAR — is aimed by flying the held aim
  unseen (§ The flight 0x415E30) and nudging the pitch or the charge by a
  step it halves each try, the best landing kept: a flight worse than the
  best goes back to it before the nudge (the probe 0x415C00,
  0x415C9B..0x415CDE). `lib/game/lobSolver.ts`, `solveLob`; the flight
  `lib/game/aimFlight.ts`.
  - The bearing is the one to the target, never searched; 20, 31, 32,
    40..42 and 47 have the target raised 1000 first (0x415784..0x41579D).
  - First full charge at 45°, one charge probe from a step of 0x7FF. Still
    at full charge after it, the throw fell short at its longest reach and
    goes straight to the check (0x4158E7..0x415935).
  - Then 28 MORTAR: full charge, pitch 0x300, pitch probes from 0x80, then the
    check (0x415ADC..0x415B12). A target over 0x800 higher with the pig not
    in a building: charge 0xFF0, pitch 0x300, pitch probes from 0x80.
    Anything else: charge 0x870, pitch 0x1E0, charge probes from 0x438
    (0x41593B..0x4159CE).
  - Still more than 256 off: up to two charge probes of 0x50; then pitch
    probes from 0x10, and the pitch moved by the last step with one more
    probe (0x4159D0..0x415AD5).
  - A charge probe takes the step off when the flight came down past the
    target and adds it when short, cut to a multiple of 80 and at most
    0xFFF; its step halves to a multiple of 80 and ends under 0x50
    (0x415D3F..0x415DA2, 0x415DE8..0x415E1A). A pitch probe above 45° pitches
    up for a long flight and down for a short one, at 45° or under the other
    way round (0x415DA4..0x415DD4).
- `[exe]` **The check**: the last flight within 256 of the target across the
  ground, the aim held — the last probe's, after its nudge — flies once
  more with the object test on its 6th to 25th frame end, and must land
  within 256 too (0x415B14..0x415B73). Otherwise the solver answers 0.
- `[exe]` **A lob flies the gun's test flight with gravity from its first
  frame**: its row's body carries gravity from birth, so the life never
  matters (`weapons/fire/past-its-life.md` § Kind by kind). It stops on the
  same frame ends as a gun's: under the ground plus its margin (96 for a
  grenade's sphere), out of the cube, or under the target's height after
  being at or over it.
- `[exe]` **With no landing, the plan of kind 1 is given up** (−2,
  0x445C7A..0x445C9A) for the next in the list; the late drop's kind 0x20000
  throws the held aim anyway (0x445766..0x445797), but gives up 52 HEALING
  HANDS, aimed on the grenade's row, for the next (0x44576A..0x44577E;
  `ai/late-drop.md` § 52 HEALING HANDS through the aim). `lib/game/grunt.ts`.
- `[exe]` **The search starts where a gun's line does**: at the pig's body on
  foot, at the barrel's hinge in a mount
  ([computer-plan.md](computer-plan.md) § A shot from a mount).
- `[gap]` **What the throw is aimed at** is the target's body: a shot's aim at
  the middle of the target's group is
  [#905](https://github.com/senyaak/pigs-of-worldwar/issues/905). 33 MEDICINE
  BALL at a friend among enemies is aimed at that middle
  ([computer-plan.md](computer-plan.md) § Where the medicine ball is aimed).
- `[gap]` **The yield**: each probe of the exe may run one battle step first
  when the computer's step time has passed (0x415C3F, `scale/frame-rate.md`
  § The computer's yield); the search here takes no battle time.

## The divisor

- `[exe]` It starts at 8 minus the shooting pig's TIER, the rung of its career
  ladder: a GRUNT 0, each career's three rungs 1, 2 and 3, COMMANDO 4, the
  three heroes 5, 6 and 7 (the table 0x4C2F10, read at 0x446E31;
  `lib/game/ranks.ts`, `tierOf`).
- `[exe]` **In any game of more than one side every computer pig counts as
  tier 2**, whatever its rank (0x446E3C..0x446E47). A skirmish always has at
  least two.
- `[exe]` An AIMED weapon — skills 19..34, 39..44 and 47..49 — adds one step
  per 3072 units of range and takes one off per four map ids
  (0x446E66..0x446E82), then floors it at 2 (0x446E84). 28 MORTAR adds 5 on
  top (0x446E8E). The range is the distance from the shooter to the target,
  height and all. The map id is the map name
  table's index, 0 for a name it lacks (0x42CA87..0x42CA8C).
- `[exe]` So in the campaign a GRUNT on ROAD (map 0) at close range aims at
  8, and its pigs aim better the higher their rank and the higher the map's
  id, which is not the campaign's order. In a skirmish every map's id is 24
  or more, so an aimed shot is at the floor, 2, unless the target is very far
  off (`ai/aim-error.md` § What that makes the error in a skirmish).
- `[exe]` **On the campaign's second lap there is no error at all**: the
  battle setup raises `[ai+0x509]` on the campaign enemy's controller when
  the player's lap byte is above 0 (0x430A13..0x430A25), and the step returns
  before anything is drawn (0x446DF5; `ai/aim-error.md` § The second lap). The
  remake carries the flag as `Game.secondLap`, set when the campaign's lap
  byte is above 0 ([campaign-lap.md](campaign-lap.md);
  `unit/grunt.spec.ts`, #706 R3).

## The pushes

- `[exe]` For a divisor `e`, each push is drawn and then given a sign by a
  coin: the charge by `e` plus 64 times a draw of 0..e−1, the pitch by `e`
  plus twice one, the bearing by `e` plus three times one (0x446E97,
  0x446EDD, 0x446F63). At 2: the charge ±2 or ±66 out of 0xFFF, the pitch ±2
  or ±4 and the bearing ±2 or ±5 out of 4096 a turn. At 8: ±8..±456,
  ±8..±22 and ±8..±29.
- `[exe]` A charge pushed past 0xFFF is 0xFFF, and so is one pushed below 0:
  the clamp compares unsigned (0x446EC9..0x446ED4).
- `[exe]` The pitch of 28 MORTAR stays at 45° or above (0x446F48), which the
  engine's own floor holds (`lib/game/aim.ts`, `FLOOR_LOB`). A pig in a
  building has its pitch cut at 45° (0x446F2F;
  [computer-plan.md](computer-plan.md) § A shot from a mount).
- `[exe]` **An unaimed weapon, a gun, takes a smaller error**, the light
  branch: 2 times in 3 (1 in 2 for a SCOUT) the pitch and the bearing are each
  moved by half of `8 − tier`, truncated, up or down on a coin of its own; the
  charge is not touched, and the third time there is no error
  (0x447046..0x4470E0; `ai/aim-error.md`). `lib/game/aimError.ts`,
  `lightPushes`. Built for a pig inside a building or a vehicle: one draw of
  the brain's stream, or three. On foot it is the gap below.
- The draws come from the brain's own stream, seeded off the battle's seed
  (`lib/game/ai.ts`, `roll`), never `Math.random`
  ([code-layout.md](code-layout.md)). The error is rolled once a turn for the
  weapon it is rolled for, and again after a re-plan on a target that moved
  ([computer-plan.md](computer-plan.md) § When the target has moved).

## The second press

- `[exe]` **The computer sets off only the shot parked on its pig, and only
  one whose row carries the hand-detonate flag.** Its second press answers
  nothing with no shot in the pig's parked pointer, or with one whose flag
  is clear — a doused grenade's included, the douse clearing it — and
  otherwise measures that shot against the point it aimed at
  (`ai/executor-arms.md` § 0x449E40: the second press;
  `weapons/fire/water-douse.md`, 0x437D44). So it is the pointer the
  player's press goes to (0x494829, [weapons/airburst.md](weapons/airburst.md)),
  not what is in the air: an AIRBURST's sub-shells falling owe it no press,
  and a turn the throw spent is done for the seat. `detonatorShot` in
  `lib/game/battle/machineFacts.ts`, read by the brain's facts and the seat's
  mull (`lib/game/battle/machine.ts`); `unit/armedParkedShot.spec.ts`.
  When the brain presses inside that is still its own window
  (`lib/game/grunt.ts`); the exe's is the gap below.
- `[exe]` **A thrown grenade is never "down" to the computer.** Nothing
  stills it ([weapons/lob-bounce.md](weapons/lob-bounce.md)), and the exe's
  end-of-turn wait holds while a projectile is live in state 0..2 or 4..6 —
  a grenade on its fuse is in state 1 (`turns/aftermath.md` § `0x436DD0`,
  0x436DE5..0x436E00). So a throw with no planned press is watched until it
  leaves the list, pressed only inside the brain's own window on a foe.
  `lib/game/grunt.ts`;
  `unit/grunt.spec.ts` (#569).

## The fire

- `[exe]` **The computer works the player's keys, a frame at a time**
  (`ai/fire.md` § The routine, 0x448A60). With the aim solved and pushed, it
  answers each exe frame's input word, and the hands carry it out as one
  order: `lib/game/fireStep.ts`, the `shoot` order of `lib/game/actuator.ts`,
  given by the brain's shot (`lib/game/grunt.ts`). The bearing is
  `[ai+0x116]`, the solver's word less the error's push, masked to 0xFFF
  (0x446D6B); the pitch `[ai+0x114]`; the charge `[ai+0x112]`, a throw's
  solved one or the aim step's preset 0xFFF (0x446D3D), pushed.
- `[exe]` **Swimming, it makes for the shore before anything else.** The
  fire's first test is the pig's clip, 5, 6 or 0x4A (0x448AB2, 0x470160):
  in the water, off its bearing or not, with FIRE held or not, the first
  frame runs `Pig::MakeForShore` on the pig and raises the latch
  `[ai+0x500]` (0x448ACC..0x448AE1), and every frame after it answers
  nothing while the pig swims (0x448AC1). The first frame out lets the latch
  down and clears the aimed flag (0x448AE4..0x448AFF), so the arm aims again
  from the shore (0x445710, 0x445BE5, 0x445CFA; `ai/fire.md` § 1): the
  gun's test flights fly again, a throw is searched again. The swim set no
  stamp, so the fire after it still stands its second. Every reset lets the
  latch down (0x4446E7). The arms test no clip before the aim
  (`ai/shot-arm.md` § The walk, and the aim), so a pig in the water aims
  from there and the fire swims. The walk is the one the charge arm and the
  line use (`lib/game/walkHome.ts`, `makeForShore`). `lib/game/fireStep.ts`;
  the `shoot` order (`lib/game/actuator.ts`), its `reaim` end;
  `unit/computerFire.spec.ts`, `unit/shoreWalk.spec.ts`. A pig whose class
  drowns never reaches it: the brain's own shore rung runs first (#1354,
  [computer-walk.md](computer-walk.md)).
- `[exe]` **Then it turns.** Off by more than 31 of 4096 on foot, 1 in a
  building and 5 in a vehicle, it holds the turn key the shorter way round
  (0x448B18..0x448BD7), and the key's accumulator turns it 4 on the first
  frame and 4 more each frame to 32 (0x4929DE, 0x492BF5); a frame without the
  key, or with the other one, starts it again at 4. On foot, 4..31 off, one
  exact analogue step puts it on the bearing (0x448C38), so it faces within 3
  (0x448C22), usually exactly. A vehicle compares the barrel's world heading,
  both sides shifted a quarter and masked (0x448B33, 0x43EB70); on foot the
  two are compared unwrapped (0x448B99). A gun turns a quarter of the request
  and a hull half of it (`lib/game/gunTurn.ts`, `lib/game/drive.ts`). The
  bearing is tested on every frame, FIRE held or not: a frame that turns
  instead lets FIRE go.
- `[exe]` **A gun or a hull that does not turn sends the pig out.** In a
  building or a vehicle, each frame past the tolerance compares the pig's own
  yaw with the one it kept, `[ai+0x50C]`: a changed one is kept, an unchanged
  one counts `[ai+0x510]` up, and on the twelfth unchanged frame the fire
  gives the shot up for the get-out arm with the shot's record, 0x445130 from
  a building or 0x4452C0 from a vehicle (0x448BE8..0x448CA0; `ai/fire.md`
  § 2). The count is never cleared by a change, only by a think's reset with
  the stamp (0x44446B, 0x444475), so it lasts the decision across the fires
  given in it. A tent or a shelter never turns (0x4402CC). The get-out asks
  for the door with nothing in hand, and with something in hand answers
  nothing and the fire runs again (0x445175, 0x44517F..0x44518E;
  `ai/executor-arms.md` § The arms, kinds 0x100 and 0x400).
  `lib/game/fireStep.ts`; the `getOut` end of the `shoot` order
  (`lib/game/actuator.ts`, `FireEnd`) and the brain's door
  (`lib/game/grunt.ts`, `lib/game/leaveArm.ts`). The exe's yaw is whole; the
  remake's heading is compared as it is, which any turn moves and a mount
  that does not turn leaves exactly.
- `[exe]` **Facing, it takes the weapon** (0x448CC8): it turns with whatever it
  held. The brain's aim, the gun's test flights and the throw's solve, comes
  before it, so a plan given up there never took the weapon.
- `[exe]` **Then it stands one second**: 25 frames from the stamp `[ai+0x44C]`
  (0x448D0B..0x448D3A). Only a think's or a re-think's reset clears the stamp
  (0x4443FD), so the second is waited once a decision; a fire given again in
  the same decision does not wait (`wait` on the order), unless no fire of it
  got as far as the stamp — a swim, a mount that did not turn — and then the
  hands stamp and wait as the exe does (`lib/game/actuator.ts`). While FIRE is held
  it is skipped (0x448D01).
- `[exe]` **Not while it may not act.** With the weapon in hand and
  `Pig::MayAct` false, the wait and the pitch are skipped (0x448CF4 →
  0x448DDA): no stamp is set, and the room test and the gauge answer 0, the
  step back, a re-aim or a release; FIRE itself is asked of `Pig::MayAct`
  again and refused answers 0 (0x448E97 → 0x448EB6; `ai/fire.md` § 3). On
  foot the draw holds it from the take to the clip's end
  (`weapons/fire/may-act.md`, 0x467A67..0x467A7C, 0x467A92..0x467AA2), so
  the second is counted from the end of the draw and nothing is pressed
  inside it. The gate is the player's own
  ([weapons/may-act.md](weapons/may-act.md)), and a filling gauge holds
  nothing.
- `[exe]` **Then the pitch**: the aim keys while it is more than 16 off
  (0x448D99), on the engine's own accumulator, 2 up to 32 a frame
  (`lib/game/aim.ts`), and one exact analogue step 6..16 off
  (0x448DBF..0x448DCA; `lib/game/sights.ts`, `nudge`); within 5 (0x448DBA)
  it goes on (0x448DDA). Both sides are shifted a quarter
  and masked, so a pitch below level compares with one masked above 0xC00
  (0x448D90). A pitch the weapon's or the mount's clamp refuses is never met,
  and the turn ends on its clock (`ai/fire.md` § 4).
- `[exe]` **16 GUIDED MISSILE is never fired under about 44.6°**, a defect of
  the exe built as it has it ([exe-fixes.md](exe-fixes.md)). The solver aims
  it as a gun, along the line to the target (0x4157A3..0x4157F3), and nothing
  raises that pitch for 16; the exe raises it to 0x200 for 28 MORTAR alone
  (0x4457A1, 0x446F48). But with 16 drawn the aim is lifted to 0x200, 45° up,
  at the draw's end, and floored there by every aim key after it
  (0x46E7EE → 0x46A86D..0x46A88A; `lib/game/aim.ts`, `clampAim`). So against
  a target less than about 44.6° above the pig (a pitch under 0x1FB) the fire
  answers an aim key on every frame and never reaches its press (0x448DBA):
  the pig stands with the launcher at 45°, the late drop is barred with a
  skill in hand (0x44169B), and the turn ends on its clock (0x48FFEB →
  0x494430). With the same target its next turn prices the same shot again.
  At 44.6° or more the aim rises onto the solved pitch and the missile is
  fired along it once within 5 (0x448D99, 0x448DBA); the computer never steers
  it (`ai/guided-missile-aim.md`). Built by the core as it stands
  (`lib/game/grunt.ts`, `lib/game/fireStep.ts`); its patch, off, is
  `guidedPitch` (`lib/game/guidedPatch.ts`). `unit/computerGuided.spec.ts`
  (#684).
- `[exe]` **An unaimed weapon closer than 300 to its target steps back
  first.** Past the pitch, a weapon outside the AIMED set — the guns, 45, 46,
  the jetpack — under 0x12C from the controller's target `[ai+0x3C4]` by
  0x4A8800 (0x448DE2..0x448DFB) latches `[ai+0x508]` and answers the step
  back 0x44A9E0(record, 0) (0x448E02..0x448E15): BACK, with the coin's turn
  bit `[ai+0x504]` when the tile 768 behind is shut, and a re-think with the
  blows when the pig's own tile is water, a wall or a mine
  (`lib/game/stepBack.ts`). The bearing and the pitch are still tested first
  on every frame. The first frame at 300 or more with the latch up clears it
  and the aimed flag and answers 0 (0x448E18..0x448E39), so the shot's arm
  aims again from there and the gun's test flights fly once more. The `back`
  word of `lib/game/fireStep.ts` is walked by the `shoot` order frame by
  frame; its `rethink` and `reaim` ends go to the brain
  (`lib/game/grunt.ts`), which tosses the coin when it gives such a shot.
- `[exe]` **Then FIRE.** An AIMED weapon holds it and lets go on the first
  frame the gauge is within 0x4F of the charge (0x448E44..0x448E91), so the
  shot leaves at the charge rounded down to the gauge's step of 80, raised to
  a quarter by the fire routine (`weapons/fire/gauge.md` § 2, 0x493E63;
  `lib/game/gauge.ts`, `leavesWith`); a charge of 0x4F or less is never
  pressed. Any other weapon gets FIRE at once (0x448E54..0x448E94). The
  release counts the press `[ai+0x45C]` (0x448E5A); from then on the arm calls
  the second press (§ The second press) instead of the fire.
- `[exe]` **The gauge the fire reads climbs 0x50 whole once an exe frame**,
  the press's own frame first, and the release's adds nothing
  (0x493812..0x493822, 0x493AD8..0x493AE1, 0x4937B7 → 0x493B46; `ai/fire.md`
  § 6), so the first reading within 0x4F of the charge is the largest
  multiple of 80 not above it: a wanted 0x6E0 leaves at 0x6E0, 0x700 at 0x6E0
  and a full 0xFFF at 0xFF0. The battle's gauge steps on its own exe frames
  inside the engine's 60 steps a second ([weapons/gauge.md](weapons/gauge.md)),
  and the hands read it once theirs, one step apart at most, so every reading
  is the last one plus 80.

## Not built

- `[gap]` **The light branch on foot** (§ The pushes). The guns 6..18 a pig
  fires on its feet take it too (`ai/aim-solver.md` § For an unaimed weapon);
  here they carry no error:
  [#1758](https://github.com/senyaak/pigs-of-worldwar/issues/1758).
- `[gap]` **A shot from a vehicle with no barrel.** The exe writes no start
  for the aim there (0x49C56E) and its fire reads through the missing barrel
  (0x43EB80; `weapons/heal-from-vehicle.md` § The computer's aim with 17 and
  33, from a vehicle); here the aim starts at the pig's body (`shotStart` in
  `lib/game/shotAim.ts`). What the exe's aim starts from is to be read:
  [senyaak/pigs-disasm#1069](https://github.com/senyaak/pigs-disasm/issues/1069).
- `[gap]` **The second-press window** `[ai+0x488]`, which this routine also
  sets and whose one reader is 0x449EF6 (`ai/aim-error.md` § `[ai+0x488]`).
  Its ESTU arm reads `[ai+0xE4]`, whose writers are not read (§ Open).
- Whether a saved army brings the second-lap flag into a skirmish is not
  read (`ai/aim-error.md` § Open): the remake's skirmish has it down.
