# The network battle: the start's wait, the others' turns, a slow link, a player who leaves

A battle the NETWORK screens start ([network-screens.md](network-screens.md))
is the exe's network game, `[0x51ABC8]` and `[game+0x320]` set
(`frontend/network-game-flag.md`). Its machines run one battle in lockstep:
the acting machine's turn is played on every other one. What the player sees
is the exe's (`frontend/network-battle-sync.md`, `frontend/network-messages.md`,
`frontend/network-chat.md`);
what crosses the wire and how the steps are kept together are the remake's
([../netplay.md](../netplay.md) § The battle). Code: `lib/game/network/`
(`records.ts`, `ring.ts`, `startWait.ts`, `stall.ts`, `leavers.ts`,
`netBattle.ts`, `frameRecord.ts`, `battleLine.ts`), `lib/game/battle/departure.ts`,
`ui/network/battleLink.ts`, `input/commandTape.ts`; specs
`unit/networkRecords.spec.ts`, `unit/networkWaits.spec.ts`,
`unit/networkDeparture.spec.ts`, `unit/networkLink.spec.ts`,
`unit/battleLine.spec.ts`,
`e2e/001/network-battle.spec.ts`.

## The start

- `[exe]` **Each machine says HERE once its battle is up**, type 2 at the
  driver's first pass (0x461490 at 0x47F974). The remake's transport delivers
  it, so it goes once where the exe sends it five times.
- `[exe]` **The battle stands still, nothing drawn, until every other machine
  has said HERE**: the first type 2 from each place counts, the count starting
  at the players less one (0x460C68..0x460C74, 0x4610C1..0x4610DD, 0x461640).
  The scene's frame is held whole — no input, no step, no picture — and so is
  the dashboard (`three/scene.ts`, `holds`; `ui/battle/paint.ts`).
- `[exe]` **After 61 seconds without one, that machine's battle ends**: the
  whole seconds since the first frame, toward zero, more than 60
  (`cmp edx, 0x3C; jg`, 0x47F9C9; 0x47F9D9, 0x47FC6C..0x47FC80). It ends as
  the toolbar's walk-out does, with no page.

## Another machine's turn

- `[exe]` **It plays here as it was played there**, on its clock and its turn
  timer. The exe sends the acting side's input word one record a step and
  replays it at every other machine (0x45DC12, 0x4614F0, 0x48CEF0).
  `[deliberate]` The remake's record is one frame of the acting machine: every
  call its controls made to the battle, the skill menu and the hand, the three
  sound flags the rules read (the pig's line, the sergeant's, SPEECH), and the
  steps the frame ran (`lib/game/network/frameRecord.ts`). Played in order over
  the same battle they give the same battle.
- `[exe]` **The records are numbered from 1 in every battle**, slotted in a
  ring of 15, and one message in three goes out carrying all fifteen, the
  newest named (the reset 0x461920; the sender 0x4611B9, 0x4611FB).
- `[exe]` **The flush.** When the turn that ends was this machine's, what is
  held goes out (type 5, 0x48F4C9), and the count and the slot index go back
  to 0 while the numbers run on (0x461195). So a machine that missed the
  flush reckons the next block from the wrong slot and plays stale records
  (0x461544): built as the exe has it, the patch `flushSlot` off
  ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **The receiver** puts every record it has not had, from the slot of
  the one it expects, into the ring of the side at the sender's place; a
  repeat is dropped; more than fifteen missed takes the acting side as
  departed, and so does a loop that comes round to its first slot
  (0x4614F0..0x461636). The newest alone expected goes in only while a side of
  another machine acts (0x4615F8). The ring holds 0x800 and its write never
  tests the read (0x48CE70).
- `[deliberate]` **Only the acting machine sends.** The exe's controller also
  sends a non-zero word while another side acts (0x45DBB5..0x45DBC7); what
  such records do at a third machine was not read, so the remake sends none:
  senyaak/pigs-of-worldwar#718's PR names it for the planner.

## A slow link

- `[exe]` **With nothing to run on, the game freezes**: no movement and no
  redraw until a record comes (0x48CEF0, the frame held as at the start).
- `[exe]` **Past 5 seconds the leavers are handled, once, and the wait starts
  again** (`jbe` at 0x48CF5F, 0x48CF6C..0x48CF75); **10 seconds after that the
  acting side is taken as departed**, 15 in all (`ja` at 0x48CF7B, 0x48CFBB).
- `[exe]` **A departure that ends the turn lets the steps go on**
  (`[game+0x541]`, 0x48CFC5): they run with nobody's controls until the turn
  passes, which clears it (0x48F4FC).

