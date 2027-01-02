# The pig's clips make their own noises

What the key-frame events 16 and 20..66 play: the groans, sniffs, sighs, shivers,
whimpers, mutters, whoops, brushes, scratches, scrapes, flaps and claps of a
pig's clips. The footsteps are [movement.md](movement.md)'s and
`src/lib/game/footsteps.ts`; the pant on event 25 is
[pig-voices.md](pig-voices.md)'s, the grunt on event 22 [heave.md](heave.md)'s.

Every statement is `[exe]` `anim/clip-event-sounds.md` (the arms of the
74-way switch 0x4736A0, § The arms) unless it says otherwise; the clips and
frames are its § Which clips carry them, measured by
`anim/clip-event-sounds.js`, which counts a clip's rows the way the clip
setter does. Code: `src/lib/game/clipNoiseRows.ts` (the rows),
`src/lib/game/clipNoises.ts` (the arms), the `clipNoise` and `dusted` events,
`src/renderer/src/audio/clipNoiseSounds.ts` (the index's file). Specs:
`unit/clipNoises.spec.ts`, `unit/clipNoiseSounds.spec.ts`, the bare steps in
`unit/footsteps.spec.ts`, and every index against the installed bank in
`e2e/002/audio.spec.ts`.

## How each noise is placed and rolled

- `[exe]` **Each arm asks the puff emitter 0x4754F0 where its sound plays.**
  The snout with the cold-mood breath: on a cold, night, ominous or sunrise
  map, for a pig not hidden, a grey puff (effect 0x10) at the snout and the
  sound there; otherwise no puff and the sound at the body's own point
  (0x4755C9..0x4755E8). The first ear: a grey puff whatever the map. A hand
  (bone 5 + (0, 0, 100), bone 8 + (0, 0, −100), 0x475669): a dust puff, effect
  0x26, at each hand the arm names. The ground under the body
  (`Map::SampleHeight` 0x4A5140) and the sniff's body point take no emitter.
- `[exe]` **Every sound is 2D, placed once at that point**: `Sound::Play` with
  arguments 4..8 nought (`anim/sound-placement.md`), so it does not follow the
  pig.
- `[exe]` **Every chance, volume, pitch and pick is a draw of the exe's one
  `rand`, the LCG 0x4AE3E0**, in the arm's order: its gate, the pitch, the
  volume, then the pick between two sounds. The remake draws them from the
  battle's own seeded stream, the one every other `rand` of the battle comes
  from; event 36 writes the fatigue as well, so none of it is presentation's.

- `[exe]` **A clip's rows fire again every pass, but under the flinch on its
  first pass only.** The row index goes back to the first row where a clip is
  put on and at the wraps that call 0x4735C0, the ordinary stand's among them
  (0x46F4E5); the flinch's three cursors wrap without it (0x46F0D9..0x46F0F2,
  0x46F15C..0x46F175, 0x46F1F1..0x46F20A; `anim/standing-arm.md` § The flinch).
  So a pig held by the flinch in a clip that loops makes its noises, its puffs,
  its grunt with the fatigue and its steps once, and again when a clip is put on
  or, the acting pig gone, from the ordinary stand's next wrap. One rule for
  every family of rows: `keepRows` of `src/lib/game/anim.ts`, read by
  `src/lib/game/keyFrames.ts`; `unit/flinch.spec.ts`, `unit/keyFrames.spec.ts`.
- `[exe]` **A pig inside a building or a vehicle makes none of them outside an
  attack.** Its arm of the update leaves before the clip's cursor is moved
  (0x46E12E), and a row fires only as the cursor moves: no noise, pant, grunt,
  step, breath or dust, and nothing drawn from the battle's stream. One hanging
  from a flying airship is the same. In an attack the clip runs and its rows fire
  (0x46E127, 0x46E266; `objects/inside-update.md`); a door's clip counts as one
  ([animation.md](animation.md) has the code). Out again, it stands about as any
  pig. A winner inside draws its celebration with the others, and that stands
  still too: not a hiss, a grunt, a step or a puff on any lap.
  `unit/insideClip.spec.ts`, `unit/insideWinner.spec.ts`.

