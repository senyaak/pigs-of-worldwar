# The load screen

Between two screens a grunt pig crosses the screen. The routine is 0x47FCD0
(`pigmap/load-screen.md`), the pig is drawn by the front end's display
overlay 0x4808C0 (`frontend/display-overlay.md`). The timing is in
`lib/game/loadingPig/crossing.ts`, when it runs in
`lib/game/loadingPig/when.ts`, the pig's clip in
`lib/game/loadingPig/overlayObject.ts` and `overlayPose.ts`, the drawing in
`three/overlayPig.ts` and the screen in `ui/loadingPig.ts`.

## When

- `[exe]` **After every battle**, over the battle's last frame, unless the
  game is being quit: the dim first (0x4820E0 at 0x47E481, gated on the quit
  latch at 0x47E47C), then the zero branch (0x47E588). Here that is every campaign
  and skirmish battle that ends in a verdict, the pause's ABORT included (it
  is a loss) and a generated level's GENERATE ANOTHER, whose next level loads
  after it (0x47E62E..0x47E641). `[deliberate]` The remake's own walk-out of a battle is taken as
  quitting and shows none, and a battle opened from the remake's own doors
  (`pow.open`, the proving ground) has no front end behind it and is not
  crossed. `lastScreen` in `ui/battle/lastScreen.ts` keeps the last frame,
  taken before the battle's view is freed: the 3D view with the dashboard on
  it (0x480327..0x480385).
- `[exe]` **Before a one-player mission started from the front end**, over the
  screen it leaves: the picture branch over the world map (0x47E06B, 0x47E8CA);
  before the training ground (map 10) the dim first (0x4820E0 at 0x47E065,
  0x47E8A6), then the zero branch (0x47E8AC). A game of more than one player has none before its mission.
- `[exe]` **RETRY on the debrief** has none, after a win or a loss: the road
  from there never enters the front end and lands past the load screen's calls
  (0x47E712, 0x47E8DA), so the world map comes at once (0x47E91F). Both roads
  are in `ui/missionRoad.ts`.
- `[exe]` **On the way back to the front end** after a debrief left by
  CONTINUE or EDIT SQUAD, whether or not films played: the picture branch over
  `pigbkpc1` (0x47E7B4, 0x47E809).

## What runs

- `[exe]` **The dim** (0x4820E0): the screen as it stands is copied off and
  laid back twenty times, each under a black rectangle over the whole screen
  at alpha 4, 8 … 80 (0x48213C..0x48219B), so the picture ends about a third
  dark. It reads no clock: each frame is one picture shown, and the flip holds
  that to one a display refresh (`scale/frontend-frame-rate.md` § The picture
  holds the pace), a third of a second at 60 Hz. The zero branch then copies
  the dimmed screen and runs over it.

- `[exe]` **The zero branch**: the grunt runs in at z 1000, y −20, from
  ±(W + 200) on a random side (`rand() % 2`, odd from the right), stops in
  the middle, looks around (clip 31) for 585 ms, which no key cuts short,
  then turns to the camera and runs into it while a black veil rises,
  `min(255, 367 − z)` once z is under 367. It ends once z, worked out after
  the frame, is 112 or less: the last frame drawn stands a few units short of
  112, its veil a few short of whole (0x480603, 0x48072B).
- `[exe]` **The picture branch**: the grunt fades in close (z 112), its back
  to us, its alpha the elapsed milliseconds up to 255, over the old screen;
  then the picture comes in behind it and it runs away to z 1000, its y
  dropping 1 a frame from −20 to −60; then it looks around until a key or a
  whole turn of the clip; then it runs off a random side until ±(W + 200).
- `[exe]` The constants are the table 0x4D1A7C..0x4D1A8C: 1, 6, 7, 2, 2 —
  the run's phase is `t·6`, the look's `t·7`, the speed `t/2`.
- `[exe]` **Which nation**: the player's own in a one-player game not being
  quit, otherwise `rand() % 6`; either steps up past a nation whose skin is
  not loaded, Lard always loaded (`pigmap/load-screen.md` § Which nation).

## The pig

- `[exe]` A grunt in its nation's own `.mtd`, no weapon, no
  separate hat; its model origin at the overlay's (x, y, z), seen from a
  level camera 50 up whose focal length is the screen's height — the debrief
  token's (`frontend/display-overlay.md` § Where the pig stands). At z 1000
  and y −20 its feet are on row 307..309 of 480.
- `[exe]` A new clip eases in over four drawn frames; a pig drawn for the
  first time eases in from the run cycle's first pose
  (`frontend/display-overlay.md` § A clip change).
- `[exe]` Its alpha is every part's vertex alpha: the whole pig fades
  together.
- `[exe]` Its textures are in TRENCH's colours, and straight after a battle in
  that battle's ([mission-colours.md](mission-colours.md)).
- `[CHECK — remake]` **It is drawn unlit**, in those colours as they are: what the library does with the overlay's light `+0x358` = 0 (dll
  0x1000DAC4) is not read (senyaak/pigs-disasm#886).
- `[gap]` The face (`eyes001`, `gobs001`, `pigmap/load-screen.md` § The
  overlay call) is not drawn:
  [#1037](https://github.com/senyaak/pigs-of-worldwar/issues/1037).
- `[exe]` Its model is picked as a battle pig's is: the finest, `pcgru_hi`,
  until a battle has ended, and after that the launcher's Detail Level decides:
  `pcgru_hi`, `pcgru_me` or `gr_hi` ([detail-level.md](detail-level.md)).
- `[gap]` The visibility test is on the origin alone and only its `z > 0`
  half is built: the slopes are not read (senyaak/pigs-disasm#888). It is
  reached: the origin crosses the screen's sides as the grunt runs in and
  off, and at y −20 it falls below the bottom row once z is under about 140,
  which the run at the camera's last frames and the whole fade-in at z 112
  are. Where the exe stops drawing the grunt there is the read's question.
