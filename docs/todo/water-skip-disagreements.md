# THE WATER SKIP: where the engine and the exe still disagree

The skip of a thrown thing and of a dart is the exe's now: the 150 gate on
the total speed, the plunge refused by the approach class, the kinds that
douse whatever the speed, the kick of a fifth of the whole speed ADDED
straight up with nothing taken from the travel, and no kick at all to a
contact already rising ([../facts/water.md](../facts/water.md);
`waterArm` in `lib/game/waterContact.ts`). One leftover:

- **The jetpack's pack still asks the older gate.** `lib/game/jetpack.ts`
  decides its water contact with `skipsOnWater`, which has no rising arm: a
  pack met while climbing and flatter than 45° is kicked, and one met
  climbing steeper is doused, where the arm sends any fast rising contact
  straight on to 0x437F10 (0x437e68, weapons/fire/contact-speed-and-class.md).
  Its kick is also a fifth of the untruncated speed, where the arm divides
  `ftol(speed)` as integers (0x437ed6..0x437f0b). What a pack does past
  0x437F10 in each of its states is in weapons/jetpack-doused.md § The skim
  arm and weapons/jetpack-blown-in-water.md, and has not been checked against
  the build. When it is built, `skipsOnWater` and `dousedByWater` give way to
  `waterArm` (the bullets ask `dousedByWater`; every gun's round but the
  darts' is a kind the arm douses before the rising test, so `waterArm`
  answers them the same). Owned by #1251.
