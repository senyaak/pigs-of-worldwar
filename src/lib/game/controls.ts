// What a key MEANS right now, which depends on what the game is doing.
//
// The original does this with modes and says so: `0x4928dc` routes the whole of
// input through a different branch while the aim bit is down, the camera keeps a
// remembered mode and puts it back when the bit goes up, and the skill menu is a
// mode of its own. So a control set that changes with the state is a
// transcription rather than a convention.
//
// It is also the fix for a real bug. The four places that used to decide this —
// `if (hud.skills.open())` in `ui/battle.ts`, the sights' own two lines beside
// it, `committed()` in `three/battle.ts` and the aftermath block below it — meant
// "what does W do" had no single answer to read. Which is how the sights ended up
// inside the fire lock for a commit, and play caught it: "там должен включаться
// другой контрол сет — выключаться должно когда выстрел нажал, не прицел."
//
// Pure. This file knows nothing about keys, three.js or the scene: it takes what
// is HELD and says what it means.

import { meleeOf } from './melee'
import { isLobbed, isPlanted } from './grenade'
import { isGun } from './projectile'
import type { StickBytes } from './stick'
import { stickDrive } from './stickDrive'

/**
 * The control sets. FRONTEND is a seventh and the odd one out — the main menu
 * binds its own KEY map (`MENU_BINDINGS`) rather than reinterpreting the battle's
 * actions, so it never reaches this file.
 */
export type ControlMode =
  | 'ending'
  | 'pregame'
  | 'dropping'
  | 'missing'
  | 'watching'
  | 'starting'
  | 'selecting'
  | 'battle'
  | 'sights'
  | 'throwView'
  | 'charging'
  | 'steering'
  | 'armed'
  | 'looking'
  | 'inventory'
  | 'locked'

/** Which pairs of walk keys are held TOGETHER, which their axes cannot say: a
 * pair cancels to 0 there as if neither were down. */
export interface KeyPairs {
  /** FORWARD with BACK. */
  walk: boolean
  /** LEFT with RIGHT. */
  turn: boolean
}

export const NO_PAIRS: KeyPairs = { walk: false, turn: false }

/** What the player is holding, already reduced to axes. */
export interface Held {
  /** −1 back, 0, +1 forward. */
  walk: number
  /** −1 left, 0, +1 right. */
  turn: number
  /** Whether any of the four walk keys is down — a pair that cancels to 0 on
   * its axis included. The exe's input word keeps them as four bits, and the
   * guided missile reads the stick only while none is down (0x4948EE,
   * `weapons/missiles.md`). */
  walkKeys: boolean
  /** …and which of its two pairs are held together. */
  pairs: KeyPairs
  /** A joystick's stick this pass, its bytes as the exe holds them
   * (lib/game/stick.ts); at rest when there is none. */
  stick: StickBytes
  /** −1 down, 0, +1 up — the dedicated aim keys only. */
  aim: number
  /** Whether the aim-view key is down. */
  sighting: boolean
  /** Whether a bound key that drives nothing is down — words 9, 13 and 15. It
   * ends the waits any key ends and does nothing else
   * (`frontend/battle-input-bits.md` § What the player sees). */
  idle: boolean
  /** Whether the fire key is down. Held, because that is what the power gauge
   * is (lib/game/gauge.ts). */
  firing: boolean
  /**
   * Whether the fire key went DOWN this frame, which is a separate question from
   * whether it is down — and it has to be asked separately.
   *
   * A gun goes off on the EDGE, and deriving that edge from `firing` rising is
   * wrong once the sets are polled: a mode that does not read the fire key
   * reports it as up while the player is still holding it, so LEAVING that mode
   * looks exactly like a fresh press. Holding FIRE through a shot then set off the
   * next grenade the frame it appeared, which is what caught it.
   */
  fired: boolean
}

