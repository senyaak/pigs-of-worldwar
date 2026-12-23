# Network play — the slice

Everything decided for network play, written down before any of it is built,
so that none of it has to be re-argued. Nothing in here is implemented yet
beyond the MULTI-PLAYER screen; the rest is the plan and the reasons.

The work lives on branch `net`, in a worktree beside the game folder. It is
cut from **local** `master` — `origin/master` trails by many commits, so
branching from origin silently loses everything since.

## The decision: lockstep, not a host

Peers exchange **input**, not state. Every peer runs the same engine over the
same inputs and arrives at the same world.

Two alternatives were weighed and dropped. A **dedicated host** puts the
client's input through a round trip and needs prediction to feel right. An
**authority that rotates with the turn** — the acting peer simulates and
streams, with a full snapshot at handover — is robust against divergence but
is not the honest one, and the user picked against it.

Lockstep fits this game unusually well because **only one player provides
input at a time**. Ordinary lockstep makes everyone wait for everyone, and the
acting player eats the delay. Here there is nobody to wait for: the acting
peer sends its input and computes immediately, and the others trail by RTT and
catch up. **The turn handover is the sync barrier** — the one moment a peer
can be checked against its neighbours cheaply, because the world is quiet.

## What lockstep demands

### A fixed step

This is the real cost and it was nearly mis-estimated. The battle is already
**frame-rate independent**: every constant is lifted off the exe in FRAMES and
converted once (`fromExeSpeed = perFrame / FRAME_SECONDS`), so a pig walks the
same distance a second at 30 fps and at 144. That was asked for, and it was
delivered.

What it is not is **frame-rate deterministic**. The sim integrates in seconds
against the real `delta`, so 60 Hz takes 60 steps and 144 Hz takes 144. While
the integration is linear the two agree; the moment anything is a threshold or
a state — a landing at an impact of 25, a step clamped against a wall, the
grenade's substep by its own size, `Math.floor(time / FRAME_SECONDS)`, a
terrain sample per step — they part. Over a turn that is centimetres. Over a
match it is a different world.

So the engine gets one constant step. `STEP = 1/25`, the engine's own rate
(`FRAME_SECONDS`); what matters is that it never varies. **No constant
moves and `lib/game/*` is untouched by this** — only who calls it, and with
what.

### A seeded RNG, split in two

Eight `Math.random()` calls today. They are not all the same kind:

- **in the sim** — `grenade.ts` (the fuse's `rand() & 7`, which decides when it
  goes off) and `effects.ts` / `cloud.ts` (visual, but `effects.busy()` holds
  the beat after a blow, so it decides when the turn comes back);
- **cosmetic** — `wobble.ts` (moves the eye, never the aim — settled, see
  docs/history/weapons.md), `audio/battle.ts` (pitch jitter), `three/dropIn.ts`.

The sim ones take a seeded generator that is part of the world state. The
cosmetic ones take their own and are free to differ between peers.

### The same build on both sides

`Math.sin`, `Math.cos` and `Math.atan2` are **not** specified bit-for-bit and
may differ between V8 versions. Two peers on the same Electron build agree;
two peers on different builds may not. This is a hard requirement of the
design, not a wish, and the lobby should refuse a mismatch rather than desync
an hour in. (`Math.sqrt` is IEEE-exact and is fine.)

## The architecture: engine in its own process

The engine runs in Electron's **main** process. Not a Web Worker — that is a
thread in a browser sandbox — and not merely a module in the renderer.

Three reasons it is `main` specifically:

- it is Node, so the engine can hold a socket and read a file;
- **the assets are already parsed there.** `main/assets.ts` reads the map,
  the collision, the models through the pure readers and hands results over
  IPC. The engine needs exactly those; in `main` it gets them without a
  second parse or a second bridge;
- a dedicated server later is this same code with no window — a different
  host, not a rewrite.

`main/ipc.ts` is the bridge and already exists. Because the two sides speak
only in plain data, **replacing the engine is replacing one side of the
bridge** — which is what makes a mod possible, and is why the boundary is
worth having even though a module boundary alone would give determinism.

**THE FIRST TENANT MOVED IN ON 2026-09-07, and it is the AI** (`src/brain/`,
forked by `src/main/brainHost.ts`). It went first because the frame could not
wait — a plan cost 400–538 ms on the step the picture was drawn from — and it
is the easy half of this page's job: a brain owns nothing, so nothing had to
be taken away from the renderer to move it. What it proves for the rest is the
SHAPE. The brain's world was split into what it is TOLD (plain data, over the
pipe) and what it ASKS (a map model, kept on both sides and built from one
function), which is the same split an engine in `main` needs between intents
and snapshots. And it settled the determinism question the way this page will
have to: **the brain's ORDERS are inputs**, so peers agree by replaying orders
rather than by re-thinking thoughts, and the brain needs no shared random
stream at all. `docs/ai.md` and `docs/history/turns.md`, the 09-07 entry.