## What is heard

- `[exe]` **A hurt pig groans now and then**: `P_MOAN` at 25..32, pitch
  100..103, one chance in eight a row (`rand & 7`, 0x473B19), on the wounded
  runs 1 (two a stride) and 2 (one), VERY WOUNDED 29 (two a pass) and LOOKING
  GORMLESS 32 (three a pass). Event 20's "always" (the brush-offs and deaths,
  0x473AB4..0x473ACC) never happens: none of those clips carries it.
- `[exe]` **A pig hit empty-handed brushes itself down**: `P_BRUSH` at 100,
  95..110, at one hand then the other, a dust puff at each (34, 36); the
  third ends with `P_MUTTER` half the time, the coin before the snout's puff
  (0x47402A). The second (35) is two `P_MOAN` at 30/100, every time, and three
  `P_ITCH` at 100 at the first hand.
- `[exe]` **The sneeze (37)** is four `P_SNIFF` at the body, 20..35 and
  90..121, and in the middle `P_SNORT1` or `P_SNORT2` by a third draw.
- `[exe]` **A cowering pig (33)** has three chances a pass: after the snout's
  puff a coin, then `rand & 7`: 0 `P_COWER2`, 1 `P_COWER3`, else `P_COWER1`.
- `[exe]` **STANDING 2 (28)** snorts every pass: event 16 at frame 15 of its 41
  (`anim/key-events.js 28`), `P_SNORT2` at 40..55, 90..121, from the snout
  (0x473999, 0x473DEB..0x473E49, `anim/moment-sounds.md` § Going in and coming
  out). `snort` in `src/lib/game/clipNoises.ts`. The doorway's clip 7 carries it
  too ([doors.md](doors.md)), and the two draws below.
- `[exe]` **A pig snorts as it draws most of its guns**: event 16 again, at frame
  10 of the 15 of clip 13 (7, 8, 11, 12, 13, 17, 18, 62, 64: the rifles, the
  shotguns, the dart guns) and at frame 9 of the 15 of clip 14 (3, 5, 9, 10, 14,
  45, 46: the bayonet, the cattle prod, the machine guns, the flame throwers),
  with the breath on a cold map and no fatigue (`anim/key-events.js`,
  `anim/draw-clips.py`). The 6 PISTOL draws on clip 12, which has no snort.
  `[gap]` The exe plays the clip backward as the weapon is put away and snorts
  then as well; no clip is played for that here, #1009 ([heave.md](heave.md)).
- `[exe]` **LOOKING AROUND (31)** mutters half the time.
- `[exe]` **On a cold map every snout noise breathes a grey puff, whether or
  not it plays** (the emitter comes before the gate). The cold idle 75 shivers
  twice (`P_BRRR` at 30, 98..105), rubs its trotters (`P_HAND1` at 100 at the
  first hand, a dust puff) and mutters half the time; the hot idle 76 pants
  once (`P_PANT` at 30/100) and fans, `P_FLAP1` at 20, 99..102, at the second
  hand.
- `[exe]` **So on a cold map every pass of STANDING 1 (27) breathes a puff**, at
  its event 26, frame 32.8 of 36. A pig with a weapon drawn stands too, while
  none of its actions is under way (0x46F249), and the weapon says in what
  (`anim/standing-arm.md` § The stand): one that aims, a grenade among them,
  loops 27, a puff every second and a half (0x472139); one that is only held, the
  knife or the TNT, loops it but can cower (0x4721CE); one with nothing in the
  hand, the trotters or an air strike, leaves the pig the idles of an unarmed
  one, 27 most often among them (0x4721D9). A check that looks for another grey
  puff there waits for this one to go (`e2e/002/hurt-smoke.spec.ts`, which
  throws in the gap between two).
- `[exe]` **The itch (56)**, the one-in-45 pick and the computer's thinking
  pig empty-handed, is five `P_ITCH` at the first hand and two `P_BRUSH` at the
  second, a dust puff each.
