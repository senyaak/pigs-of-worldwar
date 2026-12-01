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

- `[exe]` **A pig that dies in the swamp's wet BURNS.** Its dying is the
  water's (the drown clip and the sink, as on type 4), and then its bang is
  kind 2's: id 0x42, which reads the grenade's picture, parameter row 0
  (`effects/parameters.md`), heard as a flame and a squeal and no `E_1`
  (`src/renderer/src/audio/battleAudio.ts`, off the id). Spec
  `unit/corpses.spec.ts`. Reachable: all 1865 type-11 tiles of
  the shipped maps carry the water bit and wet art ([terrain.md](terrain.md)).
- `[gap]` **Kind 2's second effect, id 3** (0x4689DD), is not built: its Init
  arm spawns a handful of id-2 effects whose picture is not read. The read is
  senyaak/pigs-disasm#200; the build stays with
  [#377](https://github.com/senyaak/pigs-of-worldwar/issues/377).
- `[gap]` **The other bangs' noises.** The land death and the gib share id
  0x56 with the suicide (`SUICIDE_EFFECT_ID`, `lib/game/blast.ts`), so both
  are heard as `E_1000P`, and the wet death plays no `I_SPLASH`
  ([#401](https://github.com/senyaak/pigs-of-worldwar/issues/401)); the gib's
  force is 0xA28 here, not 0xFA0
  ([#402](https://github.com/senyaak/pigs-of-worldwar/issues/402)). Only
  kind 2's are built to the table above.
