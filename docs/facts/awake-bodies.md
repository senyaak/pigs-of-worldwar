# The bodies on the physics' awake list, and their count

The exe's physics moves only the bodies on its awake list, and keeps a count
of them in a word, `[0x4DE944]`: one up wherever a body is linked onto the
list (0x410BD0), one down wherever one is taken off (0x410C00). A body linked
already is not linked again, and one not on the list is not taken off, so the
count is the list's length. The wake reads it: a breakable woken while ten or
more bodies are awake breaks instead (0x4A978E..0x4A9796,
`objects/breakable-wake.md` § The wake;
[loose-scenery.md](loose-scenery.md)).

The remake keeps no world list: each body lives in the module that moves it.
The count is read off those modules, one counter a kind
(`lib/game/battle/awake.ts`, `awakeCount`; `unit/awakeCount.spec.ts`).

## Who is counted

- `[exe]` **A pig in the air**: thrown, falling, jumping, dropped by an
  airship or under a canopy, from the wake of that flight (0x470CFC, 0x470852,
  0x47169D, 0x47179E) to the landing that takes it off (0x47152D, 0x470963,
  0x470BB5, 0x471820, 0x471C35). The rest rule never puts it to sleep in
  between: every way into a flight clears the body's rest bit
  (`movement/flight-asleep.md`). The get-up after the landing is asleep. A pig
  riding the jetpack is off the list (0x47C87B,
  `objects/awake-unlink-callers.md`); under the canopy it lets go on, it is on
  it again (0x435DB0 → 0x47179E). A pig standing, walking or inside something
  is asleep (`movement/born-off-height.md`).
- `[exe]` **A projectile**: a gun's round or dart, a grenade, shell, charge,
  bomb or droplet, a guided or homing missile, the jetpack's pack. Its
  constructor wakes it (0x4322BF) and clears its rest bit (0x4322C7), so the
  rest rule never takes it off; only its end (its body's destructor, 0x410BA5)
  or its own contact handlers do: the water's douse (0x437D4B), and a laid
  charge stilled where it lands (0x437FAE, 0x4384E8)
  (`objects/awake-unlink-callers.md`, `movement/prop-contact.md`). So a grenade
  lying on the ground with its fuse running is awake; a charge at rest, and
  anything sinking after a douse, is not.
- `[exe]` **A hull in the air**: born asleep, woken only by a pig walking home
  that meets it (0x47740A), and put back to sleep by the rest rule
  (`objects/hull-wake.md`).
- `[exe]` **A crate dropped under a canopy**, from the wake of its drop (0x4644CD,
  0x466037), through the end of the canopy, to its landing (0x46640E), or until it
  is taken out of the air and finished (0x466717)
  (`weapons/jetpack-shove-airborne.md` § 3, senyaak/pigs-disasm#541).
- `[exe]` **A crate out of a downed ambient airship's wreck**, from its wake
  on the wreck's frame (0x4A9720 at 0x49AFE0) to its first touch of the ground
  (0x46640E), where it stops dead (`objects/airship-crate-fall.md`;
  [ambient-airship.md](ambient-airship.md) § Its wreck).
- `[exe]` **A pickup a blast has thrown**, from the sweep's wake (0x40A309) to its
  first touch of the ground (0x46640E), or the rest rule on a roof (0x4154DA)
  ([thrown-crate.md](thrown-crate.md)). `lib/game/wokenCrates.ts` moves both,
  `cratesWoken` counts them.
- `[exe]` **A breakable piece knocked loose**, from its wake (0x4A97CE) until
  it is gone: broken or worn out, it is deleted (0x4A8985) and its body's
  destructor unlinks it. The rest rule never puts it to sleep, its first awake
  update clearing its rest bit (0x48E77E), so one lying still where it fell is
  still counted (`objects/woken-life.md`; [loose-scenery.md](loose-scenery.md)).
- `[exe]` **A corpse a blast wakes**, lying where a lost turn left it: the
  sweep wakes it (0x40A309 → the wake's link 0x4A97CE) and it does not fly, so
  no landing takes it off (`damage/dying-body.md` § The one awake corpse
  found). On land the rest rule puts it back to sleep once more than twelve
  quiet steps have run (0x4154C4..0x4154DA). In wet water it marks itself
  without leaving the list (0x46F60D, 0x46F614), falls through the bed for its
  whole clip, and the dispatcher takes it off at the clip's end (0x4682CB →
  0x4A9E50, the unlink 0x4A9EC1). While the blast's throw carries it, the
  remake's tumble has it and it is counted with the pigs in the air; once it is
  down, `lib/game/corpses.ts` (`awake`) counts it. The remake's corpse does not
  bounce under the physics as the exe's does, so its twelve quiet steps are
  counted from the moment its flight lets it go (`lib/game/restRule.ts`).

Not counted, because they are not on the list: an effect, which the wake
refuses (type 0x135E, 0x4A97A6); a vehicle at rest or driving, and a building
(`objects/hull-wake.md` § The ways onto the awake list); a breakable never
knocked loose (`objects/breakable-wake.md`).

## Not counted yet

- `[gap]` **A dead pig's boots**, which the exe can wake and the ground puts
  back to sleep (0x48EA42..0x48EA54, `objects/woken-life.md`), are not woken
  in the remake: #1344.
