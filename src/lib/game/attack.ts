// The fire button, and everything one press sets going.
//
// One state again: whether the button went down, whether it is still down, the
// power gauge filling under it, what the gauge read when it came up, and the
// ten-frame fuse between the press and the thing leaving the hand. The battle's
// frame used to carry all five and the branching between them.
//
// WHICH weapon answers is `Pig::Fire`'s own switch (0x469415 against 0x46946d)
// and the arms are decoded in `weapons/fire.md`: a blade swings (with a battle
// cry, `weapons/melee.md`), a gun starts a sequence, a lobbed weapon charges
// instead of going off, and a live grenade answers the button before any of
// them.

import { GAUGE_FULL, LAID_CHARGE, beginGauge, chargeGauge, gaugeFraction, leavesWith } from './gauge'
import type { Gauge } from './gauge'
import { advanceFiring, advanceWind, beginFiring, windUp } from './shot'
import type { Firing } from './shot'
import { isGun } from './projectile'
import { PLANT_PHASE, THROW_PHASE, isLobbed, isPlanted } from './grenade'
import { firesFromMenu } from './menuFired'
import { VEHICLE_BLOW, weaponOf } from './weapons'
import { PHASE_UNITS } from './melee'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import { layerFires, weaponLayer } from './controls'
import { SKILL } from './skills'
import { amountOf, spend } from './inventory'
import type { Slot } from './inventory'
import { spendMagazine } from './magazine'
import type { Pig } from './game'
import type { Bullets } from './bullets'
import type { Lobs } from './lobs'
import { isMine } from './mines'
import type { Strikes } from './strikes'
import type { Heals } from './healing'
import type { Sights } from './sights'
import type { Mounted } from './barrel'
import { isEmplaced } from './barrel'
import type { Anim } from './anim'
import type { Jetpack } from './jetpack'
import type { Guided } from './guided'
import { HOMING_SKILL, STRIKES, TargetPress } from './targeting'

/** What answering the button came to. */
export type Answered =
  /** Nothing, or something that carries on inside this state. */
  | 'none'
  /** The gauge has started filling. Nothing is used yet: the fire routine runs
   * when the button comes up or the gauge tops out (0x493B57 → 0x493E40),
   * which `update` says, and a charge lost on the way never gets there
   * (`loseCharge`). */
  | 'charging'
  /** SKIP TURN was used, and the caller has to end the turn. */
  | 'skip'
  /**
   * A WEAPON was used — the blade began its swing, the gun's fuse was lit.
   * Which is what SPENDS the turn (lib/game/spend.ts), so
   * it has to be told apart from a press that came to nothing: a second press
   * inside a shot is refused, and a press that only sets off a grenade already
   * lying about is not a fresh use of anything.
   */
  | 'used'

