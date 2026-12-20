# Saves

- **An older save is brought up to the current version at the door**, one
  version a step, before anything is checked (`upgrade` in
  `src/lib/game/save.ts`), so nothing after `parse` meets an old shape. Version
  3 added each pig's voice rotations ([pig-voices.md](pig-voices.md)); a
  version 2 file reads with every pig's at nought, which is what a version 2
  build had opened every mission on. Version 4 added `careerChosen`, whether
  the team has ever chosen a career, the exe's `[team+4]` bit 0 (`[exe]`
  `frontend/help-box.md` § The hint, 0x42C63F..0x42C644): a version 3 file
  reads as yes when a pig of its squad, or of a finished mission's record,
  wears a rank, which only a career's choice gives. One that lost every such
  pig, with no record of them, reads as no and may hear the promotion hint
  ([sergeant-promotion-hint.md](sergeant-promotion-hint.md)). Version 1 has no way up: its medal count
  cannot be turned back into medals. Spec: `unit/save.spec.ts`.

- `[deliberate]` **A save is REPAIRED at the parser, never downstream.**
  `parse` fills a short enemy table and defaults a missing `tutorial`, so
  nothing after it has to wonder. The rule was bought: a campaign begun before
  the enemies were drawn at birth saved `enemies: []`, which passed every
  check — `every` over nothing is true — and the pig map then painted all 25
  territories the brown "nobody". Play asked how a save could break a screen,
  and the answer is that it should not be able to: a file describing a
  campaign that cannot exist must not get past `parse`. Repairs there are
  SEEDED off the save itself, so they are pure and a file reads the same twice.

- **A new campaign takes the first free slot of the eight, or, all eight
  taken, the oldest of them** (`slotForNewGame` in
  `src/lib/game/saveSlots.ts`). The eight, `savearmy0..7`, are the exe's
  (`army/notes.md`, 0x42C3E7, 0x42C52D); which one a new game takes is the
  remake's own, because ours autosaves where the original asks on a SAVE ARMY
  screen. Two things in the saves folder are never written over: a file that
  is not one of the eight, though the listing holds it, and a save the listing
  found and could not read — the main process reports it and names it
  (`unreadable` in `listSaves`, `src/main/saves.ts`), and its slot is neither
  free nor the oldest. Eight slots none of which could be read leave the
  campaign unsaved, and the player is told. Specs: `unit/saveSlots.spec.ts`,
  `e2e/001/load.spec.ts`.
