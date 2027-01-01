# The owner's wishes: mods after rc1

What the owner asked for and the PC exe does not do. rc1 is the exe one to
one, so none of it is in rc1. It is made as mods once the core can load them
([roadmap.md](roadmap.md); the owner, 2026-12-23: "да всё что я просил - это
выписывается в пожелания и будет потом в моде").

- **A change that removes or switches off something the owner asked for adds
  its line here**, in the same PR, with the number that takes it out: the code
  is found again through it.
- **A new wish the exe has nothing for is a line here**, not an rc1 issue.
- A line is one wish, sorted by its first words in its group. The number is
  the issue or PR that took the thing out, or that will while it is open.
- A fix of the exe's own defect is not a wish: it is in
  [facts/exe-fixes.md](facts/exe-fixes.md).
- The proving ground is the owner's own tool, in the game already
  ([facts/proving-ground.md](facts/proving-ground.md)), and is not listed.

## Asked for as new

The exe has nothing like it.

- **A wall between the camera and the pig turns see-through**, crates and trees too. #1342 keeps the code, switched off.
- **Computer pigs get cleverer through the campaign**: a little on every map, more on every new island, never quite 0 at the start. Our own brain is planned in [ai.md](ai.md); the level is `src/lib/game/wits.ts`, whose last use goes with #1261.
- **MISSION SELECT on the squad screen**: a won mission played again. #703
- **The camera swings round a wall** that hides what it follows. #1342 keeps the code, switched off.
- **The campaign saves itself**, with no screen to save by hand. #696
- **The mouse works every menu.** #1170, and #1430 for the loading screen, keep the code, switched off.
- **The second pass of the campaign, against the secret purple faction**, with the cleverest computer pigs of all. Never built.

## Told from memory or tuned by feel

The exe was read later and does it another way. Some of these may be the PS1
game's. After rc1 is played, each is wanted still or not.

### Battle

- **A charge lies as it looks in the hand**: the TNT and the SUPER TNT stood on end. #759, #1473
- **A doused grenade sinks for two seconds.** #257
- **A grenade skipping off the water gets no boost from it.** #275
- **A hillside is walked down, and only a face past 60° is fallen off.** #647
- **A pig puts its weapon away at the end of its turn.** #1009
- **A pig puts its weapon away in the water.** #970
- **A pig that skips its turn looks thoughtful.** #599
- **A pig with nothing to aim walks on while the view key is held**, the camera only coming in over its shoulder. #1434
- **A pistol hits a pig right in front of it.** #1583
- **A slower battle clock**, fifteen steps a second. #412
- **Pigs walk a third faster.** #388
- **The bayonet and the cattle prod tilt with the aim keys**, for the look of it. #749
- **The beats after a blow wait in seconds**, the boots of a dead pig standing one second more. #477, #547
- **The turn clock stands still for the whole of a blow**, from the button to what it did. #454
- **The whole battle drops in by parachute** when one pig of it does. #461
- **The winners celebrate one at a time**, each as the camera comes to it. #1367
- **Walls are not ladders**: a pig is stopped at a wall tile. #685

### Camera

- **A flight is kept near the middle of the frame.** #645
- **The camera looks ahead of a pig that throws.** #472
- **The camera watches a pig that a blow throws.** #1406

### Drawing and effects

- **Dark smoke that is really dark.** #1558
- **Snow and rain fall faster, in smaller flakes and drops.** #724
- **Sparks come out of the fuse**, not off the charge itself. #648
- **The MEDICINE BALL bursts as a cloud.** #643
- **Water keeps a level of its own in each pond and river**, one plain sheet. #550

### Screens

- **A pig's portrait lies on a plain backing**, not on its nation's uniform. #1364
- **Damage numbers over pigs and buildings only.** #1341
- **GET READY stays up for a full second** before a press ends it. #1768
- **Name plates come up after half a second of standing still**, and for two seconds after a hurt. #717
- **The battle's keys on WASD.** #697
- **The blip on the corner scanner blinks once in two seconds**, one second lit and one dark. #1519
- **The corner scanner keeps one size.** #641
- **The debrief lists only the pigs that fought.** #637
- **The pause menu in the big, readable font.** #640
- **The squad screens laid out by eye**: SELECT TEAM's rows, the career name's box, the box of a pig's name. #852, #1364
