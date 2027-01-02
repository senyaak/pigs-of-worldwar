// The battle's own STATE: everything the frame remembers from one step to
// the next. It was thirty-odd `let`s in one closure; it is one object so that
// the phases of the frame (this folder) can each live in a module of their own.

import type { Aftermath } from '../aftermath'
import type { MapObject } from '../../formats/pog'
import { ClockHold } from '../clockHold'
import type { WatchedTarget } from '../replan'
import type { Carry } from '../doorway'
import type { EndOfGame } from '../endOfGame'
import type { Game, Pig } from '../game'
import type { HandRow } from '../handRow'
import type { HurtWatch } from '../hurtWatch'
import type { Building } from '../indoors'
import { TURN_ROW } from '../handRow'
import { createLocomotion } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import type { MissedTurn } from '../missedTurn'
import type { DoorSkill, Order } from '../orders'
import type { PregameItem } from '../pregameCard'
import type { PressCut } from '../pressCamera'
import type { PressView } from '../pressView'
import type { Selection } from '../selectPig'
import { freshClockLatch } from '../sargeMultiplayer'
import type { ClockLatch, NationLines } from '../sargeMultiplayer'
import { noHints, noTally } from '../sergeant'
import type { HintLatches, TurnTally } from '../sergeant'
import type { Target } from '../targets'
import type { TerrainQuery } from '../terrain'
import type { WalkAway } from '../walkAway'
import type { ActionPress } from './actionKey'
import { ArmsPose } from './armsPose'
import { noTurnTick } from './clockTick'
import type { TurnTick } from './clockTick'
import type { MineLay } from './mineLay'

/** A pig walking home and one it met, or it or a vehicle and a piece of scenery, by
 * their ids. */
export type HomePair =
  | `${Pig['id']}:${Pig['id']}`
  | `${Pig['id']}:piece ${Target['id']}`
  | `hull ${Building['id']}:piece ${Target['id']}`

