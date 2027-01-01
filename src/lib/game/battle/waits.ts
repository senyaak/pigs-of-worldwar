// What the battle's waits ask: whether the acting pig has COMMITTED to a blow,
// and whether the WORLD is still doing something.

import type { BattleCore } from './core'
import { arrivalHolds } from './arrival'
import { anyoneAloft } from './flight'
import { hullsAloft } from './toss'

/**
 * Whether a skill that answers the press itself is being acted out: its own
 * fuse, or its attack clip — `[pig+0x230]` and `[pig+0x2FC]`, which hold the
 * pig's next press as a shot's do (`Pig::MayAct`, 0x467AA4, 0x467AAC;
 * lib/game/battle/mayAct.ts).
 */
export const gesturing = ({
  swings,
  heals,
  pockets,
  hides,
  sacrifice,
  firstAid,
  shockwave,
  airStrike
}: BattleCore): boolean =>
  swings.running() ||
  // …and the laying-on of hands, for the length of its own clip — the same
  // hold `[pig+0x2FF]` puts on any attack animation (lib/game/healing.ts).
  heals.running() ||
  // …and the tiptoe, for its clip's own length (lib/game/pickpocket.ts).
  pockets.running() ||
  // …and the disguise's gesture, whose end is where the pig vanishes
  // (lib/game/hide.ts).
  hides.running() ||
  // …and the last resort's, whose end is where the pig does
  // (lib/game/suicide.ts).
  sacrifice.running() ||
  // …and the first-aid kit's, whose end is where it heals
  // (lib/game/firstAid.ts).
  firstAid.running() ||
  // …and the shockwave's (lib/game/shockwave.ts).
  shockwave.running() ||
  // …and an air strike's call, whose end is where the airship is sent
  // (lib/game/airStrike.ts).
  airStrike.running()

/**
 * Whether a DOOR's clip is running, the exe's mode 11 as an attack clip is
 * (`turns/run-away-modes.md`): the acting pig's own climb in or out (0x494584),
 * or another pig's into or out of the vehicle it drives, a chum the carrier
 * picked up (0x4782DE → 0x495200) and a passenger EJECT put out (0x46A4C4).
 * Nobody drives in it, a press is not read (0x491580..0x49158C), and the turn
 * clock running out waits for its end.
 */
export const doorPlaying = ({ ejects, state }: Pick<BattleCore, 'ejects' | 'state'>): boolean =>
  state.climbing !== null || state.leaving !== null || state.carry !== null || ejects.live() > 0

/**
 * Whether something the pig has pressed is still going: its sequence, its
 * gesture, the door's clip, or anything it threw.
 */
const pressRunning = (core: BattleCore): boolean =>
  core.attack.busy() ||
  // …and the step after a mine's clip, the last of mode 11 (0x4951DB), which
  // reads no key (lib/game/battle/mineLay.ts).
  core.state.mineLay !== null ||
  gesturing(core) ||
  doorPlaying(core) ||
  // THROWN, not planted: a charge lying at the pig's feet is exactly what it
  // has to be able to run away from (lib/game/lobs.ts `thrown`).
  core.grenades.thrown() > 0 ||
  // …and a gun still shooting: a round in the air, or a burst between two
  // rounds (lib/game/bullets.ts `busy`).
  core.shots.busy()

/**
 * Whether a press is under way: `[game+0x45D]`, up from a shot's press to its
 * put-away (0x4944F0). A gauge filling has not raised it yet, and a late first mine has
 * left it up for the next (lib/game/battle/mineLay.ts, `pressStands`).
 */
export const pressUp = (core: BattleCore): boolean =>
  core.state.press !== null || core.state.mineAgainFrom !== null || (core.attack.busy() && !core.attack.charging()) || gesturing(core)

/**
 * Whether the clock running out has to wait for the end of a press: the exe's
 * modes 11 and 13..16 (0x4900FF..0x490132). The press view stands exactly while
 * mode 11 waits for the clip of the skills that have one
 * (lib/game/pressView.ts). 34's targeting view is no press: it stands in normal
 * mode with nothing fired, and the run-out ends the turn under it.
 */
export const pressHoldsTurn = (core: BattleCore): boolean => core.state.press !== null || pressRunning(core)

