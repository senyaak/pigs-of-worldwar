// The battle's CORE: the parts it was built from, the rigs every phase of the
// frame shares — the sights, the fire button, the machine's hands and its
// brain — and the battle's own state (`state.ts`). Every phase in this folder
// takes it whole and reads what it needs.

import { createActuator } from '../actuator'
import { liveFlags } from '../aiGround'
import { cellsOf } from '../mapCells'
import type { Actuator } from '../actuator'
import { createAttack } from '../attack'
import type { Attack } from '../attack'
import { TIP_LIFT, barrelBearing, barrelOf, barrelTip, isEmplaced } from '../barrel'
import { createOwnAim } from '../ownAim'
import type { OwnAim } from '../ownAim'
import { seatShot } from '../seatShot'
import type { BattleParts } from '../battle'
import { localBrain } from '../brainPort'
import type { BrainPort } from '../brainPort'
import { stillClock } from '../searchClock'
import type { Intent } from '../controls'
import { drowns } from '../drowning'
import { createEjects } from '../ejectPig'
import type { Ejects } from '../ejectPig'
import type { Emit } from '../events'
import type { Pig } from '../game'
import { createGruntBrain } from '../grunt'
import { createHomingAim } from '../homingAim'
import { TargetPress } from '../targeting'
import type { HomingAim } from '../homingAim'
import { swimClip } from '../locomotion'
import { mountArmed } from '../mounts'
import { mountCentre } from '../mountCentre'
import { walkSpeed } from '../movement'
import { withPigs } from '../obstacles'
import { createWaterMemo } from '../pathfind'
import { drawnRow } from '../handRow'
import { createProvingDummies } from '../provingDummies'
import type { ProvingDummies } from '../provingDummies'
import { PregameItem } from '../pregameCard'
import { pressVoice } from '../pressVoice'
import { DEFAULT_SEED, seeded } from '../random'
import { createSights } from '../sights'
import { snapObjects } from '../snapObjects'
import { stillPair } from '../stick'
import type { StickPair } from '../stick'
import type { Sights } from '../sights'
import { createScoreboard } from '../scoreboard'
import type { Scoreboard } from '../scoreboard'
import { createSkipLadder } from '../skipLadder'
import { createHiddenBarrel } from '../hiddenBarrel'
import type { HiddenBarrel } from '../hiddenBarrel'
import { SKILL } from '../skills'
import { airlift } from '../specialOps'
import { createMineTread } from '../mineTread'
import type { MineTread } from '../mineTread'
import { createStandingWedge } from '../standingWedge'
import type { StandingWedge } from '../standingWedge'
import { createRoundLatch } from '../strengthStrip'
import type { RoundLatch } from '../strengthStrip'
import type { SkipLadder } from '../skipLadder'
import { walkGrantFor } from '../walkGrant'
import { outByDeath } from './bodies'
import { askDoor } from './doors'
import { pigMayAct } from './mayAct'
import { takenFromMenu } from './menuFire'
import { createState } from './state'
import type { BattleState } from './state'

export interface BattleCore extends BattleParts {
  /** The bus's emitter (`BattleParts.bus`). */
  emit: Emit
  /** Which sides the machine plays — `BattleParts.computer`, nobody's when left out. */
  computer: (side: number) => boolean
  /** Whether the machine has THIS turn, latched at its start (`state.machineTurn`). */
  computerTurn: () => boolean
  /** Every pig on the map. */
  everyone: () => Pig[]
  /** The walk and the turn the keys, or the machine's hands, last asked for —
   * and the aim keys, which a targeting view reads as PAGE UP and PAGE DOWN
   * (lib/game/homingAim.ts). `walkKeys` is whether a walk key is down at all,
   * a cancelling pair included (`Intent['walkKeys']`). */
  intent: Pick<Intent, 'walk' | 'turn' | 'walkKeys' | 'aim' | 'sighting'>
  /** The stick's bytes, this pass's and last pass's (lib/game/stick.ts). */
  stick: StickPair
  sights: Sights
  /** Whether each pig's weapon is out, and its own aim, which its own weapon's
   * round leaves a seat at while the sights point the mount's barrel
   * (lib/game/ownAim.ts). */
  ownAim: OwnAim
  attack: Attack
  actuator: Actuator
  brain: BrainPort
  /** Passengers a troop carrier's EJECT is putting out (lib/game/ejectPig.ts). */
  ejects: Ejects
  /** The wedge count of every pig nothing else steps (lib/game/standingWedge.ts). */
  standingWedge: StandingWedge
  /** Which steps of a pig's feet find the mine under them (lib/game/mineTread.ts). */
  mineTread: MineTread
  /** The proving ground's dummies, and each one's place on the strip
   * (lib/game/provingDummies.ts). */
  dummies: ProvingDummies
  /** 34 HOMING MISSILE's targeting view and target (lib/game/homingAim.ts). */
  homingAim: HomingAim
  /** Whose barrel the barrel cam has taken off the picture
   * (lib/game/hiddenBarrel.ts). */
  hiddenBarrel: HiddenBarrel
  /** Every pig's passes in a row, and the crates they earn the computer's
   * (lib/game/skipLadder.ts). */
  skipLadder: SkipLadder
  /** What each pig has dealt the other sides and how many it has killed —
   * what the computer's target pick reads (lib/game/scoreboard.ts). */
  scoreboard: Scoreboard
  /** The once-a-round latch the strength strip waits on, `[game+0x420]`
   * (lib/game/strengthStrip.ts). */
  roundLatch: RoundLatch
  state: BattleState
}

