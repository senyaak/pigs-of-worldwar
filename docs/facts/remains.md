# What a death leaves — the corpse's bang, by the ground it ends on

The death dispatcher takes a KIND, and each kind goes off with its own blast
and its own noises. The read is `damage/remains.md` in the disasm repo; the
build is `lib/game/corpses.ts` (`DeathKind`, `deathKind`, `DEATH_CHARGES`).

- `[exe]` **The kind of a whole body's death is the tile it ends on.** Kind 1
  where the masked type is 4 and the point is in the water (0x46FAC3 →
  0x46FB1C), kind 2 where the masked type is 0x0B, the swamp, and the point is
  in the water (0x46FB26 → 0x46FB80), and kind 0 for anything else (0x46FB84).
  So a body on the dry half of a shore or a swamp tile takes the land death.
  An overkill is kind 3 (0x467D10). `deathKind`; spec `unit/corpses.spec.ts`.
- `[exe]` **A crushed pig dies the swamp's death, kind 2, whatever the
  ground.** The pig update's crush arm ([walls-and-slopes.md](walls-and-slopes.md))
  pushes the 2 (0x46D88A / 0x46D89C) and jumps straight to the state-7 arm's
  call of the dispatcher (0x46D892 / 0x46D8A4 → 0x46FB86), so the body never
  lies waiting or plays a dying clip: it burns on the spot, with kind 2's
  blast, flame, squeal and streamers below, and leaves no boots
  (`damage/remains.md` § Who calls it). The `killed` it raises carries
  `crushed`, and `dispatchedAtOnce` (`lib/game/corpses.ts`) hands the corpse
  the kind at once, as it hands an overkill kind 3. Spec
  `unit/corpses.spec.ts`, R1.
- `[exe]` **A pig with no shore in reach dies on the spot, its kind off the
  wrong tile.** `Pig::MakeForShore` with no candidate on any ray skips states 6
  and 7 and sets no clip, and calls the dispatcher at once (0x4730D5..0x47321E;
  `water/notes.md` § Out of the water, `damage/remains.md` § The drowning with
  no way out). Its kind: 1 when bit 5 of the tile at index `(x & 0x3F) −
  ((z & 0x3F) << 6)` is set, the low six bits of the position made whole and
  not its tile (0x473152..0x47317E); else 2 when the tile really under it is
  masked type 0x0B, its water bit not asked (0x4731B0..0x4731ED); else 0
  (0x4731F1). So a pig stuck in type-4 water takes the wet death only when that
  unrelated tile happens to be water, and the land death otherwise, boots and
  crates included ([exe-fixes.md](exe-fixes.md)). The arm steps the side
  counters and calls no kill handler: it is nobody's kill
  (`damage/kill-handler.md` § The deaths that reach none of them). Both callers,
  the end of a turn's swim (`lib/game/walkAway.ts`) and the walk home
  (`lib/game/walkHome.ts`), raise `noShoreDeath` (`lib/game/noShore.ts`), whose
  `killed` carries `noShore`, the kind: `dispatchedAtOnce` hands it to the
  corpse list and the battle's listener credits no kill
  (`lib/game/battle/listeners.ts`). Spec `unit/noShore.spec.ts`.
- `[exe]` **Only a land death leaves the BOOTS.** Every kind but 0 jumps over
  the block that makes them and the crates (0x468335 → 0x468837): a death in
  the water or the swamp, a crush and an overkill leave nothing on the spot.
  `leavesBoots` (`lib/game/corpses.ts`) is the kind's test, and the scene
  stands a pair up only on a `remains` whose `boots` is a point
  (`three/battle/listeners.ts`). Specs `unit/corpses.spec.ts`,
  `e2e/002/swamp-streamers.spec.ts`.
- `[exe]` **Nothing is left outside the ±0x3000 box.** The body's x and z,
  each cut to a whole number, must lie strictly inside ±0x3000, or the whole
  kind-0 block, the boots and the crates alike, is jumped over (0x468362,
  0x46838B, 0x4683B4, 0x4683DD; `damage/remains.md` § Kind 0 only). So a land
  death at x = 0x3000 leaves nothing, and one at 0x2FFF leaves both.
  `insideDropBox` (`lib/game/deathSpill.ts`), used by `spillOf` and
  `bootsAt` (`lib/game/corpses.ts`). Spec `unit/corpses.spec.ts`, R1.
