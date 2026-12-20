# P2. THE SOUND BANK, IDENTIFIED BY EAR — 2026-08-21: the night ambience left

Ninety-nine entries and the exe names them by NUMBER, so what a file IS was
always a guess from its name. Play walked all thirty-seven that are neither a
footstep nor a pig and said what each one is; the table lives where the wiring
is (`src/renderer/src/audio/battle.ts`, above `BATTLE_SOUNDS`) with the
measured length beside each.

**SETTLED, after every effect in the install was heard**: there is **no
burning fuse in the game**. Play walked the battle bank's ninety-nine, then
the pig's own forty-one, then the front end's — and the front end is the only
other place with effects in it. `hiss1` is hydraulics or gas escaping,
`Sparks02` is electricity, `Steam001` is steam, `Crunch` is the menu's "you
cannot press that": all of it is the machine.

The arithmetic closes: 2019 audio files, 1823 of them speech and 31 music,
leaving 165 — the battle's 99, the front end's 64, and two orphaned night
ambiences. A sweep for embedded WAVE headers across every other file in the
install came back empty. And a MEASUREMENT agrees with the ear — ranked by
noisiness against steadiness of envelope, the only three hisses in the game
are `BG_GAS`, `hiss1` and `hiss2`, and all three are placed elsewhere.

And the exe plays nothing while a laid charge burns
(`weapons/laid-charge-rest.md`, 0x4369E3, 0x436A62): the fuse is silent. Every identification is written up above `BATTLE_SOUNDS`
(`src/renderer/src/audio/battle.ts`).

**How to hear any of it** (all installed from the app's own start, no mission
needed): `pow.sfx.next(undefined, false)` steps all ninety-nine in bank order,
`pow.sfx.next()` steps only what is not yet placed, `pow.sfx.left()` says
what that is, `pow.sfx.walk(filter, { fresh })` does it hands-free paced by
each sample's own length, `pow.sfx.file('FESounds/hiss1.wav')` plays anything
in the install by path, and `pow.sfx.queue([...paths])` points the stepper at
a shortlist. `pow.sfx.set('clockOut', 'NAME')` rebinds a moment live.

## What is still open

- **Two loose ends the bank sweep turned up**: `Audio/AMB_1N.wav` and
  `AMB_2N.wav` — the NIGHT ambience pair — are indexed by nothing, because
  `sfxnight.srl` is byte-identical to `sfxday.srl` and names the DAY pair. And
  thirty-seven `FESounds/Indu0NN.wav` are in the folder and in no bank, two
  of them named "Looped".
