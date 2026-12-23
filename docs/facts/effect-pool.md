# The effect pool: at most fifty effects

Every effect of a battle, drawn or not, lives in one of fifty slots
(`effects/pool.md` in the disasm repo, 0x4874F0, 0x4875A0, 0x487410). The slots are
`lib/game/effectPool.ts`, the list of effects that lives in them and the walk over it
`lib/game/effectList.ts`, and what each effect is [effects.md](effects.md).

- `[exe]` **A fifty-first effect destroys the one made longest ago and takes its
  slot.** The slots stand in an order of their own: the free ones first, the last one
  freed ahead of the others, then the used ones, the oldest first. A new effect takes
  the first, whatever lives in it (0x487541..0x487545), and the slot goes to the back
  (0x487570); a freed one goes to the front (0x48760A). It does not matter how long
  the oldest had still to go or whether it is on screen, and a parent that only
  stands in the list for its hundred updates counts as much as a fireball.
  A lit drum's flash 0x13 and each of its sparks 0x0A take one too
  ([pickup-damage.md](pickup-damage.md)), and can be the ones destroyed.
  `unit/effectPool.spec.ts`, `unit/effectLimit.spec.ts`.
- `[exe]` **What is destroyed is gone there and then** (0x489B70). It leaves the
  list with all it was drawing and every stage it had still to let go, and rolls
  nothing more; what it threw before is made of effects of their own and stays. One
  that hung on a projectile is off its chain (0x489B93..0x489BC8), so the next on it
  is the first the water or a let-go finds. If the world's walk was to go to it next,
  the walk goes to the one behind it (0x4A7EA5). A turn waiting for it waits no
  longer.
- `[exe]` **Six effects are kept: never the one destroyed, and one slot fewer for the
  rest while they live.** 0x1B a flame thrower's trail, 0x21 a jetpack's jet, 0x23 a
  fire-rain flame, 0x35 a damage number, and 0x3A and 0x3B, a chimney's smoke among
  them, which are not built (0x487410, called at 0x488CFD, 0x488E6D, 0x488F3B,
  0x489139 and 0x489168). `Effect.kept` in `lib/game/effects.ts`.
- `[exe]` **With all fifty kept nothing is made**, and nothing of it is rolled: the
  slot comes before the Init (0x487506). What its maker rolls for it goes too: a lit
  drum's spark is given no heading and no height, and its noise is rolled and heard all
  the same (0x4650AF..0x46511B).
- `[exe]` **An effect can be destroyed by its own child.** The oldest effect of a full
  pool builds a ring, a cloud, a burst or a jet in its own slot; none of its later
  stages goes off, that frame's or any after it, and the child has the rest of its
  parent's update besides its own (`effects/self-destroy.md`). Effect 0x03 with as few
  slots open to it as it has children throws one streamer fewer than there are slots.
- `[exe]` **Such a child reads its numbers from ahead of the parameter table**, all but
  its stage's gate, a burst's or a fan's count and a ring's lift
  (`effects/self-destroy.md` § The child reads row −1). An original defect
  ([exe-fixes.md](exe-fixes.md)); `lib/game/rowMinusOne.ts`, `unit/rowMinusOne.spec.ts`.
  What is seen of it goes by the stage:

  | stage | seen |
  | ----- | ---- |
  | A, a cloud | 1140 huge pale green squares thrown steeply up at thousands a frame: over the view at once by a near blast, a bright mass high in the sky by a far one |
  | B, a cloud | 460 huge dark red squares on one spot, a glow that shrinks for its twenty frames |
  | D, the jets | that jet and every later one of its fan is a huge grey glow, thrown five times as fast |
  | F and G, rings | nothing: gone in the step it is made in |
  | H, a ring | it never fades, grows past the field, and at a radius of 32,768 jumps to the other side of its point and shrinks from there, over and over for four seconds |
  | I, J, K and L, bursts | nothing: I's and L's go in that step, and J's and K's are drawn at no brightness |

  The common one is the last: five airship bombs among five pigs do it four or five
  times, a burst each time, and a puff of smoke is missing from each.
