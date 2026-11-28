# Animation

- **The animation library is `Data/_d3d.dll`**, not the exe — which resolves
  `afDrawAnimModel` and friends through `GetProcAddress`. Skeletal maths is not
  in `warhogs_.exe`. `[exe]`
- **Clip indices come from the exe's CALL SITES**, not from its debug name
  table: 0 run, 3 walk back, 4 turn on spot, 5 swim, 8-10 jump, 11 scramble,
  27/28 idle, 47-50 dying/drowning, 82 parachute. The name table lists 59 names
  where the code reaches 83 clips and its last name is wrong — it calls 58
  "Parachuting" and the exe parachutes with 82. Every entry of `ANIM` in
  `lib/game/locomotion.ts` cites the site that plays it. `[exe]`
- **A clip carries its own EVENTS** — six `(phase, id, id)` rows in the library
  (`afGetKeyFrameList`, 0x1002c778 + clip*88), which is where footsteps, the
  grenade release, the blade's strikes and the doorway's glide all come from.
  `lib/game/footsteps.ts`, `lib/game/melee.ts`. `[exe]`

- **Never read a clip index off the exe's name table**; take it from `ANIM`,
  where every entry cites the call site that plays it. `animations/notes.md`
  and `parachute/notes.md`.

- `[play]` **The pig slides, and that stays.** The walking clips carry a body
  about 855 units a second at 25 fps; the exe walks 1560, so the feet skate
  about 2×. Driving playback off the walking speed to close that (a `gait.ts`
  that scaled playback) was built and rejected on sight — the legs whirl, and
  the run clip is not foot-locked to begin with, its two hooves disagreeing by
  40%. `lib/game/clips.ts` plays everything at a flat 25; `movement/stride.js`
  is the measurement.

- `[gap]` **The idle CYCLE is not modelled** — a standing pig loops clip 27 and
  nothing else. The 80-byte table at 0x4d7300 that a spent repeat count steps
  into turned out to be per-WEAPON, not per-pig: record 1 and 2 play "Sword /
  Knife", 22 plays "Using Grenade", and record 0 (no weapon) is empty, which is
  why an unarmed pig falls straight through it. So it lands with the weapons,
  not before. What a pig does while it stands about — the "Choosing idle anim
  from scratch" string — is READ (2026-09-15, `anim/idle.md`): one frame in
  eight the standing state re-picks, and an armed healthy pig gets clip 27
  every time; the variety (a look around, the second standing cycle, the hero
  classes' pose, a shiver or a fan on a cold or hot map, a sneeze when
  poisoned, the cower near a ticking charge, VERY WOUNDED under ten points)
  belongs to empty hands and to state. Still `[gap]` here.

- **A pig's FACE is two textures out of `Chars/FACES.MTD`, rolled by a
  picker.** The exe never draws the `eyes000`/`gobs000` a head bakes in on a
  battle pig: the library swaps them for one of seven eyes and seven mouths,
  and the picker 0x472A20 chooses the pair. A clip with an arm of its own wins
  (the parachute, clip 82, is wide eyes over the FLAT mouth, `eyes004` and
  `gobs002`; the sneeze is shut eyes with a frown or an open mouth); every
  other clip — run, idle, gormless, aim, the turn's opening — reads health and
  the poison bit. Over 25 and clean: relaxed eyes and a grin, or the pig's own
  resting eyes and an open mouth. Over 10 and clean: wide eyes and an open
  mouth, or its own eyes and any mouth. **Ten or under, or POISONED at any
  health: half the rolls pained eyes over a frown** (`eyes003`, `gobs003`),
  half its own eyes and any mouth. There is no green face; the skin keeps its
  colours. A Commando's mask has only 006 and 007, so he cannot frown; Lard is
  angry where others are relaxed and gritted where others grin. The resting
  eyes are a table over the pig's language and voice. `lib/game/face/`,
  `three/faces.ts`. `[exe]` `anim/faces.md`, 0x472A20, the setters 0x441240
  and 0x4412D0, the table 0x472860.
- **The face rolls at every clip start and every blink's end.** One frame in
  32 shuts the eyes for 3..6 frames and the face rolls again when they open —
  about every 36 frames, standing still (0x46DC6B, 0x472DA0, 0x46DC9B). The
  remake rolls off `Math.random`, not the battle's stream: a face decides
  nothing. `[exe]` `anim/faces.md`.
- `[gap]` **A speaking pig's face** — the lips flapping through a line, the
  roll at its end, no roll at a clip start while it talks — and the face a hit
  sets on the spot are not built: the remake's voice does not say which pig is
  talking (senyaak/pigs-of-worldwar#261). A Lard pig's resting eyes read the
  English row its voice speaks, where the exe reads its origin nation's
  (`[deliberate]`, lib/game/nations.ts).
