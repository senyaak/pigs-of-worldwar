# The pigs' own lines: the turn's opening by side, the attack's, the press's mutter, the poisoned pig's noise and the winded pig's pant

What a pig SAYS when it attacks — not the sergeant, the pig itself, in its own
voice and its side's tongue. The file-name builder, the voices and the turn
and death lines are written up where they are built,
`src/renderer/src/audio/pigVoice.ts`.

## A shot and a swing say the same line, from one rotation

- **A swing shouts, at the press.** The melee arm of `Pig::Fire` (weapons 1..5,
  0x469415) swings the camera and then asks for the pig's line, before the
  ten-frame wind-up and the clip. `[exe]` `weapons/melee.md`,
  `speech/pigs.md`, 0x469444. Code: `src/lib/game/attack.ts`, the blade
  branch of `begin`, which emits the battle's `bark`.
- **It is the gun's call, word for word**: category 1 and the pig's own
  rotation counter plus one, the counter stepped and wrapped past 11 right
  after — the gun arm at 0x46949C does exactly this. So a pig's swings and
  shots walk ONE list of twelve lines (files 02 and 03): a fresh pig that
  swings and then fires says 0201 and then 0202. `[exe]` `speech/pigs.md`,
  0x469444 and 0x46949C. Code: the one `bark` event, spoken by
  `PigVoice.fire`. Spec: `unit/battleCry.spec.ts`, and end to end in
  `e2e/002/shoot.spec.ts`.
- **The swing waits for its line, and so does the shot.** With the ten-frame
  fuse out, `Pig::Update` starts the attack only once the pig's line is over
  (0x46DBD6), whichever arm of the press asked for the line (the blade's is
  0x469444). A hit in the wait calls either off
  ([weapons/bursts.md](weapons/bursts.md)). `[exe]` `speech/line-handle.md`.
  Code: `src/lib/game/shot.ts`, `src/lib/game/melee.ts` `advanceSwing`. Spec:
  `unit/pressFuse.spec.ts`.
- `[gap]` **51 to 56 do not wait for a line.** Their press starts none, but in
  the exe the same gate holds them while the pig is still saying one it started
  before, its turn's opening line for one (0x46DBD6), and the press view stays up
  for as long. Here their clip goes on when the ten frames are out
  (`src/lib/game/gesture.ts`, `src/lib/game/healing.ts`). `[exe]`
  `speech/line-handle.md`, `weapons/fire/press-camera.md` § What the player sees.
- **One line at a time, and a pig's new line cuts the one up.** The test at
  the head of 0x43AF70, 0x43BB10, looks at the sound manager's one current
  line, whoever started it, not at the pig's own. So a pig's line asked for
  while any pig's line is still going (its own swing's, say, when it fires
  before that ends) starts at once and cuts the old one short, whose pig
  stops talking; and a pig's line asked for while the sergeant or the
  training instructor is talking is not said at all. Either way the pig's
  rotation steps, so the line a refused call would have said is skipped.
  `[exe]` `speech/line-handle.md`, 0x43BB10..0x43BB7A, 0x43AF85, the cut
  0x43B3A3, the steps 0x469449, 0x4694A1, 0x46F94C, 0x472570. Code:
  `src/renderer/src/audio/pigLines.ts`, played by `pigVoice.ts`. Spec:
  `unit/pigVoice.spec.ts`. The sergeant's own line cutting a pig's is #835.
- **With SPEECH off no pig line starts, and turning it off cuts the one up.**
  The head's second test refuses the line while the manager's speech flag is
  clear — the pause's SPEECH, the frontend's VOICES — so the pig's mouth stays
  still and its shot goes when the fuse runs out; the rotation steps all the
  same. Turning SPEECH off in the pause cuts whatever line is up, a pig's, the
  sergeant's or the training instructor's, and SPEECH on again does not bring
  it back; a shot a pig's line held goes. `[exe]` `speech/line-handle.md`
  § When no line starts, 0x43AF9B..0x43AFB0, 0x46DBD6; § How a line ends, road
  2, 0x492406; `anim/pause-sound.md`, 0x4923E1..0x492406. Code: `pigLines.ts`,
  cut by `src/renderer/src/ui/battle/pause.ts`. Specs: `unit/speechOff.spec.ts`,
  from the setting to the shot, and `unit/pigVoice.spec.ts`.
