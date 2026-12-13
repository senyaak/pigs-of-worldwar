// The battle, HEARD.
//
// A listener on the engine's event stream (`lib/game/events.ts`) and nothing
// else: it knows which noise belongs to which moment and plays it. Every one of
// these used to be a `playCue` inside `three/battle.ts`, which made the
// renderer the place where the whole game got its sound — so graphics and audio
// could not be told apart, let alone replaced one without the other.
//
// WHICH sound belongs to a moment is still a NAME PICK for most of the pig's
// own noises, and `audio/battle.ts` says so at each field. Correct those in
// play through `pow.sfx`; this file is only the wiring.

import { handling } from '../../../lib/game/events'
import type { Emit, PigId } from '../../../lib/game/events'
import { meleeOf } from '../../../lib/game/melee'
import { isGun } from '../../../lib/game/projectile'
import { HEAL_EFFECT_ID, JETPACK_EFFECT_ID, SUICIDE_EFFECT_ID } from '../../../lib/game/blast'
import { lobOf, AIRSHIP_BOMB, FIRE_BOMB } from '../../../lib/game/grenade'
import { SKILL } from '../../../lib/game/skills'
import { DeathKind } from '../../../lib/game/corpses'
import type { MotorAxis } from '../../../lib/game/gunMotor'
import type { Building } from '../../../lib/game/indoors'
import {
  BARREL_SOUND,
  BATTLE_SOUNDS,
  BURST_SOUND,
  DRONE_SOUND,
  MOTOR_SOUND,
  LAND_SCUFF_VOLUME,
  playCue,
  scuffCues,
  stepCue,
  underlayCue
} from './battle'
import type { Bank, Loop } from './bank'
import { deathNoise } from './pigNoise'

export interface BattleAudio {
  /** Subscribe this to the battle's bus. */
  listen: Emit
  /**
   * Every planted charge burning, by the seconds of fuse it has left: the hiss,
   * the timer over it, and the click as the timer runs out
   * (`BATTLE_SOUNDS.fuse`, `.fuseTimer`, `.fuseOut`).
   */
  fuseBurning(remaining: readonly number[], delta: number): void
  /**
   * A GAS canister streaming (`lib/game/gas.ts`) — the exe hangs `BG_GAS` on
   * the projectile from frame 15 on (0x4365e8), a running noise, so it is a
   * poll exactly the way the fuse's tick is: the sample is 0.38 s and is
   * fired at its own length while any canister is live.
   */
  gasHissing(streaming: boolean, delta: number): void
  /** Stop every LOOP still going — a strike airship's drone or a gun's motor
   * outliving the battle it was in. */
  silence(): void
}

/**
 * **EVERY RATE HERE IS THE SAMPLE'S OWN LENGTH**, and that is not a nicety: a
 * cue is fire-and-forget with no handle to stop, so a sound repeated faster
 * than it lasts piles copies on top of each other and the last of them go on
 * sounding after the thing that started them is gone. Play heard exactly that
 * — "щас он тикает даже после взрыва" — off a 1.06-second clock fired every
 * 0.45.
 */
/** The TIMER: `S_CLOCK` is 1.06 s. One a second, and never two at once. */
export const FUSE_TICK = 1.1
/** How much fuse is left when the timer is heard RUNNING OUT — `L_MINETR`, a
 * fifth of a second, so it lands clear of the blast. */
export const FUSE_LAST = 0.5
/** The gas's hiss, back to back: `BG_GAS` is 0.38 s, so one every 0.4 keeps
 * it continuous without piling copies. */
export const HISS_TICK = 0.4
/** What a coin adds to EJECT's volume and to its pitch, when it adds anything:
 * 16, or nothing, each coin of its own (0x46A48A, 0x46A49A). */
export const EJECT_COIN = 0x10

/**
 * `bank` is asked for rather than held: it loads beside the scene and the
 * first frames of a battle are silent.
 */
