# Which skills a player can get, and where

The owner's order of 2026-11-29: nothing is built for a skill a player cannot
meet. `e2e/000/skill-sources.spec.ts` measures it over the 61 shipped POGs,
the 17 class kits and the six family records, and pins one row per skill. Its
table is the reference; this file says what it found.

## The verdicts

- `[exe]` `[measured]` **CAMPAIGN** — the player can have it in the campaign:
  1..21, 26..29, 31..48, 50..55, 57..62 and 65. Three of them are controls,
  met without a slot (`skills/menu.md` § Reachability): **60 VEHICLE INOUT**
  by the door button beside a vehicle (OASIS's TANKs, SNAKE's CARRYs, BAY's
  AMLAUNCH), **61 BUILDING INOUT** by the door button beside a building (the
  BIG_GUNs, PILLBOXes, tents and shelters of seventeen campaign maps), and
  **62 EJECT PIG** in a troop carrier's first cell (BAY, SNAKE).
- `[exe]` `[measured]` **CAMPAIGN-ENEMY — 56 SHOCKWAVE.** Only the ACE carries
  it (class 16's kit, exe 0x4d02e0, its last pair 56 ∞ at 0x4D0B50), and the
  only markers naming class 16 are FINAL's five enemy `AC_ME`, one ACE for
  each nation but the player's (`army/final-army.md` § 3). An ACE never
  fires it: no computer pig ever chooses 56 (`ai/skill-choice.md`,
  [senyaak/pigs-disasm#177](https://github.com/senyaak/pigs-disasm/issues/177)),
  so the player never meets it used against them. The player can hold it only
  by stealing it from one of FINAL's ACEs with 54 PICK POCKET, which takes one of the
  victim's filled slots at random: 1 in 14 against an ACE that has used
  nothing (`skills/shockwave-held.md`, 0x47C4F6..0x47C504), and the thief
  gets 56 unlimited (0x47C623..0x47C629). Killing an ACE never drops it: 56
  is a kit slot, and a death spills none (the routes, below). The random drop
  lists it too, but that drop never comes on a shipped map (below).
- `[exe]` `[measured]` **SKIRMISH only** — **22 ROLLER GRENADE, 24 FREEZE GAS,
  25 MADNESS GAS, 49 MORTAR (the AM_TANK's).** No kit holds them and no
  campaign map places them. FREEZE: crates on ICE and DVAL2 (6). MADNESS:
  crates on DBOWL (12) and CMASS (9). Both are on the generated level's table
  too. DVAL's six FREEZE crates and DEMO2's one of MADNESS are never met, no
  menu offering either map (below). 49 is in the AM_TANK's
  magazine, and only the six `GEN*` sets place an AM_TANK.
- `[exe]` `[measured]` **TWO OR MORE PLAYERS only — 30 GRENADE LAUNCHER.**
  No class's own kit holds it, and no map, mount or drop gives it, but the
  family records 17, 19, 20 and 21 carry it unlimited. So in a game of two or
  more players a pig of class 0 or 5..13, the player's as well as the
  computer's, has it from the first turn (`skills/class-records.md`,
  0x4669DE..0x466A65, the kit copied at 0x466CB7). The campaign is a
  one-player game, so it never meets it.
- `[exe]` `[measured]` **NOWHERE** — **0 NONE, 23 CONFUSION GAS, 63 MAP
  VIEW, 64 BINOCULARS and 66 SURRENDER.** Nothing below hands them over. The
  three controls never reach a menu: the menu builder's one literal skill is
  65 (0x468F13), no class record, map byte, building or vehicle magazine
  holds them, and no literal 63, 64 or 66 is handed to a pig anywhere in the
  code (`skills/menu.md` § 63 MAP VIEW, 64 BINOCULARS, 66 SURRENDER). The one
  writer of the skill in hand not ruled out is the AI's own request, whose
  records are not read (the note's Open).

## The routes, and where each was read

- `[exe]` **The class kits.** `CLASS_KIT` (0x4d02e0, `lib/game/kits.ts`). A
  kit counts for every class the promotion tree reaches from the GRUNT
  (0..14, the pair table 0x4D2980, `lib/game/ranks.ts`), and for a class
  outside it only on the maps whose markers name it (`lib/game/spawns.ts`).
  This is the kit of a one-player game.
- `[exe]` **The family records — two or more players.** In a game of more
  than one player `Pig::Pig` gives every pig its family's record of the same
  table instead of its class's, and copies the kit from it: 17 for class 0,
  18 for 1..3, 19 for 5..7, 20 for 8..10, 21 for 11..13, 22 for 4 and 14 up
  (`skills/class-records.md`, 0x4669DE..0x466A65 and 0x466CB7; the respawn
  0x467220 picks the same). The picker has no team test. Every band holds a
  class of the tree, so all six count. Record 23 never reaches a pig: its arm
  needs a flag that is only ever written 0. Built: `FAMILY_KIT`
  (`lib/game/kits.ts`), [../class-records.md](../class-records.md).
- `[exe]` `[measured]` **Placed crates.** A record with field 14 = 19, whose
  contents go through the table 0x4D9DC8 (read at 0x4A5B7A, `Map::Load`
  builds the crate at 0x4A5C0C). A weapon crate with nothing written in it, on
  SEPIA1, ICEFLOW, RIDGE and CMASS, gives one of the random drop's 31 skills
  ([../rolled-crates.md](../rolled-crates.md)): skirmish maps all, and no skill
  has its verdict from them.
- `[exe]` `[measured]` **Objective drops.** A record whose command makes a
  crate when its object is finished: field 14 = 1 or 13, run by 0x4AA170 (a
  dummy broken, a crate taken, a pig, building or vehicle gone), or 7, run by
  0x4A7730 when the object is re-filed on the ground. The loader turns field
  15's high byte into a skill through 0x4D9DC8 for exactly these three
  opcodes (0x4A624A), and 0xFF is health. Field 14 = 2, 8 and 14 make a
  medal, not a skill. Disasm: `skills/crate-makers.md`.
- `[exe]` `[measured]` **Mounts.** A pig inside fires from the mount's own
  magazine: BIG_GUN 39..44 (`weapons/artillery.md`, 0x43F4B1), PILLBOX 45 and
  46 (`weapons/emplaced.md`, 0x43F439), TANK 47 and 48 (0x499B09), AM_TANK 48
  and 49 (0x499B90), and the troop carriers AMLAUNCH and CARRY 62 EJECT PIG,
  the menu's first cell, its amount the passengers aboard besides the first
  (`skills/menu.md` § A vehicle's magazine, 0x499C15).
- `[exe]` `[measured]` **The door button.** By a vehicle it puts 60 in the
  pig's hand, by a building 61, without the menu (`skills/menu.md` § 60
  VEHICLE INOUT and 61 BUILDING INOUT, 0x492997 and 0x492F0C); a carrier
  driven into a team-mate hands him 60 too (0x4782B0). The scans that pick
  what a pig may get into refuse no kind of building and, of the vehicles,
  only PP1, which no map places (`objects/door-scan.md`, 0x46C742). So every
  BIG_GUN, M_TENT1, M_TENT2, PILLBOX, SHELTER and TENT_S a map places counts
  for 61, and every AMLAUNCH, AM_TANK, TANK and CARRY for 60.
- `[exe]` **The airship's wreck.** 57, 58 or 59 at `rand % 3`, on any map but
  the training ground, while fewer than five crates are on the field
  (`objects/airship.md`, 0x49AD7C). Never in a network game, which the ambient
  airship does not cross (0x4916A3; [../ambient-airship.md](../ambient-airship.md)).
- `[exe]` **The random drop.** Only in a game of two or more players: the
  battle's setup arms it on that branch alone (0x4307B0, 0x430862). A skill
  crate rolls one of 31 skills, one in 31 each: 5, 6, 8, 9, 10, 14..18, 20,
  21, 22, 24, 25, 26, 28, 29, 31..38, 50, 56..59 (GiveSkill, the table
  0x465A28). It rolls 1, 2 or 3 of it at 7, 2 and 1 in ten. **On none of the
  55 shipped maps outside the `GEN*` sets does it ever make a crate**: it
  keeps only a point that is wet on a tile that is not water by type
  (0x49752D..0x497548), and none of them has one in its reach
  (`skills/random-drop.md`, which leaves the generated levels open;
  [#296](https://github.com/senyaak/pigs-of-worldwar/issues/296)). No verdict
  above rests on it.
- `[exe]` **The generated level's crates.** Only on a generated level (map
  id 0x35 and up, 0x453F8A): up to ten crates from a 19-row weighted table,
  holding 10, 11, 13, 15, 16, 18, 21, 24, 25, 26, 28, 31, 32, 34, 38, 50, 54
  and 59 (0x4532B0). The table's last row, 58, is never drawn: the pick is off
  by one (0x453569..0x453579, `objects/gen-objects.md` § The crates;
  [../exe-fixes.md](../exe-fixes.md)).
- `[exe]` **The skip-turn ladder — the AI's alone.** An AI pig that ends turn
  after turn with SKIP TURN is sent a crate by parachute: an unlimited 29
  after four, two 57 after three more, an unlimited 50 after three more, five
  58 after two more (0x496FDD..0x4972CA; the team test at 0x496ED6).
- `[exe]` **A pig's death** spills as crates the first four slots it filled
  in the battle, never its kit. The spill makes a crate only of a slot whose
  byte +8 is 1 (`damage/remains.md` § Kind 0, 0x468477), which only a new slot
  from a crate (0x4657B6) or from a theft (0x47C63A) gets; the kit copy writes
  it 0 (0x466CD7). The bearing moves only after a crate is made (0x468504), so
  the four are the first four such slots in slot order
  (`skills/shockwave-held.md`). **54 PICK POCKET** takes a whole slot from
  any pig (`lib/game/pickpocket.ts`; 0x47C4F6..0x47C504). Neither adds a skill
  that is not already on the field: the spill gives back only what the pig
  took from a crate or another pig, and the theft moves a slot another pig
  holds.
- `[exe]` **65 SKIP TURN is always on the menu.** The menu builder writes it
  as the last cell, unlimited, whatever the pig carries (`skills/notes.md`,
  0x468F13).

## Counted, and not counted

- `[exe]` A record counts only if the loader builds it for that many players
  (0x4a58cb, `existsForPlayers`): one player on a campaign map, any of one to
  four elsewhere.
- `[measured]` EASY and HILLBASE are shipped POGs that no map id names (the
  table 0x4D1990), so nothing can load them and they count for nothing.
- `[exe]` "Skirmish" means a map id past the campaign (26..58), and **the
  level select offers 24 of them by name**: 27..29, 31..48 and 50..52 (the
  lists 0x4D2B10, 0x4D2C50, 0x4D2D90 and 0x4D2ED0, the select 0x42CA07;
  `frontend/skirmish-level-select.md`; the maps by list are in
  [../menu.md](../menu.md)). The six generated sets, 53..58, come only through
  GENERATE. **26 DEMO, 30 DVAL and 49 DEMO2 are never offered**, so a crate on
  them counts for nothing, though the spec's table prints it. No verdict above
  rests on one: every skill they place has another route.
- `[exe]` **A network game swaps skills out of its crates**, and no other game
  does: 23..26, 34 and 57..59 become 16 GUIDED MISSILE, and 20 becomes 10
  HEAVY M-GUN, as a crate is made and again as it is opened (0x464309,
  0x4655CC; `skills/crate-makers.md`). The flag both ask, `[0x51ABC8]`, goes
  up only as a battle is launched with a network session held (0x42DCEF;
  `frontend/network-game-flag.md`). In the campaign, the training ground and
  MULTI-PLAYER on one machine a crate holds what was placed.
- `[gap]` The swap is not built: a crate in a network battle hands over what
  was placed (`lib/game/scenery.ts`;
  [#1574](https://github.com/senyaak/pigs-of-worldwar/issues/1574)).
