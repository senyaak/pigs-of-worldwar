# The battle's sound

Where each of the battle's sounds is heard, and what it plays that no event on
the field causes.

## Where a sound is

Every effect of a battle is played by one call, `Ears.play`
(`src/renderer/src/audio/ears.ts`), which does what `Sound::Play` (0x43A9D0) and
the panned entry 0x43A780 do, in their order, and hands the bank a volume, a pan
and the channels to look on. `[exe]` `anim/audio-events.md` § Where the sound is;
the arithmetic is `audio/placing.ts`.

- **The speech duck**: while a pig's, the sergeant's or the instructor's line is
  up, a volume is cut to three quarters, rounded down, at least 1, before the
  falloff (0x43AB2D..0x43AB5D; 0x43A8B9..0x43A8E7 in the panned entry;
  0x43C48E..0x43C4B7 when a sounding one is set again). It is taken once, when
  the sound starts or is set: a line that ends does not lift what is in the air.
- **The falloff** is a percentage of the volume by the distance from the CAMERA,
  heights included: 100 at the camera, 75 at 8192, 62 at 10000 units, 0 from
  16384 on — `d² × 0x4E1FA955 >> 45` held to 10000, then `(10000 − that) / 100`
  (0x43ADA5..0x43ADDA); the volume handed on is `volume × factor / 100` toward
  zero (0x43AE0B..0x43AE2C).
- **The pan** is `−100 sin(bearing − camera yaw)` in 4096ths of a turn, made
  whole toward zero (0x43AE51..0x43AE86), and the middle for a sound the
  distance silenced (0x43AE29). A sound on the right of the screen is in the
  right speaker (`library/handedness.md`). The pan setter holds it to −100..100,
  takes ×40 as DirectSound's hundredths of a decibel off one side, and snaps
  past ±3500 to that side silent (0x43CA6F..0x43CAD6). The remake plays it as
  the two channels' gains of a stereo merger (`panGains`, `audio/voice.ts`).