- `[exe]` **The boots stand on the collision ground, not at the body.** They
  go at the body's whole x and z (0x4685FD, 0x468611), at `Map::SampleHeight`
  there (0x46861D), and the new body's y is raised by twice its box's
  half-height (0x46864E..0x4686AA): the half-height is 32, from
  `MakeCollider(0, 0x80, 0x40, 0x40)` (0x48D2F6, 0x4AA942..0x4AA990). So their
  box's centre is 64 exe units over the ground and its underside 32 over it,
  however high the body died. `bootsAt` (`lib/game/corpses.ts`) puts that
  point on the `remains`, and `three/remains.ts` draws the BOOTS model's
  origin on it, the way every placed breakable is drawn on its record's point
  (`three/props.ts`). How the art sits on that origin is not read
  (`damage/remains.md` § Still open). Spec `unit/corpses.spec.ts`, R2.
- `[exe]` **The boots are a breakable prop of 200 points.** The dispatcher
  builds them with the breakable class's own constructor, 0x48D000(0x1D, …)
  at 0x468634, after the crates and before the land death's blast, with the
  health of row 1 of the table at 0x4D6D18, 200 points (0x4D6D1C;
  `damage/remains.md` § Kind 0 only). A round wears them down and breaks
  them like any piece of scenery, the heal-back included: they are built at
  rest (0x48D09B) and their kind 1 has `[obj+0xB2]` = 1, so the first hit
  that leaves them under 133⅓ points gives 50 back, once, and they break at
  0x7F or less (`objects/breakable-wake.md` § The heal-back, "the boots"
  named; `lib/game/pieceDamage.ts`). No map record, so never fixed. No
  blast meets them, their shape arm
  setting the bit that hides a body from a blast's sweep and from nothing
  else (0x48D2FE; `movement/pairing.md` § The bits a body carries); and no
  blade, whose pass over the breakables answers only the dummies' kinds
  0x43..0x45 and 0x4B (0x4762FB..0x476313; `weapons/melee.md` § The training dummy gets
  the same test), the boots being kind 1. The battle puts them on the one
  target list the barrel, the blade and the blast share, with the next id it
  makes (`bootsTarget`, `lib/game/targets.ts`, which gives them no
  box for a blast to meet; the blade's skip, `lib/game/strikes.ts`), and
  the `remains` carries that id, so the scene takes the pair down on the
  break's `taken` (`three/remains.ts`). Spec `unit/bootsProp.spec.ts` (#591).
- `[exe]` **A vehicle meets them at their box**, 64 × 64 × 128 and turned as the pig
  was (`objects/breakable-box.md`, 0x468634; `bootsNow` in
  `lib/game/battle/bodies.ts`), and driving into it removes them
  ([loose-scenery.md](loose-scenery.md)).
- `[gap]` **Nothing else meets that box here**: in the exe it stops a round at its
  faces and is bumped by a pig walking itself home; here a round meets them by a
  point test of their own (`nearBoots`, `lib/game/bullets.ts`), and nothing walks into
  them (#1192).
- `[exe]` **A land death spills, as crates, the first four slots the pig
  filled in the battle.** In the same kind-0 block, with the body strictly
  inside ±0x3000 on x and z (0x468362..0x4683DD), the dispatcher makes a crate
  (model 0x14, 0x4684F7) of each slot whose byte +8 is 1 (0x468477) while the
  bearing is under 0x1000 (0x46846B), holding that slot's skill and amount,
  0x84 out from the body at bearings 0, 0x400, 0x800 and 0xC00 (cos into x,
  sin into z, each cut toward zero off the exe's tables: 132 at bearing 0, 131
  at the other three; 0x44E620), at the body's height; the bearing moves only after a
  crate is made (0x468504; `damage/remains.md` § Kind 0 only). The byte is 1
  only on a new slot from a crate (0x4657B6) or a theft (0x47C63A); the kit
  copy writes it 0 (0x466CD7) and adding to a slot already held leaves it
  (`skills/shockwave-held.md`). The slots lie in rising skill order
  ([pig-slots.md](pig-slots.md)), so the four are the lowest four skills so marked; the
  rest of the inventory is gone with the pig, and the kit never spills. A
  spilled crate is an ordinary one: any pig that walks into it takes it, into
  a new slot of its own that it spills in turn. The byte is the remake's
  `Slot.gained` (`lib/game/inventory.ts`, `lib/game/pickpocket.ts`), the
  spill `lib/game/deathSpill.ts`, made at the corpse's end
  (`lib/game/corpses.ts`) through the scenery's `handOut`. Spec
  `unit/deathSpill.spec.ts`.
- `[exe]` **Where a spilled crate ends up: the corpse's own blast throws it.**
  It is made asleep with its centre at the body's centre, 160 over the ground
  (0x4684F7), turned about the vertical by its own bearing, so every second one
  lies crosswise (0x4684DA), and the land death's blast, set off after the spill (0x4688AD)
  132 units away, wakes it and throws it like any pickup with no canopy
  (0x40A2C8, 0x40A309, 0x40A500): out along its own bearing, up twice as hard,
  to stop dead where it first touches the ground
  ([thrown-crate.md](thrown-crate.md)). Spec `unit/thrownCrate.spec.ts`.
- `[exe]` **The four bangs** (the arm table at 0x468B78):

  | kind | id | range | force | damage | heard |
  | - | - | - | - | - | - |
  | 0 land | 0x56 | 0x400 | 0xCB2 | 0xA00 (0x4688AD) | `E_1` at 80/100 (0x4688B2..0x4688C9) |
  | 1 water | 0x5B | 0x800 | 0xA28 | 0x500 (0x468927) | `E_1` at 100/100 (0x46894B), then `I_SPLASH` at 100/100 (0x468AA3) |
  | 2 swamp | 0x42 | 0x800 | 0xFA0 | 0x500 (0x4689A3) | `L_FLAME` at 100/110 (0x468A01), then `P_SQUEA1` or `P_SQUEA2` at 90/120 (0x468AA3) |
  | 3 gib | 0x56 | 0x800 | 0xFA0 | 0x500 (0x468A5F) | `I_STAB` at 80/130 (0x468A86), then `P_FART2` at 100/120 (0x468AA3) |

  The gib throws hardest of the three that reach 0x800: the wet death's range
  and damage with the swamp's force. `DEATH_CHARGES` (`lib/game/corpses.ts`);
  spec `unit/corpses.spec.ts`, which throws a pig standing 1024 from a gib.

- `[exe]` **The noises are the arm's, not the blast's.** Each arm plays its own
  sounds and the effect it raises plays none (`anim/moment-sounds.md` § The
  boots), so the corpse's charges are `quiet` (`DEATH_CHARGES`) and the
  `remains` carries the kind (`death`), which `audio/battleAudio.ts` plays the
  table's sounds off (`audio/battle.ts`, `deathLand` … `gibFart`). Specs
  `unit/momentSounds.spec.ts` (R3), `unit/corpses.spec.ts`.

- `[exe]` **A blow does not kill: the pig dies at the turn's end, or in the
  water.** A bullet, a blade, a hull, a blast (cause 0) and a hard landing
  (cause 4) leave a pig under one point alive at that health, nought and below
  included (0x467D1F, 0x467D23). It flies, settles and stands there, its plate
  saying RIP in place of the heart and the number (`scanner/name-plate.md`,
  0x45A88E). The one blow that kills on the spot is the overkill, more than
  sixty points past nought, and that is the gib (0x467CB1..0x467D10).
  Everything else waits for a cause that kills: the water's bite, its first
  with the pig's feet down and never while it flies (cause 1,
  0x4700E5..0x4700FF, 0x470012..0x47003F; the classes a one-player game's water
  spares take a token 128th there, 0x4700BC..0x4700CE); the poison in its
  own turn, or as that turn is lost (cause 3, 0x47041E; [turns.md](turns.md));
  or the pass at the end of the turn (cause 5).
  The pass goes over the pigs once the field has been quiet for fifteen frames,
  puts a health under nought up to nought, kills the first one under a point,
  marks it and watches it die — 2.98 s, or from 1.49 s on until any key, and
  until its body is gone (mode 15, 0x4977FC, 0x491908..0x4919BA) — and looks
  again after fifteen more quiet frames (mode 14, 0x4919B0, 0x495340):
  so they die one at a time, in the pigs' order and not the blows' (0x497760,
  0x4976E0, 0x467EC0, 0x49778A). The kill counts for the pig whose turn is
  ending, and the battle is decided only after it. `damage/dying-body.md` § No
  blow kills on the spot and § Who kills it, and when. `Cause`, `hurtPig` and
  `bleedOut` in `lib/game/health.ts`, `settle` in `lib/game/reaction.ts`,
  `turnEndPass` in `lib/game/battle/hurtWatch.ts`, `lib/game/drowning.ts`;
  whether a pig is dead is its own mark (`isDead`), never its health. Specs
  `unit/deathAtTurnEnd.spec.ts`, `unit/health.spec.ts`, `unit/reaction.spec.ts`.
- `[exe]` **Where the dying body is.** No pig code moves a corpse while its
  dying clip plays: state 7 writes no position, and its clip's events move
  nothing (`damage/dying-body.md`, 0x46F9ED..0x46FB88). Its body is asleep when
  the pass or the bite kills it, a blast's victim included, so a corpse lies
  where it settled, in wet water too, and its bang goes off there (the
  dispatcher's `P`, 0x46824B). The wet death of type 4 alone puts its blast
  1000 exe units under the BED at the body's x and z (`damage/remains.md`,
  0x4688E0..0x4688EF; `WET_DEATH_DEPTH`).
- `[gap]` **A bang outside a mount goes off 21.5 too low here**: the dispatcher's
  `P` is 5 under the body's own point (0x468299), so 155 over a standing pig's
  feet, and `finish` in `lib/game/corpses.ts` takes the drawn model's origin,
  133.5 over them (`originY`, `lib/game/body.ts`).
- `[exe]` **One corpse falls through the bed: a lost turn's, thrown into wet
  water.** A corpse a lost turn left lying (below) is still in the sweeps, so
  another pig's blast wakes it and throws it (0x40A309). It does not fly and no
  landing settles it: in wet water its dying starts on the first update with
  its feet down, with the velocity zeroed (0x46F614), and the physics, which
  still integrates a body that is awake (0x4167DD..0x4167F5), takes it straight
  down through the bed for the whole clip, about 11,700 exe units by the time
  the dispatcher reads its point (`damage/dying-body.py`). So its bang, and on
  the swamp its streamers, go off down there. `damage/dying-body.md` § The one
  awake corpse found, `turns/lost-turn-corpse.md`; `wake` and `CorpseFall` in
  `lib/game/corpses.ts`. Spec `unit/corpses.spec.ts`, R4.
- `[exe]` **In wet water the dying starts as soon as the feet are down.** The
  state-6 arm, finding the corpse's feet down (within 0x20 of the ground,
  0x479B30) on a wet tile, marks the corpse itself and zeroes its velocity
  (`damage/dying-body.md`, 0x46F5C7..0x46F614). So the dying starts on that
  update, whatever the rest of the field is doing: no pass and no quiet, which
  stay the land's (0x46F62B). The branch asks nothing of how the
  pig died, so this holds for every corpse in the water. A FLYING corpse waits
  for its landing first (0x46F4EF..0x46F4F7); a woken one is not flying, so it
  starts mid-throw, and its fall starts from that point. `lib/game/corpses.ts`
  (`feetDownAt` and `inWater` on a corpse not yet dying; the battle's `still`
  stops its flight). Spec `unit/corpses.spec.ts`, R1.
