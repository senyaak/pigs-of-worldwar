# The films — what the eleven `.bik` files hold, and how they are decoded

The films under `Language/Streams` are RAD Game Tools' Bink. The reader is
[`src/lib/formats/bink.ts`](../../src/lib/formats/bink.ts), its parts in
[`src/lib/formats/bink/`](../../src/lib/formats/bink/); the specs are
`e2e/000/bink.spec.ts` over the install and `unit/bink.spec.ts`. The player
is [`src/renderer/src/ui/film.ts`](../../src/renderer/src/ui/film.ts). It
plays the cold start's films, the films after a won mission and the PRYING
PIGS show.

## The files

- **Nine films and two placeholders** `[measured]` (`pigmap/films.md`,
  `pigmap/films.py`): every film is Bink 1 revision `f`, 320×240, 25 fps,
  video flags 0, one audio track at 44 100 Hz, 16-bit stereo, the RDFT coder.
  InfoLogo 150 frames (6.00 s), Sheff 88 (3.52 s), FMV 01 3031 (121.24 s),
  FMV 03 1150 (46.00 s), FMV 04 1695 (67.80 s), FMV 05 1218 (48.72 s),
  FMV 06 1273 (50.92 s), FMV 07 818 (32.72 s), FMV 08 2261 (90.44 s).
- **`FMV 02.bik` and `FMV 09.bik` are the one byte `#`**, and the exe plays them
  as nothing: BinkOpen gives no handle and the player returns before drawing
  `[exe]` (`pigmap/films.md`, 0x43EF22). The reader answers them with no film
  (`openFilm` gives null), never an error.
- **Seven of the nine open on black** `[measured]` (`pigmap/bink.md`,
  `pigmap/bink.py films`): frame 0 is Y 16, U 128, V 128 everywhere in FMV 01
  and FMV 03..08, until frame 251 in FMV 01 and frame 4 or 5 in the others.
  InfoLogo and Sheff open on a picture.
- **The audio is exactly the film's length** `[measured]` (`pigmap/bink.md`):
  each audio packet states how many bytes of 16-bit samples it decodes to,
  and over every film those add up to frames × 44 100 / 25 sample pairs. The
  coder itself yields whole blocks of 1 920 pairs; the last audio packet of a
  film states less than its blocks, and the reader cuts it to what it states.
- **Sound runs ahead of the pictures in the file**: each film's first frame
  carries 34 560 sample pairs (0.78 s), and the frames after carry 1 920 at a
  time, some none `[measured]` (`pigmap/bink.md`). A player queues it as one
  stream.

## The decoder

- **The format is the public description**, the one thing the exe cannot
  supply: MultimediaWiki's "Bink Container", "Bink Video" and "Bink Audio"
  pages, and the behaviour of FFmpeg's Bink demuxer and decoders, written in
  our own code. Only revision `f`, video flags 0 and RDFT 16-bit audio are
  built — all the install has; anything else is a `Refusal` by name.
- **Its constant tables are the install's own** `[measured]`
  (`pigmap/bink.md`, `pigmap/bink.py tables`): the Huffman trees, the fill
  patterns, the coefficient scan, the two dequantiser sets, the block-type and
  audio run lengths and the audio band edges are read at run time out of
  `binkw32.dll`, the player the exe imports (`bink/tables.ts`). Nothing of
  RAD's is in this tree. A DLL of another size, or whose tables fail the
  measurement's checks, is refused.
- **The output is FFmpeg's to the bit**: every frame of all nine films
  (11 684) has the MD5 FFmpeg 8.1.1 gives it, and the audio agrees with
  FFmpeg's to float precision (InfoLogo, Sheff and FMV 03 compared sample by
  sample) — the check that the description and the tables were read right
  `[measured]` (`pigmap/bink.md`).
- **A picture is YUV 4:2:0 as decoded**: a 320×240 luma plane and two
  160×120 chroma planes, the blue-difference one first. Turning it into
  colours is the player's, with the drawing.

## The player

Every film goes through one routine, 0x43EE10 `[exe]` (`pigmap/films.md`
§ The player); the remake's is `ui/film.ts`, its passes `lib/game/filmRun.ts`
(`unit/films.spec.ts`, `e2e/001/films.spec.ts`).

