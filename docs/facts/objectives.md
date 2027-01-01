# What a finished object does — its command's action

A map record may carry one command, built at load from fields 14, 15, 16, 25
and 27 (0x4A7130), and it runs when the object is FINISHED: broken, collected,
destroyed, killed (`Object::RunScript`, 0x4AA170). The chain that PLACES what
waits on a signal — CAMP's dummies, bridge and crates, opcodes 20..23 — is
`lib/game/script.ts`; this file is the arms that MAKE something, the one
that takes medals back, and the three that run on ARRIVAL rather than when the
object is finished.

- **Opcodes 1 and 13 make a crate at the command's own tile.** The opcode goes
  through the byte table at 0x4AA814: 1 to 0x4AA1BD, 13 to the head 13..18
  share (0x4AA369) and then 0x4AA4C8. Field 15's high byte 0xFF makes CRATE2,
  the health crate, holding field 16's low byte as its points; any other value
  makes CRATE1 with that byte as its contents and field 16 as the count —
  models 0x15 and 0x14, rows 21 and 20 of the name table. The value is a crate
  byte, read through 0x4D9DC8 like a placed crate's (0x4A627E). It goes to
  `tile << 9 − 0x3F00` on each axis, the tile being `(field + 0x4000) >> 9` of
  fields 25 and 27, at the ground's height there (`Map::SampleHeight`,
  0x4AA219). `lib/game/scriptDrop.ts`, `unit/scriptDrop.spec.ts`.
  `script/notes.md`, `skills/crate-makers.md`. `[exe]`

- **Opcode 13 waits for its group; opcode 1 does not.** The head of 13..18 walks
  the live commands and does nothing while another object's waits on the same
  label (0x4AA369..0x4AA393). MASHED's five bridge pieces all wait on 30, so the
  crate comes when the LAST of them goes. `lib/game/script.ts`,
  `e2e/002/objective-drop.spec.ts`. `[exe]`

- **A record of field 14 = 19 gets a command on the training ground only.**
  The loader's crate arm builds one only while the training flag is up
  (0x4A62B2) and field 15's low byte, the label, is not 0 (0x4A62BB): opcode
  21 on that label (0x4A62C2). The pickup arm hides such a pickup on the same
  terms (0x4A5C2A..0x4A5C49). Off the training ground nothing hides it and it
  holds no command, so it is no partner to the head of 13..18 either.
  `script/notes.md` § The crate arm. `lib/game/script.ts` (`commandOf`,
  `startsAbsent`), `unit/crateCommand.spec.ts`, `e2e/002/script.spec.ts`.
  `[exe]`
  - Over the 61 shipped POGs, nine records have field 14 = 19 and a wait
    label: CAMP's eight crates and BHILL's BIG_GUN #18, waiting on 3. So
    BHILL's second gun stands from the first frame. And RUMBLE's HV_ME, opcode
    13 on label 0, waits only for SN_ME's command, not for the four health
    crates beside it. `[measured]` for #394, a throwaway script over the
    repo's `pog.ts` reader.

- **The sergeant remarks on it**: section 4, file 05 (a supply drop), after
  CRATE1; section 5, file 06 (medical supplies), after CRATE2 — one tail for
  both opcodes (0x4AA5EB), its line rolled from 1..8 (`0x43B850(n, 1, 8, 100,
  0)`, 0x43B8EE). `[exe]`

- **One voice: not while he is still talking.** Every arm that speaks skips
  its speech call, roll and all, while a line of his is still playing
  (`0x43BB10() == 3`): opcode 1 at 0x4AA2CE, 13 at 0x4AA5DB, the medal's at
  0x4AA4A5 and the take-back at 0x4AA3D8 (`script/notes.md`), the
  arrival's at 0x4A7C82 (`script/move-to-objective.md`). What is made or
  taken is made or taken all the same. `lib/game/scenery.ts` (`make`,
  `takeBack`), on the scene's poll `sargeSpeaking`; `unit/scriptDrop.spec.ts`,
  `unit/medalTally.spec.ts`. With SPEECH off it is the same
  ([speech-off.md](speech-off.md)). `[exe]`

