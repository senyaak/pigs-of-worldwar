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
- `[exe]` **The pump asks the screen's kind.** Its ambient arms read the
  layout of the deepest overlay over the record on show (0x419520, the
  record's `+0x24`, `frontend/fifty-two-menus.md`), so every screen that
  pumps the list says which it is (`ui/particles/kinds.ts`): the pig menu
  (6) or CAREER PATH (13) over the squad (5) makes it theirs.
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
- `[exe]` **The settled flag, `[0x512E48]`, and the order of a tick**
  (`ui/settled.ts`, one flag for every screen):
  1. the player's keys and pad move the light and ask the needle, the lamps
     and the dials for their frames (0x418350, 0x427C90);
  2. the walker sets the flag for the record on show (0x427879), or clears it
     for one that is leaving (0x42A27A);
  3. that record's update runs, and a widget it asks for a frame other than
     the one it is on clears the flag (0x423E10, 0x423E60);
  4. the squad's caption starts the award's coins if the flag is up
     (0x4287CB..0x428830);
  5. the squad's promotion hint is asked (0x42775B);
  6. the particle pump reads the flag (0x42766F).
- `[exe]` **So the flag drops on a REQUEST, not while a widget travels.** A
  screen that asks once drops it for that tick alone: the main menu's plates
  as they turn over (0x423F57..0x423F75), the confirm box's box and band
  (0x4246BD, 0x4246DB), the name entry's panel (0x424F7A). LOAD ARMY and SAVE
  ARMY ask for their panel every tick (0x425262), so it stays down until the
  panel is open, four ticks for its four frames. The level lists, the pig
  menu and CAREER PATH ask for nothing.
- `[gap]` **LOAD ARMY's and SAVE ARMY's flag is down for one tick, not four**,
  until [#1612](https://github.com/senyaak/pigs-of-worldwar/issues/1612): the
  remake's widgets reach any frame in a single step (`ui/frames.ts`), so the
  panel is open after the first ask.
- `[gap]` **The squad's own asks are missing.** Its update asks for two pieces
  of the furniture as they come in (0x424C06, 0x424C4F); the remake's squad
  screen does not move them, so its flag stays up on those ticks.
- `[gap]` **The name entry's ask comes late.** The exe builds its panel on
  frame 0 (0x41BD3D..0x41BD53) and asks for it on the entrance's first tick
  (0x424F50..0x424F7A), so the later ask, at the landing, is always refused
  (0x424F19, 0x424F21). The remake unrolls the panel from the landing, and the
  flag drops there, until
  [#1526](https://github.com/senyaak/pigs-of-worldwar/issues/1526).
- `[exe]` **An overlay on its way out clears it as well** (0x42A27A on its own
  walk; the record under it sets the flag only with nothing linked over it,
  0x427870..0x427879): VOLUME CONTROL sinking away over OPTIONS, the pig menu
  over the squad.
- `[gap]` **SELECT TEAM's and MULTI-PLAYER's ask is missing.** Their update
  asks for the name band's first frame as the screen comes in (0x424101), which
  drops the flag for one tick; the remake's band does not walk, to be built in
  [#839](https://github.com/senyaak/pigs-of-worldwar/issues/839).
- `[exe]` **A key never drops it for the particles.** A needle or a lamp the
  light sends to another frame is asked for in 1, and 2 sets the flag again
  before anything a tick reads it.
- `[exe]` **Not settled, a cloud thins out.** On a tick the flag is clear, a
  screen leaving or a widget asked for, a cloud does not breathe (0x419DA0)
  and its puffs age three instead of one (0x419AF7 and 0x419E18), and every
  burst of sparks dies: the menu's flip puts out the sparks of its own slam,
  and the next burst is heard anew.
- `[exe]` **An award's tokens start as the squad starts to slide in.** The
  chain waits for the flag and an award, not for the squad to be home
  (0x4287CB..0x428830), and the flag is up all through an arrival. The coins'
  own update never asks it (0x419800), so nothing stops a chain begun. On a
  MULTI-PLAYER side's screen, of more teams than one, none fly.
- `[exe]` **A sparkle** (`ui/particles/sparkles.ts`, class 0x4BC3A0,
  `frontend/particles.md`, the 2026-12-08 re-read): one glint, born at its
  point and never moved. It is drawn `sparkle` on a square centred on (x,
  2y), its width by age 4 8 12 16 16 12 8 4 0 px (table 0x4C0958, written
  once as the width edge to edge — not twice as the steam's), its grey 40
  80 120 150 150 120 80 40 (table 0x4C0998), ADDED (flags 0x51). The update
  that finds it at 8 kills it (0x419620), with no settled test: it lives
  its life out whatever the screen does. A sparkle born inside the pump —
  a coin's, or the ambient arm's — is drawn at age 0 that same tick and
  first aged on the next (pushed at the head, 0x419540, behind the walk).
- `[exe]` **The glints.** One settled tick in the kind's period a sparkle
  is born at one of the kind's points (0x419320, ahead of the steam's
  arm): the name entry one in 105 at (388, 61), (276, 31), (405, 182); the
  machine — MAIN MENU, ONE PLAYER, OPTIONS — one in 90 at (22, 173),
  (100, 76), (189, 112), (345, 85), (510, 114); SELECT TEAM and MULTI-PLAYER
  one in 90 at (546, 206), (593, 90), (447, 82), (394, 75), (301, 207),
  (96, 19); the squad one in 105 at (436, 227), (435, 197), (351, 157),
  (37, 33), (185, 23) — with more teams than one in play (`[0x51C568]`,
  0x4193B5) at (37, 33), (185, 23), (356, 157), (436, 133), (436, 106),
  (436, 77) instead. Every other kind, none. Points in the frontend's
  half-height space (tables 0x4C0798, 0x4C0740, 0x4C0768, 0x4C07B0,
  0x4C07D8).
- `[exe]` **The coin's quad** (`ui/particles/coin.ts`, class 0x4BC3B0,
  `frontend/coins.md` § The quad): a 40 px square on the 640x480 screen,
  centred at (x-10, 2(y-10)). Its draw 0x419950 writes 0x28 as the record's
  width and height (0x419980..0x419989), and under the record's flag 0x10 the
  library halves each to put the corners 20 either side of the centre
  (`_d3d.dll` 0x1000F292..0x1000F2B6): 0x28 is the whole width, not a
  half-extent. Its art is still the `vp` icon over the exe's `promopnt`,
  `[CHECK — remake]`, until [#796](https://github.com/senyaak/pigs-of-worldwar/issues/796).
- `[exe]` **A spend is its coins and nothing else.** Both doors a promotion
  is paid at, PROMOTE (0x42BE12) and CAREER PATH's row (0x42C6A2), take the
  cost off the points and start a chain of that many coins; neither prints a
  number, and the coin's draw 0x419950 is its one quad. Each is born at
  (323, 189) on the board (0x419724) and falls toward (320, 320) (0x419865);
  the tick it is past y 300 it is dead, with `COINDROP` (FESounds 22) at 100
  (0x4198C3..0x4198DD): one sound a point (`frontend/coins.md`).
- `[exe]` **The coin's trail.** Every tick of a flying coin, after its
  motion and its landing test — the tick it lands or leaves included — one
  sparkle at its point, `rand % 11 - 5` off it on each axis, y's drawn
  first (0x4198E1..0x419928). The coin's own quad is centred at (x-10,
  2(y-10)) (0x419950), so the trail runs 10 px right of it and 20 below.
  The remake's coin still flies in `ui/playerScreen.ts`, which spawns the
  trail from its update; the coin's own move onto the list is
  [#796](https://github.com/senyaak/pigs-of-worldwar/issues/796).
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
- `[exe]` **SELECT TEAM's are the kind's, on ticks 10 to 13 of an arrival.**
  The arm is every kind-2 screen's, MULTI-PLAYER and CHEAT LEVEL SELECT with it
  (0x424065, the jump table 0x4253E0). The speed is read after the tick's own
  step (0x424204, 0x424241), so the bursts start on the tick the console leaves
  the bottom, just after its cog, and stop as it settles
  (`frontend/select-team-motion.py`). Eight bursts, the last gone on tick 20,
  heard once. A screen left while its console is still rising throws no more
  (`sparked` in `ui/kindTwoMotion.ts`).
- `[exe]` **The promotion hint stops the ambient ones for good.** The glints
  and the menus' ambient steam are also held back while `[0x51ABA0]` is set
  (0x419630, asked by those two arms alone: 0x41935F, 0x419426). The squad's
  hint sets it (0x42CD36,
  [sergeant-promotion-hint.md](sergeant-promotion-hint.md)) and only a launch
  clears it (0x41A9D3). What is in the air then lives its life out, and the
  squad's pair, the sparks and the coin's trail go on (`frontend/help-box.md`
  § The gate 0x419630). `setAmbient` in `ui/particles/list.ts`.
- `[exe]` **The squad's other table glints on a MULTI-PLAYER side's PLAYER
  screen.** The table is picked by `[0x51C568]`, the teams in play (0x4193B5):
  every one-player path sets it to 1 (0x426F8E, 0x426FA4, 0x42CE2E), and record
  34 is the one kind-5 screen of more teams than one
  ([multi-player-setup.md](multi-player-setup.md)). Its screen hands its side
  count to the pump (`teams` in `ui/particles/list.ts`, from `ui/sideScreen.ts`).