/** What the mode makes of it. */
export interface Intent {
  /** What drives the PIG. */
  walk: number
  turn: number
  /** Whether a walk key is down at all (`Held['walkKeys']`): the input
   * word's bits 0xF, which keep the stick from being read. Handed over by the
   * sets whose readers take the stick beside the keys — the missile's
   * (lib/game/guided.ts), the blast camera's (lib/game/blastView.ts) and the
   * sights' (lib/game/scopeStick.ts) — and false everywhere else. */
  walkKeys: boolean
  /** Which pairs of walk keys are held together. Handed over by the two sets
   * whose readers tell a pair from nothing held: the sights', where it leaves
   * the ramp standing (lib/game/sights.ts), and the targeting view's, where one
   * of the two wins (lib/game/homingAim.ts). None everywhere else. */
  pairs: KeyPairs
  /** What points the weapon. */
  aim: number
  /** Whether the scene should be down the sights. */
  sighting: boolean
  /** Whether the scene should treat fire as held. */
  firing: boolean
  /** Whether the scene should treat fire as having just been PRESSED. Passed
   * wherever `firing` is passed and false everywhere else. */
  fired: boolean
}

/** What the game is doing, in the only terms this decision needs. */
export interface Situation {
  /**
   * The mission is OVER and the beat that shows it is running — the exe's mode
   * 2, END OF GAME (lib/game/endOfGame.ts). Its rule is the same shape as the
   * beat at the top of a turn: nothing drives anything, and any key at all ends
   * it — except that the key does nothing for the first three seconds.
   */
  ending: boolean
  /**
   * The PREGAME CARD stands over a level GENERATE made (lib/game/pregameCard.ts).
   * Nothing drives anything and no canopy is cut: LEFT, RIGHT and FIRE are the
   * card's, and the input layer hands them over (`Battle.pregamePass`).
   */
  pregame: boolean
  /**
   * The level's OPENING DROP is still in the air.
   *
   * A set of its own, and it has to be: the drop stops everything else in the
   * battle and answers exactly one key, the one that cuts the canopies away
   * (lib/game/dropIn.ts, and the exe's own branch does no more either). It used
   * to fall through to `starting`, because the turn's beat has not run its
   * clock yet while the squad is coming down — so cutting a chute went through
   * `beginTurn` and silently spent the GET READY card as well, and the moment
   * that beat grew a floor under it the chutes could not be cut at all.
   */
  dropping: boolean
  /**
   * A side is MISSING its turn — the exe's mode 3, ">S MISSES A TURN!"
   * (lib/game/missedTurn.ts). Nothing drives anything and any key past two
   * seconds cuts the card; unlike the beat at the top of a turn the press is
   * not read again, because there is no turn behind it to read it in.
   */
  missing: boolean
  /**
   * The camera is on a pig the turn's end left dying or badly hurt — the exe's
   * mode 15 or 16 (lib/game/hurtWatch.ts). Nothing drives anything, and any
   * key past half the watch ends it; the press is not read again, there being
   * no turn behind it.
   */
  watching: boolean
  /** The beat at the top of a turn — "START OF TURN, press any key". */
  starting: boolean
  /**
   * PIG SELECTION, mode 5 under the SELECT PIG option, after the beat above
   * (lib/game/battle/selection.ts). Nothing drives the pig: its own input
   * routine reads the side's word for the cursor and the pick
   * (lib/game/selectPig.ts, `selectionPass`), and the input layer hands it
   * over whole.
   */
  selecting: boolean
  /** The skill menu is up. */
  inventory: boolean
  /**
   * The pig has committed to a blow, or is watching what one did: from the FIRE
   * press through the swing or the flight to the last thing it threw going away,
   * and on through the beat after a kill.
   */
  locked: boolean
  /** A power gauge is filling — the fire key went down and has not come up. */
  charging: boolean
  /**
   * A GUIDED MISSILE is in the air. Its own set, because the walk keys FLY
   * it — the exe's battle input handler steers the shot parked on the pig
   * instead of driving the pig (0x494829) — and FIRE blows it up, as it does
   * anything else in the air (lib/game/guided.ts).
   */
  steering: boolean
  /** Something the pig threw is still LIVE. Its own set, because a second press
   * of the fire key is what sets it off where it lies — and being locked used to
   * swallow that press, so a grenade in the air could not be detonated. */
  armed: boolean
  /**
   * The camera a BLAST took is up — the exe's camera mode 2 after 51 SUICIDE
   * (lib/game/blastCamera.ts). Its own set, because in the wait it is the
   * camera the keys reach: the sights input runs while the aim-view key is
   * held (0x495275) and its mode-2 arm turns the view with the walk keys and
   * the stick (0x49647C). Nothing else is driven.
   */
  looking: boolean
  /** The aim-view key is down and what is in hand can use it. */
  sighting: boolean
  /** Whether what is in hand is looked DOWN in that view, the rifle or the
   * barrel cam (0x492DF1..0x492E54), rather than shown by the throw camera. */
  downBarrel: boolean
}

