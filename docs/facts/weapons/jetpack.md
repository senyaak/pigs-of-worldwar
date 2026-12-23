# JETPACK

Skill 50, in the COMMANDO's, the HERO's and both later kits
(`lib/game/kits.ts`), and in crates (byte 51). The engine is
`lib/game/jetpack.ts`; the battle's half is `lib/game/battle/ride.ts`.

- `[exe]` **The press is a shot's.** No gauge — the fire routine hands it the
  full charge (`weapons/fire/gauge.md`, 0x493f25) — so the battle cry and the
  ten-frame fuse come first and the take-off is the fire arm at its end
  (`weapons/jetpack.md`, 0x47C70A). The aim cannot go under 45°
  (`lib/game/aim.ts`).
- `[exe]` **It flies a straight line, weightless, for sixty frames**, from the
  pig's hip and at least 0x100 over the ground: 34 a frame at the start and
  four more every frame along the launch aim and heading (0x436382; row 47
  asks for no gravity at birth, 0x4A8E4B). The pilot sits where the pack is,
  inside ±12288 (0x436412).
- `[exe]` **Then it falls with the pig still on it**, ten a frame squared, until
  it lands — the sixtieth frame turns gravity on (0x436367); it does not end
  the ride (`weapons/jetpack.md`, 0x4AA0D0 is the attach-a-force call). It
  follows from these numbers, not from a reading of its own, that a pack
  climbing at 45° or more for sixty frames usually comes down on the ±12288
  box's edge.
- `[exe]` **The landing:** the pilot is lifted 180 and thrown into the FLYING
  state, and the pack bursts under it for twenty points — radius 1024, force
  2600, effect 0x52 (0x434E48). **The burst ends the turn**, when its pilot
  is the acting pig (0x434F81, the `pilotThrown` event); the press does not:
  50's record raises the flag for mode 13 and not the one that passes the turn
  (`weapons/jetpack-let-go.md`, 0x49432E..0x494340; `lib/game/spend.ts`).
- `[exe]` **A press once the pack has armed lets go** (five frames; 0x435BB3):
  the pig drops under the drop-in's own canopy, and the pack turns round,
  jumps 356 back and flies off at 17 a frame to burst on its own (0x435B90).
  A press while it is still arming does nothing, and so does one under the
  canopy (0x494835).
- `[exe]` **The pad steers the canopy** (`weapons/jetpack-let-go.md`,
  0x494945..0x495187): UP, DOWN, LEFT or RIGHT alone push the pilot 8 a frame
  forward, back or to a side of the way it faces, the stick up to 7, the move
  written straight into its x and z, each axis truncated off the exe's own
  tables, so a drift along any bearing but the exe's yaw 0 comes out at 7 (6
  on the stick). Both keys of a pair move nothing on that axis, a walk key
  down keeps the stick out, nothing turns the pig, and it stays inside
  ±12288. The canopy still falls at its own pace. `lib/game/canopySteer.ts`;
  the battle hands the keys over in the `steering` control set.
- `[exe]` **A pilot that let go keeps the turn.** Down on dry ground nothing
  is called (0x4717D0) and mode 13's wait hands it back once everything is
  still, the abandoned pack's flight and burst included (0x495288..0x49531C →
  0x494570 → 0x494729, one quiet frame); down in water it is handed back at
  once, standing in the water (0x477208..0x477235). If the clock ran out
  first, the turn passes instead (0x47721A..0x477222, 0x494676). The handback
  puts 50 away when no jetpack is left and otherwise leaves it in hand
  (0x494781..0x494794), and stamps mode 4's blade row (0x49476C..0x494773,
  `turns/press-flag.md`). `lib/game/battle/wade.ts`, `handBack`.
- `[exe]` **A pig that kept its turn may fire again**, the same skill or
  another: nothing counts its uses (`turns/kept-turn.md` § FIRE again), so
  no use closes the hand (`lib/game/battle/firing.ts`).
