# The gas canisters: 26 POISON, 24 FREEZE and 25 MADNESS

- `[exe]` **The POISON GAS (26) STREAMS, and its pop is not a blast.** The
  canister lets a green cloud go every 5th frame from frame 15 of its flight
  (a rolling one draws a line of them), each cloud touches once — fifteen
  flat per throw, no push, no line of sight — and leaves a POISON bit with
  NO timer: ten points at every one of the pig's own turns, for ever, taken
  off by ANY heal. Its detonation is one last cloud and a half-volume pop —
  no 0x54, so do not "fix" the gas grenade to explode. `lib/game/gas.ts`,
  `poison.ts`; the read is `weapons/gas.md` in the disasm repo. 23 CONFUSION
  shares the projectile id 416 in the PC exe and is not this weapon: below. The BIG_GUN's 41 GAS SHELL
  streams the same clouds off the same numbers
  ([../buildings.md](../buildings.md) § A big gun's shells).
- `[exe]` **The points are paid once an attack, by the pig's mark and not the
  canister's**: `[pig+0x3B1]` holds a bit for each kind of cloud, 2 the freeze
  (0x477922), 4 the madness (0x477A40), 8 the poison (0x477B39), so a second
  cloud of that kind is free whoever let it go, a DRUM2's
  ([../vehicles/hull-and-crates.md](../vehicles/hull-and-crates.md)) included.
  An attack clears it on every pig (0x46965E), and the pass at a turn's end
  (0x467ED8). `lib/game/gas.ts`, `unmark`; `unit/gas.spec.ts`,
  `unit/hullTouches.spec.ts`.
- `[exe]` **A cloud is a ball of light that stays where it was made.** Effects
  0x5E, 0x5D and 0x5F are nothing but puffs of particle types 0x20, 0x1F and
  0x21 (`effects/gas-cloud.md`): five at birth (0x489083), one more a step while
  the cloud's tick is under 20 (0x48B392), 24 in all. A puff has no velocity and
  no gravity; it shivers −40..+39 a step on each axis (0x48A6D6..0x48A735). It is drawn for 12 pictures,
  `12.5·(40 + age)` world units across at 640x480, so 600 growing to 1700, and
  480 over the screen's height of that on a taller screen (0x4870E1, 0x4870DF;
  `effects/particle-sprite.md` § The size); a channel fades as
  `c·(15·(100 − age) >> 4) >> 4` of 255 (0x4870B1). It is ADDED (flags 0x5A,
  0x489D9D): it lightens what is behind it and darkens nothing. A cloud is seen
  for 30 pictures and gone in its 31st step. The shiver
  rolls the battle's stream, as the exe's rolls its one `rand`.
  `lib/game/gasPuffs.ts`, `three/moteSprite.ts`; `unit/gasCloud.spec.ts`,
  `e2e/002/gas-cloud.spec.ts`. The puff wears `ptp1` (0x4870E3), a
  neutral grey that takes the gas's colour: 0.68 of it at its brightest texel
  (`effects/particle-sprite.md` § The puff textures; [../effects.md](../effects.md)).