/**
 * What the WEAPON adds to the movement set — the composition play asked for:
 * "каждое оружие — свой контроллер; можно ведь комбинировать их, скажем movement +
 * melee или movement + gun?" Yes, and this is that table.
 *
 * A pig always has the movement set. On top of it, what is in its hands decides
 * which extra controls exist at all — and the one that matters here is the AIM
 * VIEW, because entering a set drops the driving keys, so a layer that has no aim
 * view must leave the key inert rather than stopping the pig for nothing. Play
 * found the bayonet doing exactly that, when the key was G: "G всё ещё стопорит на оружии штык."
 *
 * The engine agrees about the bayonet from the other end: 0x46a891 forces the aim
 * angle to zero for skills 3 BAYONET and 5 CATTLE PROD, so there is nothing for an
 * aim view to show. A blade is `movement + melee` and no more.
 */
export type WeaponLayer = 'none' | 'skill' | 'melee' | 'gun' | 'lob' | 'charge'

/**
 * Whether this layer has an aim SET — one where the walk keys POINT instead.
 *
 * It is the SET and not the view: the view key opens a camera for any hand
 * (lib/game/sights.ts `sighting`); only a weapon that aims turns the axes
 * over to it. The exe's `Pig::Aim` bails on `MayAct`, which is false with
 * nothing in hand, while the camera branch beside it does not.
 */
export const layerSights = (layer: WeaponLayer): boolean => layer === 'gun' || layer === 'lob'

/**
 * Whether the FIRE key does anything in this layer.
 *
 * `none` is the empty hand and nothing else, and play drew the line there: "пропуск
 * хода это не none — там есть реакция на f, а без оружия нет!" Right. SKIP TURN has
 * no weapon behind it and no aim view, but it is a skill in the hands and FIRE uses
 * it, exactly as FIRE uses anything else in them — so it gets a layer of its own rather
 * than being lumped in with holding nothing.
 */
export const layerFires = (layer: WeaponLayer): boolean => layer !== 'none'

/**
 * Which layer a skill brings. One list per kind, and the kinds are the three
 * tables the game already keys everything else off: the melee record
 * (`lib/game/melee.ts`), the projectile row (`projectile.ts`) and the lobbed row
 * (`grenade.ts`). Anything else — empty hands, SKIP TURN, a skill with no weapon
 * behind it — adds nothing to the movement set.
 */
export function weaponLayer(skill: number | null): WeaponLayer {
  if (skill === null) return 'none'
  if (meleeOf(skill)) return 'melee'
  // A PLANTED charge before a thrown one: TNT is a lobbed projectile in every
  // respect but the two that decide the control set — it has no gauge to hold and
  // no aim view to enter, because it goes at the pig's own feet
  // (lib/game/grenade.ts `isPlanted`). Its own layer is `movement + plant`.
  if (isPlanted(skill)) return 'charge'
  if (isLobbed(skill)) return 'lob'
  if (isGun(skill)) return 'gun'
  // A skill with no weapon behind it is still IN THE HANDS, and FIRE uses it: SKIP
  // TURN is the one the game always offers. Empty hands are the only `none`.
  return 'skill'
}