- `[exe]` **Down on dry ground the pack is gone from its back** (`[pig+0x5C]`
  = 0, 0x471835), and `Pig::MayAct` refuses 50 without it (0x467A49): FIRE does
  nothing until 50 is chosen again from the menu, whose draw puts the pack
  back on (0x493BB0(1) → `Pig::ReadyWeapon(1)`, event 45, 0x474674; the
  computer's request draws the same way, 0x49067D). Down in water with
  jetpacks left, the landing puts it back itself (0x471CFE).
  `worn`/`drawn` in `lib/game/jetpack.ts`.
- `[exe]` On water the pack skips or is doused by the rule every projectile
  takes (`lib/game/waterContact.ts`): slower than 150 or plunging, it is put
  out (`weapons/jetpack-doused.md`, 0x437C8C, 0x437C92). A pack coming down
  from its climb meets the water plunging. **A pack let go always douses,
  never skims**, whenever it was let go and however it was aimed: its flight
  after the let-go (17 a frame, the thrust to age 59, gravity) never brings
  150 flat (`weapons/jetpack-doused.md` § A pack let go always douses,
  0x435D96..0x435DAB, 0x436352..0x436382). It follows from the rule and the
  flight, as here; `unit/jetpackDoused.spec.ts` flies every let-go age at the
  aim's pitches.
- `[exe]` **The water meets the pack's box**, 64 × 128 × 64 along its last
  move, in the physics step: the heightfield's box test lifts it straight up
  until its deepest corner is 1 to 2 under the surface (0x40E875..0x40E8C2,
  `lib/game/boxGround.ts`), so the douse finds a ridden pack's centre 62.5
  to 71.2 over the water, whatever its speed
  (`weapons/jetpack-doused.md` § Where the pack stands at the douse).
- `[exe]` **Water to the pack is water to a pig**: a tile of type 4 or 11, its
  water bit, and art that is wet at the point (`weapons/fire/water-arm-types.md`,
  0x437BED, 0x437C74 → `IsInWater` 0x4A6FA0, `water/mask.md`). Where the art
  is dry the contact takes the land path and the pack bursts. On ESTU a ride
  straight down x = −11264 to the box's south side comes down on such a tile
  at z = −12288 and bursts there. A headless measurement builds its ground
  with `buildQuery` (`lib/game/engine.ts`), tiles and art; the tiles alone let
  the water bit decide, and douse it (#616).
- `[exe]` **Doused, it does not burst**: the water sound and the splash on the
  surface (0x437CF3, 0x437D26), and the pilot lifted 180 and put into FLYING
  with no velocity (0x437D98, 0x437DDE), so it falls from rest from where the
  pack last seated it, into the water, with no landing damage (0x47724B). No
  blast and no end of turn (0x4328C9; no call of 0x494430). `douse`,
  `lib/game/jetpack.ts`.
- `[exe]` **The doused pilot is the player's again the moment it lands in the
  water, standing in it.** The game is in mode 13, the wait for everything to
  stop, from the launch: the controls are off while the pilot falls
  (0x49518A). The impact handler's water arm settles it with argument 1, and
  the settle's arm for that, on a water tile with 50 in hand and `[game+0x518]` down, calls 0x494570 itself
  (`weapons/jetpack-doused.md` § The turn comes back in the water,
  0x4714B4..0x4714E0): normal mode, the camera on the pilot (0x494729), the
  same handback as a let-go pilot's, press flag and all
  (`turns/press-flag.md` § The jetpack's pilot). Nothing walks it out —
  `Pig::MakeForShore` runs for the acting pig only in mode 13 (0x470072).
  `wadeBeat`, `lib/game/battle/wade.ts`.
- `[exe]` **In the water it is the player's to walk out, and can do nothing
  else there**: the water bites the acting pig twice a frame outside mode 13
  (0x470101..0x47011C, `lib/game/drowning.ts`), FIRE does nothing while its
  frames in water are above 0 (`Pig::MayAct`, 0x467A88; `fireButton`,
  `lib/game/battle/firing.ts`), and the skill menu does not open (0x468B90 at
  0x492A29, `turns/kept-turn.md` § The skill menu opens again; `menuShut`,
  `lib/game/battle/view.ts`). Out of the water it may walk, choose from the
  menu and fire again as in any turn (`turns/kept-turn.md` § What the player
  sees); with jetpacks left the pack is still on its back and FIRE flies it.
- `[exe]` **The turn clock runs through it**, from the douse on, while the
  pack is still sinking too. Mode 13 holds the clock only while
  `[game+0x4D8]` is up, and `Pig::Shoot` lets that go at the launch for skill
  50, whose record has no wait and no "watch the hurt" (`turns/clock-hold.md`,
  0x48FECD..0x48FEE8, 0x479F8C..0x479FAF); normal mode after the handback
  holds nothing either. `runClock`, `lib/game/battle/turnEnd.ts`.
- `[exe]` **If the clock runs out before the pilot is down**, the landing's arm
  is skipped (`[game+0x518]` up, 0x49004E, 0x4714CC) and mode 13 goes on: after
  five frames in the water the pilot makes for the nearest shore by itself
  (0x470072 → 0x472DD0), the end-of-turn beat's own swim
  (`lib/game/walkAway.ts`), drowning on the spot with no dry tile in reach
  (0x4680E0), and once all is still the wait takes fifteen quiet frames
  (0x4952BC) and the turn passes (0x494676 → 0x497760). The wade hands its
  walk to `endTurnBeat`.
- `[exe]` **A doused pilot that comes down on dry ground** is not handed back
  by the landing (the settle's dry path, 0x4714E7): mode 13's wait does it
  once everything is still (0x4952BC), as for a let-go pilot down on dry
  ground.
- `[exe]` **Whatever the pack is still doing, the pilot down in water is the
  player's on that frame**: a let-go pilot with its abandoned pack still
  flying, "the pack, if it is still flying, flying on"
  (`weapons/jetpack-let-go.md` § The turn, 0x477235 → 0x494729), and a
  doused pilot with its pack still sinking (`weapons/jetpack-doused.md`
  § The turn comes back in the water, 0x4714E0). Normal mode holds the pig
  for nothing of the shot's — the let-go cleared it (0x435DC3) — so the
  handback lets the shot's sequence go (`release`, `lib/game/attack.ts`;
  `handBack`, `lib/game/battle/wade.ts`) and the pack holds only the waits
  (`settling`, `lib/game/battle/waits.ts`). The let-go pack then bursts on its
  own, and with no pilot on it the burst does not end the turn (0x434F81).
  `unit/keptTurn.spec.ts`.
- `[exe]` **The let-go canopy that comes down on an object's top stands on
  it**, lifted clear and landing dry over water, as the drop-in's does
  ([../turns.md](../turns.md); `parachute/object-landing.md` § Landed,
  0x4718B1). `unit/jetpack.spec.ts` (#660).
- `[exe]` **On a side, a moving body or a pig it is another landing**, told
  apart as the drop-in's is ([../turns.md](../turns.md);
  `parachute/object-landing.md`, the gate 0x479AD0), and the turn goes on after
  each. Off a pig the pilot is thrown with the pack back on its back, a round
  left or not (0x477652); with the canopy lost, the pack is back only with 50
  drawn and a round left (0x471BA4..0x471BBE); stood on an object, the back
  stays bare (0x4717D0). `unit/keptTurn.spec.ts`.
- `[exe]` **The doused pack sinks 32 a frame for 25 frames**, the first in the douse's own step, and is gone in the
  25th step after it with no burst, no hit camera and no ground mark
  (0x435FA8..0x435FF0, 0x43614C, 0x4357F9, 0x435975; `weapons/jetpack-doused.md`
  § When 0x22 is deleted, step by step; the shared sink,
  `lib/game/waterSink.ts`). The turn's wait holds for it (0x435F97). What is
  seen of it is below.
- `[exe]` **Once armed, it bursts on any body it touches**: a pig, a building,
  a vehicle, a prop or a crate sends it to the same burst as a landing — the
  boom, the pilot lifted and thrown, the twenty points, the turn ended
  (`weapons/jetpack.md` § Meeting a box, a building or a pig: the pack's
  contact slot 0x4381F0, a pig at 0x4382D6 and every other body at 0x4382EB →
  0x438330, both to 0x438462). In its first five frames and the four after a
  let-go it is not armed (0x435DC9..0x435DDD), and a body met then does
  nothing. The pack touches a pig as **a box 64 × 128 × 64, its long side
  along its flight**: kind 47's collider (`weapons/fire/collider-by-kind.md`,
  `MakeCollider(0, 0x40, 0x80, 0x40)` at 0x4322B8, halved by 0x405650 at
  0x4AA990), turned to each frame's move as row 47's +0x26 of 1 has it
  (0x4C27AE, `weapons/fire/projectile-pose.md`). So it reaches 64 ahead and
  behind and 32 to either side, past the pig's own box
  ([shell-contacts.md](shell-contacts.md); `packBody`, `lib/game/jetpack.ts`).
  The map's boxes and the crates it touches with the same box: a wall 20 to the
  side of its line bursts it. The engine tests all three along
  the frame's move in `LOB_STEP` pieces (`lib/game/bodyTouch.ts`, `bodyMet`).
- `[exe]` **Only the pack touches**: the pilot's body is out of the physics
  for the ride (0x47C877), so a pig sunk into the rider is not met, and the
  pack never meets its own pilot.
- `[exe]` **The touch itself does nothing to what it meets**: a standing pig
  (0x478052 turns kind 47 away), a vehicle (0x49C650), a building (0x4406B0)
  and a crate on the ground take only the blast. A crate still under its
  canopy loses it at the touch and drops (the pickup class's slot 0x4664F0,
  0x4665B1..0x46664E; `lib/game/airDrop.ts`, `touched`).
- `[exe]` **A blast sets it off at any age.** A blast's effect sweeps once, at
  its first update, and finds the flying pack when its sphere meets the pack's
  box, 64 × 128 × 64 and turned to its flight
  (`weapons/projectile-contacts.md` § Meeting a blast, 0x4322A2, 0x409EF0): 64
  past the blast's radius ahead of the pack and behind it, 32 beside it, and
  farther between two of those. For a grenade that is 1088, 1056, 1490.6 between
  the two short sides, 1492.7 between a long and a short one and 1200.1 toward a
  corner (`movement/box-sphere.md` § The flying jetpack's box, 0x404200;
  `catches`, `lib/game/blastCatch.ts`; `unit/blastCatch.spec.ts`). The distance
  is taken in three dimensions (0x40438F, 0x40A539..0x40A718), so a pack 1600
  above a grenade's burst is out of its reach. Its push goes onto
  the pack's velocity — across by `F·(1 − 3d/4R)` from the centre, along the
  bearing, up by twice that whatever the side, over the
  mass 30 (`weapons/fire/blast-push-projectile.md`, 0x40A500, 0x4321D7) —
  and the pack's effect arm sets it off in any state,
  its first five frames included (0x4383E6..0x4383F6 → 0x43845C): it moves one
  frame along the pushed velocity and bursts there, the landing's burst — in
  the frame AFTER the blast's, never in the blast's own. The blast's effect is
  made at the burst and updated after every projectile already in flight
  (`effects/child-first-update.md`, 0x4A895A), so the push lands in that frame
  and the next world update steps the physics (0x4A8945) before the pump sets
  the pack off (0x4A8955; `weapons/fire/blast-push-projectile.md` § What the
  push does next). The engine hands a step's sweeps to the pack and the two
  missiles at the step's end, once every projectile has taken its frame
  (`step` in `lib/game/engine.ts`; `e2e/002/blast-sets-off.spec.ts`). A gas
  or healing cloud, ids 0x5D..0x60, sets it off with no push (0x40A30E); only
  ids 0x42..0x62 sweep at all (0x489493). Every gas cloud's sweep is handed
  to the pack too, its row's radius and the cloud's id (`gasPuffed`,
  `lib/game/flightSweeps.ts`; `unit/gasSetsOffInFlight.spec.ts`). A pack in that state is no longer
  let go of by a press (0x435BB3..0x435BC0), and a doused pack sinking is out
  of the physics and not reached (0x437D57..0x437D60, 0x406A3F). `lib/game/blastSweep.ts`,
  `blasted` in `lib/game/jetpack.ts`; every blast's `blasted` event carries
  its radius and force.
- `[exe]` **The rider is out of every blast** for the ride: its body is out
  of the physics (0x47C877) and the sweep's candidates skip it (0x406A3F), so
  a blast that sets the pack off neither hurts nor throws the pilot; the
  pack's own burst does, the pilot thrown off first (0x434E48). The engine
  counts the rider with the pigs inside a building (`lib/game/wreck.ts`,
  `sheltered`).
- `[exe]` **Hidden from the burst, the pack is not reached.** The sweep casts two
  lines to the pack's centre, from the burst and from 128 above it, and both cut
  by the ground or a box leave it unpushed and not set off; a gas cloud skips
  them (`weapons/fire/blast-sight-rays.md`, 0x40A125..0x40A274;
  `lib/game/blastSight.ts`, [blast.md](blast.md)).
- `[gap]` **A blown pack whose last move ends in water** bursts: whether that
  frame's douse (0x437CCE, which asks no state) reaches the pack before the
  blast's state 6 is not read (senyaak/pigs-disasm#325).
- `[gap]` What the physics does to an UNARMED pack that meets a body — slide,
  stop or bounce — is not read (senyaak/pigs-disasm#125); the engine flies it
  on through.
- `[exe]` **The ride is watched in camera mode 0x0A, on the pig** (0x47C857),
  and the let-go asks for no other: 5000 from a point 1024 ahead of the pig,
  45° above level and 45° round from straight behind (row 0x0A at 0x4D9564;
  the yaw target at 0x4A457F..0x4A4590, `weapons/missiles.md` § Camera mode
  0x0A). `lib/game/jetCamera.ts`, the `jet` view of `three/chase.ts`; its side
  is the melee view's measured one.
- `[exe]` **While a pig holds 50 it wears `RPACK` on its back**, the 25th model
  of `Chars/WEAPONS.MAD` on the spine (0x4702E9, `weapons/notes.md`), and
  through the ride that is the pack's picture: the flying pack is not drawn
  (0x432557). The canopy takes the back at a let-go (0x4716C0), and a dry
  landing leaves it bare until 50 is taken in hand again (above).
  `three/jetpackArt.ts`, off the engine's `bare`.
- `[exe]` **The exhaust** hangs 150 below and 100 behind the pack along the
  heading it was launched on, not turning with it: six grey particles a frame
  thrown downward 100 a frame and gone in ten frames, and four dark ones a
  frame that stand and swell for twenty (effects 0x21 and 0x22,
  `effects/jetpack-exhaust.md`). Each lays one more where it is born, with the pack:
  0x21 a grey one (0x488CE6), 0x22 one of the rocket trail's (0x488CCC); and the setter
  of the grey and the dark ones rolls once a particle, `rand() % 20 − 10`, which nothing
  drawn reads (0x486F48). Both are in the battle's list, on the pack, and rolled from its
  stream ([../effects.md](../effects.md)). `lib/game/packSmoke.ts`,
  `three/packSmokeArt.ts`.
- `[exe]` **Each of those particles, and the let-go's puff, is drawn by the
  setter's law**, as a smoke jet's is: `(a1·10 + a2·age/10) × 6000` wide in the
  size unit, 12.5 world units for each of the law's (0x489D01..0x489D16,
  `library/notes.md` § The SIZE unit), so a dark one is 250 across at birth and
  725 at its last frame, a grey one 250 shrinking to 25, the puff 375 at birth,
  against a pig of 320; and each channel `c × 16 × (100 − age) / 256`
  (0x489CD7..0x489D90), the grey 100 of 255 at birth and the dark 31. The colour
  is held at birth's and the fade goes onto the opacity, the remake's one carry
  of the exe's additive fade into its blend ([../effects.md](../effects.md), the
  bazooka's row 1). `lib/game/particleDraw.ts`, `three/moteSprite.ts`.
- `[exe]` **Letting go** puffs five dark particles where the pack was, rising
  faster and faster for twenty frames (effect 6, 0x435C7F; `lib/game/darkPuff.ts`); the grey jet stops
  at once and its particles go, while the dark smoke stays on the pack
  (0x435DF8 finishes the first effect parented to it, 0x21); and the pack is
  drawn on its own from then (0x435DE9), as the map's row 435 `RPACK` nose
  along its flight, trailing the rocket's smoke (0x435E1B, effect 0x14,
  [trails.md](trails.md)).
- `[exe]` **A pack ridden into the water is never drawn**: its draw flag
  stays 0 from 0x432557, and the douse arm 0x437CCE..0x437E58 writes none
  (`weapons/jetpack-doused.md` § What is on screen while the pack sinks), so
  the pack the player sees stays on the pilot's back. It has no rocket trail
  (0x435E1B is the let-go's alone). The douse finishes the grey jet (0x21,
  0x437E0B) and the dark smoke 0x22 follows the pack down for its 25 frames,
  a column straight down from 111..120 under the surface (0x48A3D0: 150
  below the pack, caught over the water and sunk its first 32) to 879..888
  under it, then lays no more and fades: it is gone **43 steps after the
  douse** (0x48A607, 0x48A77F..0x48A788, 0x48CC80). **Only the column over
  the water grid is seen**: a puff is drawn at its own depth after the
  depth-writing grid (0x489DA4; dll 0x10003505), so through open water the
  puffs of the first eight frames show over a grid 320 under the surface, six
  over one 256 under, and a deeper puff is hidden ([../water.md](../water.md);
  `weapons/jetpack-doused.md` § How much of that line the water shows).
  `lib/game/packLook.ts`; `unit/jetpackDoused.spec.ts`,
  `e2e/002/jetpack-doused.spec.ts`.
- `[exe]` **A pack let go and then doused is drawn sinking**: as `RPACK`,
  sliding straight down in the pose of its last move (the sinking frames
  return before the turn to its movement, 0x435FEA), its alpha the sink
  counter times five — 120 in the first picture, the douse's step having
  counted one off, to nothing in the last — and no shadow
  (0x45E1DD..0x45E1F7, 0x45E343). The douse finishes its dark smoke 0x22
  (the let-go already took 0x21), so **the whole dark trail it laid along
  the flight vanishes in the splash's step** (0x437E0B..0x437E29,
  0x4A8985..0x4A899F), and the rocket's trail 0x14 rides it down and is gone
  **36 steps after the douse** (0x48ACFE; `weapons/jetpack-doused.md`
  § A pack let go, then doused).