- `[exe]` **A blast wakes a corpse still lying in state 6.** The phantom sweep's
  candidates are the bodies without bit 0 of `[body+0x44]`, which only the
  6 → 7 edge sets (0x46F6F4), and it wakes and pushes each one whatever the
  pig's state (0x40A309, `weapons/fire/phantom-sweep.md`). `TakeDamage`
  returns at once for states 6, 7 and 8 (0x467AC9). So the corpse a lost turn
  left, the one that lies in state 6 while anything moves, is woken and thrown
  like a living pig, and takes no damage; a corpse whose dying clip plays is out
  of reach. `burst`
  (`lib/game/blast.ts`) asks `Corpses.wake`. Spec `unit/corpses.spec.ts`, R2.
- `[exe]` **A lost turn's poison leaves its corpse lying on dry ground.** When
  every pig of a side is frozen, the side loses its turn, and the pass at the
  handover can kill the pig it passes over by the poison; the card's end hands
  over with no pass to mark it (0x48F946, 0x48F95B, 0x4910A1). So it lies dead,
  not yet dying, through the turns after, and only the next turn that ends the
  ordinary way marks it and runs its dying (0x49772F, 0x49778A). In wet water
  it marks itself as any corpse does (0x46F60D). The exe's defect, built as it
  has it ([exe-fixes.md](exe-fixes.md)): `turns/lost-turn-corpse.md`;
  `mark` in `lib/game/corpses.ts`, `nobodyCanAct` in `lib/game/missedTurn.ts`,
  `lib/game/battle/handover.ts`. Specs `unit/lostTurnCorpse.spec.ts`,
  `e2e/002/freeze.spec.ts`.
