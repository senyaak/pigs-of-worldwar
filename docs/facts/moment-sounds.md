# The sounds of the skill menu, a weapon drawn and put away, a promotion point, a break, a grenade's bounce and a parachute, and three with none

What the battle plays at these moments: the skill menu worked and a skill
picked out of it, the weapon coming out and going away, a promotion point picked
up, a thing on the map knocked down, a grenade bouncing, a mine laid, and a pig
coming down under a canopy; and three it plays nothing at. The read is `anim/moment-sounds.md`
in the disasm repo; the numbers are index, volume and pitch, the volume and
the pitch percentages of nominal. The corpse's own noises are
[remains.md](remains.md).

- `[exe]` **The menu driving in is one `S_OPEN` at 90/130**, pan 100 (0x492A5F).
  `menuOpened`; `menuOpen`, `audio/battle.ts`. Spec `unit/momentSounds.spec.ts`.
- `[exe]` **A mine laid, 35 or 36, clicks as it goes down**: 40 `L_MINETR` at
  100/100, at the pig that lays it (0x47B2F6), besides the click when it arms
  (0x43699D). TNT lays in silence. `mineLaid`, `lib/game/lobs.ts`. Spec
  `unit/soundLevels.spec.ts`, R8.
- `[exe]` **A skill chosen clicks twice, on the right.** A fresh SELECT over a
  cell that holds a skill and passes its state test plays 96 `S_OPEN` and then
  97 `S_SELECT`, each at 90/100 (0x493355, 0x49336E), through the exe's PANNED
  play entry 0x43A780 with a pan of 100. `chose`, `audio/battle.ts`
  (`choseOpen`, `choseSelect`), `audio/battleAudio.ts`. Specs
  `unit/momentSounds.spec.ts` (R1), `e2e/002/audio.spec.ts`.
- `[exe]` **Pan 100 is hard right.** The pan setter 0x43CA60 holds the pan to
  −100..100, multiplies it by 40, and past ±3500 snaps it to ±10000, hard to
  one side (0x43CAB3..0x43CAD6) — DirectSound's own pan, hundredths of a
  decibel off the other speaker. `panGains` (`audio/placing.ts`,
  [battle-sound.md](battle-sound.md)); a sound is played through a gain per
  speaker (`audio/voice.ts`). The sounds of the field are played through the
  other entry, which works the pan out from where they are. Spec
  `unit/momentSounds.spec.ts`.