- **Asking for a pig's line draws nothing; in the exe a line that is up does.**
  The exe's calls name their line by the rotation, so nothing is rolled for it,
  refused or not (the fourth argument −1, 0x46943E, 0x469496, 0x46F93B,
  0x47252F, 0x472560), and the rotation steps either way. But the talking face
  rolls on the exe's one random stream (0x4AE3E0): the lips at each change
  (0x46DC31; 0x472D14, 0x472D22, 0x472D7E) and the whole face at the line's end
  (0x46DC47, 0x472A20). While the pig talks, a blink's end and a new clip roll
  no face, where a silent pig's do (0x46DC92, 0x4735D7). So in the exe SPEECH on
  or off changes what the stream gives next. `[exe]` `speech/pigs.md`,
  `anim/faces.md` § When a face is drawn again.
- **In the remake no roll of a pig's face, talking or not, comes from the
  battle's stream**: the drawing rolls them off `Math.random`
  (`src/renderer/src/three/faces.ts`; [animation.md](animation.md)). A network
  battle is played with SPEECH off at every machine:
  [network-battle.md](network-battle.md) § The sound.

## A human's turn opens on its pig's line, the computer's on a hum and the music

- **A human's pig, on its turn, says its turn line; the computer's pig only
  hums `P_HMMM`, and the computer's turn is the only one the start-of-turn
  music plays on.** `Pig::React(7)` splits on the acting side's kind: 0 the
  local human, 1 a human at another machine, 2 the computer. Kind 2 takes the
  hum, `P_HMMM` at volume 60 and a pitch of 90 plus a random 0..15, with no
  line and no test for inside; 0 and 1 take the line, quieter inside (below).
  A poisoned pig of either side makes `P_SICK` instead (below). The music's
  three sites test the same kind and play only on 2, the acting computer
  side's next clip of its set of four. So in a campaign battle the player
  hears its own pig on its turn, and the hum and the music on the computer's.
  `[exe]` `army/team-kind.md`; `anim/idle.md` row 7, 0x4724E2, 0x4725BE,
  0x4725FB..0x4725FF; `speech/pigs.md` § The MUSIC, 0x491208, 0x490D9D,
  0x48FC12. Code: `turnNoise` in `src/renderer/src/audio/pigNoise.ts` and
  `turnMusic` in `src/renderer/src/audio/music.ts`, off the `turnBegan`
  event's `computer`. Specs: `unit/pigVoice.spec.ts`,
  `unit/turnMusic.spec.ts`; end to end in `e2e/002/audio.spec.ts`.
- **The same split gives the turn's opening clip**: 0x37 on a human's pig,
  0x1C on the computer's, one pass ([animation.md](animation.md)).
  `[exe]` `anim/idle.md` row 7, 0x472501, 0x4725D0.

## A pig inside a vehicle or a building says its turn line at half volume

- **A pig whose turn begins inside a TANK, a PILLBOX or a hut says its turn
  line at volume 50; in the open, at 100.** The builder's sixth argument is the
  line's volume, and the turn's opening passes 50 for it while the pig is
  inside a vehicle or a building (`[pig+0x2EC]` 3 or 4) and 100 otherwise;
  the swing's, the shot's and the death's callers always pass 100. It is the
  line's base volume, which the distance fades (below), so a sheltered line
  also falls silent sooner. Only the human's arm asks about the shelter: the
  computer's, which hums `P_HMMM`, plays it at 60 wherever its pig is. `[exe]`
  `speech/pigs.md`, `speech/pig-line-placing.md`, `anim/idle.md`, 0x4724FE,
  0x47255B, 0x47252A; the other callers 0x469439, 0x469491, 0x46F936. Code:
  `turnNoise` in `src/renderer/src/audio/pigNoise.ts` says the volume, off the
  `turnBegan` event's `sheltered`, and `PigVoice.turn`
  (`src/renderer/src/audio/pigVoice.ts`) plays it. Spec:
  `unit/pigVoice.spec.ts`. A poisoned pig's `P_SICK` in its place is below.

## A pig's line is heard from the pig

- **A pig's line is quieter the farther the pig is from the camera, and sits
  to the side the pig is on.** It is placed like a sound effect, with the
  effects' own falloff and pan ([battle-sound.md](battle-sound.md) § Where a
  sound is): at a line's volume of 100, full close by, 75 at 8192 units
  (−8.75 dB), 62 at 10000, and silent from 15545 at MASTER 100; a sheltered
  turn line at 50 is silent from 14656. Its pan is all the way to one side
  while the pig is well off to that side of the way the camera faces, and in
  the middle ahead or behind. `[exe]` `speech/pig-line-placing.md`, the line
  player 0x43BD70 (0x43C0F8..0x43C1F1), the falloff 0x43C103..0x43C14E, the
  pan 0x43C169..0x43C1BD.