/**
 * Which set is live, in priority order.
 *
 * **The two at the top used to be exceptions inside other modes, and play called
 * that out: "там просто другой контроллер!"** They were right, twice:
 *
 * - the beat at the top of a turn was going to be a locked mode with a carve-out
 *   for "any key ends it". It is not — it is a set whose ONLY job is to take any
 *   key at all, and there is nothing to carve;
 * - the power gauge charging was a locked mode that let FIRE through as a special
 *   case. It is not that either: it is a set that reads the button coming UP and
 *   nothing else, which is exactly what the exe's own split does (0x493796 — the
 *   press starts the charge, the release throws).
 *
 * With both named, `locked` becomes what its name says: nothing gets through.
 */
export function modeOf(situation: Situation): ControlMode {
  // Above everything, because it outlives everything: a mission that is over is
  // over whatever the pig was in the middle of when the turn ended.
  if (situation.ending) return 'ending'
  if (situation.pregame) return 'pregame'
  // …and the opening drop under it: a mission cannot end while the squad is
  // still in the air, and the turn's own beat has not started counting yet.
  if (situation.dropping) return 'dropping'
  if (situation.missing) return 'missing'
  if (situation.watching) return 'watching'
  if (situation.starting) return 'starting'
  if (situation.selecting) return 'selecting'
  if (situation.inventory) return 'inventory'
  if (situation.charging) return 'charging'
  if (situation.steering) return 'steering'
  if (situation.armed) return 'armed'
  if (situation.looking) return 'looking'
  if (situation.locked) return 'locked'
  if (situation.sighting) return situation.downBarrel ? 'sights' : 'throwView'
  return 'battle'
}

/**
 * Whether this frame's input is ANYTHING at all — which is the whole of what the
 * beat at the top of a turn ends on. The exe's own three ways out of it are a
 * timeout, "digital input" and the pause button (0x4d8a2c): it does not care
 * which key, and neither does this.
 *
 * It exists because input is POLLED now (`input/battleInput.ts`). A poll runs
 * whether the player touched anything or not, so without this gate the beat is
 * resolved on the first frame of every turn and never seen. `verbs` is how many
 * one-shot presses arrived this frame — a held key shows up in `held` instead,
 * and either counts.
 *
 * **What the caller passes is what went DOWN this frame, not what is down** —
 * "press any key", and the press is the operative word. A key still held through
 * the handover of a turn is not a press, and letting one through meant ending a
 * turn with SKIP TURN ate the next pig's beat with the very same finger.
 */
export function wakes(held: Held, verbs: number): boolean {
  return (
    verbs > 0 ||
    held.walk !== 0 ||
    held.turn !== 0 ||
    held.aim !== 0 ||
    held.firing ||
    held.sighting ||
    held.idle
  )
}

const STILL: Intent = {
  walk: 0,
  turn: 0,
  walkKeys: false,
  pairs: NO_PAIRS,
  aim: 0,
  sighting: false,
  firing: false,
  fired: false
}

/** The four keys that walk the pig and step an open skill menu's cursor. */
export type CursorKey = 'walkForward' | 'walkBack' | 'turnLeft' | 'turnRight'

/** One step of the skill menu's cursor, in cells. */
export interface CursorStep {
  dx: number
  dy: number
}

/**
 * The steps a pass's PRESSES give the skill menu's cursor: up or down, then left
 * or right. A key held steps once, on the pass it went down; of a pair pressed on
 * one pass the first is taken, FORWARD or LEFT (0x493096..0x49328E).
 */
export function cursorSteps(pressed: (key: CursorKey) => boolean): CursorStep[] {
  const steps: CursorStep[] = []
  if (pressed('walkForward')) steps.push({ dx: 0, dy: -1 })
  else if (pressed('walkBack')) steps.push({ dx: 0, dy: 1 })
  if (pressed('turnLeft')) steps.push({ dx: -1, dy: 0 })
  else if (pressed('turnRight')) steps.push({ dx: 1, dy: 0 })
  return steps
}

