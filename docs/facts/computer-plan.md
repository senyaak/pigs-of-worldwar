# Which plan the computer makes

What a computer pig decides to do with its turn: the deeds it lists, the price
of each, and the order they are tried in. Whom it goes for is
[computer-target.md](computer-target.md); how it walks and aims is
[computer-walk.md](computer-walk.md) and [computer-aim.md](computer-aim.md).

## The list

- `[exe]` **A think lists every deed the pig could do**, kind by kind in the
  lister's order: the target once more, into each other building, out of its
  own, into each other vehicle, out of its own, each crate, a blow, the late
  drop's shot or heal, a shot, a heal, each enemy, the special kit
  (`ai/skill-choice.md` § The lister 0x441A00, kind by kind). The think's mask
  is 0x27D3 (`ai/walk.md` § The think, 0x441895). `lib/game/lister.ts`.
- `[exe]` On foot a blow is a slot of 1..5, a shot a slot of 6..32, the
  special kit 34..38, 50, 51 and 57..59, each with an amount, at an enemy; a
  heal is 17, 33 or 52 for a hurt pig of its side, listed by classes 11..13
  only, and for itself only 33. Inside a building or a vehicle a shot is a
  cell of the mount's magazine, never the pig's own slots, and the special kit
  only 57..59 (`ai/inside.md` § What the lister offers a pig inside).
- `[exe]` **No arm lists 53, 54, 55 or 56**, so the computer never uses
  SHOCKWAVE or its MEDIC kit (0x441D8C, 0x441F88, 0x442118, 0x44230E).
- `[exe]` **Each deed is priced, and one priced above 0 is kept**, sixteen at
  most: the first sixteen in the lister's order (`ai/plan-list.md` § The list
  and its order, 0x443F7F, 0x4423CE..0x4423D5). `lib/game/planList.ts`.
- `[exe]` **The list is sorted highest price first** by the C runtime's
  quicksort 0x4AEBE0 with the comparator `b − a` (0x441960). That sort keeps
  no order among equal prices: with every price equal the head is the second
  deed listed for 2..8 deeds, and the listed place 4, 5, 5, 6, 6, 7, 7, 8 for
  9..16 (`ai/scorer-sort.py`). `lib/game/qsort.ts`, the sort the enemy list
  shares ([computer-target.md](computer-target.md)).
- `[exe]` **The head is the plan**; a head whose price word, its low 16 bits,
  is 0 is none (0x4419E2..0x4419E6).
