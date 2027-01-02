// What the battle ANNOUNCES, and the bus it announces on.
//
// The engine decides what happens; it does not know what any of it looks or
// sounds like. Every module of it — the bullets, the grenades, the blade, the
// crates, the descents, the frame itself — emits into one stream, and whoever
// is presenting the battle subscribes: the renderer for the art, the audio
// bank for the noise, and nothing stops a third listener (a replay log, a
// network mirror) from being added without any of them knowing.
//
// Before this, each module took its own object of callbacks and the SCENE
// filled them in — which meant the renderer was also where every sound in the
// game got played, and graphics and audio could not be separated at all.
//
// Positions are game space (Y-down).

import type { Point } from './pose'
import type { PropPose } from './propBody'
import type { Quat } from './quaternion'
import type { Order } from './orders'
import type { ExeFault } from './exeFault'
import type { Thought } from './ai'
import type { Outcome, Refusal } from './actuator'
import type { HitBy } from './face/hit'
import type { GasCloud } from './gasCloud'
import type { Muzzle, MuzzleId } from './muzzleFlash'
import type { PuffId } from './hurtPuff'
import type { DecoyGoes } from './hide'
import type { ClipNoise } from './clipNoises'
import type { DeathKind } from './corpses'
import type { EndCode } from './endOfGame'
import type { Target } from './targets'
import type { MotorAxis } from './gunMotor'
import type { Building } from './indoors'
import type { Slot } from './inventory'
import type { MenuShut } from './menuGate'
import type { Pig } from './game'
import type { ProjectileKind } from './waterContact'

/**
 * A pig, as it travels: its id and nothing else (lib/game/game.ts).
 *
 * Everything on this bus is DATA. It used to carry `Pig` and `Target` objects,
 * which is free in one process and impossible across a port — and the moment
 * one listener held a live object it could reach past what it was told and
 * change the battle.
 */
export type PigId = number

/** What stopped a round: a pig, the water that put it out, or anything else
 * hard (lib/game/bullets.ts). */
export type ShotEnd = 'flesh' | 'water' | 'hard'

/** …and what of it a BODY can be. */
export type Struck = Exclude<ShotEnd, 'water'>

/** What stopped a round, by whatever names its ends: when that is the ground or the
 * water, `body` is what the same step met beside it and was still hit (`land`,
 * lib/game/bullets.ts). `left` is where its destructor finds it: a point at the end of
 * the frame it was in (`leftAt`, lib/game/roundFlight.ts), a round of some size where
 * the sweep put it. */
export interface RoundEnd<End = ShotEnd> {
  end: End
  body: Struck | null
  left: Point
}

