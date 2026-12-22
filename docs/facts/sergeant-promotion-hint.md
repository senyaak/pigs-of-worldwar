# The sergeant's promotion hint on the squad screen

The one thing he says in the menus of an ordinary campaign: file 22, line 1.
Read in `frontend/help-box.md` § The hint (0x42CCC0..0x42CD63). Code: whom it
is for and the once-a-launch latch in `src/lib/game/promotionHint.ts`, asked
every tick by `src/renderer/src/ui/playerScreen.ts`, wired in `main.ts`.

- **It is for a team that holds promotion points and has never chosen a
  career**, at campaign position 5 or less, and not named NAUGHTY PIGS. The
  question is asked every frame the squad itself is on show, so not under the
  pig menu or CAREER PATH. `[exe]` 0x42CCC0..0x42CD17.
- **A team that had no points hears it as the first token lands**, not as the
  screen comes up: the award leaves the team's points as its tokens start to
  fly in, and each that lands gives one back. `[exe]` `frontend/coins.md`,
  0x419762, 0x4197E2. The tokens start with the squad's slide-in, and the
  question is asked before the tick's landings (0x42775B, 0x42766F), so he
  speaks on the tick after the first one lands
  ([frontend-particles.md](frontend-particles.md)).
- **The light goes to the first pig with a click, the music stops, and he
  speaks `SGEN2201` at 100.** The click is `click2` at 20, and it sounds even
  if the first pig was lit already. `[exe]` 0x42CD19..0x42CD5E,
  0x427E95..0x427E9D, 0x43C680. The music comes back within 200 menu frames of
  the line ending ([music.md](music.md)).
- **With SPEECH off only the line is missing.** The light, the click, the
  music's stop and the quiet menus after it happen all the same, and the hint
  is spent. `[exe]` 0x43B856, tested inside the sergeant's player alone.
- **Once a launch of the game**, not once a campaign: the latch is memory,
  nothing clears it, and no save holds it. `[exe]` `[0x51AAD4]` bit 0,
  0x42CD3E.
- **From then until the game closes the menus' own steam and glints are
  gone** ([frontend-particles.md](frontend-particles.md)). `[exe]` 0x42CD36,
  0x419630.
- **"Never chosen a career" is the save's `careerChosen`**, the exe's
  `[team+4]` bit 0: CAREER PATH's choice sets it and only a new team clears
  it, so it outlives the pig ([saves.md](saves.md)). `[exe]`
  0x42C63F..0x42C644, 0x4822B5, 0x4826EF.
- **Leaving the menus cuts him.** Moving between the menus' screens does not;
  closing the front end, for a mission or a film, frees its sounds with the
  music. `[exe]` 0x426CA0, 0x439B4D.
- **No help box goes with it.** The exe has strings for a HELP prompt, EXIT
  HELP and a panel for every screen (`fetext` 764..782) and prints them only
  while a byte nothing writes is set, so the player never sees one and the
  remake has none. `[exe]` `frontend/help-box.md` § The drawer,
  0x429EB7..0x429F72.
- Specs: `unit/promotionHint.spec.ts`, `unit/promotion.spec.ts`,
  `unit/save.spec.ts`; end to end in `e2e/001/promotion-hint.spec.ts`
  and, for a first award, `e2e/002/first-award.spec.ts`.