- **The picture is 320×240 drawn at twice its size over the 640×480 screen**
  `[exe]`: the rects (0,0)-(640,480) and (0,0)-(320,240), 0x43EE25..0x43EE4D,
  the blit 0x43EFB1..0x43EFD1. The remake doubles each texel.
- **It runs on its own clock, 25 frames a second**, a frame decoded when Bink
  says it is time (BinkWait, 0x43EF92) `[exe]`; **the film ends when its last
  frame comes due, and that frame is never drawn** (0x43F130, 0x43EFA9) — FMV 03
  closes 45.96 s in. The remake decodes every frame come due since the last
  pass and draws the newest.
- **Its own soundtrack plays** (BinkSetSoundSystem with DirectSound,
  0x43EEE5) `[exe]`, and stops when the film closes (BinkClose, 0x43F000). The
  remake queues each frame's samples end to end from the film's start
  (`audio/filmSound.ts`).
- **A film that does not open shows nothing and costs no time** (0x43EF22)
  `[exe]`: the screen before it stays up and the next follows.
- The colours are BT.601's at studio range, the conversion FFmpeg applies to
  the reference decode (`ui/film/picture.ts`).

## How a film is left

`[exe]` (`pigmap/films.md` § How a film is left):

- **One of the player's bound controls held** — the sixteen bound keys, or a
  pad button bound to words 4..15, never the stick — ends it on the pass it is
  seen, with no latch: held, it ends each film as it starts (0x480870 →
  0x45D700, 0x48089D; `lib/game/boundControls.ts`). In the remake the keys
  reach it through the controller as `boundControl`, and a bound key already
  down when a film starts counts as held (`input/keyboard.ts`).
- **A key press, after a key-up since the last one that counted**: the
  window's key-up latch (0x47EB54..0x47EB9E, 0x47F043), which lives the whole
  session; the first key of a session only arms it, and a key held down ends
  one film only (`lib/game/keyUpLatch.ts`).
- **Quitting the application** (0x43EF8C).
- **A mouse button ends no film**: the window procedure gives the buttons to
  the default handler (0x47EE14..0x47EE29) and 0x45D700 reads only the
  keyboard and the pad. A film is not a menu.

## The cold start

`[exe]` (`pigmap/films.md` § 1, 0x47DF14..0x47DF92; `lib/game/coldStart.ts`,
`ui/coldStart.ts`; `unit/coldStart.spec.ts`, `e2e/001/coldStart.spec.ts`):
once per launch, before the frontend opens, gated on the retail switch alone,
which the shipped game always has set (`pigmap/notes.md` § The three
globals):

| step | what | address |
| - | - | - |
| 1 | `InfoLogo.bik`, 6.00 s | 0x47DF2B |
| 2 | `Sheff.bik`, 3.52 s | 0x47DF41 |
| 3 | `title\bruno1.bmp`, held 3000 ms | 0x47DF54, 0x47DF61 |
| 4 | `FMV 01.bik`, 121.24 s | 0x47DF77 |
| 5 | `FMV 02.bik`, the one-byte file: nothing | 0x47DF8D |

- **The picture** is the install's 640×480 `Bruno1.BMP`, laid over the
  640×480 screen one texel to a pixel, with no loading bar
  (0x45CC00..0x45CE61). The hold draws nothing more, and ends on its time —
  3000 ms — or the moment one of the ways a film is left comes: a bound
  control, a counted key, quitting (0x45D540..0x45D5E9, 0x47ED8B;
  `lib/game/timedHold.ts`). It is drawn on the film screen
  (`ui/film/hold.ts`).
- **ESC skips the rest.** Every ESC key-down raises the skip-the-rest flag,
  latch or no latch (0x47EB5D..0x47EB62); the chain clears it first and
  tests it after each of the first four steps (0x47DF25; 0x47DF3A, 0x47DF50,
  0x47DF70, 0x47DF86), so ESC on any of them ends that step as a bound key
  and opens the front end. Another key ends the step on the screen only, and
  the chain goes on. Either way the front end opens on its title screen
  ([menu.md](menu.md), 0x427299). In the remake ESC reaches the chain through the window's
  look at the keyboard (`input/keyboard.ts`) as the controller's `skipRest`,
  heard only while the chain plays.
- **The chain is silent** besides the films' own soundtracks
  (`pigmap/notes.md`).
- The e2e suite launches with the chain off (`POW_COLD_START=0`,
  [testing.md](../testing.md)); its own spec turns it on.

## After a won mission

