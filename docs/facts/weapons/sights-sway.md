# The sights' sway

Down the rifle cam the aim itself trembles and wanders. `weapons/fire/sights-sway.md`,
0x495470, read whole. Code: the steps in `lib/game/sway.ts`, laid on the pig by
`lib/game/battle/swaySights.ts` as the last thing of the engine's step; specs
`unit/sway.spec.ts` and `unit/swayBattle.spec.ts`.

- `[exe]` **With the aim key held over a gun on foot (6..15, 17, 18), the aim and
  the pig's heading each take a random step 25 times a second**, on top of the
  keys' and the stick's (0x495526, 0x495675). The steps add up and nothing takes
  them back; only the aim's own limits hold (0x46A821..0x46A846). The view, the
  gun, the dial and the shot all read the aim that moves.
- `[exe]` **The longer the view is up, the larger the steps**, for 500 passes, 20
  seconds: at most 2 of 4096 a turn at first, 3 after ten seconds, 7 at the end
  (0x495486..0x49549F). Out of the view and back, or out of a pause, they start
  small again, from wherever the aim had wandered (0x492ECF).
- `[exe]` **11 SNIPER RIFLE is the steadiest, and the steadier the deeper it is
  zoomed**: 1 at most at ×4, up to 3 or 4 when a near body stops the zoom
  (0x4954E5..0x49551A).
- `[exe]` **The round leaves along the aim the last picture showed**: the press
  takes the view down before the sway is asked again (0x469477, 0x4694CF).
- `[exe]` **The pig's feet do not shuffle with it** (0x46C378..0x46C395).
- `[exe]` **Nobody else sways**: not a pillbox's barrel cam, not the throw camera,
  not the computer's pig, not a paused battle, and nobody in a network game
  (0x495479, 0x47FC21, 0x49205F).
- `[gap]` Not built: **a settle wait that starts down the rifle cam leaves the view
  up, and the sway with it, until the battle is handed back**
  (`weapons/fire/sights-in-settle-wait.md`, 0x495240..0x49533D). Here the wait takes
  the sights down. Whether the aim sways there as the heading does is still open in
  `weapons/fire/sights-sway.md`.
- Each step is two rolls of the battle's own stream, the aim's and then the
  heading's, made after every other roll of the step, where the exe's driver makes
  them (0x47FC23). A pass is counted from the one the view came up on, as a walk
  key's is (`lib/game/scopeKeys.ts`).