- **It moves with the pig and the camera while it plays**: every battle step
  the manager's update places it again from where the pig and the camera
  then stand; a line the distance has silenced is in the middle. `[exe]`
  `speech/pig-line-placing.md`, 0x43C2FE..0x43C329, the re-placer 0x43D250
  (0x43D430..0x43D4FD).
- **Its loudness is the speech mixer's**: the faded volume with MASTER taken
  into it, then the same curve of loudness as an effect; the effects knob is
  not in it. **Its speed is the recording's own**, set once with 100. `[exe]`
  `speech/pig-line-placing.md`, the speech mixer 0x43DFE0
  (0x43DFF6..0x43E057), the speed 0x43D180 with 100 (0x43B455).
- **The sergeant's, the training instructor's and the script's lines are not
  placed**: in the middle, at the master's level, the same wherever the camera
  is. `[exe]` `speech/pig-line-placing.md` § Which lines are placed,
  `speech/sarge-builder.md` § The play.
- Code: `src/renderer/src/audio/linePlace.ts`, played by `pigVoice.ts`
  (`update` each battle step, from `battleSound.ts`); `speechLevel` in
  `src/renderer/src/audio/mixer.ts`. Spec: `unit/pigLinePlacing.spec.ts`,
  `unit/pauseSound.spec.ts`.

## A pig's place in its lines is saved with the campaign

- **A campaign pig picks up its lines where the last mission left them**: it
  does not open every mission on its first battle cry, its first turn line or
  its first death line. The exe keeps the three rotations on the pig's own
  roster slot — the turn's at `+0x04`, the attack's at `+0x05`, the death's
  at `+0x06` — which every battle pig points at, and its save is that roster
  written out whole, so the counters go to disk with the rest of the team.
  `[exe]` `speech/pigs.md` (the roster slot) and `army/notes.md` (the slot
  table, the save), 0x42C414. Code: `src/lib/game/voiceRotations.ts`; the
  battle's sound is seeded off the save and read back as it ends
  (`src/renderer/src/ui/battle/open.ts`), and a won mission puts them on the
  roster (`voiced`, `src/lib/game/roster.ts`). Spec: `unit/save.spec.ts`,
  `unit/pigVoice.spec.ts`.
- **A campaign pig's voice is its roster slot's identity + 1, its tongue its
  name row's nation**, for a renamed pig and a DRAFT as for any (`[slot+2]`,
  `[slot+3]`, written by the roller 0x482520 and read by the battle's build).
  `[exe]` `speech/pigs.md`, `frontend/mardy-pigs.md` § The pigs. Code: the
  own side of `mapSquads`, `src/lib/game/muster.ts`. Spec:
  `unit/pigVoice.spec.ts`, `unit/mardyPigs.spec.ts`.
- **A new pig starts all three at nought**: `Pig::Init` zeroes them
  (0x482221..0x482227), for the eight a team is born with (0x4826B5) and for
  every DRAFT (0x48273B). A pig that gets up after a mission keeps its own,
  and the swap that packs the survivors to the front moves its whole slot
  (0x482852). `[exe]` `army/notes.md`. Spec: `unit/save.spec.ts`.
- **A lost mission's RETRY keeps nothing**: the exe copies the whole team
  back over the battle (0x450950), counters and all, and the remake writes no
  result for a loss. `[exe]` `debrief/notes.md`. The loss's EDIT SQUAD skips
  that copy in the exe, so its counters would stand with its dead; the remake
  keeps neither — `[gap]`, #707.

## The press of 51, 52 and 53 mutters, and says no line

- **Pressing fire with a SUICIDE, the HEALING HANDS or the first-aid kit
  makes the pig mutter at once — `P_MUTTER` at volume 100 and pitch 100, at
  the pig — and it says no battle cry.** `Pig::Fire` sends the three skills to
  one arm, and that arm sets the camera's mode and plays sound 0x4E, nothing
  else; index 78 of `Audio/sfxday.srl` is `P_MUTTER`. It comes before the clip,
  before the first-aid kit's fuse, and before the healing hands look for
  anyone, so a heal that finds nobody in its cone still mutters; a press the
  pig is too busy to take (its gesture already running) does not. `[exe]`
  `weapons/fire/hero-five.md` (the switch table) and
  `weapons/fire/pig-fire-does-not-fire.md`, 0x469518, the sound 0x469547.
  Code: `src/lib/game/pressMutter.ts`, the `muttered` event, the cue
  `pressMutter` in `src/renderer/src/audio/battle.ts`. Spec:
  `unit/pressMutter.spec.ts`; the index off the installed bank in
  `e2e/002/audio.spec.ts`.