export function createCore(parts: BattleParts): BattleCore {
  const {
    game,
    query,
    scenery,
    indoors,
    anim,
    shots,
    grenades,
    mines,
    swings,
    heals,
    pockets,
    hides,
    sacrifice,
    firstAid,
    shockwave,
    jetpack,
    guided,
    homing
  } = parts
  const emit = parts.bus.emit

  /** Which sides the machine plays, and the brain that plays them — the
   * GRUNT: nearest foe, close to range, do not shoot through a friend, fire
   * (lib/game/grunt.ts; the seat's shape is lib/game/ai.ts). */
  const computer = parts.computer ?? (() => false)
  const state = createState(game, query, computer)
  if (parts.pregame) state.pregame = PregameItem.Play
  const computerTurn = (): boolean => state.machineTurn

  /** Every pig on the map, as bodies to walk into — none still off the field
   * (lib/game/game.ts, `onField`). */
  const everyone = (): Pig[] => game.onField()

  const intent: BattleCore['intent'] = { walk: 0, turn: 0, walkKeys: false, aim: 0, sighting: false }
  /** Where the weapon points, the sniper's zoom and the stick down the sights —
   * one thing, because they only ever move together (lib/game/sights.ts). */
  const sights = createSights()
  const ownAim = createOwnAim()
  /** The troop carrier's EJECT: the passenger goes out by the vehicle's own door,
   * raised over everything still in the world but itself — the same way out the
   * door beat builds for the acting pig (lib/game/battle/doors.ts). */
  const ejects = createEjects(
    {
      indoors,
      pigs: everyone,
      query,
      way: (leaving) =>
        withPigs(
          scenery.obstacles,
          everyone()
            .filter((pig) => pig !== leaving && indoors.inside(pig) === null && !outByDeath(parts)(pig))
            .map((pig) => ({ ...pig.position }))
        ),
      anim,
      clips: parts.clips,
      tumbles: parts.tumbles
    },
    emit
  )
  /** …and the wedge count of the pigs nobody steps: thrown out of a wall past
   * 25 frames like the acting one (lib/game/standingWedge.ts). */
  const standingWedge = createStandingWedge(
    {
      pigs: everyone,
      query,
      obstacles: scenery.obstacles,
      riding: (pig) => indoors.inside(pig) !== null,
      tumbles: parts.tumbles,
      walkHome: parts.walkHome,
      madRun: parts.madRun,
      ejects
    },
    emit
  )
  /** 34 HOMING MISSILE's view and target. What its target snaps onto with no
   * pig in reach: the buildings and vehicles, the breakable props still
   * standing, HIDE's decoys and the pickups not yet collected, a held-back
   * one at its record's spot, in the exe's creation order (0x497D67,
   * lib/game/snapObjects.ts). */
  const homingAim = createHomingAim(
    {
      height: (x, z) => query.height(x, z),
      pigs: everyone,
      things: () =>
        snapObjects({
          buildings: indoors.all(),
          breakables: parts.targets,
          decoys: hides.decoys(),
          pickups: scenery.uncollected(),
          heldAt: (id) => scenery.heldAt(id),
          height: (x, z) => query.height(x, z)
        })
    },
    emit
  )
  /** The fire button and everything one press sets going: the gauge, the fuse
   * and which weapon answers (lib/game/attack.ts). */
  const attack = createAttack({
    shots,
    grenades,
    swings,
    heals,
    pockets,
    hides,
    sacrifice,
    firstAid,
    shockwave,
    jetpack,
    guided,
    homing: {
      press: homingAim.press,
      // The pig turns to face the target (0x493A47): its heading, which the
      // walk writes back through the locomotion state every frame.
      place(pig) {
        const placed = homingAim.place(pig)
        if (placed !== null) pig.heading = placed.facing
      },
      fire(pig, aim, charge) {
        const target = homingAim.target()
        if (target === null) {
          console.warn('homing: fired with no target placed')
          return false
        }
        return homing.fire(pig, aim, charge, target)
      },
      live: () => homing.live()
    },
    // 57 SPECIAL OPS and 58 AIR STRIKE: with the view up the press puts the
    // point down and fires (0x493F93); the pig turns to face it (0x4940FD)
    // and the call takes it from there — 58's (lib/game/airStrike.ts), or
    // 57's, which is the airlift in the same frame (lib/game/specialOps.ts).
    strike: {
      begin(pig) {
        if (homingAim.press(pig.holding) !== TargetPress.Strike || parts.airStrike.running()) return false
        const order = homingAim.strike(pig)
        if (order === null) return false
        pig.heading = order.facing
        if (pig.holding !== SKILL.SPECIAL_OPS) return parts.airStrike.begin(pig, order)
        airlift({ airships: parts.airships, leave: (one) => indoors.clear(one) }, emit, pig, order)
        return true
      }
    },
    mines,
    ejects,
    sights,
    // An EMPLACED gun is the MOUNT's, so its round is born at the tip of the
    // mount's barrel rather than at the hand bone, tilted with the same sights
    // the shot is aimed by (lib/game/barrel.ts).
    mount: (pig) => {
      const housing = indoors.inside(pig)
      if (!housing) return null
      // …and the pig's OWN weapon out of its own hand, the seat's middle and
      // the pig's own aim (lib/game/seatShot.ts).
      const seat = indoors.seatedAt(pig)
      if (seat !== null && pig.holding !== null && !isEmplaced(pig.holding)) {
        return seatShot(pig, seat, housing.id, pig.holding, ownAim.of(pig))
      }
      if (!mountArmed(housing.mount, housing.kind)) return null
      const row = barrelOf(housing.mount, housing.kind)
      if (!row) return null
      const tilt = sights.angle()
      // Born at the drawn muzzle, the hull's lean and all.
      const from = barrelTip(mountCentre(housing), housing.box.turn, row, tilt, housing.lean)
      // …and a tip under the ground is put over it (exe: objects/barrels.md,
      // 0x47A198). Y counts DOWN, so under is the larger number.
      const ground = query.height(from.x, from.z)
      if (from.y > ground) from.y = ground - TIP_LIFT
      // …and it leaves the way the barrel points, a hull's lean and all,
      // whatever the pig faces.
      return { from, ...barrelBearing(housing.mount, housing.box, tilt, housing.lean), carrier: housing.id }
    },
    // …and the round comes out of the mount's own magazine (lib/game/magazine.ts).
    magazine: (pig) => indoors.inside(pig)?.magazine ?? null,
    anim,
    clips: parts.clips,
    // The press's voice: the line, or 33's sniff (lib/game/pressVoice.ts).
    bark: (skill) =>
      pressVoice(
        game.currentPig,
        skill,
        () =>
          emit({
            kind: 'bark',
            pig: game.currentPig.id,
            player: game.players.indexOf(game.currentPlayer),
            voice: game.currentPig.voice,
            origin: game.currentPig.origin
          }),
        emit
      ),
    // The skill acted, and the turn clock's hold hears it
    // (lib/game/battle/listeners.ts).
    shot: (pig, skill) => emit({ kind: 'shot', pig: pig.id, skill })
  })
  /**
   * Whether a pig HERE would be IN the water — the tile's word, overruled by
   * a DECK it could stand on. The path grid already walks bridges
   * (lib/game/pathgrid.ts asks `standOn` before the water probes), and the
   * machine's hands must not veto what its own legs can do:
   * a foe mid-bridge had every melee mark round it discarded as "wet" and
   * the last pig passed its turn on the spot (play, 2026-08-28). The reach
   * is unbounded because the question is "is there ANYTHING standable
   * here", not "can these feet climb to it" — the flood prices the climb.
   */
  const swimAt = (x: number, z: number): boolean => {
    if (!query.isWater(x, z)) return false
    return (
      scenery.obstacles.standOn(x, z, query.surface(x, z), Number.POSITIVE_INFINITY) === null
    )
  }
  /** The machine's HANDS (lib/game/actuator.ts): a brain's order becomes the
   * same inputs the player's keys write, and nothing else — every read on
   * this rig is something the screen shows anyway. */
  const actuator = createActuator({
    at: () => ({
      x: game.currentPig.position.x,
      y: game.currentPig.position.y,
      z: game.currentPig.position.z,
      heading: game.currentPig.heading
    }),
    wet: swimAt,
    swims: () => !drowns(game.currentPig.pigClass, game.playerCount),
    walkSpeed: () => walkSpeed(walkGrantFor(game.currentPig.record)),
    aim: () => sights.angle(),
    // The barrel the computer's fire turns in a vehicle (`ai/fire.md` § 2,
    // 0x43EB70): the same line the round leaves along.
    barrel() {
      const housing = indoors.inside(game.currentPig)
      if (housing === null || housing.mount !== 'vehicle') return null
      const { heading, aim } = barrelBearing(housing.mount, housing.box, sights.angle(), housing.lean)
      return { heading, aim }
    },
    holding: () => game.currentPig.holding,
    // `Pig::MayAct` as the computer's fire asks it (`ai/fire.md` § 3,
    // 0x448CF4). `core` is built below and only asked inside a step.
    mayAct: () => pigMayAct(core),
    // 0x470160 on the acting pig's clip, the fire's first test (`ai/fire.md`
    // § 1, 0x448AB2): the clip the pig wears, as the brain's facts read it.
    swimming: () => swimClip(anim.wornBy(game.currentPig).index),
    gauge: () => attack.gauge(game.currentPig.holding),
    intent(walk, turn) {
      intent.walk = walk
      intent.turn = turn
      // A brain never holds both keys of a pair: a key is down exactly when
      // its axis is off rest.
      intent.walkKeys = walk !== 0 || turn !== 0
    },
    // The aim keys, which the targeting view reads as PAGE UP and PAGE DOWN
    // (0x49633F), as a player's are (`Battle.setAim`).
    aimStep(direction) {
      sights.push(direction)
      intent.aim = direction
    },
    aimBy: sights.nudge,
    fire: attack.button,
    hold(skill) {
      game.currentPig.holding = skill
      // The computer's request takes the skill in hand every time, the one
      // in hand or not (0x49067D → 0x493BB0(1); lib/game/handRow.ts): 50's
      // draw puts the pack back on (0x474674, lib/game/jetpack.ts `drawn`)
      // and stamps the thrown row (0x493C89), which the hands see only when
      // the skill in hand changes.
      if (skill === SKILL.JETPACK) {
        jetpack.drawn(game.currentPig)
        state.handRow = drawnRow(skill, state.handRow)
      }
      // …and then it goes down the menu's own tail: 55 goes off at once
      // (0x4906A7; lib/game/menuFired.ts).
      takenFromMenu({ state }, skill)
    },
    view: homingAim,
    // The computer's door request (lib/game/battle/doors.ts), and the door its
    // walk watches for: the same scan the door offers a player
    // (lib/game/indoors.ts, `doorScan`). `core` is built below and only asked
    // inside a step.
    door: (skill) => askDoor(core, game.currentPig, skill),
    // The charge arm's and the fire's swim to the shore: the search and state 2
    // the water and the line use (lib/game/walkHome.ts), on the acting pig
    // mid-turn.
    shore: () => parts.walkHome.makeForShore(game.currentPig),
    // The ground the computer's step back looks at (lib/game/stepBack.ts):
    // the live flag byte, mines as they now stand, as the brain's own
    // (0x44AA7F; lib/game/aiGround.ts, `oraclesFor`).
    cells() {
      const map = cellsOf(query)
      return { ...map, flags: liveFlags(map.flags, mines.bits()) }
    },
    doorNamed(watch) {
      const scan = indoors.doorScan(game.currentPig)
      return (watch.mount === 'building' ? scan.building : scan.vehicle) === watch.id
    }
  })
  /** The battle's one water memo for the machine's routes — water never
   * changes inside a battle (lib/game/pathfind.ts, `WaterMemo`). */
  const waterMemo = createWaterMemo()
  /**
   * **THE BRAIN'S SEAT**, and it is a PORT now rather than a call
   * (lib/game/brainPort.ts).
   *
   * Left out by the caller, one is seated here that thinks on the step it is
   * asked — which is exactly what the engine did before the brain got a
   * process of its own, so every headless run reads the same. The app hands
   * in a port to that process instead. Its path searches run on the still
   * clock, every one to its end, so the same seed plays the same
   * (lib/game/searchClock.ts).
   */
  const brain: BrainPort =
    parts.brain ??
    localBrain(
      createGruntBrain(),
      { query, obstacles: scenery.obstacles, water: waterMemo, objects: scenery.objects },
      seeded(parts.brainSeed ?? DEFAULT_SEED),
      stillClock
    )

  const core: BattleCore = {
    ...parts,
    emit,
    computer,
    computerTurn,
    everyone,
    intent,
    stick: stillPair(),
    sights,
    ownAim,
    attack,
    actuator,
    brain,
    ejects,
    standingWedge,
    mineTread: createMineTread(mines),
    homingAim,
    hiddenBarrel: createHiddenBarrel(),
    skipLadder: createSkipLadder(),
    scoreboard: createScoreboard(),
    roundLatch: createRoundLatch(),
    dummies: createProvingDummies(
      { game, anim, tumbles: parts.tumbles, poison: parts.poison, indoors },
      emit
    ),
    state
  }
  return core
}