`[exe]` (`pigmap/films.md` § 2, 0x47E6F2..0x47E7D9; `lib/game/films.ts`):
after the debrief continued with SPACE on a win, and the newspaper, the
films are picked by the position and lap byte `Team::EndOfMission` stepped to
(`lib/game/missionStep.ts`, `army/campaign-lap.md` § 1), through the table
0x4D18D0:

| won | steps to | plays |
| - | - | - |
| 5, 10, 15, 20 | 6, 11, 16, 21 | `fmv 03`, `04`, `05`, `06` |
| 24 | 25 | `fmv 07` |
| 25, first time, two or fewer fallen | 1, lap byte 1 | `fmv 08`, then `fmv 09` (nothing) |
| 25, first time, three or more fallen | 26 | `fmv 07` again |
| 25 on a later lap | 1, lap byte 2 | `fmv 08`, then `fmv 09` |
| anything else, boot camp included | | nothing |

A loss, a retry (ESC on the win's debrief) and a replay play none. ESC ends
the film on screen only: the next still plays (0x47E7C9..0x47E7D4 read no
skip-the-rest flag). Then the squad screen.

**The "three or more fallen" row counts only the pigs down now** in the
remake. The exe counts every slot still carrying an order of death, and a pig
that fell in an earlier battle and came back keeps its order until it fights
again (0x4509F5), so a reserve pig back from an earlier battle counts on the
FINAL win too — a defect of the exe (`army/campaign-lap.md` § 1); and after
that stop's `fmv 07` the exe goes to MULTI-PLAYER SELECT LEVEL, not the squad
(`army/campaign-lap.md` § 6, 0x47E823..0x47E82E). Both are
senyaak/pigs-of-worldwar#706's R6. The save keeps no lap byte yet and
steps 25 to 26 whatever the fallen, so every finish is a first one
(senyaak/pigs-of-worldwar#706). Between the films and the squad the grunt
crosses `pigbkpc1` ([load-screen.md](load-screen.md)).

## The PRYING PIGS show

`[exe]` (`pigmap/films.md` § 3, 0x4821C0; `lib/game/pryingPigs.ts`,
`ui/pryingPigsShow.ts`; `unit/pryingPigs.spec.ts`,
`e2e/001/pryingPigs.spec.ts`): a name cheat. A one-player team named
PRYING PIGS gets every film in a row from START in place of the mission,
and is back on the squad after.

- **The flag is raised by the name.** Every entry to the squad runs the
  team-name compare, which tests fetext 751, PRYING PIGS, letter for letter
  (0x42B1F0, `push 0x2EF` at 0x42B305), and a match raises the flag
  (0x42B346). More than one side lowers it again (0x42B362..0x42B36B); a
  campaign is one side (0x426FA4, 0x42CE2E). Another name leaves it as it
  was. **The main menu lowers it** (0x42CE48), so a new or loaded campaign
  of another name starts its missions.
- **Only after a battle.** The host tests the flag when the frontend
  returns after a between-missions visit (0x47E88B); the launch's first
  visit returns along the cold path, which does not (0x47E009..0x47E0F7). So
  the first mission of a launch starts whatever the name, and once any
  campaign or skirmish battle has come back, every exit to a mission — START
  MISSION, either answer of PLAY TRAINING MISSION?, SELECT on CHEAT LEVEL
  SELECT — plays the show instead (0x47E894), and the frontend opens again
  in mode 1, the squad, straight away, no load screen (0x47E899..0x47E89B).
  The position NO or the cheat's SELECT wrote stays written.
- **The show**: `fmv 01`, `fmv 02` (nothing), then `fmv 03` … `fmv 09`
  (nothing) — the table of the films after a win (0x4821C6, 0x4821D3, the
  table 0x4D18D0..0x4D18EC). The skip-the-rest flag ESC raises is wiped
  after `fmv 02` (0x4821DB) and tested before each film after
  (0x4821E7..0x482204): **ESC from `fmv 03` on ends the show after the film
  on the screen**; ESC during `fmv 01` ends that film only.
- **It plays again on every START**: nothing in the show lowers the flag.
- The other ways to the flag are not built: the multi-player RENAME TEAM,
  which runs the same compare and lowers it with two or more sides, has no
  screen in the remake; the name given after the campaign's second
  completion (0x4270A2..0x4270E3) is senyaak/pigs-of-worldwar#706's R5.
