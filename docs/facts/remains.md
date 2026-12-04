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
- `[exe]` **The four bangs** (the arm table at 0x468B78):

  | kind | id | range | force | damage | heard |
  | - | - | - | - | - | - |
  | 0 land | 0x56 | 0x400 | 0xCB2 | 0xA00 (0x4688AD) | `E_1` |
  | 1 water | 0x5B | 0x800 | 0xA28 | 0x500 (0x468927) | `E_1` and `I_SPLASH` |
  | 2 swamp | 0x42 | 0x800 | 0xFA0 | 0x500 (0x4689A3) | `L_FLAME` at 100/110 (0x468A01), then `P_SQUEA1` or `P_SQUEA2` at 90/120 (0x468AA3) |
  | 3 gib | 0x56 | 0x800 | 0xFA0 | 0x500 (0x468A5F) | `I_STAB` and `P_FART2` |

- `[exe]` **The dying body lies still.** Nothing moves a corpse while its
  dying clip plays, in the water as on land: the exe's state 7 writes no
  position, its clip's events move nothing, and the corpse is out of the
  sweeps and at rest (`damage/dying-body.md`, 0x46F9ED..0x46FB88, 0x46F6F4).
  So its bang goes off where it came to rest (the dispatcher's `P`, 0x46824B).
  The wet death alone is put elsewhere: 1000 exe units under the BED at the
  body's x and z (`damage/remains.md`, 0x4688E0..0x4688EF; `WET_DEATH_DEPTH`).
  `lib/game/corpses.ts`; spec `unit/corpses.spec.ts`.
- `[exe]` **A pig that dies in the swamp's wet BURNS.** Its dying is the
  water's (the drown clip, as on type 4), and then its bang is
  kind 2's: id 0x42, which reads the grenade's picture, parameter row 0
  (`effects/parameters.md`), heard as a flame and a squeal and no `E_1`
  (`src/renderer/src/audio/battleAudio.ts`, off the id). Spec
  `unit/corpses.spec.ts`. Reachable: all 1865 type-11 tiles of
  the shipped maps carry the water bit and wet art ([terrain.md](terrain.md)).
- `[exe]` **The burning body throws three to seven grey STREAMERS.** Kind 2's
  second effect, id 3, goes off at the same point as its blast (0x4689DD), the
  body where it came to rest (`damage/dying-body.md`), and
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
- `[gap]` **The other bangs' noises.** The land death and the gib share id
  0x56 with the suicide (`SUICIDE_EFFECT_ID`, `lib/game/blast.ts`), so both
  are heard as `E_1000P`, and the wet death plays no `I_SPLASH`
  ([#401](https://github.com/senyaak/pigs-of-worldwar/issues/401)); the gib's
  force is 0xA28 here, not 0xFA0
  ([#402](https://github.com/senyaak/pigs-of-worldwar/issues/402)). Only
  kind 2's are built to the table above.
