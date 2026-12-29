// WHAT THE PIGS WEAR: the acting pig's clip and the aiming arms over it, the
// stand at the START OF TURN beat, and everybody else's swim or idle.

import { aimPhase, scrubsPose } from '../aim'
import { originY } from '../body'
import { standsWounded } from '../exertion'
import type { Pig } from '../game'
import { isDead } from '../health'
import { pickNow, standAbout } from '../idleCycle'
import type { IdleCycleWorld } from '../idleCycle'
import { isHero } from '../idlePick'
import type { IdleFacts } from '../idlePick'
import { ANIM } from '../locomotion'
import { weaponOf } from '../weapons'
import type { Weapon } from '../weapons'
import { ArmsPose, updateArmsPose } from './armsPose'
import { dressBurst, standsInBurst } from './burst'
import type { BattleCore } from './core'
import { flinchCalm, flinchStand } from './flinch'
import { swims } from './swimmer'

/** One of the exe's `rand()`s, 0..0x7FFF, off the battle's own stream. */
const rollOf =
  (core: BattleCore) =>
  (): number =>
    Math.floor(core.random() * 0x8000)

/**
 * What the idle picker reads off a pig (lib/game/idlePick.ts). Only the
 * acting pig has anything drawn or in hand: everybody else's weapon went away
 * at the end of its turn.
 */
const idleFacts = (core: BattleCore, pig: Pig, acting: Pig): IdleFacts => {
  const holding = pig === acting ? core.state.holding : null
  const weapon = weaponOf(holding)
  return {
    hidden: pig.hidden,
    // The computer's acting pig while its brain has no order in hand — the
    // mull, where the exe's AI has no plan yet (`[ai+0x10C]` clear, 0x4415AD).
    thinking: pig === acting && core.computerTurn() && core.actuator.idle(),
    aiming: holding !== null && weapon.aims,
    flinching: core.flinch.flinching(pig),
    boxed: core.cowerBox.boxed(pig),
    inHand: weapon.model !== 0,
    afflicted: core.afflicted(pig),
    wounded: standsWounded(pig),
    hero: isHero(pig.pigClass),
    cold: core.idleCold
  }
}

/** What the idle cycle needs: the clips, the battle's rolls, and the bush's
 * sneeze announced. */
const cycleOf = (core: BattleCore): IdleCycleWorld => ({
  anim: core.anim,
  clips: core.clips,
  roll: rollOf(core),
  sneezed: (one) =>
    core.emit({
      kind: 'bushSneezed',
      pig: one.id,
      at: { x: one.position.x, y: originY(one.position.y, one.body), z: one.position.z }
    })
})

/**
 * One frame of a pig standing about. One inside a building or a vehicle does
 * not stand: its arm of the update never asks the picker (0x46E112..0x46E428,
 * `objects/inside-update.md`), so nothing is rolled for it, and it keeps the clip
 * it has, held still (lib/game/engine.ts). Nor does one whose burst runs
 * (lib/game/battle/burst.ts).
 */
const idle = (core: BattleCore, pig: Pig, acting: Pig): void => {
  if (core.indoors.holdsBody(pig) || standsInBurst(core, pig)) return
  standAbout(cycleOf(core), pig, idleFacts(core, pig, acting))
}

/** One frame of this pig standing about while the turn is the current pig's —
 * for a beat that dresses one pig of its own (lib/game/battle/sargeBeat.ts). */
export const standIdle = (core: BattleCore, pig: Pig): void => idle(core, pig, core.game.currentPig)

/** One frame of a bystander the acting pig has come near — true when the
 * flinch took it (lib/game/flinch.ts). A pig inside a building or a vehicle
 * is in states 3 and 4, whose arm is not the standing one (0x46E112). */
const flinch = (core: BattleCore, pig: Pig, acting: Pig): boolean => {
  if (core.indoors.holdsBody(pig)) return false
  const pick = (one: Pig): void => pickNow(cycleOf(core), one, idleFacts(core, one, acting))
  return core.flinch.stand(flinchStand(core, pick, rollOf(core)), pig, acting)
}

