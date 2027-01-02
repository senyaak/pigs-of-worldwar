# The facts the engine is built on — index

One file per subject. Each file holds statements, each with where it lives in
the code and how it is known, and the remake's divergences on that subject
beside them. The reasoning, the false starts and the sessions behind a number
are in [../history/](../history/README.md): a number without its argument gets
"fixed" by the next person who reads the disassembly.

## How a statement says how it is known

- `[exe]` / `[measured]` — read out of the binary, or measured over the shipped
  data by a script. A divergence tagged so is a deliberate simplification of
  something known.
- `[play]` — the user ruled it, against the original as they remember it. It
  overrides the disassembly by design; do not "correct" it back.
- `[manual]` — the game's own field manual says it in words. `manual.pdf` in the
  install is a scan with no text layer; **`manual.txt` beside it is the text**,
  and it is worth opening before calling a rule an inference.
- `[gap]` — the original's behaviour is known and simply not built yet.
- `[deliberate]` — a remake convenience the original never had.
- `[exe-fix]` — what a patch does: a defect of the exe fixed over the core,
  switched off in the core and in rc1. Listed in [exe-fixes.md](exe-fixes.md)
  with every known defect.
- **`[CHECK — remake]`** — invented here. Nothing was read and nobody ruled it;
  it stands because it made play work.

**Treat `[deliberate]` and `[CHECK — remake]` as open questions.** Most of the
remake's "differences from the original" turned out to be a crooked reading of
the exe rather than a choice. Before building on one, re-read the address it
cites; if it cites none, the reading is the first job. The genuine exceptions
are play's own rulings.

A new statement cites its source: a disasm path and an exe address for
`[exe]`, the script for `[measured]`, play's own words for `[play]`. Bare paths
of the form `weapons/fire.md` are in the **disasm repo**, never in this tree.

## The subjects