- `[exe]` **A pig that dies in the swamp's wet BURNS.** Its dying is the
  water's (the drown clip, as on type 4), and then its bang is
  kind 2's: id 0x42, which reads the grenade's picture, parameter row 0
  (`effects/parameters.md`), heard as a flame and a squeal and no `E_1`
  (`src/renderer/src/audio/battleAudio.ts`, off the `remains`). Spec
  `unit/momentSounds.spec.ts`. Reachable: all 1865 type-11 tiles of
  the shipped maps carry the water bit and wet art ([terrain.md](terrain.md)).
- `[exe]` **The burning body throws three to seven grey STREAMERS.** Kind 2's
  second effect, id 3, goes off at the same point as its blast (0x4689DD), the
  body's (above: where it came to rest, or deep under the map for a lost turn's
  corpse a blast threw in, where every streamer particle is retired at once), and
  draws nothing itself: its Init throws `rand() % 5 + 3` children of id 2
  (0x48831D) and it is gone on its first update (`effects/streamers.md`). Each
  child is a head of three grey (0x4210) particles on one launch, `rand() % 800
  − 400` sideways on x and on z and `rand() % 200 + 200` up (0x4882BC), falling
  30 a step (type 6, setter 0x486CCD); while its first particle is younger than
  90 it lays two grey puffs a step, one where the head is and one halfway back,
  which stay put, swell from 40 to 79 in the size law and are gone in fifteen
  steps (type 0x1E, setter 0x487043; the arm 0x48A9D8). Thirty particle slots a
  child, so nine puffs are refused over a life; the head is gone on step 50 and
  the last puff on step 58, 2.3 s (`effects/streamers.py`). A particle under exe
  y −5000 is retired at once (0x48A75A), which cuts a low death's trail short.
  The launches are rolled off the battle's stream, as the exe rolls them inside
  the dispatcher. `lib/game/streamers.ts` throws and steps them, announced by
  the corpse as `streamersThrown` (`lib/game/corpses.ts`), and
  `three/effects.ts` draws each particle as every one in the soft blob is drawn
  (`three/moteSprite.ts`, `moteSprite`). Specs `unit/streamers.spec.ts`,
  `e2e/002/swamp-streamers.spec.ts` (the canvas).