- `[exe]` **A cloud takes its first step in the step it is made whenever anything
  stands behind its canister in the world's list**, and otherwise shows its five
  puffs unstepped for one picture more (0x4A896B, `effects/child-first-update.md`
  § The two cases; `effects/gas-cloud.md` § Its first picture). What stands there
  is any object made since the canister; the engine counts the projectiles and the
  effects, not a crate let down meanwhile
  ([#1683](https://github.com/senyaak/pigs-of-worldwar/issues/1683)). The canisters 24,
  25 and 26 always have their own 0x15 there, hung by the constructor (0x43247B),
  so their first cloud is stepped at once. **41 GAS SHELL has nothing of its own**:
  kind 4 gets no effect from the constructor and none from the update's map
  (0x436D68). The one effect its shot makes behind it, 0x0C at the muzzle, is full
  after its fourth update (15 slots, 0x48B76C) and out on its ninth (age step 0x13,
  0x486DFA; [../effects.md](../effects.md)), before the first cloud's fifteenth (0x4365AB). So its first cloud
  waits a step, unless something else was made since, a pig's puff say, and the
  ones after it have an earlier cloud behind the shell.
  `lib/game/projectileEffects.ts`, `behind`; `unit/projectileEffectsBattle.spec.ts`.
- `[exe]` **The touch is a weapon's hit.** Its fifteen pass cause 0 (0x477b54,
  `weapons/gas.md`), so on the pig being played they end its turn at any health
  (0x467c56, `turns/notes.md`); `lib/game/gas.ts`. The poison's own ten a turn
  are not a hit and leave the turn alone.
- `[exe]` **A cloud never reaches a pig inside a vehicle or a building**, and
  neither one climbing in nor one on a jetpack's ride: no points, no sneeze, no
  poison, no freeze, no madness. Such a pig's body is out of the physics, and
  the cloud's one sweep (0x48A587) leaves it out (0x406A3F; the bit goes up at
  0x46A0ED for a vehicle, 0x46A3F4 for a building, 0x47D717..0x47D723 for a pig
  that opens the level inside, 0x47C877 for the pack). So no mad pig inside ever
  drives its carrier. Out again, it is touched by the next cloud as anybody is,
  and a cloud that has already swept touches nobody (0x48A580..0x48A593).
  `weapons/gas-inside.md`; `bodied` in `lib/game/bodyTouch.ts`,
  `lib/game/gas.ts`; `unit/gasInside.spec.ts`.
- `[exe]` **A cloud does nothing to the vehicle or the building**: no damage, no
  number over it, no clang. The handlers of both return on an effect of id
  0x5C..0x61 before any of it (0x49C68A, 0x4406E0; `weapons/gas-inside.md`), and
  pass nothing on to who is in it. `unit/gasInside.spec.ts`.
