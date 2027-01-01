# Input goes through the controller — including tests

`src/renderer/src/input/controller.ts` names what a player can do
(`walkForward`, `turnLeft`, `jump`, `action`). Keys, on-screen buttons and
the e2e suite all call the same `press`/`release`/`tap`. **Never synthesise
key events in a spec** — that tests a parallel path, and a broken keybinding
would still pass. Use `e2e/controller.ts`. The one exception is a spec whose
SUBJECT is the keyboard, and there are two: `e2e/001/mapchain.spec.ts`, and
`e2e/001/controls.spec.ts`, whose capture binds a physical key; each says so
in its own words. With no window, `unit/nameKeys.spec.ts` is another: the
letters typed on NAME ENTRY are keys and no action (`input/nameKeys.ts`).

**ONE keydown is ONE action, and one action reaches ONE view.** Every view
binds its own map on the same `window` gated on being the view that is up, and
that gate holds right until a view hands over SYNCHRONOUSLY — which the
briefing does, showing the battle from inside the dispatch. So the same Space
arrived twice: once as the briefing's `menuSelect`, once as the battle's
`fire`, which cut every canopy on the drop-in's first frame. Two
guards, because the leak has two halves: `bindKeyboard` calls
`stopImmediatePropagation` on any event it consumes, and `MENU_ACTIONS` keeps
the frontend's verbs out of the battle's queue, which no event listener could
have reached. `[exe]`: the canopy cut tests the pad for a FRESH press
(0x490C20), so a Space still down off the briefing is no press in the battle
either — `bindKeyboard` takes an auto-repeat for a key held and never for one
struck.

**An action is SPENT the moment it changes the view.** `show()` calls
`controller.stopDispatch()`, which ends that action's delivery to the rest of
the listeners. The two-listener leak above is the keyboard half of this; the
half no event can reach is a view handing over inside one `fired()` pass, and
it bit twice — the battle queueing the briefing's key, then the briefing
taking the map's. Anything new that changes the view goes through `show()`,
which is where the rule lives.

## The keys of a battle

**A battle answers the sixteen bindings in force, the ones CONTROLLER SETUP
writes, and no other key.** `[exe]`, `frontend/control-bindings.md`: the pad
word is built from the live copy `[0x5208D8]`, whose defaults 0x45DC30 sets.
`WORD_ACTIONS` in `input/bindings.ts` says what each word does here and
`battleKeys` turns a physical key into it; spec `unit/battleKeys.spec.ts`,
and `e2e/001/controls.spec.ts` for a key rebound.

| word | name | default | in a battle |
| - | - | - | - |
| 0..3 | FORWARD, BACK, LEFT, RIGHT | the arrows | walk and turn; the cursor of an open menu |
| 4 | ACTION // CANCEL | BACKSPACE | a door; the weapon put away; the skill menu shut |
| 5 | FIRE // SELECT | SPACE | fire; choose in a menu; cut the canopies |
| 6 | JUMP | R.SHIFT | jump |
| 7 | WEAPONS MENU | RETURN | open the skill menu |
| 8, 12 | AIM // LOOK | R.CTRL, KEYPAD / | the aim view, while held |
| 10, 11 | ANGLE DOWN, ANGLE UP | PAGE DOWN, PAGE UP | aim down and up |
| 14 | PAUSE | ESC | the pause |
| 9, 13, 15 | no name | KEYPAD 7, KEYPAD *, KEYPAD . | nothing but end a wait on any key |

- `[exe]` **Down the rifle and barrel cams the walk keys aim and turn, and the
  ANGLE keys do nothing** (`weapons/fire/aim-view-input.md`, the arm 0x495B29;
  the `sights` set in `lib/game/controls.ts`, `lib/game/sights.ts`; specs
  `unit/aimViewKeys.spec.ts`, `e2e/002/aim-view-keys.spec.ts`):
  - FORWARD LOWERS the aim (0x495B83..0x495B95) and BACK raises it
    (0x495C3E..0x495C4E), the view and the shot together; LEFT turns the pig
    left and RIGHT right (0x495D0F..0x495D22, 0x495DE1..0x495DF2).
  - FORWARD with BACK does nothing, nor does LEFT with RIGHT (0x495B30..0x495B3B,
    0x495CC0..0x495CC8). The pair leaves its ramp as it was, the last hold's too:
    the key left goes on from it.
  - A key's first pass is worth 1 of 4096, and each pass it stays down one more, to
    16 (0x495B49..0x495B6D); the opposite key pressed as it is let go starts at 1
    again. The ramp counts the exe's 40 ms passes and the turn is laid evenly over
    the battle's steps (`lib/game/scopeKeys.ts`). It goes with the view, coming up
    or put away (0x492ECF..0x492EE1, 0x492915..0x492936).
  - **A PILLBOX takes a quarter of each pass, toward zero** (0x4402D9..0x4402E8;
    `lib/game/battle/driving.ts`): LEFT or RIGHT held down its barrel cam turns it
    nothing for three passes, then up to 4 of 4096 a pass from the sixteenth, and
    the stick turns it by the same quarter (0x495E7A). With the aim view down a
    held key turns it 8 a pass.
  - ANGLE UP and ANGLE DOWN are tested nowhere on that arm. In the throw camera,
    every other weapon's aim view, they aim as usual (0x495883..0x49590A).