/** START OF TURN: the pig stands; true while the beat has the frame. */
export const startingBeat = (core: BattleCore, acting: Pig): boolean => {
  const { game, anim } = core
  // "START OF TURN - press any key to continue": the pig stands, and nothing
  // here ends the beat. ENDING it belongs to the input layer, and to one
  // place in it: `starting` is a control SET whose whole rule is that any
  // press ends the turn's beat and is then read again in the set that
  // follows (input/battleInput.ts, which polls ahead of this every frame).
  //
  // It stands about like any pig: the opening's own clip, which the card put
  // on (lib/game/turnReact.ts, `announceTurn`), plays its pass and the idle
  // picker follows it (the standing state, 0x46F3A6..0x46F4C7).
  if (game.starting) {
    idle(core, acting, acting)
    anim.overlay(acting, -1, 0)
    return true
  }
  return false
}

/** Everybody not being driven, dressed for where they are. */
export const dressBystanders = (core: BattleCore, acting: Pig): void => {
  const { anim, tumbles, walkHome, madRun, everyone } = core
  // The acting pig's flinch raiser, which its own update runs every frame
  // (0x46D54B, lib/game/flinch.ts).
  core.flinch.raise(acting, flinchCalm(core))
  for (const pig of everyone()) {
    if (pig === acting) continue
    // A body that has fallen stays fallen: its dying clip was played once
    // and clamped, and standing it back up is exactly what this loop would
    // otherwise do every frame.
    if (isDead(pig)) continue
    // …and neither does a pig IN THE AIR stand. Play: "отбрасывание не
    // запускает анимацию полёта. падение не запускает анимацию подьёма после
    // полёта" — both were this line: `tumble` puts the bounce clip on and then
    // this loop took it straight back off, once a frame, for the whole flight
    // and through the get-up as well (lib/game/tumble.ts).
    if (tumbles.has(pig)) continue
    // …nor one on its way home, which is running (lib/game/walkHome.ts).
    if (walkHome.walking(pig)) continue
    // …nor a MAD one, which twitches and runs on its own (lib/game/madRun.ts).
    if (madRun.running(pig)) continue
    // …and a clip played through once is played through: asking for the stand
    // is what would cancel it (lib/game/anim.ts), one frame in. It is the sneeze
    // of a pig the gas has just taken (0x477b74) and of one hurt with the bit on
    // (lib/game/reaction.ts); nobody here is being driven, and only a driven
    // pig's gait replaces one.
    if (anim.animating(pig)) continue
    // A pig the acting pig has come near turns to it and mutters or cowers:
    // the flinch is the standing arm's first branch, ahead of the ground
    // under it (0x46EE8C before 0x46F268, `anim/standing-arm.md`).
    if (flinch(core, pig, acting)) {
      anim.overlay(pig, -1, 0)
      continue
    }
    // A bystander IN THE WATER swims instead of standing on it: a blast
    // threw it there this turn, and this loop used to stamp the stand back
    // on every frame until the end-of-turn beat (play: "он сначала стоит
    // долю секунды - затем плывёт"). Anybody else stands about, and the idle
    // picker says in what (lib/game/idleCycle.ts).
    if (swims(core, pig)) anim.setClip(pig, ANIM.SWIM)
    else idle(core, pig, acting)
    // Only the pig being driven holds its weapon up; the rest stand.
    anim.overlay(pig, -1, 0)
  }
}

/**
 * END OF GAME: every pig on its feet stands about, the winners in the clip they
 * celebrate in (lib/game/battle/celebration.ts), which counts as an idle one and
 * whose count never runs out (0x471FC0, 0x46F475..0x46F4B5).
 *
 * **A winner beside the acting pig stops celebrating**: the acting pig's update
 * raises the flinch in every mode under 0xB, mode 2 among them (0x471DD7), and
 * the standing arm takes it before the stand (0x46EE8C). Its own side's pig
 * turns to it, plays the mutter's clip once and stands about from then on
 * (0x46F083..0x46F11E); whom it leaves alone is lib/game/flinch.ts's and
 * lib/game/battle/flinch.ts's. An acting pig that is gone runs no
 * update past its state (0x46CBF9), and raises nothing.
 */
