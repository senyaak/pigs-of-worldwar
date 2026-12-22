# A DOUSED LOB'S MARK: the countdown stays, frozen, and sinks with the lob

Left open by senyaak/pigs-of-worldwar#269, read in senyaak/pigs-disasm#166
(`weapons/fire/water-douse.md` § While it sinks;
[../facts/weapons/projectile-mark.md](../facts/weapons/projectile-mark.md)).

## What the exe does

- **The figure stays over a doused lob, frozen at the douse.** The sink is the
  update's first arm and returns before the per-state timer and the state
  switch (0x435F8E..0x435FF0), so a lob doused in state 1 stays in state 1
  and its timer does not move; the draw prints off the state alone
  (0x45E281..0x45E290). The figure is `(fuse − timer) / 25 + 1` (0x45E2D5)
  with the timer where the step before the douse left it: a grenade with fuse
  153 doused at timer 60 shows 4 in every picture of the sink.
- **It goes down with the lob.** The anchor is 100 over the body's centre
  (0x45E2CE) — 100 in the remake's heights too — and the body goes down 32 a step
  (0x435FC5..0x435FE0), 16 in the remake's.
- **It stays full white while the lob's model fades.** The figure's colour
  bytes are all 0xFF (0x45E2A8); the model's alpha is the sink count times 5
  (0x45E1DD..0x45E1F7), 120 down to 5.
- **It is gone at the 25th sink step, the lob at the 26th.** The douse step is
  the first: steps 1 to 24 carry the figure; at the 25th the count reaches 0
  and the state becomes 6 (0x435FF0), which the draw sends past the text; at
  the 26th the whole update runs, state 6 finishes the lob (0x43614C) and it
  is deleted in that step.
- **Nothing sets it off.** The fuse is never tested during the sink, so a
  fuse that would run out does nothing, and the quiet flag sends the
  destructor past every blast (0x4328C1..0x4328C9). A second FIRE press
  cannot set it off: the douse clears the flag the hand-detonate is entered
  on (0x437D44).
- **A lob doused in state 0 shows nothing**: it stays in state 0 — a
  grenade's first 3 steps — for the whole sink.

## What the remake does, and the build

`lobMark` in `lib/game/projectileMark.ts` returns nothing for a doused lob,
because the remake's douse stops the fuse (`lib/game/lobs.ts`). The fuse
already stays put and nothing sets a doused lob off there; what is missing is
the mark:

- a doused lob that had its figure keeps printing it, from its fuse as it
  stood at the douse, at its own sinking position, for 24 steps of the sink;
- a lob doused before its arming count was over prints nothing through the
  sink — the arming is judged at the douse, not on an age that goes on
  counting while it sinks;
- the lob itself ends at the 26th step, not the 25th (`SINK_FRAMES` in
  `lib/game/waterSink.ts` holds 25).

Still open in the note, and not this build's: whether the bed under the water
hides the sinking figure by depth (`weapons/fire/water-douse.md` § What is
still open).
