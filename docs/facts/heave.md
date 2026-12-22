# The heave

The grunt, the fatigue and the breath of key-frame event 22. The breath and the
sound's own facts are [weapons/throw.md](weapons/throw.md)'s, the counter's
[movement.md](movement.md)'s, the doorway's rows [doors.md](doors.md)'s.

Code: `src/lib/game/heave.ts` (the rows and the arm). Specs:
`unit/heave.spec.ts`, `unit/heaveInBattle.spec.ts`, `e2e/002/audio.spec.ts`.

- `[exe]` **One arm, 0x473BC1..0x473C0F, and it asks nothing**: whatever clip
  carried the event and whatever the pig is doing, a breath at the snout (on a
  cold, night, ominous or sunrise map, from a pig not hidden, 0x4755C9..0x4755E8),
  then 61 `P_EXERT` there at a volume of 40..55 and a pitch of 90..121, then 50 on
  the fatigue. The pitch is drawn first (0x473BEC), the volume after it
  (0x473BF6), both off the exe's one `rand`: here the battle's seeded stream, so
  every machine of a network battle draws alike. `weapons/fire/throw-sounds.md`.
- `[exe]` **Eight clips carry it** (`anim/key-events.js`), once each:

  | clip | what | frame |
  | ---- | ---- | ----- |
  | 7 | a door, in or out | 13 of 54, or the second frame out |
  | 8 | the wind-up of a standing jump | 11 of 14 |
  | 15 | a heavy weapon drawn: 15, 16, 28..32, 34 (`anim/draw-clips.py`) | 15 of 28 |
  | 19 | a grenade or the medicine ball thrown | 10 of 35 |
  | 21 | the trotter, the knife or the sword used | 14 of 48 |
  | 40 | getting to its feet after a flight that bounced | 0 of 51 |
  | 42, 43 | two of the winners' celebrations | 5 of 31, 6 of 34 |

- `[exe]` **A jump off the run does not heave.** With a step forward the launch
  goes straight into the air (0x46C220..0x46C22F); only one from a stand or a step
  back plays clip 8 (0x46C239..0x46C254, `movement/jump.md`), over whatever is
  worn: one asked for while the pig still gets up from the last jump crouches and
  heaves as well (`dressActing`, `src/lib/game/battle/dress.ts`).
- `[exe]` **Nor does a pig in a mount drawing its gun**: `Pig::ReadyWeapon` puts
  the draw clip on a pig in state 0 alone (0x4690D5..0x4690DB), and inside the
  weapon is out at once (0x4691B1..0x4691D2). `src/lib/game/battle/hands.ts`.
- `[exe]` **A clip cut before its row does not heave**: the pump fires a row once
  the cursor has reached it (0x473467..0x473498).
- `[gap]` **Clip 40 is not played yet**: every flight here gets up in clip 10.
  Its row waits in `HEAVES`; #903 owns the clip.
- `[gap]` **A heavy weapon put away is silent.** The exe plays the draw clip
  backward (0x46917C..0x469194), and the weapon channel's pump takes the rows from
  the last back through the same switch (0x473540..0x473576), so putting one away
  grunts and tires as well. No clip is played for it here; #1009 owns the
  put-away.
- `[gap]` **The winners play one celebration each, once**
  (`src/lib/game/battle/ending.ts`); the exe picks among thirteen for ever, #1367.