- **So two crates made in one step have one line between them**: the first
  line is up as its builder returns (0x43BCC5, 0x43BAEF). The poll comes once a
  frame, so for the rest of the frame the engine goes by its own asking
  (`lib/game/battle/sargeVoice.ts`), alike on every machine.
  `unit/sargeOneVoice.spec.ts`; on BOOM, whose two nearest walls one burst
  breaks, `e2e/002/two-crates-one-line.spec.ts`. `[exe]`

- **A made crate or medal waits, hidden, for the beat after the blow.** The
  six makers of opcodes 1, 2, 13 and 14 build it with the "just placed" byte
  (the pickup constructor's seventh argument, 0x46422D), so it is put 0xA00
  over its place, out of the physics and not drawn (0x46450D..0x464559). The
  maker calls the settle beat, the wait after the blow (0x495420 at 0x4AA2BB,
  0x4AA495, 0x4AA5CB), and once everything has been quiet for that wait's
  frames, one in the turn being played and fifteen after a shot that ends it
  ([turns.md](turns.md)), its CRATE TURN switches it on
  (0x4952DD → 0x4661A0 → 0x466010): drawn, under a new canopy, with the plane drone BG_PLANE at volume 70
  (0x46606B), coming down from 2560 over its spot while the wait holds; the
  pass that marks a death comes after. `turns/crate-turn-camera.md`,
  `turns/aftermath.md`, `objects/vehicle-touch.md` § What brings it back.
  `lib/game/crateTurn.ts`, `lib/game/battle/aftermathBeat.ts`;
  `unit/crateTurn.spec.ts`, `unit/scriptDrop.spec.ts`,
  `e2e/002/objective-drop.spec.ts`. `[exe]`

- **The camera follows it down — unless the follow camera has the view.**
  The crate turn hands the first crate to the camera in the ordinary chase
  (0x4661C9, 0x4661D8): in every camera mode but 2 it is the subject
  (0x49EC7E) from the step that switches it on, so no picture has the crate in
  the air and the camera still on the blow, and the descent is watched. The look
  goes there at once: a new subject writes its own place into the look point
  (0x49ECEA..0x49ED58, 0x49FD12..0x49FD86), and only from there does the look ease
  after it as it comes down (0x4A0A70; `renderer/src/three/battle/drawn.ts`,
  `watchedSpot`, `unit/watchedSpot.spec.ts`). Camera
  mode 2, the follow camera, refuses anything but a pig
  (0x49EC2B..0x49EC3F); with nothing for its subject the view stops dead where
  it stands until the wait's way out (0x4A0EEB..0x4A0EF0), and with a pig the
  chase goes behind that pig ([camera.md](camera.md) § A crate switched on in the
  wait). `turns/crate-turn-camera.md`.
  `lib/game/crateTurn.ts` (`crateTurnTakesCamera`),
  `lib/game/blastCamera.ts` (`freeze`); `unit/crateTurn.spec.ts`. `[exe]`

- **A made crate is a record like a placed one.** The remake gives it the type
  and box every shipped CRATE1 (type 67, box counts 4, 3, 3) or CRATE2 (type 68,
  4, 2, 2) carries — 411 and 129 records, no exception — and stands its box on
  the ground, the way the maps author theirs (`objects/placement.md`). The exe
  takes its body off the model. `[measured]`, `e2e/002/objective-drop.spec.ts`
  counts them.

- **Which shipped records carry it** (fields 14 = 1 or 13, over the 61 POGs):
  opcode 13 on MASHED's bridge (38 SUPER TNT), TRENCH's two TENT_S, BHILL's
  BIG_GUN, RUMBLE's HV_ME marker and GENMUD's five (a medical crate of 25);
  opcode 1 on ARTGUN's four dummies, BOOM's ten walls, FINAL's four SW2ARM,
  FJORDS's five PILLBOX, LIBERATE's M1S_WD01 and HV_ME, RUMBLE's SN_ME and
  SUPLINE's five CO_ME. `[measured]`, `e2e/002/objective-drop.spec.ts`
  asserts the list.

- **Every carrier runs its command when it is finished**: a breakable broken
  (0x48D972), a building destroyed (0x43F68A) and a vehicle destroyed
  (0x49A1BA) on the break's step (`lib/game/battle/listeners.ts`, `broke` and
  `wrecked`; [buildings.md](buildings.md), [vehicles/wreck.md](vehicles/wreck.md)), and a
  PIG dying: the death dispatcher's shared tail, every kind it builds a corpse
  for (land, water, swamp, the gib; not the departed network side's kind 4),
  turns the camera on the dying pig (0x468AA8) and then runs the command its
  marker hung on it (0x468AE5; 0x4A62A7) — after the corpse's bang, in the
  same frame. So RUMBLE's HV_ME and SN_ME, LIBERATE's HV_ME and SUPLINE's five
  CO_ME drop their crate when their pig dies, held for the crate turn like
  any made crate, and KEEP's, SNAKE's and TESTER's markers their medal.
  `damage/remains.md` § The end, `script/notes.md` § Who runs it.
  `lib/game/corpses.ts` (`runScript`), `lib/game/engine.ts`;
  `unit/deadPigCommand.spec.ts`, `e2e/002/objective-dead-pig.spec.ts`. `[exe]`

- **Opcodes 2 and 14 make a MEDAL at the command's own tile**: model 0x17,
  row 23 of the name table, PROPOINT (0x4AA357, 0x4AA46E) — the promotion
  point a map places — at the crate's spot and height. 2 goes straight to its
  arm (0x4AA2E0); 14 goes behind the head of 13..18 first, so a group makes its
  medal when its last member goes (0x4AA3FB). The sergeant says section 6,
  file 07 (0x4AA4BC), a line rolled from 1..8. `lib/game/scriptDrop.ts`,
  `unit/medalTally.spec.ts`. `script/notes.md`, `skills/crate-makers.md`.
  `[exe]`

- **A made medal is a record like a placed one**: object type 395 with box
  counts (3, 6, 3), as all 11 shipped PROPOINT records are, and its art out of
  the map's own archive — all 61 ship `PROPOINT` (`lib/game/ammo.ts`,
  `SPAWNED_MODELS`). `[measured]`, `e2e/002/objective-medal.spec.ts`.

