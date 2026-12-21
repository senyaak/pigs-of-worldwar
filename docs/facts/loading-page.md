# The loading page

The page a battle's level loads under: the original's briefing page, 0x45C3D0
(`pigmap/notes.md` § The briefing page, `pigmap/loading-page.md`). Which
page, whether it holds and the bar's geometry are `lib/game/loadPage.ts`; the
drawing is `ui/briefing.ts`; the specs `unit/loadPage.spec.ts` and
`e2e/001/multiplayer-load-page.spec.ts`.

## Which page

- `[exe]` **A battle of one side — the campaign — loads under its mission's
  page**, `briefing\level<position>.bmp` (mode 2; the training ground's
  `level0.bmp` is mode 5), position 1 with the enemy's portrait pasted in at
  (342, 190) (`pigmap/notes.md` § The briefing page).
- `[exe]` **A battle of more than one side loads under `loadmult.bmp`**, the
  picture loose in `Language/Tims` (mode 1, the name at 0x4CFB18, 0x45CBED).
  The battle runner asks only the side count: any count but one is mode 1,
  at the first battle after the front end (0x47E095 → 0x47E0EE) and at every
  one after (0x47E905 → 0x47E981). So MULTI-PLAYER's listed levels,
  GENERATE's levels and the network's battles all load under it; CHEAT LEVEL
  SELECT launches the campaign's position, one side, and does not
  (`pigmap/loading-page.md`).

## The bar

- `[exe]` **The bar fills while the level loads**, drawn over either page the
  same way (0x45C5DD..0x45C65C for mode 2, 0x45CD5C..0x45CDD5 for mode 1): the
  load's step (0..17) times the float 1/17 times 328, truncated, is how wide
  it is; it takes the top 15 rows of `briefing\loadbar.bmp`, that wide, onto
  (152, 451), 16 high.
- `[exe]` **The bar steps once per stage of the load, 17 in all, and on
  nothing else**: each of the level load's progress stages calls 0x45CF90,
  which counts the step up, caps it at 17 (0x45CFA4, 0x45CFB0..0x45CFBD) and
  draws the page again (`pigmap/loading-page.md`). There is no clock: a slow
  load is a slow bar. Ours reports its own 17 stages — which of our loads
  makes each one is ours, the count is the exe's — through the `stage` the
  page hands the load (`ui/battle/open.ts`, `ui/briefing.ts`,
  `lib/game/loadPage.ts` `stepLoad`).

## When the load is in

- `[exe]` **One side: the page holds for a key**, and a key starts the
  mission (0x45D2E0, 0x480870; `pigmap/notes.md` § The pre-mission chain,
  step 6).
- `[exe]` **The hold draws no bar.** Every frame of it blits the page alone
  over the whole screen (0x45D46C..0x45D488). It builds a 330-wide bar's
  rectangles (`[0x4BC910]`, 0x45D3A9..0x45D426) and never draws them.
- `[exe]` **PRESS ANY KEY stands still, centred, two pixels above the bar's
  top**: y = trunc(sy·451) − 2 (0x45D3D9..0x45D3E1, 0x45D469), taken once
  before the hold's loop, so it does not creep; x = W/2, centred
  (0x45D497..0x45D4A3, through 0x481C20). At 640×480 that is y 449
  (`lib/game/loadPage.ts` `HOLD_TEXT_Y`).
- `[exe]` **More than one side: no hold.** The hold is called only for one
  side (0x47E2BC..0x47E2D2); a MULTI-PLAYER battle is up the moment its load is
  in, and its page takes no key.
- `[deliberate]` A level that will not open goes back to the squad from a
  campaign page and to the main menu from a multi-player one; the original's
  load cannot fail.