- `[exe]` **A tired pig sighs**: event 26 plays `P_BREAT1` at
  `min((fatigue − 200) / 2, 40)`, 95..110, only past fatigue 201 (0x473D67,
  tested after the snout's puff), on the run 0, the backward walk 3, the draws
  16 and 18, the stands 27 and 30, the deaths 57, 58, 59, the drowning 74 and
  the cold idle 75.
- `[exe]` **Scrambling at a wall (11)** scrapes `FT_SAND` at 60, 120..135, at
  each hand in turn, a dust puff each, and each beside a bare footstep: ids 11
  and 12, `Pig::Footstep(1 or 2, 45, 0, 1)` (0x47381F, 0x473842), the ground's
  sound with no `FT_SAND` under it (0x4753C5, `anim/audio-events.md` § The
  mix). Clip 55 and clip 28 carry bare steps too.
- `[exe]` **In the air**: FLYING 38 flaps (`P_FLAP1` at 20 at the second hand)
  once a pass of its eight frames; BOUNCING ON B-HIND 39 thuds, `I_PICKUP` at
  50, 95..126, on the ground under it, once a pass of its twenty. A human pig
  opening its turn (55) flaps twice, at frames 14 and 29 of 45. Every flap puts
  a grey dust puff at that hand, whatever the map (0x4749E5).
- `[exe]` **Death**: 57 and 59 end with `I_PICKUP` at 50 on the ground and
  `P_BREAT1` at 40..55, 90..121, from the snout (event 66); the deaths sigh
  only when tired; no death clip groans.
- `[exe]` **HEALING HANDS (78)** claps once, `P_CLAP` at 100 (50 for any clip
  but 0x4E, 0x474B86), at the first hand.
- `[exe]` **The winners**: of the thirteen clips `React(5)` picks from
  (`rand() % 13 + 0x29`, 0x472466), only the CELEBRATIONS 41..43 carry a noise:
  `P_WHOHO` or `P_WHOOPE` at 20..35, 95..110, from the snout, then fatigue + 8
  (0x474243). In END OF GAME one pass in four (`rand & 3`, 0x4741E5), the draw
  before the emitter; while the dying pig is watched (mode 15) never; else every
  time. The first also hisses `L_FLAME` at 20..35, 115..146, from its first
  ear, with a grey puff there.
- `[exe]` **Never from a clip**: no counted row carries events 27, 28, 33, 34,
  38..42, 51, 54, 55, 57, 58 or 73, and clips 80 and 82 carry one row each at
  phase 0, which the clip setter counts as none (0x440EED..0x440EF6). So the
  canopy hangs in silence and clip 80 never flaps.
- `[exe]` **The ground thud raises the landing's ring of dust** (events 44 and
  66): after `I_PICKUP`, effect 0x1E on the ground under the body (0x47457A,
  0x474E45), made by the same spawner 0x487620 with the same id and arguments
  as `Pig::Land`'s plain landing (0x470AE9, `parachute/object-landing.md`;
  the ring itself is [movement.md](movement.md)'s, effect 0x1E, row 5). So the
  bounce of clip 39 puffs every twenty frames and deaths 57 and 59 once.
- `[exe]` **The winners' clips** (`turns/winners-celebration.md`): as the battle
  ends every pig of the winning sides empties its hands and draws one of the
  thirteen, all in one step, and loops it (0x496790, 0x4976A0,
  0x472430..0x472486). The winners are the sides on the top score in the score
  game, a tie's all, and the sides still in otherwise: the computer's after a
  loss, nobody's with nobody left. Not all of them go on: the flinch runs in END OF GAME
  too (0x471DD7), so a winner within 0x400 of the acting pig, on its side, turns
  to it, plays clip 0x36 once and stands about (0x46F083..0x46F11E); one that is
  sick or hidden goes on (0x471DB9..0x471DCB), and so does each beside a pig in a
  vehicle other than AMLAUNCH and CARRY (0x46F061..0x46F07D). The acting
  pig is by then the next side's still in, on the pig that last played for it
  (0x4965D0), and the last to play in the score game. In
  `lib/game/battle/celebration.ts` and `dressEnding` of
  `lib/game/battle/dress.ts`; `unit/winnersCelebration.spec.ts`.