- **Opcodes 4 and 16 take medals BACK**: field 15's high byte, raw, off the
  tally of the pig whose turn it is (`[[game+0x4FC]+0x10]`, 0x4AA3B0..0x4AA3C6),
  whatever broke the object; 16 waits for its group first (0x4AA3A7). Nothing
  is made and no beat is called; the sergeant says section 7, file 08
  (0x4AA3F1) — "I told you not to blow that up". The tally may go below
  nought. `lib/game/medalTally.ts`, `unit/medalTally.spec.ts`. `[exe]`

- **The tally is the pig's own**, `Pig.medals`, the exe's word at
  `[pig+0x1DE]`: nought when the pig steps in (0x466BE5), one up for every
  PROPOINT it walks into, placed or made (`Pig::GiveSkill`'s kind 3,
  0x4659D2). `[exe]`

- **The tally reaches the debrief.** The battle writes every pig's tally into
  its roster slot (`+0x22`, 0x497A0B), and the debrief adds the five slots as
  signed words (`movsx`, 0x48488B): that sum lights the SPECIAL BONUS row
  (0x484CEB) and goes into the award (0x484EFF). So a medal taken back is a
  token less on the row and a point less in the award, and a pig's tally
  below nought takes from the others'. `debrief/notes.md`. The remake sums
  side 0's pigs' `medals` as the battle is put away (`squadTally`,
  `lib/game/medalTally.ts`; `ui/battle/open.ts`, `leave`) and pays it through
  `specialsWon` (`lib/game/save.ts`); `unit/specialBonus.spec.ts`. `[exe]`

- **A computer pig's PROPOINT is not the player's.** Whichever side's pig walks
  into it, it is taken, the pig whoops and its own tally goes up (0x4659D2,
  0x4659DB); but the tally goes into that pig's own slot (0x497A0B), and the
  debrief's sum walks team 0's five slots alone (0x48486F..0x484897). So the
  medal is off the map and paid to nobody. The sum asks no slot whether it is
  empty, so a pig of the player's that died after taking one still counts.
  `debrief/notes.md`, `debrief/edit-squad.md`. `squadTally` in
  `lib/game/medalTally.ts`, `unit/specialBonus.spec.ts`. `[exe]`