- [airship-boarding.md](airship-boarding.md) — getting into a strike's airship from within 1024, hanging where it was, and dropping when it leaves; never the battle's own
- [ambient-airship.md](ambient-airship.md) — the airship the battle sends by itself: the gate, the way in, the one-way banking cruise, the drone, the box and the one hit that downs it
- [animals.md](animals.md) — the birds, bees, butterflies and fish: where they come from, the bird's one-way circling and its wings, what a bee goes to, the fish's leap and splash
- [animation.md](animation.md) — the library, clip indices from call sites, clip events, the slide, the idle cycle, the face
- [awake-bodies.md](awake-bodies.md) — which bodies are on the physics' awake list and their count: a pig in the air, a projectile till its end, douse or rest, a thrown hull, a crate dropped under a canopy till it lands, a piece knocked loose
- [barrels.md](barrels.md) — the gun hung on a big gun, a pillbox and a tank: its hinge, its tilt, the carrier's turn, the round from its tip
- [battle-sound.md](battle-sound.md) — where a sound is: the speech duck, the falloff, the pan, the twenty-four channels, the loudness, and which sound is placed how; the ambience's three counters, its plays, what cuts them
- [bridges-and-ramps.md](bridges-and-ramps.md) — tilted ramps and roofs, walking them, bridges, their sound, CAMP's gap
- [buildings.md](buildings.md) — the two hospitals among the six buildings, a pillbox's magazine (45 and 46, three rounds each), what a round takes off a building and a blade does not, a building broken by a blast or by rounds: its pigs put out, then its own blast
- [camera.md](camera.md) — the press view of 35..38 and 51..56, a flight's aim point, which may leave it out of the top of the frame
- [campaign-lap.md](campaign-lap.md) — after FINAL: the second lap as MARDY PIGS against the former nation, PRYING PIGS after the second, or the stop at 26 on three fallen counted over eight slots, where a level started ends the program
- [chimney-smoke.md](chimney-smoke.md) — the smoke of the windmill's chimney on EYRIE and ROAD: when a puff comes, how it flies, the wind the sails give it, what ends it
- [class-records.md](class-records.md) — which record of the class table a pig is built from: its class with one player, its family 17..22 with more
- [clip-sounds.md](clip-sounds.md) — a pig's clips make their own noises: groans, the brush-off, the sneeze, cowering, the cold and hot idles, the itch, a tired pig's sigh, the wall scramble's scrapes and bare steps, flight, death, the clap, the winners' whoop; never the canopy
- [code-layout.md](code-layout.md) — the domains, fixed steps and one random stream, the brain's process, the snapshot, the bus
- [computer-aim.md](computer-aim.md) — a gun aimed straight and taken only on the exe's clear line; no level to choose: the computer's one skill is its aim error, sized by rank tier, sides, range and map id
- [computer-jetpack.md](computer-jetpack.md) — how a computer pig flies its jetpack: the walk to the take-off, the turn onto the spot and FIRE, the let-go, the canopy steered to the spot and the landing
- [computer-plan.md](computer-plan.md) — which plan the computer makes: the exe's lister, the price of a shot, a blow, a heal and a crate, the list's order and what follows a plan given up
- [computer-standoff.md](computer-standoff.md) — the battle two computer sides never end: the last scout, sniper or spy, with no clear shot, hides every turn, the other side has nobody to target
- [computer-target.md](computer-target.md) — whom the computer goes for: the exe's picker, its enemy list, the give-up's next target, the kills and damage it reads
- [computer-targeting.md](computer-targeting.md) — how the computer works the targeting view: the glide onto the point, the strike's bearing, the press, 34's launcher and charge, from inside a building
- [computer-vehicle.md](computer-vehicle.md) — a computer pig in a vehicle: the hull turned on the spot to the gun's bearing or to face the target, the get-out when it will not turn, and never a drive
- [computer-walk.md](computer-walk.md) — the computer's path search and walk, the walk to shoot, a blow's and a crate's, the turn's opening and its late drop
- [counted-crates.md](counted-crates.md) — a map's crate with a number comes down by parachute on that handover, the computer's skip crate the same way: what finds it before, whom the camera is on, what the turn waits for
- [death-match.md](death-match.md) — the score game: a dead pig back at the next turn by canopy at its side's point, the end on the target score, no boots, a pickup back over its own spot by canopy, the sergeant on score
- [debrief.md](debrief.md) — who the debrief lists, the training ground's debrief, the roster's missing deaths count, whose turn a kill counts for, the pages' lettering, the skirmish table and the death match page
- [detail-level.md](detail-level.md) — the launcher's Detail Level: a pig's three models by distance, the trees swapped for their "H" versions, the menus' pigs
- [doors.md](doors.md) — the four door arms: the glide's window and steps, the way out of a building and of a vehicle
- [effect-memory.md](effect-memory.md) — the one block every effect's particles lie in: where an array goes, what a full one costs, and what a swamp death leaves for the next effect
- [effect-pool.md](effect-pool.md) — at most fifty effects: which one goes for a fifty-first, the kept ones, and the damage number, which is one
- [effects.md](effects.md) — an explosion's sprites and puffs, an effect's collider
- [exe-fixes.md](exe-fixes.md) — the exe's own defects: built as the exe has them, fixed by patches after rc1; the walk's patch already written
- [failures.md](failures.md) — how a failure reaches the person: the strip, the log, the console, the reporters, the guard
- [field-conditions.md](field-conditions.md) — LEVEL SETUP's record 17: PIGS, TURN TIME, DEATHMATCH LIMIT, HEALTH, SUDDEN DEATH and SELECT PIG, how they step, that only the cold start resets them, and what a battle reads of each
- [films.md](films.md) — the eleven Bink files: nine films and two one-byte placeholders, seven opening on black, the audio exactly each film's length; the decoder from the public description with binkw32.dll's own tables, FFmpeg's output to the bit; the player, how a film is left, and the films after a won mission
- [frontend-particles.md](frontend-particles.md) — the frontend's one particle list, its art, the steam clouds on the menus and the squad, the machinery's sparks, the sparkles, the coins a spend drops and the coin's trail
- [generated-level.md](generated-level.md) — a GEN map made from a level code as the exe's generator makes it: the heights, the flood, the bands, the interior, the large sites, the tiles and mines, the objects, the pigs' drop, the crates
- [heal.md](heal.md) — the first-aid kit heals and cures its user, the healing hands with nobody to heal act it out and only say "oww", the medicine ball's ring
- [heave.md](heave.md) — the grunt, the fatigue and the breath of a throw, a standing jump, a blade, a heavy weapon drawn, a door and the celebrations
- [hoofprints.md](hoofprints.md) — the marks a hoof leaves on the ground: which steps, what refuses one, how it lies and how long
- [hud.md](hud.md) — the name plates: when they are up, where they stand, what they say; the dashboard's own numbers, the gauge and icons; the sights overlay of the rifle cam and the barrel cam
- [input.md](input.md) — the controller, one keydown one action, an action spent by a view change, the battle's keys, the joystick's buttons in a battle, the joystick in the menus, the joystick's stick
- [knock-and-throw.md](knock-and-throw.md) — a pig that lands on another, two pigs in the air, a bullet's knock, damage throws
- [launcher.md](launcher.md) — the dialog every start opens with, its three lists, what is remembered, its keys; the battle drawn at the mode's size, the rest at 640x480
- [load-screen.md](load-screen.md) — the grunt that crosses the screen after every battle, before a one-player mission and back to the squad: its two branches, the nation, the overlay pig
- [loading-page.md](loading-page.md) — the page a battle's level loads under: the campaign's mission page, or `loadmult.bmp` for a battle of more than one side; the bar it fills, the PRESS ANY KEY hold only one side gets, and what each of the 17 stages costs in each process
- [loose-scenery.md](loose-scenery.md) — a breakable knocked loose: how it falls, turns and lands, that only the boots come back to rest, what wears it out, its box and its model
- [map-limit.md](map-limit.md) — who the line holds, a thrown pig's walk home, the turn waiting for it
- [map-records.md](map-records.md) — player counts, true world coordinates, spawn slots, the squad on its careers' markers, solidity
- [medal.md](medal.md) — a promotion point turns and bobs 75 without stopping: the cycle, its box with it, when its count stands, one thrown that lands while it should be up
- [menu-back-keys.md](menu-back-keys.md) — BACKSPACE goes back to where the player came from, ESC to the main menu or the question whether to quit
- [menu-return-click.md](menu-return-click.md) — RETURN's `click3` after a select that came to something, screen by screen; the pad's select never clicks
- [menu.md](menu.md) — the bar machine's layout and motion, the mouse, names
- [mission-colours.md](mission-colours.md) — each mission recolours its map's models and ground and the pigs: night and space dark blue, two maps brown, the rest a little lighter; which art takes it, and what pigs wear outside a battle
- [model-light.md](model-light.md) — the one light on a battle's models: its warm and its cool shade, the props' shading upside down and patchy, the pig lit by one bone
- [moment-sounds.md](moment-sounds.md) — the skill menu's moves, cancel and choice click on the right, a weapon drawn or put away sounds S_UNHOLS, a promotion point whoops, a break is silent but for the outhouse, a bouncing grenade clicks, a parachute is heard only at the ground; a crate's canopy, a missed swing and SKIP TURN have no sound
- [movement.md](movement.md) — a pig in the air, frame by frame; contact softening and the turn ramp, both unmodelled; a flying pig's landing ladder
- [multi-player-setup.md](multi-player-setup.md) — MULTI-PLAYER's slots and DONE, each side's PLAYER screen (record 34): its nation draw, actions, light and drawing; the battle the sides field
- [music.md](music.md) — the CD plays one track a cue at its level; an event sting at 70 as a battle opens; Track31 at 80 for a won battle, silence for any other end; Track02 at 60 on the menus, kept going by the keeper; again at 100 on the debrief; stopped by leaving
- [name-roll.md](name-roll.md) — who a team's pigs are: the roller over a nation's nine rows or Team Lard's twenty, for a new squad, a draft and the enemy
- [nations.md](nations.md) — nation against skin, the enemy's nation, hats, repaints
- [network-battle.md](network-battle.md) — a network battle: the start's wait for every machine, the others' turns played here, the waits on a slow link, a player who leaves, the chat line
- [network-screens.md](network-screens.md) — NETWORK: CONNECT, GAMES and PLAYERS: the address entry, the games list, joining and hosting, the own army, the four-slot lobby and its lamps, the chat, the host's TAB
- [newspaper.md](newspaper.md) — the page a campaign win prints: the photo and story by the pigs lost, the own front page opaque, the story and photo keyed on their own corner, no tint
- [objectives.md](objectives.md) — a finished object's command: opcodes 1 and 13 make a supply or medical crate at its tile, and the sergeant says so
- [pause.md](pause.md) — the pause, its flying camera, its menu and font, ABORT, a battle stepping only once shown
- [pickup-damage.md](pickup-damage.md) — what hurts a crate or a drum, a crate that goes up under a point, a drum that burns first, how they set each other off, the one knocked from below, the one past the map's outer line
- [pig-slots.md](pig-slots.md) — a pig's slots in rising skill order: which events re-sort them, the cap at 99, who reads the order
- [pig-voices.md](pig-voices.md) — a human's turn opens on its pig's line, the computer's on a hum and the music; a shot and a swing say one line from one rotation; both wait for its end; a pig's line is heard from the pig, faint and to the side when far; a pig's place in its lines is saved with the campaign; the press of 51..53 mutters; a poisoned pig makes P_SICK, never a cough; a winded pig pants P_BREAT2
- [pigmap.md](pigmap.md) — territories are grey masks added to the map
- [prop-order.md](prop-order.md) — the order the props are drawn in, far to near by the depth of each one's middle, and so which of two faces in one plane shows
- [proving-ground.md](proving-ground.md) — the remake's own test map: its layout, where its ground, records and models come from
- [ranks.md](ranks.md) — a class's badge and stripes, the two rows past HERO, and what lies past the table
- [remains.md](remains.md) — what a death leaves: the corpse's bang and noises by the tile it ends on, a pig dying in the swamp burns
- [rolled-crates.md](rolled-crates.md) — a crate with nothing written in it is a pickup like any other and hands over a rolled weapon or health
- [saves.md](saves.md) — an older save is brought up at the door; a save is repaired at the parser; nothing is kept but by SAVE ARMY, and what the file holds: a career ever chosen, the army's sound and keys
- [scanner.md](scanner.md) — the battle map: the library's scanner, tilt, colours, filtering, who shows, minefields
- [scenery-damage.md](scenery-damage.md) — a hit on a breakable piece of scenery: a fixed piece takes none, a hard hit gives a quarter of its health back once, and who never gets it
- [scorches.md](scorches.md) — the dark blot a projectile leaves on the ground where it ends: which ends leave one, how big, what refuses it, how it lies and how long
- [sergeant-multiplayer.md](sergeant-multiplayer.md) — what he says in a game of more than one player: the hurry-up pool of files 13 and 14 between ten and six seconds left, and praise or commiseration in the acting side's own nation's file, 15 + its skin
- [sergeant-promotion-hint.md](sergeant-promotion-hint.md) — what he says on the squad screen, once a launch, to a team with points and no career: file 22, with the light on the first pig and the music stopped; no help box is ever drawn
- [sergeant-turn-end.md](sergeant-turn-end.md) — what he says as a turn ends: nothing with SPEECH off or while he still talks, else praise for a kill while ahead, file 03, or commiseration for a loss while behind, file 01
- [sergeant-turn-start.md](sergeant-turn-start.md) — what he says as the player's turn starts: the two once-a-battle hints when the enemy is down to its last pig, files 11 and 12, then the goad, file 04 when he leads and 02 when he trails; either takes the turn's opening away
- [shadow.md](shadow.md) — the round spot under a pig, a pickup and a projectile: its size, its shrink, its pieces on the terrain, who casts none
- [sky.md](sky.md) — the sky dome, its size, snow and rain; the targeting view's fade to black and lifted haze
- [space-and-scale.md](space-and-scale.md) — Y-down models, rotations, half-size models, height scale, +X facing, +y up
- [speech-off.md](speech-off.md) — with SPEECH off no spoken line is made and none of the sergeant's rolled for; the instructor's words stay on the bar; VOICES leaves the line in the air
- [sprites.md](sprites.md) — a sprite TIM is drawn whole, its alignment padding included
- [strength-strip.md](strength-strip.md) — the bar's tall strip of each side's health at a round's first turn and a death match's comeback, its shrink to the losses, the death match's score lines, the bar cut at every turn
- [terrain.md](terrain.md) — tile type bits, block placement, baked light, triangles, wall halves, the turn byte
- [thrown-crate.md](thrown-crate.md) — how a dropped crate comes down, 45 frames under its canopy and then free; a crate, medal or drum a blast throws: who, how hard, the flight, where it stops, and where a crate the battle makes is born
- [time.md](time.md) — the battle's step: 40 ms, 25 a second, one clock
- [turn-start-card.md](turn-start-card.md) — what ends GET READY at the top of a turn: a key past half a second, or the time-out; neither while the sergeant's line plays
- [turning-scenery.md](turning-scenery.md) — a windmill's sails, a pump's arm and a radar dish turn every frame, their boxes with them, until they are knocked loose or broken
- [turns.md](turns.md) — the second pig opens, a kept turn counts no uses, the skip-turn ladder hands a passing computer pig crates, the computer's one side, FINAL's IZZY and five ACEs, who drops in and from how high, the off-field computer pigs who arrive later, one FIRE cuts every canopy on every side, a battle ends only at a handover, with nobody left too
- [tutorial.md](tutorial.md) — clip 22's building is no building in particular
- [vehicles.md](vehicles.md) — a tank drives 32 a frame and a carrier 64, half on water, a hull's one box, turned and leaned with it, a contact takes the frame back, the ground never stops it, a tank's magazine (47 once and 48, or 48 and 49 once), a carrier's EJECT puts its last passenger out
- [wall-art.md](wall-art.md) — a wall piece's corner stones, which the original never draws, and a model's faces, drawn from one side only, their texture sampled bilinearly and cut at alpha 8, blended, drawn before the water and the effects in front of them
- [walls-and-slopes.md](walls-and-slopes.md) — what refuses a step, walls, hillsides, the scrabble clip
- [water.md](water.md) — water is see-through art, how it is drawn, and when a thrown thing skips off it
- [weapons/air-strike.md](weapons/air-strike.md) — the air strike is aimed in the targeting view, and the airship flies in, bombs and flies out
- [weapons/airburst.md](weapons/airburst.md) — the airburst bursts on contact and throws five sub-shells
- [weapons/bazooka-on-water.md](weapons/bazooka-on-water.md) — the bazooka's rocket is lifted onto the water by its box, skims it frame after frame, and is doused under 150
- [weapons/blade-reach.md](weapons/blade-reach.md) — how far each of the five blades strikes, along a map axis and on a diagonal; which frames strike; the bayonet and the prod held level; where the prod throws a pig
- [weapons/blast.md](weapons/blast.md) — what a blast does to a pig, and where the remake is short of it
- [weapons/bursts.md](weapons/bursts.md) — the rifle burst, the machine guns, the flame thrower and the pillbox's two guns loose a burst a press
- [weapons/cluster-air-strike.md](weapons/cluster-air-strike.md) — the cluster air strike is the air strike with three fire bombs that burst in the air into twelve droplets
- [weapons/fire-rain-droplet.md](weapons/fire-rain-droplet.md) — the fire-rain droplet flies and lies as a lob, burns a pig 25 and throws it, sets off what touches it, and burns out with nothing
- [weapons/gas.md](weapons/gas.md) — the poison, freeze and madness gases stream; a frozen pig's side misses a turn, a mad pig runs
- [weapons/gauge.md](weapons/gauge.md) — nothing leaves at less than a quarter; what leaves at full
- [weapons/grenade-launcher.md](weapons/grenade-launcher.md) — the grenade launcher launches like the bazooka and throws a grenade
- [weapons/guided-missile.md](weapons/guided-missile.md) — the guided missile is flown by the walk keys and blown up by FIRE
- [weapons/hand-models.md](weapons/hand-models.md) — what a pig holds: 29 models, the last two the launchers
- [weapons/hide-and-pickpocket.md](weapons/hide-and-pickpocket.md) — the bush and the whole stolen slot
- [weapons/hit-camera.md](weapons/hit-camera.md) — a round that hits a pig hands it the camera: some guns cut to it, the others turn the view onto it
- [weapons/homing-missile.md](weapons/homing-missile.md) — the homing missile's target snaps onto a pig, and the missile steers onto the point
- [weapons/jetpack.md](weapons/jetpack.md) — the jetpack rides a straight line, falls, and bursts or lets go
- [weapons/laid-charge.md](weapons/laid-charge.md) — a laid TNT is born in front of its layer, drops or is lifted onto what is under it, and lies level, unturned; an explosion throws it
- [weapons/launch-hold.md](weapons/launch-hold.md) — a shot leaves its shooter or its mount untouched for ten frames, out of every round's and blast's way, then hits it like anyone
- [weapons/lob-bounce.md](weapons/lob-bounce.md) — a thrown grenade is a sphere of 64 that bounces, spins and rolls by the exe's contact response
- [weapons/lob-fuse.md](weapons/lob-fuse.md) — the frame a grenade, a TNT or a fire bomb goes off on, and the one a round is armed from
- [weapons/lob-map-edge.md](weapons/lob-map-edge.md) — anything thrown or lobbed goes off at the map's edge, in the air; on the ground there it is held
- [weapons/lob-pig.md](weapons/lob-pig.md) — a thrown lob bounces off a pig without bursting or hurting it, and passes its thrower for ten frames
- [weapons/may-act.md](weapons/may-act.md) — when a pig may press FIRE, aim or be given FIRE by the computer, and what a refused press loses
- [weapons/mines.md](weapons/mines.md) — what a projectile, or a thrown pig, does to a mine in the ground
- [weapons/mortar.md](weapons/mortar.md) — a lob with no gauge fires at full charge
- [weapons/projectile-mark.md](weapons/projectile-mark.md) — a white "!" over a laid mine, a countdown over a burning fuse
- [weapons/projectile-models.md](weapons/projectile-models.md) — a thrown grenade is drawn as `WE_GRE2`, a roller as `WE_ROLL`, a gas grenade as `WE_SMOK2`, a rocket or guided missile as `WE_ROCKT`, an airburst as `WE_SUPAB`, a BIG_GUN's shell as `WE_REMO`, the tank's as `WE_SUPAB` or `WE_BAZZ`, a laid TNT as `WE_TNT2`, all off the map
- [weapons/reachable.md](weapons/reachable.md) — which skills a player can get, and where: kits, crates, mounts and every drop
- [weapons/rocket.md](weapons/rocket.md) — the rocket leaves with `L_ROC` at 100/100, goes off on whatever it touches in effect 0x4B, three orange rings, 50 points over a radius of 1024, and its touch hurts nothing
- [weapons/roller.md](weapons/roller.md) — the roller has no gravity on the ground: it keeps its speed, and floats straight off every edge for nine frames
- [weapons/round-life.md](weapons/round-life.md) — a gun's round flies straight for its life, then falls until something ends it; a flame goes out at its life, with a soft sound
- [weapons/scope-zoom.md](weapons/scope-zoom.md) — the scope creeps in to ×4, or to the first body down an 8192 ray, past ×4 if it is farther; the ground alone never stops it
- [weapons/shell-contacts.md](weapons/shell-contacts.md) — an explosion shoves the rocket and the grenades in flight, never the airburst's shells; a round ends on a laid mine; how much speed a thrown lob keeps off a building, a prop, a crate or a vehicle, and its push on one that moves
- [weapons/shockwave.md](weapons/shockwave.md) — the ace's shockwave throws every pig near it, never the ace
- [weapons/shot-camera.md](weapons/shot-camera.md) — where the camera goes as the shot it rides ends: the follow camera, a piece, or nowhere
- [weapons/shotgun.md](weapons/shotgun.md) — ten pellets, capped and multiplied
- [weapons/sights-sway.md](weapons/sights-sway.md) — down a gun's sights the aim trembles and wanders by itself, worse the longer the key is held
- [weapons/special-ops.md](weapons/special-ops.md) — special ops airlifts the pig to the point aimed at and lets it fall
- [weapons/suicide.md](weapons/suicide.md) — the suicide is seen before it lands, and takes its pig off the field
- [weapons/super-airburst.md](weapons/super-airburst.md) — the super airburst bursts and throws two whole airbursts
- [weapons/super-grenade.md](weapons/super-grenade.md) — the super grenade's end leaves no shot to press, and it bursts childless
- [weapons/target-crosses.md](weapons/target-crosses.md) — in the targeting view an X in its skin's colour stands in the place of each pig: its size, who has one, the blink
- [weapons/throw.md](weapons/throw.md) — a hand throw is heard as the pig: a line or a sniff, a grunt, four steps, a breath on a cold map; no report
- [weapons/trails.md](weapons/trails.md) — every projectile lays the trail its kind carries: the rocket's 0x14 (200 behind a missile), the grenade's 0x15, the shotguns' 0x16, the airburst children's 0x17
- [weapons/tripped-mine.md](weapons/tripped-mine.md) — a mine a round sets off blows at once; a pig's lies half a second first, or sinks in water; an anti-personnel one throws four shells