/**
 * Whether the pig has COMMITTED to a blow or a door, and so cannot be driven at
 * all.
 *
 * Everything from the frame the FIRE button goes down to the frame the last
 * thing it threw has gone: the gauge charging, the fuse and the flight, the
 * swing itself, and anything still in the air. The exe's walk refuses from
 * the moment the button goes down until the clip is spent (0x46afd5 tests
 * both the pending flag and the animation one). It is not `Pig::MayAct`,
 * which asks the pig alone and neither the gauge nor what is in the air
 * (lib/game/battle/mayAct.ts).
 *
 * **`sighting` is deliberately NOT in here**, and it was for one commit.
 * Going down the sights does not take control away — it hands over a
 * DIFFERENT control set, which is the exe's own branch at 0x4928dc. Play
 * named the distinction: "там должен включаться другой контрол сет;
 * выключаться должно когда выстрел нажал, не прицел."
 */
export const committed = (core: BattleCore): boolean =>
  pressRunning(core) ||
  // …and 34's TARGETING VIEW while it is up: the battle runs its input arm
  // instead of the ordinary handler (0x4916DA), so nothing of the pig's own
  // is driven — the walk keys are the view's pad (lib/game/homingAim.ts).
  core.homingAim.open()

/**
 * Whether anything raised the world's wait, `[0x537FC0]`: the first test of
 * the exe's waits (0x495288; `turns/aftermath.md` § `[0x537FC0]`), and so of
 * the plant pass in one of them (lib/game/battle/plantPass.ts). A projectile
 * raises it sinking, and is asked in its own list (`settling`).
 */
export const flagRaised = ({
  corpses,
  wokenCrates,
  pickupDamage,
  walkHome,
  madRun,
  airships,
  hullWater,
  buildings,
  woken,
  scenery
}: BattleCore): boolean =>
  // A crate or a medal an arrival made, still counting its fifty frames: its
  // update raises it on every one of them (0x464B87; lib/game/crateCountdown.ts).
  scenery.counting() ||
  // …and a strike AIRSHIP inbound or hovering, whose flight raises it every one
  // of those frames (0x49CBFD, 0x49D2C9; lib/game/airship.ts).
  airships.holding() ||
  // …and a TANK or a CARRY that lost a point to water this frame: every such
  // TakeDamage raises it (0x49A2B7; lib/game/hullWater.ts).
  hullWater.holding() ||
  // …and a building a round hurt last step, a medic dart's nothing among them
  // (0x43F78B; lib/game/wreck.ts).
  buildings.holding() ||
  // …and a breakable, or a pig, nudged and still counting down to its wake: its
  // update raises it on every frame of it (0x48E518; 0x46CD01).
  woken.counting() ||
  // …and a drum alight, or a pickup nudged, on its count (0x464F0C;
  // lib/game/pickupDamage.ts).
  pickupDamage.counting() ||
  // …and a pig in the water, or outside the line, standing or on its way out of
  // it (0x47000D, 0x46CE4C; lib/game/walkHome.ts).
  walkHome.waiting() > 0 ||
  // …and a pig still MAD, twitching or running: the madness arm raises it every
  // frame its timer is up (0x46D207, lib/game/madRun.ts).
  madRun.holding() ||
  // …and a DEATH whose dying is actually PLAYING — the clip, the sink, the
  // boots (0x46FA64; lib/game/corpses.ts). It is what keeps the camera on a kill
  // until the body has finished coming apart. A corpse still LYING is NOT in it:
  // it is at rest, and what it waits for is the turn-end pass that comes after
  // this very wait (`damage/dying-body.md` § Who kills it, and when).
  corpses.playing() > 0 ||
  // …and a crate sinking in water, each of its 25 frames (0x4648F2;
  // lib/game/wokenCrates.ts).
  wokenCrates.sinking()

/**
 * Whether the WORLD is still doing something — what every one of the exe's
 * waits is waiting for (`0x415420`'s fifteen QUIET frames, lib/game/aftermath.ts).
 *
 * Play named the set: a projectile still in the air, damage still landing, a
 * body still coming apart, a crate still under its canopy. Whatever the battle
 * can answer for goes in here, and all three waits — the beat after a blow, the
 * beat at the end of a turn, and the turn a weapon has SPENT — ask the same
 * question, which is why it is one function and not three copies of a list.
 */