export const dressEnding = (core: BattleCore, acting: Pig): void => {
  const { anim, tumbles, game, state } = core
  if (!acting.gone) core.flinch.raise(acting, true)
  for (const pig of core.everyone()) {
    if (isDead(pig) || core.indoors.inside(pig) !== null) continue
    // In the air the flight has the clip, and a landing's plays out.
    if (tumbles.has(pig) || anim.animating(pig)) continue
    if (pig === game.currentPig && state.loco.airborne !== null) continue
    if (!flinch(core, pig, acting)) idle(core, pig, acting)
  }
}

/** The acting pig's clip, and the weapon's aiming clip over it. */
export const dressActing = (core: BattleCore, acting: Pig, weapon: Weapon): void => {
  const { anim, swings, state } = core
  // A committed clip — the jump's crouch, a landing's get-up — is started
  // once and left to play out; anything else is simply worn. Getting a weapon
  // out is a commitment of the same kind, and holds the pig until it is done.
  if (state.readying > 0) {
    // The getting-it-out clip has the pig to itself.
  } else if (swings.swinging()) {
    // …and so does the swing. `Pig::Attack` puts its clip on the PRIMARY
    // channel and clears the weapon one (0x46971a).
  } else if (dressBurst(core, acting)) {
    // Its own burst turns it, and that has the clip, over a landing's get-up too
    // (lib/game/battle/burst.ts).
  } else if (state.loco.commit) {
    // Over whatever else was playing, a committed clip included: a jump asked for
    // while the pig still gets up from the last one crouches all the same, since
    // its launch puts clip 8 on there and then (0x46C239..0x46C254).
    if (!anim.animating(acting) || anim.wornBy(acting).index !== state.loco.clip) {
      anim.playOnce(acting, state.loco.clip)
    }
  } else if (anim.animating(acting) && state.loco.clip === ANIM.IDLE) {
    // **A ONCE-CLIP PLAYS OUT — while the pig is STANDING.** Play, of the charge
    // going down: "ТНТ ставится на землю — с анимацией", and there was none:
    // `setClip` below replaces a committed clip the very next frame, so every
    // weapon's attack clip was being wiped one frame after `playOnce` started it.
    // The swing was the only survivor, because `swings.swinging()` holds it a
    // branch earlier — which is why nothing had noticed.
    //
    // And the STANDING half is the exe's own rule rather than a hedge: the
    // run-cycle picker (0x46c476..0x46c52e) asks for a gait whenever the pig has
    // a step to take, and that request starts the clip over — so a pig that lands
    // on the run does not get up, and a pig left alone does
    // (`animations/notes.md`). A driven pig's gait wins; nothing else does.
  } else if (state.loco.clip === ANIM.IDLE || state.loco.clip === ANIM.WOUNDED) {
    // Its legs say it STANDS — no walk, no turn, no swim — and a pig standing
    // about wears what the idle picker gives it, the hurt stand included
    // (lib/game/idleCycle.ts). SKIP TURN in hand is no exception: its record
    // puts no model in the hand and does not aim (0x4D8750 +0x0C, +0x15), so
    // the picker gives what it gives an empty-handed pig, and the skill's own
    // arm of `Pig::Attack` plays nothing — it puts the weapon away and returns
    // (`weapons/melee.md`, 0x469610).
    idle(core, acting, acting)
  } else {
    anim.setClip(acting, state.loco.clip)
    // …at the rate its legs say: the Scramble goes by the distance walked.
    anim.pace(acting, state.loco.clipRate)
  }

  dressArms(core, acting, weapon)
}

/**
 * And over the top of it, the arms: the weapon's aiming clip held at the frame its
 * angle points at. A SECOND channel, not a replacement. The splash clears it, so a
 * swimmer's arms swim with the weapon in them, and what puts it back is
 * lib/game/battle/armsPose.ts's.
 *
 * Asked by the beats nobody drives too, with the turn kept or the blow still
 * playing: the pig's update runs in every mode (0x4A8982), and a pig thrown in one
 * of them goes into the water, or gets up, with the weapon in its hand.
 */
export const dressArms = (core: BattleCore, acting: Pig, weapon: Weapon): void => {
  const { anim, swings, sights, state } = core
  updateArmsPose(core)
  const holdingUp =
    state.readying === 0 &&
    !swings.swinging() &&
    state.loco.airborne === null &&
    state.armsPose === ArmsPose.Up &&
    scrubsPose(state.holding)
  anim.overlay(acting, holdingUp ? weapon.aimClip : -1, aimPhase(sights.angle()))
}