- `[exe]` **On the targeting cursor one key of a pair wins**: FORWARD with BACK
  moves it forward (0x4962AC, 0x4962AE), LEFT with RIGHT moves it left
  (0x496214, 0x49621B), each at the ramp it has held alone
  (`weapons/targeting.md` § Moving the cursor; `padTargetView` in
  `lib/game/targetView.ts`).
- `[exe]` **ACTION is three things, by where the pig is**
  (`lib/game/battle/actionKey.ts`, `unit/actionKey.spec.ts`):
  - At a door, or inside, it is the DOOR (0x49293C..0x4929D9,
    0x492EF6..0x492FC6), whatever is in hand, the three air calls 57..59
    apart; the hands are emptied first (0x49298C, 0x492F01).
  - Anywhere else it PUTS AWAY the weapon that is out (0x4936D1..0x49372B), in
    the aim view and the targeting view too. A skill whose byte +8 is clear is
    never out (0x493BC8..0x493BFB), so ACTION does nothing with 56 SHOCKWAVE in
    hand: it stays there and can be fired (0x4936EF..0x4936F7). While a charge
    builds it does neither (0x492958, 0x4936E5).
  - In the skill menu it SHUTS the menu, and what was in hand stays there and
    is drawn again (0x4934B7..0x4934F3). The menu's own key does nothing while
    it is open (`turns/kept-turn.md`).
- `[exe]` **FIRE selects in the skill menu and cuts the canopies** —
  in START OF GAME and START OF TURN only, on the pigs and never on a crate's
  (0x490BEC, 0x49112C; [turns.md](turns.md)).
- `[exe]` **On a generated level's card LEFT and RIGHT light an item and FIRE
  takes it**, whoever's turn is to come, and nothing else but PAUSE is read
  (0x490976..0x490B71; [generated-level.md](generated-level.md) § The pregame
  card).
- `[exe]` **A wait on any key ends on any key at all**: the latch
  `[0x520840]` is raised by every key the window hears (0x47EBAD..0x47ED8B,
  0x480870). The pig map's phases, the loading pig, the briefing and the
  newspaper ask it through `anyKey`, one phase or page a key.
- `[exe]` **PAGE UP is the network battle's chat key besides**, whatever word
  holds it and even with none (0x45D8F2..0x45D918; [network-battle.md](network-battle.md)
  § The chat line). It ends no wait.
- `F1`, the asset browsers, is the remake's own tool and no binding. The
  training ground's steps are `pow.step(n)` on the console, with no key.

The menus' keys do not read the bindings: they are the window's own, RETURN,
BACKSPACE, ESC and the arrows ([menu-back-keys.md](menu-back-keys.md)). The
menus' pad does.

## The joystick's buttons in a battle

**A button bound to a word does what the word's key does**, the table above.
`renderer/src/input/battleInput.ts` reads the pad once a pass, ahead of the
calls it makes on the battle, so a network game and a recording see the pad as
they see the keys. `lib/game/battlePad.ts` says which of the held buttons is a
press. Specs `unit/battlePad.spec.ts`, `e2e/002/pad-battle.spec.ts`.

- `[exe]` **The defaults** (0x482340, `frontend/control-bindings.md`), by
  DirectInput's index, which the browser's stands in for: 0 FIRE // SELECT, 1
  WEAPONS MENU, 2 ANGLE DOWN, 3 JUMP, 4 ACTION // CANCEL, 5 ANGLE UP, 6
  AIM // LOOK, 8 PAUSE. 7, 9, 10 and 11 hold the words with no row, 9, 15, 12
  and 13: 10 is a second AIM // LOOK. The four directions have no button, the
  stick is theirs (0x45DA4D).