export interface AttackParts {
  shots: Bullets
  grenades: Lobs
  swings: Strikes
  /** The healing hands — a press lights their fuse, and whom they heal is
   * looked for when they land (lib/game/healing.ts). */
  heals: Heals
  /** The pickpocket's tiptoe — a press lights the fuse and the verdict
   * lands at the clip's end (lib/game/pickpocket.ts). */
  pockets: { begin(pig: Pig): boolean }
  /** …and the disguise (lib/game/hide.ts): the pig vanishes at the clip's
   * end and the record's own flags end the turn behind it. */
  hides: { begin(pig: Pig): boolean }
  /** …and the last resort, which spends the pig itself
   * (lib/game/suicide.ts). */
  sacrifice: { begin(pig: Pig): boolean }
  /** …and the first-aid kit, laid on the pig itself (lib/game/firstAid.ts). */
  firstAid: { begin(pig: Pig): boolean }
  /** …and the ACE's shockwave, whose burst sweeps everyone near the pig
   * that set it off but that pig (lib/game/shockwave.ts). */
  shockwave: { begin(pig: Pig): boolean }
  /** The JETPACK (lib/game/jetpack.ts): it takes off at the end of the
   * shot's fuse the way a round leaves, and a press while somebody rides it
   * lets go of it. */
  jetpack: Pick<Jetpack, 'begin' | 'bailable' | 'bail' | 'live'>
  /** The GUIDED MISSILE (lib/game/guided.ts): it leaves at the end of the
   * shot's fuse like a round, and a press while it flies blows it up. */
  guided: Pick<Guided, 'launch' | 'detonate' | 'live'>
  /**
   * 34 HOMING MISSILE: which press a fresh FIRE is (lib/game/targeting.ts),
   * the placing press (lib/game/homingAim.ts), and the missile fired at the
   * placed target at the end of the gauge press's fuse (lib/game/homing.ts).
   * Absent in a spec that never holds 34.
   */
  homing?: {
    press(skill: Pig['holding']): TargetPress
    place(pig: Pig): void
    fire(pig: Pig, aim: number, charge: number): boolean
    live(): boolean
  }
  /**
   * 57 SPECIAL OPS and 58 AIR STRIKE: the press puts the point down where
   * the targeting view looks and fires at once (0x493F93,
   * lib/game/homingAim.ts) — 58's call has no fuse and runs its own clip
   * (lib/game/airStrike.ts), 57's airlift goes in the same frame
   * (lib/game/specialOps.ts). Absent in a spec that never holds either.
   */
  strike?: { begin(pig: Pig): boolean }
  /** A troop carrier's EJECT: a passenger put out at the press
   * (lib/game/ejectPig.ts). Absent in a spec that has no vehicles. */
  ejects?: { begin(pig: Pig): boolean }
  /** Firing drops the sights, and the aim it leaves is what the shot takes. */
  sights: Sights
  /**
   * Where this pig's barrel is, when the gun is not in its trotters — the
   * emplaced skills are the mount's rather than the pig's, so the round
   * is born at the tip of the mount's barrel and passes out through the
   * mount's own box (lib/game/barrel.ts).
   *
   * Null for a pig on its feet, which is every other shot in the game, and
   * absent in a spec that has no buildings to sit in.
   */
  mount?: (pig: Pig) => Mounted | null
  /**
   * The magazine of whatever this pig sits in — the cells a shot from its
   * seat is paid out of when the pig's own slots hold nothing of it
   * (lib/game/magazine.ts). Null for a pig on its feet, and absent in a spec
   * that has no mounts.
   */
  magazine?: (pig: Pig) => Slot[] | null
  anim: Anim
  /** How long every clip runs: a planted charge appears at a PHASE of its own
   * laying clip, which is a fraction of that clip's length
   * (lib/game/grenade.ts `PLANT_PHASE`). */
  clips: ClipTiming[]
  /** The pig's voice at the press, for the skill in its hand: a line —
   * `Pig::Fire` says one every shot AND every swing, one call and one rotation
   * for both (0x46949C, 0x469444) — or, for 33 MEDICINE BALL, a sniff and no
   * line (0x4694F4). Which of the two is lib/game/pressVoice.ts's. */
  bark: (skill: Pig['holding']) => void
  /** Whether a mine going down leaves the next one in the hand: the first of a turn
   * (lib/game/battle/state.ts, `minesLaid`). Absent in a spec that lays one and
   * counts none, whose hand is emptied. */
  keepsMine?: () => boolean
  /**
   * The skill ACTED — the exe's `Pig::Shoot` (0x479F60), whose head may let
   * the turn clock go (lib/game/clockHold.ts): told for a laid mine or charge
   * at its clip's key-frame and for the jetpack at the end of its fuse.
   * Absent in a spec that does not watch the clock.
   */
  shot?: (pig: Pig, skill: number) => void
}

