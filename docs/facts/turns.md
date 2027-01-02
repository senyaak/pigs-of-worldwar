# Turn order, and who takes the field

- **A side's FIRST turn falls on its SECOND pig.** The team is a linked list
  in POG-marker order and the turn is a round-robin over it, dead-skipped
  (`Team::NextPig`, 0x499370) — but `NextPig` with an EMPTY cursor takes the
  first living pig and returns the one AFTER it, and only the side that opens
  the game has its cursor seeded (`StartGame`, 0x496918). So the player goes
  slot 0, 1, 2… and every other side goes 1, 2, 3, …, 0. `lib/game/game.ts`,
  `NO_CURSOR`. `[exe]`

- **What a turn brings its pig comes when START OF TURN is over.** The per-turn
  pass (0x4703A0) pays a tent's healing, thaws, takes the poison's ten and
  drops the disguise, in that order. An ordinary turn runs it the frame after
  its card has gone, whichever way it went (0x48FD3E..0x48FD5D, 0x48FE8C), and
  before the turn's clock starts: so the card, the opening line and the
  strength strip have the pig as its last turn left it, still disguised. A pig
  that dies of it has its turn ended in the same frame (0x48FEA1..0x48FEA9).
  A lost turn runs it at the handover (0x48F91F, 0x48F946), SELECT PIG at the
  pick (0x491524, 0x4927FD), and the battle's first turn has none (0x4703A8).
  `turns/top-of-turn-pass.md`; `lib/game/battle/turnPass.ts`;
  `unit/turnPass.spec.ts`, `e2e/002/turn-pass.spec.ts`. `[exe]`

