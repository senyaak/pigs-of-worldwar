# Effects

- **An effect's colour on the canvas is the exe's byte.** `[exe]` The exe packs
  an effect's colour into the record it hands the library one byte a channel — a
  particle's at 0x489D5E..0x489D90 (`effects/particle-sprite.md`), a cloud
  record's at 0x48A04A..0x48A086 (`effects/cloud.md`) — and the library copies the
  word into the quad's vertices as their diffuse (`library/notes.md`,
  `afAdd2dPolyToSortList`, 0x1000F38D), which the card draws as it is. So a
  bazooka's jet, 50 of 255, is (50,50,50) on the screen, and row 0's black cloud
  adds (25,18,0). Three.js takes a bare colour as linear and encodes it to sRGB on the
  way out, which drew those as (124,124,124) and a mid brown
  (senyaak/pigs-of-worldwar#251). So a ring's colour is set as sRGB
  (`three/byteColour.ts`), as the sky's haze is, and every particle and cloud record
  goes in bare instead, into a shader that encodes nothing (below); textures that
  declare sRGB (terrain, models, sky, faces, weather) were already right.
  `e2e/002/bazooka-jets.spec.ts` and `e2e/002/black-smoke.spec.ts` read the bytes
  on the canvas.
- `[exe]` **Every particle and every cloud record is one kind of square**, handed to
  the library by the same call with the same flags, 0x5A (`effects/particle-sprite.md`,
  0x489DA4; `effects/cloud.md`, 0x48A092). A ring goes another way, and so
  does a damage number ([effect-pool.md](effect-pool.md) § The damage number, effect 0x35). So
  they all have the same laws:
  - **Its size is over the depth alone.** The library divides it by nothing else, while
    a position goes through the focal length too, which is the screen's height; so in the
    world it is the size over that height, and a taller screen draws every particle
    smaller in the world and as many pixels across (§ The size; 0x489D01..0x489D16,
    `_d3d.dll` 0x1000F1B4). A magnified view shows it no bigger. The battle's picture is
    one of the launcher's modes and the page scales it to the window, so the height and
    the pixel are the picture's, whatever the window or the display's pixel ratio
    ([launcher.md](launcher.md)).
  - **It is a whole and even number of pixels**, cut twice, about a whole pixel, and
    under two there is none of it (0x1000F1B4..0x1000F2BE): a fuse's specks are gone
    from about 2750 units off, and a fireball's last frame from about 2625.
  - **It is added, texel times colour, byte by byte**, ONE : ONE, with no gamma (§ What
    it adds to the screen, 0x1000ECD3..0x1000ED0E), upright and half a texel inside the
    image's edges (0x1000EED2..0x1000EF39). It darkens nothing.
  - **It has no fog on it** (§ No fog on it, 0x1000F40F). The ground and the models have.
  - **It stands at one depth, its centre's**, so what is nearer than the centre hides it,
    the ground included, pixel by pixel (§ What hides it, 0x1000F405..0x1000F435).
  - **It hides, transparent texels and all, what is drawn after it and is on a farther
    value of the 16-bit depth** (§ What a square hides). The values are 7.63 units apart,
    so two squares nearer than that may be on one, and both show, or on two. That the
    device rounds to the nearest is taken, not read. They are drawn by
    their bucket of the sort list, 8 units deep and a hundred nearer than they stand
    (0x10009193..0x100091A7), far to near, and in one bucket the last filed first
    (0x1000926A, 0x10009286). So everything nearer than 808 is in one bucket and goes by
    the filing alone: near the eye a square can cut the one behind it, and the three
    particles of a jet's or a streamer's head flicker as they shiver.

  `lib/game/librarySquare.ts` has the size, the bucket and the depth,
  `three/squareList.ts` lays every sprite by them before each view,
  `three/squareMaterial.ts` is the material, three.js's sRGB encoding taken out of its
  shader since it multiplies in linear light, and `three/squarePool.ts` keeps the sprites
  (`three/puffPool.ts` for particles, `three/cloudPool.ts` for records).
  `lib/game/explTims.ts` names the archive of the images. One that cannot be read costs
  the particles that wear it, and is reported. `unit/librarySquare.spec.ts`; on the
  canvas `e2e/002/effect-squares.spec.ts` and the paint checks of each effect.
- `[gap]` **What else a square hides, and what hides it, is three.js's order and depth.**
  Every square is drawn after all the models, where the exe draws one that stands over
  800 nearer than a square after it, and so cuts what of that model is behind the square:
  [#1133](https://github.com/senyaak/pigs-of-worldwar/issues/1133). Against the ground and
  the models the depth is 24 bits and not 16
  ([#1665](https://github.com/senyaak/pigs-of-worldwar/issues/1665)). With the patch
  `seeThrough` on ([camera.md](camera.md)), while a prop is faded out of the camera's way no
  square and no flake hides anything, or it would cut a hole in the prop, and the squares,
  the flakes and the marks behind that prop show through it (`three/addedOrder.ts`).
- `[exe]` **Which particle wears which puff.** `ptp1`, a neutral grey that takes the
  particle's tint: the target marker (0x486D1A;
  [weapons/homing-missile.md](weapons/homing-missile.md)), a chimney's smoke (0x487191;
  [chimney-smoke.md](chimney-smoke.md)), the three gases (0x4870E3;
  [weapons/gas.md](weapons/gas.md)), a mad pig's steam and snort and a fart (0x486EAF),
  a lit drum's flash (0x486ED7; [pickup-damage.md](pickup-damage.md)), a skip's droplets
  (0x486E47; below). `ptp0`, a flame,
  dark red through orange to near white, which a grey particle only dims: the fire-rain
  flame (0x486FFD, below), both particles of the flame throwers' trail (0x486FFD,
  0x486FC9; [weapons/trails.md](weapons/trails.md)), a drum's spark (0x486DD3), the flames at a
  muzzle (0x486D6D, 0x486D93, 0x486DFA; below), whose smoke is `ptp1` (0x486E20).
  `[measured]` `effects/particle-sprite.md` § The puff textures. `unit/` cannot see it:
  `e2e/puffLight.ts` works out from the image what each puff adds, and the paint checks
  of the marker, the droplet, the flame trail, the gas, the coloured puffs, the drum and
  the muzzles
  hold the canvas to it.
- `[gap]` **The other particles wear the remake's soft blob** (`three/softBlob.ts`), a
  round grey fade: a burst's puffs, the smoke jets, the streamers, a hurt pig's smoke and
  breath, the jetpack's and the trails 0x14..0x17
  ([#1568](https://github.com/senyaak/pigs-of-worldwar/issues/1568)). It is as bright in the
  middle as `ptp1`, 0.68 of the particle's colour, and gives as much light over its square.
  Those whose setter names `ptp0`, as the I and J bursts' does (`effects/burst.md`), come
  out grey and brighter where the exe's are a dark orange.
- **A projectile that ends within 512 of dry ground leaves a scorch on it**, a gun's
  round apart, with a blast or without one: 20 across for each point of its damage, held to 64..3584, at 29% for twenty seconds. `[exe]`
  (`effects/blast-scorch.md`, 0x4358E5, 0x44C0B0) — [scorches.md](scorches.md).
- **An explosion is 140 sprites and 14 puffs, not six.** Row 0 — which both id 0x54
  and id 0x3e resolve to, so a blast and a crate coming apart are the same picture
  — has five live stages. The two big ones go through `0x48bff0`, which is not a
  particle spawner at all: it hangs its own array of 20-byte records off
  `[child+0x70]`, stepped by `0x48a7e0` and drawn one sprite each by `0x489fa0`.
- **A grenade's first cloud is an orange fire, each of its seventy records in a colour of
  its own.** `[exe]` Row 0 has it as (16,0,0), which packs to 0x4000, the one colour a
  cloud's records are not given as asked (`effects/cloud.md`, 0x48974E; `effects/rows.md`
  § Row 0). Each takes two draws more, straight after the three of its aim: one thrown
  away and its green, 0 to 14, beside a red of 15 and no blue (0x489839..0x489855). On the
  canvas that is (93, 0..87, 0), dark red through orange to yellow-brown, on every blast
  that reads row 0 and on every thing that comes apart. `[measured]` No other row throws
  one: of the nineteen only row 6 carries the same cloud, switched off. A planted charge's
  fuse is the same fire (below). `recordColour` in `lib/game/cloud.ts`;
  `unit/cloudFlame.spec.ts`, and on the canvas `e2e/002/black-smoke.spec.ts`.
- **A planted charge's fuse is a small standing flame.** `[exe]` Effect 0x1D:
  ten of the cloud's records, orange (red 15, green 0..14 rolled once each, blue
  nothing), one a frame taken back to the top of the charge and thrown up the
  44° cone at a quarter of the speed, falling by 2 a frame, at a shared age pinned
  at 90 so it never times out; gone from the picture on the second frame after the
  charge is (`effects/fuse.md`, 0x48B85C, 0x4892C8) and from the list on the ninth,
  with its one particle, never drawn, whose age is pinned with theirs and steps 1 a
  frame (0x48B920, 0x486C2F, 0x48A796). Lighting it rolls five times a record: the
  three of an aim that comes to nothing (0x489890), one thrown away and the green
  (0x489839..0x489855). Not the dark smoke of 0x48AD9D, which
  is effect 0x22's. `[play]` "в оригинале там не дым а искры когда он горит": it
  is lit, adding to what is behind it, which the exe's additive draw agrees with.
  `[exe]` Every renewed record starts 0x3C straight up off the charge's own
  position, the centre of its box: the constructor hangs the effect with that
  offset (`effects/fuse.md`, 0x432447), and the charge's matrix it is turned by is a
  yaw alone, or none once it is down (`effects/system.md`, 0x48A3D0;
  `weapons/laid-charge-rest.md`, 0x437FBD), so it stays vertical. 60 world units,
  drawn 1:1 like the flame's flight (`lib/game/fuse.ts`, `fuseSeat`; `three/fuse.ts`).
  A record keeps its own place from there on, so one thrown up while the charge falls
  is left above it.
  `[exe]` Each record is a flat quad with no map (`effects/cloud.md`, 0x489FED),
  5500 of size, so 5500/480 world units wide at 640x480, about 11 (above;
  `library/notes.md`, § The SIZE unit). So they are specks, and what reads as a flame is ten of them. The
  flame's size and flight are drawn in world units with no `MODEL_SCALE`: the exe's
  pig is this one, five box units at half size
  ([space-and-scale.md](space-and-scale.md), `PIG_HEIGHT`), so a rise of 64 is a
  fifth of a pig in both worlds.
- **Every cloud is flat squares of light, and none of it is dark smoke.** `[exe]` A
  blast's fireball, its near-black cloud, a hoof's puff and a fuse are drawn by one
  routine (`effects/cloud.md` § The draw, 0x489FA0), and its records differ in
  place, size and colour alone:
  - a record is a square facing the screen, in one colour from edge to edge, with no
    image and no soft rim (0x489FED);
  - it is added to the picture, whatever its colour (0x489FF5; ONE : ONE, `_d3d.dll`
    0x1000ECC8..0x1000ED0E). So row 0's near-black cloud adds (25,18,0) and darkens
    nothing: one record is a faint pale square, and where many lie over one another,
    as in a blast's first frames, they are bright yellow to white. The dark smoke play
    asked for is a wish for after rc1 ([../wishes.md](../wishes.md));
  - it is drawn whole while its cloud's age is under 100, and is gone at once there
    (0x489FB5).

  The rest is every square's, above. The layout is `three/cloudSprite.ts`;
  `unit/cloudSprite.spec.ts`, and on the canvas `e2e/002/black-smoke.spec.ts` and
  `e2e/002/hoof-puff.spec.ts`.
- **A blast's fireball is specks.** `[exe]` Every cloud record is drawn at
  `cloudWidth`, the fuse's reading above: at 640x480 row 0's are 21 units across at birth
  and 11 at the end, against a pig of 320 (`library/notes.md`, § The SIZE unit;
  `effects/cloud.md`, 0x489FA0), so seventy orange records are no ball. A record is drawn
  as far from the blast as it has flown, world units with no scale
  ([space-and-scale.md](space-and-scale.md); `unit/cloudSprite.spec.ts`).
- **A bazooka's blast is row 1: a black cloud and five jets of grey smoke, no
  orange.** `[exe]` Kind 10's destructor arm (0x433220, off the table at 0x435A6C)
  spawns effect 0x53 where the grenade's spawns 0x54, and 0x53 reads parameter row
  1 (`effects/rows.md`, § Row 1: the slot byte at 0x489680, the arm 0x488FAA). Row 1
  is a seventy-sprite near-black (3,2,0) cloud and a ten-particle grey burst on
  frame 1, then on frame 3 a four-puff burst and a fan of five smoke jets
  (`effects/smoke-jets.md`, 0x48C410): round one circle, each leaving at 200 a frame
  out and half to all of 200 up, gravity 20, jet colour (8,8,8), size 3 + rand % 2,
  an age step of 2, so fifty frames. Each jet is an id-2 child, the swamp death's
  STREAMER (`effects/streamers.md`, made at 0x48C49C): the spawner retires its
  Init's head (0x48c50f) and lays three particles of its own, and the child's
  update arm lays the trail (0x48A9D8). A head particle is drawn `size × 125`
  world units across at 640x480, 375 or 500 against a pig of 320 (0x489D01, in the size
  unit above), in the setter's grey 0x4210, whatever the row's colour: the draw reads
  the particle's own colour word and tests no bit of it (0x48c62b, 0x489CFA). Its
  channels are `c × 16 × (100 − age) / 256`, 100 of 255 at birth and fading to
  nothing (0x489CD7..0x489D90), and each frame it is nudged by −10..+9 on
  every axis (`effects/system.md`, § The particle, 0x48a6d6). The jet's colour goes
  onto the child at `[+0xD2]` (0x48c4c8), and the arm copies it into the global
  `[0x537DCC]` (0x48AA87) that type 0x1E's setter takes (0x487043): so behind each
  grey head, two puffs a step in the row's colour, laid where the head stood and
  halfway back, swelling and gone in fifteen steps — row 1's (8,8,8) at brightness
  12, 37 of 255. A particle that falls under the exe's y −5000 is retired
  (0x48A75A), and the trail stops when the head's first particle has gone.
  `lib/game/smokeJets.ts` lets the fan go, `lib/game/streamers.ts` steps each jet,
  `lib/game/particleDraw.ts` is the draw's law, `three/moteSprite.ts` lays a
  particle out, `unit/smokeJets.spec.ts` holds the head and the trail to the exe
  for rows 1 and 16, and `e2e/002/bazooka-jets.spec.ts` reads the five heads and
  their trails on the canvas. A jet is drawn as far out as it has flown, world units
  with no scale ([space-and-scale.md](space-and-scale.md);
  `unit/effectFlight.spec.ts`): 200 a frame, over half a pig. The child's flag `[+0xD1]` is read by nothing (below). The shells' and
  missiles' ids that read row 1 too (0x44, 0x45, 0x4D, 0x4E, 0x50..0x52) reach
  it with their weapons.
- **The guided and homing missiles go off as row 16: seven grey smoke jets
  trailing rust, no fire.** `[exe]` Kind 34's destructor arm (0x433133, 16 GUIDED) spawns effect
  0x48 and kind 35's (0x433182, 34 HOMING) 0x49, and both ids read parameter row
  16 (`weapons/missiles.md`, § Destructors; `effects/rows.md`, § Row 16). On frame
  1 a fan of seven smoke jets (`effects/smoke-jets.md`, § Where they are on): up
  200, out 200, gravity 20, jet colour (17,8,3), size 3 + rand % 2: grey heads,
  as row 1's, each trailing (17,8,3) rust (the bazooka's paragraph above says
  how). On frame 3 six
  puffs in the burst spawner's grey, up 20, out 20, jitter 45, gravity 18, step
  11; on frame 9 six particles of (5,5,5), up 30, out 10, jitter 35, gravity 4,
  step 2. The row's A cloud, E fan and C block are authored with their enable
  bytes at 0, so there is no fireball. `GUIDED_EFFECT` and `HOMING_EFFECT` in
  `lib/game/effects.ts` carry it, and `unit/missileBursts.spec.ts` holds both ids
  to the row.