export interface Attack {
  /**
   * The FIRE button this frame — the one write, the player's and the
   * computer's alike: `down` is the whole hold, `pressed` the frame it went
   * down. Whether the pig may act on it is asked where the press is answered
   * (lib/game/battle/firing.ts).
   */
  button(down: boolean, pressed: boolean): void
  /** The button went down this frame. */
  press(): void
  /** …and whether it is still down: the gauge wants the whole hold, and the
   * frame it ends. */
  hold(held: boolean): void
  /** Forget a press without acting on it. The opening drop and the beat after
   * a blow both swallow the button — nothing is answered while either runs. */
  swallow(): void
  /**
   * Whether a press now goes to something this pig already has out — a shot
   * parked on it, a jetpack it rides, a guided missile in flight — and not to
   * the pig's own hand. The battle input handler hands it there first
   * (0x494829, 0x494839), and `Pig::MayAct` is asked only by the pig's own
   * press (0x493739).
   */
  elsewhere(acting: Pig): boolean
  /** `Pig::MayAct` refused with the gauge filling: the charge is gone
   * (`[game+0x4E4]` = 0, 0x49376D), nothing is thrown, and the button still
   * down starts nothing. True when there was a charge to lose. */
  loseCharge(): boolean
  /**
   * Answer the press, for the pig acting with `holding` in hand. Call once a
   * frame, before the walk.
   */
  begin(acting: Pig, holding: number | null): Answered
  /** A skill the MENU fires, taken out of it (lib/game/menuFired.ts): no press
   * of FIRE. False when it did not go off. */
  chosen(acting: Pig, skill: NonNullable<Pig['holding']>): boolean
  /** Fill the gauge, run the fuse, and loose whatever it was. After the pig
   * has been placed: a shot starts by the HAND bone. True on the frame a
   * gauge is let go or tops out: the weapon is USED there (`Answered`). */
  update(delta: number, acting: Pig, holding: number | null): boolean
  /** The shot in progress, or null. */
  firing(): Firing | null
  /**
   * Whether the sequence has just ENDED — nothing it threw is left in the air.
   * True on exactly the frame it does, which is when the camera comes back off
   * the bullet.
   */
  settled(): boolean
  /** Whether a gauge is filling — its own control set, not a hole in the
   * lock. */
  charging(): boolean
  /** How full it is, 0..1 — or **0 rather than null whenever the weapon in
   * hand has one at all**, because that is when the original shows the thing.
   * Null only when nothing in hand charges. */
  gauge(holding: number | null): number | null
  /** Whether the pig is committed on this state's account. */
  busy(): boolean
  /** Whether a shot is pending or its attack clip still plays — `[pig+0x230]`
   * and `[pig+0x2FC]`, what `Pig::MayAct` reads of a press (0x467AA4,
   * 0x467AAC). A gauge filling is neither, nor is a round in the air. */
  striking(): boolean
  /**
   * Whether the acting pig is still SAYING its firing line — the shot waits for
   * it (0x46DBD6, lib/game/shot.ts). Polled once a frame from wherever the
   * voice actually is, which is the presentation layer.
   */
  setSpeaking(saying: boolean): void
  /**
   * The acting pig was hurt, for any amount but none: a shot still in its
   * fuse never leaves. `Pig::TakeDamage`'s arm clears the pending shot
   * (0x467BE8, `damage/hit-cancels-attack.md`), and the pig's update calls
   * `Pig::Attack` only while that is up (0x46DBC3,
   * `speech/line-handle.md`) — the line's wait included, since the fuse is
   * the same pending shot until `Pig::Attack` lowers it. What has already
   * left is not this, nor is a throw's clip or a lay's: its event asks for no
   * flag (0x474DA8), and only `thrown` stops it.
   */
  hurt(): void
  /**
   * The acting pig was THROWN with `holding` in hand: the flight's clip takes
   * the place of a throw's or a lay's (0x470CF5), so an event 65 still to come
   * never does, and no grenade leaves and no charge goes down. The round is
   * spent all the same, as `Pig::Attack` had spent it with the clip (0x46975E;
   * `damage/hit-cancels-attack.md`).
   */
  thrown(acting: Pig, holding: Pig['holding']): void
  /**
   * The JETPACK's pilot is the player's again — 0x494729, NORMAL MODE on the
   * same pig — while what the press loosed may still be out: a let-go pack
   * flying on, a doused one sinking. The sequence lets go of the pig there:
   * the let-go cleared the pig's shot (0x435DC3) and `Pig::Attack` raised
   * `[pig+0x2FF]` long before (0x469622), so nothing of the shot holds it
   * (`weapons/jetpack-let-go.md` § The turn, 0x477235;
   * `weapons/jetpack-doused.md` § The turn comes back in the water). What is
   * still out holds the waits (lib/game/battle/waits.ts `settling`), not the
   * pig; its end is no settling of the sequence, and the camera stays on the
   * pig the handback put it on.
   */
  release(): void
  /** A new turn, or a warp: a charge belongs to the pig that started it. */
  reset(): void
}