- `[exe]` **The burst draws as effect 0x52, parameter row 1** — the bazooka's
  near-black cloud and grey jets, not a grenade's fireball (0x434F91,
  `effects/parameters.md`).
- `[exe]` **Its sounds.** The take-off is the ROCKET's `L_ROC` at volume 100,
  pitch 100, the fire arm's first call (`weapons/jetpack.md`, 0x47C70A; the
  `fired` event of skill 50). The burst, ridden or let go, is `E_1000P` at
  100/100, the destructor's (0x434E66), and its blast, effect 0x52, plays
  nothing of its own; a doused pack never reaches the destructor and plays
  none of it. Letting go opens the canopy with `P_CHUTE` at volume 80, pitch
  100: `Pig::StartParachuting(owner, 1)` (0x435DB8 → 0x471777), where the
  level's opening drop passes 0 and opens in silence
  ([../moment-sounds.md](../moment-sounds.md)). Specs
  `unit/jetpackSounds.spec.ts`, `unit/barrelSounds.spec.ts`.
- `[gap]` Not built yet: camera mode 2 on the burst (0x434E73..0x434EDE) —
  the mode itself is built for 51 SUICIDE ([../camera.md](../camera.md)), the
  burst's call of it is not (senyaak/pigs-of-worldwar#990).
