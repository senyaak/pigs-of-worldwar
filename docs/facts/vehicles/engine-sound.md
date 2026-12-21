# A driven vehicle's engine

`lib/game/hullEngine.ts` on the ramp of `lib/game/motorRamp.ts`, its keys
raised by the drive (`lib/game/battle/hull.ts`) and the turret's aim
(`lib/game/battle/gun.ts`, `tiltBarrel`), heard through
`audio/battleAudio.ts`; spec `unit/hullEngine.spec.ts`. The reading is
`anim/engine-sound.md`: the drive wrapper 0x49D4C0, its engine arm
0x49D71B..0x49DD11 and its turret arm 0x49DD14..0x49DF0F.

- `[exe]` **Driving or turning any ground vehicle runs an engine note at it**:
  `EN_TANK` looped (index 0x0B, 0x49D9B7), started at volume 0 and pitch 50 on
  the first frame a drive or turn key is held (bits 0x0F of the motion
  register, 0x49D7FD). Held, the volume rises 5 a frame to 100 and the pitch 4
  a frame to 150, so it is full after 20 frames and at 1.5× its natural pitch
  after 25 (0x49DC72..0x49DCCF). Forward, back, left and right are the same
  sound; nothing tests the kind, so AMLAUNCH, AM_TANK, BOAT, TANK and CARRY
  all have it. A turn key whose request halves to nought raises no bit
  (0x49B9E9) and starts nothing. The airship never reaches the wrapper
  (0x49A82C): its drone is `EN_BIP` ([../ambient-airship.md](../ambient-airship.md)).
- `[exe]` **Let go, it winds down**: the fade counter starts at
  `25 − min(held, 25)` and counts up; the volume is `5 × (20 − min(t, 20))`,
  the pitch `150 − 4 × min(t, 25)`, and the loop is stopped at 25
  (0x49D80F..0x49D8E8, 0x49D86D): gone a second after a long hold. The pitch
  comes back the way it rose; the volume does not, so a release after 5 to 20
  frames drops it 25 points at once. Pressed again before the stop, the held
  counter is `25 − min(t, 25)` on the same loop (0x49DA0D..0x49DA3F), the
  loudness jumping back the same way. A one-frame tap is stopped on the
  release frame.
- `[exe]` **A TANK's or AM_TANK's gun whines on a second loop**: the same ramp
  on bits 0x30, kinds 1 and 3 only (0x49DD1A, 0x49DD1F), started at 0x49DE5F.
  `Vehicle::ChangeAim` raises the bit by the sign of any change while the
  weapon in hand aims (0x49B6E7, 0x49B70E, 0x49B75C..0x49B771,
  `objects/vehicle-turret.md`), so it whines with the gun held against its
  stop too. Driven and aimed at once, both loops sound.
- `[exe]` **Placed like the gun's motor**: argument 7 is the vehicle, so every
  step the note is re-placed at the hull, from the camera, panned by its
  bearing and cut to three quarters while a speech line is up, on a channel of
  4..11 (0x43AB8D, 0x43AA4C, 0x43C460; [../battle-sound.md](../battle-sound.md)).
  Every hull has its own two, the computer's too.
- `[exe]` **Crossing the water's edge with a key held** — the tile under the
  hull's centre type 4 or 0xB and `IsInWater`, against where it was when the
  engine started or last crossed — stops the loop and starts it again from
  the sample's beginning at the same level (0x49DAF5, 0x49DB50, 0x49DC00), and
  makes effect 0x0E on the water line (0x49DC49) and `I_SPLASH` at 60/100 once
  at the hull's point on the 2D ring (0x49DC6D). In and out alike; a hold that
  starts on water splashes nothing (0x49D9C5).
- `[exe]` **A vehicle gone while it drives takes its notes with it**: the
  destructor stops both loops (0x49A121..0x49A144). A thrown hull's update
  does not run the wrapper (0x49A86D): its loops keep their level, and the
  ramp goes on from the frame it is asleep again.
- Not built: a vehicle's own draw jump, `Pig::ReadyWeapon` handing the turret
  `0x200 − angle` (0x46922E), which keys the turret's motor for one frame as a
  building's does ([../barrels.md](../barrels.md)); `readyBarrel` keys a
  building's only.