That is also what lets the brain read the wall clock where the exe does: the
computer's path search stops after 71 to 80 ms of real time
(`ai/path-search.md` § The budget), so the walk a search finds depends on the
speed and the load of the machine that thinks. Peers agree all the same,
replaying that machine's orders; the same battle from the same seed is not
bound to produce the same walk on two machines or two runs
([facts/computer-walk.md](facts/computer-walk.md)).

```
renderer  ── intents ──▶  main / engine     tick at STEP = 1/25
   │                          │
   └──◀── snapshots ──────────┘   plain objects, never live references
```

### Rendering

The view interpolates between the **last two snapshots**, at whatever rate the
display runs. Nothing else changes rate:

- the animation mixer keeps its flat 25 (`three/clips.ts`) — it is cosmetic
  and never feeds the world;
- the camera reads an already-interpolated subject;
- the HUD is unchanged.

### The honest cost

Input goes renderer → IPC → tick → IPC → renderer, so a player's own pig
starts moving a tick or two after the key — roughly 30–60 ms. For tank
controls in a turn-based game that is acceptable. **It is the price of the
process boundary, not of lockstep.**

**Client-side prediction is wanted** and is the fix if it reads as sluggish in
play — the renderer runs the acting pig's locomotion locally against the same
rules and reconciles when the snapshot arrives. It is deliberately NOT first:
prediction over an engine that is not yet deterministic debugs neither.

## What is already true, and what has to move

`src/lib/game/*` is **completely pure** — not one import of `three` anywhere
in it; the only mentions are in comments. The rules are already out.

What is not out is **who owns the live entities**. `three/shots.ts` holds
`live: Shot[]` beside `bullets: THREE.Mesh[]`; the same shape is in
`grenades.ts`, `effects.ts`, `squad.ts`, `airDrop.ts`, `damageNumbers.ts`.
State and mesh in one object is exactly why the sim runs at display rate —
there is nowhere else for it to run. Those lists move to the engine, and the
`three/*` modules become presenters that read and draw.

A thin `world.ts` owns only the ORDER of the ticks. The rules stay in their
own modules; one fat world file would undo the split that was asked for.

## The mine: the strike reads a bone

`three/swing.ts` takes its strike points off the posed **hand bone** —
`soldier.mesh.bones[5]`, `updateMatrixWorld`, `localToWorld`. So whether a
blow lands is decided by a skeleton that three's mixer interpolated at render
rate.

This is not merely a dependency on graphics: **it is already
nondeterministic**, and it is the same bug class `scopeEye` had, where
"sampling an interpolated skeleton at sixty was the bug".

The fix is not a workaround. The strike is already tied to CLIP FRAMES — four
key-frame events at frames 11–14 of 36 — and the domain already owns which
clip plays (`locomotion.ts`). So the pose at a given frame comes from pure
forward kinematics over `hir` + `mcap`: both readers exist, the rotation
composition is derived and written down (`local = Rx(-x)·Ry(-y)·Rz(-z)`,
parent-relative, XYZ order), and the disasm repo's `anim/notes.md` carries
three scripts that prove it.

The camera hangs off bone 5 too (`chase.ts`, `SCOPE_BONE`) and does **not**
need this — it decides nothing in the world and may keep reading three's
skeleton.

## Transport

The original's screens ask for an IP address (`ENTER TARGET IP ADDRESS`,
fetext 460) and offer two connections, TCP/IP and IPX, the DirectPlay service
providers the exe keeps. What the player sees on them is the exe's
([facts/network-screens.md](facts/network-screens.md)). How the machines reach
each other is the remake's own, direct IP over Node `net` and `dgram`, with no
dependency (`src/main/net/`):

- **A hosted game** is a TCP server on port 47650 that holds the game and
  relays its messages. A UDP responder on the same port answers the local
  network's search.
- **TCP/IP's search** connects to the typed address and asks for the game held
  there. **IPX's** is a UDP broadcast that every host on the local network
  answers. Either keeps only the games still open to joiners.
