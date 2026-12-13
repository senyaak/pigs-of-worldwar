# The computer's jetpack

How a computer pig flies 50 JETPACK: the walk to its take-off, the take-off,
the let-go and the canopy steered to the spot. The arm is kind 0x2000's for
50, 0x446860, and the parachute's steering 0x44A1E0, each read whole
(`ai/jetpack-arm.md`). The spot is the scorer's
([computer-plan.md](computer-plan.md) § The price of the special kit); the
jetpack itself, its ride, its let-go and its canopy are the player's
([weapons/jetpack.md](weapons/jetpack.md)).

- `[exe]` **The think prices 50 with its spot and keeps it**: the spot search
  writes the point the arm flies to into the plan, and in a game of several
  players the crate it chose as the plan's `+8` (`ai/scorer-kind-2000.md`
  § Case 4, 57, and case 2, 50 JETPACK, 0x443979..0x443DA6). The search's
  `rand()` is drawn off the brain's own stream; the flight this think,
  `[ai+0x51C]`, is the brain's `flown`. `priceJetpack` in
  `lib/game/specialPrice.ts`, its call in `lib/game/plan.ts`.
- `[exe]` **The walk to the take-off**, until the walk is behind it or the
  side has been handed a crate this turn (`[ai+0x4EC]`, `[ai+0x4E0]`): to the
  point with radius 20, the plan's `+8` its search's `keep` (0x446888..0x4468D5).
  There, the plan is dropped for the next (0x4468E8..0x4468F2). With no path
  it takes off at once, the same frame (0x4468DA): on the PC every walk is
  refused ([exe-fixes.md](exe-fixes.md)), so the computer takes off from
  where it stands, and only the specs that switch the walk patch on walk.
- `[exe]` **The take-off**: the pig turns onto the bearing of the point, the
  aim to 45° (0x200) with no charge, and presses FIRE through the computer's
  fire (0x446B52..0x446BD1; [computer-aim.md](computer-aim.md)). Once flown,
  the plan answers −2 until a fresh think: one flight a think (0x446BAD).
- `[exe]` **The let-go**: the battle clock is stamped the first frame the
  jetpack has the pig (the camera's mode 0x0A, which the take-off sets,
  0x4469F5..0x446A12). More than 100 hundredths after it, FIRE again lets go
  when the point is farther than the frame before, or within 512, or the pig
  is under the ground below it + 0x600 and lower than the frame before
  (0x446A5C..0x446A88). The ground is taken under where the pig is on every
  frame, not where it took off (0x44690B..0x4469D7).
- `[exe]` **The canopy steered**: within 64 of the point no input; else by
  the bearing to the point less the pig's yaw, in 4096ths: up to 0x200 or
  above 0xE00 FORWARD, 0x201..0x600 LEFT, 0x601..0xA00 BACK, 0xA01..0xE00
  RIGHT (0x44A20B..0x44A2B3). Under the canopy LEFT and RIGHT drift the pilot
  sideways, so every word moves it toward the point
  ([weapons/jetpack.md](weapons/jetpack.md); `lib/game/canopySteer.ts`).
- `[exe]` **The landing**: with 50 still in hand the arm starts over and finds
  it has flown, so the plan is dropped (0x446ABC..0x446AE7, 0x446BAD); with
  the hand changed it thinks again with 0xC3, the shots, blows, crates and
  buildings (0x446AEA..0x446B27).
- `[exe]` **The arm answers every exe frame** from the press to the landing,
  so the seat does not mull between them: one frame of the keys is the
  hands' `keys` order (`lib/game/orders.ts`, `lib/game/actuator.ts`), and
  `jetGoing` in `lib/game/battle/machine.ts` keeps the mull off while the
  pig's own jetpack is going. The brain reads the jetpack's hold on the pig,
  `jet`, and the battle clock in hundredths, `clock`
  (`lib/game/battle/machineFacts.ts`, `state.clock` in
  `lib/game/battle/state.ts`).
- `[exe]` Every reset of a think puts the stamp, the distance and the height
  back (0x4443D2, 0x44440F, 0x444419); only a fresh one clears the walk's
  flag and the flight (0x44455E, 0x444564). `lib/game/jetpackArm.ts`, its
  rung in `lib/game/grunt.ts`.
- `[gap]` The skill just picked up, `[ai+0x4E4]`, that the landing's re-think
  writes (0x446B16) is not kept. 0x449DE0 compares the slots with the copy
  the crate's arm last took, `[ai+0x49C]` (0x449D90 has that arm as its one
  caller; [computer-walk.md](computer-walk.md) § A blow's walk and a crate's),
  and what the copy holds where no crate plan ran first is not read: the
  controller's constructor does not clear it (0x441370..0x44142F). #1242,
  after the read senyaak/pigs-disasm#926.
- `[gap]` A plan about a crate, in a game of several players, runs the arm the
  same; what the executor's head does with a crate as the plan's target is
  not read (`ai/scorer-kind-2000.md` § What is still open;
  senyaak/pigs-disasm#890).