/**
 * What the held set means in this mode.
 *
 * Every row is behaviour that already existed — gathered rather than invented:
 *
 * - **battle**: FORWARD and BACK walk, LEFT and RIGHT turn, ANGLE UP and ANGLE
 *   DOWN point the weapon — and with none of the walk keys down, the stick
 *   walks and turns.
 * - **sights**: the rifle and barrel cams' own arm (0x495B29,
 *   `weapons/fire/aim-view-input.md`). FORWARD LOWERS the aim and BACK raises it
 *   (0x495B83..0x495B95, 0x495C3E..0x495C4E), LEFT and RIGHT still turn the pig,
 *   and ANGLE UP and ANGLE DOWN do nothing: the arm never tests them.
 * - **throwView**: the throw camera over a weapon that aims. ANGLE UP and ANGLE
 *   DOWN aim (0x495883..0x49590A), LEFT and RIGHT turn the pig. FORWARD and BACK
 *   aim up and down as well where the exe's tilt the camera:
 *   https://github.com/senyaak/pigs-of-worldwar/issues/1434.
 * - **charging**: the fire key and NOTHING else. This set exists to watch the
 *   button come UP, which is the whole of what the gauge's own split needs
 *   (0x493796). It is not a lock with a hole in it.
 * - **armed**: the fire key and nothing else again, for the other reason — a
 *   second press sets off what is already in the air. Play found this one the
 *   moment `locked` stopped letting fire through: "пока граната летит — не могу
 *   взорвать её."
 * - **inventory**: nothing that is HELD does anything; the walk keys' presses
 *   step the cursor (`cursorSteps`).
 * - **starting**: nothing, because the caller never gets this far — the beat's own
 *   rule is that ANY input starts the turn and is then re-read in the set that
 *   follows, so `starting` is resolved away before the axes are asked for
 *   (`ui/battle.ts`). Held keys never produce a one-shot verb, so a set that
 *   swallowed them could not be ended by them: that is why the rule is
 *   "start and re-read" rather than "consume".
 * - **selecting**: nothing either — PIG SELECTION's keys are its own
 *   routine's (0x492660), which the input layer feeds the word
 *   (lib/game/selectPig.ts, `selectionPass`).
 * - **locked**: nothing at all.
 */
export function readControls(mode: ControlMode, held: Held): Intent {
  // The two sets whose only business is the fire button — and the aim VIEW is
  // not the fire button's to take away.
  //
  // Play: "она отменяется когда нажимаешь f — и вот тут должна переживать пока
  // зарядка идёт." The exe agrees and it is not a special case: the aim branch
  // is entered on the pad BIT alone (0x4928dc), `Pig::MayAct` going false only
  // picks a different arm of it — mode 0x12 rather than the rifle cam — and the
  // remembered camera is not restored until the bit goes UP (0x4928e5,
  // 0x492915). So the key still says what the camera is; what the set takes away
  // is the AXES, which is the exe's own `Pig::Aim` bailing on the same
  // `MayAct`.
  if (mode === 'charging' || mode === 'armed') {
    return { ...STILL, sighting: held.sighting, firing: held.firing, fired: held.fired }
  }
  // …and the blast camera's: the aim-view key and the four walk keys, which
  // turn and tilt the view while the key is held (lib/game/blastView.ts,
  // `lookByHand`), and nothing that drives a pig.
  if (mode === 'looking') {
    return { ...STILL, walk: held.walk, turn: held.turn, walkKeys: held.walkKeys, sighting: held.sighting }
  }
  // …and the missile's, which takes the WALK keys as well: they fly it, not
  // the pig (lib/game/battle/steer.ts). No aim and no aim view — the camera
  // is riding the missile.
  if (mode === 'steering') {
    return {
      ...STILL,
      walk: held.walk,
      turn: held.turn,
      walkKeys: held.walkKeys,
      pairs: held.pairs,
      firing: held.firing,
      fired: held.fired
    }
  }
  // …and `ending` beside them for the same reason `starting` is there: any input
  // resolves the beat and the axes are never asked for in it.
  if (
    mode === 'locked' ||
    mode === 'pregame' ||
    mode === 'inventory' ||
    mode === 'dropping' ||
    mode === 'missing' ||
    mode === 'watching' ||
    mode === 'starting' ||
    mode === 'selecting' ||
    mode === 'ending'
  ) {
    return { ...STILL }
  }
  // …and the stick is the sights' own: the rifle and barrel cams read it
  // on a pass no walk key is down (0x495E7A, lib/game/scopeStick.ts), so the
  // set says whether one is.
  if (mode === 'sights') {
    return {
      walk: 0,
      turn: held.turn,
      walkKeys: held.walkKeys,
      pairs: held.pairs,
      aim: 0 - held.walk,
      sighting: true,
      firing: held.firing,
      fired: held.fired
    }
  }
  if (mode === 'throwView') {
    return {
      ...STILL,
      turn: held.turn,
      walkKeys: held.walkKeys,
      aim: held.aim !== 0 ? held.aim : held.walk,
      sighting: true,
      firing: held.firing,
      fired: held.fired
    }
  }
  // …and the STICK walks and turns the pig here, whenever no walk key is
  // down — a pair that cancels included: the handler reads its bytes only
  // with no direction bit set (0x492D35, lib/game/stickDrive.ts). The pig's
  // hull or gun takes them as it takes the keys'.
  const drive = held.walkKeys ? { walk: held.walk, turn: held.turn } : stickDrive(held.stick)
  // The VIEW key still says what the camera is, whatever is in the hands —
  // the exe's aim branch is entered on the pad bit alone and its last arm,
  // the TR cam (0x492e7a), takes an empty hand, a blade and a charge alike;
  // what a hand that does not aim never gets is the SET above, so the axes
  // keep walking. Play, both halves: "нажатие g когда нельзя прицеливаться
  // всё ещё отменяет движение — БАГ" and "в оригинале вроде g всегда
  // работает" — the walk goes on, and the camera comes in over the shoulder.
  return {
    walk: drive.walk,
    turn: drive.turn,
    walkKeys: false,
    pairs: NO_PAIRS,
    aim: held.aim,
    sighting: held.sighting,
    firing: held.firing,
    fired: held.fired
  }
}