- **The wire** is newline-delimited JSON (`lib/game/network/wire.ts`). A join
  is answered with the player's id, or refused when the game holds four or is
  closed. The host sends the player list on every change. A player's army is
  set as its data, its AUDIO settings with it, and what a machine says (READY, NOT READY, a chat line, the
  start) is relayed to every other. A joiner's page is handed each list as it
  comes, in order with the messages, so a start is played with the armies set
  before it, while the lobby shows the list once a second.
- **The start** carries the map, whether it is a death match, the host's seed and
  the level: its source, listed, code or custom, the code, and the eight states
  of CUSTOM LEVEL OPTIONS' rows (`StartBlock`, `StartLevel`). A joiner reads it
  whole (`lib/game/network/startBlock.ts`); a block it cannot read, an older
  remake's with no level among them, is said on the console and starts nothing,
  as any start it cannot use.
- **The host gone** closes the joiners' sockets, which is the game lost.
- `POW_NET_PORT`, `POW_NET_BIND` and `POW_NET_BROADCAST` move the port and the
  addresses (`src/main/net/ipcNet.ts`): the e2e suite keeps its games on the
  loopback. The player's name is the system's user name, as the exe's is
  (`GetUserNameA`, 0x460803).

WebRTC can land behind the same `Network` interface (`src/main/net/network.ts`)
once signalling is answered.

## The battle

What the player sees of a network battle is the exe's
([facts/network-battle.md](facts/network-battle.md)). How it is kept in step
is the remake's, on the engine as it stands, in the renderer:

- **The acting machine records each frame** it runs: every call its controls
  made to the battle, the skill menu, the announcer and the hand, through a
  tape that wraps them (`input/commandTape.ts`); the three sound flags the
  rules read; and how many steps the frame ran
  (`lib/game/network/frameRecord.ts`). Its frame stops the moment the acting
  side changes or the game ends, so a record never runs into the next turn.
- **The records travel as the exe's do**: numbered from 1, fifteen slots,
  three to a message, the flush at the change of turn
  (`lib/game/network/records.ts`), over the transport's relay as `Said`
  messages of kind `Records` (`lib/game/network/wire.ts`). The receiver
  reckons them into a ring per side (`ring.ts`, `netBattle.ts`).
- **Every other machine plays them**: the commands in order, the flags, then
  the steps (`engine.advance`). The same commands on the same battle with the
  same seed give the same battle; `unit/networkLink.spec.ts` runs two
  headless engines linked this way and compares them after a turn.
- **What a frame does is the link's role** (`ui/network/battleLink.ts`):
  waiting for the start, LOCAL on this machine's turn, REMOTE on another's,
  FREE when a departure ended the turn, OVER once the game is decided. A held
  frame skips input, steps and the picture (`three/scene.ts`, `holds`).
- **Who left** comes as LEFT from a machine whose battle ended, or as `gone`,
  the host's word for a socket closed (`src/main/net/host.ts`).

## The screens, out of fetext

Decoded from `Language/Text/fetext.bin`, so none of it is guessed:

| # | string | where |
|---|---|---|
| 59 | `MULTI-PLAYER` | the screen's title |
| 60–63 | `TEAM A`…`TEAM D` | four slots |
| 330–332 | `PLAYER` / `CPU` / `OFF` | what is in a slot |
| 65 | `NETWORK` | into the network branch |
| 66 | `FIELD CONDITIONS` | 297–302 its six rows, PIGS, TURN TIME, DEATHMATCH LIMIT, HEALTH, SUDDEN DEATH, SELECT PIG; 303–329 their values |
| 64 | `DONE` | on to the level select |
| 105 | `MULTI-PLAYER SELECT LEVEL` | 106–118 its modes, 720–744 the arenas |
| 155/157/159/161/163 | `NETWORK: CONNECT` / `GAMES` / `PLAYERS` / `HOSTING NEW GAME` / `CHOOSE ARMY` | the network branch |
| 460–463 | `ENTER TARGET IP ADDRESS`, `- HOST GAME -`, `OK`, `PRESS TAB TO START` | connecting |
| 782 | "…UP TO 4 HUMAN OR COMPUTER PLAYERS" | the ceiling is four |

## The pause in a network game

