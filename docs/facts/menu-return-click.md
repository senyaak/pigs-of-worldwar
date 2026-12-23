# RETURN's click on the menus

`[exe]` **RETURN selects, and then plays `click3` at 60, but only when the
select came to something** (`frontend/return-click.md`, 0x47EC51..0x47EC5D).
The click comes last, over whatever the select plays of its own. It is the
key's alone: the pad's select drops the answer and is never followed by it
(0x4183AB..0x4183B3).

RETURN is an action of its own, `menuReturn`, which makes the select and reads
what the screen answers it (`input/returnKey.ts`, `SelectAnswer` in
`input/controller.ts`); `menuSelect` alone is the pad's.

Off the menus RETURN never gets as far as the select. While a film plays any
key only ends the film (0x47EB98). On the title and on the pages between the
menus and a battle the front end's flag is clear, and the key goes to the
battle's keys instead (0x47EBAD..0x47EBAF, 0x47ED88).

| Screen | RETURN |
| - | - |
| MAIN MENU, ONE PLAYER, OPTIONS, SELECT TEAM, CHEAT LEVEL SELECT | clicks on every row |
| the yes/no boxes | clicks on YES and on NO |
| CREDITS | clicks as it leaves |
| VOLUME CONTROL | clicks on MODE; MASTER, SFX and VOICES are silent |
| CONTROLLER SETUP | silent: the press arms the capture (0x42CB0F) |
| SAVE ARMY | clicks on every slot, an empty one too (0x42C399) |
| LOAD GAME | clicks on a slot that holds an army, and where all eight are empty, which goes back (0x42C56B); an empty slot while another holds an army is silent (0x42C50E) |
| a name entry | clicks on an accepted name only (0x42B0FE); a letter, DELETE, SPACE and ENTER on nothing do not |
| the squad, each side's PLAYER screen | clicks on every row and pig, both picks of a swap included |
| the pig menu | RENAME clicks; SWAP POSITION is `steam1` alone (0x42C829); PROMOTE clicks, over its Crunch too, but for a class with four ways it cannot pay: Crunch alone (0x42BE7A) |
| CAREER PATH | `Promo` alone (0x42DC47) |
| MULTI-PLAYER | clicks; a refused DONE is Crunch alone (0x42C08D) |
| SELECT LEVEL, its list, GENERATE, CUSTOM LEVEL OPTIONS, FIELD CONDITIONS | clicks |
| NETWORK: CONNECT | clicks going on to the games, not opening the address entry (0x42E92A) |
| NETWORK: GAMES | clicks on a game joined, whether or not the join works, and on one hosted; a hosting that failed is Crunch alone (0x42E895) |
| NETWORK: PLAYERS | silent (0x42E83B) |

- `[deliberate]` **PROVING GROUND clicks** as every row of ONE PLAYER does; the
  row is the owner's ([menu.md](menu.md)) and the exe has none.
- `[gap]` **RETURN while a screen comes in is refused, so it is silent.** In the
  exe the settled flag stands through an entrance and the press is taken
  (`frontend/particles.md`): [#1622](https://github.com/senyaak/pigs-of-worldwar/issues/1622).
- `[gap]` **ENTER on an empty name plays no Crunch**, only `click1`
  (0x42B045): [#914](https://github.com/senyaak/pigs-of-worldwar/issues/914).
- `[gap]` **MODE's select plays `Indu006` once**, where the exe plays it twice
  before the click: [#895](https://github.com/senyaak/pigs-of-worldwar/issues/895).

Specs `unit/returnClick.spec.ts`, `e2e/001/return-click.spec.ts`.