- `[gap]` A pig climbing out is in the remake's cloud, and in the exe's sweep not
  before its clip ends ([../doors.md](../doors.md) § A door clip cut short,
  [#1499](https://github.com/senyaak/pigs-of-worldwar/issues/1499)).
- `[exe]` **A cloud sets off a flying jetpack pack, guided or homing
  missile** in its reach at its first moment, with no push, as a blast does
  (`weapons/projectile-contacts.md` § Meeting a blast, 0x489AAA..0x489AB3,
  0x40A30E): its reach is its row's radius, 512 for a canister's cloud and
  2048 for the GAS SHELL's pop, past the body's own box ([blast.md](blast.md)). Every other
  projectile it reaches is neither pushed nor set off. `gasPuffed` carries
  the radius; `lib/game/flightSweeps.ts` hands it on
  ([jetpack.md](jetpack.md), [guided-missile.md](guided-missile.md),
  [homing-missile.md](homing-missile.md)).
- `[exe]` **A poisoned pig sneezes at two moments.** The cloud's first touch of
  a throw plays clip 37 (0x477b6a..0x477b74, `lib/game/gas.ts`). And when the
  turn has played out, the pass over who was hurt (0x497760 -> 0x4976E0 ->
  0x467ec0) plays it on every living pig that took damage since the last pass
  with a status bit up (0x467f77 -> 0x4726dc): `movement/clips.md`,
  `lib/game/reaction.ts`. The poison's own ten counts as damage, so a poisoned
  pig sneezes at the end of each of its turns. A pig hurt with no bit up
  brushes itself off instead, one pass of clip 34, 35 or 36 by `rand() % 3` off
  the battle's stream (kinds 0..3, 0x4723BA..0x472421, `anim/idle.md`). Not
  built: that arm's clip 27 for a pig with a model in hand (0x4727E4), which no
  pig reaches here because the turn's end holsters first
  (`lib/game/battle/turnEnd.ts`). The camera's look at a pig the pass leaves
  under twenty points is [../turns.md](../turns.md)'s.
- `[exe]` `[measured]` **23 CONFUSION GAS does nothing, because no player can
  get it.** It is met nowhere in the shipped game — no class kit, no crate on
  any of the 61 maps, no drop, no mount ([reachable.md](reachable.md), #129,
  pinned by `e2e/000/skill-sources.spec.ts`) — and neither of the PC exe's two
  fire dispatchers has an arm for it (`weapons/fire/hero-five.md`, 0x469580).
  Play, asked whether it did anything in the original, 2026-11-28: "я даже не в
  курсе что за газ)" — no memory of it, so the exe decides
  (senyaak/pigs-disasm#26). Nothing is built for it: the grenade table
  (`lib/game/grenade.ts`) has no row 23, so a press of it is answered by
  nothing.

## 24 FREEZE

Skirmish only ([reachable.md](reachable.md)). The read is `weapons/gas.md`
§ FREEZE in the disasm repo; "freeze" is not a body freeze but a missed turn
for the whole side.

- `[exe]` **The FREEZE canister is the poison's with its own numbers and a
  CYAN cloud.** Kind 26's arm (0x436628) streams effect 0x5D on the poison's
  beat, the destructor's slot 26 (0x435AD4) is one last 0x5D and the same pop,
  no blast and no push; 0x5D is particle type 0x1F, (0,15,20) five-bit
  (0x48B3B4, 0x487077..0x4870D2). The first touch of a throw is TWENTY points
  flat (0x477922, 2560 at 0x4C244C, no falloff call), cause 0 like the poison's, the Sneeze
  and the squeal; every touch sets bit 2 of the status word (0x4779FA).
  `lib/game/gasCloud.ts`, `lib/game/gas.ts`, the row in `lib/game/grenade.ts`,
  `lib/game/gasPuffs.ts`; `unit/gas.spec.ts`, `e2e/002/gas-cloud.spec.ts`.
- `[exe]` **The bit does nothing to the body: the side MISSES the turn that
  pig's slot comes up on.** Its one deciding reader is `Pig::CanTakeTurn`
  (0x46A7C0), which `Game::NextTurn` asks of the side's next pig (0x48F8E0):
  false, and the game goes to mode 3, the card ">S MISSES A TURN!" (gtext 167
  with the side's name, 0x45BD43), with no GET READY and no opening line. The
  card leaves by itself at 498 hundredths, or on any key past 200 (0x491079,
  0x491093), into the NEXT side's turn (0x4910A1). The handover into mode 3
  runs the per-turn pass on the frozen pig (0x48F91F; 0x48F946 for a side with
  nobody able to act), whose freeze arm clears the bit (0x4703D2..0x470403):
  there is no timer, the freeze waits however many rounds the pig's slot takes
  to come up and costs exactly one turn. The rest of the pass runs too: the
  tent pays out and the poison bites. `lib/game/freeze.ts`,
  `lib/game/missedTurn.ts`, `lib/game/battle/missedTurn.ts`, the branch in
  `lib/game/battle/handover.ts`; `unit/freeze.spec.ts`,
  `e2e/002/freeze.spec.ts`.
- `[exe]` **Any heal thaws it**: `Pig::Heal`'s tail zeroes the status word
  (0x4680A6), and the heals gate on a deficit OR a status (0x467FE3, the ball
  0x4778DA), so the medicine ball and the medic kit heal and thaw a frozen pig
  at full health (`afflicted` in `lib/game/engine.ts`).
- `[exe]` **The heart on its name plate is BLUE**, (100,100,230), index 2 of
  the status colours at 0x4CF2A0, tested before the poison's bit so it beats
  the green (0x45A6C1..0x45A6DB). `lib/game/heartTint.ts`,
  `src/renderer/src/ui/hud/plates.ts`.
- `[exe]` **Under the SELECT PIG option** the pass skips the bit
  (0x4703C8..0x4703D0), the side plays its other pigs — the handover moves the
  cursor off the frozen one (0x48F870..0x48F8BB) and a pick of it takes the
  next that can act (0x49277D..0x4927AD) — and the bit clears one full round
  of the sides after the last touch: every touch stamps the handover count
  (0x477A0D..0x477A1A), and the handover's 0x496D90 (0x48F741..0x48F74C)
  clears it once the count reaches the stamp plus the number of sides
  (0x496DCA). `roundThaw` in `lib/game/freeze.ts`.
- `[exe]` **It stands about gormless, sneezing now and then**: with empty
  hands, any status bit makes the idle picker choose clip 37 three times in
  sixteen, else clip 32 (0x4721D9). `lib/game/idlePick.ts`, the picker in
  [animation.md](../animation.md).
- `[exe]` **The healing hands take a frozen or poisoned pig at full health**
  and heal it for nothing, which thaws or cures it: the 52 arm's status test
  (0x47BD57) follows its deficit test, as the first-aid kit's does (0x47BF7C).
  `lib/game/healing.ts`, [heal.md](../heal.md).
- `[exe]` **Mode 3 also takes a poisoned pig on ten points or fewer**, though
  it can act: `Game::NextTurn` tests the poison's bit and then the pig's health
  against 0x500, ten points, and ten itself goes (0x48F8F2..0x48F902). The
  side loses the turn, and the pass run on the pig takes the poison's ten and
  kills it — the FAQ's "dies the moment it takes its turn". Over ten it plays
  its turn as ever, the ten taken when its card is over
  ([../turns.md](../turns.md)); a pig on more than ten and less than eleven dies
  of them there ([../exe-fixes.md](../exe-fixes.md)). In a hospital tent
  neither dies: the pass heals and cures it first, though the one on ten or
  fewer has lost its turn by then and its side has the card
  ([../buildings.md](../buildings.md)). `missesTurn` in
  `lib/game/missedTurn.ts`; `unit/poison.spec.ts`, `unit/turnPass.spec.ts`,
  `e2e/002/freeze.spec.ts`.
- `[exe]` **A pig the poison kills there shows no card.** Mode 3 is written
  before the pass (0x48F916, 0x48F91F), and the death calls `Game::EndTurn`,
  which writes mode 13 over it (0x467D4F, 0x4944DA): neither ">S MISSES A
  TURN!" nor GET READY is drawn, the world comes to rest, the pig's dying is
  watched, and the next side plays. A frozen pig the poison kills goes the same
  way. Only when nobody on the side can act is mode 3 written after the pass
  (0x48F95B), and then the card is up over the body
  ([remains.md](../remains.md)). `turns/lost-turn-corpse.md` § The lost turn,
  `turns/poison-death-turn-start.md`; `lib/game/battle/handover.ts`;
  `unit/poisonDeathTurn.spec.ts`, `e2e/002/freeze.spec.ts`,
  `e2e/002/freeze-paint.spec.ts`.
- `[exe]` **18 TRANQUILLISER DART sets the same bit**, and it is in shipped
  kits: the SURGEON's (class 13), class 15's, the ACE's and the medics' family
  record 21 (`lib/game/kits.ts`). Its round is the rifle's — level, no power
  bar, twenty points (kind 0x36's 2560), the squeal and the knock onto its
  behind — and its arm of `Pig::HitByProjectile` then makes FREEZE's three
  writes (0x47893E..0x478964), AFTER the damage (0x478835): a pig on twenty
  or fewer dies of the dart with the bit on, and a second dart costs twenty
  more and changes nothing else. From there it is the freeze above: the
  side misses that pig's next turn, any heal wakes it, the heart is blue.
  The read is `weapons/medic.md` § 18 TRANQUILLISER DART in the disasm repo.
  `FREEZING_ROUNDS` in `lib/game/freeze.ts`, the hit in `lib/game/bullets.ts`;
  `unit/bullets.spec.ts`, `e2e/002/freeze.spec.ts`.
- `[gap]` **A dart into a pig hidden by HIDE is not read.** Whether the exe's
  round reaches a disguised pig through `Pig::HitByProjectile` at all, and so
  its freeze arm, or only through `TakeDamage` by the breakable's hand-off
  (0x48DB4E), is open in `weapons/medic.md` § Still open. The remake's decoy
  takes a round before the pig (`lib/game/hide.ts`), which is its own order,
  not the exe's:
  [senyaak/pigs-disasm#302](https://github.com/senyaak/pigs-disasm/issues/302).

## 25 MADNESS

Skirmish only: crates on DBOWL and CMASS, and the generated level's
([reachable.md](reachable.md)). The read is `weapons/gas.md` § MADNESS in the
disasm repo.

- `[exe]` **The MADNESS canister is the poison's with a RED cloud.** Kind 27's
  arm (0x436671) streams effect 0x5F on the poison's beat, the destructor's
  slot 27 (0x435AD8 = 0x432C85) is one last 0x5F and the same pop; 0x5F is
  particle type 0x21, (22,3,0) five-bit (0x48B3B4). The first touch of a throw
  is FIFTEEN points flat (0x477A40, 1920 at 0x4C2474), cause 0, the squeal and
  NO clip; every touch writes the madness timer, 250 frames (0x477B09), after
  the damage, so each cloud rewinds it. `lib/game/gasPuffs.ts`,
  `lib/game/gas.ts`, `lib/game/madness.ts`; `unit/gas.spec.ts`,
  `e2e/002/gas-cloud.spec.ts`.
- `[exe]` **A disguised pig is out of its reach.** The touch's own unhide
  (0x477A3B) is never met: a HIDE pig's body is out of every sweep and the
  decoy's arm excludes the gas ids (`weapons/espionage.md` § What reaches a
  hidden pig at all). `unit/gas.spec.ts`.
- `[exe]` **The timer runs only once the canister is finished.** It counts
  while the pig is released (0x46D214), and the one writer of released is
  0x437600, called by the pop (0x432D0E) and by the sinking (0x437D70): it
  releases every pig and hands the camera to the last with a running timer
  (0x49EC20). So a pig caught while the canister flies twitches in place
  (`Pig::Turn(rand & 0x3F − 0x20)`, 0x46D2CD) and shrieks (`P_MAD1`/`P_MAD2`
  at 40, one frame in sixteen, 0x46D2E9..0x46D3AD), and from the pop runs:
  `Pig::Walk(0x40)` every frame (0x46D47C) and, one frame in sixteen, a fart
  (`P_FART1..3` at 50..65) and `Pig::TryJump` (0x46D486..0x46D53A), for 250
  frames, ten seconds. It runs off ledges and into water like any walk.
  `lib/game/madRun.ts`; `unit/madness.spec.ts`, `e2e/002/madness.spec.ts`.
- `[exe]` **It runs at full speed on the healthy run clip, however hurt.**
  `Pig::Walk` skips the wound's cut for a released pig with its timer up
  (0x46AD25) and `UpdateMovement` keeps clip 0 for it (0x46C440, 0x46C4AF):
  the one gas that bypasses the wound. A poisoned or frozen pig moves as its
  health says. The one exception is a clip already on: a wounded run cycle is kept
  while it fits the health, mad or not (0x46C452..0x46C474), with the exertion it
  costs ([../movement.md](../movement.md)). The touch puts no clip on, and a pig
  caught and not released twitches out of its run, so the one pig that meets it is
  one walking home past the line. `movement/walk-speed.md`, `movement/clips.md`;
  `unit/madness.spec.ts`, `unit/exertion.spec.ts`.
- `[exe]` **A mad pig walking home still walks home, one stride a frame.** The
  madness's arm leaves states 5, 6 and 7 alone and not state 2
  (0x46D280..0x46D2B7), so both ask for the same 0x40 (0x46D47C, 0x46E10A) and
  raise the same bit, which one update spends. `asks` in `lib/game/madRun.ts`,
  spent by `lib/game/walkHome.ts`; `unit/madness.spec.ts`.
- `[exe]` **No turn starts while any pig is mad**: every frame a timer is up
  raises `[0x537FC0]` (0x46D207), the post-blow wait's first test (0x495288).
  `settling` in `lib/game/battle/waits.ts`, `madLoose` in
  `lib/game/battle/listeners.ts`; `e2e/002/madness.spec.ts`.
- `[exe]` **The canister's end hands the view to the follow camera, mode 2, with
  no cut** (`weapons/madness-camera.md`). The canister is ridden like a grenade,
  and mode 2 goes on from the place and angles the ride had, raised at once to
  768 over the ground if it stood lower (0x4A1877..0x4A18BF).
  - At the pop it comes whether or not a pig was caught (0x432D22). With nobody
    caught the view holds, until a pig is thrown or walks home.
  - As the canister goes under it comes at once only when a pig was caught
    (0x437D70..0x437D82). With nobody caught the ride goes down with the
    canister, and mode 2 comes at the end of the sink (0x4357F9..0x435886).
  - It turns onto the last pig on the list with a running timer
    (0x43761C..0x437635), from the next frame on (0x4A165E..0x4A1682); a pig in
    the air or walking home at that moment is followed first
    (0x4A0258..0x4A0307). The turning starts whatever the ride looked at, off
    what the sound before it left in the latch's slots
    ([exe-fixes.md](../exe-fixes.md)); only with such a pig more than 7009 away
    on the flat does it wait until the view is more than 300 of yaw or 150 of
    pitch off that pig (`weapons/fire/follow-latch-cells.md`, 0x4A1578,
    0x4A185B, 0x4A1871).

  Code: `maddened` in `lib/game/shotCamera.ts` and `lib/game/blastCamera.ts`;
  specs `unit/madnessCamera.spec.ts`, `unit/shotCamera.spec.ts`.
- `[exe]` **The run is watched from there.** The camera stands still while the pig
  is within 7000 of it on the flat and past that glides a ninth of the excess a
  frame (`weapons/fire/follow-camera.md` § The handler, 0x4A1533..0x4A154D), so a
  mad pig, 60 a frame at most (`movement/walk-speed.md`), never gets more than
  about 7600 away from it, or than it was at the pop if that was further.
  `e2e/002/madness-paint.spec.ts` holds the remake's camera to that bound.
- `[exe]` **Any damage above zero leaves 25 frames at most** (`Pig::TakeDamage`,
  0x467BE1), so water and gunfire end it early; a later cloud can still rewind
  it. **A heal ends it at once** (`Pig::Heal`'s tail, 0x4680A6), and the
  end-of-turn pass zeroes the timer and released on every pig (0x467EDE):
  nothing remains. `lib/game/madness.ts`; `unit/madness.spec.ts`.
- `[exe]` **A mad pig's face is wild for the whole timer**, whatever its clip:
  eyes `3 + rand&1`, then mouth `3 + rand&1` — wide or angry eyes, an open
  mouth or gritted teeth (0x472A23..0x472A4E, `anim/faces.md`).
  `lib/game/face/pick.ts`; `unit/face.spec.ts`.
- `[exe]` **Its name plate's heart keeps its colour**: the plate does not test
  bit 4 (0x45A6C1..0x45A6DB). Any status bit, madness's included, counts for
  the heals' gate and the end-of-turn sneeze (`afflicted` in
  `lib/game/engine.ts`).
- `[exe]` **It steams red from its ears, snorts red and farts green.** Every
  frame on the ground it lets an 0x11 go from each ear (0x46D466; bone 2,
  (60, −90, ±70), 0x475644), released or not; with each shriek one 0x12 off the
  snout (bone 2, (150, 0, 0), 0x46D3F0); with each fart one 0x24 off the rump
  (bone 0, (−60, 60, 0), 0x46D4A0, 0x475682), none while the pig is hidden
  (0x4755EE..0x4755FF), and the fart sounds where the puff left. Each is five
  added sprites (0x488C57, recoloured at 0x48ABB8): (15,0,3), (15,0,0) and
  (0,15,0) of five bits. They leave at 10 a frame, climb faster and faster, 380
  in an ear's twenty frames and 42 in the others' seven, and swell to 237.5 and 225 at 640x480; each shivers
  −5..+4 a frame on every axis, off the battle's stream. The snort goes
  straight ahead (0x46D415); the ears' and the rump's go by the emitter's
  mirrored yaw ([../exe-fixes.md](../exe-fixes.md), "The emitter's puffs drift
  mirrored"). `effects/coloured-puffs.md`; `lib/game/madPuffs.ts`,
  `lib/game/fart.ts`, `lib/game/hurtPuff.ts`, `lib/game/emitter.ts`,
  `three/colouredPuffArt.ts`; `unit/colouredPuffs.spec.ts`,
  `e2e/002/madness.spec.ts`, `e2e/002/madness-puffs.spec.ts`. They wear
  `ptp1` (0x486EAF), the gas's own puff, under these colours
  ([../effects.md](../effects.md)).
- `[exe]` **A mad pig thrown out of a wall faces the throw**:
  `Pig::EjectFromWall` turns a pig to the bearing it throws it along
  (0x46FCAB) only while its timer is up and it is released (0x46FC85,
  0x46FC9A), whether it was wedged walking or landed in the wall; a sane pig
  keeps its own facing. `movement/flight-spin.md` § The other turns;
  `loose` in `lib/game/locomotion.ts`, written by `lib/game/madRun.ts`
  and `lib/game/tumble.ts`; `unit/madness.spec.ts`, `unit/locomotion.spec.ts`.
- `[exe]` **The computer prices the throw** as the scorer's kind 1 does: +350
  on a pig not mad when the probe finds, which reads the map's centre tile
  (0x442B07; [../computer-plan.md](../computer-plan.md)).