export function createAttack(parts: AttackParts): Attack {
  const { shots, grenades, swings, sights, anim } = parts
  /** Whether the fire key went down since the last frame. */
  let requested = false
  /** Whether the pig is still saying its line, as of this frame. */
  let speaking = false
  /** The fire button, last frame — both edges are wanted. */
  let held = false
  /** The power gauge, while one is filling (lib/game/gauge.ts). */
  let gauge: Gauge | null = null
  /** The charge the shot is made with: what the gauge read when the button
   * came up, as the fire routine hands it on (`leavesWith`), or what a
   * weapon's arm puts in its place — a full 0xFFF for the mortars, nothing for
   * a laid charge. The fuse carries it to the throw, the way `Pig::Fire` parks
   * it at `[pig+0x300]` (0x469371), and the laying clip's event to the charge
   * it puts down. */
  let thrownWith = 0
  /** The ten-frame fuse and then the flight. */
  let firing: Firing | null = null
  /**
   * A charge being LAID: seconds until the clip's own frame puts it down, and
   * seconds until the clip is spent (lib/game/grenade.ts `PLANT_PHASE`).
   *
   * Two numbers and not one, because they answer different questions. Play:
   * "не дожидается окончания анимации и можно идти в ней в последнюю секунду" —
   * the charge appears a third of the way in, and the pig is HELD until the
   * animation is over.
   */
  let laying: { untilDown: number; untilDone: number } | null = null
  /** Seconds left of a throw's attack clip, which plays on past the event the
   * thing leaves the hand at: `[pig+0x2FC]` is up to the clip's end
   * (0x46E3F4, 0x46E70F). */
  let throwing = 0

  /** Tell the battle the skill has acted (`AttackParts.shot`). */
  const acted = (pig: Pig, skill: number | null): void => {
    if (parts.shot === undefined) return
    if (skill === null) {
      console.warn(`a shot with nothing in ${pig.name}'s hand`)
      return
    }
    parts.shot(pig, skill)
  }

  /** Both ways out of a gauge end in the SAME fuse a gun's press starts —
   * `Pig::Fire` writes `[pig+0x231] = 0x0A` whatever is in hand — so a release
   * does not throw, it arms. */
  const arm = (skill: Pig['holding']): void => {
    firing = beginFiring()
    // Out of the sights the moment the trigger goes, and they stay out until the
    // pig is driven again (lib/game/battle.ts, `setSighting`).
    sights.refuse()
    parts.bark(skill)
  }

  const elsewhere = (acting: Pig): boolean =>
    grenades.parked(acting.id) || parts.jetpack.bailable() || parts.guided.live()

  return {
    elsewhere,
    loseCharge() {
      if (gauge === null) return false
      gauge = null
      return true
    },
    button(down, pressed) {
      // The PRESS is what a gun and a blade answer to; the gauge wants the
      // whole hold, and the frame it ends.
      if (pressed) requested = true
      held = down
    },
    press() {
      requested = true
    },
    hold(down) {
      held = down
    },
    swallow() {
      requested = false
    },
    begin(acting, holding) {
      // An EMPTY hand has nothing to fire, and that is the one layer that has
      // not: SKIP TURN has no weapon behind it and F still uses it.
      if (requested && !layerFires(weaponLayer(acting.holding))) requested = false
      if (!requested) return 'none'
      requested = false
      // A shot PARKED on the pig answers the button before anything else
      // does: a fresh press goes to the shot this pig last fired, `[pig+0x16C]`,
      // and one whose row carries the hand-detonate flag goes off where it is,
      // with the shots chained behind it (0x494829, 0x494839,
      // `weapons/missiles.md`; which rows do is `Lob.handDetonate`, which shots
      // lib/game/shotChain.ts). The POINTER, not what is in the air: with it
      // nil the press is the pig's own, down the rest of this switch, even
      // while an AIRBURST's sub-shells still fall (0x494829's nil arm;
      // `Lobs.parked`). THROWN ones only: a charge lying where the pig planted
      // it is never set off by a press — the exe's handler turns it away
      // (0x494882, `weapons/laid-charge-press.md`), and `Lobs.parked` says why
      // leaving it out answers the same.
      if (grenades.parked(acting.id)) {
        grenades.detonateNow(acting.id)
        return 'none'
      }
      // …and so does a JETPACK being ridden: the press while it is up goes to
      // the shot the camera rides, and kind 47's arm of 0x435B90 lets go of it
      // (lib/game/jetpack.ts). Not a fresh use of anything either.
      if (parts.jetpack.bailable()) {
        parts.jetpack.bail()
        return 'none'
      }
      // …and so does a GUIDED MISSILE in flight: row 34 carries the flag, and
      // its state 4 is never one the hand-detonate's entry turns away
      // (0x494839, 0x435BB3..0x435BCD; lib/game/guided.ts).
      if (parts.guided.live()) {
        parts.guided.detonate()
        return 'none'
      }
      // …asked of the PIG rather than of the cached `holding`, which is only
      // synced further down the frame and is therefore a frame stale here.
      if (acting.holding === SKILL.SKIP_TURN) return 'skip'
      // HEALING HANDS answers the press ITSELF: no gauge, no flight — its own
      // fuse, then clip 78, whose event 65 runs the arm that reads the pig list
      // and puts the points back on (lib/game/healing.ts). Nobody is looked
      // for at the press (`weapons/healing-hands.md` § From FIRE to the heal,
      // 0x469518..0x469547), so `begin` answers every one and is false only
      // while a laying-on is already running. Nobody in the cone, or a clean
      // body at its ceiling, is found at event 65, and the charge stays then.
      if (acting.holding === SKILL.HEALING_HANDS) {
        return parts.heals.begin(acting) ? 'used' : 'none'
      }
      // PICK POCKET answers it too — the fuse, the tiptoe clip, and the steal
      // at its END, the exe's own shape (lib/game/pickpocket.ts). The charge
      // goes as the clip starts, whiff or not: the generic spend, not the
      // heal's exempt one.
      if (acting.holding === SKILL.PICK_POCKET) {
        return parts.pockets.begin(acting) ? 'used' : 'none'
      }
      // 53 MEDIC and 55 HIDE are never FIRE's: the menu fired them as they were
      // taken (`chosen` below), and the turn is over with them.
      if (firesFromMenu(acting.holding)) return 'none'
      // SUICIDE answers the press the same way, and there is nothing for it to
      // come to nothing over: no target to miss and no cone to be empty
      // (lib/game/suicide.ts). A second press while the gesture runs is what
      // `begin` turns down.
      if (acting.holding === SKILL.SUICIDE) {
        return parts.sacrifice.begin(acting) ? 'used' : 'none'
      }
      // EJECT PIG answers it too, and on another pig: the carrier's last
      // passenger goes out by the door (lib/game/ejectPig.ts). Nobody else
      // aboard, nobody goes, and the press comes to nothing.
      if (acting.holding === SKILL.EJECT_PIG) {
        return parts.ejects !== undefined && parts.ejects.begin(acting) ? 'used' : 'none'
      }
      // The SHOCKWAVE lights the ten-frame fuse and runs clip 81, and its
      // press is silent — `Pig::Fire`'s arm 0x469501 only asks for the press
      // view — and at the clip's end it bursts on the pig itself
      // (lib/game/shockwave.ts).
      if (acting.holding === SKILL.SHOCKWAVE) {
        return parts.shockwave.begin(acting) ? 'used' : 'none'
      }
      // AIR STRIKE and SPECIAL OPS: no gauge (record +0x14 is 0), so the
      // press reaches the fire switch at once, and its arm for 57..59 puts the
      // point down and fires in the same press (0x493F93) — what the fire
      // sets going is each one's own (lib/game/airStrike.ts,
      // lib/game/specialOps.ts). With the view down there is nothing to put
      // down, and the press comes to nothing.
      if (acting.holding !== null && STRIKES.has(acting.holding)) {
        return parts.strike !== undefined && parts.strike.begin(acting) ? 'used' : 'none'
      }
      // The computer's blow from a vehicle fills a gauge and is let go of like
      // any (0x493AAE..0x493B50), and nothing leaves (`update` below).
      if (acting.holding === VEHICLE_BLOW) {
        if (gauge) return 'none'
        gauge = beginGauge()
        return 'charging'
      }
      // The JETPACK goes through `Pig::Fire` like a gun: no gauge — the fire
      // routine's arm for 28, 49 and 50 hands it the full charge (0x493f25,
      // `weapons/fire/gauge.md`) — the battle cry, the ten-frame fuse, and the
      // take-off is the fire arm 0x47C70A at its end (`update` below). A
      // press while one is still up starts nothing.
      if (acting.holding === SKILL.JETPACK) {
        if (firing || parts.jetpack.live()) return 'none'
        arm(acting.holding)
        return 'used'
      }
      // The GUIDED MISSILE goes through `Pig::Fire` like a gun as well: no
      // gauge (its record's +0x14 is 0, and the routine hands every skill 6..18
      // a full 0xFFF, 0x493EEC), the battle cry, the ten-frame fuse, and the
      // launch is the fire arm 0x47AB08 at its end (`update` below).
      if (acting.holding === SKILL.GUIDED_MISSILE) {
        if (firing) return 'none'
        arm(acting.holding)
        return 'used'
      }
      // 34 HOMING MISSILE: two presses. With the targeting view up the press
      // PLACES — the target goes down, the pig turns, the view closes, and
      // that is the whole press: no gauge, no fuse, no battle cry, nothing
      // spent (0x4938C0..0x493A89 returns). The next press is an ordinary
      // gauge press — record +0x14 is 1 — and its release fires (0x493A8E,
      // then 0x493EA3 lets it through with the view down).
      if (acting.holding === HOMING_SKILL) {
        const homing = parts.homing
        if (homing === undefined) return 'none'
        const which = homing.press(acting.holding)
        if (which === TargetPress.Place) {
          homing.place(acting)
          return 'none'
        }
        if (which === TargetPress.None || gauge || firing) return 'none'
        gauge = beginGauge()
        return 'charging'
      }
      // A MINE among them: `isPlanted` like TNT, no gauge (record +0x14 is
      // 0), and put down at the same clip phase.
      if (isLobbed(holding)) {
        if (gauge || firing || laying !== null) return 'none'
        // The TANK's three and the BIG_GUN's 39 are lobs AND emplaced, so the
        // gate belongs on both branches: off a mount they are as silent as the
        // pillbox's pair (0x47B456 for 39, `weapons/artillery.md`).
        if (isEmplaced(holding) && !parts.mount?.(acting)) return 'none'
        // **A GAUGE IS THE WEAPON'S, not the throw's.** The record's +0x14 is
        // what says whether one fills (`weapons/fire.md`, and it is 1 on the
        // grenades and 0 on TNT), and the split at 0x493796 goes by that byte:
        // no gauge means the press writes a charge of ONE and fires now.
        if (!weaponOf(holding).power) {
          // …and what the shot is made with is not that 1. The MORTARS' arm
          // of the fire routine replaces it with a full 0xFFF (0x493f25,
          // `weapons/fire/gauge.md` § 2). A LAID charge is made with nothing:
          // the routine's floor raises its 1 to a quarter for `Pig::Fire`, but
          // the shot arms for 35..38 hand the constructor a literal 0 instead
          // (`weapons/laid-charge-rest.md`, 0x47B336 and 0x47B3EC), so it is
          // born with no speed (lib/game/gauge.ts `LAID_CHARGE`).
          thrownWith = isPlanted(holding) ? LAID_CHARGE : GAUGE_FULL
          arm(holding)
          return 'used'
        }
        // The press starts it CHARGING and the throw comes on the release, or on
        // its own if it tops out first (0x493b39, lib/game/gauge.ts).
        gauge = beginGauge()
        return 'charging'
      }
      if (isGun(holding)) {
        // **AN EMPLACED GUN IS THE BUILDING'S, and a pig on its feet holding
        // one does nothing at all.** That is the exe's whole gate on skills
        // 45..49 — the first three instructions of every one of their arms
        // test `[pig+0x170]`, the thing the pig is inside, and jump to the
        // "nothing happened" tail when it is null (`weapons/emplaced.md`).
        // No sound, no clip, no refusal message: the press is simply not
        // answered.
        //
        // It is reachable: crate bytes 41 and 42 hand over 45 and 46
        // (lib/game/skills.ts), so a pig really can be stood in a field with a
        // pillbox gun in its trotters.
        if (isEmplaced(holding) && !parts.mount?.(acting)) return 'none'
        // A gun is a SEQUENCE. `Pig::MayAct` refuses a press from `Pig::Fire`
        // until `Pig::Attack` (lib/game/battle/firing.ts), and past it, while
        // the round flies, the exe is in a wait that reads no press at all.
        if (firing) return 'none'
        arm(holding)
        return 'used'
      }
      // A blade, and it is the one that can refuse on its own account: a swing
      // already running, or nothing in hand that swings.
      if (!swings.begin(acting)) return 'none'
      // …and THE BATTLE CRY, at the press and not at the strike: the melee arm
      // of `Pig::Fire` makes the very call the gun arm makes — category 1, the
      // pig's own `[slot+5]` counter plus one, stepped and wrapped past 11
      // after it (0x469444 against 0x46949C, `speech/pigs.md`). So a swing and
      // a shot walk ONE rotation of twelve lines, and the swing waits for its
      // line as the shot does (0x46DBD6, lib/game/strikes.ts).
      parts.bark(acting.holding)
      return 'used'
    },
    chosen(acting, skill) {
      // HIDE: the pig takes the disguise at the end of its gesture
      // (lib/game/hide.ts).
      if (skill === SKILL.HIDE) return parts.hides.begin(acting)
      // The MEDIC kit lights its own fuse: no gauge, no flight, no battle cry
      // — `Pig::Fire`'s arm for 51..53 makes none, it mutters instead
      // (lib/game/pressMutter.ts) — and the points go back on
      // the pig itself when clip 81 has run (lib/game/firstAid.ts).
      if (skill === SKILL.MEDIC) return parts.firstAid.begin(acting)
      return false
    },
    update(delta, acting, holding) {
      let used = false
      throwing = Math.max(0, throwing - delta)
      if (gauge) {
        // A release adds nothing: the button up, the gauge fires as it stands
        // (0x4937a5..0x4937b7 → 0x493b46; lib/game/gauge.ts).
        const topped = held && chargeGauge(gauge, delta)
        if (topped || !held) {
          // Let go early, it still leaves at a quarter: the fire routine
          // floors the charge before the throw's arm hands it on (0x493e63,
          // lib/game/gauge.ts `GAUGE_FLOOR`).
          thrownWith = leavesWith(gauge.power)
          gauge = null
          // 0x43 is past the fire routine's switch: no `Pig::Fire`, so no fuse
          // and no cry (0x493E8B; lib/game/battle/vehicleBlow.ts).
          if (holding !== VEHICLE_BLOW) arm(holding)
          used = true
        }
      }
      // A CHARGE BEING LAID: the clip is running and the thing is owed. Play:
      // "ТНТ ставится на землю — с анимацией", and the animation is not a
      // decoration over it — the clip's own key-frame event is what puts it down
      // (`PLANT_PHASE`, lib/game/grenade.ts).
      if (laying !== null) {
        const was = laying.untilDown
        laying.untilDown -= delta
        laying.untilDone -= delta
        // The key-frame is the shot (event 65 → `Pig::Shoot`,
        // `weapons/fire/press-camera.md`), and Shoot's head runs before its
        // arm decides whether anything goes down (0x479FAF).
        const keyFrame = was > 0 && laying.untilDown <= 0
        if (keyFrame) acted(acting, holding)
        if (keyFrame && grenades.plant(acting, thrownWith)) {
          // **AND THE HANDS ARE EMPTY.** Play: "когда поставил тнт — руки после
          // пустые — а ты ещё держишь тнт." A charge is not a weapon you keep: it
          // left the trotters and it is on the ground. The round goes with it, the
          // way `Pig::Attack` spends one as the clip runs (0x46975e) — and the
          // holster is the same one the last bayonet gets, `ReadyWeapon(0)` when
          // the rounds are out (0x46e3ee); play's rule is that a planted charge
          // does it whether the slot ran down or not, which on the training ground
          // is the only way it ever could.
          //
          // …but for the first MINE of a turn, which leaves the hand as it is
          // (0x47B374 → 0x47B3A0; what follows is lib/game/battle/mineLay.ts).
          spend(acting.carrying, holding ?? -1)
          if (!isMine(holding) || parts.keepsMine?.() !== true) acting.holding = null
        }
        // …and the pig is its own again only when the clip has run out.
        if (laying.untilDone <= 0) laying = null
      }
      // Ten frames between the press and the bullet, and the frame the fuse
      // runs out is the frame it leaves — unless the pig is still saying its
      // line, which holds the trigger down until it has finished (0x46DBD6,
      // lib/game/shot.ts).
      //
      // …the frame a GUN's leaves. `Pig::Attack` starts the attack clip at that
      // moment (0x46971a) and what has a clip waits for the clip's own event
      // (`weapons/fire.md`): a charge for its laying clip's, a THROW for clip
      // 19's (`THROW_PHASE`, lib/game/grenade.ts). Play caught the throw leaving
      // on frame 0 of the clip — "вылетает раньше чем анимация броска
      // кончается" — so the fuse now puts the clip on and the wind-up looses.
      const wound = firing !== null && advanceWind(firing, delta)
      if (firing && (wound || advanceFiring(firing, delta, speaking))) {
        const firearm = weaponOf(holding)
        // A PLANTED charge is the one thing the fuse does not loose. `Pig::Attack`
        // starts the clip either way (0x46971a); what a gun does at that moment,
        // a charge waits for its clip's own event to do.
        if (isPlanted(holding)) {
          const whole = clipSeconds(parts.clips[firearm.attackClip])
          laying = { untilDown: (whole * PLANT_PHASE) / PHASE_UNITS, untilDone: whole }
          anim.playOnce(acting, firearm.attackClip)
          // Nothing was loosed, so the sequence has nothing left to watch: the
          // charge itself is what holds the pig now.
          firing = null
        } else if (!wound && isLobbed(holding) && firearm.attackClip >= 0) {
          // The fuse ran out on a THROW: the clip goes on now and the grenade
          // leaves at its event, `THROW_PHASE` of the way in. Whether the shot
          // sequence is still `firing` is what `busy` and `settled` read, so it
          // stays one — in its wind-up — and the camera has nothing to ride yet.
          anim.playOnce(acting, firearm.attackClip)
          throwing = clipSeconds(parts.clips[firearm.attackClip])
          windUp(firing, (throwing * THROW_PHASE) / PHASE_UNITS)
        } else {
          // Where the sights were actually pointing — the drift is part of the
          // aim, not a decoration over it.
          const away = isLobbed(holding)
            ? grenades.throwOne(
                acting,
                sights.angle(),
                thrownWith,
                parts.mount?.(acting) ?? undefined
              )
            : holding === SKILL.JETPACK
              ? parts.jetpack.begin(acting, sights.angle())
              : holding === SKILL.GUIDED_MISSILE
                ? parts.guided.launch(acting, sights.angle())
                : holding === HOMING_SKILL
                  ? parts.homing !== undefined && parts.homing.fire(acting, sights.angle(), thrownWith)
                  : shots.fire(acting, sights.angle(), parts.mount?.(acting) ?? undefined)
          // The jetpack's take-off is its shot (arm 0x47C70A of `Pig::Shoot`,
          // `turns/clock-hold.md`).
          if (holding === SKILL.JETPACK) acted(acting, holding)
          if (!away) firing = null
          else {
            // **THE ROUND IS SPENT AS IT LEAVES THE HAND** — play, 2026-08-25:
            // "оружия не отнимаются когда стреляешь — 3 было гранаты, 3 и
            // осталось." The swing has always spent one (lib/game/strikes.ts)
            // and so has the planted charge above; the loosed branch — every
            // gun and every lob — never did, so a pig threw its three grenades
            // and kept three. The exe spends where the clip goes on
            // (`Pig::Attack`, 0x46975e), which is this moment, and only what
            // actually LEFT the trotters is charged: `away` false is a refusal,
            // not a shot.
            //
            // `holding` is the skill the whole branch above already fired with
            // — the same one `weaponOf` and the clip took — so the round comes
            // off the slot the shot really came out of. Unlimited slots never
            // run down (lib/game/inventory.ts).
            //
            // …and IN A SEAT it is the mount that pays: `[exe]` the spend walks
            // the pig's own slots first and only then the object it sits in
            // (0x46975E..0x4697E7, lib/game/magazine.ts) — a tank's one 47
            // comes off the tank.
            //
            // NO HOLSTER HERE, unlike the melee's: every skill that reaches
            // this branch ends the turn (lib/game/spend.ts — the exceptions are
            // the planted family and the tools), so `endTurnBeat` puts the
            // weapon away a beat later. Emptying the hand at this instant would
            // take the DETONATOR's fire key with it while the grenade is still
            // in the air.
            if (!spend(acting.carrying, holding ?? -1)) {
              const seat = parts.magazine?.(acting) ?? null
              if (seat !== null) spendMagazine(seat, holding ?? -1)
            }
            // `Pig::Attack` puts the weapon's own attack clip on at the same
            // moment (0x46971a), the way a swing's does — for a GUN, which has
            // none; a throw's has been running since the fuse ran out.
            if (!wound && firearm.attackClip >= 0) anim.playOnce(acting, firearm.attackClip)
          }
        }
      }
      return used
    },
    firing: () => firing,
    settled() {
      if (firing?.phase !== 'flight') return false
      // `busy`, not `live`: a burst is not over between two of its rounds.
      // …and a jetpack is over when its pilot is down and its pack has gone.
      // …and a guided missile is over when it has gone off or gone out, and
      // a homing one the same.
      if (
        shots.busy() ||
        grenades.live() > 0 ||
        parts.jetpack.live() ||
        parts.guided.live() ||
        (parts.homing !== undefined && parts.homing.live())
      )
        return false
      firing = null
      return true
    },
    charging: () => gauge !== null && !gauge.spent,
    gauge(holding) {
      if (gauge) return gaugeFraction(gauge)
      return weaponOf(holding).power ? 0 : null
    },
    // …and a charge being laid holds the pig for the whole of its clip: the exe's
    // own `[pig+0x2FF]` is up from `Pig::Attack` until the animation is spent.
    busy: () => gauge !== null || firing !== null || laying !== null,
    striking: () => firing?.phase === 'fuse' || firing?.phase === 'wind' || laying !== null || throwing > 0,
    setSpeaking(saying) {
      speaking = saying
    },
    hurt() {
      if (firing?.phase === 'fuse') firing = null
    },
    thrown(acting, holding) {
      throwing = 0
      const winding = firing?.phase === 'wind'
      const owed = winding || (laying !== null && laying.untilDown > 0)
      if (winding) firing = null
      laying = null
      if (!owed || holding === null) return
      spend(acting.carrying, holding)
      // The last one leaves the hands empty: the blow has ended the turn, whose end
      // puts the weapon away (0x494466).
      if (amountOf(acting.carrying, holding) === 0) acting.holding = null
    },
    release() {
      if (firing === null) return
      if (firing.phase !== 'flight') {
        console.warn(`a jetpack's pilot handed back with its shot in the ${firing.phase}`)
        return
      }
      firing = null
    },
    reset() {
      requested = false
      gauge = null
      thrownWith = 0
      firing = null
      laying = null
      throwing = 0
      speaking = false
    }
  }
}