export interface BattleState {
  /** Whether the machine plays this turn (`BattleCore.computer`) — LATCHED at
   * the turn's start (`focus`), not re-asked every frame: whose
   * hands a turn is in is decided when it is handed over, so a mid-turn flip
   * of the predicate (`pow.hotseat`) waits for the next turn. Play's call. */
  machineTurn: boolean
  /** The JUMP key, latched for the step that answers it. */
  jumpRequested: boolean
  /** FIRE while somebody is coming down: every canopy goes
   * (lib/game/battle/handover.ts). */
  cutRequested: boolean
  /** The ACTION key, latched the same way the jump is: it is answered inside
   * the step rather than wherever the input happened to be read
   * (lib/game/battle/actionKey.ts). Null for no press. */
  actionRequested: ActionPress | null
  /** The door asked for, by the ACTION key or by the computer
   * (lib/game/battle/doors.ts). */
  doorRequested: boolean
  /** The mount the computer's door request names, latched for the step that
   * answers it as the key is: the door scan's `[pig+0x314]` for 61,
   * `[pig+0x310]` for 60 (lib/game/battle/doors.ts, `askDoor`). Null for none. */
  doorInto: Building | null
  /** …and the mount a climb is going into, until the clip ends: the IN arm's
   * `[pig+0x170]` (0x469FB4, 0x46A2BB), already listed on it
   * (lib/game/battle/doors.ts, `climbInto`). Null with no climb in. */
  climbingInto: Building | null
  /** The pig part-way through the getting-IN clip, or null. It is not inside yet
   * — the clip has to run first (`INOUT_CLIP`, lib/game/buildings.ts) — and until
   * it has, nothing drives it and the turn cannot end. */
  climbing: Pig | null
  /** The climb in has been THROWN by another pig's plain landing: the climber
   * drops in the flying clip, back in the physics, and goes in once it has
   * landed and got up (lib/game/battle/doorCut.ts, `objects/climb-thrown.md`). */
  climbThrown: boolean
  /** What is left, in seconds, of the one exe step after a blast swept the
   * acting pig, in which its damage has not yet been delivered and a door press
   * is still taken (lib/game/battle/doorCut.ts, `objects/climb-hit.md` § The
   * press the step after the blast is taken). 0 with none. */
  blowInFlight: number
  /** The door's skill in hand while its clip runs, in or out: 60 for a
   * vehicle, 61 for a building (`Pig::SetWeapon` at the door button,
   * 0x492F6C..0x492F84). The clip's end shoots it, which lets the turn clock
   * go (0x47361D → 0x479FAF, `turns/clock-hold.md` § The door button). Null
   * with no door clip running. */
  doorSkill: DoorSkill | null
  /** What the acting pig had chosen last frame — a change is what brings a
   * weapon out. */
  holding: number | null
  /** The seat's two pacing clocks (lib/game/ai.ts): how long the GET READY
   * card has hung, and how long the hands have been free since the last
   * order — both reset at every handover. */
  cardSeconds: number
  mullSeconds: number
  /** What the hands last took — a finished WALK chains straight into the
   * next corner of the route, no mull: the pause between thoughts is
   * theatre, the pause between strides of ONE plan was a stutter (play:
   * "ходил рывками"). */
  lastOrder: Order['kind'] | null
  /** The brain's half of the late drop's gate as its last decision left it
   * (lib/game/brainPort.ts, `Decision`): false until the turn's first
   * decision. */
  lateDroppable: boolean
  /** …and the brain's half of the re-plan's, the target it watches
   * (`Decision.replan`; lib/game/replan.ts). */
  replan: WatchedTarget | null
  /** The last ask was a re-plan, so the arm is owed on the next exe frame, with
   * no mull before it (0x44423C). */
  armOwed: boolean
  /** The exe frame of the last ask (lib/game/replan.ts, `executorCall`), or null
   * before the turn's first. */
  askedOn: number | null
  /** The exe has crashed on this step (lib/game/exeFault.ts): nothing of the
   * battle is stepped again (lib/game/engine.ts). */
  faulted: boolean
  /** Whether the opening drop was still running LAST step. The FIRST turn's
   * card goes up the frame this falls (`announceTurn`); every later one goes
   * up in `handOver`, or, on a turn something comes down on, the frame
   * `arriving` falls. */
  wasDropping: boolean
  /** The battle has started (lib/game/battle/opening.ts). */
  opened: boolean
  /** START OF GAME waits for a still world before the first turn's card goes up:
   * the battle started with a generated level's pigs not landed yet
   * (lib/game/battle/openingWait.ts). */
  openingWaits: boolean
  /** The PREGAME CARD while it stands, by the item lit: the exe's mode 0
   * (lib/game/battle/pregame.ts). Null in every other battle and once PLAY
   * THIS LEVEL is taken. */
  pregame: PregameItem | null
  /** `[game+0x535]`: a crate that waited for its handover, or a pig from off the
   * field, has come down at the top of a turn, and the next turn to be played waits
   * for a still world before its card goes up (lib/game/battle/arrival.ts). */
  arriving: boolean
  /** …how long the world has stood still for that wait, or the opening's, in seconds… */
  arrivalStill: number
  /** …how long the camera has been on the pig it is on, in seconds… */
  arrivalHop: number
  /** …and the crate it is on instead, down to where it lands. */
  crateLook: { id: MapObject['id']; look: Aftermath } | null
  /** The beat after a kill: the camera stays on the spot. */
  aftermath: Aftermath | null
  /** …and the beat at the END of a turn: the exe's mode 13, the wait for
   * everything to stop, and its mode 14, the same after a dying. Nobody is
   * driving and anyone in the water is swimming out (lib/game/walkAway.ts). */
  walkAway: WalkAway | null
  /** …and the same mode 13 in the MIDDLE of a turn: a doused jetpack's pilot
   * falling into the water, or a let-go one down on dry ground, after which
   * the turn goes on (lib/game/battle/wade.ts). */
  wade: WalkAway | null
  /** …and the same mode 13 again with the turn kept: the settle beat a crate
   * or medal of the pig's drop point opens, and a way out of a vehicle
   * (lib/game/battle/settleBeat.ts). */
  settle: WalkAway | null
  /** `[game+0x517]` raised in a door's mode 11 (0x49545B): the settle beat
   * opens when the clip is over (lib/game/battle/settleBeat.ts). */
  settleOwed: boolean
  /** …and MODE 3, a side missing its turn: the card is up and nothing plays
   * until the next side's handover (lib/game/battle/missedTurn.ts). */
  missed: MissedTurn | null
  /** A turn that is PLAYED is about to begin: the new-turn block's flag
   * `[game+0x4F8]`, raised with the battle's first card (0x490D0F) and at the
   * handover (0x48F857), but not for a turn missed (0x48F90A) or lost (0x48F837),
   * and cashed the first frame START OF TURN is over (0x48FE16;
   * lib/game/battle/turnPass.ts, `newTurnBeat`). */
  newTurn: boolean
  /** …and MODES 15 AND 16 at the end of a turn: the camera on a pig the turn
   * left dying, or under twenty points, until its watch is over — then mode
   * 14's wait after a dying, the pass again after a hurt pig
   * (lib/game/battle/hurtWatch.ts). */
  hurtWatch: HurtWatch | null
  /** …and MODE 5, PIG SELECTION, under the SELECT PIG option: set as the
   * turn's card goes up and standing once it is over, until the side's pig
   * is taken (lib/game/battle/selection.ts). */
  selection: Selection | null
  /** Camera mode 3's subject (lib/game/passCamera.ts): the pig the turn's end
   * last put the camera on, dead or badly hurt (0x49780B..0x497821), which it
   * stays through its dying and the wait after it, body gone or not, until the
   * pass finds the next, the sergeant speaks or the next turn starts; the pig
   * that reacts while he does (0x497917); each survivor the ending's tour
   * comes to (0x490F70); a pig coming in from off the field (0x4973FE); and the
   * pig a round has hit (lib/game/battle/hitCamera.ts). */
  visited: Pig | null
  /** The one of those that lay dead as the round's hit put the camera on it, the
   * mode not up before (`Visited.lying`). */
  hitLying: Pig | null
  /** …and the one past that: the MISSION being over, the exe's mode 2
   * (lib/game/endOfGame.ts). Once this is set nothing ever clears it — a battle
   * that has ended has ended, and what happens next is whoever is presenting it
   * putting it away. */
  ending: EndOfGame | null
  /** Whether the ending has already asked to be put away, so it asks once. */
  ended: boolean
  /** The acting pig of the ending (lib/game/game.ts, `pigAtTheEnd`), whom the
   * winners beside it turn to (lib/game/battle/dress.ts, `dressEnding`). */
  endingPig: Pig | null
  /** A key pressed during the ending, latched for the step the way the jump is. */
  leaveRequested: boolean
  /** The script steps owed to what has broken, in the order it broke, and not
   * run until it has finished breaking. One animation at a time.
   *
   * A LIST, because one blast can break several things, and the exe runs every
   * one's command from its own break handler (0x48d972) — a single slot kept
   * the last of them and dropped the rest, which left a group such as MASHED's
   * five bridge pieces waiting on partners that were already gone
   * (lib/game/script.ts). */
  pending: { id: number; y: number }[]
  /** The pig on its way back OUT of a mount, playing the last of the clip going
   * in plays whole (lib/game/doorway.ts), and the mount it comes out of: the two
   * classes let go of it differently. */
  leaving: { pig: Pig; from: Building } | null
  /** …and what the door is adding to its position this frame, either way. */
  carry: Carry | null
  /** The footing a pig going IN is leaving behind, kept whole for the door to
   * hand back — the glide's own end is the middle of a box and is not it. */
  doorstep: LocomotionState | null
  /** Whether the weapon in hand has been USED, and so the turn is over as soon
   * as the world it disturbed goes quiet (lib/game/spend.ts). */
  spent: boolean
  /** The clock has run out this turn, the exe's `[game+0x4F9]`: up from the
   * first run-out, whichever way the turn goes on, to the handover (0x4901A4,
   * 0x49015F; 0x48F66A), so its sound and its camera come once. */
  clockOut: boolean
  /** What a run-out in a mine's clip leaves up through the four seconds after it,
   * the exe's `[game+0x517]` and `[game+0x518]` (0x49004E, 0x4901E3): the end of a
   * jump in them is the turn's, launched or not. A door lowers it (0x49432E..0x494340;
   * lib/game/battle/runOut.ts). */
  endsWithMove: boolean
  /** The mine being laid, from its press to the step after its clip's end, and
   * whether that end owes the pig four seconds (lib/game/battle/mineLay.ts). */
  mineLay: MineLay | null
  /** The press flag `[game+0x45D]` a late first mine leaves up with another in the
   * hand: where `clock` stood as the pig was handed back. The next step presses
   * by itself (lib/game/battle/mineLay.ts). Null while it is down. */
  mineAgainFrom: BattleState['clock'] | null
  /** The look above the pig the camera mode the turn ended in left, 4096ths:
   * mode 4's after a weapon the turn's end put away or a RIFLE BURST's
   * hit, else none (lib/game/battle/endTurnCamera.ts, lib/game/battle/hitCamera.ts,
   * lib/game/passCamera.ts). */
  leftLook: number
  /** The skill the menu has fired, 53 or 55, until this step's fire answers it
   * (lib/game/battle/menuFire.ts). */
  menuFire: Pig['holding']
  /** The turn clock's hold, the exe's `[game+0x4D8]` (lib/game/clockHold.ts):
   * raised by a press of FIRE and by the end of a turn, let go at the shot of
   * a skill that keeps the turn, and at the handover. */
  clockHold: ClockHold
  /** …and the clock's tick, its last fifteen seconds heard
   * (lib/game/battle/clockTick.ts). */
  clockTick: TurnTick
  /** Mines laid THIS TURN, the acting pig's `[pig+0x181]` (0x47B2E6, zeroed as the
   * turn ends, 0x467ED2): what empties the hand on the second, and forces its four
   * seconds (lib/game/battle/mineLay.ts). */
  minesLaid: number
  /**
   * **A planted charge's wait is running**, the exe's `[game+0x519]`: raised
   * by the arm that cuts the turn's clock to the wait (0x494627, beside
   * 0x4945C9..0x4945F7), lowered only at the turn's end (0x49466B,
   * `Game::NextTurn` 0x48F51B; `turns/kept-turn.md` § `[game+0x519]`). The
   * skill menu does not open while it is up (0x492A36, lib/game/battle/view.ts
   * `menuShut`), and the computer's charge arm stands (0x44627B,
   * lib/game/chargeArm.ts).
   */
  chargeWait: boolean
  /** The press flag `[game+0x45D]` as a computer's blow from a vehicle leaves
   * it: up, and the turn held (lib/game/battle/vehicleBlow.ts). */
  blowPressed: boolean
  /** `[ai+0x460]` after that blow: the computer answers nothing more this turn
   * (0x44152E), the press flag let go of or not. */
  blowAnswered: boolean
  /** `[game+0x536]`: 58 or 59 has been fired this battle, by anybody
   * (0x494208), or the skip-turn ladder has handed out its air strikes
   * (0x4972F9); only a new game lowers it (`skills/crate-makers.md`). The
   * computer's price for 58 and 59 reads it (lib/game/specialPrice.ts). */
  airCalled: boolean
  /** Which of mode 4's two rows the turn has left in force — what a ridden
   * guided missile is watched from (lib/game/handRow.ts). */
  handRow: HandRow
  /**
   * How many weapons have been used this turn — the exe's `[gameMode+0x334]`,
   * and the whole of what the training ground's "you did nothing" line hangs on
   * (lib/game/tutorial.ts, `WASTED_TURN_LINE`).
   *
   * Three sites, all of them the exe's: the fire dispatcher increments it
   * (0x493E7A), the handover zeroes it but only from 1 or less (0x48F50C), and
   * the line itself writes **2** — which is the one value the reset refuses, so
   * it is said once a level.
   *
   * The exe also drops the line while the sergeant is still talking
   * (`0x43BB10`), and that half is NOT here: the engine has no speech, and the
   * clock running out is a moment nobody is being spoken to anyway. The listener
   * keeps its own guard (`ui/battle.ts`); what diverges is only that the exe
   * would let a dropped line come round on a later turn.
   */
  weaponUses: number
  /** Seconds left of the getting-it-out clip. */
  readying: number
  /** Whether the water has the aim pose off the acting pig's arms
   * (lib/game/battle/armsPose.ts). */
  armsPose: ArmsPose
  /** The acting pig's frame-by-frame state. Reset whenever the acting pig
   * changes or is warped. */
  loco: LocomotionState
  /**
   * WHAT THE SERGEANT'S END-OF-TURN REMARK IS DECIDED BY: the deaths at the exe's
   * death sites, and what its turn-end pass found. The two halves are cleared at
   * different moments, and the first outlives a turn that is missed
   * (lib/game/sergeant.ts, `TurnTally`).
   */
  tally: TurnTally
  /** The sergeant's own rotation, one counter a section — the exe steps its
   * byte after the call and wraps past eight (0x498402), so the lines come
   * round in order rather than at random. */
  sargeLines: Map<number, number>
  /** The sergeant's two hints, each said its first time once a battle — the
   * exe's `[game+0x53A]` and `[game+0x53B]` (lib/game/sergeant.ts,
   * `sargeHint`). */
  sargeHints: HintLatches
  /** The clock's line in a game of more than one player: said this turn, and
   * the next of its sixteen (`[game+0x539]`, `[game+0x540]`;
   * lib/game/sargeMultiplayer.ts). */
  sargeClock: ClockLatch
  /** Each side's place in its nation's praise and commiseration, by side —
   * `[side+0x105]` and `[side+0x104]`, made with the side. */
  sargeNations: Map<number, NationLines>
  /** The end-of-turn remark's "already spoken" byte, `[game+0x538]`: raised
   * by the praise at the top of a turn in a game of more than one player
   * (0x4982D2), lowered by the handover (0x48F759). */
  sargeSpoken: boolean
  /** Whether the skill menu is up — the exe's mode 10 against normal mode 6,
   * which the clock's line tells apart (0x491753). The renderer's poll. */
  skillMenu: boolean
  /** The whole hundredth of the battle clock the open menu's builds are counted
   * from, `[game+0x4C0]` (lib/game/battle/menuGate.ts). */
  menuBuilt: number
  /**
   * The beat the sergeant's remark holds, between the wait at the turn's end
   * and the handover — the exe's mode 13 once more (0x4978CD), whose wait
   * holds while the wav plays (0x4952F5..0x495303), here with a floor under it
   * (`SARGE_FLOOR`, lib/game/sergeant.ts).
   *
   * `reacting` is the pig wearing the remark's reaction and standing about
   * through the beat (lib/game/turnReact.ts, `remarkPig`); null when nobody
   * on the acting side is left to (0x4978F1). The camera is on it, in mode 3
   * (0x497917, 0x497926; `visited`).
   */
  sarge: { floor: number; reacting: Pig | null } | null
  /** Whether the SERGEANT is still talking — the scene's poll, the same road
   * the firing bark's takes (contracts/sound.ts). The rules ask `sargeUp`
   * (lib/game/battle/sargeVoice.ts). */
  sargeSpeaking: boolean
  /** …and whether a line of his was asked for since this frame began, which
   * the poll cannot know yet (lib/game/battle/sargeVoice.ts). */
  sargeAsked: boolean
  /** Whether SPEECH is switched on — the pause menu's switch, the sound
   * manager's byte `[[0x51BBD4]+0x18]` (written 0 and 1 by the pause's two arms,
   * 0x4923E1 and 0x492529, `frontend/escape-and-pause.md`). The scene's poll,
   * like the one above. */
  speechOn: boolean
  /** Whether the JETPACK had the acting pig as of the last frame — the frame
   * it stops is the frame the walk gets it back (lib/game/battle/ride.ts). */
  riding: boolean
  /** The PRESS VIEW, camera mode 0x10, while it holds: a mine, a charge or a
   * hero or scout skill pressed, and the pig acting it out
   * (lib/game/pressView.ts). Null otherwise. */
  press: PressView | null
  /** Where the end of a pause cut the press view's camera to, and it has stood
   * since (lib/game/battle/cameraBack.ts). Null until one does, and again from
   * the next weapon used; it outlives `press`, because 51 and
   * 56 open their blast's camera from where the press view left it
   * (lib/game/blastCamera.ts). */
  pressCut: PressCut | null
  /** The press was under way as the pig being played was last hurt, which calls it
   * off before its blow is heard (lib/game/battle/endTurnCamera.ts). */
  pressedAtHurt: boolean
  /** The camera stays on the pig and off the spot a blow's wait is on: the end of this
   * turn put a weapon away (lib/game/battle/endTurnCamera.ts), or what burst was the
   * pack of a pilot who had let it go (lib/game/battle/listeners.ts). */
  spotUnseen: boolean
  /** How many pauses have given the camera back this battle
   * (lib/game/battle/cameraBack.ts). */
  cameraReturns: number
  /** When a pig walking home may next throw each pig it has met, by the pair and
   * on `clock` (lib/game/battle/homeThrow.ts). */
  homeTouches: Map<HomePair, BattleState['clock']>
  /** The battle clock `[0x520878]`, hundredths of a second since the battle
   * began, run in every mode (`scale/frame-rate.md`): what the computer's
   * jetpack times its let-go by (lib/game/jetpackArm.ts). */
  clock: number
  /** Where `clock` stood as `Game::NextTurn` last began. The exe's own restarts there
   * (0x48F4E5): what goes by the turn's clock reads the difference. */
  turnFrom: BattleState['clock']
}

