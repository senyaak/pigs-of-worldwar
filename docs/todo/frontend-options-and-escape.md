# THE OPTIONS FAMILY AND THE ESCAPE CHAIN — read 2026-08-18, partly built

- **The OPTIONS family and the ESCAPE chain are READ 2026-08-18; what is
  left waits to be built** (`frontend/notes.md`, the 2026-08-18 sections).
  The OPTIONS screen itself (record 2) is BUILT, `ui/options.ts`, and so is
  VOLUME CONTROL behind its AUDIO bar (`ui/volumeControl.ts`,
  [menu.md](../facts/menu.md)); its other two bars stand dark, and each
  lights when its screen below lands: CONTROLLER SETUP
  senyaak/pigs-of-worldwar#100, CREDITS senyaak/pigs-of-worldwar#101.
  - **CONTROLLER SETUP** (record 41, kind 15) — the `pckey` poster
    unrolling 0→6 with `Indu013`, twelve actions in a six-row window, and
    remapping that WORKS (capture with swap-dedupe). Ours would bind the
    remake's controller instead.
  - **CREDITS** (record 45, kind 16) — a wall-clock scroll (~58.5 px/s) of
    fetext 503+ name/role pairs over the backdrop, a pig voice looping. The
    PC build draws only 18 of the ~150 shipped rows — dead PSX data; ours
    should run the whole list.
  - **The ESCAPE chain**: frontend ESC → REALLY QUIT? (24) from the squad,
    REALLY QUIT APP? (43) from the main menu (kind 19 IS the app-quit
    code); **in a MISSION esc is the PAUSE binding** — and that half is
    BUILT (2026-08-19): the game's own pause, sim frozen, sound suspended,
    "-GAME PAUSED-" gtext 173 over CONTINUE / MASTER VOLUME / SFX VOLUME /
    **SPEECH** / ABORT, the in-mission volume tweaks touching only the
    engine, ABORT asking ARE YOU SURE? on NO. `lib/game/pauseMenu.ts`,
    `ui/pauseMenu.ts`, `e2e/002/pause.spec.ts`. **The fourth row is SPEECH
    (175), not PIG VOICES (240)** — an earlier reading of this line said
    the latter and 240 has no reader in `.text` at all. What is still the
    FRONTEND's half — REALLY QUIT? and REALLY QUIT APP? — can reuse the
    kind-12 confirm module.