- The MONO sound mode, which centres every pan (0x43CA96, `anim/sound-mode.md`),
  is not held by the remake yet (#983).
- **A sound that rides** its object — argument 7 of the call — is placed again
  every battle step, the object and the camera as they then stand, from the
  volume it has after the duck (0x43CBB0). It takes its object's one handle as
  it starts (0x43AD01), and the end of any sound that rides the object frees it
  (0x43C912..0x43C919): a mad pig shrieks only with it free (0x46D371). Every
  other keeps what it started with, whoever moves.
- **The channels** (`audio/channels.ts`) are the exe's twenty-four, one set for
  the whole app:
  - 0..3 for what is started once and goes on — the tick, an airship's drone, a
    canister's hiss — and 4..11 for the other positional sounds. The first idle
    one is taken, and with none idle the new sound is DROPPED (0x43AA0C..0x43AA89,
    0x43AAF5).
  - 12..23 are a ring for everything else. A new sound takes the channel at the
    cursor and stops what is there, unless that has a higher priority than its
    own, when the next is tried; after twelve it is dropped (0x43AAA9..0x43AB18).
    Two sounds have a priority at all, 1: a gibbed body's `I_STAB` and `P_FART2`.
- **The loudness** of a volume is silence under 10 and
  `(volume − 100) × 35` hundredths of a decibel from there (0x43DFBE..0x43DFDA,
  `loudness`): −31.5 dB at 10, −17.5 dB at 50, −14 dB at 60. The MASTER and SFX
  levels are taken into the volume BEFORE the curve, each rounded toward zero
  (0x43DF60..0x43DFBD, `mixed`), so either at half takes 17.5 dB off a full
  volume and the faint sounds fall silent first. `effectLevel`
  (`audio/mixer.ts`) is the one place it is done, for the front end's effects and
  the pause menu's click too; a knob moved is heard by what is already sounding.
  Speech and music are not effects and keep their own gains.
- **A pig's spoken line** is placed with the same falloff and pan, again every
  battle step, but its loudness is the speech mixer's, with no effects knob
  ([pig-voices.md](pig-voices.md) § A pig's line is heard from the pig).

**Which sound is placed how** is its call site's own, and `Cue.place`
(`audio/battle.ts`) says it for each; `[exe]` `anim/sound-placement.md` has every
site's arguments.

| place | channels | what |
| ----- | -------- | ---- |
| at a point, once | the ring | most: steps, thuds, grunts, hits, a machine gun's rounds, the wreck's bang, a driven hull's splash |
| at a point, once | 4..11 | a projectile's explosion, a report that fires once, the healing hands, the laugh, the airlift's whistle, a hull's clang, a drowned corpse's splash, a mine laid |
| riding the pig | 4..11 | the jump, the landings, the turn's hum, a sick pig, the slip, every pain squeal but a bullet's, the mad shriek, the flame burst, the homing target's squeal |
| riding its maker | 4..11 | the gun's motor, a vehicle's engine and its turret's motor |
| riding its maker | 0..3 | the airship's drone, a canister's hiss |
| nowhere, its own pan | the ring | the plane, the clock's run-out |
| nowhere, its own pan | 4..11 | the weapon menu, all of it at 100, hard right |
| nowhere, its own pan | 0..3 | the clock's tick, pan 50 |

`unit/ears.spec.ts`, `unit/channels.spec.ts`, `unit/voice.spec.ts`,
`unit/soundPlacing.spec.ts`, `e2e/002/audio.spec.ts`.

## A bang shakes the camera

`[exe]` It is the sound that shakes it, `E_1` or `E_1000P` and no other, as it is
placed, by how far off it is (0x43ADDD..0x43AE06, the one caller of 0x4A0520). The
volume asked for makes no difference. A bang dropped for want of a channel does not
(0x43AAF5); nor does a blast that plays neither. How hard, and what each view makes
of it, is [camera.md](camera.md)'s. `audio/ears.ts`, `three/battle/soundWorld.ts`;
`unit/soundLevels.spec.ts`, R7.

## The squeal, by what struck

One of `P_SQUEA1` and `P_SQUEA2` on a coin. A bullet, a blade and a hull get it out of a corpse too; a droplet does not (0x477E37..0x477E4B), nor out of a pig in the air (0x477E1A). `[gap]` In the exe a blast gets it out of a corpse still lying (0x477CE2..0x477D87); here that corpse is thrown in silence.

| what struck | volume | pitch |
| ----------- | ------ | ----- |
| a bullet | 100 | 100 (0x478885) |
| a blade | 90 | 100 to 115 (0x476097) |
| a fire-rain droplet | 100 | 100 (0x477EA5) |
| a blast, gas, poison, madness, a hull | 70 | 100 (0x477D87, 0x4779F5, 0x477B04, 0x477C12, 0x47843F) |
| a blade knocking on a disguise, beside the wood | 40 | 90 to 121 (0x47612F) |

`[exe]` all of them. `audio/battle.ts`, `audio/battleAudio.ts`;
`unit/soundLevels.spec.ts`, R4 and R5.

## In and out of the water

`[exe]` The acting pig going into the water and coming out of it is `FT_WATER` at
100/100, at the pig (in, 0x470272; the step ashore 0x46BE16 and the lift off
0x46BF86; `water/splash.md`). `waded`, `audio/battle.ts`; `unit/soundLevels.spec.ts`,
R2. One that lands there under a canopy is heard once: the landing's own sound is that
one (0x471C19, 0x470272), so the change of the water is not heard after it
(`BattleSounds.listen`; `unit/pilotSplash.spec.ts`).

`[exe]` A projectile's contact is `FT_MUD` as it skims (0x437E5D), `FT_WATER` as it is put
out (0x437CF3) and nothing as it rises (0x437E68). `I_SPLASH` is never a projectile's: it is
a wet death's (0x468AA3) and a driven hull's (0x49DC6D). `skimmed`, `doused`;
`unit/lobSkim.spec.ts`, `unit/guided.spec.ts`, `unit/homing.spec.ts`, `unit/jetpack.spec.ts`.

## A round arriving

`[exe]` `weapons/fire/hit-by-projectile.md` § The sounds, `anim/moment-sounds.md` § The
grenade's bounce. Each at the point where the round is, once.

| where | what is heard |
| ----- | ------------- |
| dry ground | `I_BULIT1` at 100/100 (0x4380FC), a dart's too; a flame and the 15 ROCKET have none |
| a building, a vehicle, a thing of the map | `I_BUILD` at 100/100 (0x438371) |
| a pig | `P_SNORT1` at 100/100 (0x47890C), then `I_BULIT1` at 100 and a pitch of 0 to 7, rolled each time (0x478925..0x478939), beside the squeal |

- In a pig a flame, a tranquilliser dart and every round of a machine gun are heard, one
  that takes nothing too. A shotgun's pellets are for the first of the shot in that pig alone
  (0x4788CF..0x4788EA), and a medic dart is not heard (0x47880C).
- Pitch is a percentage of the recorded speed, held at 100 Hz at the least
  (0x43CB73..0x43CB86; `audio/voice.ts`), so the second sound in a pig is a low rumble: the
  exe's defect, kept ([exe-fixes.md](exe-fixes.md)).

`roundGrounded`, `roundInPig`, `shotLanded`; `unit/roundSounds.spec.ts`, `unit/voice.spec.ts`.

## The turn clock's tick

`src/lib/game/battle/clockTick.ts` says which tick sounds and at what level,
`src/renderer/src/audio/clockTick.ts` plays it; `[exe]` `anim/clock-tick.md`, the
block 0x4907E6..0x490960, run once a battle step.

- **S_CLOCK loops from 15 s left**, to the right of centre (pan 50) and not
  placed in the world (0x4908F2..0x490924). With `L` hundredths left its volume
  is `(1500 − L) / 5`, at most 100 (0x49082D..0x490875), so it is first heard at
  14.5 s and is full at 10 s; its pitch is `100 + (500 − L) / 10` over the last
  5 s (0x49087E..0x4908A9), up to 149. Both are rounded down.
- **The run-out** stops it and plays P_BOUNCE once, at 100, pan 50, pitch 130
  (0x48FFF9..0x490050).
- **What stops it for good**: the clock's hold going up (0x490807) — the press
  of FIRE for a skill that keeps the hold to the end of the turn, a blow on the
  acting pig — the handover (0x48F53F) and the battle's end (0x47E466).
- **What it starts over from**, from the top of the file at the level of the
  time left (0x4908E8..0x490929): the hold let go again by a mine, 52 HEALING
  HANDS, 54 PICK POCKET or 50 JETPACK; a charge's last four seconds; and the
  pause in a PLAYER's own turn (0x4907F5). The pause in a COMPUTER's turn only
  silences it, and CONTINUE carries the same tick on (0x4903C1, 0x490402,
  0x43A701); it runs on unheard meanwhile, muted on its kept channel with every
  world sound, and comes back where it has got to ([pause.md](pause.md)).
- **53 MEDIC and 55 HIDE** stop it for one step and it sounds on, at a level
  that follows the clock, to the next turn: the menu's SELECT fires them, and
  the press that raises the hold is never passed (0x4942A2..0x4942C9,
  `turns/clock-hold.md` § 53 MEDIC and 55 HIDE; [turns.md](turns.md)). The
  computer's own 55 stops and restarts it on one step (0x4906A7).
- Going into or out of a building or a vehicle (60, 61) does not touch it.
- It plays on every side's turn, and is ducked like any other sound while a line
  is up (0x43C48E..0x43C4B7).
- **A laid charge's fuse is silent**: 37 TNT and 38 SUPER TNT play nothing while
  they burn (0x4369E3, 0x436A62, `weapons/laid-charge-rest.md`). The tick over a
  charge's last four seconds is the turn clock's.

`unit/clockTick.spec.ts`, `e2e/002/turn-clock-tick.spec.ts`.

## The ambience

`src/renderer/src/audio/ambience.ts`, `[exe]` `anim/ambience.md`, the routine
0x491B00, run once a battle step (25 a second, [time.md](time.md)).

- **Three families, three counters**, all −1 when the battle is built
  (0x48F3B4..0x48F3C2): the beds `AMB_1D`/`AMB_2D`, the large guns
  `BATT_L1..3`, the small guns `BATT_S1..3`. Each step tests ONE counter, the
  first that is due, in that order: the beds past 250 steps (0x491B0A) then 1 in
  16 (0x491B2D), the large guns past 100 (0x491C1F) then 1 in 2 (0x491C32), the
  small past 125 (0x491D2D) then 1 in 2 (0x491D40). The counter tested is zeroed
  whether its coin fell or not (0x491C13, 0x491D21, 0x491E2E), and then all
  three step (0x491E35..0x491E43). On average a bed every 2 min 41 s (never
  closer than 10.04 s), a large gun every 8.1 s (4.04 s), a small one every
  10.1 s (5.04 s).
- **One play**: the file `rand & 1` of the beds or `rand % 3` of a gun family;
  the volume 25..40 (0x491BF3..0x491BFB), 62% of it after the falloff of its
  10000 units, so 15..24, and three quarters of that first while a line is up;
  the pitch 90..105% for a bed (0x491BE9..0x491BF0) and 90..121% for a gun
  (0x491CEF..0x491CF6); the pan of a bearing rolled at random round the camera
  (0x44E620 at 0x491B55), held for the whole play. The bearing is rolled
  relative to the camera's yaw: the exe's world bearing is uniform and
  independent of the yaw, so the pan is the same.
- **It counts the battle's own steps** (`snapshot.step`, 60 a second, turned
  into the exe's 25), so whatever stops the battle stepping holds the counters
  where they are: the pause, and the battle being left — the exe skips the
  routine in modes 7..9 and 17..20 (0x4907BD..0x4907DD, 0x48FCCE..0x48FCF0)
  without stepping the counters. The end of the game's beat, mode 2, runs it,
  and so does the remake's.
- **What ends one**: its own end; the pause opening, which cuts it for good —
  the exe releases the 2D channels and gives back only the others on close
  (0x43A5F0 at 0x491FB0, 0x43A6D0); the battle's end (0x43C430 at 0x47E466).
- The roll is the wall clock's 15-bit one, never the battle's stream: the
  ambience is not simulation.
- A play is on the 2D ring like any other, so twelve newer ones cut it
  (0x43AAB9..0x43AB18).
