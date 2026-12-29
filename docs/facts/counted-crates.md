# A crate with a number waits for its handover, and comes down by parachute

A map's crate, drum or promotion point may carry a number in field 12 of its record.
It is not on the field when the battle opens: it comes down on the turn whose
handover the number is. The crate the computer's skip-turn ladder makes
([turns.md](turns.md)) comes the same way, on the turn it is made. The maps and their
numbers are listed by `objects/pickup-turn.py` in the disasm repo, over the installed
game. `objects/pickup-turn.md`, `turns/crate-turn-camera.md`;
`lib/game/crateHandovers.ts` (who waits, and for what),
`lib/game/battle/arrival.ts` (what comes down at the top of a turn, and the wait).
Specs `unit/countedCrates.spec.ts`, `unit/arrivalMusic.spec.ts`,
`e2e/002/counted-crates.spec.ts`.

## Until then

- `[exe]` **It is held 2560 over where it was made, out of the physics and not drawn**
  (0x46450D..0x464559): no shadow, no mark on the map, nothing meets it and no blast
  reaches it, and the computer neither plans for it nor walks round it.
- `[exe]` **Three things find it all the same.** The count of live pickups, which the
  ladder and the ambient airship ask, has it from the start, as it has every drum
  (0x464393). 34 HOMING MISSILE's snap takes it, where it waits (0x497D67..0x497E1C).
  54 HIDE passes its pig off as a crate when a pickup is nearer than the nearest prop,
  up and down as well as across, and one that waits is measured from where it waits
  (0x47D19E..0x47D231, 0x44E850; `nearestDisguise` in `lib/game/hide.ts`).

## When it comes

- `[exe]` **On the handover its number is, or the first one past it** (0x497353..
  0x497394): 2 is the third turn of the battle. A side with nobody left costs a
  handover as it is passed over (0x4965DD..0x496628; `Game.endTurn`). 255 is a number
  like any other.
- `[exe]` **All of one step come at once**, in the order the map's file has them, the
  ladder's after them, each with an aeroplane of its own (0x46606B) and no music. The
  ring the aeroplanes play on has twelve places
  ([battle-sound.md](battle-sound.md)). How one comes down:
  [thrown-crate.md](thrown-crate.md).
- `[exe]` **None on a handover that ends the battle** (0x496EA9..0x496EB1).
- `[exe]` **None waits on the training ground** (0x4A5BA9).

## What the player sees

- `[exe]` **The camera is on the last one**, as on any crate coming down (0x497376), and
  the turn waits under its GET READY card (0x45BDBD): no key ends the card and no clock
  runs until everything has lain still for five frames with no line of the sergeant's up
  (0x491119..0x4911E0). Then the acting pig has the camera back, with a cut.
- `[exe]` **Whatever the last turn's shot left the camera on, the crate has it**: the
  handover puts the camera in the turn's own mode before the walk (0x48FB43, 0x48FB51),
  so the follow camera refuses nothing here, as it does in the wait at the turn's end
  ([camera.md](camera.md) § A crate switched on in the wait). Spec
  `unit/turnStartCamera.spec.ts`.
- `[exe]` **A pig from off the field on the same handover has the camera instead**, the
  last one let in (0x4973FE, camera mode 3 at 0x49740C), and plays an event sting
  (0x49742F). Every 1.25 seconds of the wait the camera goes on to the next pig of the
  list still under a canopy (0x491270..0x4912C0, 0x496CF0); on a crate it stays. In a
  death match its pig may die on the way down: then it is on nobody and stands
  (0x467228), until the acting pig has it. On
  EMPLACE a crate and four pigs share a handover, and a side fields seven at most
  (0x4973DF..0x4973E7): with its first four standing three pigs come and the fourth waits
  for room.
- `[exe]` **A turn the side misses or loses lets them go too**, and its card waits for
  nothing (0x491004..0x4910A6): the camera is on what comes down, the canopies are not
  cut by a press, and the start of the next turn to be played does the waiting.
- `[exe]` **In a death match a pickup that ends comes back by the same walk**:
  [death-match.md](death-match.md) § The pickups.

## Not built yet

- `[gap]` When the wait is over the exe's card owes only what is left of its half a
  second, and on a computer's turn of its one and a half, which ran meanwhile
  (`turns/start-waits.md` § How long each lasts on a computer's turn). Here both start
  when the wait ends. The half second is #1817.