## A player who leaves

- `[exe]` **Who is listed.** Every machine says LEFT, type 7, as its battle
  ends, whatever ended it (0x4614C0 at 0x47E494); a socket closed is
  DirectPlay's DPSYS_DESTROYPLAYERORGROUP, which the host hands every machine
  still in (`main/net/host.ts`, `gone`). Either lists the player, once, while
  everyone is in and the game is not over (0x461850, 0x4613B2..0x4613CE).
- `[exe]` **When the list is handled**: at every change of turn, first
  (0x48F4D4), and once in a step's wait past 5 seconds (0x48CF6C). Not once the
  game is over (0x4618B0).
- `[exe]` **The departed side** (0x4616B0): a line drawn as `rand() % 13`
  before anything else (0x4616C0), on the machine that finds the leaver
  only, so the machines' draws part from there: built as the exe has it, the
  patch `departureDraw` off ([exe-fixes.md](exe-fixes.md)). Nothing more for
  an id with no side (0x461800), or a side whose HERE byte is already clear
  (0x4616DE, 0x461719..0x461720). Otherwise one of gtext 258..270 with `>S` the
  team's name drops in on the briefing bar (0x461736..0x461779), the machines'
  count goes down (0x46177E..0x461789), and its pigs are taken off with
  nothing more — no blast, no sound, no boots (0x499170, the death kind 4;
  `damage/remains.md` § Kind 4). The turn ends first when it was theirs, and
  after the pigs when this machine is the last one in
  (0x461798..0x4617ED).
- `[exe]` **A line queued at the change of turn is never seen**: the leavers
  are handled at 0x48F4D4 and the bar is cut at 0x48F4F7 (0x45F840), which
  drops every line that has not finished dropping in. The line shows from a
  step's wait, the 5 s and the 15 s, and from a receiver that missed more than
  fifteen records. `frontend/network-battle-sync.md` § What the player sees 4
  says the line drops in at the change of turn; the paired disasm PR corrects
  it.

## The sound

- `[exe]` **A network battle starts with VOICES off at every machine**,
  whatever its army holds: no pig and no sergeant speaks in it. With
  `[0x51ABC8]` set the battle's start writes 0 into the sound engine's speech
  flag and does not read the army's byte (0x430802..0x430814;
  `army/header-fields.md`). MULTI-PLAYER on one machine and the campaign keep
  the army's setting.
- `[exe]` **It stays off to the end**: the pause panel's SPEECH row does
  nothing in this game, left or right (0x4923AA..0x4923B2,
  0x4924F1..0x4924F9; `frontend/network-pause.md`). So no shot waits for a
  line in it: each goes at the end of its fuse, at every machine alike. The
  remake's steps do not rest on that: they run on the acting machine's sound
  flags (§ Another machine's turn), whatever another's SPEECH says.
  `unit/networkLink.spec.ts`.
- `[exe]` **After it, each army has the VOICES it went in with, but the first
  player's, which comes home with VOICES off** (0x430A40..0x430AB6,
  0x4271D6..0x427203): a defect of the exe, built as it is
  ([exe-fixes.md](exe-fixes.md)). The menus have no speech either way until
  the next battle or a step of VOLUME CONTROL's VOICES row (0x42B5B0; the
  other rows leave the voices alone), and a new team made before
  that starts with VOICES off on any machine (0x48230A..0x48230D).
- `[exe]` **The menus after it play the battle's MASTER and SFX at eight
  tenths**, on every machine: the front end hands the engine the record the
  battle's end wrote (0x426E43..0x426EA3) before a joiner takes its own army
  back (0x4271D6..0x427203). VOLUME CONTROL shows the joiner's own army.
- `[exe]` **Every machine plays the battle at the FIRST player's MASTER, SFX
  and MODE**, the first in the lobby's list, who is the host here. Each machine
  copies the players' team records in by their places (0x42ECA6..0x42ECB4), and
  the battle's start reads the first (0x4307B0..0x4307FD). A record is the one
  its machine last set on NETWORK: PLAYERS, the AUDIO settings of that moment
  in it (0x42EF05..0x42F002); a joiner reads them as the start arrives
  (0x42EC67), not as its last second's poll left them.
