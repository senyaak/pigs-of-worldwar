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
- **A pig that aims wears two clips, and neither turns the other's half.** The
  torso, the head and both arms (bones 1..8) go by the aim's clip, its hip's turn
  included; the hip that is drawn and the legs (0, 9..14) by the clip the legs play.
  Of that one the torso takes only where the body stands, so a breath or a stride
  lifts the gun and does not swing it, and a round is born at the same place beside
  the hand all through it. `clipPose` in `lib/game/clipPose.ts`, walked by the rules
  in `lib/game/skeleton.ts` and drawn by `three/poseBones.ts`; specs
  `unit/aimTorso.spec.ts`, `e2e/000/birth-spots.spec.ts`,
  `e2e/000/rifle-eye.spec.ts`, `e2e/002/armed-breath.spec.ts` (the canvas).
  `[exe]` `anim/bone-point.md`, `_d3d.dll` 0x10011A80..0x10011DDE;
  `weapons/fire/muzzle-in-box.md`.
- **The pump fires ONE row a frame**: it compares the clip's cursor with the
  next row, dispatches it once the cursor has reached it, and steps the row
  index, which only putting the clip on again sets back to 0 (0x473467..0x473498,
  0x4735C0; `anim/clip-event-sounds.md` § Which rows fire at all). So a clip put
  on past several rows plays them on that many frames in a row.
  `createRowPump` in `lib/game/keyFrames.ts`, used for the doorway's clip 7
  ([doors.md](doors.md)); spec `unit/keyFrames.spec.ts`. `[exe]`
- **A removed pig fires none of its rows**, whatever clip it still wears: the
  pumps run only inside the pig update 0x46CB50, past its exit for state 8
  (`Pig.gone`) at 0x46CBF9..0x46CC05 (`anim/clip-event-sounds.md` § Which
  rows fire at all). No sound, no puff, no dust from its remains, so a pig
  gibbed where it lay bouncing (clip 39, the thud and its dust) keeps no wait
  for a still field busy. The gate is in both `createKeyCursor` and
  `createRowPump`; specs `unit/keyFrames.spec.ts`, `unit/clipNoises.spec.ts`,
  `unit/gonePigRows.spec.ts`. `[exe]`
- **A pig inside a building or a vehicle moves its clip only in an attack**, one
  hanging from an airship too: its arm of the update leaves at once unless the pig
  is mid-attack, and moves the cursor only past that test (0x46E112..0x46E12E,
  0x46E266; `objects/inside-update.md`). So it takes no step and makes no noise in
  there, and the idle picker is not asked for it: the clip it went in with stands
  still. A hurt one rolls its brushoff at the pass and shows none. `Anim.held` in
  `lib/game/anim.ts`, `step` in `lib/game/engine.ts`, `idle` in
  `lib/game/battle/dress.ts`, `lib/game/reaction.ts`; specs
  `unit/insideClip.spec.ts`, `unit/insideWinner.spec.ts`, `unit/keyFrames.spec.ts`,
  `unit/reaction.spec.ts`, `unit/airshipBoarding.spec.ts`. `[exe]`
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
  flinching or in the box round a projectile (below), 33 COWERING;
  something in hand, 27; a status bit up (poison, freeze, madness), clip 37
  SNEEZE three times in sixteen and 32 LOOKING GORMLESS otherwise; ten points
  or fewer, or winded, 29; else `rand % 45`: 40 in 45 clip 27, three a hero's
  pose (30) or a coin of 28 and 31, one the map's cold or hot stand (75 on the
  cold, night, ominous and sunrise maps, 76 on the rest), one 56. Every pig
  standing about takes it, the acting one included; a pig in the water swims
  instead. `lib/game/idlePick.ts`, `idleCycle.ts`. `[exe]` `anim/idle.md`,
  0x472040, the standing state 0x46F332..0x46F4C7, the idle set 0x471FC0, the
  map byte 0x496878.
- **A turn opens on its side's clip.** The pig whose turn it is plays clip
  0x37 from its first frame if a human's side plays it, clip 0x1C if the
  computer's does, one pass, then stands about through START OF TURN and on
  into the turn with the picker's clips. A turn the sergeant opened has none
  ([sergeant-turn-start.md](sergeant-turn-start.md)). `lib/game/turnReact.ts`,
  `announceTurn` in `lib/game/battle/handover.ts`, `startingBeat` in
  `lib/game/battle/dress.ts`. `[exe]` `anim/idle.md` row 7, 0x4724E2,
  0x472501, 0x4725D0, the tail 0x4727F8.