- `[gap]` **MONO does not centre it.** The exe's pan is zero when the sound
  MODE is MONO (0x43DF40); the remake's MODE changes nothing heard yet
  ([menu.md](menu.md), senyaak/pigs-disasm#582); #805 owns it.
- `[exe]` **The weapon comes out with `S_UNHOLS` at 60/130.** The pick draws
  the skill only when its record's byte +8 is set (0x493BC8) — every skill
  but 53, 55, 56, 60, 61, 63 and 66 (`anim/draw-clips.py`) — and every draw
  clip carries key-frame event 45, whose drawing arm plays 98 `S_UNHOLS` at
  60/130 (0x474662): frame 11 of clip 12, 3 of 13, 1 of 14, 7 of 15, 6 of 17,
  9 of 18 (`anim/key-events.js`). `lib/game/weaponDraw.ts` announces `drew`
  as the clip of the skill in hand crosses its row. A pig inside a mount, off
  the ground or in the water plays no draw clip, so none of it is heard there
  (0x4690D5..0x4690E7;
  `lib/game/battle/hands.ts`). Specs
  `unit/weaponDraw.spec.ts`, `unit/momentSounds.spec.ts`,
  `e2e/002/audio.spec.ts`.
- `[exe]` **A skill whose byte +8 is clear plays no draw clip** (0x493BC8):
  53, 55 and 56 are in hand at once, and a press need not wait
  ([weapons/may-act.md](weapons/may-act.md)). `drawSeconds`,
  `lib/game/weaponDraw.ts`; `unit/pressGate.spec.ts`.
- `[exe]` **A menu that shuts by itself plays `S_OPEN` at 100/100**, panned and
  not placed: hard right when its pig may no longer have one (0x493555), pan 50
  when the turn ends under it (0x49449D; `anim/sound-placement.md`, Panned, 2D).
  When it does is in [hud.md](hud.md). `menuShut`, `menuShutTurnEnd`,
  `audio/battle.ts`. Spec `unit/momentSounds.spec.ts`.
- `[exe]` **A direction pressed in the menu clicks**: 97 `S_SELECT` at 90/100,
  pan 100, the same in all four arms (0x4930BF, 0x493164, 0x4931EB, 0x49328E).
  It is a fresh press that sounds, not a key held, and it sounds before the arm
  looks for a cell, so a press with nowhere to go is heard as well; up or down
  and left or right pressed at once are two. A menu whose first cell is empty has
  no cursor and no click (0x493083..0x49308A): that of a pig with nothing, or of
  a shelter. `moveCursor`, `input/battleInput.ts`; `menuMove`,
  `audio/battle.ts`. Where the cursor lands is [hud.md](hud.md)'s. Specs
  `unit/battlePad.spec.ts`, `unit/momentSounds.spec.ts`,
  `e2e/002/audio.spec.ts`.
- `[exe]` **The menu cancelled is one `S_OPEN` at 90/100**, pan 100, on a fresh
  ACTION // CANCEL (0x4934B7..0x4934D8); a pass with a SELECT in it never gets
  there (0x4934B6, 0x49351B). `menuCancelled`; `menuCancel`, `audio/battle.ts`.
  The same specs.
- `[exe]` **A press on the pass that pauses is lost**: the menu's handler answers
  a fresh PAUSE first and leaves (0x493034..0x493076), so a direction, SELECT or
  CANCEL fresh with it neither acts nor sounds. In a network battle the same
  press opens the panel and empties that pass's word (0x490550..0x49057C).
  `poll`, `input/battleInput.ts`. Spec `unit/battlePad.spec.ts`.
- `[exe]` **A weapon put away sounds `S_UNHOLS` at 60/100**, the draw's sound at
  its own pitch: event 45's stowing arm (0x4746AC, `anim/audio-events.md` id 45),
  on the draw clip played backward (0x46917C..0x469194). So it is silent where
  the draw is: a pig in a mount, on its way through a door, off the ground or in
  the water (0x4690D5..0x4690E7). A skill whose byte +8 is clear is not put away
  at all: ACTION leaves it in the hand (0x4936EF..0x4936F7, [input.md](input.md))
  and the turn ends on it in silence (0x493BC8). Here on ACTION and at the
  turn's end. `stowsAloud`,
  `lib/game/battle/mayAct.ts`; `holster`, `audio/battle.ts`. Specs
  `unit/actionKey.spec.ts`, `unit/momentSounds.spec.ts`,
  `e2e/002/audio.spec.ts`.
- `[gap]` **The stow is heard at once**, and not when the backward clip reaches
  its row: no clip is played for a weapon put away
  ([heave.md](heave.md)); #1009 owns the put-away. The one the menu's opening
  makes (0x492A6E) is not made here at all; #1315 owns it.
- `[exe]` **A promotion point whoops like a crate.** The pickup's kind-3 arm
  counts the point and calls 0x475960 (0x4659D2, 0x4659DB), the crate's own
  wrapper, which plays 94 `P_WHOOPE` at 50/100 (0x4759F4). `promotionPoint`,
  `audio/battleAudio.ts`. Spec `unit/momentSounds.spec.ts` (R2).
- `[exe]` **A break is silent, but for the outhouse.** The break handler
  0x48D750 switches on the breakable's `[+0x84]` (0x48D842); every arm but
  0x1F plays nothing, so a dummy, a target, a tree or a wall piece is heard
  only by the blow that broke it. 0x1F is the `BOG`, name-table index 0x3B,
  which plays 12 `E_1` and then 89 `P_SQUEA1`, both at 100/100 (0x48D8AC,
  0x48D8C9). Three stand on SUPLINE. `isBog` (`lib/game/breakable.ts`) marks
  the target, `broke` carries `bog`, `audio/battle.ts` (`bogBang`,
  `bogSqueal`). Spec `unit/momentSounds.spec.ts` (R4).
- `[exe]` **A bouncing grenade clicks.** The projectile's landscape contact
  0x4377D0 and object contact 0x4381F0 end in one switch on the kind, whose
  arm for kinds 24..33 and 37 — the grenade family's rounds, ids 412..421,
  and the medicine ball, 425 — plays 30 `I_PICKUP` at a tenth of the
  contact's speed, up to 60, and a pitch of `100 + (rand & 63)` (0x438103..
  0x43815E, 0x43837B..0x4383DA; `anim/moment-sounds.md` § The grenade's
  bounce). Only when the speed, chopped to a whole exe unit a frame, is over
  10, and the counter `[proj+0xC8]` is over 3: the update counts it once a
  frame after the frame's contacts (0x435F39; 0x4A8955 before 0x4A8982) and
  the click zeroes it, so a bounce is heard at most once in four frames. A
  skip off water falls through into the same switch and clicks too
  (0x437F10 → 0x43804B, `weapons/fire/water-skip.md`); a pig's body leaves
  the object contact before it (0x4382D6), and a blast's push never reaches
  it (`weapons/projectile-contacts.md`). `lib/game/lobClick.ts`, wired in
  `lib/game/lobs.ts`; `lobBounced`, `audio/battle.ts` (`lobBounce`),
  `audio/battleAudio.ts`. Spec `unit/lobClick.spec.ts` (R1).
- `[exe]` **A grenade lying on the ground ticks.** Nothing stills a
  grenade: on the ground it bobs, touching every two or three frames
  (`weapons/fire/blast-push-projectile.md` § A grenade lying on the ground;
  [weapons/lob-bounce.md](weapons/lob-bounce.md)). On grass those touches
  come at about 12 a frame, over the gate, so a lying grenade clicks at a
  volume of 2 every six frames until its fuse ends. Spec
  `unit/lobClick.spec.ts`.