- `[exe]` **After it the first player's army keeps the MASTER, SFX and MODE the
  battle ended on, and every other army has its own back** (0x430A40..0x430AB6,
  0x4271D6..0x427203). Which end the battle had, a player gone or the game lost
  among them, makes no difference: a player's place is worked out in the front
  end alone (0x460C20's callers), so it still stands.

`audio/armySound.ts`, called from `ui/battle/open.ts`; the record is
`TeamRecord` in `lib/game/network/wire.ts`, sent and handed to the battle by
`ui/network/session.ts`. Specs `unit/armySound.spec.ts`,
`unit/networkStart.spec.ts`, `e2e/001/network.spec.ts` (the first player),
`e2e/001/network-battle.spec.ts` (the second).

## The chat line

- `[exe]` **PAGE UP on another player's turn opens a line in the middle of the
  screen**: what is typed, in the battle's big white letters, and `...` after
  it, centred on the point (320, 240), the top of the letters there
  (0x490246..0x490293, 0x45B800); over 640x480 that point is not the middle
  ([exe-fixes.md](exe-fixes.md)). It is the key itself, whatever it is bound to (0xC9,
  0x45D8F2..0x45D918). `ui/hud/chatLine.ts`, `battleKeys` in
  `input/bindings.ts`.
- `[exe]` **It takes 123 characters** out of a list of its own: letters,
  digits, the space, most marks (no `/`), and Latin-1's accented capitals
  (0x497A56, 0x4D1A98). BACKSPACE takes the last one off and on an empty line
  does nothing (0x497A90). `lib/game/network/battleLine.ts`,
  `ui/network/battleTyping.ts`.
- `[exe]` **What is typed is printed as typed**, where the lobby makes capitals
  of it, and the battle's font has no small letters: `a` to `j` come out as
  slivers, `k` to `n` as `¡ © ® ¿`, `o` to `z` as accented capitals
  (0x45B80A..0x45B875; the library's draw indexes the font's table by the
  character, 0x1000DC80). A defect, built as it is
  ([exe-fixes.md](exe-fixes.md)).
- `[gap]` **A tab or an accented capital typed there** reads outside the font's
  table in the exe, and what that puts on the screen was not measured. Here
  nothing is drawn for it.
- `[exe]` **While it is open the pig's keys do nothing** (0x45DB73..0x45DB95),
  and nor does the pause (0x490252).
- `[exe]` **PAGE UP again, or the start of this player's own turn, shuts it**,
  and what was typed is gone (0x4902BA, 0x48FB88). On one's own turn PAGE UP
  opens nothing: the pass that opens the line shuts it (0x490744).
- `[exe]` **While the start still waits for the other machines PAGE UP does
  nothing**: the wait reads no key (0x47F986..0x47F9D9).
- `[exe]` **RETURN shuts it, and the message goes nowhere**: no other player
  sees it and nothing says so (0x497ADC, 0x42EDDC, 0x46106D). A defect, built
  as it is ([exe-fixes.md](exe-fixes.md)).
- **It is this machine's alone.** The line lives on the battle's link
  (`ui/network/battleLink.ts`), nothing of it goes on the tape or the wire, and
  the engine never hears of it, so the machines stay in step.
- `[gap]` **On one's own turn PAGE UP takes one pass of keys from the pig** in
  the exe: the poll that opens the line has the acting word cut to PAGE UP's
  own bit before the acting arm shuts it (0x45DB73..0x45DB91, 0x490744), so a
  key held is let go for that pass. What that does to a throw being charged was
  not followed, and here nothing happens: senyaak/pigs-of-worldwar#719's PR
  names it for the planner.

## The pause button

- `[exe]` **In a network battle the pause button stops nothing.** With
  `[game+0x320]` set it only toggles the panel's byte: no mode is set, no
  step frozen and no sound stopped, so the battle, its turn clock and the
  other machines run on (0x491ECA..0x491EE4, 0x49208E..0x4920FC;
  `frontend/network-pause.md`). `pauseStopsBattle` in
  `lib/game/pauseMenu.ts`, read by `ui/battle/pause.ts`; specs
  `unit/pauseMenu.spec.ts`, `e2e/001/network-battle.spec.ts`.

## Not built yet

- `[gap]` **The network pause panel**: drawn over the running battle without
  its title, the input it takes from this machine while it is open, the empty
  input the others are sent, its closing at this player's turn and ABORT's
  loss (`frontend/network-pause.md`). The pause button already does what the
  exe's does to the battle — nothing stops (§ The pause button) — but it opens
  no panel yet. No issue yet: senyaak/pigs-of-worldwar#718's PR names it for
  the planner.
- `[gap]` **The screen after the start's wait gives up**: the battle ends with
  no page and the front end goes where a walk-out goes
  (`frontend/network-battle-sync.md` § Still open).