- **BAY's sum starts at one**, and every other map's at nought: the debrief
  seeds it by the map id alone (0x484846, `debrief/notes.md` § The award), so
  nothing that happened in the battle is asked. The free medal lights the
  token of BAY's SPECIAL BONUS row and pays a point. Only a win pays it, as
  the five slots are added and the award is paid on a win alone. It is not BAY's
  only medal: its own PROPOINT is taken like every other one, though its field 14
  is 0 ([rolled-crates.md](rolled-crates.md)), but it comes down on the 255th
  handover alone ([counted-crates.md](counted-crates.md)). Its roof takes a
  medal back (below), so blown up on a turn of the player's it leaves the sum
  one lower: at nought with no point taken, no token and no point. `freeBonus` in `lib/game/missions.ts`,
  `specialsWon` in `lib/game/save.ts`; `unit/debrief.spec.ts`,
  `unit/specialBonus.spec.ts`, `e2e/001/debrief-token.spec.ts`. `[exe]`

- **Which shipped records carry it** (fields 14 = 2, 4, 14 or 16, over the 61
  POGs, every one with value 1): opcode 2 on KEEP's two BIG_GUN and LE_ME
  marker, MEDIX's two BIG_GUN, SNAKE's HV_ME, SUPLINE's three BOG and TESTER's
  four LE_ME; opcode 14 on BRIDGE's four M_TENT1, OASIS's three TANK and
  SNAKE's two CARRY; opcode 4 on BAY's roof, W1R06PPP — blow it up and
  the acting pig loses a medal. No record carries 16. `[measured]`,
  `e2e/002/objective-medal.spec.ts` asserts the list.

- **Opcodes 7, 8 and 9 run when the object ARRIVES, not when it is
  finished** — "move to objective", the exe's own debug line (0x4DB19C).
  `Object::RunScript` does nothing for them; the re-file 0x4A7730 runs them on
  the frame the object's body enters another tile (0x4A8A4E..0x4A8AD8), when
  that tile is the command's (0x4A77E8, 0x4A781D), the bottom of its box is
  less than 32 over the ground there (0x4A78B4) and, a pig, it is the pig
  whose turn it is (0x4A78BC..0x4A78D9). A failed gate keeps the command; a
  pig already standing on the tile has to step off and back on.
  `lib/game/moveObjective.ts`, `lib/game/battle/objectives.ts`,
  `unit/moveObjective.spec.ts`. `script/move-to-objective.md`. `[exe]`

- **7 is the drop point's crate, 8 its medal, 9 nothing**, made at the pig's
  OWN spot and the ground's height there, not the tile's centre: 7 makes
  CRATE2 holding `[cmd+4]` when field 15's high byte is 0xFF, else CRATE1
  holding that byte (a crate byte, through 0x4D9DC8) × `[cmd+4]` (0x4A7B6D,
  0x4A7C55), and the sergeant says file 06 after the health crate or **file
  09**, "here are some toys", after the other (0x4A7C95..0x4A7CA5); 8 makes a
  PROPOINT (0x4A7A0D) and he says **file 10**, the medal "for doing it in
  time" (0x4A7A53) — the arm reads no clock. Every arm spends the command
  (0x4A7CD3). The arm 10 would take (0x4A7909) is behind the gate's 7..9 and
  never runs. `[exe]`

- **Each pig carries its own.** The loader hangs a marker's command on the pig
  it builds (0x4A62A7), so every pig of the squad that reaches the point on its
  own turn gets its own crate or medal; the remake keeps the marker's record id
  on the pig (`Game.recordOf`). `[exe]`

- **Which shipped records carry it** (fields 14 = 7..10, over the 61 POGs),
  every one a spawn marker of the player's own side: opcode 7 on BAY's five
  GR_ME (value 14 × 5), DEVI's four HV_ME and SN_ME (28 × 1), EMPLACE's five
  GR_ME (20 × 3), MEDIX's five (67 × 1) and OASIS's five (31 × 1); opcode 8 on
  FOOT's five GR_ME. None carries 9 or 10. Each map's markers share one tile.
  `[measured]`, `e2e/002/objective-arrival.spec.ts` asserts the list.

