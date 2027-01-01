# A mission's colours

- `[exe]` **Each mission changes the colours of what it is played in.** The
  mission's 60-byte record at 0x4D5210, the one that names its sky, goes with
  the map's models, the pigs' skins, faces, weapons and hats into the drawing
  library, which rebuilds each texture's palette by it before the texture is
  made; the ground's textures take the same record. Three steps, in order, in
  whole numbers on the five bits a channel has, each cut to 0..31: some steps
  toward the colour's own grey; lighter by 3 and by what the record says; a
  share of the way to the colour's brightness in one tint.
  `lib/formats/repaint.ts` is the steps, `lib/game/missionColours.ts` the 53
  records. `library/palette-colour.md`, dll 0x10013059..0x100133FC, the ground
  0x100077F8..0x10007B62.
- `[exe]` **What is seen**: night and space (BAY, BUTE, CREEPY2, CMASS, LUNAR1)
  stand 60% of the way to a dark blue; OASIS and SEPIA1 25% of the way to
  brown; every other map is 1 to 5 of 31 lighter than its files, 11 of them
  with a slight green and 10 with a slight red. `library/palette-colour.md`
  § What the records hold.
- `[exe]` **The transparent word 0x0000 is passed over, and nothing becomes
  it**: a colour that comes out of a step all 0 gets red 1 (dll 0x1001313D,
  0x10013220, 0x100133BE). The semi-transparency bit is carried round the
  steps. Black with that bit, 0x8000, is a colour like any other and is
  lightened, and all of this is before the library asks which texels are
  see-through (0x100134FC), so in this art it is drawn
  ([formats.md](../formats.md) § Which texels are see-through).
- `[exe]` **A model's texture changes in its first 16 colours only** (dll
  0x1001316D), a ground texture in all (0x100078D6). The ground's routine takes
  the ripple `wat02` and the buried mine's `Mine.tim` too
  (`water/drawing.md` § The ripple TIMs, `scanner/visibility.md`).
- `[exe]` **Outside a battle a pig wears TRENCH's record**, whatever is to be
  played: SELECT TEAM's, its hat, and the load screen's grunt (0x48604D). But
  the grunt that crosses right after a battle still wears that battle's: the
  crossing (0x47E588) comes before the battle's art is let go (0x47E6B9) and
  the front end's loaded again (0x47E6C6). `FRONT_END_COLOURS`;
  `LastScreen.colours` in `ui/battle/lastScreen.ts`, `ui/gruntParts.ts`.
- `[exe]` **Nothing else changes**: the dashboard, the scanner, the effects,
  the weather, the sky, the front end's art and the debrief's token are loaded
  with no record. The rules and the computer read none of it: a ground texel's
  bit 15 and its being 0 are the same before and after.
- `[exe]` **A generated level takes the first record of the mood its SKY row
  asks for** (0x41A4E0..0x41A54E): SUNNY ROAD's slight green, SUNSET SNIPER's
  slight red, NIGHT BAY's dark blue, GLOOMY TRENCH's, lighter
  ([generated-level.md](generated-level.md) § The sky).
- `[deliberate]` The proving ground is the remake's own map and takes the
  record its sky gives it, the same ROAD's, for every piece on it, whichever
  map the piece is from.

Specs: `unit/missionColours.spec.ts` (the steps and the records),
`unit/bodyArts.spec.ts` R5, `e2e/000/mission-colours.spec.ts` (which archives),
`e2e/002/night-colours-paint.spec.ts` (BAY on the canvas).
