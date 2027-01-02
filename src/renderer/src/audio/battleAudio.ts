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
import type { BattleEvent, Emit, Struck } from '../../../lib/game/events'
import type { Point } from '../../../lib/game/pose'
import { meleeOf } from '../../../lib/game/melee'
import { isGun } from '../../../lib/game/projectile'
import { HEAL_EFFECT_ID, JETPACK_EFFECT_ID, SUICIDE_EFFECT_ID } from '../../../lib/game/blast'
import { lobOf, AIRSHIP_BOMB, FIRE_BOMB } from '../../../lib/game/grenade'
import { SKILL } from '../../../lib/game/skills'
import { MenuShut } from '../../../lib/game/menuGate'
import { DeathKind } from '../../../lib/game/corpses'
import type { MotorAxis } from '../../../lib/game/gunMotor'
import type { Building } from '../../../lib/game/indoors'
import { ThingKind } from '../contracts/sound'
import {
  BARREL_SOUND,
  BATTLE_SOUNDS,
  BURST_SOUND,
  DRONE,
  MOTOR,
  LAND_SCUFF_VOLUME,
  playCue,
  scuffCues,
  stepCue,
  underlayCue
} from './battle'
import type { Cue } from './battle'
import { ofPig } from './ears'
import type { Ears, From, Sounding } from './ears'
import { clipNoiseCue } from './clipNoiseSounds'
import { deathNoise } from './pigNoise'

/** What a pain squeal goes by: where, whose, and the arm that struck. */
type Squealing = Omit<Extract<BattleEvent, { kind: 'squealed' }>, 'kind'>

export interface BattleAudio {
  /** Subscribe this to the battle's bus. */
  listen: Emit
  /**
   * The GAS canisters streaming now, by id (`lib/game/gas.ts`) — the exe hangs
   * `BG_GAS` on the projectile from frame 15 on, round and round and riding it
   * (0x4365E8..0x4365EC), so it is a poll: one starts with the first frame a
   * canister is on the list, and stops with the first it is not.
   */
  gasHissing(canisters: readonly number[]): void
}

/** What a coin adds to EJECT's volume and to its pitch, when it adds anything:
 * 16, or nothing, each coin of its own (0x46A48A, 0x46A49A). */
export const EJECT_COIN = 0x10