## A pig that dies in a vehicle or a building

`damage/dying-inside.md`. The poison at the top of the pig's own turn is what
kills one in there (0x470413..0x47041E). Code: `died`, `holdsBody` and `seatedAt`
in `lib/game/indoors.ts`, `unwatched` in `lib/game/corpses.ts`; specs
`unit/dyingInside.spec.ts`, `e2e/002/dying-inside.spec.ts`.

- `[exe]` **It is never drawn again, its shadow neither**: while it lies, while it
  dies and after (0x44E43E..0x44E4FC). It leaves the mount's list and is inside
  nothing (0x467D54..0x467D7E); the mount keeps its other pigs (0x43F880,
  0x49A3D0).
- `[exe]` **On land its death plays at the mount's middle**, where the last seat
  left its body (0x440124..0x44018D, 0x49A5F2..0x49A64D). The turn ends at once
  (0x467D4F), its pass cuts to that point ([camera.md](camera.md), mode 3), the
  dying line plays, and then the bang goes off 5 under it (0x468299), the crates
  come at its height (0x468492..0x4684F7) and the boots on the ground below
  (0x4685FD..0x4686AA).
- `[exe]` **Afloat, in an amphibious vehicle, it drowns at once and unseen**: the
  feet of a body in there are down, so it marks itself with no pass
  (0x46F5C7..0x46F614), with the drowning's sound (0x46F73C..0x46F856) and the bang
  1000 under the bed, and the camera is not sent to it (0x46F60D).