- **The pig that took the turn reacts to the sergeant's remark at its end.**
  After a praise, a coin gives clip 30 for three passes or 54 for one; after
  a commiseration, 31 for one or 33 for three; with a model in the hand, 27
  for three. If that pig is gone, its side's first pig still on the field
  reacts instead. It says nothing (the line is the sergeant's), plays its
  passes and stands about through the rest of the remark, looked at from its
  front ([camera.md](camera.md)).
  `lib/game/turnReact.ts`, `speak` and `sargeBeat` in
  `lib/game/battle/sargeBeat.ts`. `[exe]` `anim/idle.md` rows 15 and 16,
  0x47278E, 0x4727BE, 0x4978D7..0x49790B; `turns/turn-end-arm.md`, the
  out-words.
- **SKIP TURN in hand has no clip of its own.** Its record puts nothing in
  the hand and does not aim, so the pig stands about as an empty-handed one
  does, and pressing it puts it away with no attack clip.
  `lib/game/battle/dress.ts`, `dressActing`. `[exe]` `weapons/melee.md`,
  `Pig::Attack` 0x469610; the record 0x4D8750 (+0x0C, +0x15).
- `[gap]` **The turn's end and the wait after a blow still put a stand on.**
  The exe asks the picker whenever a pig stands, whatever beat the battle is
  in (0x46F332..0x46F4C7). The remake puts 27 on the acting pig through the
  wait after a blow (`lib/game/battle/aftermathBeat.ts`), and 27 (29 for the
  hurt) on everybody at the top of the turn's end. Through mode 13 and
  the pass after it, nobody is dressed again, except the pig reacting to the
  sergeant (`lib/game/battle/turnEnd.ts`). #599 keeps these two.
- **A pig the acting pig comes near flinches.** Every frame, every other pig
  on the field within 0x400 of the acting pig on x and on z — not hidden, no
  status bit up, the game in a mode under 11 — is flagged; the rest are
  cleared. A flagged pig standing about turns 0x20 of 4096 a frame toward the
  acting pig, its clip standing still, until it faces it within 0x80. Then a
  pig of the acting pig's own side (the acting pig on foot, in a building, or
  in an AMLAUNCH or a CARRY) plays clip 0x36 once, with a P_MUTTER one time in
  eight, and stands about after it; any other pig plays out its idle pass and
  COWERS (clip 33), pass after pass, while the acting pig stays close. A pig
  starting its mutter, or cowering off a clip that is not an idle one, holds
  still for that pass, and turns to follow the acting pig after it. Every end
  of a pass counts, in a clip asked for several passes too (0x46F210..0x46F21F):
  a pig that has turned and stands facing holds still through the pass after
  its next one ends, then turns again. The flinch
  comes before the stand, so a pig in the water flinches too.
  `lib/game/flinch.ts`, `lib/game/battle/flinch.ts`. `[exe]` `anim/idle.md`
  § The flinch, 0x471D70, the picker's 0x472180; `anim/standing-arm.md`
  § The flinch, 0x46EE8C..0x46F232; the mutter's roll 0x47264F.
- **A projectile boxes the pigs round it, and they cower until one goes
  off.** Every projectile in the world — a round, a lob, a missile, the
  jetpack's pack, a mine not yet bedded or counting down — boxes every pig
  but the acting one within 0x400 of it on all three axes, each frame, unless
  the water has put it out; a pig it has passed stays boxed. A projectile
  going off, or removed, clears every pig. A boxed pig standing about in an
  idle clip other than 33 re-picks at once, and the pick is 33 COWERING.
  `lib/game/cowerBox.ts`. `[exe]` `anim/idle.md` § The box, 0x437650 from
  0x436933 and 0x432822, the picker's 0x4721B7, the standing state's
  0x46F457.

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
- **A Lard pig rests in its own eyes, like anyone.** Its identity and its
  nation come off the name row the launch rolls for it, one of Team Lard's
  twenty (`lib/game/nameRoll.ts`, [name-roll.md](name-roll.md)), and that nation is 0..5, never Lard: one
  rests wide-eyed, one pained, one with its eyes shut. Five of the rows (9, 11,
  13, 16, 19) rest relaxed, which Lard is drawn angry in. `[exe]`
  `anim/faces.md` § A Lard pig's R, 0x472860..0x472922, 0x4D33A0; the roll
  0x482520, `army/final-army.md`.
- **Its voice and its turn's music go by that same nation**, not by its
  side's: an ACE of FINAL's speaks its own nation's language, and a Lard pig
  its row's. `[exe]` `speech/pigs.md`, 0x43B00E; § The MUSIC, 0x491208.
  `unit/turnMusic.spec.ts`, `unit/pigVoice.spec.ts`.
