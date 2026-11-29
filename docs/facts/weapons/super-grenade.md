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
- `[gap]` **It bursts as one grenade.** Its destructor arm makes children in
  a loop and chains them behind itself (0x432F0B..0x43302D) before it
  leaves; row 27 in `lib/game/grenade.ts` has no `scatter`, so the remake's
  super grenade bursts once and makes none.