- `[exe]` **With no target the lister lists nothing.** On the target 0 it
  runs the picker first (0x441A62..0x441A70), and when the picker finds
  nobody it answers before any kind is listed (0x441A83..0x441A97;
  `ai/rethink-no-target.md` § A re-think that starts with 0). A re-think on
  the target 0 starts afresh, as the turn's first think does (0x4444AA); with
  nobody to pick it reads the target's state through 0 and the program ends
  (0x44477C), an exe defect with a patch ([exe-fixes.md](exe-fixes.md); #822).
  `lib/game/lister.ts`; `rethink` and `rethinkFresh` in `lib/game/grunt.ts`;
  `unit/lister.spec.ts` and `unit/grunt.spec.ts` (#1336).
- `[exe]` An empty list with a pig of its own side as the target turns to the
  head of its enemy list and thinks again; with an enemy, or no target, the
  turn ends in SKIP TURN (`ai/walk.md` § The think, 0x4418B5..0x441929;
  `ai/late-drop.md` § An empty list). `lib/game/grunt.ts`.
- `[exe]` **An empty enemy list's head is 0**, stored all the same
  (0x44948E..0x449496): the think answers nothing that step, and the next
  step's think lists on no target, its picker taking again a friend still
  poisoned or at 60% or less (`ai/plan-list.md` 4; 0x4497A0). So an ORDERLY,
  MEDIC or SURGEON with such a friend it cannot heal, and no enemy to target,
  stands until its turn's clock runs out; once no friend needs it, the turn
  ends in SKIP TURN (0x4418C9 → 0x441914). `emptied` in `lib/game/grunt.ts`
  (#1336).
- `[exe]` **How a turn with no plan left ends**: the give-up's last step asks
  for 55 HIDE when the pig is of class 8, 9 or 10 (SCOUT, SNIPER, SPY) and on
  foot, and for 65 SKIP TURN for any other class or for those three inside a
  building or a vehicle (0x44A0CE..0x44A118). The request itself fires 55
  (0x4906A7; [turns.md](turns.md)). With 65 in hand it presses FIRE once more
  than 100 hundredths have passed since the last step that asked, and `Pig::MayAct` agrees (0x44A11B..0x44A154; `ai/late-drop.md`
  § An empty list; `ai/inside.md` § A failed plan, and the give-up, step 4).
  Every way out of plans ends there, the late drop's included. The three
  classes carry 55 unlimited in their own kits and in the family record 20
  (`lib/game/kits.ts`). `lib/game/giveUpStep.ts`.
- `[gap]` **A shot, a blow, a heal, a crate, the late drop's list, getting
  into or out of a building or a vehicle and the target once more are priced
  and asked.** The special kit is priced (§ The price of the special kit) but
  the think asks only the charges and the jetpack, whose arms are built; the
  rest is not kept: a kept plan with no arm stops the brain, and a computer
  pig uses none of 34, 51 or 57..59. Getting in, getting out and the target
  once more are carried out ([computer-walk.md](computer-walk.md)).
- `[exe]` **The target once more, kind 0x10000, is a flat 10000**, kept while
  the list has room (`ai/scorer-arms.md` § Kinds 0x10000 and 0x20000,
  0x443E1C..0x443E21 → 0x443F5F). `TARGET_PRICE` in `lib/game/targetArm.ts`.

## A shot from a mount

- `[exe]` **The aim starts at the barrel's hinge**, where the barrel is hung on
  its building or vehicle ([barrels.md](barrels.md)), cut to whole numbers:
  0x4405D0 hands it for a building (0x445966 in kind 1's arm, 0x4455AC in kind
  0x20000's), 0x49C560 for a vehicle (0x4459AE, 0x4455BE;
  `ai/mount-pitch.md` § The pitch each mount is handed). The bearing, the
  pitch, the unseen test flights, a lob's search and the range the error reads
  all start there. The mount's own round leaves from the barrel's tip, a
  building's 39..46 from 0x440680, a vehicle's 47..49 from 0x49C610; 17 and 33,
  aimed from a vehicle's hinge too, leave from the pig's hand
  (`weapons/heal-from-vehicle.md`). `shotStart` in `lib/game/shotAim.ts`;
  `unit/computerPillbox.spec.ts`.
- `[exe]` **The aim is solved once a plan**, with the mount as it then stands,
  and held (`[ai+0x111]`): the mount's turn onto the bearing takes the hinge
  along and the aim is not solved again. A pillbox's hinge is 320 out from its
  middle, so the same target is solved at a bearing and a pitch that go by which
  way the pillbox faced before it turned.
- `[exe]` **The pitch of a pig in a building is cut at 0x200, 45°**: by the
  error step after its push (0x446F2F..0x446F44, 0x4470E7..0x447101), and by
  kind 0x20000's arm whatever the error did (0x4457BB..0x4457CB). Two paths of
  kind 1 skip it: the light branch's draw with no error (0x44706F) and the
  campaign's second lap (0x446DFD). A pitch over 0x205 is then never met, and
  the turn ends on its clock with the barrel at its stop
  ([exe-fixes.md](exe-fixes.md)). Nothing cuts a
  vehicle's. `cutInBuilding` in `lib/game/aimError.ts`; `unit/grunt.spec.ts`.
- `[exe]` **Nothing holds the pitch from below**, so a PILLBOX's gunner whose
  target is more than 45° under the hinge, as the pillbox faces when he aims,
  aims down to the end of the turn and does not fire that shot
  ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **A gunner in a mount steps aside for no friend**: what stands in his
  line is the second test flight's to find (0x41588A), and the shot is given
  up.

## When a plan cannot be done

- `[exe]` **An arm that gives its plan up moves the list on one**: the next
  entry is the plan (`ai/walk.md` § The turn, 0x4416E4..0x441729). The kind-1
  arm gives a gun shot up when the aim's test flights fail
  ([computer-aim.md](computer-aim.md)).
- `[exe]` **The heavy family tries once more before it gives a shot up.** A
  GUNNER, BOMBARDIER or PYROTECH on foot in a game of one player whose aim
  found no solution (`ai/shot-arm.md` § The heavy family's second try,
  0x445CEE..0x445D9E; `lib/game/heavyFamily.ts`):
  - not yet walked for this plan, it calls the walk once (0x445D28) and on the
    next step drops the shot without aiming again (0x445C8F..0x445C9A), an
    exe defect ([exe-fixes.md](exe-fixes.md)). With a path that is one frame
    of the walk's keys, which leaves `[ai+0x47C]` clear, so the next shot
    whose aim fails walks a frame again; with none, every walk on the PC, it
    is a step with nothing, and a point chosen sets `[ai+0x47C]`
    (0x447D48..0x447D7A);
  - walked already, it aims again at once from the same place at the same
    point, which answers the same, and drops the shot (0x445D37..0x445D88).

  Any other pig drops the shot at once (0x445CEE → 0x445C8F). Pinned by
  `unit/grunt.spec.ts` (#635 R1).
- `[exe]` With the list run out, the second time in a turn the pig records
  its target as the one it last dealt with and gives it up for the next entry
  of its enemy list, thinking again on that one with kinds 1, 2, 0x40 and
  0x2000 (0x44174F..0x4417B1, 0x449FC0); the first time a pig in a building
  does the same at once, and any other thinks again on its target with kind
  0x10000 alone (0x44178F, 0x441798): the target once more, at 10000, whose
  arm walks toward the target and thinks again
  ([computer-walk.md](computer-walk.md)). `lib/game/grunt.ts`, `dropPlan`.
- `[exe]` The shot's walk is walked once a turn, whatever plan comes after:
  `[ai+0x47C]` is cleared only by the turn's first think (0x444546).
- `[exe]` When the give-up finds no next target, a pig inside with a slot of
  19..34 that has an amount re-thinks to get out, with the mask 0x100 in a
  building or 0x400 in a vehicle alone, so getting out is priced at least
  10000 (§ The price of getting out). Its target is 0 then (0x44A023): the
  re-think starts afresh, the enemy list built again and the picker's target
  taken before anything is listed (`ai/rethink-no-target.md` § A re-think
  that starts with 0; `rethinkFresh` in `lib/game/grunt.ts`). With nobody
  to pick, the program ends there (0x44477C; [exe-fixes.md](exe-fixes.md)).
  Any other
  makes the head of its enemy list the target and re-thinks with the late
  drop's kind 0x20000 — unless the plan it last dropped was of that kind —
  and only then skips (`ai/inside.md` § A failed plan, and the give-up, step
  3, 0x44A042..0x44A0B5). `giveUpTarget` in `lib/game/grunt.ts`.

## When the target has moved

`lib/game/replan.ts`, the re-plan in `lib/game/grunt.ts` and `targetMoved` in
`lib/game/battle/machine.ts`. Pinned by `unit/grunt.spec.ts`,
`unit/replanSeat.spec.ts` and `unit/machineSeat.spec.ts` (#1012).

- `[exe]` **A target that moves is thought about again, before any arm runs**
  (`ai/kind-10000-inside.md` § The re-plan 0x444237, 0x444110..0x444243). The
  computer keeps its target's body as three whole numbers, each axis cut toward
  zero (0x4AE390). When any differs it stores the new place, thinks again on its
  plan's own kind and nothing else, and does nothing more on that frame. Every
  kind of plan does it. A target inside a mount moves with the mount.
- `[exe]` Not once FIRE is pressed for the plan, and not without a target
  (0x444110, 0x444118, 0x444126). A target dead and off the field lies still,
  so nothing re-plans (`ai/dying-target.md`). The late drop comes first on its
  frame (0x4416B4..0x4416CB) and stores no place.
- `[exe]` The re-think is the ordinary one: the step-back coin is drawn again
  and the weapon's error with the next aim (0x4443EA, 0x446D8B, 0x446DD3). With
  nothing of that kind left, a friend is traded for the picker's enemy and the
  whole think follows; on an enemy the turn is given up (0x444774..0x4447D9).
  The exe makes that think on the next frame, or on the one after when its
  stored answer is still a take-in-hand or a turn (0x4415B5..0x4415CD); the
  remake makes it at once, so its pig stands one or two frames less. A
  crate's plan counts its crates as priced a second time, since a re-think does
  not clear that count (`[ai+0x4E8]`).
- `[exe]` The picker and the give-up's next target store the place too
  (0x449178, 0x44A91E). **The give-up's last step does not** when it takes the
  head of its enemy list back (0x44A0AF): unless that is the pig it had last,
  the frame after it thinks the late drop's plan over once more. The pig it had
  last is never the target the give-up began with, which the list passes over
  (0x44A8C7..0x44A8E8): of two enemies, the farther the target, there is no
  second think. In the shipped game, where walks are refused, the step comes in
  most turns.
- The exe asks once each frame of 40 ms. The seat does the same while the target
  moves: an order still going is cut, and neither the re-plan nor the arm after
  it waits out the mull.
- `[exe]` **Nothing re-plans while the acting pig is on its way home**, state 2:
  the turn step leaves before the executor (0x44153D..0x441554). That is the
  swim to the shore a shot or a charge sends it on (0x448ACC, 0x446300). Out of
  the water, a target that has moved meanwhile is one re-plan. The step also
  leaves in states 1 and 6 to 8, a pig not on the field yet, dying or dead, and
  once a blow, 51 SUICIDE or the give-up has pressed FIRE (`[ai+0x460]`,
  0x44152E); the seat asks nothing of a dead pig, and a plan whose FIRE is
  pressed is not watched. The brain's own walk out of the water, the remake's,
  is not watched either.

## The price of the late drop's list

`lib/game/standPrice.ts`, the scorer's kind 0x20000 read whole
(`ai/late-drop.md` § What it lists, and the price, 0x443E32..0x443F5D).

- `[exe]` **A quarter of the damage of the skill's row**, a half for 31 and
  32, the same rows as a shot's; 52 HEALING HANDS carries the GRENADE's row
  412, 17 MEDIC DART a row of damage 0.
- `[exe]` **+1000 for a lob** (19..34, 39..44, 47..49), and +1500 for 39 in a
  BIG_GUN at any range.
- `[exe]` **+ (50 − d / 512) × 100**, `d` the distance to the target held to
  16 bits: nothing at 25600, less beyond it, and a target far enough off
  prices every deed out, so the list is empty.
- `[exe]` 31 and 32 are not offered in the campaign before round 15 unless
  just picked up (0x443EAD..0x443ED8).
- `[exe]` **For a friend the late drop heals with the ball before the hands,
  and the hands before the dart**: at one distance 33 MEDICINE BALL is
  1280 + 1000 more, 52 HEALING HANDS 960 more, 17 MEDIC DART nothing more
  (`ai/scorer-arms.md` § Kinds 0x10000 and 0x20000; `unit/standPrice.spec.ts`).

## The price of a blow

`lib/game/blowPrice.ts`, the scorer's kind 2 read whole (`ai/scorer-arms.md`
§ Kind 2, a blow, 0x442629..0x4428B5).

- `[exe]` **The weapon's word** W: 1 TROTTER 100, 2 KNIFE 200, 3 BAYONET 300,
  4 SWORD 400, 5 CATTLE PROD 500 (0x4C2EA8), plus 50 for each step of the
  target's rank tier.
- `[exe]` **Nearness**: +250 within 1536 and +100 within 4096, which 1536
  also is; −100 for every 512 of distance. A BAYONET between GRUNTs is
  650 − 100·k within 1536 and 400 − 100·k to 4096, nothing from 2048 on.
- `[exe]` On foot + 20 × (the pig's tier − the target's); a pig under 30
  points −500; a COMMANDO +100; a target at W or under, in 128ths, +750.
- `[exe]` **A swimming target is never struck** (its clip 5, 6 or 0x4A,
  0x470160); the lister offers no blow at a pig inside anything.
- `[exe]` **The vehicle's 0x43**: −250 inside; with no other enemy than the
  target within 1536 of it, or more of the computer's own there, and the
  target nearer than 1500, +1500 and W is the target's whole ceiling in
  128ths; otherwise W is 30 and + 20 × (the target's tier − the pig's).
- `[exe]` **The probe's term**: +800 for a blow on foot, +2100 for 0x43, at a
  target on its feet, not a COMMANDO or a hero, when the probe finds — which
  it does on the maps whose centre tile is water, lava, a wall or a mine (an
  exe defect, [exe-fixes.md](exe-fixes.md)); dropped when the point 768
  toward −z of the target is at ±11775 or beyond on x or z (0x4426FC).
- `[exe]` On ESTU the GRUNT 3642 from its target prices its BAYONET at
  300 + 100 − 700 = −300 and does not keep it (`unit/blowPrice.spec.ts`).

## The blow from a vehicle

`lib/game/battle/vehicleBlow.ts`, `unit/vehicleBlow.spec.ts`; read in
`ai/vehicle-blow.md` and `turns/press-flag.md`. A defect of the exe, built as
the exe has it ([exe-fixes.md](exe-fixes.md)).

- `[exe]` **The press.** With its target within 300 on the ground, a computer
  pig in a vehicle turns the hull to face it, takes 0x43 and presses FIRE
  (0x441D3E, 0x444EB7..0x444FB8). As 0x43 comes into the hand the gauge comes
  up and the camera stands back as for a thrown weapon (0x493C82..0x493CC9).
- `[exe]` **Nothing is fired**: no shell, blow, sound or damage. The camera
  comes back in, and the gauge stays up, empty (0x493E8B → 0x49425C, 0x494614).
- `[exe]` **The turn never ends**, but for the settle beat below. The press flag
  stays up, so every step presses again and puts the time left back to 4
  hundredths (0x493B57, 0x494315, 0x4945A5), so the clock never runs over its
  length (0x48FFF3), and its running out would end nothing (0x490137). The
  computer answers nothing more (0x44152E).
- `[exe]` **The clock jumps back to the whole turn and stands there, silent.**
  The press puts the elapsed time to the 4 hundredths too (0x4945F7), and the
  dashboard draws the length less that (0x458B31..0x458B44), `clockShown`. The
  tick, asked at the top of the step, finds no time left (0x490825). The pause
  opens ahead of the press, so under it the clock reads 01 (0x4903C1..0x490402).
- `[exe]` **What still runs, and what ends it.** The pause and its ABORT
  (0x4902F0), and the airship nobody asks for (0x4916D5). A blow on the acting
  pig, or its death, ends the turn from inside the damage (0x467C6B, 0x467D4F),
  and a settle beat lets it go (the next point). The round limit is asked only
  as a turn is handed over, so it never comes.
- `[exe]` **A settle beat frees the turn, and it passes** (0x495420,
  `lib/game/battle/settleBeat.ts`). The wait for everything to be still presses
  nothing, and on its way back to the turn it puts 0x43 away and lowers the
  press flag (0x494763..0x494794 → 0x4944F0; the arm's other way out lowers it
  too, 0x4947DD), `letBlowGo`; the clock runs out there or in the wait itself
  (0x490117). The computer still answers nothing (0x44152E). The turn begins
  with everything still and the held hull does not move, so only what the hull
  touched as it turned, just before the press, can open one: a piece of scenery
  knocked loose earlier (0x48EB46..0x48EE0D), and what stood on it.
- `[exe]` Of the three that can open it, a pig that comes down off that piece while
  another is still in the air does (0x470B2F; [turns.md](turns.md)).
- `[gap]` **The other two do not yet:**
  - the piece breaks, and its map command makes a crate or a medal (0x4AA2BB,
    0x4AA495, 0x4AA5CB): #1140;
  - a scout disguised on it is un-hidden, his decoy woken and gone
    (0x48E758..0x48E76E, 0x48D779, 0x47D433): #1713.
- `[exe]` **The heights are the bodies'.** More than 300 apart in height the
  plan is dropped (0x444F10..0x444F73): a pig's on foot is its middle, 160 over
  its soles, a seated one's is its hull's (0x49A490). `blowTooHigh`,
  `lib/game/blowWalk.ts`.
- `[exe]` **So it is met only on a leaning hull.** Every hull is longer than
  300 to its nose, and it has to face its target, so the target is over the
  hull:
  - a pig beside it is touched as the hull turns and is run over, by a tank or a
    carrier, and the turn ends (0x4781DF, 0x478411);
  - a pig on a level roof is 192 + 160 = 352 or more over the hull's body, too
    high;
  - a pig on the downhill nose end of a roof is within 300 in height from a lean
    of about 16°, or about 27° when it stands 32 over the roof, and there the
    turn is held, if the hull faces it without touching it: a turn or a lean
    that brings the roof into it runs it over too (0x49E351, 0x49E82A).

## The price of a heal

`lib/game/healPrice.ts`, the scorer's kind 0x10 read whole
(`ai/scorer-arms.md` § Kind 0x10, a heal, 0x442D0F..0x442F16). Only an
ORDERLY, MEDIC or SURGEON lists a heal.

- `[exe]` **The friend's class** times 128, 64, 32 or 10 as its health is at
  or under an eighth, a quarter, a half or three quarters of its ceiling: a
  GRUNT friend gains nothing for its hurt, a SURGEON up to 1664.
- `[exe]` **A friend inside a building or a vehicle is not healed.**
- `[exe]` **52 HEALING HANDS**: +100 within 2048, so always on offer there;
  farther −75 for every 512.
- `[exe]` **17 MEDIC DART**: −25 for every 512; +200 from a medic above half
  its ceiling and under half plus a quarter of it, in points.
- `[exe]` **33 MEDICINE BALL**: −15 for every 512; −200 on the medic itself;
  1000 more for every pig of another side within 1536 of the friend and 1000
  less for every one of the computer's own, the medic counted — the shot's
  side sense (0x447640(1), 0x442E99; an exe defect,
  [exe-fixes.md](exe-fixes.md)); +500 from a medic at half its ceiling or
  under.

### Where the medicine ball is aimed

The price's count writes the ball's point into the plan (`healPoint` in
`lib/game/healPrice.ts`), and the shot's arm aims there
(`lib/game/shotAim.ts`; `ai/shot-arm.md` § 33 MEDICINE BALL). Pinned by
`unit/healPrice.spec.ts` and `unit/grunt.spec.ts` (#830).

- `[exe]` **Alone, at the friend**: with no enemy nearer than 1536 of it, in
  3-D, the plan carries no point (0x447744, 0x4478E0) and the ball is lobbed
  at the friend's body (0x445A61..0x445ADF).
- `[exe]` **Among enemies, at the middle of the friend and all of them**: the
  mean of their x and z, whole numbers truncated (0x4478E0..0x447914), at the
  friend's own height (0x445A00..0x445A57) — halfway for one enemy. A hidden
  enemy, one inside a building or a vehicle and a corpse still lying count
  too; the computer's own pigs do not. The point is the think's, the height
  the friend's as the ball is aimed. The same exe defect as the price's; the
  burst heals whoever it reaches, the enemies with the friend
  (0x4778C6..0x477914, [heal.md](heal.md)).
- `[exe]` **The late drop's ball is lobbed at the friend** whoever stands near
  it: the price of kind 0x20000 counts nobody (0x443E32..0x443F5D), so its
  plan carries no point (0x4455C3).

## The price of a crate

`lib/game/cratePrice.ts`, the scorer's kind 0x40 read whole
(`ai/scorer-arms.md` § Kind 0x40, a crate, 0x442F35..0x442FFB).

- `[exe]` **Within 8192, 200 × (25 − d / 512)**: 5000 at the pig's feet,
  1800 at 8192; farther, nothing. `d` is the 3-D distance to the crate's own
  place.
- `[exe]` **A health crate** is worth nothing to a pig at its ceiling or
  over, and 1000 more to one under half of it, in points; **a JETPACK or AIR
  STRIKE crate** 1000 more.
- `[exe]` **Only the first eight crates since the turn's think are priced**
  (`[ai+0x4E8]`, cleared only by the turn's first think, 0x444558). A crate
  counts once it is within 8192, before its kind is looked at, so a health
  crate at full health still uses one of the eight. `cratesCounted` in
  `lib/game/grunt.ts`.

## The price of getting into a building

`lib/game/buildingPrice.ts`, the scorer's kind 0x80 read whole
(`ai/scorer-arms.md` § Kind 0x80, into a building, 0x443000..0x443354), asked
by the think for every building but the pig's own (`lib/game/plan.ts`, the map's
buildings in `mounts`).

- `[exe]` **Never a full building, one another uniform holds, or one the target
  stands on** (0x443013, 0x44302E, 0x443044). Who holds it is asked by the skin
  of the pig in it longest (0x43F8F0), not by its side: an ACE of FINAL's never
  makes for the PILLBOX its own side's IZZY sits in. The roof test 0x44A310 is the
  target no lower than the building's place and within its shape's radius,
  squared + 100, on the flat (`ai/inside.md`; `lib/game/roofTest.ts`).
- `[exe]` **10 × (the building's points − the pig's health + its ceiling)**,
  all in points.
- `[exe]` **A BIG_GUN or a PILLBOX**: each cell with rounds its round's damage
  (2500 unlimited), 150 × (8 − the pig's tier) with a round in it, and for
  each enemy within 8192 of it 50 × its class + 100 for every 512 nearer than
  8192. A free, loaded BIG_GUN is about 33000 near or far, a PILLBOX about
  4000.
- `[exe]` **A medic tent** is −5000 (the whole price) unless the pig is at a
  quarter of its ceiling or under, then +5000; a SHELTER ±1000 and a TENT_S
  ±250 by the same quarter. With `[ai+0x4F8]` set, the map script's point
  taken by the last walk, a medic tent is +5000 at half the ceiling and a
  shelter or plain tent +1000 or +250 at any health (`ai/scorer-arms.md` § The byte
  `[ai+0x4F8]`).
- `[exe]` **+ 5 × (40 − d / 512)**; −2000, −1000 or −500 for a building under
  25, 50 or 100 points; −500 with no round in it.
- `[exe]` **A pig already inside** −250; in a building 0 at half its ceiling
  or under, and 0 when that building holds a round and stands (`[+0x4C]`
  above 25, raw); in a vehicle 0 while it stands (`lib/game/mountTerms.ts`).
- `[gap]` The remake's BIG_GUN holds only 39 until 40..44 are built
  ([buildings.md](buildings.md)), so its rounds price 7680, not 30080.

## The price of getting into a vehicle

`lib/game/vehiclePrice.ts`, the scorer's kind 0x200 read whole
(`ai/scorer-arms.md` § Kind 0x200, into a vehicle, 0x443454..0x443632), asked
by the think for every vehicle of kind under 5 but the pig's own
(`lib/game/plan.ts`).

- `[exe]` **Never an AMLAUNCH or a CARRY, a full one, one the target stands
  on, or one under 25 points**; whose it is is not asked.
- `[exe]` **20 × its points − 15 × (d / 512)**, and for an AM_TANK or a TANK
  each loaded cell's round damage / 4 (500 unlimited): a whole TANK is 4780 at
  the pig's feet, an AM_TANK 3980, a BOAT 3000.
- `[exe]` **+500 or +150** when the pig's raw health, in 128ths, is at a
  quarter or a half of its ceiling in points: never, while it has a point
  left (an exe defect, [exe-fixes.md](exe-fixes.md)).
- `[exe]` **A pig already inside** −250; 0 in a building that holds a round
  and stands, or in a vehicle that stands.

## The price of getting out

`lib/game/leavePrice.ts`, the scorer's kinds 0x100 and 0x400 read whole
(`ai/scorer-arms.md` § Kind 0x100, § Kind 0x400), asked by the think for the
mount the pig sits in (`lib/game/plan.ts`).

- `[exe]` **Out of a building**: +1000 under 25 points; out of a BIG_GUN or a
  PILLBOX with no round left +1000; out of a medic tent +1000 above a quarter
  of the ceiling and −500 at a quarter or under; out of a SHELTER or a TENT_S
  5 × the pig's health in points at half its ceiling or more.
- `[exe]` **Out of a vehicle**: +3000 wrecked (`[+0x4C]` under 25, raw),
  +1000 with no round left (a carrier's 62 has none), +2000 when 0x447640
  round the target counts n ≤ 0 — the computer's own, the pig included, at
  least one more than the others within 1536 of it.
- `[exe]` **Asked alone**, the give-up's re-think with the mask exactly 0x100
  or 0x400, a price of exactly 0 is 10000; −500 stays.

## A pig inside: what its turn comes to

What the prices above make of a computer pig's turn in a building
(`ai/inside.md` § Each building). Specs: `unit/grunt.spec.ts`, "#456".

- `[exe]` **A BIG_GUN never shells a target within 2560.** Its rounds 39..44
  are lobbed, and a lob at 2560 or nearer is priced 0 (0x442952..0x442958);
  getting out of a loaded, whole gun is 0 too. With nothing kept the think
  asks for SKIP TURN and the give-up skips at once (0x441914..0x441929): the
  gunner stays in and passes, even with another enemy farther off.
- `[exe]` **In a medic tent** it climbs out while it has more than a quarter
  of its health; at a quarter or under it stays in, is healed by the tent
  ([buildings.md](buildings.md)) and skips its turn. **In a SHELTER or a
  TENT_S** it climbs out at half its health or more, and under half stays
  and skips. **A building under 25 points** it leaves at any health
  (0x443386..0x443430).
- `[exe]` **No target left**: a pig inside whose plans have all failed on
  every enemy re-thinks with getting out alone when it carries a slot of
  19..34 with an amount, and climbs out at 10000 (§ When a plan cannot be
  done); without one it tries the late drop's list and then skips. Out, it
  fights on foot the same turn ([computer-walk.md](computer-walk.md)).
- `[exe]` From inside it is offered the air calls 57..59 of its own kit, and
  nothing else of the special kit (0x4422B8..0x4422D4;
  [computer-targeting.md](computer-targeting.md)).
- `[gap]` The
  climb-out when its target stands on a roof is
  [#897](https://github.com/senyaak/pigs-of-worldwar/issues/897); where a
  shell is aimed, the group's middle or one tile off the target on the
  hazard-centre maps, is senyaak/pigs-of-worldwar#905 ([exe-fixes.md](exe-fixes.md)).

## The price of a shot

`lib/game/shotPrice.ts`, the scorer's kind 1 read whole (`ai/scorer.md`
§ Kind 1, 0x4428BA..0x442D0A).

- `[exe]` **A quarter of the damage of the skill's row**, a half for the
  airbursts 31 and 32: one bullet's row for a gun of many bullets
  (0x442C73..0x442C8B). 60 for each step of the target's rank tier
  (0x442C5C).
- `[exe]` **A kill** — the target's health at most that damage — is +1500,
  and +1000 more for a gun of 6..18 (0x442C3A..0x442C4F).
- `[exe]` **A straight gun close up**: 6..18 but 15 gets +6000 (8, 9, 10, 13,
  14) or +5000 (the rest) within 1536, and +1000 within 4096, which 1536 also
  is (0x442CA9..0x442D06).
- `[exe]` **A lob is never offered at 2560 or nearer** (0x442952). Lobbed are
  19..34, 39..44 and 47..49.
- `[exe]` **Round the target**, within 1536 and the target itself left out, a
  lob gains 1000 for every pig not on the computer's side and loses 1000 for
  every one on it, the acting pig included; a gun under 19 gets +1000 when
  its own side there outnumbers the others (`ai/scorer.md` § Kind 1, 0x447640).
- `[exe]` A straight shot on foot at a target 22.5° to 90° below is not
  offered while the pig's feet are up (0x443FDB..0x444051).
- `[exe]` **The gases**: none at a pig inside a building or a vehicle; 24
  FREEZE +450 when a stack word an earlier straight shot of the same listing
  left is exactly 1 and the target is not frozen; 25 MADNESS +350 when the
  probe finds and the target is not mad; 26 POISON +2 × (125 − the turn
  counter) before round 24 on a pig not poisoned (0x442AB3..0x442BEE).
- `[exe]` **18 TRANQUILLISER DART** +250 when exactly one enemy is in sight —
  not hidden, not dead, on the field (0x442A05..0x442A6B).
- `[exe]` **The airbursts** 31 and 32 are not offered in the campaign before
  round 15, unless just picked up (0x44296C..0x442994); a skill just picked
  up is +500 (0x442C1A). 11 SNIPER RIFLE from a pig of class 8..10 is +250.
- `[exe]` **Inside**: +400 for a pig in a building or a vehicle; in a BIG_GUN
  39 beyond 7680 and another shell nearer than 7680 +1500, in another
  building 46 nearer than 3584 +1000 (`ai/inside.md` § Kind 1).
- `[exe]` **The probe's +2100**: the lobs of 20..22, 27..44 and 47..49 at a
  target on its feet, not a COMMANDO or a hero, gain 2100 when the probe finds
  (0x447940). The probe reads the map's centre tile whatever it is asked — a
  defect of the exe, built as it has it ([exe-fixes.md](exe-fixes.md)) — so
  on 20 of the 61 maps, and on any map while a mine lies on that tile, those
  lobs and MADNESS are worth more wherever the target stands. `centre` in
  `lib/game/ai.ts`, worked out in `lib/game/battle/machineFacts.ts`.
- `[exe]` **16 GUIDED MISSILE is priced as a straight gun**: it is not in the
  lobbed set, so the straight piece runs for it, and it takes the close-up
  terms of 6..18: its row's 9600 over 4 is 2400, +5000 within 1536 and +1000
  within 4096 (0x4428E4..0x44292C, 0x442CA9..0x442D06). Within 1536 that is
  above every other gun a pig can carry (11 SNIPER RIFLE 1280 + 6000, 8 RIFLE
  BURST 480 + 7000, the most of the rest), so a computer pig that holds one
  takes it first against an enemy that near (`ai/guided-missile-aim.md` § Who
  hands 16 a shot). What it does with it is
  [computer-aim.md](computer-aim.md) § The fire; `unit/computerGuided.spec.ts`
  (#684).
- `[exe]` On ESTU the GRUNT 3642 from its target prices the RIFLE at 1640
  and the GRENADE at 960, and takes the rifle; the two farther off lob
  (`ai/scorer-shot.py`). On BOOM, two players, 21 HIGH EXPLOSIVE at a GRUNT
  is 5520 and at a hero 2220 (`unit/shotPrice.spec.ts`).
- `[gap]` What the stack word 24 FREEZE reads holds before the listing's first
  straight shot is another routine's leftover, not read; it is taken as none.
- `[exe]` 18's count skips the pig a laid charge set aside, `[ai+0x3C8]`
  (0x442A3E; [computer-walk.md](computer-walk.md) § A blow's walk and a
  crate's), and so does a building's enemy sum (0x44316E).

## The price of the special kit

`lib/game/specialPrice.ts`, the scorer's kind 0x2000 read whole
(`ai/scorer-kind-2000.md`, the switch 0x4436EC..0x443E17; the spot search of
50 and 57, `ai/targeting-arm.md` § The spot of 50 and 57). Specs:
`unit/specialPrice.spec.ts`.

- `[exe]` **A charge** (35 MINE, 36 AP MINE, 37 TNT, 38): a quarter of its
  row's damage (2560, 3200, 6400, 25600) + 50 × (the target's raw class
  number + 20) − 15 for every whole 512 of distance, +1500 when it would kill
  (0x443710..0x4437DE). So 1600 to 2600 close up and about 1000 less across
  the map; a hero 700 to 800 more than a GRUNT; 38 about 8900. On the 20 maps
  whose centre tile the probe finds, +7500 (0x443769; an exe defect,
  [exe-fixes.md](exe-fixes.md)). Never 0 or below on a shipped map.
- `[exe]` **34 HOMING MISSILE**: 7500 + 8500 for every other enemy within
  1536 of the target, − 8500 for every one of the computer's own there, the
  acting pig included: a pig next to its target with no other enemy there
  does not keep it (0x443DA8..0x443DE5).
- `[exe]` **58 AIR STRIKE and 59**: 5000 (5500) × n, n one plus the enemies
  less the friends within 1536 of the target (0x443838..0x443911). At a lone
  target (n ≤ 1) no price until round 21 (25 for 59), unless the campaign is
  on its second lap, anyone has called one this battle, or the skip-turn
  ladder has handed out its air strikes ([turns.md](turns.md)).
- `[exe]` **51 SUICIDE**: only from a pig under 20 points; 500 with another
  enemy near the target, else 250 at a target under 50 points, else 0
  (0x4437E3..0x443833).
- `[exe]` **50 JETPACK and 57 SPECIAL OPS**: nothing with 10 s or less of the
  turn left or after a jetpack flight this think, nor for 57 up to round 20
  (0x443916..0x443955). Otherwise a spot within 16384 (32768 for 57): in a
  game of several players each skill crate at least 512 off on the flat is
  kept on a one-in-three draw of the C runtime's `rand`, the nearest kept one
  winning at (R − d)/4 + 2000, and the plan is then about that crate; in the
  campaign the first crate that is a health crate while the pig is at a
  quarter of its ceiling or under, + (R − d)/4 + 3500, or an air-strike crate,
  + (R − d)/4 + 3000; in either, the first BIG_GUN of 100 points or more with
  nobody in it, + (R − d)/4 + 4000 when no crate was taken. A gun found after
  a crate moves the plan's point onto the gun and keeps the crate's price
  (0x443D1F..0x443DA3; an exe defect, [exe-fixes.md](exe-fixes.md)). No spot,
  no price.
- `[exe]` **Just picked up**, any of them +5000, but a jetpack with no spot
  stays 0 (0x443DE9..0x443E17).
- `[exe]` The think asks the charges' price, 35..38, whose arm is built
  (`priceCharge`; [computer-walk.md](computer-walk.md) § A blow's walk and a
  crate's), and the jetpack's, 50, its spot written into the plan, with the
  brain's flight this think and the spot search's `rand` off the brain's
  stream ([computer-jetpack.md](computer-jetpack.md)). And 34's and 57..59's,
  34's and 57's point written into the plan, with the flag of an air strike
  called (`priceSpecial`; [computer-targeting.md](computer-targeting.md)), and
  the campaign's second lap, `Game.secondLap` ([campaign-lap.md](campaign-lap.md)).
- `[gap]` **The think does not ask 51 SUICIDE yet**: a kept plan needs its
  arm, and its walk to the target (0x445EAB) is
  [#976](https://github.com/senyaak/pigs-of-worldwar/issues/976).