- **Under SELECT PIG a side picks which pig plays.** The custom game's option
  is `[game+0x321]`: zeroed by the game record's constructor (0x48F050) and
  copied from FIELD CONDITIONS' row byte `[0x52077E]` (OFF from the program's
  start, 0x41AAC1) only for a game of more than one side (0x430862,
  0x43093A..0x430943). With it set, the handover keeps the side's last pig and
  moves the cursor only off one that is dead or cannot act
  (0x48F870..0x48F8BB, 0x499400); a side never seated gets its head, the first
  pig of its list (0x49662A..0x49664F, 0x498FA0); no missed-turn test is made
  (0x48F86E), but a side nobody of which can act still loses the turn
  (0x48F830). Once the turn's card is over the turn goes to PIG SELECTION,
  mode 5, instead of NORMAL (0x48FE4B..0x48FE61; the first turn's too,
  0x490D05..0x490D0F), and the per-turn pass waits for the pick. In it ANGLE
  DOWN and ANGLE UP step the cursor back and on over the side's standing pigs
  (0x492660, `Team::PrevPig` 0x499300, `Team::NextPig` 0x499370); a walk key
  held, the stick past 64, or a fresh FIRE takes the cursor's pig
  (0x492741..0x49276E); AIM held is the camera's alone (0x492684). The pad
  is read once a frame, so every press moves the cursor or takes the pig
  once; the remake's input passes come once a drawn frame, more often than
  its steps, so the fresh bits of passes no step has read are kept together
  until one does (`offerSelection`, as FIRE's press in `lib/game/attack.ts`;
  spec `unit/selectPigTurn.spec.ts`). Left
  alone, the pig is taken once the turn has run past 998 hundredths
  (0x4913F3), since the turn clock runs in mode 5; a cursor on a pig that
  cannot act moves on every two seconds (0x49145B). The pick moves off a pig
  that cannot act (0x49277D), goes to NORMAL (0x4927B8), says the turn's line
  (`React(7)`, 0x4927EF) and runs the per-turn pass (0x4927FD). A computer
  side answers FIRE in mode 5 (0x441640..0x441650), so it takes at once the pig
  its cursor is on. `turns/notes.md` § The cursor; `lib/game/selectPig.ts`,
  `lib/game/selectPigOption.ts`, `lib/game/battle/selection.ts`. `[exe]`
  - `[exe]` **The row is FIELD CONDITIONS' SELECT PIG** (fetext 302, values
    306 OFF / 307 ON; [field-conditions.md](field-conditions.md)).
  - `[gap]` **The countdown text** mode 5 writes each pass, "Select a Pig. %d
    seconds remaining" (0x4D8C48, into 0x537E08), is not drawn: where that
    buffer reaches the screen is not read (`turns/start-waits.md`;
    senyaak/pigs-disasm#960).

- **On the training ground the floor costs the turn.** A pig cannot die on
  CAMP: whatever would take it under one point leaves it on one, and if it is
  the pig being played its turn ends, whatever hurt it — a blow, a fall, the
  water or the poison. Landing on exactly one point is an ordinary hit, and
  another pig reaching the floor costs the acting pig nothing.
  `damage/training-floor.md`, 0x467c76; `lib/game/health.ts`, `hurtPig`. `[exe]`

- **A battle ends only where a turn would have been handed on**, and one whose
  last pigs on every side go at once ends there too: lost in a game of one
  player, won by nobody in a game of more. The turn's end plays out first,
  whether they died in it or at the hit. The training ground carries on while
  a dummy stands, so if its one pig is crushed the side misses turn after
  turn (`turns/lost-turn-corpse.md` § The lost turn, 0x499131..0x49915E,
  0x48F95B; `unit/deathAtTurnEnd.spec.ts`). Two sides still in is never the
  end, whoever plays them: in a MULTI-PLAYER battle of three or four sides,
  side 0 wiped out while two others stand goes on (0x49675F..0x49676E,
  0x496785; `outcomeOf`, `unit/multiPlayerFielding.spec.ts`).
  `turns/notes.md` § THE GAME ENDS AT THE HANDOVER (0x48F490, 0x4966A0),
  `turns/game-over-counters.md` (0x496750..0x49675E);
  `lib/game/endOfGame.ts`, `lib/game/battle/handover.ts`;
  `unit/endMusic.spec.ts`. `[exe]`

- **A blow on the pig being played ends its turn.** A bullet, a blade or a
  blast that lands on the acting pig hands the turn on once the world is quiet,
  on any number of points and whatever health it is left on; a blow on any other pig
  leaves the turn running. The water, a fall and the poison are not blows.
  `turns/notes.md` (0x467C56..0x467C6B → 0x494430), `damage/dying-body.md`
  § No blow kills on the spot (the bullet 0x478835 / 0x4788AC, the blade
  0x47861E); `lib/game/battle/listeners.ts`, `damaged`;
  `e2e/002/hit-ends-turn.spec.ts`, `e2e/002/mines.spec.ts`. `[exe]`

- **The turn's end looks at each pig it left badly hurt.** Once everything has
  stopped, the game goes over the pigs, side by side and each side's in order:
  every pig hurt since the last look, by a blow, the poison or the water's bite
  alike (0x467B53, 0x4700FF), sneezes or brushes itself off, and the
  walk stops on the first pig that is either dying — one a blow brought to
  nothing dies there — or was hurt and is now under twenty points, whichever
  comes first in that order. The camera stays on it for 2.98 s, or from
  1.49 s on until any key; on the computer's turn 1.49 s. A dying pig is
  watched for that and until its body is gone, whichever is later
  ([remains.md](remains.md)), and a key from 1.49 s on counts only once the
  body is gone: then the game waits for the field to come to rest, fifteen
  quiet frames, before it looks again. Then the game goes on from that pig to
  the next one dying or hurt under twenty, and only when none is left to the
  sergeant's remark or the next turn. A pig hurt but left on twenty or more,
  or under twenty but not hurt this turn, gets no look.
  `turns/sarge-multiplayer.md` and `turns/lost-turn-corpse.md` (the walk
  0x4976E0, its stop 0x49771A..0x497739), `turns/mode-machine.md` § Modes 15
  and 16 (mode 15, 0x4977FC, its arm 0x491908..0x4919BA, then mode 14,
  0x4919B0, 0x495340; mode 16, 0x497868, its arm 0x4919DD..0x491A6C),
  `frontend/battle-input-bits.md` § The readers that take any key;
  `lib/game/reaction.ts` `settle`, `lib/game/hurtWatch.ts`,
  `lib/game/battle/hurtWatch.ts`; `unit/reaction.spec.ts`,
  `unit/waterHurt.spec.ts`,
  `unit/hurtWatch.spec.ts`, `unit/deathAtTurnEnd.spec.ts`,
  `e2e/002/hurt-visit.spec.ts`, `e2e/002/death-at-turn-end.spec.ts`. Where
  the camera stands is [camera.md](camera.md). `[exe]`
- `[gap]` **What is not built of that look** (#1438). Mode 16 also waits for the hurt
  pig's own line to end before it looks again (0x491A5B); the remake keeps no
  line for a pig other than the acting one, and the look says none. Nothing
  shows the wait is reached: a pig's line starts only on its own press of FIRE,
  its death or its turn's opening (the builder's callers, `speech/line-handle.md`
  § Which presses start a line), and a shot waits for its own line to end.

- **The turn clock is held from the press to the shot.** It stops the moment
  FIRE is pressed — at once for a skill with no gauge, from the first frame of
  the charge for one with a gauge — and for an ordinary weapon it stays
  stopped to the end of the turn. The skills whose record has neither a wait
  nor "watch the hurt" let it run again at their shot: a mine at its laying
  clip's key-frame, the jetpack at its take-off (it runs through the ride),
  the healing hands when they land, the pickpocket at its clip's end. The two
  TNTs hold it until the pig has laid the charge and is handed back with its
  four seconds. 62 EJECT PIG holds it until the passenger has climbed out: it
  never reaches a shot itself, but it hands the passenger 60 VEHICLE INOUT
  (0x46A45E), and that climb's end is a shot like any door's (0x46E3E9,
  0x479FAF). The next passenger is the next press's, which holds it again. A
  door used with the door button raises no hold, and its end lets go one that
  something else raised. A blow on the acting pig stops it again (the turn is
  ending), and the clock running out during a ride the hold let go does not
  cut the ride: the turn ends once it is over. Mode by mode it holds in
  the start and end of the game, the lost turn, the start of a turn and the
  pause, and everywhere else only by the flag: with the skill menu up (mode 10,
  0x491700) it runs (`unit/menuGate.spec.ts`). What the clock is heard to do
  in its last fifteen seconds is [battle-sound.md](battle-sound.md).
  `turns/clock-hold.md`
  (0x48FECD, 0x493B50, 0x479FAF, 0x494607, 0x4944B0, 0x4900FF..0x4901D8);
  `turns/notes.md` § The per-SKILL wait; `weapons/fire/press-camera.md`;
  `lib/game/clockHold.ts`, `lib/game/battle/turnEnd.ts`,
  `lib/game/battle/doors.ts`, `lib/game/ejectPig.ts`;
  `unit/clockHold.spec.ts`, `unit/doorway.spec.ts`. `[exe]`

- **A door takes the pig out of the player's hands, and a way out of a vehicle
  waits for everything.** `[exe]` for any side's pig and at any moment of the
  turn; the four seconds after a planted charge are where it shows.
  `turns/run-away-modes.md`, `objects/ai-vehicle-out.md`.
  - **In.** The climb into a building or a vehicle plays with nobody driving
    and the clock running (mode 11, 0x494584); at its end the pig is given back
    inside with the time left (0x494729).
  - **A carrier driven into a pig of its side** is stopped by it and stands
    while that pig climbs aboard, the clock running; then the driver has it
    again with the time left (0x4782DE → 0x495200;
    [vehicles/hull-and-world.md](vehicles/hull-and-world.md)).
  - **Out of a vehicle onto dry ground** the pig is not given back at the
    clip's end: the game waits until everything is still (mode 13,
    0x47CA95..0x47CAA0, 0x494641) and one quiet frame more (0x4952BC). With
    nothing about, that is hardly seen. With a charge planted the wait holds
    for it (0x49529B → 0x436DD0), its fuse outlasts the four seconds, and the
    turn ends after the blast and the settle. A passenger EJECT put out is
    waited for the same way. Into water the pig comes straight back
    (0x47CA79..0x47CA93).
  - **Out of a building** the pig comes back at the clip's end, when no pig is
    left on nothing or pressed against another body (0x47CB3E..0x47CB51). Let go more
    than 32 over the roof it is on nothing itself (below), and the turn ends after the
    blast.
  - **The clock running out** in a door's clip or in a pick-up does not cut it: the clip
    plays out, and the turn ends once everything is still, a planted charge gone
    off first (0x4900FF..0x4901E3, 0x494641). A jump in the four seconds ends the
    same way, after the landing and the blast.
  - **FIRE does nothing** in any of these after a planted charge (0x494882,
    [weapons/airburst.md](weapons/airburst.md)), nor while a door's clip or a
    pick-up runs without one (0x491580..0x49158C). The skill menu, EJECT in it,
    stays shut from the charge on (0x492A36).

  `doorPlaying` in `lib/game/battle/waits.ts`, `lib/game/battle/doors.ts`,
  `lib/game/battle/settleBeat.ts`, `lib/game/ejectPig.ts`;
  `unit/plantedChargeModes.spec.ts`, `e2e/002/planted-charge-vehicle.spec.ts`.
