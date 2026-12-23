# The animals

The birds, bees, butterflies and fish of the exe's animal class (0x4BC4D0,
update 0x438920). The reading is `objects/animals.md` in the disasm repo; the
START OF GAME that sends the fliers in is `turns/pregame-card.md` § PLAY THIS
LEVEL.

`lib/game/animals.ts` is the birth and the battle's start
(`unit/animals.spec.ts`); `lib/game/birdFlight.ts` a bird's frame
(`unit/birdFlight.spec.ts`); `lib/game/hoverFlight.ts` a bee's and a
butterfly's, and `lib/game/animalSeek.ts` what they go to
(`unit/hoverFlight.spec.ts`, `unit/animalSeek.spec.ts`);
`lib/game/fishLeap.ts` a fish's (`unit/fishLeap.spec.ts`).
`lib/game/animalFlock.ts` holds them all and steps them a whole exe frame at a
time, `lib/game/animalThings.ts` reads what a bee may go to off the battle,
and `lib/game/battle/animalGate.ts` says when a fish may leap
(`unit/animalFlock.spec.ts`). The scene draws them (`three/animalArt.ts`, the
snapshot's `animals`; `e2e/002/animals.spec.ts`).

## Where they come from

- `[exe]` **A map's first two FISH records are fish, hidden in the water;
  every FISH record up to the 32nd is a point a fish leaps from.** `Map::Load`
  makes an animal of the first two and hands the 3rd to the 32nd to the point
  list, each fish's constructor adding its own (0x4A5A87..0x4A5B31,
  0x43882D..0x438854). No FISH record is drawn where it stands
  (`isFishRecord`, three/props.ts). 292 records on 13 maps.
- `[exe]` **START OF GAME sends ten rounds of a bird, a bee and a
  butterfly**, on one machine only (`[game+0x320]`, 0x496A19..0x496A21): as
  the battle opens, and on a generated level as PLAY THIS LEVEL closes its
  card, with none about under it ([generated-level.md](generated-level.md)
  § The pregame card).
  Each round takes a point of its own on the map's edge: a coin for the side,
  ±0x3700 on it and `rand % 0x7BFE − 0x3DFF` along it, at the highest ground
  plus 0x200..0x3FF (0x496A2F..0x496AAE; the loop's back edge at 0x496BAF is
  0x496A2F, `objects/animals.md` § Where an animal comes from). The round's
  three share the point.
- `[exe]` **The training ground and a cold map get the birds alone**
  (`[0x5207A8]`, `[game+0x328]`, 0x496AF1..0x496B0E).
- `[exe]` **They roll the exe's `rand()` with the exe's masks**: the animals
  draw on every frame, a bee on every frame of its own. The draws come from the
  animals' own stream, seeded off the battle's seed (`animalSeedFor` in
  lib/game/engine.ts), which leaves the battle's seeded stream as it was.

## The bird

- `[exe]` **32 a frame along its yaw, at the height it came in at**
  (0x438BD5); within 0x200 of its target on x and on z it takes another on
  the 512 grid, `((rand % 0x30) − 0x18) << 9`, and does not move that frame
  (0x4389C7..0x438A8B).
- `[exe]` **It always turns the same way**: off course by more than 0x30 its
  turn count steps and its yaw grows by a quarter of it, whichever side the
  target is on, so a bird circles in to its target; the bank follows the
  count up to 0x80 and the model rolls by four times it
  (0x438A8C..0x438BB5). On course again the count is 0 and the bank falls by
  4 a frame.
- `[exe]` **The wings** beat at 3, 6, 9 and 12 of a frame count, one time in
  four a second beat, else a glide to 80; held still while it turns hard
  (0x438951..0x4389BE). The BYRD22 frames draw as BYRD2: a defect of the exe,
  built so, with the patch `birdWings` switched off
  ([exe-fixes.md](exe-fixes.md)).

## The bee and the butterfly

- `[exe]` **A bee flies 64 a frame at its target, a butterfly 32**, turned
  along it; the butterfly swaps BUTTFLY and BUTTFLY1 every frame
  (0x4390D1..0x4390E7, 0x43929B..0x4393E9).
- `[exe]` **The height moves 32 a frame toward the target's**, never under
  0x100 over the ground, and the body jitters `rand & 0x3F` off it
  (0x4393EC..0x4394B3).
- `[exe]` **Arrived** (within 0x40), one time in 32 it looks for something;
  else it wanders 0x200 on at a random angle, drifting ±0x20, or 0x200 past
  the thing it follows and 0x100..0x17F over it (0x439164..0x439296).
- `[exe]` **What it looks for** scores the world list in its order: an
  outhouse 45, a dead pig's boots 15, a pig 15, 25 for the computer's in a
  game of one, +10 when not the pig on turn, less every point of health over
  30; a pig out of the battle or waiting scores nothing. Every score not 0
  takes `rand & 0x3F`, and the first of the highest is kept
  (0x4395C0..0x439689). A thing no other animal holds is claimed and
  followed; one another holds is visited once; nothing scored, and nothing
  held, a random spot 0x100..0x17F over the ground (0x4396AA..0x439860).
- `[exe]` **A thing gone takes its follower's hold with it** (the object
  destructor, 0x4A7F24..0x4A7F31).

## The fish

- `[exe]` **One frame in 128, in a mode that lets it, a fish leaps** from a
  random point — a busy one traded for the next, the last for the one before
  — 16 over the water, straight up at 64..95 a frame, on a random yaw
  (0x438C88..0x438E38). Under plain gravity and the integrator's drag of a
  128th a frame (lib/game/freeBody.ts) a leap lasts 14..20 frames and peaks
  some 240..490 over its start; the note's 200..450 leaves the drag out.
- `[exe]` **It tumbles 0x20 a frame about two axes**, and under the ground it
  is stilled and hidden, with FT_WATER at 20 and pitch 125..156 and effect
  0x1F, the landing dust's row 5, at its point (0x438EF7..0x4390CB; the event
  `fishLanded`, `FISH_SPLASH_EFFECT` in lib/game/effects.ts).
- `[exe]` **The modes** are 6..11 and 18 (0x438CA3..0x438CD1). The pauses
  step no world, and the remake has no mode 18; what is left is the turn
  being played, not spent or spent with the pig's clip still running
  (`animalGate`).
- `[gap]` **Any other mode on a frame `[0x537FC0]` is 1** lets a fish leap too
  (0x438CD3). Not built: the remake keeps no one "something moved" flag; the read is
  senyaak/pigs-disasm#958.
- `[gap]` **Effect 0x3D at the leap** (0x438EA6..0x438EDF): its Init arm 0x489172 is not
  read, so nothing is spawned there; the read is senyaak/pigs-disasm#959.

## What touches them

- `[exe]` **Nothing.** The constructor takes every animal out of the physics
  (0x4387A2, `lib/game/bodiless.ts`, `unit/bodiless.spec.ts`), and the
  search marks nothing for them (`lib/game/searchMarks.ts`). The remake's
  animals are no body and no target at all.
