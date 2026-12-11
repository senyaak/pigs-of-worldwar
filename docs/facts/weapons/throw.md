# What a hand throw sounds like: the pig, never the grenade

A grenade thrown by hand is heard as the pig that throws it: a line or a sniff
at the press, a grunt and four footsteps in the throwing clip, and on a cold
map a breath. The grenade itself leaves the hand without a sound. This holds
for all nine hand-thrown skills, 19..22, 24..27 and 33.

## The grenade makes no report

- `[exe]` **The fire arm plays nothing.** The fire table 0x47CF8C sends 19..22,
  24..27 and 33 to one arm, 0x47B1CA..0x47B2C3, and no path from it calls
  `Sound::Play`, callee into callee. The 40 `L_MINETR` once read there is
  0x47B2F6, in the mines' arm. `weapons/fire/throw-sounds.md`,
  `weapons/fire/bazooka.md`. Code: no entry for them in `BARREL_SOUND`
  (`src/renderer/src/audio/battle.ts`), so a `fired` of a lob plays nothing
  (`src/renderer/src/audio/battleAudio.ts`). Spec: `unit/barrelSounds.spec.ts`,
  and end to end in `e2e/002/audio.spec.ts`.
- `[exe]` **37 TNT makes none either.** The arm for 37 and 38,
  0x47B3B1..0x47B455, calls `Sound::Play` nowhere; the 35 `L_ARTIL` once read
  for TNT is 0x47B499, the BIG_GUN's arm. `weapons/fire/bazooka.md`. Spec:
  `unit/barrelSounds.spec.ts`.

## At the press

- `[exe]` **19..22 and 24..27 say the pig's next attack line**, the one a shot
  and a swing say (`Pig::Fire`'s arm 0x46946D, the call at 0x46949C;
  [../pig-voices.md](../pig-voices.md)). For a thrown weapon the press is the
  gauge's release. `weapons/fire/throw-sounds.md`. Code:
  `src/lib/game/pressVoice.ts`, called by `src/lib/game/attack.ts` (`arm`).
  Spec: `unit/pressVoice.spec.ts`, `e2e/002/audio.spec.ts`.
- `[exe]` **33 MEDICINE BALL sniffs and says no line**: its arm 0x4694C5 plays
  sound 0x56, `P_SNIFF`, at volume 100 and pitch 100 at the pig (0x4694F4).
  Code: the `sniffed` event of `pressVoice.ts`, the cue `sniff`. Spec:
  `unit/pressVoice.spec.ts`, `unit/barrelSounds.spec.ts`.

## In the throwing clip

All nine take clip 19, "Using Grenade", 35 frames. Its key-frame rows
(`anim/key-events.js`): event 22 at frame 10, a footstep with the release at
frame 14, and footsteps at frames 27, 31 and 34.

- `[exe]` **At frame 10 the pig grunts**: event 22's arm plays 61 `P_EXERT` at
  a volume of 40..55 and a pitch of 90..121 (`0x28 + (rand & 0xF)`,
  `0x5A + (rand & 0x1F)`, 0x473C0A). `weapons/fire/throw-sounds.md`. Code:
  `src/lib/game/heave.ts` (the `exerted` event), the cue `exert`. Spec:
  `unit/heave.spec.ts`, `unit/barrelSounds.spec.ts`, `e2e/002/audio.spec.ts`.
- `[exe]` **The same arm adds 50 to the pig's fatigue**, `[pig+0x1B8]`
  (0x473C0F; [../../../src/lib/game/exertion.ts](../../../src/lib/game/exertion.ts)).
  Spec: `unit/heave.spec.ts`.
- `[exe]` **On a cold, night, ominous or sunrise map it breathes out a puff at
  the snout**, effect 0x10: the arm's emitter call 0x4754F0(0, 0, 5) builds
  it only while the battle's `[game+0x328]` is set (moods 0, 2, 3, 4, 5 and 7,
  the same byte that stands pigs in the cold idle) and the pig is not hidden
  (0x4755C9..0x4755E8). It is built at bone 2, the head, plus (150, 0, 0)
  (0x47561F), before the grunt, and the grunt plays from that point.
  `weapons/fire/throw-sounds.md`, `effects/coloured-puffs.md`. Code:
  `snoutBreath.ts` (the `breathed` event), drawn by
  `src/renderer/src/three/hurtSmokeArt.ts`. Spec: `unit/heave.spec.ts`, on the
  canvas in `e2e/002/hurt-smoke.spec.ts`.
- `[exe]` **The breath is the hurt pig's grey puff with a drift**: effects
  0x10 and 0x26 share their Init and update arms (0x488C57, 0x48AB3D), five
  particles on five frames; the breath's set off about 10 a frame along the
  ground, at the emitter's yaw (0x487780..0x48789A, Init's 20/256).
  `effects/coloured-puffs.md` § One Init arm, one Update arm. Code:
  `puffDrift` in `src/lib/game/hurtPuff.ts`. Spec: `unit/heave.spec.ts`,
  `unit/hurtPuff.spec.ts`.
- `[exe]` **The breath drifts mirrored**: the emitter's yaw is `0x1000 − h`
  where the pig's heading is `h`, so a pig facing along the map's x breathes
  forward and one facing along z breathes back through its own head. A defect
  of the exe, built as the exe has it ([../exe-fixes.md](../exe-fixes.md)).
- `[exe]` **The four footsteps are the ground's**, each the hoof's file over
  the sand layer, as every footstep is (`FOOTFALLS[19]` in
  `src/lib/game/footsteps.ts`). Spec: `e2e/002/audio.spec.ts`.
- `[gap]` **Event 22 is authored on seven other clips** — 7 getting into a
  vehicle, 8 the jump's start, 15 drawing the heavy weapon, 21 the sword or
  knife, 40 getting to its feet, 42 and 43 two celebrations
  (`anim/key-events.js`) — and the same arm would grunt, tire and breathe on
  each. Only clip 19's is built; the rest is #773.

## After it has left

- `[exe]` The first sounds are the projectile's: a gas grenade starts `BG_GAS`
  at frame 15 of its flight ([gas.md](gas.md)), and a bounce plays `I_PICKUP`.
  `weapons/fire/throw-sounds.md`.