- **Walking onto a PROPOINT says nothing**: `Pig::GiveSkill`'s kind 3 is the
  count and the whoop (0x4659D2, `anim/moment-sounds.md`). The sergeant's
  medal lines are files 07 and 10, both said by the arm that MAKES the medal.
  `[exe]`

- **The drop point's crate or medal waits fifty frames of its own.** The
  arrival's makers hand the pickup constructor a count of 0x32 for
  `[pickup+0x8D]` (0x4A7A0D, 0x4A7B6D, 0x4A7C55) and 0 for the "just placed"
  byte, so the crate turn never takes it; the count alone holds it back, put
  0xA00 over its spot, out of the physics and not drawn (0x4644A9,
  0x46450D..0x464559). Its own update counts it down in every mode, raising
  `[0x537FC0]` on each frame, the flag every wait holds on (0x464B85..0x464B94);
  on the 50th it switches itself on with 0x466010 (0x464BA4) — drawn, under a
  new canopy, the plane's drone — and comes down from there onto its spot.
  `weapons/fire/empty-hand-camera.md` (the row for 0x464BBD),
  `script/move-to-objective.md`. `lib/game/crateCountdown.ts`,
  `lib/game/scenery.ts`; `unit/arrivalDrop.spec.ts`,
  `e2e/002/objective-arrival.spec.ts`. `[exe]`
- **The arrival holds the turn in mode 13 until it is down.** Each arm calls
  the settle beat 0x495420 once the pickup is made (0x4A7A2E, 0x4A7C72): from
  the turn being played it puts the game in mode 13 with `[game+0x518]` down,
  where the pad does nothing; the wait holds on the count and the descent, then
  asks one quiet frame and hands the same pig back in normal mode, the camera
  on it (0x495288 → 0x494570 → 0x494729). In a wait or a shot's sequence that
  already stands it opens nothing (0x495426..0x49545B); in a door's clip it opens as the clip ends
  (0x49542B, 0x494641). The clock hold the arms
  raise (0x4A7A5F, 0x4A7CB1; [turns.md](turns.md)) lasts until the crate lands.
  `lib/game/battle/settleBeat.ts`; `unit/arrivalDrop.spec.ts`. `[exe]`
- **…and the pig whistles**: `Pig::React(14)` on the pig whose turn it is
  (0x4A7CCE), clip 0x50 for three passes and P_WHISTL at 90, its pitch 100 +
  (rand & 15) (0x472746..0x47277D, `anim/idle.md`). `lib/game/turnReact.ts`
  (`ARRIVAL_WHISTLE`), `lib/game/battle/objectives.ts`;
  `unit/arrivalDrop.spec.ts`. `[exe]`
- `[gap]` **The camera does not go to the drop point's crate yet.** On the
  frame its count reaches 0 the exe points the camera at it in the chase
  (0x464BB0..0x464BBD), refused while the follow camera stands; the remake's
  view stays on the pig (senyaak/pigs-of-worldwar#1185).
- `[exe]` **The drop point's crate comes down on the pig's own spot, and the pig
  has it at the touch**, over its head and before it is handed back
  (`movement/pairing.md`, 0x466690; [thrown-crate.md](thrown-crate.md) § Who takes
  it).

- `[gap]` **A dead pig's crate made outside any wait waits for the next.**
  The maker's settle beat puts the game in mode 13 from any mode under 11
  (0x495420, `turns/crate-turn-camera.md`); the remake has no wait without a
  spot for the camera, so a death no blow and no dying clip opened one for —
  the map's bound on a walk, a crush under a driven vehicle, a drowning out of
  the pig's own turn — leaves its pig's crate held until the next wait's crate
  turn (senyaak/pigs-of-worldwar#1140).

- `[exe]` **Whether a made crate is watched after a shot** follows from where the
  shot left the camera (`turns/crate-turn-camera.md`,
  `weapons/blast-marker-by-kind.md`): not after one that ends in mode 2, a sunk
  round and a MINE SHELL whose watched mine was refused among them; watched after
  a ridden round that ended on land, after a planted watched mine and after a hit
  that cut to its pig. `unit/hitCamera.spec.ts`; which shots are which,
  [weapons/shot-camera.md](weapons/shot-camera.md).
