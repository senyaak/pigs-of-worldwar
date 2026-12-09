# Ranks

- `[exe]` **A pig's badge and stripes are its class byte, through one table
  of seventeen rows.** `0x4D29C0` holds three bytes a class, 0..16: the career
  the badge is drawn from and the step that picks the stripe, none at step 0
  (`frontend/player-screen.md`; the player screen reads it at
  0x41D599/0x41D66C, the load screen's info panel at 0x42E370/0x42E3A0).
  `lib/game/ranks.ts` (`careerOf`, `stepOf`).
- `[exe]` **The stripes are `strp1` and `strp2`**, never `pip1/2`: the player
  screen blits the step's handle out of the slot table at 0x5119CC
  (0x41D5EB), and kind 5's loader fills steps 1 and 2 with FEBMP entries 197
  and 198 (0x4234F4, 0x423509, moved on at 0x423C46 and 0x423C64;
  `frontend/player-screen.md`). `ui/playerScreen.ts` (`STRIPES`).
- `[exe]` **Classes 15 and 16 wear the HERO's badge with no stripe**: their
  rows are career 5, step 0, the same as class 14. Their third byte is 1 and
  2 where every other row's is 0, and neither reader takes it.
- `[exe]` **Past row 16 the readers run on unbounded**, at class·3
  (0x41D592, 0x42E36B), into the padding at 0x4D29F3 and the multiplayer table
  at 0x4D29F8. Rows 17..23 all read career 0, step 0 — a heavy's badge, no
  stripe.
- `[exe]` **A class's tier is the rung of its career ladder**, the byte table
  at 0x4C2F10: a GRUNT 0, each career's three rungs 1..3, COMMANDO 4, the
  heroes 5..7. The computer's aim error reads it
  ([computer-aim.md](computer-aim.md); `ai/aim-error.md` § The rank tiers).
  `lib/game/ranks.ts` (`tierOf`).
