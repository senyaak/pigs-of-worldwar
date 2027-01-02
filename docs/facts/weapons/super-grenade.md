# The super grenade (27)

- `[exe]` **It is kind 32, and its end leaves the pig nothing to press.**
  Skill 27's projectile is id 420, `WE_GRE2` (`objects/name-table.md`), so
  kind 32. Its destructor arm (0x432E7C, slot 32 of the table at 0x435A6C)
  leaves at 0x433033 into the airburst's after-loop stores and goes on to
  0x4357F4 both ways (0x433755, 0x43375E), clearing the tail's flag: the
  shot's end leaves its owner's pointer nil rather than handing it to a
  chain neighbour (`weapons/missiles.md` § Which shots one press reaches).
  `CLEARS_SEAT` in `lib/game/lobs.ts`; `unit/handDetonate.spec.ts`. The
  press itself is the airburst's ([airburst.md](airburst.md)).
- `[exe]` **It bursts into ten bullets, fanned flat all the way round.**
  After its own blast (0x432ECE) its destructor arm makes ten
  children in a loop and chains them behind itself (0x432F0B..0x43302D)
  before it leaves. Each is id 0x190 (0x432FEA), kind 12: a round on
  6 PISTOL's row, twenty points, twenty frames of life. The loop's yaw runs
  from 0 by 0x199 while under 0xFFA (0x433021..0x43302D), so 0, 0x199, …
  0xE61, world-aligned (0x432FAD); aim 0 (0x432FBF), level; charge 0xFFF
  (0x432F59), a gun's full speed; from the burst shot's own centre, with no
  lift, so 63 to 70 over flat ground when it lay there
  (`weapons/fire/grenade-centre.md`) and none of the ten meets it; and the
  thrower as owner (0x432FE9), so the `killed` one raises
  names the thrower (`weapons/missiles.md` § What that makes of a press);
  the kill itself counts for the pig whose turn it is
  ([../debrief.md](../debrief.md)). The arm
  re-seats the camera on none of them, so the camera stays where the burst
  left it. Row 12 has no hand-detonate flag (0x4C222D): a press after the
  burst sets none of them off, and whichever of them a bullet's end hands
  the pointer to, the press does nothing. `Lob.fan` in `lib/game/grenade.ts`,
  `lib/game/bulletFan.ts`, `Bullets.release` in `lib/game/bullets.ts`;
  `unit/superGrenadeFan.spec.ts`.
- `[exe]` **A pig over or beside a 27 that bursts on flat ground takes the blast alone.**
  The blast throws the pig in the step of the burst, and the ten are first tested in the
  next, after the pig has moved (0x48A587, 0x4167E8, 0x416896;
  `weapons/fire/blast-push-projectile.md` § What the push does next,
  `movement/physics.md`): it is up to 161 higher by then, and the rounds, 63 to 70 over
  the ground, pass under it, anywhere inside the blast's reach. Nothing tests the spot a
  round is born at, and one that begins a frame inside a box and ends it outside meets
  nothing (`weapons/fire/muzzle-in-box.md`, 0x41688B; `movement/sweep-point-mover.md`,
  0x403ED0). So a body that stays put is missed too when the burst is inside its box;
  beside it, a box of a pig's size is met by three of the ten from 160 off its middle,
  square on, and by one from 200. `lib/game/frameWay.ts`
  ([shell-contacts.md](shell-contacts.md)); `unit/superGrenadeFan.spec.ts`.
- `[gap]` **Here the rounds still hit a pig close beside the burst**
  ([#1965](https://github.com/senyaak/pigs-of-worldwar/issues/1965)). On the bench a
  pig 150 off a 27 that bursts on the ground loses 30, 20, 20 and 20, and one 160 off
  30 and 20, where the exe takes the 30 alone; from 200 to 1000 off it is the blast alone
  here too. Here the pig climbs during the frame the rounds cross; in the exe it has made
  the whole frame's climb before they are tested.
- `[exe]` **Its own blast is effect 0x46, the cluster grenade's id, not the
  family's 0x54.** Kind 32's arm makes it at 0x432ECE
  (`weapons/fire/grenade-centre.md` § The burst;
  `weapons/missiles/press-chain.md`), with the row's own reach, force and
  damage. 0x46 reads parameter row 0, as 0x54 does (slot 46, arm 0x488F80,
  `effects/parameters.md` § Which ids read which row), so the picture is the
  grenade's: an orange fireball, a near-black one, grey puffs
  (`effects/rows.md` § Row 0). `Lob.effect` on row 27 in
  `lib/game/grenade.ts`; `unit/superGrenadeFan.spec.ts`.