export const createState = (
  game: Game,
  query: TerrainQuery,
  computer: (side: number) => boolean
): BattleState => ({
  machineTurn: computer(game.players.indexOf(game.currentPlayer)),
  jumpRequested: false,
  cutRequested: false,
  actionRequested: null,
  doorRequested: false,
  doorInto: null,
  climbingInto: null,
  climbing: null,
  climbThrown: false,
  blowInFlight: 0,
  doorSkill: null,
  holding: null,
  cardSeconds: 0,
  mullSeconds: 0,
  lastOrder: null,
  lateDroppable: false,
  replan: null,
  armOwed: false,
  askedOn: null,
  faulted: false,
  wasDropping: true,
  opened: false,
  openingWaits: false,
  pregame: null,
  arriving: false,
  arrivalStill: 0,
  arrivalHop: 0,
  crateLook: null,
  aftermath: null,
  walkAway: null,
  wade: null,
  settle: null,
  settleOwed: false,
  missed: null,
  newTurn: true,
  hurtWatch: null,
  selection: null,
  visited: null,
  hitLying: null,
  ending: null,
  ended: false,
  endingPig: null,
  leaveRequested: false,
  pending: [],
  leaving: null,
  carry: null,
  doorstep: null,
  spent: false,
  clockOut: false,
  endsWithMove: false,
  mineLay: null,
  mineAgainFrom: null,
  leftLook: 0,
  menuFire: null,
  clockHold: ClockHold.Down,
  clockTick: noTurnTick(),
  minesLaid: 0,
  chargeWait: false,
  blowPressed: false,
  blowAnswered: false,
  airCalled: false,
  handRow: TURN_ROW,
  weaponUses: 0,
  readying: 0,
  armsPose: ArmsPose.Up,
  loco: createLocomotion(query, 0, 0, 0),
  tally: noTally(),
  sargeLines: new Map<number, number>(),
  sargeHints: noHints(),
  sargeClock: freshClockLatch(),
  sargeNations: new Map(),
  sargeSpoken: false,
  skillMenu: false,
  menuBuilt: 0,
  sarge: null,
  sargeSpeaking: false,
  sargeAsked: false,
  speechOn: true,
  riding: false,
  press: null,
  pressCut: null,
  pressedAtHurt: false,
  spotUnseen: false,
  cameraReturns: 0,
  homeTouches: new Map(),
  clock: 0,
  turnFrom: 0
})
