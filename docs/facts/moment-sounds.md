# The sounds of a skill chosen, a weapon drawn, a promotion point, a break and a grenade's bounce

What the battle plays at five moments: a skill picked out
of the menu, the weapon coming out of the holster, a promotion point picked
up, a thing on the map knocked down, and a grenade bouncing. The read is `anim/moment-sounds.md`
in the disasm repo; the numbers are index, volume and pitch, the volume and
the pitch percentages of nominal. The corpse's own noises are
[remains.md](remains.md).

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
  [battle-sound.md](battle-sound.md)); the bank (`audio/bank.ts`) plays a
  sound with a pan through a gain per speaker. Every other sound is played
  through the other entry, which works its pan out from the sound's position;
  the remake places only the ambience so far (#711 owns the rest), so those
  stay in the middle. Spec `unit/momentSounds.spec.ts`.
- `[gap]` **MONO does not centre it.** The exe's pan is zero when the sound
  MODE is MONO (0x43DF40); the remake's MODE changes nothing heard yet
  ([menu.md](menu.md), senyaak/pigs-disasm#582); #805 owns it.
- `[exe]` **The weapon comes out with `S_UNHOLS` at 60/130.** The pick draws
  the skill only when its record's byte +8 is set (0x493BC8) — every skill
  but 53, 55, 56, 60, 61, 63 and 66 (`anim/draw-clips.py`) — and every draw
  clip carries key-frame event 45, whose drawing arm plays 98 `S_UNHOLS` at
  60/130 (0x474662): frame 11 of clip 12, 3 of 13, 1 of 14, 7 of 15, 6 of 17,
  9 of 18 (`anim/key-events.js`). `lib/game/weaponDraw.ts` announces `drew`
  as the clip of the skill in hand crosses its row. Specs
  `unit/weaponDraw.spec.ts`, `unit/momentSounds.spec.ts`,
  `e2e/002/audio.spec.ts`.
- `[gap]` **53, 55 and 56 still show their draw clip.** The remake plays
  every skill's `readyClip` as it changes hands (`lib/game/battle/hands.ts`),
  byte +8 or not; their draw is silent, as the exe's is absent. #979 owns
  it.
- `[gap]` **The menu's cursor and cancel are still name picks.** Each of the
  four cursor moves plays 97 `S_SELECT` at 90, pan 100 (0x4930BF, 0x493164,
  0x4931EB, 0x49328E), and the cancel 96 `S_OPEN` at 90 (0x4934D8); the
  remake's `menuMove` is a pick by name and the cancel plays nothing
  (`audio/battle.ts`). #979 owns it.
- `[gap]` **The stow's `S_UNHOLS` is too loud.** Event 45's stowing arm
  plays it at 60/100 (`anim/audio-events.md` id 45); the remake's `holster`
  plays it at 100/100 (`audio/battle.ts`). #979 owns it.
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
