# The NETWORK screens: connect, the games, the PLAYER screen, the lobby

MULTI-PLAYER's NETWORK leads through three records of the exe's front end:
47 NETWORK: CONNECT, 48 NETWORK: GAMES and 49 NETWORK: PLAYERS, with the level
list (record 28) and the PLAYER screen (record 34) between them
(`frontend/network-connect.md`, `frontend/network-lobby.md`,
`frontend/network-chat.md`). What each shows and what each key does is the exe's. How the machines find and reach each other
is the remake's own: [../netplay.md](../netplay.md) § Transport. Code:
`ui/network/`, `lib/game/network/`, `main/net/`; specs
`unit/networkAddress.spec.ts`, `unit/networkLobby.spec.ts`,
`unit/networkSide.spec.ts`, `unit/networkLine.spec.ts`,
`unit/networkChat.spec.ts`,
`unit/networkTransport.spec.ts`, `e2e/001/network.spec.ts`.

## NETWORK: CONNECT and NETWORK: GAMES

- `[exe]` **The LOAD family's furniture 77 px right**: `pigbkpc1`, the info
  panel `pcsvinf0` held shut at (551, 73), the frame `pcsav` at (77, 43), the
  eight `pclit0` plates at x 462 (the draw arm 0x41DF4A with `ebp` 0x4D,
  0x41DF55). The rows go in kind 18's boxes, x 277, 370 + 80 wide, in the
  1024 × 820 frame (0x4C1D58). The lit row is drawn in (120, 120, 75) and the
  others in (80, 80, 45) (0x4296C8..0x4296F4). UP and DOWN wrap
  (0x42A739, 0x42A8A9). `ui/network/kindEighteen.ts`, `ui/itemBox.ts`;
  `unit/itemBox.spec.ts`, `unit/titleBox.spec.ts`.
- `[exe]` **The connections**: `- TCP/IP -` and `- IPX -`, asked for again
  every 20 s, and at once on a SELECT (0x42979F..0x429849, 0x42F076,
  0x42E7F9..0x42E804). `lib/game/network/rows.ts`.
- `[exe]` **The address entry.** TCP/IP with no address confirmed opens ENTER
  TARGET IP ADDRESS, the field below it with a `<` after (0x42E92A..0x42E94F).
  It takes digits and dots only. BACKSPACE deletes, and on an empty field gives
  up. The arrows, ESC and the menu keys do nothing (0x47EC0A..0x47EC15). ENTER
  on a malformed address buzzes, sound 21 at 100 (0x42E739). A joystick is not
  locked out (0x418394): UP and DOWN leave the light where it is
  (0x428137..0x428144), SELECT opens the entry again with the address kept
  (0x42E92A..0x42E94F), and BACK leaves for MULTI-PLAYER
  (0x42D88C..0x42D948), in the exe with the entry's lock still set (§ Not built
  yet). IPX, or an address
  confirmed, goes on to NETWORK: GAMES. `lib/game/network/address.ts`.
- `[exe]` **The games**: up to seven, each `<user>'s Game` in capitals, then
  `- HOST GAME -` (0x42976A..0x429792, 0x429835). The search runs on entry and then
  every 5 s, or every hour once a TCP/IP address was confirmed
  (0x42F00B..0x42F01C). The menu stands still while a search runs (0x4605F9).
- `[exe]` **Joining and hosting.** A game chosen is joined, and the PLAYER
  screen opens whatever the join answered (0x42E853..0x42E865). HOST GAME makes
  a game of at most four and opens the level list. A failed host buzzes, sound
  21 at 99, and the screen stays (0x42E878..0x42E8A7).
- `[exe]` **BACK** from the level list or from a joiner's PLAYER screen leaves
  the game for NETWORK: GAMES (0x42DA8F). From the host's PLAYER screen it is
  MULTI-PLAYER SELECT LEVEL's items, the cursor on the one the level was chosen
  under, whether it was a listed level or a generated one
  (0x42D83F..0x42D847; `backToItems` in `lib/game/levelSelect.ts`). From NETWORK: GAMES it goes to
  NETWORK: CONNECT with nothing closed. ESC on any of them is the MAIN MENU
  (0x47ED5F).
- `[exe]` **The network level list offers the two-side levels**, whatever the
  game holds (0x428354..0x4283B5): it is opened for two.

## The PLAYER screen in a network game

- `[exe]` **Each machine sets up its own army only.** Its first nation is any
  of the six (`Team::Create`, then the first visit). CHANGE TEAM steps past the
  nations the other players' teams hold (0x42B935..0x42B958). The last action
  reads START GAME (0x428F18..0x428F58) and opens NETWORK: PLAYERS
  (0x42BF39..0x42BF4A). `lib/game/network/side.ts`.

## NETWORK: PLAYERS

- `[exe]` **The board** (0x41E365): `netcha2` under everything at (−2, 0). Each
  of the four slots has a lamp, `light1` when out and `light3` when lit, 38
  tall, drawn once straight and once mirrored. A slot a player holds also has a
  22 × 17 nation tab. The players' names go in kind 22's four boxes, cut at 16
  characters (0x460CBF..0x460D29) and in capitals (0x429759..0x429765,
  0x429835). `ui/network/playersScreen.ts`.
- `[exe]` **The capitals are the print's alone**: a to z only, an accented
  letter staying as it is (0x431DA1..0x431DA9). The name is sent and kept as
  it was. `lib/game/network/capitals.ts`, `unit/networkLobby.spec.ts`.