- `[exe]` **The mount breaking leaves the corpse as it is.** The finish puts out the
  pigs of the mount's list, and this one is on it no more: it is not drawn, and
  the blast does not throw it, its body being out of the physics since it went in.
  One still listed in another mount gets up when that one breaks
  ([buildings.md](buildings.md)).

## A dead pig knocked up

A defect of the exe, built as it has it ([exe-fixes.md](exe-fixes.md)). Code
`lib/game/revival.ts`; specs `unit/deadKnockedUp.spec.ts`,
`e2e/002/dead-pig-stabbed.spec.ts`.

- `[exe]` **A blade reaches a pig that lies dead or is dying, and flings it.** The
  strike's skip list is states 8, 1, 4 and 3 (0x475C05..0x475C29), so 6 and 7 are
  hit, by any of the five skills and the prod. No number shows and nothing is
  taken (`TakeDamage` returns at once, 0x467AC9..0x467AE4), but the pig squeals
  (0x476079..0x476097), is winded by the weapon's knockback
  (0x478621..0x478631), takes the camera (0x4760A2..0x4760BB) and is thrown at
  45° like a living one (0x4786A6..0x4786C8). One whose body is gone is passed
  through. `damage/blade-on-corpse.md`; `lib/game/strikes.ts`.
- `[exe]` **It lands standing, alive at no points.** The knockdown wrote state 5
  over the death (0x470C88) and the settle writes 0 (0x471539..0x471544); the
  health is the 0 the death left (0x467D96). The first death leaves nothing: a
  clip cut short never reaches the dispatcher (0x46FB88), so no bang, no boots
  and no crates.
- `[exe]` **The turn's end kills it again**: the pass takes any pig under a point
  (0x467EF2..0x467F03), with the whole of a death and the kill handler's second
  count for the acting pig (0x467D34; `damage/kill-handler.md`). A pig that
  stands so gets no turn before that, and wet water's bite kills it at once.
- `[exe]` **A round knocks up a corpse still lying**, state 6: it squeals, takes
  twice the damage as fatigue (0x47883E..0x478859) and a round's push on top of
  what it was moving at (0x478AA1..0x478AB2). A dying one's body is out of the
  physics (0x46F6F4), so a round flies through it. Of a volley the first hit gets
  it up, and those past the burst's absorbed ones hurt it, alive by then.
  `weapons/fire/hit-by-projectile.md`; `lib/game/bullets.ts`.
- `[exe]` **A MEDIC DART in a corpse still lying brings it back to life.** The heal
  tests no state (0x4787D6..0x47880C, 0x467FD0): up to forty points, and then the
  same knockdown, so it lands with them and the pass leaves it be.
- `[exe]` **A hull run into one knocks it up, whatever the hull.** A tank's blow is
  refused, but the throw, the squeal and the turn's end come all the same
  (0x4781AC..0x4781DF, 0x47843F); a carrier takes no dead pig aboard and knocks it
  the same way (0x47820E, 0x4782ED..0x478411). `lib/game/ram.ts`.
- `[exe]` **The spin of the blasts that threw it dead shows then.** Each blast adds
  its spin to a corpse in state 6 as to the living (0x40A3EB..0x40A414), and only a
  flying pig turns (0x46EACA), so it is kept unseen until something gets the
  corpse up, and the settle clears it (0x471600). `movement/flight-spin.md` § A
  dead pig's spin; `keepSpin` in `lib/game/corpses.ts`.
- `[gap]` **A medicine ball bursting by a corpse still lying does nothing to it
  here** (senyaak/pigs-of-worldwar#1719): `mend` in `lib/game/blast.ts` passes over
  every dead pig, where the ball's heal in the exe tests no state
  (0x4778C6..0x477914), so the corpse's health rises.
- `[gap]` The record of the second death — the side's count of its fallen and the
  pig's place in the order of deaths (0x468AF4..0x468B02) — is
  senyaak/pigs-of-worldwar#1677: `ui/battle/record.ts` keeps a pig once.
