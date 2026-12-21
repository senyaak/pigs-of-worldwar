# The NETWORK screens: connect, the games, the PLAYER screen, the lobby

MULTI-PLAYER's NETWORK leads through three records of the exe's front end:
47 NETWORK: CONNECT, 48 NETWORK: GAMES and 49 NETWORK: PLAYERS, with the level
list (record 28) and the PLAYER screen (record 34) between them
(`frontend/network-connect.md`, `frontend/network-lobby.md`). What each shows
and what each key does is the exe's. How the machines find and reach each other
is the remake's own: [../netplay.md](../netplay.md) § Transport. Code:
`ui/network/`, `lib/game/network/`, `main/net/`; specs
`unit/networkAddress.spec.ts`, `unit/networkLobby.spec.ts`,
`unit/networkSide.spec.ts`, `unit/networkLine.spec.ts`,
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
  every 20 s (0x42979F..0x429849, 0x42F076). `lib/game/network/rows.ts`.
- `[exe]` **The address entry.** TCP/IP with no address confirmed opens ENTER
  TARGET IP ADDRESS, the field below it with a `<` after (0x42E92A..0x42E94F).
  It takes digits and dots only. BACKSPACE deletes, and on an empty field gives
  up. The arrows, ESC and the menu keys do nothing (0x47EC0A..0x47EC15). ENTER
  on a malformed address buzzes, sound 21 at 100 (0x42E739). IPX, or an address
  confirmed, goes on to NETWORK: GAMES. `lib/game/network/address.ts`.
- `[exe]` **The games**: up to seven, each `<user>'s Game`, then
  `- HOST GAME -` (0x429876..0x4298B5). The search runs on entry and then
  every 5 s, or every hour once a TCP/IP address was confirmed
  (0x42F00B..0x42F01C). The menu stands still while a search runs (0x4605F9).
- `[exe]` **Joining and hosting.** A game chosen is joined, and the PLAYER
  screen opens whatever the join answered (0x42E853..0x42E865). HOST GAME makes
  a game of at most four and opens the level list. A failed host buzzes, sound
  21 at 99, and the screen stays (0x42E878..0x42E8A7).
- `[exe]` **BACK** from the level list or from a joiner's PLAYER screen leaves
  the game for NETWORK: GAMES (0x42DA8F). From NETWORK: GAMES it goes to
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
  characters (0x460CBF..0x460D29). `ui/network/playersScreen.ts`.
- `[exe]` **Read each second** (0x42EF05..0x42F002). A lamp is lit while its
  player is on this screen: READY lights the sender's slot, NOT READY puts it
  out (0x461006..0x46103A). Two players with the same nation: the newcomer
  moves on to the next free one (0x42A080). `ui/network/session.ts`,
  `lib/game/network/lobby.ts`.
- `[exe]` **The typed line**: letters, a space and `, . ? '` make a line,
  shown as `> TEXT<` in capitals with the `<` blinking, at most 106
  characters. ESC, or BACKSPACE on an empty line, goes back to the PLAYER
  screen and puts the lamp out (0x42ECF0..0x42EDA7, 0x42D903..0x42D938).
  PRESS TAB TO START is under it on the host. `lib/game/network/line.ts`.
- `[exe]` **The host's TAB** with two players or more, every lamp lit, closes
  the game and sends every machine to the battle at once, the sides in list
  order (0x42EAF0..0x42EBE8). Otherwise nothing happens, silently.
- `[exe]` **A newcomer appears unlit** within the second. **A leaver
  disappears** with no message. **The game lost** puts the player on
  MULTI-PLAYER, whose BACK is the MAIN MENU (0x42EE18).
- `[exe]` **After a battle** the host returns to the level list and the
  others to their PLAYER screen. The game opens to newcomers again
  (0x47E49F..0x47E4A1).

## Not built yet

- `[gap]` **The chat's log, ENTER's send and the battle's chat line**:
  senyaak/pigs-of-worldwar#719.
- `[gap]` **The battle over the network**: lockstep input, the network-battle
  flag (`NETWORK_GAME` in `ui/battle/open.ts`) and the game lost during a
  battle: senyaak/pigs-of-worldwar#718. Until then the start sends every
  machine into its own battle on the host's map and seed.
- `[gap]` **How records 47..49 come in**: the entry seeds of kind 18's motion
  and record 49's update were not read, so the screens are drawn at rest
  (`frontend/network-connect.md` § What the five screens share); the read is
  senyaak/pigs-disasm#974.
- `[gap]` **What a joiner sees when the host leaves** was not measured
  (`frontend/network-lobby.md`, the open question). Here the joiner's game is
  lost. The read is senyaak/pigs-disasm#975.
- `[gap]` **ESC (replay) on the results page of a network game** is not read.
  Here it replays the battle on this machine alone. The read is senyaak/pigs-disasm#976.