- **The press of 33 MEDICINE BALL sniffs, and says no line**: its arm plays
  `P_SNIFF` at volume 100 and pitch 100 at the pig. `[exe]`
  `weapons/fire/throw-sounds.md`, 0x4694C5, the sound 0x4694F4. Code:
  `src/lib/game/pressVoice.ts`, the `sniffed` event. Spec:
  `unit/pressVoice.spec.ts`. The rest of the throw is
  [weapons/throw.md](weapons/throw.md).
- **The camera mode the same arm sets, 0x10 (0x469522), is the press view**
  ([camera.md](camera.md)). `[exe]` `weapons/fire/press-camera.md`.

## A poisoned pig sounds sick, and never coughs

- **It never plays `P_COUGH1`.** The cough's one call site is event 18 of the
  key-frame switch, and no clip of the shipped game carries event 18. `[exe]`
  `anim/faces.md`, 0x473A1B.
- **Its turn opens on `P_SICK` instead of its line.** With the gas's bit up,
  `Pig::React(7)` plays sound 82 `P_SICK` in place of the voice line, at
  volume 90 in the open and 60 inside a vehicle or a building, at a pitch of
  90 plus a random 0..15. The computer's arm, which hums `P_HMMM` instead of
  speaking, plays the same `P_SICK` at 90, wherever its pig is. The turn line's rotation is
  not stepped, so the line skipped is the one the pig says on its next
  healthy turn. `[exe]` `anim/faces.md` and `anim/idle.md`, 0x47262C,
  0x4725B4, 0x4725CE. Code: `src/renderer/src/audio/pigNoise.ts`
  (`turnNoise`), off the `turnBegan` event's `poisoned` and `sheltered`.
  Spec: `unit/pigVoice.spec.ts`; the event's bit, end to end in
  `e2e/000/proving-ground-headless.spec.ts`.
- **It dies on `P_SICK` instead of its death line**, at volume 100 and pitch
  100, and the death line's rotation is not stepped. A pig that dies in the
  water gurgles `P_DROWN` and nothing else, poisoned or not: the drown's arm
  comes first. `[exe]` `anim/faces.md`, 0x46F881, 0x46F920, 0x46f854. Code:
  `pigNoise.ts` (`deathNoise`), off the `dying` event's `poisoned`. Spec:
  `unit/pigVoice.spec.ts`, `unit/corpses.spec.ts`.

## A winded pig pants

- `[exe]` **Over 201 on its exertion counter, a pig pants on its clips'
  event-25 frames.** Key-frame event 25's arm reads the counter
  ([movement.md](movement.md), `lib/game/exertion.ts`) and at 201 or less
  does nothing; above, it plays 48 `P_BREAT2` at a volume of half the counter
  over 200, capped at 40 — 20 at 240, 40 from 280 — and a pitch of 97 plus a
  random 0..7, at the pig. `anim/audio-events.md`, 0x473CE1 (the gate
  0x473CE7, the cap 0x473CFE, the sound 0x473D31). The rows that carry it,
  counted the way the exe counts them (`anim/clip-event-sounds.js 25`): the
  run cycle 0 at frame 5 of 17, the blade's draw 18 at 14 of 21, STANDING 1
  27 at 11.9 of 36, FLASH-HEART 30 at 5 of 69 and the disguise's gesture 81
  at 13.9 of 53. So a pig running from rest starts panting after some 200
  frames of it, once a lap of the run cycle, louder and louder until 280.
  The random draw is the battle's own stream, taken only past the gate.
  Code: `src/lib/game/panting.ts`, the `panted` event, the cue `pant` in
  `src/renderer/src/audio/battle.ts`. Spec: `unit/panting.spec.ts`.
- `[exe]` **Its twin, event 26**: the same gate and volume, with the snout's
  emitter first and 47 `P_BREAT1` at a pitch of 95..110
  (`anim/clip-event-sounds.md`, 0x473D4A), on clips 0, 3, 16, 18, 27, 30, the
  deaths and the cold idle: [clip-sounds.md](clip-sounds.md).
