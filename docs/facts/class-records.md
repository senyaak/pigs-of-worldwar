# A pig's record: its class's, or its family's

The class table holds a health, a walk grant and a kit per record. Which
record a pig is built from depends on how many players the game is for.

- `[exe]` **One player: the class itself.** In the campaign, and on the
  training ground, a pig starts with its own rank's kit and health
  (`skills/class-records.md`, `Pig::Pig` 0x4669F5). Code:
  `src/lib/game/classRecords.ts` (`recordFor`), `CLASS_KIT` in
  `src/lib/game/kits.ts`, `CLASS_HEALTH` in `src/lib/game/health.ts`.
- `[exe]` **More than one player: the class's family.** The pig constructor
  turns the class into one of six family records, by bands: 17 for class 0,
  18 for 1..3, 19 for 5..7, 20 for 8..10, 21 for 11..13, 22 for 4 and 14 up
  (`skills/class-records.md`, 0x4669DE..0x466A65). There are no dice in it.
  The pig's kit is copied from that record (0x466CB7) and its health taken
  from it (0x466A8C), so its rank inside the family makes no difference. The
  picker has no team test: the computer's pigs get the same. Code:
  `FAMILY_KIT` and `FAMILY_HEALTH`, and `Game`'s `playerCount`
  (`src/lib/game/game.ts`).
- `[exe]` **The families' health** is 60, 70, 75, 70, 70 and 65 for 17..22
  (`skills/class-records.py`). A family pig's ceiling, the one the healing
  hands, a medicine dart, a heal blast and a hospital fill up to, is that
  health (`[pig+0x3B8]`; the pig's `record`, `maxHealthFor`).
- `[exe]` **A pig walks at its record's walk grant**, the sixteenths of the
  walk request it covers (`+0x04`, copied to `[pig+0x3BC]` at 0x466AF1 and
  0x466B04): from the class in a game of one player (0x466AE8), from the
  family record in a game of more (0x466AFF). The classes 0..16 carry 13, 13,
  13, 13, 15, 13, 13, 13, 13, 14, 14, 13, 13, 13, 15, 15, 15; the families
  17..22 carry 13, 13, 14, 14, 15, 15 (`skills/class-records.py`). A grunt's 13
  covers 52 units an exe frame, a 15 covers 60; backwards is half each
  (0x46AD0D, 0x46AA1A). The water's cap of 16 swallows every grant, so all
  pigs swim alike. Code: `walkGrantFor` in `src/lib/game/walkGrant.ts`,
  `walkSpeed` and `walkBackSpeed` in `src/lib/game/movement.ts`, the driver's
  `walkGrant` on the locomotion state.
- `[exe]` **Record 23 never reaches a pig.** Its arm needs a flag that is only
  ever written 0 (`skills/class-records.md` § The flag at 0x5207A6 is never
  set).
- `[measured]` **How many players a MULTI-PLAYER battle is for**: every slot of
  the screen that is not OFF, since the game's own words count a computer side
  as a player ("UP TO 4 HUMAN OR COMPUTER PLAYERS", fetext 782). Today that is
  two, both PLAYER (`src/renderer/src/ui/multiPlayer.ts`, `playersFielded`).
  This is the remake's rule, read off the screen's words, until the exe's own
  count is read: what the exe counts for a computer slot is the open read
  senyaak/pigs-disasm#142. With two PLAYER slots the outcome is the same
  either way.