/**
 * What a one-shot key does. Named results rather than the action itself, because
 * the whole point is that the same key is a different verb per mode.
 *
 * `null` is a key that does nothing here, and there are several — a menu swallows
 * the turn key, a locked pig cannot open its inventory.
 */
export type Verb =
  | 'leaveMission'
  | 'jump'
  | 'choose'
  | 'cutChute'
  | 'openInventory'
  | 'closeInventory'
  | 'beginTurn'
  | 'cutMissedTurn'
  | 'cutHurtWatch'
  | 'holdSkipTurn'
  | 'action'
  | 'putAway'

/**
 * What a key does on its press. FIRE comes through here as well as through
 * `readControls`: a held key's press is a verb in the two sets where it is
 * one — SELECT in the skill menu and the knife of a canopy — and there the
 * caller spends it, so the weapon does not hear it (input/battleInput.ts).
 */
export function verbOf(mode: ControlMode, action: string): Verb | null {
  const aimView = mode === 'sights' || mode === 'throwView'
  // The mission is over: ANY key puts the battle away, and there is nothing else
  // left to do. The engine still decides whether it is early enough to ignore
  // (lib/game/endOfGame.ts, `HOLD_SECONDS`).
  if (mode === 'ending') return 'leaveMission'
  // The beat at the top of a turn: ANY key starts it, whatever the key is. The
  // caller then re-reads the same input in the set that follows, so nothing a
  // player does is swallowed.
  if (mode === 'starting') return 'beginTurn'
  // A side missing its turn: ANY key offers to cut the card, as the exe's
  // mode 3 takes any input but the pause bit (0x491085).
  if (mode === 'missing') return 'cutMissedTurn'
  // PIG SELECTION: no key is a verb. Its routine reads the word for its own
  // keys (0x492660), the input layer handing it over (lib/game/selectPig.ts).
  if (mode === 'selecting') return null
  // The camera on a hurt pig: ANY key offers to end the watch, as mode 16's arm
  // takes any input but the pause bit (0x491A37..0x491A43).
  if (mode === 'watching') return 'cutHurtWatch'
  // The pregame card: no key is a verb, its pass reads the word itself.
  if (mode === 'pregame') return null
  // Coming down: FIRE cuts every canopy in the air and NOTHING else answers
  // (0x490BEC, 0x49112C; `parachute/cut-inputs.md`). It is deliberately not
  // 'beginTurn' — the card belongs to the ground.
  if (mode === 'dropping') return action === 'fire' ? 'cutChute' : null
  if (mode === 'inventory') {
    // FIRE // SELECT takes the skill under the cursor and puts the menu away;
    // nothing fires it (0x4932E4..0x4934A6). ACTION // CANCEL shuts the menu
    // and leaves the pig the skill it had (0x4934B7..0x4934F3). WEAPONS MENU
    // itself does nothing once the menu is up: it opens only from another mode
    // (0x4929E3..0x492A1A), and the menu's own handler never tests its bit
    // (0x493020 read whole; `turns/kept-turn.md` § Choosing from the menu).
    if (action === 'fire') return 'choose'
    if (action === 'action') return 'closeInventory'
    return null
  }
  // A targeting view's walk keys are its pad, and ACTION still puts the weapon
  // away, which closes the view (0x4936D1..0x4936FD; `weapons/targeting.md`).
  if (mode === 'steering') return action === 'action' ? 'putAway' : null
  // The canopies are cut in START OF GAME and START OF TURN alone
  // (`parachute/notes.md` § The player can cut the canopy): a press in any of
  // these cuts nothing, a pig's canopy or a crate's.
  if (mode === 'locked' || mode === 'charging' || mode === 'armed' || mode === 'looking') return null
  // The aim view takes the jump away and nothing else: the exe reaches no jump
  // from its own input branch while the bit is down (0x4928dc).
  if (action === 'jump') return aimView ? null : 'jump'
  // …and ACTION is the door and the put-away on one key, which of the two being
  // where the pig stands (lib/game/battle/actionKey.ts). Down the sights only
  // the second is left: the door is the walking handler's (0x49293C), the
  // put-away the press handler's, which runs in either (0x491580 → 0x4936D1).
  if (action === 'action') return aimView ? 'putAway' : 'action'
  // The inventory cannot be opened from the aim view — play: "инвентарь работает
  // во время прицеливания", and it should not.
  if (action === 'skills') return aimView ? null : 'openInventory'
  /**
   * Ending a turn is a SKILL, and it goes in the pig's HANDS like any other.
   *
   * Play, twice: "закончить ход вообще можно только через умение", then "пропуск
   * хода должен применяться на стрелять — а не на выборе". So choosing 65 SKIP
   * TURN out of the menu only takes it in hand — the pig stands there thinking
   * about it — and the FIRE key is what applies it. Which also gives it a pose
   * like a weapon's, since that is what holding a skill means here.
   *
   * No key is bound to it: nothing but the menu and the dashboard's own button
   * reaches this.
   */
  if (action === 'endTurn') return 'holdSkipTurn'
  return null
}

/**
 * What a one-shot key of the PLAYER's does while the MACHINE plays the turn:
 * the canopy cut, and nothing else.
 *
 * The machine's turn is not the player's, so every other press is dropped
 * (input/battleInput.ts). The cut is the exception, because the battle reads
 * the player's own word beside the acting side's: while the computer acts it
 * gathers the player's word into a second one (`[exe]`
 * `parachute/cut-inputs.md` § 1, 0x4902FC..0x490325), and only a charge
 * building stops that (0x4902F0) — never in START OF GAME or START OF TURN,
 * where no charge ever builds (§ 2). Both arms test that second word for a
 * fresh FIRE as well as the acting one (0x490BFA..0x490C12, 0x49113A..0x491152)
 * and then cut every canopy on the pig list (0x490C14, 0x491154;
 * `parachute/notes.md` § The player can cut the canopy). So the player cuts
 * the canopies whichever side acts. The computer's own word never carries FIRE
 * in those modes (0x4415E5, cut-inputs.md § 1): its canopies come down uncut
 * unless the player presses.
 */
export function machineTurnVerb(mode: ControlMode, action: string): Verb | null {
  return mode === 'dropping' ? verbOf(mode, action) : null
}
