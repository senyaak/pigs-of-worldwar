# HIDE and PICK POCKET

- `[exe]` **HIDE (55) turns the pig into a BUSH, and PICK POCKET (54) takes
  the WHOLE slot.** 55 goes off as the skill menu takes it, with no FIRE
  ([../turns.md](../turns.md)). The disguise is a real decoy prop — nearest disguisable
  model within 8192, CRATE4 fallback; at High Detail the trees and bushes are
  not on the list, so the pig passes for a cactus near enough, or for the crate
  ([../detail-level.md](../detail-level.md)) — the hidden pig is untargetable, off
  the plate, the blip and the picture, a blade on it KNOCKS ON WOOD for
  nothing but a low squeal ([../battle-sound.md](../battle-sound.md)), the cover drops in the pig's own next turn, when its card is over
  ([../turns.md](../turns.md)), and the enemy's spies
  start every battle hidden. The theft is the heal's cone with a looser
  filter (allies and corpses qualify), a random whole slot, a laugh, and a
  14-slot append cap under which loot silently vanishes — the exe's own
  off-by-one, kept. `lib/game/hide.ts`, `pickpocket.ts`;
  `weapons/espionage.md` in the disasm repo. The decoy is REAL COVER
  (`weapons/hidden-pig-hit.md`): every disguise holds 20 points, crate, bush
  or tree, because `SetHidden` overwrites the model's table health with 0xA00
  (0x47D3D4), and a crate disguise gets 10 points back once, the first time a
  hit leaves it standing (0x48DBAE..0x48DBF8). The hidden pig's body is out
  of the physics (0x47D3B6), so nothing reaches the PIG: a shot, a dart, a
  flame or a fire-rain droplet stops on the decoy with its row's amount whole
  (0x43832D → 0x48D990) — each pellet or round a hit of its own, no ×5 — and
  a BLAST's sweep finds the decoy and not the pig (the candidates skip the
  bit, 0x406A3F; the decoy's effect arm runs the falloff onto itself,
  0x48EB2E). The hit's whole number floats over the decoy (0x48DAFB). The
  hit that wears it out passes the pig only its left-over, cut to whole
  points, as plain damage (0x48DB4E): no knock, freeze, heal, smoke, throw or
  squeal; the decoy goes in a small puff (effect 6) when the pig took a
  left-over, otherwise in grey smoke (effect 0x3E), and the pig is revealed.
  The medic dart does nothing at all (0x48D9AB); the tranquilliser dart
  breaks a fresh decoy exactly and the pig is revealed unhurt and awake. The
  GAS touches NOBODY: the hidden pig's body is out of the physics
  (`[body+0x44] & 1`, the sweep's own first test at 0x406AEA) and the
  decoy's effect arm excludes the status-gas ids 0x5C..0x61 — a bush does
  not breathe, so do not "fix" gas to poison a hidden pig. Both
  clips go on ten frames after the press (0x46937B, 0x46DBC3), the charge
  spent there (0x46975E). `unit/pressFuse.spec.ts`. The disguise
  lands at the END of the gesture clip (81), the exe's own shape — it hid
  at the press for a while (`[deliberate]`) and play revoked that. The
  clip's sound is DECODED (anim/audio-events.md): a fatigue-gated breath at
  phase 1078 (silent here — fatigue is not modelled, and a fresh pig's is
  silent in the exe too) and a COIN-FLIP FART at phase 2310 (P_FART1-3,
  half the plays silent), with a green puff off the rump
  ([gas.md](gas.md) § 25 MADNESS). `[exe]`. The decoy is a breakable on the
  object list, so 34 HOMING MISSILE's snap meets it, at the centre of its
  box, which stands on the hidden pig's floor; the pig itself, on the same
  spot, is taken first ([homing-missile.md](homing-missile.md),
  `weapons/espionage.md` § Where the decoy stands). `[exe]`
- `[exe]` **What a blast or a round meets is the disguise's own box**, where it stands
  and turned as it is, and never the pig's 160 × 320 × 160 (0x47D3B6, 0x406A3C,
  0x4381F0..0x43854C). It is the box its kind is built with (`objects/breakable-box.md`,
  0x48D2CB): a crate is 192 wide, 192 tall and 256 long, its length along the way the pig
  faced when that is along the world's x or z; a round 193 over the ground passes over it.
  A `TREEG` is 704 tall, a `CACTUS` 128 across, thinner than the pig. A blast is caught a
  square past that box, and its falloff runs to the box's middle over its own corner
  radius, the share taken uncut (0x48EB2E, 0x48CC40..0x48CC4F): a grenade 1024 from a
  `TREEG`'s middle takes 17 off it, where a pig would lose 13. `lib/game/disguise.ts`,
  `lib/game/decoyBox.ts`; `unit/disguiseBox.spec.ts`.
- `[exe]` **A thrown lob bounces off the disguise, and a contact round or a missile goes
  off on it** (`weapons/fire/walk-into-lob.md` § The lob against a decoy). Whatever
  bounces off a prop comes off a disguise the same way, at the disguise's box: the
  disguise does not move and loses nothing, and the fuse runs on (0x413192..0x4131EF,
  0x4382EB..0x43832D). Over 10 a frame, and more than 3 frames after its last, it clunks
  as off any object (0x43837B..0x4383DA); off a pig in sight it is silent. A contact
  round that is armed, the jetpack's pack and the two missiles go off there (0x438462,
  0x438481), and a laid charge coming down on one is stilled on top of it (0x4384DF). A
  shell over a crate flies on through the place where the pig would be. How much speed a
  lob keeps is a prop's ([#1581](https://github.com/senyaak/pigs-of-worldwar/issues/1581)).
  `lib/game/bodyTouch.ts` (`disguisesTouched`), `lib/game/lobs.ts` (`settle`);
  `unit/lobMeetsDisguise.spec.ts`.