- `[exe]` **The level's opening drop opens in silence.** `StartParachuting`
  (0x4716C0) plays 53 `P_CHUTE` at 80/100 only when its argument is 1
  (0x471737, the skip 0x471755, the play 0x471777); the loader's drop-in pass
  pushes 0 (0x4A67BC, the call 0x4A67CF) and the constructor's arm passes a
  zeroed `ebx` (0x46703E), so no canopy that opens a level sounds
  (`anim/moment-sounds.md` § The parachute). `dropOpened` carries that
  argument as `sounded`, false from `lib/game/dropIn.ts`, and plays `P_CHUTE`
  only when it is true — the jetpack's let-go, which passes 1 (0x435DB8,
  [weapons/jetpack.md](weapons/jetpack.md)). Specs
  `unit/parachuteSounds.spec.ts` (R1), `e2e/002/parachute.spec.ts`.
- `[exe]` **The canopy hangs in silence.** Clip 82, which `StartParachuting`
  puts on for ever (0x471789), has one key-frame row, event 54 at phase 0,
  whose arm would play 54 `P_CHUTE1` at 50 (0x474962); the clip setter
  counts a lone phase-0 row as none (0x440EED..0x440EF6) and the pump never
  reads past the count (0x473427..0x47342F), so the row never fires
  (`anim/clip-event-sounds.md` § Which rows fire at all). Nothing is wired to
  clip 82's laps. Spec `unit/parachuteSounds.spec.ts` (R2).
- `[exe]` **A cut is silent; the ground is what sounds.** The cut 0x4678F0
  and the FIRE press's blocks that walk the pigs into it (0x490C20,
  0x491160) reach no play site, and the cut's clip 9 has no rows. The
  ground's end on dry land is 0x4717D0: 30 `I_PICKUP` at 40/150 (0x4719DC)
  and `Pig::Footstep(0, 0x3C, 1, 0)` (0x4719E9), the tile's `FT_` over
  `FT_SAND` at 60, pitch 100 — `Pig::Land`'s own pair. In water (`IsInWater`,
  the landscape callback 0x477186) it is 0x471BE0, which plays 25 `FT_WATER`
  at 100/100 (0x470272) and nothing else. `dropLanded` carries the tile's
  type and `wet`, raised by the drop-in and by 50 JETPACK's let-go canopy
  alike (`lib/game/dropIn.ts`, `lib/game/jetpack.ts`); `audio/battleAudio.ts`
  plays `land` and `scuffCues` at `LAND_SCUFF_VOLUME`, or `chuteSplash`
  (`audio/battle.ts`). Spec `unit/parachuteSounds.spec.ts` (R3).
- `[exe]` **A crate comes down in silence.** 53 `P_CHUTE` has one play site, the
  pig's 0x471777; a crate switched on under its canopy reaches the aeroplane
  alone (0x466010, 0x46606B), and the canopy hanging over it has no sound
  either (`anim/moment-sounds.md` § Three moments that play nothing). So
  `crateSent` plays `BG_PLANE` at 70 and the next that is heard is its first
  touch, 30 `I_PICKUP` at 30/100 at its point (`crateThud`; 0x4663F2 the ground's,
  0x466649 any body's). One touched in the air lands without a sound
  ([thrown-crate.md](thrown-crate.md) § How a dropped crate comes down).
  Spec `unit/silentMoments.spec.ts`.
- `[exe]` **A drum touched on its way down by a pig or a vehicle rings** after that thud,
  29 `I_METAL` at 40/100 at its point (0x46677D; `drumTossed`;
  [vehicles/hull-and-crates.md](vehicles/hull-and-crates.md) § A drum under its parachute).
  Spec `unit/touchedUnderCanopy.spec.ts`.
- `[exe]` **A swing that catches nothing makes its one whoosh.** 33 `I_SWMISS`
  at 100/100 is clip event 61's (0x474C89), ahead of the strike and whether or
  not anything is there; the strike itself plays on a hit only (0x475A00, the
  same section). Spec `unit/silentMoments.spec.ts`.
- `[exe]` **SKIP TURN is used in silence.** From the fire routine's arm 0x49424C
  through `Pig::Fire`, whose switch ends at 62 (0x4693FD), to `Pig::Attack`'s
  own arm for it (0x469629) nothing is played. What is heard is the card put
  away after it, the turn's end's `holstered` here (the same section). Spec
  `unit/silentMoments.spec.ts`.
- `[gap]` **The get-up's coin-flip fart.** The dry landing's clip 10
  (`SetAnim(0x0A, 0, 1, 1)` at 0x4717F5) has one row, event 43 at frame 8
  of 11 (phase 2976), whose arm 0x474432 plays one of `P_FART1..3` half the
  time (`anim/moment-sounds.md` § …and the ground's cut is the landing,
  `anim/clip-event-sounds.js`). Clip 10 is every landing's get-up (0x470944),
  so every jump landing owes it too. The remake rolls that coin for clips
  7 and 81 alone (`strain`, `lib/game/fart.ts`), so no get-up farts yet:
  [#1098](https://github.com/senyaak/pigs-of-worldwar/issues/1098).