- `[gap]` **A ring's colour past 255 stops at 255 here, and wraps in the exe**: its library
  packs a ring's channels with no mask and no clamp (`_d3d.dll` 0x10003E9D..0x10003EB6;
  `effects/ring.md`), so the low byte is drawn and the rest goes into the channel above. The
  ring that never fades asks for five to thirteen times 255 and is a dull pink there, white
  here; the first frames of nearly every other ring are off the same way
  ([#1731](https://github.com/senyaak/pigs-of-worldwar/issues/1731)). The A and B clouds are light added to
  light (`LIT` in `three/cloudSprite.ts`, the remake's pick), so hundreds of squares on one
  spot come out white here, B's with a red rim.
- `[gap]` **A target marker with five slots or fewer open to it crashes the exe**
  (0x48857D, `effects/self-destroy.md` § Effect 5). The remake goes on with the rings
  there is room for ([exe-fixes.md](exe-fixes.md);
  [#1709](https://github.com/senyaak/pigs-of-worldwar/issues/1709)).
- `[gap]` **A blast without its effect still does its harm.** In the exe the harm of a
  combat effect (ids 0x42..0x62) is the effect's own: its first update makes the one
  sweep (0x48A579..0x48A593, 0x489B10), and the damage is a contact the next world step
  delivers (0x4A8B00; `weapons/fire/phantom-sweep.md`). So with no slot to have, the
  blast is not built and hurts and throws nobody (0x43533C). Destroyed for its slot
  before its first update, it harms nobody either. Destroyed after it and before the
  delivery, it has thrown them and takes no points (0x4A7E8C, 0x4A8BA0). In the remake
  the blow is worked out apart from the picture (`lib/game/blast.ts`), slot or no slot.
  No scene that reaches it is known
  ([#1715](https://github.com/senyaak/pigs-of-worldwar/issues/1715)).
- `[gap]` **The fifty-first can come sooner than in the exe**: a number floats here over a
  building set's walls, floors, roofs and stairs, where the exe shows none
  (0x48D9C2..0x48D9D4), and each holds a slot for its hundred frames. So a barrage on a
  building leaves fewer slots than in the exe, and its smoke and fire go early
  ([#1341](https://github.com/senyaak/pigs-of-worldwar/issues/1341)).
- `[gap]` **It can also come later than in the exe**, since the remake does not
  make every effect the exe does: the muzzle's of every shot first
  ([#1695](https://github.com/senyaak/pigs-of-worldwar/issues/1695)),
  the small ones
  ([#1696](https://github.com/senyaak/pigs-of-worldwar/issues/1696),
  [#1697](https://github.com/senyaak/pigs-of-worldwar/issues/1697)),
  and the chimneys' smoke 0x3A and 0x3B, kept ones
  ([#928](https://github.com/senyaak/pigs-of-worldwar/issues/928)).
  Each takes its slot when it is built.
- `[exe]` **A slot hands on to the next effect what this one left in it**, for nothing
  clears it. Built is the one field a player can see, the mark of a swamp death's thrower
  of streamers, with its count (`Slot.left`; [effect-memory.md](effect-memory.md)).
- `[gap]` **Two more are read stale and not handed on yet**: the size of a night hoof's
  puff, and the byte a missile's or a jetpack's trail is first turned by
  ([weapons/trails.md](weapons/trails.md);
  [#763](https://github.com/senyaak/pigs-of-worldwar/issues/763)). `Slot` is one object
  for the whole battle, for them.
- `[gap]` **The order of the free slots starts anew in every battle.** In the exe nothing
  sets it back. Which slot an effect has shows only by what is left in it, so this is seen
  no sooner than the memory's own contents, which start anew too
  ([effect-memory.md](effect-memory.md)).
- A warp of the debug surface gives the slots back, and so does the end of a battle,
  whose list goes with it. `[exe]` The level's end deletes the effects in the list's
  order (0x4A6A78).

## The damage number, effect 0x35

- `[exe]` **It climbs 10 a frame for a hundred frames, four seconds, shaking by −10..+9
  on every axis** (y up, 0x48A6D6..0x48A735). The shake's mean is −0.51, so it ends about
  950 up on average and drifts about 50 toward −x and −z. One particle of type 0x23 (0x488E4F; its setter 0x4870F5: age step 1,
  jitter 10, no gravity), printed as digits by the draw (0x489DAF). Three rolls a frame
  off the battle's stream. It fades in step with its age, to nothing at the end
  (0x489DDE..0x489E06). `lib/game/damage.ts`, `unit/damageNumbers.spec.ts`.
- `[exe]` **A heal lays a heart round it on every sixth of its first sixty frames**:
  type 5, 100 over it and −50..+49 from it on x and on z, two rolls for the place
  (0x48B92D..0x48B9B2, setter 0x486CF3). `[gap]` They are laid and rolled, and not
  drawn: the dashboard draws one heart beside the number (`ui/hud/numbers.ts`). Its
  letters and their size are the remake's too; the exe's are `expltims`' digits,
  sized by its age and the distance (0x489CCB..0x489D16, 0x489E7A..0x489EA5)
  ([#1710](https://github.com/senyaak/pigs-of-worldwar/issues/1710)).
- The beat after a blow waits a second for a number, `NUMBER_WAIT`: the remake's own,
  until #1189 says what the exe waits on. No other wait counts one.