export function createBattleAudio(bank: () => Bank): BattleAudio {
  /** Until when, by `performance.now`, each mad pig's last shriek sounds. */
  const shrieking = new Map<PigId, number>()
  /** Seconds until the next tick of a burning fuse, cleared the moment nothing
   * is alight so the next charge is prompt. */
  let untilTick = 0
  /** Whether a fuse was already inside its last half second last frame — the
   * click is one per charge, not one a frame. */
  let running = false
  /** Seconds until the next hiss of a streaming gas canister. */
  let untilHiss = 0
  /** Every strike airship's drone sounding, by airship. */
  const drones = new Map<number, Loop>()
  /** Every gun's motor sounding, by gun and then by which of its two. */
  const motors = new Map<Building['id'], Map<MotorAxis, Loop>>()
  /** The air strike's bomb's blast id, 0x57 (lib/game/grenade.ts). */
  const bombEffect = lobOf(AIRSHIP_BOMB)?.effect
  /** …and the BIG_GUN shells', 0x4E, the MINE SHELL's 0x4F, the 1000 LBS
   * SHELL's 0x51 and the SHOCK SHELL's 0x50 (lib/game/grenade.ts): every one
   * of their destructors plays E_1000P at 100/100 (0x434D67, 0x434934). */
  const shellEffects = new Set(
    [SKILL.LONG_RANGE_SHELL, SKILL.MINE_SHELL, SKILL.THOUSAND_LBS_SHELL, SKILL.SHOCK_SHELL].map(
      (skill) => lobOf(skill)?.effect
    )
  )
  /** …and the SHOCK SHELL's 0x50 plays P_BOUNCE before it (0x434CDE). */
  const shockEffect = lobOf(SKILL.SHOCK_SHELL)?.effect
  /** …and the FIRE RAIN SHELL's 0x4D plays its E_1000P at a jittered pitch
   * (0x4345B9..0x4345CD). */
  const fireRainEffect = lobOf(SKILL.FIRE_RAIN_SHELL)?.effect

  return {
    fuseBurning(remaining, delta) {
      if (remaining.length === 0) {
        // Everything stops the frame the charge is gone. Nothing new is
        // started; what is already sounding is a fifth of a second at most,
        // which is what the rates above are for.
        untilTick = 0
        running = false
        return
      }
      untilTick -= delta
      if (untilTick <= 0) {
        untilTick = FUSE_TICK
        playCue(bank(), BATTLE_SOUNDS.fuseTimer)
      }
      // …and the TIMER RUNNING OUT, once, as the shortest fuse crosses into
      // its last half second.
      const out = Math.min(...remaining) <= FUSE_LAST
      if (out && !running) playCue(bank(), BATTLE_SOUNDS.fuseOut)
      running = out
    },
    gasHissing(streaming, delta) {
      // The same shape as the fuse's tick: fire-and-forget copies laid end to
      // end while it runs, and prompt the moment the next canister opens.
      if (!streaming) {
        untilHiss = 0
        return
      }
      untilHiss -= delta
      if (untilHiss > 0) return
      untilHiss = HISS_TICK
      playCue(bank(), BATTLE_SOUNDS.gasHiss)
    },
    listen: handling({
      // ——— weapons ———
      // A barrel this table names — a null there is a gun whose rounds are
      // silent — or the rifle's report for any GUN it does not name: a gun
      // whose own arm is not read yet borrows it, and says so (audio/battle.ts).
      // A LOB with no entry makes no report at all: a grenade leaving the hand
      // is not a gunshot.
      fired: ({ skill }) => {
        const named = BARREL_SOUND[skill]
        const barrel = named === undefined ? (isGun(skill) ? 'rifle' : null) : named
        if (barrel) playCue(bank(), BATTLE_SOUNDS[barrel])
      },
      // A burst's own noise, on its frames (lib/game/bullets.ts).
      burstNoise: ({ skill }) => {
        const noise = BURST_SOUND[skill]
        if (noise === undefined) {
          console.warn(`a burst of skill ${skill} made a noise that has no sound`)
          return
        }
        playCue(bank(), BATTLE_SOUNDS[noise])
      },
      whoosh: () => playCue(bank(), BATTLE_SOUNDS.whoosh),
      // A blade that caught nothing (lib/game/strikes.ts) — the sample's own
      // moment, which it had never been played at.
      swungWide: () => playCue(bank(), BATTLE_SOUNDS.swingWide),
      // …and the CLOCK crossing its hurry mark, once a turn.
      clockLow: () => playCue(bank(), BATTLE_SOUNDS.clockLow),
      struck: ({ skill }) => {
        const weapon = meleeOf(skill)
        if (weapon) playCue(bank(), BATTLE_SOUNDS[weapon.impact])
      },
      // …except the MEDICINE BALL's 0x60, which is a heal and not a bang:
      // its own report is unread, so it opens in silence and the P_SIGH of
      // each `healed` it lands is what carries it. `[gap]` for the sound.
      // …and a SUICIDE's 0x56 is not the ordinary bang either: its own arm
      // played `E_1000P` before it ever spawned the effect, and the effect
      // carries no sound of its own (lib/game/suicide.ts), so the blast id is
      // what tells the two apart here.
      // …and so is the JETPACK's 0x52: its destructor plays `E_1000P` just
      // before it (0x434E66), the pack's alone (lib/game/jetpack.ts).
      // …and a building's own blast is silent: its bang is `wrecked`'s, below,
      // as a corpse's is `remains`'s.
      blasted: ({ effect, quiet }) => {
        if (quiet === true) return
        if (effect === HEAL_EFFECT_ID) return
        if (effect === shockEffect) playCue(bank(), BATTLE_SOUNDS.shockBounce)
        playCue(
          bank(),
          effect === SUICIDE_EFFECT_ID
            ? BATTLE_SOUNDS.sacrifice
            : effect === JETPACK_EFFECT_ID
              ? BATTLE_SOUNDS.jetpackBurst
              : effect === bombEffect
                ? BATTLE_SOUNDS.bombBlast
                : effect === fireRainEffect
                  ? BATTLE_SOUNDS.fireRainShellBlast
                  : shellEffects.has(effect)
                    ? BATTLE_SOUNDS.shellBlast
                    : BATTLE_SOUNDS.blast
        )
      },
      // ——— the air strike ———
      // The pig whistles for it (0x469BC9), each bomb goes with a mortar's
      // report (0x49B6BD), and the airship drones as it flies — one looping
      // EN_BIP an airship, retuned whenever the flight moves it
      // (lib/game/airship.ts).
      strikeCalled: () => playCue(bank(), BATTLE_SOUNDS.strikeWhistle),
      bombDropped: () => playCue(bank(), BATTLE_SOUNDS.bombAway),
      // 59's fire bomb has no blast to carry its bang: it is said on its own
      // (lib/game/grenade.ts, `blastless`).
      scattered: ({ skill }) => {
        if (skill !== FIRE_BOMB) {
          console.warn(`a blastless burst of skill ${skill} has no sound`)
          return
        }
        playCue(bank(), BATTLE_SOUNDS.fireBombBurst)
      },
      // ——— the airlift ———
      // The pig whistles at the press (0x469554) and squeals as the airship
      // lets it go over the target (0x49B268).
      airlifted: () => playCue(bank(), BATTLE_SOUNDS.airliftWhistle),
      pigDropped: () => playCue(bank(), BATTLE_SOUNDS.airliftSqueal),
      drone: ({ ship, playing, volume, pitch }) => {
        const loop = drones.get(ship)
        if (!playing) {
          loop?.stop()
          drones.delete(ship)
          return
        }
        if (loop !== undefined) loop.tune(volume / 100, pitch / 100)
        else drones.set(ship, bank().loop(DRONE_SOUND, volume / 100, pitch / 100))
      },
      // A turning gun's motor: one looping EN_TANK for its turn and one for
      // its tilt, retuned whenever the ramp moves it (lib/game/gunMotor.ts).
      gunMotor: ({ gun, axis, playing, volume, pitch }) => {
        let axes = motors.get(gun)
        if (axes === undefined) {
          axes = new Map()
          motors.set(gun, axes)
        }
        const loop = axes.get(axis)
        if (!playing) {
          if (loop === undefined) console.warn(`gun ${gun}'s ${axis} motor stopped with no loop sounding`)
          else loop.stop()
          axes.delete(axis)
          return
        }
        if (loop !== undefined) loop.tune(volume / 100, pitch / 100)
        else axes.set(axis, bank().loop(MOTOR_SOUND, volume / 100, pitch / 100))
      },
      // A pig wedged in a wall past 250 frames (lib/game/crush.ts).
      crushed: () => playCue(bank(), BATTLE_SOUNDS.crushed),
      // A building going up (lib/game/wreck.ts), or a vehicle (lib/game/hullWreck.ts).
      wrecked: () => playCue(bank(), BATTLE_SOUNDS.wreck),
      // A blast reaching a vehicle (lib/game/hullDamage.ts).
      clanged: () => playCue(bank(), BATTLE_SOUNDS.hullClang),
      // A turning gun swinging into a pig (lib/game/gunSweep.ts).
      batted: () => playCue(bank(), BATTLE_SOUNDS.batted),
      // The weapon going away with the turn (lib/game/battle.ts, endTurnBeat).
      holstered: () => playCue(bank(), BATTLE_SOUNDS.holster),
      // A round ARRIVING: meat and masonry sound different, thin air is
      // nothing at all, and a round the water put out has already made its
      // noise — `doused`, below (lib/game/bullets.ts carries the verdict).
      // …unless the arm that ended it played its own: a dart on dry ground,
      // `dartGrounded`, below.
      shotLanded: ({ hit, ownSound }) => {
        if (hit === 'air' || hit === 'water' || ownSound) return
        playCue(bank(), hit === 'flesh' ? BATTLE_SOUNDS.hitFlesh : BATTLE_SOUNDS.hitHard)
      },
      // A DART ending on dry ground: the landscape handler's I_BULIT1 at
      // 100/100 (0x43806C..0x4380FC, lib/game/dart.ts).
      dartGrounded: () => playCue(bank(), BATTLE_SOUNDS.dartGround),
      // A PIG hurting: `pig` is only on the event when the body is one — a
      // dummy takes its points in silence.
      // …with the SQUEAL, `0x59 + (rand & 1)` — the exe's one pain noise,
      // played by every damage arm at volume 70 (audio/battle.ts says where
      // all thirteen sites are). Random between the two like the exe's own,
      // which is fine out here: sound is presentation, not the battle.
      // A death adds NOTHING at the blow — the kill's hit still squeals
      // through this same event, and the words come later, with the clip.
      damaged: ({ pig, metal, ownSound }) => {
        // …and a thing of METAL rings instead of squealing: a gun, a
        // machine, a drum (lib/game/breakable.ts, `isMetal`). Play's own
        // reading of I_METAL — "взрыв по танку, пушке и прочему".
        if (pig === undefined) {
          if (metal) playCue(bank(), BATTLE_SOUNDS.metal)
          return
        }
        // …unless the arm that hurt it makes a noise of its own: the gun's bat
        // is P_SQUEA2 at full volume, heard off `batted`.
        if (ownSound === true) return
        playCue(bank(), Math.random() < 0.5 ? BATTLE_SOUNDS.squeal : BATTLE_SOUNDS.squeal2)
      },
      // A corpse GOING OFF: the death dispatcher's arm for its kind plays its
      // own sounds, and the blast it raises none (audio/battle.ts).
      remains: ({ death }) => {
        switch (death) {
          case DeathKind.Land:
            playCue(bank(), BATTLE_SOUNDS.deathLand)
            return
          case DeathKind.Water:
            playCue(bank(), BATTLE_SOUNDS.deathWet)
            playCue(bank(), BATTLE_SOUNDS.deathSplash)
            return
          case DeathKind.Swamp:
            // `rand() & 1` over the squeal pair (0x468AA3) — presentation, so
            // out here like the pain squeal's.
            playCue(bank(), BATTLE_SOUNDS.swampFlame)
            playCue(bank(), Math.random() < 0.5 ? BATTLE_SOUNDS.swampSqueal : BATTLE_SOUNDS.swampSqueal2)
            return
          case DeathKind.Gibbed:
            playCue(bank(), BATTLE_SOUNDS.gibStab)
            playCue(bank(), BATTLE_SOUNDS.gibFart)
            return
        }
      },
      // Something on the map knocked down: in silence — the blow that broke it
      // is what is heard — but for the outhouse, which goes up with a bang and
      // a pig's squeal in it (0x48D8AC, 0x48D8C9; audio/battle.ts).
      broke: ({ bog }) => {
        if (!bog) return
        playCue(bank(), BATTLE_SOUNDS.bogBang)
        playCue(bank(), BATTLE_SOUNDS.bogSqueal)
      },
      // The dying CLIP starting — everything at rest, the body about to go
      // down for good (lib/game/corpses.ts). The wet arm is where the drown
      // sample belongs (0x46f854 plays it exactly here, pitch 90), a poisoned
      // body's is P_SICK (0x46F920); any other SPEAKS instead — the death
      // line, audio/battleSound.ts. Which is audio/pigNoise.ts's to say.
      dying: (death) => {
        const noise = deathNoise(death)
        if (!noise.speaks) playCue(bank(), noise.cue)
      },
      // The CLICK under the foot. It is the only warning there is — a minefield
      // has nothing standing on it — and the bang is four tenths of a second
      // behind it (lib/game/mines.ts).
      mineTripped: () => playCue(bank(), BATTLE_SOUNDS.mine),
      // A laid mine finishing its arming makes the same trigger click — the
      // exe's own L_MINETR off the projectile state machine (lib/game/mines.ts).
      mineArmed: () => playCue(bank(), BATTLE_SOUNDS.mine),
      // Every water contact splashes before the engine looks at the speed at
      // all, and then it is either a skip or a dousing.
      splashed: () => playCue(bank(), BATTLE_SOUNDS.splash),
      skimmed: () => playCue(bank(), BATTLE_SOUNDS.skim),
      doused: () => playCue(bank(), BATTLE_SOUNDS.doused),
      // A grenade bouncing: I_PICKUP at the bounce's own volume
      // (lib/game/lobClick.ts).
      lobBounced: ({ volume }) => playCue(bank(), { ...BATTLE_SOUNDS.lobBounce, volume }),
      // The gas canister's own end: not a blast — the exe's destructor arm
      // plays I_BULIT1 at HALF volume and nothing else (0x432d83). The touch
      // needs no line of its own here: its fifteen rides `damaged` and
      // squeals like any hit. The BIG_GUN's GAS SHELL ends through the shells'
      // shared tail instead, E_1000P at 100/100 (0x434D2D..0x434D69).
      gasPopped: ({ skill }) =>
        playCue(bank(), skill === SKILL.GAS_SHELL ? BATTLE_SOUNDS.shellBlast : BATTLE_SOUNDS.gasPop),

      // ——— the frame ———
      // A hoof landing. WHEN is the clip's own key-frame event
      // (lib/game/footsteps.ts) and WHAT is the tile under it — the material
      // over the exe's own sand layer, both at the same mix (audio/battle.ts).
      stepped: ({ surface, foot, soft }) => {
        playCue(bank(), stepCue(surface, foot, soft))
        playCue(bank(), underlayCue(foot, soft))
      },

      // ——— the map ———
      // The pig cheers: the exe plays 0x5E at its own position the moment the
      // skill is in.
      collected: () => playCue(bank(), BATTLE_SOUNDS.pickup),
      // …and a PROMOTION POINT whoops the very same, through the same wrapper
      // (0x4659DB → 0x475960).
      promotionPoint: () => playCue(bank(), BATTLE_SOUNDS.pickup),
      refused: () => playCue(bank(), BATTLE_SOUNDS.tooMany),
      // …and a health crate sighs instead, which is the heal's own sound and
      // arrives beside the cheer the crate already made.
      healed: () => playCue(bank(), BATTLE_SOUNDS.healed),
      // The healing hands: P_HEAL as they go ON — the act, before any points
      // move, and that one IS the skill-52 arm's — and P_OWW for a press with
      // nothing to lay on, which is the remake's own (audio/battle.ts says
      // which address that came from and why it is not the heal's).
      healBegan: () => playCue(bank(), BATTLE_SOUNDS.healHands),
      healFailed: () => playCue(bank(), BATTLE_SOUNDS.healRefused),
      // The press of 51..53 mutters, at once and whatever the skill then
      // finds — `Pig::Fire`'s own arm for the three (audio/battle.ts).
      muttered: () => playCue(bank(), BATTLE_SOUNDS.pressMutter),
      // …and a pig of the acting pig's own side mutters as it faces it close by,
      // one time in eight (lib/game/flinch.ts).
      flinchMuttered: () => playCue(bank(), BATTLE_SOUNDS.flinchMutter),
      // …and the press of 33 sniffs instead of saying a line (0x4694F4,
      // lib/game/pressVoice.ts).
      sniffed: () => playCue(bank(), BATTLE_SOUNDS.sniff),
      // A pig heaving into a throw grunts: clip 19's event 22 (0x473C0A,
      // lib/game/heave.ts). The grenade itself leaves with no report.
      exerted: () => playCue(bank(), BATTLE_SOUNDS.exert),
      // …and a winded pig pants on its clip's event 25, at the volume and
      // pitch the arm worked out (0x473CE1, lib/game/panting.ts).
      panted: ({ volume, pitch }) => playCue(bank(), { ...BATTLE_SOUNDS.pant, volume, pitch }),
      // …and a pig going through a door snorts first: clip 7's event 16
      // (0x473999, lib/game/doorRows.ts).
      snorted: () => playCue(bank(), BATTLE_SOUNDS.doorSnort),
      // A bush that sneezes is a pig hidden in it (lib/game/idlePick.ts).
      bushSneezed: () => playCue(bank(), BATTLE_SOUNDS.bushSneeze),
      // The pocket picked: the thief sniggers — the exe's own rand%3 over
      // P_LAUGH1-3 at 60 — and a whiff complains with P_OWW, both of the
      // arm's failure exits alike (weapons/espionage.md in the disasm repo).
      stole: () => {
        const laugh = [BATTLE_SOUNDS.laugh1, BATTLE_SOUNDS.laugh2, BATTLE_SOUNDS.laugh3]
        playCue(bank(), laugh[Math.floor(Math.random() * laugh.length)])
      },
      stealFailed: () => playCue(bank(), BATTLE_SOUNDS.tooMany),
      // A carrier's EJECT putting a passenger out: P_BOUNCE, with the arm's
      // two coins of sixteen on the volume and on the pitch (audio/battle.ts).
      pigEjected: () => {
        const coin = (): number => (Math.random() < 0.5 ? 0 : EJECT_COIN)
        const cue = BATTLE_SOUNDS.passengerOut
        playCue(bank(), { ...cue, volume: cue.volume + coin(), pitch: cue.pitch + coin() })
      },
      // …and the tiptoe clip's own keyframe: the innocent whistle, P_WHIST1
      // at phase 640 (lib/game/pickpocket.ts).
      whistled: () => playCue(bank(), BATTLE_SOUNDS.whistle),
      // Key-frame event 43, the disguise's strain and the doorway's: the exe's
      // own coin flip — half the plays are silent, the other half one of the
      // three farts, `rand % 3` (0x474432; audio/battle.ts; the flip is
      // presentation, like the laugh's roll).
      strained: () => {
        if (Math.random() < 0.5) return
        const farts = [BATTLE_SOUNDS.fart1, BATTLE_SOUNDS.fart2, BATTLE_SOUNDS.fart3]
        playCue(bank(), farts[Math.floor(Math.random() * farts.length)])
      },
      // A MAD pig's shriek, when nothing is sounding on its own slot
      // (0x46D371): its last shriek still going is the one thing here that
      // sounds on it, so that is what holds the next back (audio/battle.ts).
      madShriek: ({ pig }) => {
        const now = performance.now()
        const until = shrieking.get(pig)
        if (until !== undefined && now < until) return
        const cue = Math.random() < 0.5 ? BATTLE_SOUNDS.mad1 : BATTLE_SOUNDS.mad2
        playCue(bank(), cue)
        // Held for the sample's own length; a second until the bank says it.
        shrieking.set(pig, now + 1000)
        void bank()
          .seconds(cue.sound)
          .then((seconds) => shrieking.set(pig, now + (seconds * 1000 * 100) / cue.pitch))
      },
      // …and a running one's fart: `rand & 3` picks, the third twice as often
      // (0x46D4A5..0x46D52B).
      madFart: () => {
        const pick = Math.floor(Math.random() * 4)
        playCue(bank(), pick === 0 ? BATTLE_SOUNDS.madFart1 : pick === 1 ? BATTLE_SOUNDS.madFart2 : BATTLE_SOUNDS.madFart3)
      },
      // A blade on a disguise: the knock on wood, and nothing else — no
      // squeal, because no damage rides it (lib/game/strikes.ts).
      struckWood: () => playCue(bank(), BATTLE_SOUNDS.knockWood),
      skillUsed: () => playCue(bank(), BATTLE_SOUNDS.skillUsed),
      // 34's target put down on a pig: the pig squeals (0x497F06).
      targetPlaced: ({ pig }) => {
        if (pig !== null) playCue(bank(), BATTLE_SOUNDS.targetSqueal)
      },
      menuOpened: () => bank().play(BATTLE_SOUNDS.menuOpen.sound),
      menuMoved: () => playCue(bank(), BATTLE_SOUNDS.menuMove),
      // A skill CHOSEN out of it: two clicks on the right-hand speaker
      // (0x493355, 0x49336E)…
      chose: () => {
        playCue(bank(), BATTLE_SOUNDS.choseOpen)
        playCue(bank(), BATTLE_SOUNDS.choseSelect)
      },
      // …and the weapon coming out, on its draw clip's event 45
      // (lib/game/weaponDraw.ts).
      drew: () => playCue(bank(), BATTLE_SOUNDS.unholster),

      // ——— things coming down ———
      // The aeroplane first, then the canopy a beat later.
      crateSent: () => playCue(bank(), BATTLE_SOUNDS.plane),
      crateChuted: () => playCue(bank(), BATTLE_SOUNDS.chute),
      crateLanded: () => playCue(bank(), BATTLE_SOUNDS.land),
      // A pig from off the field: the same aeroplane, BG_PLANE at 70, ahead of
      // its canopy (the arrival 0x467820, 0x4678D6;
      // `parachute/drop-heights.md` § The arrival).
      arrived: () => playCue(bank(), BATTLE_SOUNDS.plane),
      // A pig's canopy: P_CHUTE only when `StartParachuting` was called with 1,
      // the jetpack's let-go (0x435DB8) and the off-field pig's arrival
      // (0x4678DF); the level's opening drop passes 0
      // (0x471755, 0x471777; `anim/moment-sounds.md` § The parachute).
      dropOpened: ({ sounded }) => {
        if (sounded) playCue(bank(), BATTLE_SOUNDS.chute)
      },
      // A canopy's pig down: on dry ground `Pig::Land`'s own pair, I_PICKUP at
      // 40/150 and the whole-body footstep at 60 (0x4719DC, 0x4719E9); in
      // water FT_WATER alone (0x470272). The hanging and the cut play nothing
      // (`anim/moment-sounds.md` § The parachute).
      dropLanded: ({ surface, wet }) => {
        if (wet) {
          playCue(bank(), BATTLE_SOUNDS.chuteSplash)
          return
        }
        playCue(bank(), BATTLE_SOUNDS.land)
        for (const cue of scuffCues(surface, LAND_SCUFF_VOLUME)) playCue(bank(), cue)
      },
      // A flying pig meeting the ground: the thud at its own speed's volume, and
      // on the landscape the whole-body scuff the ground picks (audio/battle.ts).
      thudded: ({ volume, surface }) => {
        playCue(bank(), { ...BATTLE_SOUNDS.thud, volume })
        if (surface === null) return
        for (const cue of scuffCues(surface)) playCue(bank(), cue)
      },
      // …and a PLAIN landing: `Pig::Land`'s I_PICKUP at 40/150, then its footstep
      // at 60 on the tile, whatever the speed (0x470b0c, 0x470b19).
      landed: ({ surface }) => {
        playCue(bank(), BATTLE_SOUNDS.land)
        for (const cue of scuffCues(surface, LAND_SCUFF_VOLUME)) playCue(bank(), cue)
      },
      // …or meeting the water: FT_MUD off a skip, and the squeal pair going in,
      // `rand() & 1` out here like the pain squeal's (lib/game/landing.ts).
      pigSkipped: () => playCue(bank(), BATTLE_SOUNDS.pigSkip),
      pigSettledWet: () =>
        playCue(bank(), Math.random() < 0.5 ? BATTLE_SOUNDS.wetSqueal : BATTLE_SOUNDS.wetSqueal2),
      // …and one that came down past the fall damage's gate (lib/game/falling.ts).
      slammed: () => playCue(bank(), BATTLE_SOUNDS.slammed)
    }),
    silence() {
      for (const loop of drones.values()) loop.stop()
      drones.clear()
      for (const axes of motors.values()) for (const loop of axes.values()) loop.stop()
      motors.clear()
    }
  }
}