- `[exe]` **Read each second** (0x42EF05..0x42F002). A lamp is lit while its
  player is on this screen: READY lights the sender's slot, NOT READY puts it
  out (0x461006..0x46103A). Two players with the same nation: the newcomer
  moves on to the next free one (0x42A080). `ui/network/session.ts`,
  `lib/game/network/lobby.ts`.
- `[exe]` **The typed line**: letters, a space and `, . ? '` make a line,
  shown as `> TEXT<` in capitals with the `<` blinking, at most 106
  characters. ESC, or BACKSPACE on an empty line, goes back to the PLAYER
  screen and puts the lamp out (0x42ECF0..0x42EDA7, 0x42D903..0x42D938).
  PRESS TAB TO START is under it on the host. A line too long for the box goes
  on the next one, broken at the character that would pass its right edge
  (0x4316F9..0x431729); a line of the box is 17 pixels. `lib/game/network/line.ts`,
  `ui/textFlow.ts`.
- `[exe]` **A joystick works the menu while the line is typed** (0x418394), one
  of [the exe's defects](exe-fixes.md): UP and DOWN walk the light over the
  names, wrapping, with no sound (0x42A739, 0x42A8A9); BACK goes back to the
  PLAYER screen whatever is typed (0x42D90D..0x42D938); SELECT chooses nothing
  and makes the one-second read above run at once (0x42E7F9..0x42E804); LEFT
  and RIGHT do nothing (0x42AAE8, 0x42AC83). The keys never move the
  light, and each visit starts it on the first name (0x42DD97).
  `ui/network/playersScreen.ts`, `unit/menuPad.spec.ts`.
- `[exe]` **ENTER sends the line** to every other machine and clears it; the
  sender's own box shows it too. On an empty line ENTER does nothing
  (0x42ED4D..0x42ED8A). `chat` in `ui/network/session.ts`.
- `[exe]` **The chat's log** stands over the typed line with an empty line
  between: at most eight lines, the oldest on top, in capitals (0x42E9D0,
  0x42E510..0x42E547). A message is headed `[NAME]` and cut every 38
  characters, in the middle of a word or not; a `/` is kept off the last two
  places of a line (0x42E580). A name from another machine is the player
  list's, cut at 16 characters; one's own is whole, and one of 33 or more is a
  single space (0x460FEF..0x460FF8, 0x42E59D..0x42E5B4).
  `lib/game/network/chatLog.ts`.
- `[exe]` **The log is the session's, not the screen's**: a line that comes
  while the player is on another menu is there when he is back
  (0x460FD0..0x461001). It empties with the lamps, when a game is hosted,
  joined, left or lost (0x42E7A0). A line that reaches a machine in its battle
  is dropped (0x46106D). `ui/network/session.ts`.
- `[gap]` **What the front end's printer draws for the byte 1** a name of 16
  characters or more is followed by in the player list
  (`frontend/network-lobby.md`) was not read. It counts as a character of its
  line in the log, and here nothing is drawn for it.
- `[exe]` **The host's TAB** with two players or more, every lamp lit, closes
  the game and sends every machine to the battle at once, the sides in list
  order (0x42EAF0..0x42EBE8). Otherwise nothing happens, silently. **The start
  names the level**: the map, or for a generated one all it is made of
  ([generated-level.md](generated-level.md)). It brings the host's rows of
  CUSTOM LEVEL OPTIONS whatever the level is, and they are the joiner's own from
  then on (0x42EC0D..0x42EC5C), but for THEME after a level from a code: on
  every machine, the host's too, it is then the code's set (0x41A756).
- `[exe]` **A newcomer appears unlit** within the second. **A leaver
  disappears** with no message. **The game lost** puts the player on
  MULTI-PLAYER, whose BACK is the MAIN MENU (0x42EE18).
- `[exe]` **After a battle** the host returns to the level list and the
  others to their PLAYER screen. The game opens to newcomers again
  (0x47E49F..0x47E4A1).
- `[exe]` **BATTLE RESULTS offers no RETRY after a network battle**, and ESC
  there does what SPACE does: the page closes, the host is on MULTI-PLAYER
  SELECT LEVEL and a joiner on the PLAYER screen, the game still held, and no
  battle starts (`frontend/network-results-esc.md`, 0x4845B4, 0x485208,
  0x427207). The pad's ACTION the same (0x4852AB). It goes by the battle having
  been a network game's, not by the game still being held. The survival page's
  backdrop is `multipl2`, whose right-hand key box is empty (0x483D2B); the
  death match page has `overlay` over `[ESCAPE] RETRY` at (457, 441)
  (0x484FBD). The other machines are told nothing. `ui/battleResults.ts`,
  `ui/resultsRoad.ts`; `unit/networkResults.spec.ts`,
  `e2e/001/battle-results.spec.ts`.

## Not built yet

- `[gap]` **What a joystick's BACK out of the address entry leaves behind**: in
  the exe the entry's lock stays set until NETWORK: CONNECT is entered again,
  and it holds the light of LOAD on the first slot and SAVE ARMY's on the
  second, and can hang LOAD, one of [the exe's defects](exe-fixes.md). Here
  both work as usual after it: senyaak/pigs-of-worldwar#1628.
- `[gap]` **How records 47..49 come in**: the entry seeds of kind 18's motion
  and record 49's update were not read, so the screens are drawn at rest
  (`frontend/network-connect.md` § What the five screens share); the read is
  senyaak/pigs-disasm#974.
- `[gap]` **What a joiner sees when the host leaves** was not measured
  (`frontend/network-lobby.md`, the open question). Here the joiner's game is
  lost. The read is senyaak/pigs-disasm#975.