- `[exe]` **The jet child's flag `[+0xD1]` is written and never read.** Row 16
  sets it to 1 and row 1 to 0 (the spawner's write at 0x48C507). Five more
  places write it (0x4881BA, 0x4888C1, 0x488E66, 0x489221, 0x48CB3F), and no
  instruction of the exe was found to read it (`effects/flag-d1.md`, § The
  readers: none). Row 16's jets look and live as they would with 0 there, so
  nothing is built for it.
- **A burst's puffs are their own stage's colour.** `[exe]` The K and L spawner
  0x48C860 takes its colour from the row, `param(base+6..8)`; only the I and J
  spawner 0x48C160 hard-codes the 0x4210 grey (0x48c35d) (`effects/burst.md`).
  Row 16's K particles are (5,5,5), row 15's (13,13,6) and row 9's (11,7,15)
  (`effects/rows.md`; `effects/melee-and-breaking.md`). Each `BurstStage` carries
  its colour, and its size, growth and brightness out of the same row, the last three
  parameters of either spawner (0x48C350..0x48C3B6, 0x48CA75..0x48CAF5), and every
  particle it lets go is drawn by the setter's law, as any other
  (`lib/game/particleDraw.ts`, `three/moteSprite.ts`): a grenade's first four are 1500
  across at birth at 640x480 and fade from a grey of 62.
  `unit/missileBursts.spec.ts` holds 0x48's and 0x49's to row 16, and
  `e2e/002/burst-colour.spec.ts` reads the cattle prod's stack on the canvas in row 9's
  (11,7,15). A puff is drawn as far off the burst as it has flown, world units with
  no scale ([space-and-scale.md](space-and-scale.md); `unit/effectFlight.spec.ts`).
- **TNT and the SUPER TNT go off as row 15: a dim cloud under three rising rings,
  no orange.** `[exe]` Rows 53 and 52 share the destructor arm 0x4340c6, which spawns
  effect 0x59 where a grenade's spawns 0x54 (`weapons/mines.md`), and 0x59 is the
  one id that reads parameter row 15 (`effects/parameters.md`, the slot map at
  0x489680; `effects/rows.md`, § Row 15). On frame 1 a seventy-sprite (5,2,0)
  cloud, up 5, out 3, gravity 30; a ring 100 over the charge, growth 140 slowing
  by 3 a frame, spread 55, in a warm (15,13,7), living ten frames; and five grey
  puffs shot straight up (up 90, out 0, gravity 32). On frame 3 two (13,13,6)
  puffs, on frame 4 four grey ones, and on frames 5 and 9 the second and third
  rings, the same but 300 and 600 up and shorter-lived (steps 12 and 15). So a
  column of shockwaves climbs over the blast where a grenade throws an
  orange fireball. `TNT_EFFECT` in `lib/game/effects.ts` carries it, `unit/tntBurst.spec.ts`
  holds it to the row and `e2e/002/tnt-burst.spec.ts` reads the first ring on the
  canvas, from under it: over a ring there is nothing of it to see (below).
  What the charges do is unchanged: damage, reach and force are their rows'
  (`lib/game/grenade.ts`).
- **A mortar shell and an airburst go off as row 3: puffs, and no fireball.**
  `[exe]` The 28 MORTAR's shell bursts as effect 0x58 and the 31 and 32
  AIRBURSTS' as 0x5A (`weapons/cluster.md`, 0x4333DC, 0x433763), and both ids
  read parameter row 3 (`effects/rows.md`, § Row 3). Stages I, J, K and L only,
  no cloud and no ring. On frame 1 fourteen puffs in the burst spawner's grey:
  I's seven thrown up (up 20, out 20, jitter 20, gravity 0) and J's seven flung
  flat and falling (up 0, out 20, jitter 20, gravity 4); on frame 5 ten more,
  K's five and L's five, the same pair again in the row's own (16,16,16). Every
  puff's age step is 4, twenty-five frames. `MORTAR_EFFECT` and
  `AIRBURST_EFFECT` in `lib/game/effects.ts` carry it,
  `unit/mortarBurst.spec.ts` holds both ids to the row and
  `e2e/002/mortar-burst.spec.ts` reads the puffs on the canvas, with no red
  about them. A 31 drawn while the super's mark is set draws 0x53, row 1,
  instead ([weapons/super-airburst.md](weapons/super-airburst.md)).
- **Their sub-shells go off as row 6, the bomblet's dry crack.** `[exe]` The
  mortar's three and the airburst's five are id 399, whose destructor 0x433249
  spawns effect 0x4A (pushed at 0x433295); its slot byte at 0x4896C9 gives the
  arm 0x488F8E, `push 6`, the bomblet's 0x47 arm (`effects/rows.md`, § Row 6).
  Six puffs in the burst's own grey on frame 2 and six faintly warm (20,16,16) on frame 3, no
  fireball. `SUB_SHELL_EFFECT` in `lib/game/effects.ts`;
  `unit/mortarBurst.spec.ts`.
- **A pig's death blast is row 7: two clouds and two bursts, and no ring.**
  `[exe]` Effect 0x56, which alone reads it (`effects/rows.md`, § Row 7): the death on
  land (0x468876), the gibbed body's (0x468A28), 51 SUICIDE's (0x47CC0B) and 56
  SHOCKWAVE's (0x47CCDA), whatever force and reach each has. All on its first frame: two
  clouds of a hundred in (6,2,0), eight pale blue-grey (10,12,14) particles thrown up and
  four rust (17,6,0). Each sprite of the clouds is a dim red-brown, and two hundred of
  them added at one point come to amber and yellow until they part;
  the white in the middle is the eight pale puffs over them.
  `DEATH_BLAST` in `lib/game/effects.ts`; `unit/deathBlast.spec.ts`.
- **A death in the water is row 8.** `[exe]` Effect 0x5B, which alone reads it (0x4688F4;
  `effects/rows.md`, § Row 8): twenty (12,12,12) particles that rise and eight grey ones on
  frame 1, a cloud of a hundred grey sprites on frame 5, and two rings 600 up on frames 13
  and 14, opening 200 and 150 a frame. It goes off 1000 under the bed
  (0x4688E0..0x4688EF; [remains.md](remains.md)), so its rings open 400 under it.
  `WET_DEATH_BLAST` in `lib/game/effects.ts`; `unit/deathBlast.spec.ts`. A swamp's 0x42
  reads row 0.
- **The outhouse breaks in the 15 ROCKET's rings.** `[exe]` The break handler's arm for it
  (0x48D842, 0x48D850) makes effect 0x4B, row 13, where every other breakable leaves row 0's
  0x3E. `BOG_EFFECT_ID` in `lib/game/breakable.ts`; `unit/deathBlast.spec.ts`.
- `[gap]` **The outhouse's 0x4B hurts nobody here.** In the exe it is a blast: reach 0x800,
  force 0x2580, damage 0x1900, fifty points (0x48D887). senyaak/pigs-of-worldwar#1958.
- `[gap]` **Whatever breaks does so at its exact middle here.** In the exe the effect, the
  outhouse's too, stands off it by −32..31 on x, y and z, a roll each
  (0x48D7B4..0x48D833). senyaak/pigs-of-worldwar#1449.
- **A gun's round or a dart ends in row 17: one small pale-green ring and nothing
  else.** `[exe]` Skills 6, 7, 8, 9, 12, 17, 18 and 45 share the destructor arm
  0x434D73 (`weapons/round-arms.md`), which spawns effect 0x3F where the round
  is (0x434D93..0x434DDB), and 0x3F's Init arm 0x489067 reads parameter row 17
  (`effects/rows.md`, § Row 17). Its one live stage is F, on frame 1: a flat ring, radius 0 growing
  25 a frame, width 0 growing 7, age step 16, so drawn first at its birth values
  and gone on its eighth frame (the next bullet), in (16,22,15), magenta for its first
  two frames, while its figures wrap (§ A young ring's colour wraps, below). `ROUND_EFFECT` in `lib/game/effects.ts` carries it. **Every
  end but the douse puts it down**: the ground, a body, and the map's edge,
  there on the x and z the round had a frame before (0x436110..0x43614C;
  `weapons/fire/past-its-life.md`). A round the water put out goes past the arm
  (0x4328C9) and leaves only its splash. **It stands where the round's last frame ends,
  not where it hit**: the step has carried the round its whole frame, 299, before the
  contact is answered, and nothing puts a point back (`movement/sweep-point-mover.md`
  § How the fine walk steps it, `weapons/fire/blast-push-projectile.md` § When it runs;
  0x4A8945, 0x4A8955, 0x4A8990). So on a pig it opens up to a frame's flight behind it,
  and on the ground up to as much further on, under it. `leftAt` in
  `lib/game/roundFlight.ts`. 10 MACHINE GUN's and 13 SUPER SHOTGUN's
  have an arm that makes no effect (0x434DEB). `lib/game/roundPuff.ts`, off
  `detonated`; `unit/roundPuff.spec.ts`, `unit/dartGround.spec.ts`.
- **The 11 SNIPER RIFLE's round ends in row 18: three rings in one place, red,
  orange and pale yellow.** `[exe]` Its arm 0x434DA2 spawns effect 0x40
  (0x434DCD), whose Init arm 0x489075 reads parameter row 18 (`effects/rows.md`,
  § Row 18). Stages F, G and H, on frames 1, 3 and 4: each from radius 0 growing
  40 a frame, width 0 growing 10, age step 8, so twice as long and three times
  as wide as the other guns' at its end, in (16,0,0), (17,8,0) and (21,20,6), each
  wrapping for its first three frames.
  `SNIPER_ROUND_EFFECT` in `lib/game/effects.ts`; `unit/roundPuff.spec.ts`, and
  `e2e/002/round-puff.spec.ts` reads both guns' rings on the canvas, from below,
  the one side a ring shows.
- **Every stage goes off on the tick the effect's counter reads `when + 1`.**
  `[exe]` All twelve take one off the counter before comparing, and the counter,
  0 at birth, has already ticked by then: a `when` byte of 0 is the effect's first
  frame, and a later one waits its `when` frames more (`effects/stages.md`,
  0x48BC81..0x48BEE3; `effects/fuse.md`, 0x48A5D6). A stage's `at` in
  `lib/game/effects.ts` is that figure for every stage taken from a row: rows 0, 2,
  4, 6 and 14 are `effects/rows.md`, rows 9 to 12 `effects/melee-and-breaking.md`.
  `unit/effects.spec.ts` holds those rows to it.
- **Everything a stage makes is an effect of its own, at the end of the one list.**
  `[exe]` A cloud, a burst, a ring and each smoke jet is a child appended to the
  world's list (the constructor 0x4A7DB0), made in the order the stage tail runs
  its letters, whatever order the row's bytes stand in: A and B the clouds, D and E
  the jets, F, G and H the rings, I, J, K and L the bursts (0x48BC72..0x48BF1B). The
  stream is rolled in that order: three draws a cloud's record (0x489890), and two more
  for a record of row 0's orange cloud (above), seven a
  jet (`effects/smoke-jets.md`), none a ring, three a burst's puff — its bearing, its
  climb, and a `% 10 − 5` nothing drawn reads (0x48C3BD, 0x48CAFE). One that has
  ended leaves the list right after its own update, inside the walk
  (0x4A8985..0x4A899F). The parent draws nothing and stands in the list a hundred
  updates (0x48BF05..0x48BF17), effect 0x03 one (0x48A5BB). `launch` in
  `lib/game/effects.ts`,
  the walk in `lib/game/effectList.ts`; `unit/effectWalk.spec.ts`. There are at most
  fifty at once ([effect-pool.md](effect-pool.md)).
- **What an effect throws on its first frame is first drawn as it was made, and
  moves from the frame after.** `[exe]` The world's walk saves the next object
  before each update (0x4A896B), so a child is stepped the step it is born only
  when its parent had a next object then, and otherwise first in the next step,
  while the draw after the step shows it either way
  (`effects/child-first-update.md`). So for a fresh effect with nothing after it a
  hand-to-hand ring shows nothing at first, radius 0, width 0; a prod's fifteen
  puffs, a mine's fireball and a missile's jets stand on the one point; and each
  is at its first-step size and fade a frame later, its life of steps unchanged. A
  grenade's two clouds, made on frames 1 and 2, go together on frame 21. A child
  whose parent has anything of the list after it — an earlier child (the bayonet's
  second ring, on frame 4), a later effect, an earlier effect's newer child — is
  stepped on its birth frame. `unit/effects.spec.ts` and `unit/effectWalk.spec.ts`
  hold both cases. What a pig's own update lets go — a hoof's puff, the smoke, the
  breath, the dust, a mad pig's steam — is made with the effects behind that pig in
  the list, and so is stepped in the step that made it (`fresh`
  in `lib/game/effects.ts`; `unit/hoofPuff.spec.ts`, `unit/pigEffects.spec.ts`). Not
  built: a pig that is the last object of the whole list, whose puff, or whose shot's
  muzzle effect, would wait a step (`effects/muzzle.md` § Update); and
  the world's other objects built after an effect (a projectile),
  which the remake keeps on no list beside the effects. A projectile is asked for by
  its own effects alone (below).
- **What the pigs let go stands in the one list too, in the order of a pig's
  update.** `[exe]` The hoof's puff, the hurt pig's smoke, the breath, the dust and
  the mad pig's steam are effects like the rest, built by the same constructors
  (0x487620, 0x487AD0). In one pig's update the smoke comes first
  (0x46CC0C..0x46CD01), then the madness (0x46D1FA..0x46D53A), then what the clip's
  key frames make, after the state switch (0x46DCE4). A landing raises its ring and
  then throws its footstep's puff (0x470AE9, 0x470B19; under a canopy 0x4719B9 and
  0x4719E9, 0x471B35 and 0x471B65), a flying contact its ring and then its scuff
  (0x471143, 0x4711B8). Each is made where the engine hears it
  (`lib/game/engine.ts`) and rolls the battle's one stream; the renderer only draws
  what is in the list. `unit/pigEffects.spec.ts`.
- **A landing's ring and puff are made before any pig's update.** `[exe]` A plain
  landing, a canopy's and a flying contact all come out of the contact pump
  (0x4A8B00), which the world step runs at 0x4A8955, after the bodies have moved and
  before its walk of the objects begins at 0x4A895A (`effects/child-first-update.md`,
  `movement/landing.md`, `parachute/object-landing.md`). So the two stand ahead of
  everything the pigs' updates make in that step, the smoke included, and both take
  their first step in that same step.
- `[gap]` **The remake's landing comes an engine step late, or behind the smoke**
  ([#1683](https://github.com/senyaak/pigs-of-worldwar/issues/1683)). A thrown or
  falling pig other than the acting one lands in `tumbles.update`, and a jetpack's
  pilot under a canopy in `jetpack.update`, both after `effects.owe`
  (`lib/game/engine.ts`): the puff is drawn once as it was made, at age 0, and first
  steps in the next engine step. The acting pig's landing, its jump's, is answered in
  `battle.update`, so its puff is stepped in the step that makes it, but behind that
  step's smoke, and that step is the one after the touch (`answerContact`,
  `lib/game/battle/flight.ts`). A drop-in's is made in `battle.update` too, behind the
  smoke. The ring, in all of them, waits a whole exe frame for its first step.
- **What a press of FIRE makes is made before the world's step, and is stepped in it.**
  `[exe]` The fire routine 0x48FCA0 runs at 0x47FB35, ahead of the step 0x4A8930 at
  0x47FBD4. Two presses make an effect: a target put down makes the marker, effect 5,
  whose Init builds the five 4s behind it, each rolling its speed and tint as it is made
  (0x493A4F, 0x494009; `effects/marker.md`; [weapons/homing-missile.md](weapons/homing-missile.md)),
  and a let-go makes the dark puff, effect 6, before it touches the pack (0x435C7F;
  [weapons/jetpack.md](weapons/jetpack.md)). Neither maker asks who is watching: the
  routine is the game's, run alike on every machine of a network game, so the marker is
  the battle's, not one player's picture. A HIDE decoy that passed a left-over on goes in
  an effect 6 too (0x48D8D3), and so does the first touch of a crate sent down under a
  canopy (0x4663CD the ground's, 0x46661E a body's; [thrown-crate.md](thrown-crate.md)).
  `marker` and `dark` in `lib/game/effectField.ts`, off the
  engine's own events; `unit/pressEffects.spec.ts`.
- `[gap]` **A press's effect stands behind the smoke the pigs let go in that step**, and
  its rolls come after theirs: the exe's press is over before any pig is updated, and
  `hurtSmoke.update` runs ahead of `battle.update`, which reads the press
  (`lib/game/engine.ts`; the same order as a landing's,
  [#1683](https://github.com/senyaak/pigs-of-worldwar/issues/1683)).
- `[gap]` **A dropped crate's puff comes a step late and out of its place**
  ([#1683](https://github.com/senyaak/pigs-of-worldwar/issues/1683)). The exe makes it in
  the contact pump, ahead of the walk that then steps it (0x4A8955, 0x4A895A), and a
  canopy still up is only marked finished there (0x46630C, 0x4665CA), to burst in its own
  turn of that walk, behind the puff. Here a crate's fall runs after `effects.walk`
  (`lib/game/engine.ts`), so the puff of its touch on the ground stands behind that step's
  effects and first steps in the next one, and a canopy that goes with the touch bursts
  ahead of the puff (`lib/game/airDrop.ts`, `firstTouch`).
- **Every shot of a gun or a launcher makes one effect at its muzzle**, the last thing the
  fire routine does (0x47CD88). `[exe]` (`effects/muzzle.md`,
  senyaak/pigs-of-worldwar#1695) Which one is the skill's:

  | effect | made by | what is seen |
  | - | - | - |
  | 7 | 6, 7, 8, 11, 17, 18 | a streak of fifteen small flames along the barrel, 8 pictures |
  | 8 | 9, 10 | the same a step longer, and two smaller flames a step thrown up and down, 9 pictures |
  | 9 | 12, 13, 15 | four grey puffs on the muzzle, rising 5, 15, 30, 50, 4 pictures |
  | 0x0C | 16, 28..32, 34, 39..49 | 7's streak in flames four times as large, 8 pictures |

  One a call of the routine: a burst's every round makes its own, a shotgun's ten pellets
  one between them. The flame thrower in the hand, a throw, a laid charge and what fires
  nothing make none.
  - `[exe]` The three with flames lay three at 0, a sixth and a third of a line 128 long,
    each going a third of it a step (0x4886A7, 0x488AEE), at birth and again on each of
    steps 1 to 5 (0x48B3C7, 0x48B4B7, 0x48B76C); 7 and 0x0C have room for fifteen, so
    their fifth step's are refused. Laying one rolls nothing; the shake of each is the
    three draws a step of every particle.
  - `[exe]` It has no parent: it stays where it was made, whatever the pig, the gun or the
    tank does then. It stands at bone 5 plus the skill's row (0x47A128), or at the tip of a
    mount's barrel, cut to whole units, and lies along the shot.
  - `[exe]` **A tank's lies off its shot on a slope.** It stands at the tip as drawn, the
    lean and all, but its heading is the hull's own (0x49A50E..0x49A58B) and its angle the
    gun's above the hull (0x46A979), where the shot goes along the barrel's nose (0x43EB70).
    Nosing up or down the shot's angle has the lean on top, short of upright; across a slope
    with the gun raised the shot swings to the low side: at a lean of 11.25° by 5, 11 and
    25 degrees with the gun at 22.5, 45 and 67.5. A dart fired out of a vehicle takes the
    vehicle's angle too, not the pig's aim (0x46A960).
  - It is made behind its shot, whose trail it therefore steps at once if it is still up
    ([weapons/trails.md](weapons/trails.md)), and is itself stepped in the step that made
    it. `lib/game/muzzleFlash.ts`, `lib/game/battle/mountedShot.ts`,
    `three/colouredPuffArt.ts`; `unit/muzzleFlash.spec.ts`, `e2e/002/muzzle-flash.spec.ts`.
- **What hangs on a projectile stands in the one list too, and follows it.** `[exe]`
  A laid charge's fuse 0x1D, a fire-rain droplet's flame 0x23, the jetpack's exhaust 0x21
  and 0x22 and the trails 0x14..0x17 and 0x1B are parented effects (0x487620): each
  update looks the projectile up, puts
  the effect back on it (0x48A5E1, 0x48A62D) and only then lays what it lays; the
  projectile gone, the effect parks where it was and ages out (0x48A607). Three makers:
  the projectile's constructor, last of all (0x4323F3: the fuse on kinds 52 and 53, the
  flame on 21, 0x15 on the grenades, 0x21 on the jetpack's pack, whose Init builds 0x22
  behind it, 0x488D58), its update once, at the age of two (0x43674D;
  [weapons/trails.md](weapons/trails.md)), and the jetpack's let-go (0x435E1B). Water
  finishes the first effect on whatever it douses (0x437E0B..0x437E29), and the landing
  of kinds 38..41, the mines, the one on them (0x437F82..0x437FA0,
  0x43850A..0x438530): a finished effect has its next update and goes with all it had up
  (0x48CC80, 0x4A8985). So does the let-go, ahead of hanging the trail
  (0x435DF8..0x435E16): it takes the jet 0x21, and water after it the smoke 0x22. Nothing
  at the end of a turn touches them.
  `lib/game/projectileEffects.ts` makes, moves and ends them, `lib/game/hungEffect.ts`
  steps them, off the battle's one stream, and the renderer only draws;
  `unit/projectileEffects.spec.ts`, `unit/projectileEffectsBattle.spec.ts`. An effect
  takes one update for each frame its projectile ends, at that frame's end
  (`lib/game/carriers.ts`), and goes by the battle's frames once the projectile is gone.
- **Each of those has room for so many particles, and what comes over is not laid.**
  `[exe]` The count table (0x487D34..0x488088) gives 0x14 and 0x15 thirty, 0x16 fifteen,
  0x17 six, 0x1B sixty, 0x21 a hundred and twenty, 0x22 ninety, 0x23 forty and 0x1D one; a spawn is refused by itself at the
  count (0x48A91C..0x48A923), its setter and its rolls with it, and otherwise takes the
  first dead slot (0x48A890). `lib/game/particleSlots.ts`; `unit/trail.spec.ts`.
- **Every effect shares fifty slots and one memory with the rest.** `[exe]` When a
  fifty-first is made the oldest goes for it (0x4874F0), a flame thrower's trail 0x1B
  and five others excepted (0x487410), and the one going can be the very effect that is
  building it, whose child then looks quite unlike its stage (0x4D6159;
  [effect-pool.md](effect-pool.md)). The effect made in the slot a swamp death's
  streamers came from starts on what an older one's particles left (0x488104, 0x48816C),
  and with the particle memory full a new effect shows nothing and the oldest ends early
  (0x486A18..0x486A3A; [effect-memory.md](effect-memory.md)).
- `[exe]` **A ring's radius is a signed sixteen bits, and nothing holds it or its inner
  edge at 0** (0x48A0DE, 0x48A250..0x48A2F9): a band wider than its radius reaches past
  its point and out the other side, and with a radius below 0 the whole band is on the far
  side, its width outside the radius. A sword's second ring goes there: it is out to 234 on
  its 9th frame, its hole closes on the 11th, it reaches least far, 154, on the 14th, and
  from the 18th it is a ring again, 18 to 378 out, that opens to 4,606 and 5,586, faint, by
  its last, the 49th. It never closes on its point.
  `ringBand` in `lib/game/effects.ts`, `unit/effects.spec.ts`.
- `[exe]` **A ring is closed, its last quad lying over the start of its first**: it is laid
  in thirty-three quads of 50, one more than its count of 32 (0x48A1B8,
  0x48A3AD..0x48A3B4; `effects/ring.md` § It is drawn FLAT), where a whole turn is 1638.4.
  The last goes 11.6 past the turn, 2.5°, a sliver from the ring's +x towards its +z. The
  light is added twice there only where the quad drawn later passes the depth test, so the
  sliver is brighter in part or not at all, by the angle. `RING_QUADS` in
  `lib/game/effects.ts`, `three/ringMesh.ts`, `unit/ringMesh.spec.ts`.
- `[gap]` **That sliver is always twice as bright here.** The exe writes depth and tests it
  quad by quad (`_d3d.dll` 0x1000638C, 0x1000639B, 0x100063AA), which drops a part of the
  second layer; a ring here writes no depth, so both quads always add:
  [#1750](https://github.com/senyaak/pigs-of-worldwar/issues/1750).
- `[exe]` **A ring is seen from one side only, and a plain one from below**
  (`effects/ring.md` § Only one side of it is drawn; 0x48A296..0x48A37D, `_d3d.dll`
  0x10006404). An eye over a ring sees nothing of it while its radius is above its width,
  a star of needles while it is between 0 and the width, and the whole band once it is
  below 0; an eye under it sees the rest. So of the hand-to-hand rings only the sword's
  second is ever seen from above, from its 12th frame on. A defect of the exe
  ([exe-fixes.md](exe-fixes.md)). `three/ringMesh.ts`, `unit/ringMesh.spec.ts`;
  `e2e/002/ring-side.spec.ts` reads both sides on the canvas.
- `[exe]` **A young ring's colour wraps**: each figure is `c × 400 / (age + 1)`, and of one
  past 255 the low byte is drawn and the rest is ORed into the channel above, blue's into
  green, green's into red (`effects/ring.md` § Over 255 a channel wraps; `_d3d.dll`
  0x10003E9D..0x10003EB6). So a blow is no white flash: the sword's second ring is
  (187,39,208), (113,228,176) and (233,10,154) at ages 2, 4 and 8. Once all three are within
  a byte it thins in its row's own colour, by the age alone and to its last frame. A defect
  too ([exe-fixes.md](exe-fixes.md)). `ringColour` in `lib/game/effects.ts`,
  `unit/effects.spec.ts`.
- `[exe]` **A pig crossing the water's edge splashes, effect 0x0E, once each way**
  (`water/splash.md`). In: a step that comes down in it, and a fall, a flight, a canopy or a
  way out of a vehicle that ends in it, a dead pig's fall too (0x470223). Out: the step onto
  dry ground (0x46BDB6), or up onto something, the water still under it or not (0x46BF2A).
  Any pig, whosever turn it is, where the step or the fall left it, at the ground's height
  there (0x488C19), which the remake makes its own water line. Not as it is thrown out of
  the water, nor in a mount. `lib/game/waterCrossings.ts`, looked at right after the pigs'
  updates, so a flight brought down after them splashes in the next step;
  `unit/waterCrossings.spec.ts`.
- `[exe]` **A projectile's skip off water leaves 0x0D, not the splash** (0x437EA8;
  `weapons/fire/water-skip.md` § What the skip leaves): twenty small grey droplets from the
  contact, 20 to 49 up and −10 to 9 along each level axis, each rolled z, up, x as it is laid
  (0x488BB2..0x488BF1), falling 10 a frame, gone together on their fifth update. Type 0x0F in
  `ptp1` (0x486E47). `lib/game/skipSpray.ts`, `unit/skipSpray.spec.ts`. A flying pig's skip
  keeps 0x0E (0x470F1D).
- `[exe]` **A laid mine puffs as it beds into the ground**, effect 6 at its middle, at the
  turn's end and not as it is put down (0x437385; `weapons/mines/plant-pass.md`). One the
  pass turns down has the click alone. `minePlanted` in `lib/game/mines.ts`;
  `unit/minePuff.spec.ts`.
- `[exe]` **A splash's three rings lie 500 under the water** (0x48C71E, onto the y of
  0x488C22), so what is seen from over it is the white cloud and the grey spray.
  `SPLASH_EFFECT` in `lib/game/effects.ts`, `unit/effects.spec.ts`.
- `[exe]` **A burst's children are made one after another behind its blast**: a
  child's fuse is rolled (0x432080, a droplet's a second time at 0x43209D), then its own
  effect is made and rolls, and then the next child's. The ones of the ring come first
  and the upright one, which the camera takes, last (the mine shell's five from 0x43494A
  to 0x434BBD, the fire rain shell's eight droplets 0x4345E5..0x434847).
  `lib/game/lobs.ts`; `unit/fireRainShell.spec.ts`, `unit/projectileEffectsBattle.spec.ts`.
- `[gap]` **The projectiles and the effects are stepped one after the other, not
  mixed** ([#1683](https://github.com/senyaak/pigs-of-worldwar/issues/1683)). In the
  exe they stand in one list in the order they were made, so a second round is updated
  after the first one's trail. The engine's step runs every projectile
  and then the list of effects: what differs is the order of the rolls when a projectile
  rolls in a frame that an older effect rolls in too, and a blast raised by a burst, which
  the exe steps in that same walk when the burst projectile had anything behind it, its
  own trail say (0x4A896B), and the engine a step later.
- `[gap]` **The pigs' updates are not run one pig at a time.** The exe updates a
  whole pig, smoke to clip, before the next one in the list
  (`effects/child-first-update.md`); the engine's step runs every pig's smoke, then
  every mad pig, then every pig's hooves, breath and dust in turn. So where two pigs
  make effects in one step, or one pig's clip makes two kinds, the order of them, and
  of their rolls, can differ from the exe's.
- **What waits on the effects counts neither an idle parent nor a late child's last
  frame.** The remake's own until
  [#1189](https://github.com/senyaak/pigs-of-worldwar/issues/1189): `busy()`
  leaves out a parent with nothing more to let go, and the last frame of a cloud, a
  burst or a jet that was first stepped a frame late, and everything a pig lets go,
  or a smoking one would hold its turn for seconds, and what hangs on a projectile,
  which is waited on itself, and a target marker and a dark puff, and what a
  round leaves where it ends, or every shot would end its turn later (`waitedOn`,
  `lib/game/effects.ts`). A ring is counted to
  its end, so one stepped on its birth frame is waited for a frame less: a landing's has its puff behind it and holds five
  frames, and only a ring with no puff and nothing else behind it, a clip's thud for
  one, holds six. `unit/effectWalk.spec.ts` holds each effect's frames.
- **A cattle prod's hit throws, beside its three rings, fifteen puffs that
  shiver where the blow landed.** `[exe]` Row 9, alone of the four melee rows, has a live
  burst, its stage K: fifteen particles on the effect's first frame, up 0, out 0,
  gravity 0, jitter 50, age step 6, colour (11,7,15) (`effects/melee-and-breaking.md`,
  row 9's K, the table's bytes from 0x4D6760; the order of the twelve is
  `effects/burst.md`'s). `hitEffectOf(5)` in `lib/game/effects.ts` carries it and
  `unit/effects.spec.ts` holds it to the row, and `e2e/002/burst-colour.spec.ts`
  reads them on the canvas in the row's colour.
- **A burst's puffs wobble: every frame each axis of a puff's position is nudged
  by anything in ±its stage's jitter.** `[exe]` The jitter, `param(base+3)`, lands
  in the particle's `[+0x1C]` as the setter's a4, and non-zero sets flag bit 0
  (`effects/burst.md`; `effects/particle-setter.md`); with that bit set the
  per-frame loop adds `rand() % 1024 × g >> 9 − g` to x, y and z in turn, before
  gravity and the velocity (`effects/system.md`, § The particle,
  0x48A6D6..0x48A735). A stage whose jitter is 0 — row 0's K, row 6's K — has the
  bit clear, draws nothing and moves on its velocity alone. For stages K and L the
  slot is the notes' reading by parallel with 0x48C160 (`effects/burst.md`, § Open).
  The advance loop of `lib/game/effects.ts` applies it through the one law every
  setter particle shares (`particleJitter`, `lib/game/motes.ts`), rolled off the
  battle's seeded stream, three draws a puff a frame; `unit/burstJitter.spec.ts`
  holds it.
- **Every particle that falls under the exe's y −5000 is gone that frame, young
  as it is.** `[exe]` In the one per-frame pass every effect's particles take, the
  y move is followed by a signed compare against −5000 (0xEC78): under it the age
  is set to 100, and the particle is retired with the dead ones (0x48A75A..0x48A762,
  `jge` at 0x48A760, so exactly −5000 lives; `effects/streamers.md` § The
  particles; retired through 0x48CB60, `effects/system.md` § The particle). An
  absolute height: it bites only for a particle that falls far below the map's
  zero, as a streamer's head does when the pass, which has no ground test, lets
  it fall through. `lib/game/motes.ts` holds it in the one step every setter
  particle takes (`MOTE_FLOOR`, `stepMote`), so the motes, a flame thrower's
  trail, a burst's puffs and every streamer and smoke jet take it; `unit/particleFloor.spec.ts`
  holds it, and `unit/streamers.spec.ts` and `unit/smokeJets.spec.ts` for the
  streamers and the jets.
- **Every hoof that lands throws a little puff in the ground's colour.** `[exe]`
  The footstep routine ends by building one effect at the hoof — bone 11 for foot
  1, bone 14 for foot 2, the feet for a whole-body scuff — and the ground's switch
  picks its id, 0x27..0x2D (`effects/hoof-puff.md`, 0x475421). The id reads no row;
  what it has is Init's trail cloud: twenty records in the 44° cone at up 1 and out
  1, gravity 10, size 2, an age step of 20, so five frames (0x489268, 0x4892DF,
  0x48946F, 0x489475). Grass is dark green (0,4,0) on type 1 and a dusty brown
  (10,8,3) on type 0, sand brown (7,5,0), water a pale blue-white (13,13,16) on
  type 4 and the dusty brown on type 10, snow and ice white; stone, metal, wood
  and the lava tile show nothing, their effect standing in the list as long as the
  others' (0x489276, 0x4890BE). The twenty records are rolled as the effect is made,
  three draws each (0x489890). `unit/hoofPuff.spec.ts`.
  `lib/game/hoofPuff.ts` holds the table, `lib/game/footsteps.ts`
  puts the hoof's point on the step, and `three/hoofPuffs.ts` draws each record the
  way every cloud is drawn, a flat square added to the ground (above): sand's adds
  (43,31,0), so the dust is lighter than the sand it is thrown from
  (`e2e/002/hoof-puff.spec.ts`). The second
  register the switch loads goes to the controller on a landing, never on a walk
  (0x47549D), and is not built.
  On a BRIDGE the puff is the tile's with the feet within 32 of the landscape,
  and none with them held higher: the default arm, 0x2D
  ([bridges-and-ramps.md](bridges-and-ramps.md)).
- **At night only a hoof in water throws a puff.** `[exe]` On a map of moods 2, 3 and
  4 (`nightFor` in `lib/game/sky.ts`) Init fills, sizes and ages the water's id, 0x27,
  alone (0x48936C..0x489396). The other grounds' effect is made and lives its five
  updates, and rolls nothing, its records never aimed (`effects/hoof-puff.md` § At
  night). What they show is what the effect's slot and memory were left with, nothing
  where they were never used; the remake shows nothing always, its slots not
  handing a cloud's size on yet ([#763](https://github.com/senyaak/pigs-of-worldwar/issues/763)).
  `unit/hoofPuff.spec.ts`; [exe-fixes.md](exe-fixes.md).
- `[gap]` **The footstep's own two rolls are not off the battle's stream.** Before it
  builds the puff the routine rolls the volume of each of its two sounds (0x4753AA,
  0x4753E6; `anim/audio-events.md`), two draws a step; the remake's sound rolls its own
  (`playCue` in `src/renderer/src/audio/battle.ts`).
- **Every hoof that lands leaves its print too** ([hoofprints.md](hoofprints.md)).
- **A bystander turning on the spot makes no step.** `[exe]` A pig that is not
  the acting one and wears clip 4 leaves the footstep routine at its first test
  (0x47503d..0x475049 → 0x4754a0, `effects/hoof-puff.md` § The call): no sound
  and no puff. The acting pig's turn steps as any clip does. `stepsFor` in
  `lib/game/footsteps.ts`.
- **A flying pig's scuff on the landscape throws the ground's puff at its
  feet.** `[exe]` The thud's footstep, `Pig::Footstep(0, 0x28, 0, 0)` (0x4711b8,
  a landscape contact only, `movement/landing.md`), is the same routine as a
  step: its sound and its puff, at the body's position less its foot offset
  (0x4751da..0x475270). `lib/game/engine.ts` throws it off `thudded`.
- **A pig a blast or a flame-thrower round has hurt smokes for a while after.**
  `[exe]` The pig's word `[pig+0x1B4]` is raised, never lowered, by a blast to
  `points·25/30` (0x477C90, `weapons/fire/blast-throw-not-in-onhit.md`) and by a
  round of kind 0x17 (14 FLAME THROWER) or 0x2D (the pillbox's 46) to 125, every
  round that lands, the absorbed ones included (0x478773..0x478781,
  `weapons/fire/hit-by-projectile.md`): five seconds, at the battle's 25 steps a
  second (`scale/frame-rate.md`). While it is above nought the pig's update
  falls it by one a frame and, one frame in sixteen at random, lets effect 0x26
  go in a box about the body's point, ±64 across and −128..+127 up
  (0x46CC0A..0x46CD01); it is zeroed when the pig is taken off the map (0x46823C),
  so a dying pig smokes on until then (`effects/hurt-smoke.md`). Effect 0x26 is
  five particles of type 0x12 on five frames from one spot, each rising faster and
  faster, swelling to 225 across and fading from a grey of 50 to nothing in seven
  frames. `lib/game/hurtSmoke.ts` keeps the word and rolls the gate and the box off
  the battle's stream, as the exe rolls them off its one `rand`;
  `lib/game/hurtPuff.ts` is the puff, which rolls nothing as it is made (0x488C57) and
  then three draws a particle a frame, the one it is retired in too
  (0x48A6D6..0x48A735), `three/hurtSmokeArt.ts` draws it through
  `three/moteSprite.ts`, and `e2e/002/hurt-smoke.spec.ts` reads it on the canvas.
- `[exe]` **A fire-rain droplet's touch smokes a pig too.** The contact arm
  for kinds 0x15 and 0x16 raises the word to 125 (0x477E05..0x477E13,
  `weapons/fire/contact-toss.md`). Kind 0x15 is the droplet
  ([weapons/fire-rain-droplet.md](weapons/fire-rain-droplet.md),
  `lib/game/droplet.ts`), not the air strike's bomb, which is kind 2; kind
  0x16's id, 0x19A, is built nowhere.
- **A fire-rain droplet is seen as its flame, effect 0x23: puffs of fire added to
  the picture.** `[exe]` The constructor's arm 0x4324BB hangs effect 0x23 on the
  droplet at offset zero and leaves the droplet itself undrawn (0x4324ED,
  0x4324F2). The id reads no row (0x4881DC, 0x48BC65): Init lays one particle of
  type 0x1C where it is born (0x48912E), and the update arm two a frame on the
  droplet's centre (0x48B0CF), laid still. Type 0x1C (the setter arm 0x486FDC) is
  the 0x4210 grey at brightness 22, size 0 growing 12, jitter 30 a frame on every
  axis, no gravity, and an age step of `rand() % 20 + 8` each: so a puff is
  first drawn 112 to 400 across, tinted a grey of 100 to 126, and in 3 to 12 frames
  swells past a thousand while it fades to nothing, about a dozen alive at once.
  It is ADDED (flags 0x5A, 0x489D9D), so it brightens what is behind it. In flight the puffs string out along
  the path; lying, they heap on the spot. When the fuse ends or the droplet
  touches a pig no more are laid and the last ones live out, twelve frames at
  most (0x48A5FB, 0x48A607); on water the douse arm finishes the flame with all
  its particles at once (0x437E0B..0x437E29) (`effects/fire-rain-flame.md`).
  `lib/game/dropletFlame.ts` is the flame, `three/dropletFlames.ts` draws it, and
  `unit/dropletFlame.spec.ts` and `e2e/002/droplet-flame.spec.ts` hold it to the
  note and the canvas. Every setter particle's size divides `growth·age` by ten
  whole, cut toward zero (0x489CDA..0x489CF3), which `lib/game/motes.ts`,
  `moteSize`, does. The puff wears `ptp0` (0x486FFD), so its grey comes out dark
  red through orange to near white. Not built: a second step the particle carries,
  which the draw does not read. Each
  burning droplet keeps one of the fifty slots ([effect-pool.md](effect-pool.md)).
- `[exe]` **A smoking pig that goes into a building or a vehicle smokes on in
  there, about the middle of the mount.** The pig's update runs on every step in
  every state (0x4A8982) and its smoke block tests none (0x46CC0C..0x46CD01), so
  the count goes on falling and the puffs go on until it is out. The body they
  come up around is the mount's: a building's seat 0x4400B0 writes the
  building's x, y and z on it every frame (0x440124..0x44018D), a vehicle's
  0x49A490 the hull's (0x49A5F2..0x49A652) (`objects/inside-update.md`). That is
  the point the mount is drawn at (`lib/game/mountCentre.ts`): a building's
  record centre, 96 over the ground for a hull. `Indoors.seatedAt` hands it to
  `lib/game/hurtSmoke.ts`; a puff stays where it was made, so a hull that drives
  off leaves its puffs behind. `unit/hurtSmokeInside.spec.ts`.
- `[exe]` **Nothing starts a smoke on a pig inside.** Its body is out of the
  physics from the door in to the door out (bit 0 of `[body+0x44]`, 0x46A0ED,
  0x46A3F4), and no sweep takes such a body (0x406A3F), so none of the three
  raisers is reached (`objects/inside-update.md`): a blast passes it by
  (`lib/game/wreck.ts`, `Wrecks.sheltered`), and a gun's round and a fire-rain
  droplet go through it (`lib/game/bodyTouch.ts`, `bodied`), with no damage, no
  knock and no smoke. It matters where a pig stands out of its mount's box: the
  top of a TANK's is 288 over the ground, a pig's 320.
- `[gap]` **A moving hull's puff can be one step behind it.** The world step runs
  a pig's update and its hull's in the map's record order
  (`objects/load-order.md`), so a pig listed before its hull puffs about the place
  the hull had the step before, 32 or 64 units back
  (`objects/inside-update.md`). The remake puffs about where the hull now is.
- **An effect's collider is a sphere of radius 35** (0x4a8f42, via
  `jmp [eax*4+0x4a90CC]` at 0x4a8ece where `eax = type - 0x1357`, built by
  `0x407AF0` at 0x4a9044). It does not need to grow — that idea was invented to
  prop up a misread range and is gone.
