# The frontend's particles

- `[exe]` **One list for the whole frontend.** The exe keeps the frontend's
  particles on one list, updates it once a frontend tick after the screen's
  own update and draws it after everything else, so a particle is over every
  screen and outlives the screen that spawned it; the list is emptied when
  the frontend is torn down (`frontend/particles.md`, `frontend/coins.md`:
  update 0x419280 called at 0x42766F, draw 0x4192C0 at 0x418892, emptied by
  0x4192E0 from 0x426C40). In the remake that is `ui/particles/list.ts`:
  every frontend screen pumps it in its tick and paints it last, and
  `main.ts` clears it when the view leaves the frontend.
- `[exe]` **The art is `Language/Tims/FEFXTIMS.MTD`.** Loaded at 0x486670
  into the base the particle draws add their own entry to (0x486688): 1
  `promopnt` the coin, 2 `sparkle`, 3 `steam` (`frontend/particles.md`, the
  2026-12-08 re-read; listed by `lib/formats/mad.ts` and `lib/formats/tim.ts`).
- `[exe]` **A steam cloud** (`ui/particles/steam.ts`, class 0x4BC3E0): born
  with `STEAM001` or `STEAM002` at half volume (0x419CE2..0x419CF7); breathes
  one puff a tick round its point, scattered -3..+3 on each axis, on the ticks
  its age reaches 1..24, into twenty slots, so the 21st puff and later are
  dropped (0x419D96, 0x419C3E); dies at 51 (0x419D8B). A puff drifts on the
  cloud's velocity, wanders -1..+1 a tick on each axis, gains one more unit of
  lift on every other tick of the cloud, and is freed at 25 (0x419E00). It is
  drawn `steam` centred on (x, 2y), 40 px across at birth to 174 at 24
  (0x419F50, twice into the record at 0x419B9A), its grey 80 of 255 falling to
  0 (0x419EA0), ADDED to the screen (flags 0x51).
- `[exe]` **Not settled, a cloud thins out.** While the screen in front is
  leaving — the exe's `[0x512E48]` clear, 0x42A27A — a cloud stops breathing
  and its puffs age three ticks a tick (0x419AF7 and 0x419E18).
- `[exe]` **The menus' ambient steam.** On a screen of the main menu's kind —
  MAIN MENU, ONE PLAYER and OPTIONS — one settled
  tick in 120 a cloud crosses at mid-height, from (20, 117) drifting right or
  from (620, 117) drifting left, twelve a tick (0x419414, table 0x4C0808).
- `[exe]` **The squad's pair.** Two clouds — from (600, 0) drifting down-left
  and from (40, 256) rising right — puff as the squad screen ARRIVES because
  another frontend screen left for it (0x42A399), and as it is LEFT, RENAME
  and CAREER PATH opening over it included (the leave hook 0x42D680, arm
  0x42D6DE). None when an overlay over it closes, and none when it is the
  first screen after a battle. A pair puffed on the way out is seen over the
  next screen.
- `[exe]` **A burst of sparks** (`ui/particles/sparks.ts`, class 0x4BC400,
  `frontend/particles.md`, the 2026-12-08 re-read): born with `SPARKS02`
  (FESounds 24) at volume 30, but only when no other burst is alive — the
  exe counts them in `[0x511788]` (0x419FEC..0x41A011, the dtor 0x41A090) —
  so a slam throwing bursts tick after tick is heard once, as it starts. On
  the ticks its age reaches 1..7 it throws four sparks, each `rand % 9 - 4`
  off its point and off its velocity (0x41A0C8..0x41A129); it dies on its
  eighth tick, its sparks with it (0x41A0B9), and AT ONCE on any tick the
  screen in front is not settled (0x41A0C6) — where a cloud only stops
  breathing. A spark flies on its velocity, wanders -2..+1 a tick on each
  axis and falls one more unit a tick (0x41A140). It is drawn `steam`
  centred on (x, 2y), 8 px across, then 6 from age 1, then 4 from age 5
  (0x41A280), coloured (127, 120, 50) at birth down to (85, 23, 6) at age 7
  — hot yellow to dark red (0x41A1D0) — and ADDED to the screen (flags 0x51).
- `[exe]` **The machinery throws them.** Each tick the MAIN MENU's drop falls
  faster than 2 (`[0x512C54] > 2`, 0x423F9D), three new bursts: from (21,
  125) flying right ten a tick, and from (631, 104) and (631, 158) flying left
  (0x423FC0..0x42402A). Each tick SELECT TEAM's console rises faster than 2
  (`[0x512C34] < -2`, 0x424241), two: from (600, 110) and (600, 189) flying
  left five a tick (0x424264..0x4242A4). Neither while the screen leaves.
- `[gap]` **SELECT TEAM's sparks are not built.** They are thrown off a
  RISING console, and the remake's SELECT TEAM still drops in from above, so
  no tick of it could throw them. They are built with the entrance from below,
  in [#756](https://github.com/senyaak/pigs-of-worldwar/issues/756).
- `[gap]` **The ambient gate's second flag.** The exe also holds the ambient
  steam back while `[0x51ABA0]` is set (0x419630), a flag set by an
  unread per-frame arm (0x42CD36 in 0x42CCC0) — its read is
  pigs-disasm#560.
- `[gap]` **The settled flag's one-tick drops.** The exe also clears
  `[0x512E48]` for a tick whenever a screen's update asks a widget for a
  frame other than the one it is on (0x423E60); the remake's screens settle
  on their phase alone — so a burst of sparks outlives the menu's flip, which
  kills it in the exe — and the coin's arrival gate still reads the flag as
  "arrived" — to be built in [#794](https://github.com/senyaak/pigs-of-worldwar/issues/794).
