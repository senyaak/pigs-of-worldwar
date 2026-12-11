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
- **The pump fires ONE row a frame**: it compares the clip's cursor with the
  next row, dispatches it once the cursor has reached it, and steps the row
  index, which only putting the clip on again sets back to 0 (0x473467..0x473498,
  0x4735C0; `anim/clip-event-sounds.md` § Which rows fire at all). So a clip put
  on past several rows plays them on that many frames in a row.
  `createRowPump` in `lib/game/keyFrames.ts`, used for the doorway's clip 7
  ([doors.md](doors.md)); spec `unit/keyFrames.spec.ts`. `[exe]`
- `[gap]` The other families — the footsteps, the heave, the draw — each keep a
  cursor that fires every row crossed in the frame (`createKeyCursor`), the
  same as the pump wherever their rows come a frame apart from a clip played
  from its start.

- **Never read a clip index off the exe's name table**; take it from `ANIM`,
  where every entry cites the call site that plays it. `animations/notes.md`
  and `parachute/notes.md`.

- `[play]` **The pig slides, and that stays.** The walking clips carry a body
  about 855 units a second at 25 fps; the exe walks 1560, so the feet skate
  about 2×. Driving playback off the walking speed to close that (a `gait.ts`
  that scaled playback) was built and rejected on sight — the legs whirl, and
  the run clip is not foot-locked to begin with, its two hooves disagreeing by
  40%. `lib/game/clips.ts` plays everything at a flat 25 but the Scramble,
  whose legs go by the wall slot's step and are the flat 25 at its cap
  ([walls-and-slopes.md](walls-and-slopes.md)); `movement/stride.js` is the
  measurement.

- **A pig standing about re-picks its clip at the end of every pass.** The
  idle picker plays what it picks once, and the standing state asks it again
  the frame the pass ends; the same clip again starts it over, which rolls the
  face. Off any other clip — the run it has just stopped, a get-up played out
  — the pose stands still and one frame in eight it picks from scratch. The
  pick, first test that holds: hidden in a bush, clip 27 and one pick in 32 a
  P_SNEEZE; the computer's acting pig before its brain has an order, clip 27
  with something in hand and 56 without; a weapon drawn that aims, 27;
  something in hand, 27; a status bit up (poison, freeze, madness), clip 37
  SNEEZE three times in sixteen and 32 LOOKING GORMLESS otherwise; ten points
  or fewer, or winded, 29; else `rand % 45`: 40 in 45 clip 27, three a hero's
  pose (30) or a coin of 28 and 31, one the map's cold or hot stand (75 on the
  cold, night, ominous and sunrise maps, 76 on the rest), one 56. Every pig
  standing about takes it, the acting one included; a pig in the water swims
  instead. `lib/game/idlePick.ts`, `idleCycle.ts`. `[exe]` `anim/idle.md`,
  0x472040, the standing state 0x46F332..0x46F4C7, the idle set 0x471FC0, the
  map byte 0x496878.
- `[gap]` **The turn's own beats still stamp a clip on standing pigs.** The
  exe asks the picker whenever a pig stands, whatever beat the battle is in
  (0x46F332..0x46F4C7), and the turn's opening and end play the reaction
  picker's clips (`anim/idle.md`, 0x472320). The remake puts 27 (29 for the
  hurt) on at START OF TURN, in the aftermath's wait and at the turn's end,
  and stands a pig with SKIP TURN in hand in THINKING, a `[play]` clip
  ([#599](https://github.com/senyaak/pigs-of-worldwar/issues/599)).
- `[gap]` **Nobody cowers yet.** The picker's fourth test, clip 33, is for a
  pig in the box round a projectile in flight (`[pig+0x180]`, set by every
  projectile's update and cleared when one goes off, 0x437650) or flinching
  from the acting pig walking up (`[pig+0x178]`, 0x471D70, and the arm round
  0x46EE8C, where the acting pig's own side mutters instead). Neither is
  modelled, so the test is skipped
  ([#598](https://github.com/senyaak/pigs-of-worldwar/issues/598)).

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
- **A speaking pig's lips flap.** While a line of its own is up, the mouth
  changes on the line's third frame and then every 2..5 frames: after a grin
  or an open mouth, the frown for two frames or the open mouth for 2..5; after
  any other, the flat mouth for 2..5 or gritted teeth for two — so a talking
  pig never grins, and a long line is flat and gritted turn about. At each
  change the eyes go back to its resting eyes unless it is blinking, and the
  change takes the blink down. A blink's end gives a talking pig its resting
  eyes instead of a roll, and a clip that starts while it talks does not roll
  its face. At the line's end the face rolls and the flat mouth goes on top.
  Which pig is talking is the voice's to say (`audio/pigVoice.ts`,
  `speakers`), handed to the faces as a poll (`contracts/sound.ts`).
  `lib/game/face/lips.ts`, `roll.ts`. `[exe]` `anim/faces.md`, the speech arm
  0x46DBEC..0x46DC55, the lip picker 0x472D00, the clip-start gate 0x4735D7.
- **A hit sets the face on the spot.** Hand to hand: shut eyes and the mouth
  `2 + rand%3`. A round — a pellet the volley absorbed and the medic's dart
  included: the eyes `rand%5` and the mouth `2 + rand%3`. Set after the clip
  the blow starts has rolled, it holds until the next blink ends; a blast sets
  no face of its own. `lib/game/face/hit.ts`, the `hit` event; read off the
  canvas in the frame the blow lands, for a rifle round and a bayonet, by
  `e2e/002/hit-face.spec.ts`. `[exe]` `anim/faces.md`, 0x4786D1, 0x4786E9;
  0x478AD9, 0x478AF1.
- A Lard pig's resting eyes read the English row its voice speaks, where the
  exe reads its origin nation's (`[deliberate]`, lib/game/nations.ts).