- `[exe]` **Every side played at one machine has the same bindings**, team 0's,
  keys and buttons (0x485B2D, 0x485CB9), and what CONTROLLER SETUP or a loaded
  army changed is in force for them all. So one joystick serves whichever side
  is up.
- `[exe]` **A key and a button of one binding are one bit** (0x45D700). The
  second of the two to go down presses nothing, and letting one go does not let
  go of the other.
- `[exe]` **What a press is measured against**
  (`frontend/battle-input-bits.md` § What a fresh press is measured against):
  - Last pass's word, in play.
  - A word with every bit up on a battle's first pass (0x48F19C), so FIRE still
    down off the page before cuts no canopy. With the computer to open it is an
    empty one, and the same FIRE cuts them (0x48F1A8).
  - An empty word on the first pass of a turn (0x48FBAD, 0x490208), so a button
    held over the handover is pressed again there. From one computer's turn to
    the next it is last pass's as in play (0x48FB7E), and the same button is no
    press.
  - `[gap]` With two players at one machine the waiting one's word is read too,
    off the same pad (0x490429..0x490491), and the canopy cut asks it: FIRE held
    off the page before cuts the canopies there, and held into the computer's
    turn does not. Here it is as with one player:
    [#1689](https://github.com/senyaak/pigs-of-worldwar/issues/1689).
- `[exe]` **A wait on any key ends on a button HELD** as much as on one pressed,
  and not while PAUSE is down (0x490FBF, 0x491085, 0x4912E0, 0x491966,
  0x491A37), on a key or a button.
- `[gap]` The KEYS still ask for a fresh press in both: a key held over the
  handover presses nothing on the new turn, and one held through GET READY,
  MISSION OVER or a missed turn does not end it. And the press that ends GET
  READY, on a key or a button, is read again by the control set that follows, so
  FIRE pressed there fires; in the exe it is spent (0x491383):
  [#1689](https://github.com/senyaak/pigs-of-worldwar/issues/1689).

## The joystick in the menus

**Every screen of the front end is worked by the pad through one poll a
front-end frame, 40 ms** (`frontend/pad-menu-poll.md`, 0x418350).
`lib/game/menuPad.ts` is the rule and `renderer/src/input/menuPad.ts` the
device under it; a press reaches the screens as the action a key gives, but for
RETURN's own ([menu-return-click.md](menu-return-click.md)), so no screen reads
the pad. Specs `unit/menuPad.spec.ts`,
`e2e/001/pad-menus.spec.ts`.

- `[exe]` **Button 1 selects and button 5 goes back**, by the default
  bindings: the buttons on FIRE // SELECT and ACTION // CANCEL, so one rebound
  on CONTROLLER SETUP moves with it (0x418394, 0x4183B7). The stick moves the
  light, up, down, left and right.
- `[exe]` **The menus' pad words are the front end's own** (`frontEndPad` in
  `lib/game/controlBindings.ts`): its controller's defaults at launch, PAUSE's
  button and word 15's swapped in them (0x45DDD8, 0x45DDE1), another of
  [the exe's defects](exe-fixes.md); the ones in force after a battle
  (0x42702C, 0x4271AA), a button bound (0x42E2FD) or a LOAD that brings its own
  (0x42C4D8).
- `[exe]` **One act a push.** A poll acts only when the poll before read
  nothing at all (0x418376), so holding never repeats: the stick centres and
  every button comes up before the next push counts.
- `[exe]` **Anything held blocks**, a button the menus have no use for as much
  as one they do. A button no word holds is not seen and blocks nothing
  (0x45DA47..0x45DB55). A stick that rests past its dead zone leaves the whole
  pad dead, one of [the exe's defects](exe-fixes.md).
- `[exe]` **A diagonal moves up or down only**, and SELECT goes before BACK and
  BACK before the stick (0x418394..0x4183EF).
- `[exe]` **What the pad cannot do**: no button is ESC, nothing types, and a
  select is not followed by RETURN's click (0x47EC51..0x47EC5D). On CONTROLLER
  SETUP button 1 does nothing (0x41839E): RETURN arms the capture, and the same
  poll then hands the pad's next button to it (0x41838B).
- `[exe]` **The lobby's typing and the address entry lock the keys and not the
  pad** (0x418394 against 0x47EC0A, 0x47EC1B), the other of
  [the exe's defects](exe-fixes.md). What each press does there is
  [network-screens.md](network-screens.md).
- `[exe]` **The poll is the front end's alone** (0x427380): the title, a film,
  the pages between the menus and a battle, and the battle make none, and none
  is made while NETWORK: GAMES searches (0x4605F9).

## The joystick's stick

**A plugged-in joystick's main stick reaches the battle as the exe's two
signed bytes, X and Y, every pass.** `lib/game/stick.ts` is the controller's
step and `renderer/src/input/pad.ts` the device under it, the browser's
gamepad standing in for DirectInput. The stick does NOT go through the
controller: it is an axis, not an action, and its d-pad keys are held beside
the controller's own set in `input/battleInput.ts`, with the pad's buttons, so
the stick letting go never lets go of a key.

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
- `[exe]` **On a generated level's card, in the drop, the pause, the beat at the top of a turn, the end of
  the battle and the skill menu the stick is also the d-pad**: a push holds
  the walk key on its side, fresh when it was not held last pass. In play it
  sets no key (0x45DA0B..0x45DA43, the flag 0x490498..0x490547).
- `[exe]` **Nothing chooses the joystick**: the first that answers is used,
  picked on every visit to the main menu (0x426D4E..0x426D70). The browser
  only shows a pad once a button of it is pressed, so the first showing of a
  launch counts as such a visit (`watchFirstPad` in
  `renderer/src/input/pad.ts`).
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
- `[exe]` **Down the rifle and barrel cams the stick aims and turns, while no
  walk key is down** (camera modes 0x0E and 0x11, the arm 0x495B29;
  `lib/game/scopeStick.ts`, through `lib/game/sights.ts`;
  `frontend/analog-input.md` § The rifle and barrel cams' size). This pass's
  byte, halved toward zero, picks the side; last pass's picks the size. Up to
  half-way the step is that half over 16, toward zero — 0, 1 or 2 a pass —
  and past it the step grows by one a pass to 16, the held keys' own ramp,
  in the same two counters the keys use (0x495B5A, 0x495DB8). The line is
  not even: a plus half ramps only past 0x20, a minus half already at −0x20
  (0x496116, 0x496034). Forward aims DOWN and back aims up, as FORWARD and
  BACK do in that arm (0x495EDC..0x495EEE, 0x495B83..0x495B95); right turns
  right. The first pass of a push moves nothing, save under the zoom of 11
  and 64, which scales the step by what is left of it and holds it to at
  least 1 (0x495EF3..0x495F2B, 0x496178..0x4961F9). Any walk key down, a
  cancelling pair included, and the stick is not read (0x495E7A).
- `[exe]` **There is no tremor down the sights**: with no key and no stick
  nothing moves the aim (`weapons/fire/aim-view-input.md`), and a PC stick at
  rest reads 0 (0x44C81B). The remake's old tremor, a stand-in for a stick
  that was never at zero, is gone.
- `[exe]` **In the targeting view the stick moves the cursor**, after the
  keys and while no walk key is down: three times X halved across, three
  times Y halved and negated along the view's yaw, 189 a frame at a full
  push, with no ramp (0x49643F..0x49646B; `stickTargetView` in
  `lib/game/targetView.ts`, through `lib/game/homingAim.ts`). Like the keys
  it does nothing until the view has arrived (0x49EF6A).
- `[exe]` **After a blast, in camera mode 2, the stick turns and tilts the
  view** by X and Y halved, while no walk key is down (0x4964BE..0x4964E0;
  `lookByHand` in `lib/game/blastView.ts`). Camera mode 5's arm is never
  reached: the mode never stands (`turns/camera-give-back.md` § Camera mode 5
  never stands).
- `[gap]` **Camera modes 0 and 0x12 take neither the keys nor the stick as the
  exe's do**: their shared arm (0x495752) tilts the camera with forward and
  back, swings it (mode 0) or turns the pig (mode 0x12) with left and right
  and the stick's X, and ramps the ANGLE keys into the aim:
  [#1434](https://github.com/senyaak/pigs-of-worldwar/issues/1434). The guided missile reads the bytes too
  ([weapons/guided-missile.md](weapons/guided-missile.md)).
- `[exe]` **In PIG SELECTION the stick takes the pig**: under the SELECT PIG
  option, a push past 64 either way on X or forward-back takes the cursor's
  pig as a held walk key or a fresh FIRE does (0x492741..0x49276E;
  `selectionPass` in `lib/game/selectPig.ts`, [turns.md](turns.md)).
- `[exe]` **A walk key down is a bit of its own**, not only an axis: the input
  word keeps the four, and a pair held together is two bits down though the
  axis cancels to rest (0x4948EE). `Held['walkKeys']` carries it, and
  `Held['pairs']` which pair it is (`lib/game/controls.ts`).