- `[exe]` **The turn does not pass while a pig stands on nothing or is pressed deep
  into something** (0x47D800, `turns/drop-and-shove.md`). Once everything has
  stopped and stayed quiet, every pig is looked at, in the order they were built:
  - **On nothing**: neither where it stands (0x47D96A) nor 32 lower (0x47D9CD) does
    its box meet anything. It tumbles down from rest onto whatever is below, with no
    sound (0x47D9E6). Any body holds it: a decoy, whosever it is, and one that only
    reaches up to 32 into the top of its box, so a pig on nothing with its head in
    something stays where it is.
  - **More than 32 into another pig**: the other is sent off at 32 a frame, 45
    degrees up, away from it, with `P_SQUEA2` where the other stood (0x47DC38,
    0x47DC5F). Two pigs on the ground press each other alike, so each is sent off
    in the other's turn and both hop. A corpse still lying is sent off too, and
    sends nobody.
  - **More than 32 into anything else**, a crate, a prop, a vehicle, a building: the
    pig is sent off at 32 a frame along the line from the thing's middle to its own,
    with the same squeal at the thing (0x47DDBC, 0x47DDE3). Beside a tall thing's
    foot that line points down. One decoy sends nobody off: that of the pig the look
    is asked for (0x47DC7C..0x47DC86), at a turn's end the first of the pig list
    (0x495305), else the one that landed or got out.
  - **Straight over the thing's middle that line is plumb, and the hop goes straight up**
    (0x44E8E0); straight under it, in a promotion point or a drum, straight down. Out of
    a crate the pig takes the crate with it on the first step
    ([thrown-crate.md](thrown-crate.md) § Who takes it). One with fifteen skills is refused
    it: at the second step's end it moves at 9.9, under 25, so it settles there and is lifted
    clear, 180 up, on top of the crate (0x4711D8, 0x4798B0). One hop, and the turn goes on. It is
    up there at its own card too. `[gap]` With the first step it is played it stands on the
    ground in the crate again, and hops up at the end: #1226.
    Out of anything else whose middle is under the pig's, a parked vehicle too, it goes up
    and stands on top after a hop or two (`turns/shove-out.md` § Dead in the middle),
    unless a side of the thing is nearer to the pig's middle than its top all the way up:
    that contact stops nobody (0x402610, 0x479AD0), and the pig falls back to its spot, look
    after look. On the shipped maps that is BUTE's `MOONS`, record 73 (`[measured]`).
    `[exe]` Dead under the middle of a drum, a building or a tall prop, or a computer's
    full pig under that of a promotion point, the pig is thrown down, bounces a hand's
    breadth and settles where it was (0x4711D8, 0x4715A0). The next look finds the same pig
    on the same spot with the same friction and restitution (0x46FF4C..0x46FF8A), and on
    level, dry, free ground the turn does not end: a defect of the exe's, built as it is
    ([exe-fixes.md](exe-fixes.md); `unit/deadMiddle.spec.ts`).
  - **The first step of a hop at a turn's end moves a pig still standing** (0x4A8945,
    0x46D1C6..0x46D1EE): what it meets turns its speed, and there is no thud, no kick and
    no settle in it (`Airborne.shoved` in `lib/game/locomotion.ts`). Not so of every hop
    out of a landing or a way out, below.
  - **Never moved**: a pig dead or dying, hidden, inside something or on its way out,
    or not yet on the field (0x47D857..0x47D89B). Nobody is hurt by it.

  If anybody was moved, the wait goes on until they lie still, counts its quiet
  again and looks again (0x49530B, 0x4953D5, 0x495329). So the camera on the hurt and
  the next turn come only when nobody needs moving. A pig in the water still holds
  the wait by itself, before this ([water.md](water.md)).
- `[exe]` **The same happens there and then when a jump or a plain fall lands**, whoever
  lands (0x470B20..0x470B2F), **and when a pig comes out of a building**
  (0x47CB3E..0x47CB51) or a vehicle on dry ground (0x47CA95). A building's way out ends
  up over the roof ([doors.md](doors.md)), so a pig let go there more than 32 over it is
  itself on nothing: it tumbles down, and the wait opens (`[measured]` in the core, 33 of
  the 61 buildings on the shipped maps). A pig moved opens the
  same wait with the turn kept: nobody drives, the turn clock runs, and once all lie
  still the pig is the player's again; after a planted charge it ends the turn.
  **A pig sent off by a landing flies from its first step**, so the ground kicks it at once
  and the hop is higher: the landing is answered before the pigs' updates (0x4A8955,
  0x4A8982), and the update makes it FLYING before it has moved. A way out runs in the
  update of the pig getting out (0x46E3E9), so that pig and those built before it step off
  standing, as at a turn's end, and those built after it fly (`turns/shove-out.md` § The
  order, by the caller). `lib/game/battle/dropAndShove.ts`, `ShovedFrom`;
  `unit/dropAndShove.spec.ts`, `unit/shovedFrom.spec.ts`.