Read in `frontend/network-pause.md` (senyaak/pigs-disasm#268): the byte
`[game+0x43C]`, 1 while the pause panel is open at this machine, set only in
the battle MULTI-PLAYER's NETWORK item leads to (`frontend/network-game-flag.md`).
Every single-machine game leaves it 0 ([facts/input.md](facts/input.md)). What
the player sees there:

- **The pause button never pauses.** It opens the pause panel at that machine
  only, without the -GAME PAUSED- title, over a battle that runs on: no mode
  is set, the step is not frozen and no sound stops (0x49208E..0x4920FC); the
  card drawer draws the panel whenever the byte is 1 (0x45BF49), its title
  skipped in a network game (0x45ACBF..0x45ACCB).
- **On that player's own turn the pig gets no input while the panel is open**
  (the acting word zeroed, 0x49057C), **and the others are sent an empty
  input** (0x45DBC9).
- **The turn clock keeps running**: it stops only in modes 7, 8 and 9
  (`scale/frame-rate.md`), and opening the panel sets none.
- **The panel shuts itself when that player's turn starts** (0x48FB82).
- **ABORT ends the battle at that machine as a loss** (mode 17, 0x4922CD).

## Which map is which ARENA

The exe's own level tables pair every arena name with its map and its side
counts: [facts/menu.md](facts/menu.md), MULTI-PLAYER SELECT LEVEL. A network
game's list keeps to the levels two sides can play, whatever the number of
players (`frontend/skirmish-level-select.md`, 0x428360..0x4283B5).

## Order of work

1. **The engine moves out.** Entity ownership leaves `three/*`, `world.ts`
   orders the ticks, `STEP = 1/25`, and it runs in `main`. The view reads
   snapshots with **no** interpolation at first — the picture judders, and
   that is the point: it shows the seam went all the way through.
2. **The bone.** Forward kinematics in the domain, the strike off the clip
   frame. Done with (1) rather than after it, or "headless" would be a lie in
   the one place that decides a hit.
3. **Interpolation** in the presenters. The picture comes back.
4. **The seeded RNG**, split sim from cosmetic.
5. **Determinism harness** — run an input tape through the headless engine
   twice, hash the world, assert equal. No Electron, no display. This is the
   safety net everything after it stands on.
6. **Transport and lockstep** over a finished engine.
7. **Prediction**, if play says it is needed.

The `NETWORK: *` screens and the transport under them are built
([facts/network-screens.md](facts/network-screens.md)): a game is found, joined
or hosted, every machine sets up its own army, and the host's TAB sends them
all into the battle on one map and one seed, which runs in lockstep
(§ The battle).

## Done so far

- **The battle over the network** (#718): the start's wait, the acting
  machine's frames played on the others, the waits on a slow link and the
  player who leaves (§ The battle,
  [facts/network-battle.md](facts/network-battle.md)). Pinned by the
  `unit/network*.spec.ts` specs and `e2e/001/network-battle.spec.ts`. The
  network pause's panel is not built; its button already stops nothing.

- **The NETWORK screens and their transport** (#701): NETWORK: CONNECT,
  NETWORK: GAMES and NETWORK: PLAYERS as the exe draws them, over the remake's
  direct-IP transport (§ Transport). Pinned by `unit/networkTransport.spec.ts`
  with real sockets on the loopback, and by `e2e/001/network.spec.ts`, whose
  other machine is the spec process itself.

- **The MULTI-PLAYER screen** (`ui/multiPlayer.ts`), read out of fetext — since
  moved onto SELECT TEAM's kind-2 layout with the exe's six rows
  ([facts/menu.md](facts/menu.md)); what follows is how it began. The
  frontend's machine came out into `ui/barScreen.ts`, since the main menu and
  this are the same furniture; a bar may now carry a setting, and left/right
  change it, which is the original's own instruction (fetext 780). Three of
  its seven bars are dark and the module says what each waits on. DONE opens
  MULTI-PLAYER SELECT LEVEL, and a level picked there is two people on one
  keyboard, the rung under all of this. Pinned by
  `e2e/001/multiplayer.spec.ts`.
- **Two bugs found while trying to build FIELD CONDITIONS, and both older than
  it.** Screens share one controller and tell themselves apart by a `visible`
  flag, so a synchronous view swap delivered the same key press to the screen
  it had just opened — choosing MULTI-PLAYER off the menu carried two screens
  deep in one key. Navigation is queued now. And `menu.spec.ts` opened by
  asserting the lit bar was at zero, which held only while nothing before it
  had ever moved; `lightBar` came out of `choose`, and it leaves the machine
  settled, because `nudge` returns the instant a bar starts its
  third-of-a-second flip (`flipping()` is what makes that visible).

  The screen itself was **taken back out**. Every knob on it is a rule the
  battle has no knob for, so making it real meant reaching into `lib/game`,
  and the engine is not being touched until the split — that is the whole
  point of the order below. It goes in when the rules exist to obey it.
