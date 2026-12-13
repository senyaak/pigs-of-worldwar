# Input goes through the controller — including tests

`src/renderer/src/input/controller.ts` names what a player can do
(`walkForward`, `turnLeft`, `jump`, `endTurn`). Keys, on-screen buttons and
the e2e suite all call the same `press`/`release`/`tap`. **Never synthesise
key events in a spec** — that tests a parallel path, and a broken keybinding
would still pass. Use `e2e/controller.ts`. The one exception is a spec whose
SUBJECT is the keyboard, and there are two: `e2e/001/mapchain.spec.ts`, and
`e2e/001/controls.spec.ts`, whose capture binds a physical key; each says so
in its own words.

**ONE keydown is ONE action, and one action reaches ONE view.** Every view
binds its own map on the same `window` gated on being the view that is up, and
that gate holds right until a view hands over SYNCHRONOUSLY — which the
briefing does, showing the battle from inside the dispatch. So the same Space
arrived twice: once as the briefing's `menuSelect`, once as the battle's
`jump`, which cut the squad's parachutes on the drop-in's first frame. Two
guards, because the leak has two halves: `bindKeyboard` calls
`stopImmediatePropagation` on any event it consumes, and `MENU_ACTIONS` keeps
the frontend's verbs out of the battle's queue, which no event listener could
have reached. `[play]`, and the exe agrees — its own canopy cut tests the pad
for a FRESH press (0x490c20).

**An action is SPENT the moment it changes the view.** `show()` calls
`controller.stopDispatch()`, which ends that action's delivery to the rest of
the listeners. The two-listener leak above is the keyboard half of this; the
half no event can reach is a view handing over inside one `fired()` pass, and
it bit twice — the battle queueing the briefing's key, then the briefing
taking the map's. Anything new that changes the view goes through `show()`,
which is where the rule lives.

## The joystick's stick

**A plugged-in joystick's main stick reaches the battle as the exe's two
signed bytes, X and Y, every pass.** `lib/game/stick.ts` is the controller's
step and `renderer/src/input/pad.ts` the device under it, the browser's
gamepad standing in for DirectInput. The stick does NOT go through the
controller: it is an axis, not an action, and its d-pad keys are held beside
the controller's own set in `input/battleInput.ts`, so the stick letting go
never lets go of a key.

- `[exe]` **The dead centre is wide**: DirectInput's dead zone of 5000, the
  middle half of the travel, and then strictly inside ±2048 of what is left;
  past that an axis is clamped to ±30000 and scaled `v × 127 / 30000` toward
  zero, so a byte is 0 or 8..127 in size (`frontend/analog-input.md`,
  0x44C81B, 0x45D953..0x45D9F5).
- `[exe]` **Byte 0 is X, byte 1 is Y, bytes 2 and 3 are always 0**, and the
  battle keeps last pass's bytes beside this pass's — `[game+0x44C]` is
  `[game+0x444]` one pass late (0x45D9F0..0x45DA02; § The answer in one
  table). Twist, throttle, a second stick and the hats are read and never
  used.
- `[exe]` **In the drop, the pause, the beat at the top of a turn, the end of
  the battle and the skill menu the stick is also the d-pad**: a push holds
  the walk key on its side, fresh when it was not held last pass. In play it
  sets no key (0x45DA0B..0x45DA43, the flag 0x490498..0x490547).
- `[exe]` **Nothing chooses the joystick**: the first that answers is used,
  picked on every visit to the main menu (0x426D4E..0x426D70). The browser
  only shows a pad once it has been touched.
- `[gap]` **The pad's 32 buttons are not built**: they give the keys' bits
  from FIRE up against twelve pad bindings (0x45DA47..0x45DB55), whose
  defaults are unread — senyaak/pigs-disasm#221.
- `[exe]` **The second test of the flag, `[game+0x43C]` = 1, is the network
  game's pause panel, and no single-machine game reaches it**
  (`frontend/network-pause.md`, senyaak/pigs-disasm#268): the byte is 1 only
  while that panel is open at this machine (0x4920BF, under the network flag
  `[game+0x320]`, 0x49208E), and then the stick is a d-pad in every mode
  (0x4904BB). The campaign, a skirmish, MULTI-PLAYER on one machine, the
  training ground and DEMO MODE all leave it 0. The panel belongs to the
  network game, [netplay.md](../netplay.md) § The pause in a network game.
- `[exe]` **In play the stick walks and turns, while no walk key is down**
  (`lib/game/stickDrive.ts`, through the battle set in
  `lib/game/controls.ts`; `frontend/analog-input.md` § The readers, axis by
  axis). Forward or back walks at the walk keys' full request however far it
  is pushed (±0x40 by the sign, 0x492D55..0x492D6E); left and right turn by X
  halved twice toward zero, 31 a frame at a full push against a held key's
  32, 2 at the smallest (0x492D84..0x492DA1). Any walk key down, a cancelling
  pair included, and the stick is not read that frame (0x492D35). It never
  aims: the aim takes byte 3, always 0 (0x492DAF..0x492DC9).
- `[exe]` **A hull or a gun takes the stick as it takes the keys**: the same
  request reaches its slot, which halves it toward zero for a hull (0x49B9E5:
  a full stick turns it 15, a key 16) and quarters it for a gun (0x4402DD: 7
  and 8) (`lib/game/drive.ts`, `lib/game/gunTurn.ts`).
- `[gap]` **The sights do not read the bytes yet**: #430. The guided missile
  does ([weapons/guided-missile.md](weapons/guided-missile.md)).
- `[gap]` **Picking a pig by the stick is not built**: SELECT PIG, the custom
  game's mode 5, is not in the remake at all; there a push past 64 of 127 is
  a direction key's press (0x492741..0x49276E). The mode is #495, and
  the stick's part waits in #429.
- `[exe]` **A walk key down is a bit of its own**, not only an axis: the input
  word keeps the four, and a pair held together is two bits down though the
  axis cancels to rest (0x4948EE). `Held['walkKeys']` carries it
  (`lib/game/controls.ts`).