- `[gap]` A pig near the middle of a tall block that a landing sends off gets no hop here:
  40 off it, 0 up and 19 along where the exe's goes 11.6 up and 31 along (`[measured]`,
  `turns/shove-out.py`, section 4). The block's underside is answered before the speed the
  ground's test reads, and that speed is then under 25. The next look throws it as a turn's
  end does. #1337 has the contacts of every step.
- `[gap]` In that look a dead pig's boots are no body (#1192).
- `[gap]` In that look a projectile is no body either. In the exe one that touches a pig
  on nothing holds it (0x47D975, 0x47D9DE) and sends nobody off (0x47DC69). A turn's end
  waits until none is live (0x436DD0), so it can tell only after a landing or a way out
  (#1777).
- `[gap]` In that look a pig on a jetpack or under a canopy is passed over, where the exe
  throws it off when another pig's plain fall lands (0x47C877, 0x470C70; #1777).

- **53 MEDIC and 55 HIDE go off as the skill menu takes them, and never stop
  the clock.** SELECT's own tail calls the fire routine for these two, with no
  press of FIRE (0x493580, the byte map 0x493604, 0x4935E3, 0x4935E5); any
  other skill is only taken in hand, 65 SKIP TURN among them. The turn is spent
  with that: nothing else can be chosen. The press that raises the hold
  (0x493B50) never runs, and neither does `Game::EndTurn`, so the clock runs on
  from the choice to the next turn: through the gesture (mode 11), the wait
  after it (13) and the look at each dying or hurt pig (15, 16). Running out on
  the way it bounces once and stands at nought, and nothing else changes: the
  heal or the bush still comes at the clip's end, and the turn passes on the
  same fifteen quiet frames (0x48FFF9..0x4901E3, 0x4952BC). A blow on the pig
  or its death ends the turn through `Game::EndTurn` and stops the clock, and a
  map script's crate still holds it while it falls. The computer's 55 goes off
  at its request, down the same tail (0x4906A7), and so on the first turn of a
  battle too, when its pig is still in the disguise it started in and keeps it
  (0x47D0C3). `turns/clock-hold.md` § 53 MEDIC and 55 HIDE;
  `lib/game/menuFired.ts`, `lib/game/battle/menuFire.ts`,
  `lib/game/battle/turnEnd.ts` (`clockRunsOn`); `unit/menuFired.spec.ts`.
  `[exe]`

- **The clock running out ends the turn at once, or after what the pig is
  doing.** It is once a turn: its sound plays then and not again
  (`[game+0x4F9]`, 0x48FFF9..0x490049, cleared at the next turn, 0x48F66A).
  - With a TNT or SUPER TNT of the pig's still lying, the camera goes to it and
    stays until it goes off (0x490055..0x49009D, 0x494456;
    [camera.md](camera.md)). The turn's end waits for the fuse all the same.
  - With nothing lying, the turn ends with the follow camera on the pig
    (0x49445E), or behind the pig when a weapon is put away (0x494466).
  - In the tail of HEALING HANDS or PICK POCKET the gesture plays out, and the
    turn ends once everything is still, the view kept as it was
    (0x4901A4..0x4901E3, 0x494641).
  - In the tail of a mine's clip the pig still gets its four seconds, counted
    afresh from the clip's end (0x494598..0x494631), and what a late first mine
    gets with them (below); when they end the turn ends with no second sound and
    the camera sent to no charge. A jump taken in them ends the turn as the pig
    lands, whatever is left of them (0x4901E3, 0x494641). So does one asked for on a
    step that ends in the water or off an edge, where there is no jump: the press is
    enough (0x492BA2, 0x4951DB; `turns/run-away-modes.md` § The jump's mode 11). A
    door, in or out, does
    not: the pig has the time it has left, and a jump after the door gives it back
    too (0x4935E5, 0x49432E..0x494340, 0x494729; `turns/run-away-modes.md` § The
    door button). The four seconds running out in the climb end the turn with it.

  A turn ended any other way, by a shot, SKIP TURN, a hit, a death or a pig off
  the map, goes past the run-out's arm: no sound, and a lying charge gets no
  camera. The exe's half and double clock rates (`[game+0x4A0]`) are never set,
  so the clock has one rate. `turns/run-out-camera.md`, `turns/clock-hold.md`,
  `turns/mine-four-seconds.md`. `lib/game/battle/runOut.ts`,
  `lib/game/battle/turnEnd.ts`, `lib/game/chargeCamera.ts`;
  `unit/runOutCamera.spec.ts`, `unit/secondMine.spec.ts`. `[exe]`

- **A mine keeps the turn, and a late one lays another.** What 35 MINE and 36
  ANTI-P MINE leave the pig, all of it at the end of the laying clip but the
  second's empty hand:
  - The first of a turn leaves the next one in the hand (0x47B374). The last one
    it has takes the hands down (0x46E764). The turn goes on.
  - The second empties the hand as it goes down (0x47B378..0x47B39B), shuts the
    skill menu and sets the clock to four seconds.
  - A first laid with four seconds or less left, or whose clip the clock ran out
    in, sets them too (0x4942FF..0x494313). With another mine in the hand the pig
    **lays that by itself**, where it stands, on the step after it is handed back,
    with the close view and the clock running; the four seconds then start again
    from that one's end (0x493B57). Putting the mine away on that step is the one
    way out of it. A defect ([exe-fixes.md](exe-fixes.md)).
  - A mine's four seconds always end the turn (0x490137).

  `turns/mine-four-seconds.md`. `lib/game/battle/mineLay.ts`, `keepsMine` in
  `lib/game/attack.ts`; `unit/secondMine.spec.ts`. `[exe]`

- **Nothing counts a pig's uses of a turn.** After a skill that keeps the
  turn the pig is the player's again: it walks, opens the skill menu, chooses
  any skill it holds and fires again, as often as it has rounds and time.
  What stops it is the skill itself: one that ends the turn ends it, and a
  planted charge empties the hand and shuts the skill menu to the turn's end
  — 37 TNT and 38 SUPER TNT with their four seconds, and a mine from the
  second of the turn on, whose wait is forced to the same four seconds.
  Standing in the water the pig can neither fire nor open the menu
  ([water.md](water.md)); off the ground, wedged or acting a skill out it opens
  none either, and an open one shuts ([hud.md](hud.md)).
  `turns/kept-turn.md` § FIRE again (0x493E40..0x493E9C),
  § The skill menu opens again (0x492A36) and § `[game+0x519]` (0x494627; the
  hand-over lowers it, 0x48F51B, so the next turn's menu opens);
  `turns/mine-four-seconds.md` § The time test beside it (0x4942E6..0x494359).
  `lib/game/battle/firing.ts`, `menuShut` in `lib/game/battle/view.ts`;
  `unit/keptTurnLimits.spec.ts`, `unit/chargeWait.spec.ts`. `[exe]`

- **A turn ends through waits, and none of them is a run-away.** When a turn
  is over control goes, and the game waits for everything to stop moving:
  mode 13, "Waiting for all objects to stop moving" (`Game::EndTurn`,
  0x4944DA; the arm 0x4918EA, the wait 0x495240). Then it looks at the pigs
  the turn hurt, each dying one in mode 15, "Pig DYING" (0x4977FC), and each
  one left badly hurt in mode 16, "Pig damaged" (0x497868); after a dying it
  waits for stillness once more, mode 14 (0x4919B0). The exe also has a mode
  that prints "RUN AWAY!!! %d" and counts, mode 12 (0x491879, WALK AWAY MODE in
  its table of names), and nothing ever enters it. A pig that has planted TNT
  runs in normal mode, on four seconds of the ordinary turn clock
  (0x494598..0x494607). The turn clock stands in mode 13 because its hold is
  up — `Game::EndTurn` raises it (0x4944B0), or the press before it had — and
  not by the mode's number: with the hold down it runs there. 0x4900FF only puts
  off a run-out that comes in modes 11 to 16. `turns/mode-machine.md`,
  `turns/clock-hold.md`; `lib/game/walkAway.ts` (where the modes are listed by
  number; `walkAway` is this code's own name for mode 13's wait),
  `lib/game/battle/stillness.ts`, `lib/game/battle/turnEnd.ts`,
  `lib/game/battle/hurtWatch.ts`; `unit/turnEndModes.spec.ts`. `[exe]`

- **The beats wait fifteen quiet frames, 0.6 s.** The end of a turn, each
  dying at its end and the aftermath of a blow that ends one all hold until
  everything has been still for fifteen frames; anything that moves again starts
  the count over. `turns/aftermath.md` (0x4952BC, 0x495340, 0x415420);
  `BEAT_QUIET_FRAMES` in `lib/game/aftermath.ts`, `WALK_AWAY_QUIET`,
  `lib/game/battle/stillness.ts`. `[exe]`
- **…and one, 40 ms, while the turn is still being played.** The wait asks
  `[game+0x518]` on every frame: up it is fifteen, down it is one
  (0x4952BC..0x4952D3). The flag is up once the turn is over: a shot whose record
  watches the hurt (0x494340), a blow on the acting pig or its death
  (`Game::EndTurn`, 0x4944BC), the clock run out (0x49004E). It is down for a
  shot that keeps the turn, and the settle beat, which opens the wait in the
  turn being played, lowers it itself (0x495435..0x495450). So a crate or a medal
  made by something nobody shot is switched on after one still frame, and the
  same pig is given back one still frame after it is down; a turn that ends in the
  middle of a wait makes the rest of it the fifteen. The step a wait is opened in
  is not one of its frames: the mode machine runs its list from the next one
  (0x47FB35 before 0x47FBD4, `scale/frame-rate.md`). `turns/aftermath.md` § The
  wait, `turns/crate-turn-camera.md`; `SETTLE_KEPT` in `lib/game/aftermath.ts`,
  `quietAsked` in `lib/game/battle/aftermathBeat.ts`;
  `unit/afterBlowQuiet.spec.ts`. `[exe]`

- **After a death the boots hold nothing.** Once the dying pig goes off, the
  end of the turn waits the same fifteen quiet frames from the step its boots
  appear, held only by the bodies its blast threw; the boots never move, are
  never hurt and are no body any blast meets, so they add no wait.
  `turns/aftermath.md` § After a death (0x495340, 0x49539C);
  `damage/remains.md` § The boots' body (0x48D07C, 0x4A8D95, 0x48D2FE);
  `lib/game/battle/turnEnd.ts`; `unit/bootsPause.spec.ts`. `[exe]`
- `[gap]` **A running effect holds every beat.** The remake's waits also hold
  while an effect is still drawn, but for the few `waitedOn` leaves out, a
  round's puff among them (`settling`, `lib/game/battle/waits.ts`),
  the corpse's blast included, which keeps the end of a turn about 1.45 s
  past a death's boots before the fifteen frames start. No test of the exe's
  wait asks after an effect (`turns/aftermath.md` § After a death, the
  blast's row): #1189.

- **A map script's crate or medal holds the clock until that crate is down.**
  When a pig reaching its drop point makes a crate or a medal, the clock
  stops; it runs again when that crate lands, or the moment anything touches
  it — a pig walking into it, a full one included, or a round meeting it on
  the way down — whoever stopped the clock meanwhile, and only once. A crate
  any other command makes holds nothing. A door clip that ends while such a
  crate is still coming down starts the clock again from the clip's end: the
  door's clip ends in a shot of 60 or 61, which lets the hold go like a
  mine's. `turns/clock-hold.md` § `[game+0x4D8]` and § The door button,
  `script/move-to-objective.md` (0x4A7A5F, 0x4A7CB1 raise it with the
  pickup's own flag; 0x466421, the landing, and 0x46651C, any touch, lower
  both; 0x47361D → 0x479FAF, the door's shot); `lib/game/crateClock.ts`,
  `lib/game/battle/doors.ts`; `unit/crateHoldsClock.spec.ts`,
  `unit/doorway.spec.ts`. `[exe]` The drop point's crate waits fifty frames
  hidden and then comes down under its canopy, so the stop lasts that long
  and the descent ([objectives.md](objectives.md)).

- **A computer pig that keeps passing is handed crates.** Every pig counts
  the turns in a row it ended with 65 SKIP TURN; any other skill used puts the
  count back to nought, and a turn the clock ran out leaves it alone. At the
  start of the turn of a pig of the COMPUTER's side, holding fewer than fifteen
  skills, with fewer than 20 pickups alive (10 in a game of more than one
  player), a crate comes down over it by parachute, under its card
  ([thrown-crate.md](thrown-crate.md) § Where a crate the battle makes is born): an
  unlimited 29 BAZOOKA after four passes, two 57 SPECIAL OPS after three more, an
  unlimited 50 JETPACK after
  three more, five 58 AIR STRIKE after two more; each rung starts the count
  over, and after the fourth no more crates come. Each mark is an exact count,
  so one passed while the gate was shut is missed until another skill resets
  the count. A human side's pig gets nothing however often it passes.
  `skills/crate-makers.md` § The skip-turn ladder, 0x496EB7..0x4972F9; the
  side's kind, `army/team-kind.md`, 0x496ED6; the cap, 0x48F168 and
  0x430895. `lib/game/skipLadder.ts`. `[exe]`

- `[exe]` **The fourth crate also frees every computer side to call down air
  strikes.** With the air strikes handed out, the ladder raises a flag of the
  game's (0x4972F9) that only a new game lowers, and that firing a 58 or 59
  raises too (0x494208): from then on the computer's price for 58 AIR STRIKE
  and 59 CLUSTER AIR STRIKE no longer waits out the early rounds before it
  will drop one on a single pig (read at 0x44387D and 0x4438E9).
  `skills/crate-makers.md` § The skip-turn ladder. `airCalled` in `lib/game/battle/state.ts`, read by
  `lib/game/specialPrice.ts`; `unit/airCalled.spec.ts`.

- **The computer is one side, whatever side bits its markers carry.** A
  marker that is not the player's puts its pig on the first side of the battle
  that is the computer's, on that side's next roster slot, in the map file's
  order; the six side bits are not read there. FINAL is the one map it shows
  on: its gunner and its five ACEs lie across five bits and are one army of
  six. On every other map the computer's markers carry a single bit. There is
  no filling in: CAMP fields ONE side of ONE pig, because that is what the
  training ground carries, and a map with no markers refuses to open. `[exe]`
  `army/final-army.md` § 2, 0x4A6052..0x4A6110. `spawnTeams`,
  lib/game/spawns.ts; `unit/finalArmy.spec.ts`, every map's bits off the
  install in `e2e/002/final-army.spec.ts`.
- **A MULTI-PLAYER battle fields every side that was set up, two to four**,
  each with `row − sides + 5` pigs, its roster slots 0, 1, … in order: four
  with two sides, three with three, two with four at the default field
  conditions. Each pig comes down on a player's marker of its own side's,
  drawn at random from the map's list and never one already taken; with
  exactly two sides and a list not ten long, a side's odd slots draw from the
  markers of side + 2. A map with too few markers of a side, which the exe's
  draw would loop on for ever, refuses to open; no listed level is one.
  `[exe]` `objects/multi-player-fielding.md` (0x4A5F4F..0x4A604D,
  0x4A6315..0x4A64E0), `frontend/multi-player-setup.md` (0x450AB0, 0x4A6328).
  `lib/game/multiPlayerFielding.ts`, `setUpSquads` in `lib/game/muster.ts`;
  `unit/multiPlayerFielding.spec.ts`, `e2e/001/multiplayer-sides.spec.ts`.
  A game of one player fields two sides, its own and the computer's
  (`SIDES_FIELDED`).

- **The last mission's enemy is IZZY for two turns, then five foreign ACEs.**
  `[exe]` `army/final-army.md`; lib/game/finalArmy.ts, `unit/finalArmy.spec.ts`,
  `e2e/002/final-army.spec.ts`.
  - On map id 24, whatever launched it (0x41A580), the launch writes over the
    roster it has just rolled. Its first pig is IZZY, a GUNNER of Team Lard in
    the PILLBOX at x 7424, z −320, in Lard's uniform with Lard's angry eyes;
    his voice and origin stay the roll's (0x41A589..0x41A5D4).
  - The next five are the ACEs, one for each nation but the player's, in the
    order British, French, American, Russian, Japanese, German: SAINT NICK, LE
    RENARD, BIG-MAT, YAKOBSKI, TAPAZUKI, HERR GUERIN (0x41A5DE..0x41A633).
    They stand, in that order, at (9920, 8320), (−8192, 9088), (−7808, −9024),
    (8704, −8832) and (1152, 6400). Each wears its own nation's uniform
    (0x4A60E1), speaks its language and has its turn's music; its voice stays
    the roll's. An ACE is class 16: 200 points, a HERO's walk of 15, and a kit
    that ends in SHOCKWAVE (`0x4D02E0 + 16·128`).
  - The ACEs start off the field and all five arrive on handover 3, the start
    of the enemy's second turn, after IZZY has been given that turn too. So the
    enemy plays IZZY, IZZY, the five in order, IZZY again and round, passing
    the dead (`Team::NextPig`, 0x4993CB..0x4993ED).
  - RETRY meets the same six, voices and all. The launch is not run again
    and nothing else rolls the enemy (`army/final-army.md` § RETRY,
    0x47E712..0x47E91F); the same holds of any mission's Lard pigs. START
    MISSION after EDIT SQUAD is a new launch and a new roll. `launch`,
    src/renderer/src/main.ts.

- **Each pig drops in by its own marker, from the height of who it is.** In a
  game of one player a pig comes down under a canopy as the level opens only
  when its own marker carries the parachute bit — for the player's, the marker
  of its career the loader moved it onto ([map-records.md](map-records.md)):
  the player's from 3072 exe units above it plus a roll of up to 511 (the loader's pass,
  `parachute/notes.md`, 0x4a67ab), the computer's from 2560 plus its own roll
  (the pig constructor's arm, `parachute/drop-heights.md`, 0x46701B). On the
  shipped maps the computer's are MEDIX's two, records 26 and 27, under which
  the player's squad stands (`[measured]` `parachute/ai-drop.py`). In a game
  of two to four players every pig of the players' sides drops from the
  constructor's height, whatever its marker says, and none of them is seated
  inside (0x4A6462, 0x4A644C); the computer's markers keep their own bit at
  every count (0x4A60C0). Every one of these canopies opens with
  no sound: both lifts call `StartParachuting` with 0 (0x46702C, 0x4a67cf).
  `mapSquads` and `DropLift`, lib/game/muster.ts and lib/game/parachute.ts.
  `[exe]` This replaces the `[play]` ruling that one flagged marker dropped
  the whole battle ("все свины падают на парашютах", senyaak/pigs-of-worldwar#461):
  until rc1 the exe wins over a `[play]` line it contradicts
  ([../fleet/project.md](../fleet/project.md) § Sources).

- **A computer pig that starts off the field waits, and arrives by plane at
  its handover.** Eighteen computer markers on seven maps (EMPLACE 4, FINAL 5,
  KEEP 2, MASHED 1, MEDIX 3, SNAKE 1, SNIPER 2) carry field 28's bit 6, and
  their pig starts off the field: not drawn, no body, and handed no turn
  (`objects/getting-inside.md`, the constructor's arm 0x466FAD..0x466FDD;
  `Team::NextPig` 0x4993CB..0x4993ED; `[measured]` `start-inside.py`). Off
  the field wins over the canopy bit (0x466FE2). It comes in on the handover
  field 29 names — `[game+0x40C]` equal or past it — at the top of that turn,
  after the turn's pig is picked and after the skip-turn ladder, while its
  side has fewer than seven on the field that are neither removed nor
  waiting; a field 29 of nought never comes in (the walker 0x4973A2..0x49743C,
  0x499040; 0x4A6150..0x4A6159, 0x466DFC). It comes down from exactly 2560
  above where it waited, with no roll, the aeroplane BG_PLANE at volume 70 and
  the canopy's P_CHUTE (the arrival 0x467820, 0x46789E..0x4678DF;
  `parachute/drop-heights.md` § The arrival), and the turn waits until it is down
  (mode 4's arm, 0x491119..0x4911E0), the camera on it
  ([counted-crates.md](counted-crates.md) § What the player sees). A side whose
  only pigs left are off the field is out at the handover, which asks before
  the walker lets anyone in (0x4990D0..0x499111,
  `objects/dead-pig-put-out.md`), so clearing KEEP's field before handover 30
  wins it. `Game.letIn`, lib/game/battle/arrival.ts, `DropIn.arrive`.

- **One FIRE of the player's cuts every canopy in the air, on every side,
  whichever side's turn it is.** At the opening drop (mode 1 START OF GAME)
  and while a pig arrives at a turn's start (mode 4 START OF TURN) the press
  walks the whole pig list with no test of side, so on MEDIX it cuts the
  computer's two (0x490C14, 0x491154; `parachute/notes.md` § The player can
  cut the canopy). On the computer's turn the player's word is read beside
  the computer's and tested for the same fresh press (0x4902FC..0x490325,
  0x490BFA..0x490C12, 0x49113A..0x491152), and no charge ever stands in its
  way there (0x4902F0; `parachute/cut-inputs.md` § 1 and § 2). The computer
  itself never cuts a canopy: its word in those modes is 0 or 0x2000, never
  FIRE (0x4415D0..0x4415E5), so its pigs come down under theirs unless the
  player presses. `DropIn.update`, `machineTurnVerb` in lib/game/controls.ts.
  Nothing cuts a crate's canopy: the walk is over pigs alone
  (0x490C14..0x490C2D).

- `[exe]` **A canopy that comes down on the still top of an object stands on
  it.** On the top of a deck, a roof or a prop the landing is 0x4717D0's, but the pig is
  not put at the ground's height under the object: it is lifted clear of
  whatever its body touches, 32 at a time and at most 128, and stays at the
  first height that touches nothing
  (`parachute/object-landing.md` § Landed, 0x471840, 0x4718B1;
  `movement/collision-box.md` § Where the box stands, 0x4798B0). Over water
  the landing is still the dry one: the water's 0x471BE0 is the landscape
  callback's pick alone (0x477186, `parachute/notes.md` § Landing). So
  ZULUS's pig on marker 45 comes down on its bridge deck
  (`movement/born-off-height.md`). The same holds for 50 JETPACK's let-go canopy
  ([weapons/jetpack.md](weapons/jetpack.md)). `descendPig` in
  lib/game/canopyLanding.ts, `liftClear` in lib/game/liftClear.ts;
  `unit/canopyLanding.spec.ts`, `e2e/002/canopy-on-deck.spec.ts`.
- `[exe]` **A canopy's dry landing raises one ring of dust at the feet**, effect
  0x1E (0x4719B9), at any speed and on any surface: an opening drop, an arrival and
  a let-go jetpack's pilot (57 SPECIAL OPS's pig too, whose canopy is not built:
  senyaak/pigs-of-worldwar#828), on the ground, on an object and on a pig, where it
  landed and before it is thrown off (`parachute/object-landing.md` § Landed). A plain
  landing's ring does not follow it: the landscape's callback takes one arm or the
  other (0x4770D0..0x477246). In water there is none (0x471BE0). `dropLanded` in
  `lib/game/engine.ts`; `unit/canopyDust.spec.ts`.
- `[exe]` **The opening drop starts over the marker, not over the ground under
  it**: both lifts add to the body's y read back (0x466FF7..0x46701B,
  0x4a67a6), and the body is built at the marker's x, y and z
  (0x466F87..0x466F99; `objects/multi-player-fielding.md`, 0x4A5F53,
  0x4A644C). The marker holds the body's centre, 160 over the soles
  (`movement/collision-box.md` § Where the box stands). So BOOM's side 0 and
  1 pigs, whose markers stand on its watchtowers 1600 over the ground, ride
  their canopies down onto the tower decks; started over the ground they began
  inside the towers and lost their canopies on the first frame (#1362).
  `builtAt` in lib/game/muster.ts, `createDropIn` in lib/game/dropIn.ts;
  `unit/dropHeights.spec.ts`, `e2e/001/multiplayer.spec.ts`.
- `[gap]` **An off-field arrival starts over the ground under where it waited,
  not over its marker**: the arrival adds 2560 to the body's y, which is the
  marker's own (`parachute/drop-heights.md`, 0x46789E), and the engine adds it
  to the landscape's height. #1248.
- `[exe]` **What else a canopy touches is another landing.** The pig's box, 80
  each way and 320 tall (0x466F19), against every body it overlaps: the gate
  0x479AD0 passes a body that is not moving (0x479AD4..0x479B01) and is met on
  a face that looks up by 0.65 or more (0x479B04..0x479B1D, the float at
  0x4BD344). All of it in `parachute/object-landing.md`; `touchOf` in
  lib/game/canopyContact.ts, the bodies in lib/game/canopyBodies.ts, what
  follows in lib/game/canopyLanding.ts; `unit/canopyTouch.spec.ts`,
  `unit/canopyDropPhase.spec.ts`, `unit/canopyCharge.spec.ts`:
  - **a side, or anything moving**, a pig included: the canopy is lost and the
    pig falls on as a thrown one, at the speed it had (0x471A10, 0x470C70;
    0x47788A..0x477893);
  - **a pig standing still**: landed on, and left at once — thrown up at 45°
    and 64 a frame on a random bearing (0x477695). The pig under loses one
    point, dealt by the ACTING pig, whoever came down (0x4776AC,
    0x467C17..0x467C38); one dead or gone loses nothing (0x467AC9..0x467AE4);
  - **a drum**: landed on (0x477608..0x477611), and its side is passed;
  - **CRATE1 and CRATE4**: taken in passing, the canopy as it was (0x4776B4),
    unless all fifteen slots are full: then landed on (0x4775EF..0x477606), and
    its side passed with nothing taken. A crate that nothing has touched since
    its own drop is handed over with no look at the slots, and is gone (0x466690);
  - **CRATE2 and the promotion point**: never landed on, taken in passing;
  - **a projectile**, of any kind, since the pairing asks nothing of a body's
    type (`movement/pairing.md`): it is awake from its birth (0x4322BF) and
    never sleeps, so the canopy is lost to one in flight and to a grenade lying
    on the ground alike, from above too. A mine, TNT or SUPER TNT stilled where
    it lies is off the awake list (0x4A9E50 at 0x437FAE,
    `weapons/laid-charge-rest.md`): its top is a landing, its side a loss. The
    touch neither sets the charge off (0x4384DF) nor hurts the pig
    (0x478735..0x478756). A mine a pig has set off is stilled from its first
    step to the end of its fuse (`weapons/tripped-mine.md`), and nothing the
    water has put out is met (0x437D57..0x437D60);
  - **a projectile that flies into the pig**, a gun's round, a flame, a dart, a
    rocket, a missile or a lob: the touch itself takes the canopy, whatever the
    kind and whatever it does to the pig next. The pump hands the contact to
    both sides (0x4A8B4C, 0x4A8B5D) and the pig's own arm for a canopy comes
    first (0x4775DA, 0x47788A..0x477893), the hit after it (0x477898): its
    damage, a killing one too, and its knock, added to the speed the pig falls
    at (0x478AA1). The pig is FLYING by then, so it keeps clip 38 and is not
    knocked down into 39 (0x478AA6..0x478AAE), and a fire-rain droplet does not
    toss it (0x477E1A..0x477E23). `Canopies`, lib/game/bodyTouch.ts;
  - **a HIDE decoy**: a prop like any other (0x48D063), its box the one its
    kind is built with, on the hidden pig's floor and turned by the pig's yaw
    less a quarter (0x47D31B..0x47D3A6, 0x47D2CC, 0x48D51F..0x48D54C;
    `lib/game/decoyBox.ts`): its top is landed on, its side loses the canopy.

  The first turn waits for a pig thrown off another to lie still, as modes 1
  and 4 wait for the world (0x490C50, 0x491198): `dropHolds`,
  lib/game/battle/waits.ts. EYRIE's markers 33 and 34, 112 and more off the
  walls, come down on the ground (`e2e/002/canopy-on-deck.spec.ts`).
- `[gap]` **The shove of a sail, a swill arm, a piston or a water wheel is not
  built**: one touched on its SIDE also throws the pig off at 64 and 45°, from
  the point of contact (WIN_SH, WIN_SV, WIND2H, WIND2V, SWILLARM, SW2ARM, PIST
  and WATWHE, 0x47844E..0x478553). #1306.
- `[gap]` **A pig stood on a crate it could not take has no crate under it
  afterwards**: the collision world holds no pickups, so its first step is
  taken from the ground's height. #1307.
- `[gap]` **A pig stood on a charge or a decoy has nothing under it once it is
  walked**: the walking world holds neither, so its first step is taken from the
  ground's height, as off a crate. #1663.
- `[gap]` **A blast that catches a pig under a canopy without a touch leaves
  the canopy up**: #1310. (A gun's round has no blast: its touch is all there
  is, and it is built.) **The jetpack's own pack** that runs into one bursts and
  takes no canopy: #776.
- `[gap]` **A thrown mine or TNT that comes down on the head of a pig under a
  canopy takes the canopy**: in the exe the charge is stilled first, so its
  touch from above is a landing and the pig counts as landed in mid-air
  (0x4384E8, 0x4717D0). #1682.
- `[gap]` **Which of two bodies touched in one frame counts is not read.** The
  engine takes the one that is a landing. senyaak/pigs-disasm#939.

