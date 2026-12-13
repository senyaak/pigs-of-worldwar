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
  rides its blow or plays a dying clip: it burns on the spot, with kind 2's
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
  0x43..0x45 and 0x4B (0x476319; `weapons/melee.md` § The training dummy gets
  the same test), the boots being kind 1. The battle puts them on the one
  target list the barrel, the blade and the blast share, with the next id it
  makes (`bootsTarget`, `lib/game/targets.ts`; `hiddenFromBlast`,
  `lib/game/breakableBox.ts`; the blade's skip, `lib/game/strikes.ts`), and
  the `remains` carries that id, so the scene takes the pair down on the
  break's `taken` (`three/remains.ts`). Spec `unit/bootsProp.spec.ts` (#591).
- `[gap]` **The boots have no box in this engine**: the exe's 64 × 64 × 128
  (`objects/breakable-box.md`) stops a round at its faces and is bumped by a
  pig walking itself home; here a round meets them by the point test every
  boxless target has (`lib/game/bullets.ts`), and nothing walks into them (#1192).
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
  (`skills/shockwave-held.md`). The exe keeps the slots in rising skill order
  (the re-sort 0x468F80), so the four are the lowest four skills so marked; the
  rest of the inventory is gone with the pig, and the kit never spills. A
  spilled crate is an ordinary one: any pig that walks into it takes it, into
  a new slot of its own that it spills in turn. The byte is the remake's
  `Slot.gained` (`lib/game/inventory.ts`, `lib/game/pickpocket.ts`), the
  spill `lib/game/deathSpill.ts`, made at the corpse's end
  (`lib/game/corpses.ts`) through the scenery's `handOut`. Spec
  `unit/deathSpill.spec.ts`.
- `[gap]` **Where a spilled crate ends up.** The exe makes it asleep with its
  centre at the body's centre, which is 64 above where a crate standing on
  the ground has its own (0x464150 wakes nothing for a crate with no
  parachute, `objects/airship-crate-fall.md`), and the land death's own blast,
  set off after it, wakes and throws every pickup without a canopy within its
  reach (`weapons/fire/phantom-sweep.md`, the type gate 0x40A2C8, the wake
  0x4A9720). The remake stands the crate on the body's soles where it is made,
  as it stands the skip-turn ladder's, and no blast moves a crate.
  [#1075](https://github.com/senyaak/pigs-of-worldwar/issues/1075)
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

- `[exe]` **Where the dying body is.** No pig code moves a corpse while its
  dying clip plays: state 7 writes no position, and its clip's events move
  nothing (`damage/dying-body.md`, 0x46F9ED..0x46FB88). But the 6 → 7 edge takes
  the body out of the sweeps (0x46F6F4), and the physics still integrates a body
  that is awake (0x4167DD..0x4167F5). A pig killed by a BLAST is one: the
  phantom sweep woke it (0x40A309), the kill came before it could be made to
  fly, and no landing settles it. In wet water its dying starts on the first
  update with its feet down, with the velocity zeroed (0x46F614). Then it
  **falls straight down through the bed for the whole clip** under the pig's
  own force, about 11,700 exe units by the time the dispatcher reads its point
  (`damage/dying-body.py`). So its bang, and on the swamp its streamers, go off
  down there. Every other corpse lies where it came to rest, and its bang goes
  off there (the dispatcher's `P`, 0x46824B). The wet death of type 4 alone
  puts its blast 1000 exe units under the BED at the body's x and z, wherever
  the body is (`damage/remains.md`, 0x4688E0..0x4688EF; `WET_DEATH_DEPTH`).
  The engine carries it as `woken` on a blast's `killed`, and `lib/game/corpses.ts`
  integrates the fall (`CorpseFall`). Spec `unit/corpses.spec.ts`.
- `[exe]` **In wet water the dying starts as soon as the feet are down.** The
  state-6 arm, finding the corpse's feet down (within 0x20 of the ground,
  0x479B30) on a wet tile, marks the corpse itself and zeroes its velocity
  (`damage/dying-body.md`, 0x46F5C7..0x46F614). So the dying starts on that
  update, whatever the rest of the field is doing: no stage-still wait and no
  quiet, which stay the land's (0x46F62B). The branch asks nothing of how the
  pig died, so this holds for every corpse in the water. A FLYING corpse waits
  for its landing first (0x46F4EF..0x46F4F7); a woken one is not flying, so it
  starts mid-throw, and its fall starts from that point. `lib/game/corpses.ts`
  (`feetDownAt` and `inWater` on a riding corpse; the battle's `still` stops
  its flight). Spec `unit/corpses.spec.ts`, R1.
- `[exe]` **A blast wakes a corpse still lying in state 6.** The phantom sweep's
  candidates are the bodies without bit 0 of `[body+0x44]`, which only the
  6 → 7 edge sets (0x46F6F4), and it wakes and pushes each one whatever the
  pig's state (0x40A309, `weapons/fire/phantom-sweep.md`). `TakeDamage`
  returns at once for states 6, 7 and 8 (0x467AC9). So a corpse still riding
  its blow is woken and thrown like a living pig the blast kills, and takes no
  damage; a corpse whose dying clip plays is out of reach. `burst`
  (`lib/game/blast.ts`) asks `Corpses.wake`. Spec `unit/corpses.spec.ts`, R2.
- `[exe]` **A lost turn's poison leaves its corpse lying on dry ground.** When
  every pig of a side is frozen, the side loses its turn, and the pass at the
  handover can kill the pig it passes over by the poison; the card's end hands
  over with no pass to mark it (0x48F946, 0x48F95B, 0x4910A1). So it lies dead,
  not yet dying, through the turns after, and only the next turn that ends the
  ordinary way marks it and runs its dying (0x49772F, 0x49778A). In wet water
  it marks itself as any corpse does (0x46F60D). The exe's defect, built as it
  has it ([exe-fixes.md](exe-fixes.md)): `turns/lost-turn-corpse.md`;
  `leave` and `mark` in `lib/game/corpses.ts`, `lib/game/battle/handover.ts`,
  `lib/game/battle/turnEnd.ts`. Specs `unit/lostTurnCorpse.spec.ts`,
  `e2e/002/freeze.spec.ts`.
- `[gap]` **The cases `damage/dying-body.md` leaves open**, a bullet's or a
  blade's kill and a woken corpse on land. Their read is
  senyaak/pigs-disasm#299.
- `[exe]` **A pig that dies in the swamp's wet BURNS.** Its dying is the
  water's (the drown clip, as on type 4), and then its bang is
  kind 2's: id 0x42, which reads the grenade's picture, parameter row 0
  (`effects/parameters.md`), heard as a flame and a squeal and no `E_1`
  (`src/renderer/src/audio/battleAudio.ts`, off the `remains`). Spec
  `unit/momentSounds.spec.ts`. Reachable: all 1865 type-11 tiles of
  the shipped maps carry the water bit and wet art ([terrain.md](terrain.md)).
- `[exe]` **The burning body throws three to seven grey STREAMERS.** Kind 2's
  second effect, id 3, goes off at the same point as its blast (0x4689DD), the
  body's (above: where it came to rest, or deep under the map for a corpse a
  blast woke, where every streamer particle is retired at once), and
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
  `three/effects.ts` draws each particle as every setter particle is drawn
  (`three/moteSprite.ts`). Specs `unit/streamers.spec.ts`,
  `e2e/002/swamp-streamers.spec.ts` (the canvas).