export function createBattleAudio(ears: Ears): BattleAudio {
  const play = (cue: Cue, from: From): Sounding => playCue(ears, cue, from)
  /** Every canister's hiss, by canister. */
  const hisses = new Map<number, Sounding>()
  /** Every strike airship's drone sounding, by airship. */
  const drones = new Map<number, Sounding>()
  /** Every mount's motor sounding — a gun's two, a hull's engine and turret —
   * by mount and then by which. */
  const motors = new Map<Building['id'], Map<MotorAxis, Sounding>>()
  /** One of them started, retuned, stopped, or (`restart`) stopped and started
   * again from the sample's beginning: `MOTOR` riding the mount. */
  const motor = (
    owner: Building['id'],
    axis: MotorAxis,
    level: { playing: boolean; volume: number; pitch: number; restart: boolean }
  ): void => {
    let axes = motors.get(owner)
    if (axes === undefined) {
      axes = new Map()
      motors.set(owner, axes)
    }
    const loop = axes.get(axis)
    if (!level.playing || level.restart) {
      if (loop === undefined) console.warn(`mount ${owner}'s ${axis} motor stopped with no loop sounding`)
      else loop.stop()
      axes.delete(axis)
      if (!level.playing) return
    }
    const sounding = axes.get(axis)
    if (sounding !== undefined) sounding.tune(level.volume, level.pitch)
    else axes.set(axis, play({ ...MOTOR, volume: level.volume, pitch: level.pitch }, { kind: ThingKind.Mount, id: owner }))
  }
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

  /** One of a squeal pair, `rand() & 1`. */
  const oneOf = (first: Cue, second: Cue): Cue => (Math.random() < 0.5 ? first : second)

  /** The pain squeal of the arm that struck (audio/battle.ts). It goes with the
   * pig, thrown as it may be — but for a ROUND's, which stays where the pig was hit
   * (0x478885; every other arm's passes the pig, 0x477D87, 0x476097 and the rest). */
  const squealOf = ({ at, pig, round, blade, droplet }: Squealing): void => {
    if (round) play(oneOf(BATTLE_SOUNDS.roundSqueal, BATTLE_SOUNDS.roundSqueal2), at)
    else if (blade) play(oneOf(BATTLE_SOUNDS.bladeSqueal, BATTLE_SOUNDS.bladeSqueal2), ofPig(pig))
    else if (droplet) play(oneOf(BATTLE_SOUNDS.dropletSqueal, BATTLE_SOUNDS.dropletSqueal2), ofPig(pig))
    else play(oneOf(BATTLE_SOUNDS.squeal, BATTLE_SOUNDS.squeal2), ofPig(pig))
  }

  return {
    gasHissing(canisters) {
      for (const [id, hiss] of hisses) {
        if (canisters.includes(id)) continue
        hiss.stop()
        hisses.delete(id)
      }
      for (const id of canisters) {
        if (!hisses.has(id)) hisses.set(id, play(BATTLE_SOUNDS.gasHiss, { kind: ThingKind.Lob, id }))
      }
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
        if (barrel) play(BATTLE_SOUNDS[barrel], ears.acting())
      },
      // A burst's own noise, on its frames (lib/game/bullets.ts).
      burstNoise: ({ skill }) => {
        const noise = BURST_SOUND[skill]
        if (noise === undefined) {
          console.warn(`a burst of skill ${skill} made a noise that has no sound`)
          return
        }
        play(BATTLE_SOUNDS[noise], ears.acting())
      },
      whoosh: () => play(BATTLE_SOUNDS.whoosh, ears.acting()),
      struck: ({ skill, at }) => {
        const weapon = meleeOf(skill)
        if (weapon) play(BATTLE_SOUNDS[weapon.impact], at)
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
      blasted: ({ at, effect, quiet }) => {
        if (quiet === true) return
        if (effect === HEAL_EFFECT_ID) return
        if (effect === shockEffect) play(BATTLE_SOUNDS.shockBounce, at)
        play(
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
                    : BATTLE_SOUNDS.blast,
          at
        )
      },
      // A crate or a drum going up, its blast `quiet` (lib/game/crateBlast.ts).
      crateBurst: ({ at, drum }) => {
        if (!drum) {
          play(BATTLE_SOUNDS.crateBlast, at)
          return
        }
        play(BATTLE_SOUNDS.drumBlast, at)
        play(BATTLE_SOUNDS.drumGas, at)
      },
      drumSparked: ({ at, pitch }) => play({ ...BATTLE_SOUNDS.drumSpark, pitch }, at),
      // ——— the air strike ———
      // The pig whistles for it (0x469BC9), each bomb goes with a mortar's
      // report (0x49B6BD), and the airship drones as it flies — one looping
      // EN_BIP an airship, retuned whenever the flight moves it
      // (lib/game/airship.ts).
      strikeCalled: ({ pig }) => play(BATTLE_SOUNDS.strikeWhistle, ofPig(pig)),
      dropWhistled: ({ pig }) => play(BATTLE_SOUNDS.dropWhistle, ofPig(pig)),
      bombDropped: ({ at }) => play(BATTLE_SOUNDS.bombAway, at),
      // 59's fire bomb has no blast to carry its bang: it is said on its own
      // (lib/game/grenade.ts, `blastless`).
      scattered: ({ at, skill }) => {
        if (skill !== FIRE_BOMB) {
          console.warn(`a blastless burst of skill ${skill} has no sound`)
          return
        }
        play(BATTLE_SOUNDS.fireBombBurst, at)
      },
      // ——— the airlift ———
      // The pig whistles at the press (0x469554) and squeals as the airship
      // lets it go over the target (0x49B268).
      airlifted: ({ pig }) => play(BATTLE_SOUNDS.airliftWhistle, ofPig(pig)),
      pigDropped: ({ at }) => play(BATTLE_SOUNDS.airliftSqueal, at),
      drone: ({ ship, playing, volume, pitch }) => {
        const loop = drones.get(ship)
        if (!playing) {
          loop?.stop()
          drones.delete(ship)
          return
        }
        if (loop !== undefined) loop.tune(volume, pitch)
        else drones.set(ship, play({ ...DRONE, volume, pitch }, { kind: ThingKind.Airship, id: ship }))
      },
      // A turning gun's motor: one looping EN_TANK for its turn and one for
      // its tilt, retuned whenever the ramp moves it (lib/game/gunMotor.ts).
      gunMotor: ({ gun, axis, playing, volume, pitch }) => motor(gun, axis, { playing, volume, pitch, restart: false }),
      // A driven vehicle's engine, and a TANK's or AM_TANK's turret motor: the
      // same loop on the hull, started again at the water's edge
      // (lib/game/hullEngine.ts)…
      hullEngine: ({ hull, axis, playing, volume, pitch, restart }) => motor(hull, axis, { playing, volume, pitch, restart }),
      // …and that crossing's splash, I_SPLASH at 60 (0x49DC6D).
      hullSplashed: ({ at }) => play(BATTLE_SOUNDS.hullSplash, at),
      // A pig wedged in a wall past 250 frames (lib/game/crush.ts).
      crushed: ({ at }) => play(BATTLE_SOUNDS.crushed, at),
      // A building going up (lib/game/wreck.ts), or a vehicle (lib/game/hullWreck.ts).
      wrecked: ({ at }) => play(BATTLE_SOUNDS.wreck, at),
      // …and the ambient airship, whose wreck arm is the same (0x49AC56,
      // lib/game/ambientWreck.ts).
      ambientWrecked: ({ at }) => play(BATTLE_SOUNDS.wreck, at),
      // A blast reaching a vehicle (lib/game/hullDamage.ts).
      clanged: ({ at }) => play(BATTLE_SOUNDS.hullClang, at),
      // A turning gun swinging into a pig (lib/game/gunSweep.ts).
      batted: ({ at }) => play(BATTLE_SOUNDS.batted, at),
      // …and a pig sent off what it was pressed into: the same squeal
      // (lib/game/battle/dropAndShove.ts).
      pressedOut: ({ at }) => play(BATTLE_SOUNDS.pressedOut, at),
      // The weapon going away, on ACTION or with the turn (lib/game/battle/mayAct.ts,
      // `stowsAloud`).
      holstered: ({ pig }) => play(BATTLE_SOUNDS.holster, ofPig(pig)),
      // A round ARRIVING: meat and masonry sound different, thin air is
      // nothing at all, and a round the water put out has already made its
      // noise — `doused`, below (lib/game/bullets.ts carries the verdict).
      // …unless the arm that ended it played its own: a dart on dry ground,
      // `dartGrounded`, or a flame, `flameOut`, below.
      // What it went into as it ended in the ground or the water is heard after them
      // (`body`).
      shotLanded: ({ at, hit, ownSound, body }) => {
        const strike = (on: Struck): void => void play(on === 'flesh' ? BATTLE_SOUNDS.hitFlesh : BATTLE_SOUNDS.hitHard, at)
        if (hit !== 'air' && hit !== 'water' && !ownSound) strike(hit)
        if (body !== undefined) strike(body)
      },
      // A DART ending on dry ground: the landscape handler's I_BULIT1 at
      // 100/100 (0x43806C..0x4380FC, lib/game/dart.ts).
      dartGrounded: ({ at }) => play(BATTLE_SOUNDS.dartGround, at),
      // A FLAME going out, at its life or on what it met: its destructor's
      // FT_GRASS at 100/100 (0x434E1E, lib/game/bullets.ts).
      flameOut: ({ at }) => play(BATTLE_SOUNDS.flameOut, at),
      // A PIG hurting: `pig` is only on the event when the body is one — a
      // dummy takes its points in silence.
      // …with the SQUEAL, `0x59 + (rand & 1)` — the exe's one pain noise, at the
      // volume and the pitch of the arm that struck (audio/battle.ts). Random
      // between the two like the exe's own, which is fine out here: sound is
      // presentation, not the battle.
      // A death adds NOTHING at the blow — the kill's hit still squeals
      // through this same event, and the words come later, with the clip.
      damaged: ({ at, pig, metal, round, blade, droplet, ownSound }) => {
        // …and a thing of METAL rings instead of squealing: a gun, a
        // machine, a drum (lib/game/breakable.ts, `isMetal`). Play's own
        // reading of I_METAL — "взрыв по танку, пушке и прочему".
        if (pig === undefined) {
          if (metal) play(BATTLE_SOUNDS.metal, at)
          return
        }
        // …unless the arm that hurt it makes a noise of its own: the gun's bat
        // is P_SQUEA2 at full volume, heard off `batted`.
        if (ownSound === true) return
        squealOf({ at, pig, round, blade, droplet })
      },
      // …and a dead pig struck squeals the same, though it takes nothing.
      squealed: squealOf,
      // A corpse GOING OFF: the death dispatcher's arm for its kind plays its
      // own sounds, and the blast it raises none (audio/battle.ts).
      remains: ({ pig, at, death }) => {
        switch (death) {
          case DeathKind.Land:
            play(BATTLE_SOUNDS.deathLand, at)
            return
          case DeathKind.Water:
            play(BATTLE_SOUNDS.deathWet, at)
            play(BATTLE_SOUNDS.deathSplash, at)
            return
          case DeathKind.Swamp:
            // `rand() & 1` over the squeal pair (0x468AA3) — presentation, so
            // out here like the pain squeal's.
            play(BATTLE_SOUNDS.swampFlame, at)
            play(Math.random() < 0.5 ? BATTLE_SOUNDS.swampSqueal : BATTLE_SOUNDS.swampSqueal2, ofPig(pig))
            return
          case DeathKind.Gibbed:
            play(BATTLE_SOUNDS.gibStab, at)
            play(BATTLE_SOUNDS.gibFart, at)
            return
        }
      },
      // Something on the map knocked down: in silence — the blow that broke it
      // is what is heard — but for the outhouse, which goes up with a bang and
      // a pig's squeal in it (0x48D8AC, 0x48D8C9; audio/battle.ts).
      broke: ({ at, bog }) => {
        if (!bog) return
        play(BATTLE_SOUNDS.bogBang, at)
        play(BATTLE_SOUNDS.bogSqueal, at)
      },
      // The dying CLIP starting — everything at rest, the body about to go
      // down for good (lib/game/corpses.ts). The wet arm is where the drown
      // sample belongs (0x46f854 plays it exactly here, pitch 90), a poisoned
      // body's is P_SICK (0x46F920); any other SPEAKS instead — the death
      // line, audio/battleSound.ts. Which is audio/pigNoise.ts's to say.
      dying: (death) => {
        const noise = deathNoise(death)
        if (!noise.speaks) play(noise.cue, ofPig(death.pig))
      },
      // The CLICK under the foot. It is the only warning there is — a minefield
      // has nothing standing on it — and the bang is four tenths of a second
      // behind it (lib/game/mines.ts).
      mineTripped: ({ at }) => play(BATTLE_SOUNDS.mine, at),
      // A laid mine finishing its arming makes the same trigger click — the
      // exe's own L_MINETR off the projectile state machine (lib/game/mines.ts).
      mineArmed: ({ at }) => play(BATTLE_SOUNDS.mine, at),
      // …and so does the laying of it, at the pig that lays it (0x47B2F6).
      mineLaid: ({ at }) => play(BATTLE_SOUNDS.mineLaid, at),
      // Every water contact splashes before the engine looks at the speed at
      // all, and then it is either a skip or a dousing.
      splashed: ({ at }) => play(BATTLE_SOUNDS.splash, at),
      skimmed: ({ at }) => play(BATTLE_SOUNDS.skim, at),
      doused: ({ at }) => play(BATTLE_SOUNDS.doused, at),
      // A downed airship's crate coming down in water, at the pitch its landing
      // drew off the battle's stream (0x46646E, lib/game/wokenCrates.ts).
      crateSplashed: ({ at, pitch }) => play({ ...BATTLE_SOUNDS.crateSplash, pitch }, at),
      pieceThudded: ({ at, rustles, volume, pitch }) =>
        play({ ...(rustles ? BATTLE_SOUNDS.pieceRustle : BATTLE_SOUNDS.pieceThud), volume, pitch }, at),
      fishLanded: ({ at }) => play(BATTLE_SOUNDS.fishLanded, at),
      // A grenade bouncing: I_PICKUP at the bounce's own volume
      // (lib/game/lobClick.ts).
      lobBounced: ({ at, volume }) => play({ ...BATTLE_SOUNDS.lobBounce, volume }, at),
      // The gas canister's own end: not a blast — the exe's destructor arm
      // plays I_BULIT1 at HALF volume and nothing else (0x432d83). The touch
      // needs no line of its own here: its fifteen rides `damaged` and
      // squeals like any hit. The BIG_GUN's GAS SHELL ends through the shells'
      // shared tail instead, E_1000P at 100/100 (0x434D2D..0x434D69).
      gasPopped: ({ at, skill }) =>
        play(skill === SKILL.GAS_SHELL ? BATTLE_SOUNDS.shellBlast : BATTLE_SOUNDS.gasPop, at),

      // ——— the frame ———
      // A hoof landing. WHEN is the clip's own key-frame event
      // (lib/game/footsteps.ts) and WHAT is the tile under it — the material
      // over the exe's own sand layer, both at one pitch and each with its own
      // roll off the one volume (0x4753AA, 0x4753E6; audio/battle.ts), but for
      // the bare step of ids 11 and 12, the ground alone (0x4753C5).
      stepped: ({ at, surface, foot, soft, bare }) => {
        play(stepCue(surface, foot, soft), at)
        if (!bare) play(underlayCue(foot, soft), at)
      },

      // ——— the map ———
      // The pig cheers: the exe plays 0x5E at its own position the moment the
      // skill is in.
      collected: ({ pig }) => play(BATTLE_SOUNDS.pickup, ofPig(pig)),
      // …and a PROMOTION POINT whoops the very same, through the same wrapper
      // (0x4659DB → 0x475960).
      promotionPoint: ({ pig }) => play(BATTLE_SOUNDS.pickup, ofPig(pig)),
      refused: ({ pig }) => play(BATTLE_SOUNDS.tooMany, ofPig(pig)),
      // …and a health crate sighs instead, which is the heal's own sound and
      // arrives beside the cheer the crate already made.
      healed: ({ at }) => play(BATTLE_SOUNDS.healed, at),
      // The healing hands: P_HEAL as they go ON — the act, before any points
      // move — and P_OWW when they land on nothing to heal; both are the
      // skill-52 arm's (audio/battle.ts).
      healBegan: ({ at }) => play(BATTLE_SOUNDS.healHands, at),
      healFailed: ({ at }) => play(BATTLE_SOUNDS.healRefused, at),
      // The press of 51..53 mutters, at once and whatever the skill then
      // finds — `Pig::Fire`'s own arm for the three (audio/battle.ts).
      muttered: ({ at }) => play(BATTLE_SOUNDS.pressMutter, at),
      // …and a pig of the acting pig's own side mutters as it faces it close by,
      // one time in eight (lib/game/flinch.ts).
      flinchMuttered: ({ pig }) => play(BATTLE_SOUNDS.flinchMutter, ofPig(pig)),
      // …and the press of 33 sniffs instead of saying a line (0x4694F4,
      // lib/game/pressVoice.ts).
      sniffed: ({ at }) => play(BATTLE_SOUNDS.sniff, at),
      // A pig heaving grunts, at a throw, a jump and more: clip event 22, the mix
      // rolled by the arm (0x473C0A, lib/game/heave.ts). A thrown grenade itself
      // leaves with no report.
      exerted: ({ at, volume, pitch }) => play({ ...BATTLE_SOUNDS.exert, volume, pitch }, at),
      // …and a winded pig pants on its clip's event 25, at the volume and
      // pitch the arm worked out (0x473CE1, lib/game/panting.ts).
      panted: ({ at, volume, pitch }) => play({ ...BATTLE_SOUNDS.pant, volume, pitch }, at),
      // …and every clip's own noises, events 16 and 20..66, the mix rolled by the arm
      // (lib/game/clipNoises.ts, audio/clipNoiseSounds.ts).
      clipNoise: ({ noise, volume, pitch, at }) => play(clipNoiseCue(noise, volume, pitch), at),
      // A bush that sneezes is a pig hidden in it (lib/game/idlePick.ts).
      bushSneezed: ({ at }) => play(BATTLE_SOUNDS.bushSneeze, at),
      // The pocket picked: the thief sniggers — the exe's own rand%3 over
      // P_LAUGH1-3 at 60 — and a whiff complains with P_OWW, both of the
      // arm's failure exits alike (weapons/espionage.md in the disasm repo).
      stole: ({ thief }) => {
        const laugh = [BATTLE_SOUNDS.laugh1, BATTLE_SOUNDS.laugh2, BATTLE_SOUNDS.laugh3]
        play(laugh[Math.floor(Math.random() * laugh.length)], ofPig(thief))
      },
      stealFailed: ({ at }) => play(BATTLE_SOUNDS.tooMany, at),
      // A carrier's EJECT putting a passenger out: P_BOUNCE, with the arm's
      // two coins of sixteen on the volume and on the pitch (audio/battle.ts).
      pigEjected: ({ pig }) => {
        const coin = (): number => (Math.random() < 0.5 ? 0 : EJECT_COIN)
        const cue = BATTLE_SOUNDS.passengerOut
        play({ ...cue, volume: cue.volume + coin(), pitch: cue.pitch + coin() }, ofPig(pig))
      },
      // …and the tiptoe clip's own keyframe: the innocent whistle, P_WHIST1
      // at phase 640 (lib/game/pickpocket.ts).
      whistled: ({ pig }) => play(BATTLE_SOUNDS.whistle, ofPig(pig)),
      // Key-frame event 43, the disguise's strain and the doorway's, once its
      // coin has come up (lib/game/fart.ts): one of the three farts, `rand % 3`
      // (0x474480; audio/battle.ts).
      strained: ({ pig }) => {
        const farts = [BATTLE_SOUNDS.fart1, BATTLE_SOUNDS.fart2, BATTLE_SOUNDS.fart3]
        play(farts[Math.floor(Math.random() * farts.length)], ofPig(pig))
      },
      // A MAD pig's shriek, when nothing is sounding on its own slot
      // (0x46D371): the sound that rides it is what holds the next back.
      madShriek: ({ pig }) => {
        if (ears.ridden(ofPig(pig))) return
        play(Math.random() < 0.5 ? BATTLE_SOUNDS.mad1 : BATTLE_SOUNDS.mad2, ofPig(pig))
      },
      // …and a running one's fart: `rand & 3` picks, the third twice as often
      // (0x46D4A5..0x46D52B).
      madFart: ({ at }) => {
        const pick = Math.floor(Math.random() * 4)
        play(pick === 0 ? BATTLE_SOUNDS.madFart1 : pick === 1 ? BATTLE_SOUNDS.madFart2 : BATTLE_SOUNDS.madFart3, at)
      },
      // A blade on a disguise: the knock on wood, and the pig under it squeals,
      // low (0x4760F1..0x47612F), though no damage rides it (lib/game/strikes.ts).
      struckWood: ({ at, pig }) => {
        play(BATTLE_SOUNDS.knockWood, at)
        play(oneOf(BATTLE_SOUNDS.knockSqueal, BATTLE_SOUNDS.knockSqueal2), ofPig(pig))
      },
      // 34's target put down on a pig: the pig squeals (0x497F06).
      targetPlaced: ({ pig }) => {
        if (pig !== null) play(BATTLE_SOUNDS.targetSqueal, ofPig(pig))
      },
      menuOpened: () => play(BATTLE_SOUNDS.menuOpen, null),
      menuMoved: () => play(BATTLE_SOUNDS.menuMove, null),
      menuCancelled: () => play(BATTLE_SOUNDS.menuCancel, null),
      menuShut: ({ by }) =>
        play(by === MenuShut.Gate ? BATTLE_SOUNDS.menuShut : BATTLE_SOUNDS.menuShutTurnEnd, null),
      // A skill CHOSEN out of it: two clicks on the right-hand speaker
      // (0x493355, 0x49336E)…
      chose: () => {
        play(BATTLE_SOUNDS.choseOpen, null)
        play(BATTLE_SOUNDS.choseSelect, null)
      },
      // …and the weapon coming out, on its draw clip's event 45
      // (lib/game/weaponDraw.ts).
      drew: ({ pig }) => play(BATTLE_SOUNDS.unholster, ofPig(pig)),

      // ——— things coming down ———
      // The aeroplane; a crate's canopy opens and hangs in silence (0x466010).
      crateSent: () => play(BATTLE_SOUNDS.plane, null),
      // …and its first touch, the ground's or another body's, at its point.
      crateThud: ({ at }) => play(BATTLE_SOUNDS.crateThud, at),
      // …and the ring of a drum tossed by it (lib/game/drumToss.ts).
      drumTossed: ({ at }) => play(BATTLE_SOUNDS.drumToss, at),
      // A pig from off the field: the same aeroplane, BG_PLANE at 70, ahead of
      // its canopy (the arrival 0x467820, 0x4678D6;
      // `parachute/drop-heights.md` § The arrival).
      arrived: () => play(BATTLE_SOUNDS.plane, null),
      // A pig's canopy: P_CHUTE only when `StartParachuting` was called with 1,
      // the jetpack's let-go (0x435DB8) and the off-field pig's arrival
      // (0x4678DF); the level's opening drop passes 0
      // (0x471755, 0x471777; `anim/moment-sounds.md` § The parachute).
      dropOpened: ({ pig, sounded }) => {
        if (sounded) play(BATTLE_SOUNDS.chute, ofPig(pig))
      },
      // A canopy's pig down: on dry ground `Pig::Land`'s own pair, I_PICKUP at
      // 40/150 and the whole-body footstep at 60 (0x4719DC, 0x4719E9); in
      // water FT_WATER alone (0x470272). The hanging and the cut play nothing
      // (`anim/moment-sounds.md` § The parachute).
      dropLanded: ({ pig, surface, wet }) => {
        if (wet) {
          play(BATTLE_SOUNDS.chuteSplash, ofPig(pig))
          return
        }
        play(BATTLE_SOUNDS.land, ofPig(pig))
        for (const cue of scuffCues(surface, LAND_SCUFF_VOLUME)) play(cue, ofPig(pig))
      },
      // A flying pig meeting the ground: the thud at its own speed's volume, and
      // on the landscape the whole-body scuff the ground picks (audio/battle.ts).
      thudded: ({ at, volume, surface }) => {
        play({ ...BATTLE_SOUNDS.thud, volume }, at)
        if (surface === null) return
        for (const cue of scuffCues(surface)) play(cue, at)
      },
      // …and a PLAIN landing: `Pig::Land`'s I_PICKUP at 40/150, then its footstep
      // at 60 on the tile, whatever the speed (0x470b0c, 0x470b19).
      landed: ({ pig, at, surface }) => {
        play(BATTLE_SOUNDS.land, ofPig(pig))
        for (const cue of scuffCues(surface, LAND_SCUFF_VOLUME)) play(cue, at)
      },
      // …or meeting the water: FT_MUD off a skip, and the squeal pair going in,
      // `rand() & 1` out here like the pain squeal's (lib/game/landing.ts).
      pigSkipped: ({ at }) => play(BATTLE_SOUNDS.pigSkip, at),
      pigSettledWet: ({ pig }) =>
        play(Math.random() < 0.5 ? BATTLE_SOUNDS.wetSqueal : BATTLE_SOUNDS.wetSqueal2, ofPig(pig)),
      // …and one that came down past the fall damage's gate (lib/game/falling.ts).
      slammed: ({ pig }) => play(BATTLE_SOUNDS.slammed, ofPig(pig))
    })
  }
}
