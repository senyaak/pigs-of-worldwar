# BACKSPACE and ESC on the menus

`[exe]` **BACKSPACE and ESC are two keys.** The window hears the arrows,
RETURN, BACKSPACE and ESC and nothing else on a menu, by their key codes,
whatever the player has bound (0x47F06C, 0x47F08C;
`frontend/escape-and-pause.md`).
- **BACKSPACE is the back routine** (0x42D790): to the record the player came
  from. Every navigation links the record it opens to the one it leaves
  (0x42DE60), going back clears the link followed (0x42DBCE), and opening a
  record off the main menu first clears the main menu's own (0x42CE1F). So
  the main menu has nothing behind it, and BACKSPACE does nothing there —
  unless ESC brought the player to it, and then it opens the record ESC
  left. It is refused until the screen stands (`[0x512E48]`).
- **Where BACKSPACE does something else**: with two pigs being swapped it
  only lets go of the first (0x42D7ED); with a letter typed on a name
  entry it puts the cursor on DELETE and presses it, so the last letter goes
  and the cursor stays there (0x42D969..0x42D988;
  `frontend/name-entry-back.md`); on the skirmish's level list it hands
  the cursor back to the items (0x42D9A2).
- **A link to LOAD GAME or to SAVE ARMY is never followed**: REALLY QUIT?
  opens in its place, its own way back set to the squad (0x42DB0E..0x42DB62).
  The link is all that is asked, not the screen: so on the squad opened from
  either list, and on the main menu after LOAD GAME was left by ESC. NO is the
  squad there too, with or without an army ([menu.md](menu.md)).
- **ARE YOU SURE YOU WANT TO QUIT?** is record 0, fetext 5 over 6 YES / 7 NO,
  the same box as REALLY QUIT?. BACKSPACE opens it on the squad and on
  MULTI-PLAYER SELECT LEVEL when nothing is behind them, as after a battle
  (0x42DB6D..0x42DB80). YES is the main menu, NO and BACKSPACE the screen
  under it, and ESC does nothing on it (0x47ECDB).
- **ESC** shuts a screen standing over another, asks to quit on the squad, on
  SAVE ARMY, on CHEAT LEVEL SELECT and on the main menu, quits on REALLY QUIT APP?, and
  from any other record goes to the MAIN MENU (0x47ED5F).

`lib/game/backLinks.ts`, wired in `main.ts`; specs `unit/backLinks.spec.ts`,
`e2e/001/menu.spec.ts`, `e2e/001/level-select.spec.ts`, `e2e/001/quit.spec.ts`.
