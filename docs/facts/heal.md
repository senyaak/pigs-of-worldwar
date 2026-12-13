# Healing

- `[exe]` **The HEALING HANDS (52) take a friend at full health when a status
  is on it — poison, freeze or madness — and heal it for nothing, which takes
  the status off.** The charge is spent, no number floats, the pig sighs, and
  the bar does not say "already well". Only a CLEAN body at its ceiling is
  refused, the charge kept. The deficit test (0x47BD53) is followed by a
  status test (0x47BD57) into the heal path (0x47BD70), inside the 52 arm;
  `Pig::Heal`'s tail clears the status (0x4680A6). `weapons/medic.md` (the
  readers of `[pig+0x3A4]`), `weapons/gas.md`. `lib/game/healing.ts`,
  `unit/healing.spec.ts`.

- `[exe]` **A press of the HEALING HANDS lights `Pig::Fire`'s ten-frame fuse,
  and clip 78 starts on the tenth step after it**: only when the fuse is out
  does the pig update call `Pig::Attack`, which starts the clip (0x46937B,
  0x46DBC3..0x46DBE2, 0x469676..0x469737). **The whole act waits for the
  clip's key-frame event 65, phase 1815 of 4096 — frame 33 of the clip's 74,
  43 steps after the press**: the search for the pig in reach and cone, from
  where the pigs stand then (0x47B8C4), the charge (0x47BD70), P_HEAL
  (0x47BE11) and the points (0x47BF40), all in that step; the clip then plays
  on to its end. Event 65's case in the event switch is the call into the
  fire routine, which runs the skill's arm (0x474DA8). A body that leaves the
  cone, or is healed, before the event is not healed and nothing is spent.
  `weapons/fire/press-camera.md` § How long it lasts, `weapons/healing-hands.md`
  § The arm 0x47B894. `lib/game/healing.ts` (`HEAL_PHASE`),
  `unit/healing.spec.ts`. The press still looks ahead and refuses at once
  when the cone holds nobody to heal, with no clip; the exe plays the clip
  and finds nobody at the event — owned by
  [#341](https://github.com/senyaak/pigs-of-worldwar/issues/341).

- `[exe]` **The MEDIC kit (53) heals the pig that uses it: up to fifty points,
  never past its ceiling, and at full health it still runs when a status is
  on the pig — which takes the poison off.** No cone and no target. A kit used
  at full health with nothing on the pig is spent and only makes its sounds:
  the press's mutter ([pig-voices.md](pig-voices.md)) and P_HEAL. It lands at the END of clip 81, after the ten-frame fuse, and the
  kit is spent when the clip goes on. `weapons/fire/hero-five.md`, 0x47BF48
  (the cap 0x47BF8A, the status gate 0x47BF7C); the spend `skills/notes.md`,
  0x469751; the clip's end `weapons/espionage.md`, 0x473638.
  `lib/game/firstAid.ts`, `unit/firstAid.spec.ts`.

- `[exe]` **The MEDIC DART (17) heals up to forty points, never past the
  ceiling, deals no damage — and then knocks the pig onto its behind as a
  bullet does.** The heal arm jumps into the common tail of
  `Pig::HitByProjectile` past the damage and the hit counter, and the tail
  shoves the pig a rifle round's 48 along the dart's own line and plays clip
  0x27 "Bouncing on B-Hind". `weapons/medic.md` § The DART's heal: the heal
  0x4787F8, the rejoin 0x478970, the shove 0x478AA1, the clip 0x478AC4.
  `lib/game/bullets.ts` (`knockOver`), `unit/bullets.spec.ts`.

- `[deliberate]` **A REFUSED HEAL says so — sound and words — and the
  original says nothing.** The skill-52 arm's failure exits are blank: no
  string, and its one `Sound::Play` is P_HEAL on the success path. The game
  DOES have the machinery — the briefing bar — and its neighbour PICK POCKET
  prints both of its refusals on it with a P_OWW, so the remake follows that
  idiom rather than the heal arm's silence: P_OWW, and one of two lines of
  the remake's own writing (`HEAL_NOBODY` / `HEAL_ALREADY_WELL` in
  `ui/battle.ts`). Play asked for it. The 0x47c6f0 an earlier pass cited as
  "the heal arm's failure exit" is pick pocket's; corrected in place.

- `[play]` **The MEDICINE BALL bursts as a CLOUD, not row 4's ring.** The row
  is read and validated (`effects/notes.md`), and its ring — the only one with
  age step 1 — runs a hundred frames to 7520 units, three times past the heal
  field. Play remembers a gas-like cloud and threw the ring out; the cloud's
  own numbers are `[CHECK — remake]`. `lib/game/effects.ts`, `HEAL_EFFECT`.