export const settling = (core: BattleCore): boolean =>
  // First of all what raises the wait itself.
  flagRaised(core) || stirring(core)

/** …and the rest of it: what is in the air, awake or part-way through. */
const stirring = ({
  shots,
  grenades,
  mines,
  effects,
  numbers,
  tumbles,
  airDrops,
  dropIn,
  wokenCrates,
  jetpack,
  guided,
  homing,
  indoors,
  woken,
  ejects,
  state
}: BattleCore): boolean =>
  // A GUIDED MISSILE still up (lib/game/guided.ts).
  guided.live() ||
  // …and a HOMING one (lib/game/homing.ts).
  homing.live() ||
  // …and a hull a pig has tossed, on the awake list until it rests (0x415420's
  // second test; lib/game/battle/toss.ts).
  hullsAloft(indoors) ||
  // …and a breakable knocked loose, which stays on that list until it wears out
  // (lib/game/wokenPieces.ts).
  woken.awake() > 0 ||
  // …and a passenger still on his way out of a carrier, or a pig on its way
  // into one (lib/game/ejectPig.ts):
  // the door's glide is the pig's own, and a turn handed to him mid-air would
  // start from wherever it had got to.
  ejects.live() > 0 ||
  // …and a JETPACK still up: a pack in the air, a pilot on its canopy
  // (lib/game/jetpack.ts).
  jetpack.live() ||
  effects.busy() ||
  shots.busy() ||
  grenades.live() > 0 ||
  // A mine that has been trodden on and has not gone off yet: four tenths of a
  // second, and nothing may hand the turn over inside it (lib/game/mines.ts).
  mines.live() > 0 ||
  // …and a pig still in the AIR, which is what a blast leaves behind
  // (lib/game/tumble.ts). Play watched what leaving it out costs: "динамит
  // не толкает", because TNT's six-second fuse runs out inside the beat
  // that ends the turn, and a beat that does not wait for the flight hands
  // the turn on before the pig has moved a unit.
  tumbles.live() > 0 ||
  // …the ACTING pig's own flight included — it lives on `loco`, not in
  // `tumbles` (see `fling`), and a beat that could not see it ended with
  // the pig still in the air, so the sergeant and the END OF GAME both
  // began under a flying pig. Play: "матч кончается только после всех
  // анимаций — стейт машина поломана похоже".
  state.loco.airborne !== null ||
  // …and its GET-UP: the landing is the flight's last act (`flyOn`), and a
  // beat that could not see it cut the rise short at the handover.
  state.loco.getUp > 0 ||
  // …and a pig part-way through climbing INTO a building: the clip runs 17
  // frames and the turn must not be handed over on top of it
  // (lib/game/buildings.ts, `INOUT_CLIP`).
  state.climbing !== null ||
  numbers.live() > 0 ||
  // …and a pig from off the field still coming down through the turn end a lost
  // turn's death opened (lib/game/battle/arrival.ts).
  (state.arriving && dropIn.running()) ||
  airDrops.falling() > 0 ||
  // …and a crate a blast threw or a downed airship let fall, on the awake list
  // from its wake to its landing (0x4A97CE, 0x46640E; 0x415428;
  // lib/game/wokenCrates.ts).
  wokenCrates.awake() > 0

/**
 * Whether what comes down is still holding the turn off. The opening's drop: a pig
 * under its canopy, or one that came off it into the air, thrown off a pig it landed
 * on or fallen past a side it hit (lib/game/canopyLanding.ts), and the still steps
 * after it (lib/game/battle/openingWait.ts). What a handover
 * brought: until the start of the turn has waited it out (lib/game/battle/arrival.ts),
 * and not through a missed turn's card. The waits of modes 1 and 4 are for a still
 * world (0x490C50, 0x491198).
 */
export const dropHolds = (core: BattleCore): boolean =>
  core.state.arriving
    ? arrivalHolds(core)
    : core.dropIn.running() || core.state.openingWaits || (core.state.wasDropping && anyoneAloft(core))
