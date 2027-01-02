// What the battle hears on its own bus.

import { beginAftermath, watchAftermath } from '../aftermath'
import { JETPACK_EFFECT_ID } from '../blast'
import { BOG_EFFECT_ID } from '../breakable'
import { ClockHold, holdAfterShot } from '../clockHold'
import { dispatchedAtOnce } from '../corpses'
import { handling } from '../events'
import type { Pig } from '../game'
import { drawnRow } from '../handRow'
import { DecoyGoes } from '../hide'
import { SKILL } from '../skills'
import { listenAttackCut } from './attackCut'
import { climbingIn } from './bodies'
import type { BattleCore } from './core'
import { ShovedFrom, dropAndShove } from './dropAndShove'
import { listenDoorCut } from './doorCut'
import { listenEndTurnCamera } from './endTurnCamera'
import { takenFromMenu } from './menuFire'
import { listenSarge } from './sargeVoice'
import { beginSettle } from './settleBeat'
import { beginWade, pilotDown } from './wade'

// The battle LISTENS to its own weapons for the two things that stop a turn.
// A blow does not decide that a turn ends; the OBJECT breaking does, which is
// where the exe hangs it too (0x48d750), and every weapon simply announces.
export const listen = (core: BattleCore): void => {
  const { game, scenery, effects, walkHome, emit, everyone, state } = core
  // The camera as the turn ends, ahead of all that changes what it reads.
  listenEndTurnCamera(core)
  // …and a door clip a hurt or a landing cuts short (lib/game/battle/doorCut.ts).
  listenDoorCut(core)
  // …and what is under way of a press (lib/game/battle/attackCut.ts).
  listenAttackCut(core)
  listenSarge(core)
  const sideOf = (pig: Pig): number => game.players.findIndex((player) => player.pigs.includes(pig))
  /** A death at a death site, `[0x537F18]` on the acting side and `[0x537F14]` on any
   * other. */
  const atSite = (dead: Pig): void => {
    if (game.currentPlayer.pigs.includes(dead)) state.tally.sites.own++
    else state.tally.sites.foes++
  }
  core.bus.on(
    handling({
      killed: ({ pig, gibbed, crushed, noShore }) => {
        const dead = everyone().find((one) => one.id === pig)
        if (!dead) return
        // A body the dispatcher takes at once is a death SITE's, counted there and
        // then (0x467CFE, 0x46D064, 0x46D88D, 0x473105; lib/game/sergeant.ts,
        // `TurnTally`). Any other lies until its dying: in the water that is a site's
        // too (`dying`, below), on land the turn-end pass finds it and counts it
        // (lib/game/battle/hurtWatch.ts, `turnEndPass`).
        if (dispatchedAtOnce(gibbed === true, crushed === true, noShore) !== null) atSite(dead)
        // A pig with no shore in reach steps the side counters alone: its arm calls
        // no kill handler, so it is nobody's kill (`damage/kill-handler.md` § The
        // deaths that reach none of them, 0x4730D5..0x4731F5; lib/game/noShore.ts).
        if (noShore !== undefined) return
        // …and the acting pig's own kills and damage dealt
        // (lib/game/scoreboard.ts, 0x467E11..0x467E38).
        core.scoreboard.killed(game.currentPig, sideOf(game.currentPig), sideOf(dead), dead.health)
      },
      // Every hurt is credited to the acting pig when the hurt one is of
      // another side (lib/game/scoreboard.ts, 0x467C10..0x467C38).
      hurt: ({ pig, amount }) => {
        // `Pig::TakeDamage`'s arm, on every hurt but one of exactly 0
        // (0x467BD6..0x467C02, `damage/hit-cancels-attack.md`): the count of
        // frames outside the box starts again (0x467BF4, lib/game/walkHome.ts). What it
        // calls off of a press is lib/game/battle/attackCut.ts.
        walkHome.hurt(pig)
        const hurt = everyone().find((one) => one.id === pig)
        if (!hurt) return
        core.scoreboard.hurt(game.currentPig, sideOf(game.currentPig), sideOf(hurt), amount)
      },
      // **A BLOW ON THE ACTING PIG ENDS ITS TURN — the mine's answer.**
      // Play asked whether treading on one closes the turn ("вроде в оригинале
      // да"), and the tread path does not: it makes a projectile and clears the
      // tile, and no handover is anywhere in it. The rule is one level down, in
      // `Pig::TakeDamage` itself — 0x467c56 reads the routine's second argument
      // a second time and, when it is **0** and the pig being hurt is the one
      // being played, calls `Game::EndTurn` (0x494430). Every weapon path passes
      // 0; a status tick, a hard landing and a drowning pass something else,
      // which is what `blow` on the event carries (lib/game/events.ts). So the
      // mine ends the turn through the BLAST it sets off, not through the foot
      // that found it — and so does a pig's own grenade at its own trotters.
      //
      // Health does not come into it: the arm sits above the death checks and
      // one point is enough. It is a `spent` like a weapon's, cashed on the
      // quiet below, so the blast plays out and the pig is thrown before the
      // turn goes.
      damaged: ({ pig, blow }) => {
        if (!blow || pig === undefined) return
        // A blow stops a pig walking home, and it stands the wait again
        // (0x467C47..0x467C50, lib/game/walkHome.ts).
        walkHome.struck(pig)
        if (pig !== game.currentPig.id) return
        state.spent = true
        // `Game::EndTurn` raises the turn clock's hold (0x4944B0): the clock
        // stands from this blow, whatever the shot before it let go.
        state.clockHold = ClockHold.Up
        // …and it is mode 13 from this blow on in the exe, so the line no longer
        // holds this pig: its own blast can throw it past (`terrain/boundary.md`).
        state.loco.heldAtLimit = false
      },
      // **AND ON THE TRAINING GROUND THE FLOOR ENDS IT, WHATEVER THE CAUSE.**
      // The next arm of the same routine (0x467c76, `damage/training-floor.md`
      // in the disasm repo): a pig that cannot die pays with its turn instead,
      // if it is the one being played. Water, a fall and the poison pass no
      // `blow`, so this is the only thing that costs them a turn.
      spared: ({ pig }) => {
        if (pig !== game.currentPig.id) return
        state.spent = true
        // …through the same `Game::EndTurn` (0x467C9D), which raises the hold.
        state.clockHold = ClockHold.Up
        state.loco.heldAtLimit = false
      },
      // **THE SHOT LETS THE TURN CLOCK GO** for a skill whose record has no
      // wait and does not watch the hurt (`Pig::Shoot`'s head, 0x479FAF;
      // lib/game/clockHold.ts).
      shot: ({ skill }) => {
        state.clockHold = holdAfterShot(state.clockHold, skill)
      },
      // **A CRATE THE MAP SCRIPT DROPS HOLDS THE CLOCK UNTIL IT IS DOWN**: the
      // move-to-objective arms raise the hold (0x4A7A5F, 0x4A7CB1), and the
      // crate's landing or a touch lets it go, whoever raised it (0x466421,
      // 0x46651C; lib/game/crateClock.ts).
      crateHeldClock: () => {
        state.clockHold = ClockHold.Up
      },
      crateFreedClock: () => {
        state.clockHold = ClockHold.Down
      },
      // **A PLAIN LANDING ASKS WHO IT LEFT ON NOTHING OR PRESSED INTO SOMETHING**,
      // every pig on the map, and a pig moved opens the settle beat
      // (0x470B20..0x470B2F; lib/game/battle/dropAndShove.ts). Not the fall a pig
      // pressed the door in: the IN arm clears its `[pig+0x1FD]` (0x46A292), so it
      // lands through nothing.
      landed: ({ pig, dropped }) => {
        const climber = pig === game.currentPig.id && climbingIn(core, game.currentPig)
        if (!dropped && !climber && dropAndShove(core, pig, ShovedFrom.Landing)) beginSettle(core)
      },
      // **A JETPACK THE WATER PUT OUT KEEPS THE TURN**: no blast and no
      // `Game::EndTurn` in the douse; mode 13 goes on until the pilot lands
      // in the water, which hands it back to the player there
      // (lib/game/battle/wade.ts, `weapons/jetpack-doused.md`).
      pilotDoused: ({ pig }) => {
        beginWade(core, pig)
      },
      // **A JETPACK THAT COMES DOWN WITH ITS PILOT ON ENDS THE TURN**: the
      // destructor calls `Game::EndTurn` when the pilot is the acting pig
      // (0x434F81) — not the press, which keeps it (lib/game/spend.ts). The
      // same three writes as a blow's `Game::EndTurn` above.
      pilotThrown: ({ pig }) => {
        if (pig !== game.currentPig.id) return
        state.spent = true
        state.clockHold = ClockHold.Up
        state.loco.heldAtLimit = false
      },
      // **A PILOT THAT LET GO KEEPS THE TURN** once it is down
      // (`weapons/jetpack-let-go.md` § The turn; lib/game/battle/wade.ts).
      pilotLanded: ({ pig, wet }) => {
        pilotDown(core, pig, wet)
      },
      // …and one thrown off a pig, or fallen past a side, keeps it too: neither
      // 0x4717D0 nor 0x471A10 calls a turn routine, and the pig under it is
      // another's (`parachute/object-landing.md` § The pig under).
      pilotFallen: ({ pig }) => {
        beginWade(core, pig)
      },
      // **CHOOSING 50 OUT OF THE MENU DRAWS IT**, the same skill in hand or
      // not: SELECT takes it in hand (0x49339E → 0x493BB0(1)), whose
      // `Pig::ReadyWeapon(1)` puts the pack back on the back (event 45,
      // 0x474674) — what a pilot down on dry ground needs before it can fly
      // again (`weapons/jetpack-let-go.md`, lib/game/jetpack.ts `drawn`).
      // The same draw stamps mode 4's thrown row (0x493C89, lib/game/handRow.ts),
      // which the battle's hands see only when the skill in hand changes.
      //
      // …and 53 MEDIC and 55 HIDE go off there and then (0x4935E3;
      // lib/game/battle/menuFire.ts).
      chose: ({ skill }) => {
        takenFromMenu(core, skill)
        if (skill !== SKILL.JETPACK) return
        core.jetpack.drawn(game.currentPig)
        state.handRow = drawnRow(skill, state.handRow)
      },
      // A HIDE decoy that wore out with nothing left over goes in the break
      // handler's grey smoke, effect 0x3E (0x48D909, lib/game/hide.ts), and one
      // that passed a left-over on in the small dark puff, effect 6 (0x48D8D3).
      revealed: ({ broke }) => {
        if (broke === undefined) return
        if (broke.goes === DecoyGoes.Smoke) effects.broke(broke.at)
        else effects.dark(broke.at)
      },
      broke: ({ target, at, bog, worn, unwatched }) => {
        // A different effect from the hit, and the one play remembers as smoke; the
        // outhouse's alone is another (0x48D850).
        if (bog) effects.blast(at, BOG_EFFECT_ID)
        else effects.broke(at)
        scenery.remove(target)
        // The turn stops here and the camera stays on the spot. What comes
        // next — a crate under a canopy, most of the time — is watched from the
        // same wait (lib/game/aftermath.ts). It is the wait after a weapon's use
        // (`turns/aftermath.md`), so a piece that wears out by itself begins none, nor one
        // a crate's blast broke (lib/game/crateBlast.ts).
        if (worn !== true && unwatched !== true) state.aftermath = beginAftermath(at)
        // …and its own command, which is the last thing the exe's break handler
        // does (0x48d972). This is what drops the next crate in — but NOT YET:
        // the dummy has to finish coming apart before the crate starts coming
        // down, which is how the whole game is paced.
        state.pending.push({ id: target, y: at.y })
      },
      // **A BUILDING GOING UP** (lib/game/wreck.ts): its art and its box off the
      // map, the camera on the spot like any break, and its record's command
      // owed — the building's finish runs it (0x43F68A), as the dummy's does.
      // Its blast and its pigs are the blast's own business, right after this.
      wrecked: ({ building, at }) => {
        scenery.remove(building)
        state.aftermath = beginAftermath(at)
        state.pending.push({ id: building, y: at.y })
      },
      // Stay on the spot for the beat the blow's own wait gives it, which is
      // what makes the burst visible at all: the camera leaves the grenade the
      // frame it stops existing.
      // …but a crate that went up under a vehicle, which nobody fired: the exe's wait is
      // after a weapon's use, and the drive goes on.
      // …and not for a jetpack's pack: its burst makes nothing the camera's subject
      // (0x434E73..0x434EF2, `weapons/jetpack-landing-camera.md`). One with its pilot
      // on has ended the turn, and that has its camera; one let go leaves it on him.
      blasted: ({ at, effect, unwatched }) => {
        if (unwatched === true) return
        if (effect === JETPACK_EFFECT_ID) state.spotUnseen = true
        if (!state.aftermath) state.aftermath = beginAftermath(at)
      },
      // …and a BULLET earns the same beat wherever it ended — a body, the
      // ground, a box. The exe's wait runs after every weapon use, not only
      // the ones that break something (`turns/aftermath.md`); without this a
      // rifle shot snapped straight back to the shooter, and play named it:
      // "выстрел должен держать камеру после попадания".
      //
      // …the LAST round of a burst, that is, not the first: the wait comes
      // after the weapon's use, and a burst is one use — one press, one
      // round of the slot (`weapons/fire/burst.md`) — whose rounds go on
      // leaving after the first has landed (lib/game/bullets.ts `bursting`).
      shotLanded: ({ at }) => {
        if (core.shots.bursting()) return
        if (!state.aftermath) state.aftermath = beginAftermath(at)
      },
      // **A DEATH HOLDS THE BLOW'S BEAT**: `settling()` counts the corpses, so
      // the aftermath cannot end under one — it was just aimed at where the
      // SHOT landed instead of where the body lies. The dying clip starting
      // (lib/game/corpses.ts, the state 6 → 7 edge) re-points it, or begins
      // one for a death no blow announced (the acting pig's drowning; any other
      // pig's is `unwatched`, and the turn goes on). The body may go on
      // moving — the sink — so the per-frame mirror below
      // (`corpses.watching()`, beside the crate's) keeps following it. A pig
      // the turn's end found dead has the camera from the pass instead, the
      // exe's mode 15 (0x4977FC; `visited`, lib/game/battle/hurtWatch.ts).
      // **A MADNESS CANISTER ENDS**, some pig caught: the beat it runs in is the
      // blow's own, held by `settling()` for as long as anybody is mad. The
      // camera on the last of them is mode 2 (lib/game/shotCamera.ts).
      madLoose: ({ pig }) => {
        const loose = everyone().find((one) => one.id === pig)
        if (!loose) return
        if (!state.aftermath) state.aftermath = beginAftermath(loose.position, `pig:${pig}`)
      },
      dying: ({ pig, wet, unwatched }) => {
        const dead = everyone().find((one) => one.id === pig)
        if (!dead) return
        // Whatever it held is gone as its clip starts: the model out of the hand
        // (0x46F711), and the acting pig's skill put away (0x46F72D → 0x4944F0).
        dead.holding = null
        // A corpse's dying starts when it is marked, `[pig+0x233]`: on dry
        // ground by the turn-end pass, which has counted it, in the water by the
        // corpse itself, which no pass finds and which steps the death sites'
        // counts (0x46F5FD, 0x46F605, 0x46F60D; `damage/dying-body.md`).
        if (wet) atSite(dead)
        if (unwatched === true) return
        if (state.aftermath) watchAftermath(state.aftermath, dead.position, `pig:${pig}`)
        else state.aftermath = beginAftermath(dead.position, `pig:${pig}`)
      }
    })
  )
}
