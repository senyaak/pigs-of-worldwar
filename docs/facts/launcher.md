# The start-up launcher, and the size of the picture

- `[exe]` **Every start opens with the launcher**, a dialog box ahead of the
  game's own window, the films and the menus: the host's start calls it with no
  condition (0x481230 at 0x47F31D). **Start** goes on into the game; **Quit**,
  Esc and closing the box end the app, and nothing is remembered (0x4814AD,
  0x481494, 0x4813F9, 0x47F324..0x47F367). `library/display-mode.md` § The
  launcher. Code: `src/main/launcher.ts`, the page
  `src/renderer/src/launcher/main.ts`; spec `e2e/001/launcher.spec.ts`.
  Before the game folder is known it stands without its picture, which is a
  bitmap in the exe itself (resource 109, 187 by 233;
  `src/lib/formats/exeBitmap.ts`, `unit/exeBitmap.spec.ts`).
- `[exe]` **Three lists**: Display Adaptor, Display Mode and Detail Level, what
  they were left on remembered for the next start. A first start is the first
  display, 640x480 and High Detail (0x4815F8, 0x481600, 0x481608). The file is
  the exe's own line, `d0 x640 y480 l0` (0x4D236C), kept in `userData` and not
  in the installation, apart from every save: it is the machine's and no team's.
  Code: `lib/game/launchSettings.ts`, `src/main/launchFile.ts`; spec
  `unit/launchSettings.spec.ts`.
- `[exe]` **Its keys are a standard dialog's**: the box's own procedure answers
  none, so they are the ones Windows gives it. Tab goes round Start, Quit and the
  three lists; the arrows step a list; Enter is Start unless Quit has the focus;
  Esc is Quit (`library/launcher-box.md` § Its keys). The lists and the buttons
  are the platform's own controls, which the pointer drives by itself.
- `[exe]` **A battle is drawn at the Display Mode's size, everything else at
  640x480**: the films, the menus, the world map and the debrief
  (0x47F126..0x47F168; `library/display-mode.md`). The battle's 3D view and its
  dashboard are one picture of that size, scaled to the window with its shape
  kept, as the front end's is: `three/scene.ts`, `ui/hud.ts`, `index.html`'s
  `#battle-canvas`. Spec `e2e/002/detail-level.spec.ts`. The dashboard's
  pieces are as big in pixels at each size, but for the sights' two black bars,
  as tall as the screen ([hud.md](hud.md)).
- `[deliberate]` **The modes offered are 640x480, 800x600 and 1024x768.** The exe
  lists what the adaptor reports, 16 bits a pixel, 640..1024 wide and 480..768
  tall (0x48171B..0x48174C). The remake draws into a picture of its own, which
  no display has to report, so it offers the 4:3 sizes of that range.
- `[deliberate]` **Display Adaptor lists the machine's displays**, the primary
  one first under DirectDraw's name for it, "Primary Display Driver", the others
  by the name the system has for them: choosing one opens the game's window on
  it.
- `[gap]` The launcher speaks English only. The exe's has the captions and the
  levels in German, French, Italian and Spanish too, by the language the game was
  installed in (0x4814D0, 0x481D80); #1350 builds it.