export type BattleEvent =
  // ——— weapons ———
  /** A gun went off: the report is per weapon. */
  | { kind: 'fired'; skill: number }
  /** …and made its MUZZLE EFFECT, the last thing its shot does (0x47CD88): one for a
   * burst's every round, one for all of a volley's pellets, and none for what makes none
   * (lib/game/muzzleFlash.ts). `muzzle` is where it stands and the way it lies. */
  | { kind: 'flashed'; effect: MuzzleId; muzzle: Muzzle }
  /**
   * A skill ACTED: where the exe reaches `Pig::Shoot` (0x479F60) for it — a
   * mine or charge laid at its clip's key-frame, the jetpack's take-off, the
   * healing hands landing, a pocket picked at the clip's end, a door's climb
   * ending (60 or 61, a passenger EJECT put out included). The turn clock's
   * hold listens (lib/game/clockHold.ts); the skills that hold it to the end
   * of the turn whatever their shot does are not announced.
   */
  | { kind: 'shot'; pig: PigId; skill: number }
  /** A BURST made its own noise, apart from its rounds' reports — on the
   * frames `Cadence.noise` names (lib/game/projectile.ts); the sound is per
   * weapon (audio/battle.ts, `BURST_SOUND`). */
  | { kind: 'burstNoise'; skill: number }
  /** The weapon went AWAY and is heard going, S_UNHOLS (audio/battle.ts): on
   * ACTION (lib/game/battle/actionKey.ts) and at the turn's end
   * (lib/game/battle/turnEnd.ts). One put away with no clip is not announced
   * (`stowsAloud`, lib/game/battle/mayAct.ts). */
  | { kind: 'holstered'; pig: PigId }
  /** A blade going through the air, whether or not it reaches anything. */
  | { kind: 'whoosh' }
  /** …and it landed: the weapon's own impact noise, and its rings when the body is
   * a PIG, which `pig` names. A training dummy throws none: they are the pig loop's
   * alone (0x476187, 0x4762E0..0x476769; `damage/dummy.md` § What reaches it). */
  | { kind: 'struck'; skill: number; at: Point; pig?: PigId }
  /** A blow LANDED ON THIS PIG through one of the exe's two hit routines — a
   * blade's or a round's, the dart and an absorbed pellet included — whose
   * tails set the pig's face (lib/game/face/hit.ts). A blast is neither. */
  | { kind: 'hit'; pig: PigId; by: HitBy }
  /** Something took points here — the number that floats off it. `pig` is
   * present when the body is a PIG — the hurt noise is his; a dummy or a
   * prop takes its points in silence (audio/battleAudio.ts). */
  | {
      kind: 'damaged'
      at: Point
      amount: number
      pig?: PigId
      /**
       * A BLOW — a blast, a bullet, a blade, a gas cloud's first touch — as
       * against a status tick, a fall or a drowning. It is the exe's own second
       * argument to `Pig::TakeDamage`
       * (0x467ac0), which every weapon path passes as **0** and every other
       * source passes something else (a poison arm passes 3, and so on): the
       * routine reads it twice, and the second read is the one that HANDS THE
       * TURN ON when the pig it is hurting is the one being played (0x467c56).
       * So this flag is what a mine under the acting pig's foot ends its turn
       * with (`turns/notes.md` in the disasm repo).
       */
      blow?: boolean
      /** A BLAST'S SWEEP dealt it (lib/game/blast.ts): a contact the exe queues
       * in the step the blast goes off and delivers in the next step's pump,
       * after that step's game logic (`objects/climb-hit.md`, 0x40A296,
       * 0x4A8955; lib/game/battle/doorCut.ts). */
      swept?: true
      /** Not a pig, and its number floats all the same: a building, a vehicle, a
       * HIDE decoy, and the scenery that prints its hits (lib/game/breakable.ts,
       * `printsHit`). */
      structure?: boolean
      /** A METAL thing took it — a gun, a machine, a drum — which is what
       * `I_METAL` is (play: "взрыв по танку, пушке и прочему"). */
      metal?: boolean
      /** A ROUND dealt it, a bullet in the body: the one pain squeal that
       * stays where the pig was hit (audio/battleAudio.ts). */
      round?: true
      /** …a BLADE did, or a fire-rain DROPLET: each arm squeals at a volume and a
       * pitch of its own (0x476097, 0x477EA5). */
      blade?: true
      droplet?: true
      /** No pain squeal is heard: the arm that dealt it plays a sound of its OWN in
       * its place — a turning gun's bat (`batted`, 0x440531) — or leaves before it — a
       * droplet's, on a pig in the air (0x477E1A). */
      ownSound?: boolean
    }
  /** A blow a DEAD pig refuses, still heard: the blade's, the round's and the
   * hull's arms play the pain squeal after `TakeDamage`, whatever it answered
   * (0x476079..0x476097, 0x478885, 0x47843F), and it returns before the number
   * for one in state 6 or 7 (0x467AC9..0x467AE4). `at` and the arm as on
   * `damaged`, which carries every other blow's squeal. */
  | { kind: 'squealed'; at: Point; pig: PigId; round?: true; blade?: true; droplet?: true }
  /** The training ground's floor caught this pig: it fell under one point and
   * was left on one (lib/game/health.ts, `hurtPig`). No cause is named because
   * the exe's arm does not ask for one (0x467c76). */
  | { kind: 'spared'; pig: PigId }
  /** This pig took damage — any amount but none, from any cause: the remake's
   * `Pig::TakeDamage` past its zero test (0x467B7F), where the arm that
   * CANCELS AN ATTACK runs (0x467BD6, `damage/hit-cancels-attack.md` in the
   * disasm repo). What it stops is the pig's own burst
   * (lib/game/bullets.ts, `cut`). `amount` is the points, which the exe also
   * tallies against the ACTING pig there (0x467C10..0x467C38;
   * lib/game/scoreboard.ts). */
  | { kind: 'hurt'; pig: PigId; amount: number }
  /** A blast or a flame-thrower round has left this pig SMOKING for at least
   * `frames` exe frames: the exe's word `[pig+0x1B4]`, raised and never lowered
   * (lib/game/hurtSmoke.ts). */
  | { kind: 'scorched'; pig: PigId; frames: number }
  /** …and a smoking pig let a puff go here, effect 0x26 (lib/game/hurtPuff.ts). */
  | { kind: 'smoked'; pig: PigId; at: Point }
  /** A pig HEAVED: clip event 22, its throw's, its jump's, the doorway's and
   * five clips' more, the grunt played where the snout's emitter put it, at the
   * volume and pitch the arm rolled off the battle's stream (0x473C0A,
   * `weapons/fire/throw-sounds.md`; lib/game/heave.ts, lib/game/doorRows.ts).
   * `at` is the snout on a cold map, the body's middle otherwise. */
  | { kind: 'exerted'; pig: PigId; volume: number; pitch: number; at: Point }
  /** A WINDED pig panted: clip event 25 with its fatigue over 201, 48
   * `P_BREAT2` at `volume` (half the fatigue over 200, up to 40) and `pitch`
   * (97..104, off the battle's stream), at the body (0x473CE1,
   * `anim/audio-events.md`; lib/game/panting.ts). */
  | { kind: 'panted'; pig: PigId; volume: number; pitch: number; at: Point }
  /** …and on a cold, night, ominous or sunrise map breathed out a puff there,
   * effect 0x10, drifting `drift` a frame (0x4754F0; lib/game/snoutBreath.ts,
   * lib/game/hurtPuff.ts). */
  | { kind: 'breathed'; pig: PigId; at: Point; drift: Point }
  /** A pig's CLIP made one of its own noises: key-frame event 16 or one of 20..66,
   * `noise` the bank's index, at the volume and pitch the arm rolled off the
   * battle's stream, at the point its emitter handed back
   * (`anim/clip-event-sounds.md`; lib/game/clipNoises.ts). */
  | { kind: 'clipNoise'; pig: PigId; noise: ClipNoise; volume: number; pitch: number; at: Point }
  /** …and let a dust puff go at a hand, effect 0x26, drifting `drift` a frame
   * (`0x4754F0(3, n, 2)`; lib/game/clipNoises.ts, lib/game/hurtPuff.ts). */
  | { kind: 'dusted'; pig: PigId; at: Point; drift: Point }
  /** …or thudded on the ground (events 44 and 66): the ring of dust a plain
   * landing raises, effect 0x1E, at `at` under the body (0x47457A, 0x474E45 —
   * the spawner 0x487620, id and arguments of `Pig::Land`'s 0x470AE9). */
  | { kind: 'thudDust'; pig: PigId; at: Point }
  /** This pig has just gone down. `by` is the pig whose weapon did it — the
   * bullet's firer, the lob's thrower, the blade's swinger; water, a
   * minefield and the no-shore death have no attacker and carry none.
   * It is NOT who the kill counts for: the exe's kill handler credits the pig
   * whose TURN it is, `[[game+0x4FC]+0x10]`, and only for a victim of another
   * side, whatever did the killing (`damage/kill-handler.md`,
   * 0x467DB9..0x467DC5, 0x467E11) — lib/game/scoreboard.ts, fed from the
   * battle's own listener (lib/game/battle/listeners.ts). `gibbed` is the messier death — sixty points PAST dead
   * (lib/game/health.ts, GIB_BELOW): no dying clip, the body simply goes
   * (lib/game/corpses.ts). A blow short of that kills nobody: the
   * `killed` of a pig it brought to nothing comes later, from the turn-end
   * pass (lib/game/health.ts, `bleedOut`) or the water's bite
   * (`damage/dying-body.md`). `crushed` is
   * a pig wedged in a wall past 250 frames (lib/game/crush.ts): like `gibbed`,
   * no dying clip, and its death is the swamp's (`dispatchedAtOnce`). `noShore`
   * is a pig with no shore on any ray of `Pig::MakeForShore` (lib/game/noShore.ts):
   * no dying clip, the dispatcher at once with this kind, and no kill handler —
   * the side counters count it, nobody's kills do (`damage/kill-handler.md`,
   * 0x4730D5..0x4731F5). */
  | {
      kind: 'killed'
      pig: PigId
      by?: PigId
      gibbed?: boolean
      drowned?: boolean
      crushed?: true
      noShore?: DeathKind
    }
  /** This pig was wedged in a wall past 250 frames and is CRUSHED — the noise
   * of it, sound 0x0c at the pig (0x46d857); the death is the `killed` that
   * follows (lib/game/crush.ts). */
  | { kind: 'crushed'; pig: PigId; at: Point }
  /** A turning BIG_GUN or PILLBOX swung into this pig and threw it — P_SQUEA2
   * at volume and pitch 100 at the pig, standing or flying (0x440531,
   * lib/game/gunSweep.ts). */
  | { kind: 'batted'; pig: PigId; at: Point }
  /** A pig pressed deep into another pig or a thing, and one of them sent off:
   * P_SQUEA2 at volume and pitch 100 at what was met, the other pig or the thing's
   * middle (0x47DC5F, 0x47DDE3; lib/game/battle/dropAndShove.ts). */
  | { kind: 'pressedOut'; at: Point }
  /** …and now its DYING CLIP has started (lib/game/corpses.ts). The moment is
   * the exe's own state 6 → 7 edge: death at `killed` is a state change, and
   * the dying is played out here, once the corpse is marked. `wet` is the drowning clip's arm — what the
   * audio hangs the drown gurgle on. The DEATH LINE is the pig's OWN
   * (`voice`), spoken in the tongue of its own `origin` — the same pair `bark`
   * carries (audio/pigVoice.ts). `poisoned` is the gas's bit, still up on the
   * body: the dying arm tests it (0x46F881) and a poisoned pig makes the
   * `P_SICK` noise in place of its line (audio/pigNoise.ts). `unwatched` is a pig
   * drowning unseen in a mount, or out of its own turn: the camera does not go to it
   * (lib/game/corpses.ts, `Corpse.unwatched`). */
  | { kind: 'dying'; pig: PigId; player: number; voice: Pig['voice']; origin: Pig['origin']; wet: boolean; poisoned: boolean; unwatched?: true }
  /** …and its body is DONE: the corpse has blown up (or been overkilled away)
   * and, when `boots` is a point, a pair of boots is left there — a land
   * death's alone, inside ±0x3000, its box's centre over the collision ground
   * (lib/game/corpses.ts, `bootsAt`) — a breakable prop with the id the battle
   * gave it, which a `taken` of that id takes off the map again once it is
   * broken (lib/game/targets.ts, `bootsTarget`). `at` is the body's soles, `heading` the
   * way the pig faced, which way the boots stand. `death` is the dispatcher's
   * kind, whose arm makes the noise (lib/game/corpses.ts, `DeathKind`). The
   * pig stops being drawn from here. */
  | { kind: 'remains'; pig: PigId; at: Point; heading: number; boots: ({ id: Target['id'] } & Point) | null; death: DeathKind }
  /** …and on the proving ground its body is BACK: a dummy on its feet at the
   * start of a turn (lib/game/provingDummies.ts). `at` is the soles, `heading`
   * the way it faces. The boots stay where they were left. */
  | { kind: 'stoodUp'; pig: PigId; at: Point; heading: number }
  /** Something went off here, and WHICH effect id it spawns: a grenade and a
   * mine do not look alike (lib/game/blast.ts, `Charge.effect`). `quiet` when
   * whatever raised it has already made the noise — a building going up plays
   * its own bang (`wrecked`, lib/game/wreck.ts). `radius` and `force` are its
   * phantom's, the row's +0x04 and +0x08: what its one sweep reaches a
   * projectile in flight with, and how hard it shoves it
   * (lib/game/blastSweep.ts). `unwatched` when it goes off in the middle of the
   * turn's own play, which goes on through it (lib/game/blast.ts, `Charge.unwatched`). */
  | { kind: 'blasted'; at: Point; effect: number; radius: number; force: number; quiet?: true; unwatched?: true }
  /** A PROJECTILE is gone and its destructor has run (`Projectile::Detonate`,
   * 0x4327E0), whatever it did there: a burst, a last cloud, a flame going out or
   * nothing at all. `at` is its own centre made whole (lib/game/burstPoint.ts), for a
   * gun's round and a dart where its last frame ends and not where it touched
   * (`leftAt`, lib/game/roundFlight.ts),
   * `projectile` its kind, `damage` its row's +0x0C in 128ths. Not said of one the
   * water put out or of a mine that beds in, which both leave the routine at its
   * top. What hangs off it is a round's puff (lib/game/roundPuff.ts) and a scorch
   * (lib/game/scorch.ts). */
  | { kind: 'detonated'; at: Point; projectile: ProjectileKind; damage: number }
  /** A crate or a drum went up here (lib/game/crateBlast.ts): its noise, `E_1`, and an
   * oil drum's `BG_GAS` with it (0x46535F, 0x4653DC). Its blast, or a DRUM2's cloud, is
   * raised beside it. */
  | { kind: 'crateBurst'; at: Point; drum: boolean }
  /** A drum has been brought under a point and burns from here on: its flash, effect
   * 0x13, where its middle is (0x464887, lib/game/pickupDamage.ts). */
  | { kind: 'drumLit'; id: number; at: Point }
  /** …and it sparked, its middle being here: sound 27 at 80 and `pitch`, 95 +
   * (`rand()` & 15) off the battle's stream (0x46511B). The spark itself is an effect,
   * thrown by lib/game/pickupDamage.ts. */
  | { kind: 'drumSparked'; at: Point; pitch: number }
  /** …and a body that burned in the swamp threw its STREAMERS here: effect
   * 0x03, set off at the corpse right after its blast (0x4689DD,
   * lib/game/corpses.ts; the picture is lib/game/streamers.ts). */
  | { kind: 'streamersThrown'; at: Point }
  /** …and a broken building or a wrecked hull threw ONE such streamer from its
   * own position, effect 0x02 made right after its blast (0x440039, 0x49ACFD,
   * `effects/streamers.md` § A broken building and a wrecked hull; lib/game/blast.ts,
   * `goUp`), and so did a downed AMBIENT AIRSHIP (lib/game/ambientWreck.ts). */
  | { kind: 'streamerThrown'; at: Point }
  /** …and something burst with NO blast of its own and let its children go
   * here: 59's fire bomb, `E_1000P` at 100 and a pitch of 0x54 + (rand &
   * 0x20) with no effect (0x43425C..0x434270, lib/game/grenade.ts
   * `Lob.blastless`). `skill` is the row it burst on. */
  | { kind: 'scattered'; at: Point; skill: number }
  /** A pig was THROWN — a blast's, a melee's or an eject's fling, with the
   * velocity it left at (game space, up is −Y). Announced at the one seam
   * every throw crosses (lib/game/battle.ts `fling`), and put on the bus for
   * telemetry first: play reported flings that visibly went nowhere, and a
   * session log that says what the launch actually was settles in one line
   * what three headless probes could not. */
  | { kind: 'flung'; pig: PigId; at: Point; vx: number; vy: number; vz: number }
  /** A BULLET is done, wherever it ended — a body, the ground, a box, the
   * water that put it out, or `'air'`, nothing at all: the map's edge, the top
   * of the world, a flame's life (lib/game/bullets.ts, lib/game/roundFlight.ts).
   * What the beat after a blow hangs off for a gun: the exe's wait runs after
   * EVERY weapon use, not only the ones that break something
   * (`turns/aftermath.md`). `ownSound` is set when the arm that ended it
   * played a sound of its own — dry ground, `roundGrounded`, a flame,
   * `flameOut` — so the ear adds no impact noise. `body` is what it went into in
   * the same step as the ground or the water it ended in (lib/game/bullets.ts, `land`):
   * something hard is heard as well. What is heard of a PIG is `roundInPig`'s. */
  | { kind: 'shotLanded'; at: Point; hit: ShotEnd | 'air'; ownSound: boolean; body?: Struck }
  /** A gun's round or a dart ended on dry ground, here: the landscape handler's
   * I_BULIT1 at 100/100 on the spot, for kinds 12..19, 36, 44 and 54 (0x4380FC;
   * lib/game/bullets.ts, lib/game/dart.ts). A flame and the 15 ROCKET have none. */
  | { kind: 'roundGrounded'; at: Point }
  /** A round went into a PIG here and is heard in it, beside the squeal (0x47890C,
   * 0x478939). Not told of a medic dart, which heals and leaves before it (0x47880C), nor
   * of a shotgun's pellet behind the first of its shot (0x4788CF..0x4788EA). */
  | { kind: 'roundInPig'; at: Point }
  /** A FLAME (14 FLAME THROWER's, the pillbox's 46's) is over here, whatever
   * ended it but water: its destructor's one sound, and no effect (0x434E1E,
   * lib/game/bullets.ts). */
  | { kind: 'flameOut'; at: Point }
  /** This pig has JUMPED INTO a building, and stops being drawn from here
   * (lib/game/indoors.ts). */
  | { kind: 'wentIn'; pig: PigId; building: number }
  /** …and back out onto the spot it jumped from. */
  | { kind: 'cameOut'; pig: PigId; building: number }
  /** …and a passenger PUT out of a troop carrier by the pig at its wheel, with
   * 62 EJECT PIG: the exe plays bank index 46 as it goes (0x46A4A3,
   * lib/game/ejectPig.ts). */
  | { kind: 'pigEjected'; pig: PigId; building: number }
  /** A pig has just found a MINE with its foot. The CLICK, not the bang — the
   * blast is four tenths of a second behind it and arrives as `blasted` like any
   * other (lib/game/mines.ts). */
  | { kind: 'mineTripped'; at: Point }
  /** A pig LET GO of its JETPACK, which was here: effect 6's puff goes up
   * where the pack was before it turned round (0x435C7F, lib/game/jetpack.ts). */
  | { kind: 'packLetGo'; pig: PigId; at: Point }
  /** A LAID mine finished arming — the L_MINETR click off the projectile
   * state machine (0x43699d), before it beds into the ground
   * (lib/game/mines.ts). */
  | { kind: 'mineArmed'; at: Point }
  /** …and BEDDED into it, at the turn's end: `at` is its middle, where a dark puff
   * goes up (0x437385, lib/game/mines.ts). One the pass refuses is `mineTripped`. */
  | { kind: 'minePlanted'; at: Point }
  /** …and a pig has just LAID one, 35 or 36: `at` is the pig, whose place the
   * laying arm gives the sound (0x47B2F6, lib/game/lobs.ts). */
  | { kind: 'mineLaid'; at: Point }
  /** A projectile met water and SKIPPED off it, or was put out by it: each has a sound
   * of its own, and a rising contact, which is neither, has none
   * (`Projectile::OnHitLandscape`, 0x4377d0). */
  | { kind: 'skimmed'; at: Point }
  | { kind: 'doused'; at: Point }
  /** A leaping FISH fell back into the water here: FT_WATER at volume 20 and a
   * pitch of `125 + (rand & 0x1F)` (0x43900B..0x43902B, `objects/animals.md`
   * § The fish; lib/game/fishLeap.ts). */
  | { kind: 'fishLanded'; at: Point }
  /** A grenade BOUNCED hard enough to be heard, off the ground, the water it
   * skipped off or an object: I_PICKUP at this `volume`, a tenth of its speed
   * up to 60 (0x438159, 0x4383D5; lib/game/lobClick.ts). */
  | { kind: 'lobBounced'; at: Point; volume: number }
  /** A GAS canister opened its valve — frame 15 of the flight, where the exe
   * starts BG_GAS on the projectile (0x4365e8). Once per throw; the hiss
   * itself is a POLL like the fuse's tick (contracts/sound.ts). */
  | { kind: 'gasStreaming'; at: Point }
  /** …one little cloud let go — every 5th frame while the canister lives, and
   * once more at the pop (lib/game/gas.ts). The picture, not the touch;
   * `cloud` is which effect it is, the poison's green 0x5E or the freeze's
   * cyan 0x5D. `radius` and `force` are its phantom's, the row's +0x04 and
   * +0x08, as a `blasted`'s are: what its one sweep reaches a projectile in
   * flight with, and a force no gas phantom pushes with (lib/game/blastSweep.ts,
   * `pushes`). `reached`: something stands behind the canister in the exe's
   * list, so the cloud takes its first step in this one
   * (lib/game/effectField.ts, `gas`). */
  | { kind: 'gasPuffed'; at: Point; cloud: GasCloud; radius: number; force: number; reached: boolean }
  /** …and the canister's own end: one last puff and a pop — the exe plays
   * I_BULIT1 at half volume there (0x432d83) and there is NO blast. `skill`
   * says whose end it is: the GAS SHELL's is the shells' E_1000P instead
   * (0x434D67). */
  | { kind: 'gasPopped'; at: Point; skill: number }
  /** The gas TOUCHED this pig — the once-per-throw service: the row's flat
   * points, the Sneeze, and the cloud's bit (lib/game/gas.ts). The damage
   * itself rides `damaged` as usual; this is the moment for anything that
   * wants the cough. */
  | { kind: 'gassed'; pig: PigId; at: Point }
  /** …and the POISON went ON — the status newly set, not a refresh
   * (lib/game/poison.ts). Ten points at every one of this pig's own turns
   * until something heals it. */
  | { kind: 'poisoned'; pig: PigId }
  /** …and the FREEZE went on — newly set, not a refresh (lib/game/freeze.ts).
   * The side misses the turn this pig's slot next comes up on. */
  | { kind: 'frozen'; pig: PigId }
  /** …and the MADNESS went on — newly set, not a rewind (lib/game/madness.ts).
   * The pig twitches until its canister is finished, then runs. */
  | { kind: 'maddened'; pig: PigId }
  /** A madness canister is finished — popped or sunk — and every pig caught
   * by it is loose (0x437600). `pig` is the one the camera is handed, the last
   * on the list with a running timer (0x49EC20). */
  | { kind: 'madLoose'; pig: PigId }
  /** A mad pig's shriek, one frame in sixteen (0x46D2E9): `P_MAD1` or `P_MAD2`
   * at volume 40, pitch 90..105, when nothing is sounding on its own slot
   * (0x46D371..0x46D3AD). The pick and the slot are the sound's. */
  | { kind: 'madShriek'; pig: PigId }
  /** …and a running one's fart, one frame in sixteen (0x46D486): `P_FART1..3`
   * at 50..65, pitch 100..115 (0x46D4A5..0x46D533), with a hop after it. `at`
   * is the rump, or a hidden pig's middle (lib/game/fart.ts). */
  | { kind: 'madFart'; pig: PigId; at: Point }
  /** A pig let a coloured puff go here, drifting `drift` a frame: a mad one's
   * ear steam or snort (0x46D466, 0x46D440; lib/game/madPuffs.ts) or a fart
   * (0x4754F0(4, 0, 6); lib/game/fart.ts). */
  | { kind: 'puffed'; pig: PigId; puff: PuffId; at: Point; drift: Point }
  /**
   * MODE 3, "CAN'T SELECT ANY PIGS THIS TURN": the handover reached a frozen
   * pig, and its side loses the turn (lib/game/missedTurn.ts `missesTurn`).
   * A pig the poison kills there says this only on a side with nobody able to
   * act: any other such death ends the turn itself, with no card. `pig` is the
   * one whose slot it was, `player` its side. No turn begins, so nobody
   * says the opening line (`Pig::React(7)` is only for a pig that can act,
   * 0x4911E0).
   */
  | { kind: 'turnMissed'; pig: PigId; player: number }
  /**
   * `Game::NextTurn` has begun: the battle clock is zeroed (0x48F4E5) and the
   * briefing bar keeps only the message it is showing and sends it up, every
   * message waiting behind it dropped (0x45F840 at 0x48F4F7;
   * `turns/strength-strip.md`, ui/briefingBar.ts).
   */
  | { kind: 'nextTurn' }
  /**
   * A network battle's SIDE HAS LEFT (0x4616B0; lib/game/battle/departure.ts):
   * the bar is handed gtext `line`, one of 258..270, with `>S` the side's team
   * name, scrolling at 4 with a dwell of 300 (0x45EAD0 at 0x461779, through
   * `AddMessage` 0x45EB10). Its pigs go as `pigRemoved`s after it.
   */
  | { kind: 'sideLeft'; side: number; line: number }
  /**
   * A pig TAKEN OFF the map with nothing more (lib/game/health.ts, `remove`):
   * the death dispatcher's kind 4 (0x499170 → 0x4680E0, `damage/remains.md`
   * § Kind 4), a departed side's, or 51 SUICIDE's own arm (0x47CBDE,
   * `weapons/suicide.md` § State 8). No `killed` and no `remains` come with it:
   * no corpse, no boots; the pig stops being drawn from here.
   */
  | { kind: 'pigRemoved'; pig: PigId }
  /**
   * The bar's STRENGTH STRIP is queued (0x45EC50): at a round's first turn
   * (0x497324) and, in a death match, at every pig the respawn brings back
   * (0x467803). Never on the training ground (0x45EC50..0x45EC6B)
   * (lib/game/strengthStrip.ts, ui/briefingBar/strip.ts).
   */
  | { kind: 'strengthStrip' }
  /** A POCKET was PICKED: the whole slot crossed, the victim none the wiser
   * — no reaction is the exe's own shape (lib/game/pickpocket.ts). The
   * thief's laugh hangs here (P_LAUGH1-3 at 60, the arm's own roll). */
  | { kind: 'stole'; thief: PigId; victim: PigId; skill: number; amount: number }
  /** The thief's innocent whistle — clip 79's own sound keyframe at phase
   * 640, sound 91 P_WHIST1 (lib/game/pickpocket.ts, WHISTLE_PHASE). */
  | { kind: 'whistled'; pig: PigId }
  /** …or came up empty: nobody in the cone (`reach` — "Your arms don't
   * reach that far...") or a victim with nothing left (`nothing`). P_OWW,
   * the exe's own two exits. */
  | { kind: 'stealFailed'; pig: PigId; at: Point; reason: 'reach' | 'nothing' }
  /** A FART off key-frame event 43, whose coin has come up (0x474432:
   * P_FART1-3 half the time, anim/audio-events.md; lib/game/fart.ts): the DISGUISE gesture's
   * clip 81 at phase 2310 (lib/game/hide.ts), and the doorway's clip 7 at
   * phase 1800 (lib/game/doorRows.ts). Clip 81's other keyframe, event 25 at
   * phase 1078, is the winded pant, silent for a fresh pig (`panted`,
   * lib/game/panting.ts). */
  | { kind: 'strained'; pig: PigId }
  /** This pig took the DISGUISE — it stops being drawn and a decoy prop
   * stands where it does (lib/game/hide.ts). */
  | { kind: 'hid'; pig: PigId }
  /** …and shed it: damage, a fling, death, or its own next turn starting.
   * `broke` is there when the decoy WORE OUT under a hit: where it stood, and
   * which of the break handler's two effects it goes in (lib/game/hide.ts). */
  | { kind: 'revealed'; pig: PigId; broke?: { at: Point; goes: DecoyGoes } }
  /** …and a hidden pig standing about SNEEZES: one pick of its idle in 32,
   * sound 0x55 P_SNEEZE (0x47204D..0x472098, lib/game/idlePick.ts). `at` is
   * the pig, where the bush stands. */
  | { kind: 'bushSneezed'; pig: PigId; at: Point }
  /** A blade met a DISGUISE: the exe diverts the whole strike to a knock on
   * wood — FT_WOOD and the pig's own low squeal, no damage, no throw, and not a
   * reveal (lib/game/strikes.ts). */
  | { kind: 'struckWood'; at: Point; pig: PigId }

  // ——— the map ———
  /** Something on it has been knocked down. `bog` when it is the outhouse,
   * the one breakable whose break makes a noise (lib/game/targets.ts). `worn`
   * when no blow did it: a piece knocked loose goes by itself, up to seconds later
   * (lib/game/wokenPieces.ts). `unwatched` when a blast that opens no wait broke it
   * (lib/game/blast.ts, `Charge.unwatched`). */
  | { kind: 'broke'; target: number; at: Point; bog: boolean; worn?: boolean; unwatched?: true }
  /** A BUILDING has run out of health and goes (lib/game/wreck.ts), or a ground
   * VEHICLE does (lib/game/hullWreck.ts): `at` is its own position, or the hull's
   * body, where its blast goes off right after this. Its art and its box come off
   * the map, its record's command runs, and its pigs are put out. The bang is the
   * same E_1 for both (0x43FEE5, 0x49AC56). */
  | { kind: 'wrecked'; building: number; at: Point }
  /** The AMBIENT AIRSHIP's wreck arm ran here, at its body: its bang, the same
   * E_1 at volume 100 and pitch 90 (0x49AC56), with its blast right after
   * (lib/game/ambientWreck.ts). Nothing of the map comes off with it. */
  | { kind: 'ambientWrecked'; at: Point }
  /** A blast reached a ground VEHICLE here, and it rings: `I_METAL` on every one,
   * a wreck's too (0x49C744, lib/game/hullDamage.ts). */
  | { kind: 'clanged'; at: Point }
  /** Whether a record's art is on the map at all. */
  | { kind: 'shown'; id: number; visible: boolean }
  /** …and this one is gone for good: collected, on a map whose crates do not
   * come back. On the proving ground and in a death match a taken crate is `shown` off
   * and on. */
  | { kind: 'taken'; id: number }
  /** The script has just PUT a crate on the map — what it holds, before it has
   * come down. The training ground's own script speaks off this and nothing
   * else (lib/game/tutorial.ts); `shown`/`crateSent` say the same moment for
   * the art. */
  | { kind: 'placed'; id: number; skill: number | null; amount: number }
  /** …or MADE one that no record placed: an object of opcode 1, 2, 13 or 14
   * finished (lib/game/scriptDrop.ts). `id` is the pickup's own, past every
   * record's; `name` its model out of the map's archive, CRATE1, CRATE2 or
   * PROPOINT; `at` the centre of its box and `turn` how it is turned, as its body
   * is. From here on it is a pickup like any other — `taken` when it is collected. */
  | { kind: 'crateMade'; id: number; name: string; at: Point; turn: Quat }
  /** …and the one a pig's arrival at its drop point made holds the turn clock
   * until it is down or touched: the move-to-objective arms raise the game's
   * hold beside the pickup's own flag (0x4A7A5F, 0x4A7CB1; lib/game/crateClock.ts). */
  | { kind: 'crateHeldClock'; id: number }
  /** …and it landed, or something touched it: its contact slots let the hold
   * go (0x466421, 0x46651C), whoever raised it. */
  | { kind: 'crateFreedClock'; id: number }
  /** A crate the pig walked into — `given` is what it actually got. */
  | { kind: 'collected'; skill: number | null; amount: number; given: number; pig: PigId }
  /** …and points went BACK in: the number floats off the pig and it sighs.
   * `Pig::Heal` (0x467fd0) is not silent — it shows the same floating number a
   * hit does and plays a sound of its own (damage/notes.md). */
  | { kind: 'healed'; at: Point; amount: number; pig: PigId }
  /** The HEALING HANDS going ON — the act itself, just before the points move.
   * The exe plays P_HEAL beside the charge's own decrement (0x47be0f), in the
   * arm clip 78's event 65 runs, and the points follow in the same step
   * (lib/game/healing.ts, HEAL_PHASE). `at` is the healer.
   *
   * The MEDIC kit's arm plays the same P_HEAL at 100/100, before its own
   * gate (0x47BF66) — so a kit wasted at full health makes it too
   * (lib/game/firstAid.ts). */
  | { kind: 'healBegan'; pig: PigId; at: Point }
  /** The PRESS of 51 SUICIDE, 52 HEALING HANDS or 53 MEDIC: `Pig::Fire`'s
   * arm for the three says no battle cry and plays sound 0x4E at 100/100 at
   * the pig instead (0x469547, `weapons/fire/hero-five.md`) — before the
   * clip and whatever the skill's own arm then finds (lib/game/pressMutter.ts).
   * `at` is the pig. */
  | { kind: 'muttered'; pig: PigId; at: Point }
  /** A pig of the acting pig's own side, facing it close by, mutters as its
   * clip 0x36 starts: `Pig::React(9)`, one time in eight, sound 0x4E
   * (0x47264A..0x472699, `anim/idle.md`; lib/game/flinch.ts). Played through
   * the plain entry 0x43A9D0, unplaced, so it carries no point. */
  | { kind: 'flinchMuttered'; pig: PigId }
  /** The PRESS of 33 MEDICINE BALL: `Pig::Fire`'s arm for it says no line and
   * plays sound 0x56 at 100/100 at the pig (0x4694F4,
   * `weapons/fire/throw-sounds.md`; lib/game/pressVoice.ts). `at` is the pig. */
  | { kind: 'sniffed'; pig: PigId; at: Point }
  /**
   * …and the HEALING HANDS landing on nothing to heal: no body in the cone at
   * all, or the nearest one at its ceiling with no status on it. Found at clip
   * 78's event 65 like `healBegan`, never at the press (lib/game/healing.ts).
   *
   * The pig only says "oww": both of the skill-52 arm's failure exits play
   * sound 0x4F, P_OWW, at the healer — nobody chosen 0x47C6D2, the one
   * chosen unhurt and clean 0x47C6DC — and print no line
   * (`weapons/healing-hands.md` § The arm 0x47B894). The two exits do the
   * same thing, so the event does not say which was taken. `at` is the
   * healer.
   */
  | { kind: 'healFailed'; pig: PigId; at: Point }
  /** …or had no room for: "THIS LITTLE PIG ALREADY HAS TOO MANY TOYS". Of a crate out
   * of the air alone, and after `collected` too when it went onto a slot of fifteen
   * (0x46577B → 0x46584A, lib/game/scenery.ts). */
  | { kind: 'refused'; skill: number | null; amount: number; pig: PigId }
  /**
   * A PROMOTION POINT taken off the ground — the campaign's own currency,
   * which is a pickup and not a crate (lib/game/pickups.ts). `total` is the
   * finder's medal tally after it (lib/game/medalTally.ts); the debrief reads
   * the tallies, not these (`squadTally`).
   */
  | { kind: 'promotionPoint'; pig: PigId; total: Pig['medals'] }

  // ——— things coming down ———
  /** A crate is on its way: the aeroplane, and a canopy to hang over it. */
  | { kind: 'crateSent'; id: number }
  /** …its canopy gone, where it hung: its 45 frames are out, or something
   * touched the crate, the ground included (lib/game/airDrop.ts). It goes as any
   * breakable does, in effect 0x3E (0x48D909). */
  | { kind: 'crateCut'; id: number; at: Point }
  /** …or left hanging in the air at `at`, what was under it gone up by its own fuse
   * (0x46515A; lib/game/airDrop.ts, `burntOut`): nothing ever takes it away. */
  | { kind: 'canopyLeft'; id: number; at: Point }
  /** …the first touch of anything since it was sent, the ground included: effect
   * 6, the small puff, and `I_PICKUP`, at the crate (0x46661E and 0x466649 for a
   * body, 0x4663CD and 0x4663F2 for the ground). */
  | { kind: 'crateThud'; id: number; at: Point }
  /** A pig or a vehicle has touched a drum under its parachute, and it is tossed: `I_METAL`
   * at 40/100, at the drum (0x46677D; lib/game/drumToss.ts). */
  | { kind: 'drumTossed'; id: number; at: Point }
  /** …and it is down. */
  | { kind: 'crateLanded'; id: number }
  /** A pickup that was awake — thrown by a blast, or fallen out of a downed
   * airship — lies still: stopped dead on dry ground, or at rest on what it came
   * down on. No sound and no dust, its landing slot calling neither
   * (0x466200..0x4664ED, `objects/airship-crate-fall.md`; lib/game/wokenCrates.ts).
   * `at` is where its body stopped and how it is turned, which the art is put on. So
   * is a DRUM alight, on every frame it shakes (lib/game/pickupDamage.ts), and a
   * pickup of a death match, hidden, back at its own spot (lib/game/scenery.ts). */
  | { kind: 'crateStopped'; id: number; at: PropPose }
  /** …or it came down in WATER here, at the contact point: FT_WATER at 80 and
   * `pitch`, 95 + (`rand()` & 31) drawn off the battle's stream at the landing
   * (0x46646E, 0x466482), and effect 0x0E, the splash (0x4664B5); then it
   * sinks. */
  | { kind: 'crateSplashed'; id: number; at: Point; pitch: number }
  /** A piece of scenery knocked loose hit the ground or a body hard enough to be heard:
   * 52 P_BUSH when it `rustles`, else 30 I_PICKUP, at `volume` and `pitch`, 100 +
   * (`rand()` & 63) off the battle's stream (0x48EA33, 0x48EF03;
   * lib/game/pieceThud.ts). */
  | { kind: 'pieceThudded'; at: Point; rustles: boolean; volume: number; pitch: number }
  /** A pig that waited OFF THE FIELD comes in: its body is back on the map,
   * and the aeroplane that brings it is heard, BG_PLANE at volume 70 (the
   * arrival 0x467820, 0x4678D6; `parachute/drop-heights.md` § The arrival).
   * Its canopy follows as `dropOpened` (lib/game/dropIn.ts, `arrive`). */
  | { kind: 'arrived'; pig: PigId }
  /** A pig arrives by parachute: hang one over it. `sounded` is the one
   * argument of `Pig::StartParachuting`: true plays P_CHUTE at 80/100, false
   * opens the canopy in silence (`anim/moment-sounds.md` § The parachute,
   * 0x471755, 0x471777). */
  | { kind: 'dropOpened'; pig: PigId; sounded: boolean }
  /** …cut, by the ground or by the player. */
  | { kind: 'dropCut'; pig: PigId }
  /** …and it has touched down: on dry ground through 0x4717D0, whose sound is
   * `Pig::Land`'s, I_PICKUP at 40/150 and a whole-body footstep at 60 on
   * `surface`, the tile's type (0x4719DC, 0x4719E9); or, `wet`, through the
   * water's 0x471BE0, which plays FT_WATER at 100/100 and nothing else
   * (0x470272; `anim/moment-sounds.md` § The parachute). */
  | { kind: 'dropLanded'; pig: PigId; surface: number; wet: boolean }
  /** A JETPACK the water put out has dropped its pilot in: no blast, the turn
   * kept, and the pilot the player's again once it lands in the water
   * (lib/game/jetpack.ts `douse`, lib/game/battle/wade.ts). */
  | { kind: 'pilotDoused'; pig: PigId }
  /** A JETPACK came down or burst with its pilot still on it: the pilot is
   * thrown off, and if it is the acting pig its turn ends there (the
   * destructor's `Game::EndTurn`, 0x434F81; lib/game/jetpack.ts `end`). */
  | { kind: 'pilotThrown'; pig: PigId }
  /** A JETPACK's let-go pilot is down off its canopy, on dry ground or in
   * WATER: the turn is not ended by the cut, and goes on with it — at once in
   * water, once everything is still on dry ground (`weapons/jetpack-let-go.md`
   * § The turn; lib/game/battle/wade.ts). */
  | { kind: 'pilotLanded'; pig: PigId; wet: boolean }
  /** A JETPACK's let-go pilot is off its canopy and in the AIR: thrown off a pig
   * it came down on, or fallen on past a side it hit (lib/game/canopyLanding.ts).
   * The turn is kept as on a landing, and goes on once it is at rest
   * (lib/game/battle/wade.ts). */
  | { kind: 'pilotFallen'; pig: PigId }
  /** A FLYING pig met the ground hard enough to be heard (lib/game/landing.ts):
   * I_PICKUP at this `volume`, the ground's own scuff from `surface`, which is
   * null on an object because only the landscape's contact has one, and at the
   * hardest speeds the ring of dust. */
  | { kind: 'thudded'; at: Point; volume: number; surface: number | null; dust: boolean }
  /** A PLAIN fall or jump came down, through `Pig::Land` (lib/game/landing.ts
   * `answerPlain`): at any speed the ring of dust at `at`, the feet, I_PICKUP at
   * 40/150, and a whole-body footstep at 60 on `surface`, the tile's type, with
   * its puff. `dropped` is the same noise from another routine, 0x471A10's: a canopy
   * lost on something, or an airship's drop touching its first thing. Only `Pig::Land`
   * asks after who it left on nothing (lib/game/battle/dropAndShove.ts). */
  | { kind: 'landed'; pig: PigId; at: Point; surface: number; dropped: boolean }
  /** A pig has gone into the WATER here, by a step, a fall, a flight, a canopy or a way
   * out, or stepped out of it, `at` on the water line or the ground it is now on
   * (0x470223, 0x46BDB6, 0x46BF2A; lib/game/waterCrossings.ts). */
  | { kind: 'waterCrossed'; pig: PigId; at: Point }
  /** …or a flying one met WATER fast and flat, and skipped off it: the 0x0E spray and
   * FT_MUD (lib/game/landing.ts `answerWater`; 0x470f1d, 0x470f42). */
  | { kind: 'pigSkipped'; pig: PigId; at: Point }
  /** …or met it slow or plunging, and went in with a squeal (0x470fb9). */
  | { kind: 'pigSettledWet'; pig: PigId; at: Point }
  /** …and over the fall damage's gate it SLAMMED: the damage arm plays P_LAND1
   * before it charges the body (lib/game/falling.ts; 0x4aa08f). */
  | { kind: 'slammed'; pig: PigId; at: Point }

  // ——— the frame ———
  /** Wear this clip; `once` plays it through and holds the last frame. */
  | { kind: 'clip'; pig: PigId; index: number; once: boolean }
  /**
   * A HOOF has landed — the clip's own key-frame event, not a timer
   * (lib/game/footsteps.ts). `surface` is the tile's terrain type, which is
   * what picks the sound: the exe's footstep handler switches on exactly that
   * and plays one of the bank's thirteen `FT_*` (audio/battle.ts).
   *
   * The mix is on the event because the exe authors it per row: `foot` 0/1/2
   * is which hoof and pitches it, `soft` is the quiet arm. `at` is the hoof
   * itself, where the exe plays the sound and throws the puff
   * (lib/game/hoofPuff.ts). `bare` is the step with no `FT_SAND` under it,
   * ids 11 and 12 (0x47381F, 0x473842). `pig` is whose hoof: the print it leaves
   * lies the way that pig faces (lib/game/hoofprint.ts).
   */
  | { kind: 'stepped'; pig: PigId; at: Point; surface: number; foot: number; soft: boolean; bare: boolean }
  /** Put the camera behind the pig NOW — it teleports rather than flying. */
  | { kind: 'cameraReset' }
  /** The PREGAME CARD's light moved, or FIRE took an item (0x490976..0x490B71,
   * lib/game/battle/pregame.ts): one click each. */
  | { kind: 'pregameClicked' }
  /** The battle STARTS, once in its life, and off the training ground a sting
   * plays (0x496C0F..0x496C25): on its first step, or, under the pregame card,
   * as PLAY THIS LEVEL closes it (lib/game/battle/opening.ts). */
  | { kind: 'battleOpened' }
  /** …or GENERATE ANOTHER did: this level is thrown away for a new one. */
  | { kind: 'generateAnother' }
  /** SKIP TURN was used — in silence, but for the card put away after it. */
  | { kind: 'skillUsed' }
  /**
   * 34 HOMING MISSILE's placing press put its target down at `at` and the
   * targeting view closed (lib/game/homingAim.ts). `pig` is the pig the target
   * snapped onto, which squeals (0x497F06), or null. The camera goes back
   * SNAPPING (`Camera::SetMode(…, 1)` at 0x493987).
   */
  | { kind: 'targetPlaced'; at: Point; pig: PigId | null }
  /** The pig whistles for the airship as its AIR STRIKE's attack clip
   * starts — `Pig::Attack`'s arm 0x469BC9, `P_WHISTL` at volume 90, for 58
   * and 59 alike (lib/game/airStrike.ts). */
  | { kind: 'strikeCalled'; pig: PigId }
  /** The pig whose turn it is whistles: it has reached its drop point and its
   * crate or medal is made — `Pig::React(14)` from the move-to-objective arms
   * (0x4A7CCE), `P_WHISTL` at 90 (0x47277D; lib/game/turnReact.ts). */
  | { kind: 'dropWhistled'; pig: PigId }
  /** A strike airship let a bomb go at `at` — `L_MORT` at 100 per drop
   * (0x49B6BD, lib/game/airships.ts). */
  | { kind: 'bombDropped'; at: Point }
  /** The pig whistles at the press of its SPECIAL OPS — `Pig::Fire`'s arm
   * 0x469554, `P_WHISTL` at 100/100 — and is gone aboard the airship it called
   * (lib/game/specialOps.ts). */
  | { kind: 'airlifted'; pig: PigId }
  /** …and the airship let it go over the target, its soles `at`: it squeals,
   * `P_SQUEA1` at 90/100 (0x49B268, lib/game/airships.ts). */
  | { kind: 'pigDropped'; pig: PigId; at: Point }
  /**
   * An airship's engine DRONE, `EN_BIP` looping on the vehicle: started,
   * changed, or (`playing` false) stopped — whenever its volume or pitch moves
   * (`objects/airship.md` § The flight, lib/game/airship.ts). Volume and pitch
   * are the exe's, 100 nominal. `ship` names the airship: a strike airship's
   * count up from 0 (lib/game/airships.ts), the ambient one's down from −1
   * (lib/game/ambientAirships.ts, its flight 0x49C850).
   */
  | { kind: 'drone'; ship: number; playing: boolean; volume: number; pitch: number }
  /**
   * A turning gun's MOTOR, `EN_TANK` looping on a BIG_GUN or a PILLBOX, one
   * loop for its turn and one for its tilt: started, changed, or (`playing`
   * false) stopped — whenever its volume or pitch moves (`objects/buildings.md`
   * § The motor, lib/game/gunMotor.ts). Volume and pitch are the exe's, 100
   * nominal.
   */
  | { kind: 'gunMotor'; gun: Building['id']; axis: MotorAxis; playing: boolean; volume: number; pitch: number }
  /**
   * A ground vehicle's ENGINE, `EN_TANK` looping on the hull: `axis` Drive
   * for its drive and turn, Aim for a TANK's or AM_TANK's turret. Started,
   * changed, or (`playing` false) stopped — whenever its volume or pitch moves,
   * and at the hull's end; `restart` when the drive crossed the water's edge
   * and the loop starts again from the sample's beginning at the same level
   * (`anim/engine-sound.md`, lib/game/hullEngine.ts). Volume and pitch are the
   * exe's, 100 nominal.
   */
  | {
      kind: 'hullEngine'
      hull: Building['id']
      axis: MotorAxis
      playing: boolean
      volume: number
      pitch: number
      restart: boolean
    }
  /** …and that crossing's SPLASH at the hull: effect 0x0E on the water line,
   * and `I_SPLASH` at 60 (0x49DC49, 0x49DC6D; lib/game/hullEngine.ts). */
  | { kind: 'hullSplashed'; hull: Building['id']; at: Point }
  /**
   * The turn's CLOCK ran out with no weapon used all turn — the exe counts them
   * in `[gameMode+0x334]` and the training ground has a line for it
   * (lib/game/tutorial.ts). Only where there is a script to say it.
   */
  | { kind: 'turnWasted' }
  /** The turn's CLOCK ran out, whatever the beat it ran out in — once a turn,
   * and what its bounce sounds on (0x48FFF9, audio/clockTick.ts). */
  | { kind: 'clockRanOut' }
  /**
   * THE MISSION IS OVER — asked at the handover and nowhere else, which is where
   * the exe asks it (lib/game/endOfGame.ts). `turns` is how many were played, and
   * the training ground's sergeant picks his closing line by it. `won` is side
   * 0's own verdict; `end` is the exe's code, whose win is any player's left
   * alone, and what the music goes by (audio/battleSound.ts).
   */
  | { kind: 'missionOver'; won: boolean; end: EndCode; turns: number }
  /** …and the beat that showed it has run out: put the battle away. */
  | { kind: 'missionEnded' }
  /**
   * The pig's inventory came open — R, and it drives in from the right.
   *
   * `first` is what sits in the menu's FIRST CELL, or null for an empty one:
   * the training ground's script reads exactly that (lib/game/tutorial.ts), and
   * so does the exe, off the very same place — the cells ARE the game object's
   * first 0x300 bytes.
   */
  | { kind: 'menuOpened'; first: number | null }
  /** …and a direction was pressed inside it, whether or not the cursor had
   * anywhere to go (`moveCursor`, renderer input/battleInput.ts). */
  | { kind: 'menuMoved' }
  /** …and ACTION // CANCEL shut it, the skill in hand kept (0x4934B7). */
  | { kind: 'menuCancelled' }
  /** …and it was built anew while it stood open, every fifty hundredths: what
   * its pig may choose from now, SKIP TURN left out (lib/game/battle/menuGate.ts). */
  | { kind: 'menuRebuilt'; offered: Slot[] }
  /** …and it was shut by the battle, not by a key: its pig may no longer have
   * one, or the turn ended under it (lib/game/battle/menuGate.ts). */
  | { kind: 'menuShut'; by: MenuShut }
  /** …and something came OUT of it, into the pig's hands. The training
   * ground's script counts these (lib/game/tutorial.ts). */
  | { kind: 'chose'; skill: number }
  /** …and the weapon came OUT: the draw clip crossed its key-frame event 45
   * (lib/game/weaponDraw.ts). */
  | { kind: 'drew'; pig: PigId; skill: number }
  /** The acting pig says a firing line — a shot's or a swing's battle cry,
   * one call in the exe (0x46949C, 0x469444) — in ITS OWN voice (`voice`,
   * 1..9) and the tongue of its `origin` (audio/pigVoice.ts).
   * `pig` is who says it: its lips flap while the line is up
   * (lib/game/face/roll.ts). */
  | { kind: 'bark'; pig: PigId; player: number; voice: Pig['voice']; origin: Pig['origin'] }
  /**
   * THE SERGEANT SAYS SOMETHING — a section and a line of
   * `Speech/Sku1/Sarge/` (lib/game/sergeant.ts).
   *
   * The ones this engine emits: the end-of-turn remark (well done for a KILL
   * while your side leads, commiserations for a LOSS while it trails), the
   * goad at the top of a turn, the supply drop, medical drop or medal a
   * finished object makes (lib/game/scriptDrop.ts), and the medals one takes
   * back (lib/game/medalTally.ts).
   */
  | { kind: 'sergeant'; section: number; line: number }
  /**
   * A TURN HAS BEGUN — the exe's mode 4 going up, the GET READY card, and the
   * one moment two different noises hang off (audio/battleSound.ts).
   *
   * The mode's entry runs `Pig::React(7)` on the acting pig (0x4911f8) and
   * then splits on the acting side's kind (`cmp eax,2` at 0x49120b;
   * `army/team-kind.md`: 0 the local human, 1 a remote one, 2 the computer):
   * the COMPUTER's pig only hums, and the side's music steps; a human's SAYS
   * a line, picked off its own health.
   *
   * `computer` is that split — the machine plays this turn — and `health` is
   * the acting pig's, which is what chooses the line.
   *
   * `origin` is the acting pig's too: the tongue of its line and the set its
   * side's music plays from (audio/music.ts).
   *
   * `poisoned` is the gas's bit on the acting pig and `sheltered` whether it
   * is inside a vehicle or a building — the two things `Pig::React(7)` tests
   * before it speaks (0x472512, 0x4724FE): a poisoned pig makes the `P_SICK`
   * noise instead, quieter inside (audio/pigNoise.ts).
   *
   * `opens` is whether the turn has that opening at all: not one the sergeant
   * started with a hint or a goad (0x48FBC7; lib/game/battle/handover.ts,
   * `startTurn`), which is never the computer's.
   */
  | {
      kind: 'turnBegan'
      /** The acting pig: whoever speaks the line, lips and all. */
      pig: PigId
      player: number
      computer: boolean
      health: number
      voice: Pig['voice']
      origin: Pig['origin']
      poisoned: boolean
      sheltered: boolean
      opens: boolean
    }
  /**
   * **A PIG PICKED in PIG SELECTION**, the SELECT PIG option's mode 5: the
   * side's pig is taken and the game goes to NORMAL (0x4927B8, 0x4914E7),
   * and the pig says its turn's line again — `Pig::React(7)` on it (0x4927EF,
   * 0x491516), with the same tests `turnBegan` carries. The side's music does
   * not step: that is mode 4's entry alone (0x491208).
   */
  | {
      kind: 'pigPicked'
      pig: PigId
      player: number
      computer: boolean
      health: number
      voice: Pig['voice']
      origin: Pig['origin']
      poisoned: boolean
      sheltered: boolean
    }
  /**
   * THE MACHINE DECIDED SOMETHING — the AI seat's one announcement, made per
   * decision (about once a second, lib/game/battle.ts's machine block).
   *
   * Telemetry first, like `flung` before it: play reports the machine "acting
   * stupid" and a session log that shows what it weighed and what refused it
   * settles in one line what watching the screen cannot. `previous`/`refusal`
   * are how the LAST order ended (the brain's `blocked` cue and the wall it
   * hit); `order` is what it wants now; `thought` is the account — the ladder
   * rung, every candidate priced, the winner (lib/game/ai.ts). Nothing in the
   * engine listens to this; it must never steer play.
   */
  | {
      kind: 'aiDecided'
      pig: PigId
      name: string
      at: Point
      heading: number
      health: number
      previous: Outcome | null
      refusal: Refusal | null
      order: Order
      thought: Thought | null
    }
  /**
   * **THE PC EXE CRASHES HERE** (lib/game/exeFault.ts): the program ends, on
   * this pig's turn, and the battle stands still from this step on. Said once.
   * The app logs it and quits (renderer/src/ui/battle/exeFault.ts).
   */
  | { kind: 'exeFaulted'; pig: PigId; name: string; fault: ExeFault }

/** What a module of the engine is handed: somewhere to say what happened. */
export type Emit = (event: BattleEvent) => void

export interface BattleBus {
  emit: Emit
  /** Listen. Returns a function that stops listening. */
  on(listener: Emit): () => void
}

export function createBus(): BattleBus {
  const listeners: Emit[] = []
  return {
    emit(event) {
      // Iterated over a copy: a listener that unsubscribes on the event it is
      // handling must not shift the ones behind it.
      for (const listener of [...listeners]) listener(event)
    },
    on(listener) {
      listeners.push(listener)
      return () => {
        const at = listeners.indexOf(listener)
        if (at >= 0) listeners.splice(at, 1)
      }
    }
  }
}

/**
 * A listener built from one handler per kind — what both the renderer and the
 * audio bank are. Anything not named is ignored.
 */
export function handling(handlers: {
  [K in BattleEvent['kind']]?: (event: Extract<BattleEvent, { kind: K }>) => void
}): Emit {
  return (event) => {
    const handler = handlers[event.kind] as ((one: BattleEvent) => void) | undefined
    handler?.(event)
  }
}
