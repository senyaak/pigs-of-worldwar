// The game domain model — pure, like the format readers: no Electron, no
// three.js, no IPC. The renderer draws what this says; tests drive it
// directly (e2e/002/game-logic.spec.ts).
//
// Turn structure follows the original: players rotate round-robin, and each
// player fields their pigs in order — every time a player's turn comes up,
// the next pig of that squad is the one that acts.

import { ONE_PLAYER, recordFor } from './classRecords'
import type { ClassRecord } from './classRecords'
import type { Slot } from './inventory'
import { outfit } from './kits'
import { NORMAL_HEALTH, isDead, startingHealth } from './health'
import type { HealthFactor } from './health'
import { NO_BODY } from './body'
import type { BodyExtent } from './body'
import { createStepMemory } from './sidestep'
import type { StepMemory } from './sidestep'
import { NO_FALLBACK, turnEnded } from './fallbackSpot'
import type { Fallback } from './fallbackSpot'
import type { DropLift } from './parachute'
import type { OffField } from './spawns'
import type { ScoreGame } from './deathMatch'
import { strengthOf } from './strengthStrip'
import { SUDDEN_DEATH_OFF } from './suddenDeath'
import type { SuddenDeath } from './suddenDeath'
import type { MapObject } from '../formats/pog'

export interface PigSpawn {
  x: number
  z: number
  /** Where the SOLES start, game space (Y-down): a pig that drops is built on
   * its marker, which the lift reads back (lib/game/muster.ts, `builtAt`), and
   * one that stands is stood on the terrain by whoever fields the squad.
   * Without it a pig starts at zero and the first frame of its turn puts it
   * right. */
  y?: number
  /** How big this pig's body is, measured off its own art (lib/game/body.ts).
   * Absent where there is no art — the pure specs field squads with none. */
  body?: BodyExtent
  /** Facing the map asked for; pigs start looking north without one. */
  heading?: number
  /** Class index — Grunt 0, Gunner 1, … The map's own spawn markers carry
   * it (lib/game/spawns.ts); a fabricated spawn leaves it a grunt. */
  pigClass?: number
  /** How the pig drops into the level under a canopy — which height it
   * starts at (lib/game/parachute.ts, `DropLift`). Absent for
   * a pig that stands on its marker from the first frame. */
  drop?: DropLift
  /** Whether the pig opens the level inside the nearest building or vehicle
   * (lib/game/startInside.ts). */
  startsInside?: boolean
  /** Whether the pig starts OFF THE FIELD, and the handover it comes in on
   * (lib/game/spawns.ts, `arrivalOf`). Absent for a pig on the field from the
   * first frame. */
  offField?: OffField
  /** Its marker's place among the map's markers, file order
   * (lib/game/spawns.ts): where `Map::Load` builds its pig into the pig list
   * (`Game.pigList`). Absent for a battle no map fielded, whose pigs are
   * listed in the order the config names them. */
  listed?: number
  /** The map script's fallback spot its marker gives the pig
   * (lib/game/fallbackSpot.ts, `fallbackOf`); none for a battle no map
   * fielded. */
  fallback?: Fallback
  /** The id of the spawn marker the pig is built from: the loader hangs the
   * marker's command on the pig (0x4A62A7, `edi` the pig from 0x4A61FB), so
   * this is whose command the pig carries (lib/game/moveObjective.ts). None
   * for a battle no map fielded. */
  record?: MapObject['id']
}

export const GRUNT = 0

export interface Pig {
  /**
   * What NAMES this pig anywhere but in memory.
   *
   * Flat across the whole battle and handed out as the squads are built, so it
   * survives a trip through anything that cannot carry an object reference —
   * the event bus first (lib/game/events.ts), and a port to another process
   * next. Nothing in the rules looks a pig up by it; everything that leaves
   * the engine is named by it.
   */
  id: number
  name: string
  /** Index into the player's squad. */
  index: number
  /**
   * WHICH OF THE NINE VOICES this pig speaks with, 1..9 — the exe's
   * `[slot+2]`, its identity out of the nation's own name table, so a name
   * always sounds the same (audio/pigVoice.ts, `speech/pigs.md`). It is the
   * pig's, not the side's: two pigs of one squad never share it.
   */
  voice: number
  /**
   * The NATION its name comes from, 0..5 — the exe's `[slot+3]`, which holds
   * it as a skin (`Team::SkinOf`, 0x48264C). The side's own for everyone but a
   * Team Lard pig, whose name row says another (lib/game/nameRoll.ts).
   */
  origin: number
  /**
   * The nation whose uniform it WEARS, 0..6: the exe's `[pig+0x1E4]`, which
   * holds it as a skin. The side's own for everyone but the ACEs of the last
   * mission, five nations on one side (lib/game/finalArmy.ts).
   */
  nation: number
  /**
   * Points, and its RECORD says how many it started with — a grunt fifty, a
   * heavy a hundred and twenty (lib/game/health.ts). A blow can leave a LIVING
   * pig at nought or under, so it says nothing of whether the pig is dead
   * (`dead`); nothing here caps it above, because the original's heal does
   * not either.
   */
  health: number
  /** Whether it has died: the exe's states 6, 7 and 8 (lib/game/health.ts,
   * `Mortal`). Absent while it lives. */
  dead?: boolean
  /**
   * How winded it is: the exe's `[pig+0x1b8]`, nought when it steps in
   * (0x466b7b). Its legs raise and drain it a frame at a time and at 250 it
   * stands in clip 29 (lib/game/exertion.ts); a hard landing adds 60
   * (lib/game/landing.ts).
   */
  exertion: number
  /** What it remembers of its steps into objects: the side it goes round by and the
   * step up's count, both its own from turn to turn (lib/game/sidestep.ts). */
  steps: StepMemory
  /**
   * Its MEDAL TALLY this battle: the exe's word at `[pig+0x1DE]`, nought when
   * it steps in (0x466BE5). One up for a PROPOINT walked into, a record's
   * value down when an object of opcode 4 or 16 is finished on its turn — and
   * it may go below nought (lib/game/medalTally.ts).
   */
  medals: number
  /** What it is carrying: up to fifteen skills, in rising skill order
   * (lib/game/inventory.ts, `resort`). A pig steps in already holding its
   * record's kit (lib/game/kits.ts); the crates top it up. */
  carrying: Slot[]
  /** The skill chosen out of the menu, or null for empty hands. The pig
   * takes its model in hand and aims it (lib/game/weapons.ts, aim.ts);
   * nothing FIRES it yet. */
  holding: number | null
  /**
   * Where it stands, game space (Y-DOWN) — and `y` is the SOLES, the same
   * quantity `restingY` and the locomotion state carry.
   *
   * The body's ORIGIN, which is what a blow is measured against, sits
   * `body.footOffset` above it: `originY`. Both used to live in the renderer's
   * mesh, which is why anything that could hit a pig had to reach into the
   * scene for it.
   */
  position: { x: number; y: number; z: number }
  /** How big this pig's body is (lib/game/body.ts) — a measurement of the
   * art, held here so the rules never have to ask the renderer. */
  body: BodyExtent
  /** Facing, radians around Y in the game's own space. */
  heading: number
  /** Class index — what the pig is, before it is anywhere. */
  pigClass: number
  /**
   * Which record of the class table it was built from: its class in a game of
   * one player, its family 17..22 in a game of more (lib/game/classRecords.ts).
   * Its kit came from it and its health ceiling is it (lib/game/health.ts,
   * `startingHealth`) — the exe keeps the ceiling it worked out at `[pig+0x3B8]`.
   */
  record: ClassRecord
  /**
   * The body is OFF the map: its death has finished playing out and only the
   * boots are left (lib/game/corpses.ts) — the exe's state 8 against DEAD's 6
   * (`debrief/notes.md`, roster writeback on `+0x2EC == 8`). A dead pig is
   * still a body a blast can throw; a gone one is nothing at all.
   */
  gone: boolean
  /**
   * DISGUISED — the exe's `[pig+0x3B2]`, HIDE's own flag (lib/game/hide.ts).
   * A hidden pig is not drawn, carries no plate and no blip, cannot be
   * TARGETED, and turns a blade away with a knock on wood; a decoy prop
   * stands where it does. On the Pig itself because the blip and the plate
   * read live pigs, the way `pigClass` is (lib/game/scanner.ts).
   */
  hidden: boolean
  /** How it arrives by parachute when the level opens — the lift it starts
   * at (lib/game/parachute.ts) — or null for a pig that stands. Where it lands
   * is where it was always going to stand, so nothing else in the domain
   * cares; the drop-in owns the descent (lib/game/dropIn.ts). */
  drop: DropLift | null
}

export interface Player {
  name: string
  /**
   * Which nation this side is, 0..6 (lib/game/nations.ts). Its pigs wear it
   * but for FINAL's ACEs: what a pig wears is its own `nation`.
   *
   * It is NOT the side's slot on the map: the player's is chosen at SELECT
   * TEAM and the enemy's comes off the campaign's own schedule, so two sides
   * can hold slots 2 and 4 (DEVI does) and still be British and whoever the
   * save says.
   */
  nation: number
  pigs: Pig[]
  /** Which pig acts the next time this player's turn comes up — or
   * `NO_CURSOR` for a side that has not had one yet (`seat`). */
  activePig: number
  /**
   * The side's health on the field as last summed, the exe's `[side+0xE4]`
   * (lib/game/strengthStrip.ts, `strengthOf`): summed as the battle starts
   * (0x496939) and at the top of every turn (0x48FC83), and read by the bar's
   * strength strip on every frame it is drawn (0x45F00E, 0x45F06D;
   * `turns/strength-strip.md`).
   */
  strength: number
}

/**
 * A side that has never been handed a turn — the exe's `[team+0x10] = 0`.
 *
 * It matters because of what `Team::NextPig` (0x499370) does with an empty
 * cursor: it takes the first LIVING pig (0x4992D0) and returns the one AFTER
 * it. Only the side that opens the game has its cursor seeded — `StartGame`
 * (0x496918) sets the head of the list — so the player goes slot 0, 1, 2…
 * and every other side's first turn falls on its SECOND pig, then the third,
 * round to the first. Play, on TRENCH, whose enemy is GR, HV, GR, GR in the
 * POG: "должен ходить артиллерист первый, а ходит обычный свин" — right, the
 * gunner is pig 1 and pig 1 is where an unseeded side starts.
 */
export const NO_CURSOR = -1

/**
 * How many pigs a side may have on the field before an off-field one waits
 * on: the walker lets one in only while the side has fewer than seven that
 * are neither removed nor waiting (the test at 0x4973E4 on the count
 * 0x499040; `damage/respawn.md` § Back on the field).
 */
export const FIELD_CAP = 7

export interface GameConfig {
  /**
   * The sides. `nation` dresses them (lib/game/nations.ts) and defaults to the
   * side's own position — which is what a battle assembled without a campaign
   * behind it gets, and what every spec that does not care about uniforms
   * wants.
   */
  players: {
    name: string
    nation?: number
    pigNames: string[]
    /** Each pig's VOICE identity, 1..9 (lib/game/muster.ts works them out of
     * the nation's name table). Short or absent, a pig takes its slot's —
     * which is what a battle assembled without a campaign gets. */
    pigVoices?: number[]
    /** Each pig's `origin`; absent, the side's own nation. */
    pigOrigins?: number[]
    /** Each pig's `nation`; absent, the side's own. */
    pigNations?: number[]
  }[]
  /** One spawn per pig, in player order then squad order. */
  spawns: PigSpawn[]
  /** Seconds a player has per turn (the original's turn clock). */
  turnSeconds?: number
  /** Whether the battle plays under the custom game's SELECT PIG option,
   * `[game+0x321]` (lib/game/selectPigOption.ts, `selectPigInBattle`).
   * Absent, it does not: the game record's constructor zeroes it (0x48F050). */
  selectPig?: boolean
  /** FIELD CONDITIONS' HEALTH as the battle's setup writes it, `[0x4D1008]`
   * (lib/game/health.ts, `HEALTH_FACTORS`). Absent, NORMAL: a battle built
   * with no front end behind it, as the specs build theirs. */
  health?: HealthFactor
  /** FIELD CONDITIONS' SUDDEN DEATH, `[game+0x414]` and `[game+0x418]`
   * (lib/game/suddenDeath.ts). Absent, OFF: the constructor zeroes
   * `[game+0x414]` (0x48F13F). */
  suddenDeath?: SuddenDeath
}

/** How many voices ship (Speech/Sku1/Pig01..09) — the wrap a pig with no
 * name row falls back on. The names are audio's business; the COUNT is the
 * rules', because a pig carries its voice. */
const VOICE_COUNT = 9

/**
 * A turn's length where the map does not say otherwise — `turnSecondsFor`
 * has the decoded table and what is missing from it.
 */
export const DEFAULT_TURN_SECONDS = 45

/**
 * The beat at the top of every turn, before the clock starts.
 *
 * It is a MODE of its own in the original, with its own debug line —
 * "START OF TURN - Press any key to continue" (exe 0x4d8a2c) — and three
 * ways out, each of which also announces itself: the timeout at 0x49134d,
 * any digital input at 0x491314, and the pause button at 0x491329.
 *
 * The timeout is `[+0x484]` = 0x3E6 = 998, and the unit is HUNDREDTHS of a
 * second: the same block sets the turn clock's own field to 4498, and the
 * per-level turn length is fed into it as seconds × 100 (0x4309f8), so 4498
 * is the 45 that table holds. Ten seconds, then — a "press any key" prompt
 * with the camera flying to the next pig behind it, not a wait anybody
 * sits through.
 *
 * The clock does not run during it and the pig cannot be driven; the first
 * input both ends the wait and is acted on, which is the remake's own
 * reading of "press any key" (the exe's mode machine is not decoded that
 * far, and swallowing the press would only annoy).
 */
export const TURN_START_SECONDS = 9.98

/**
 * …and how much of it no key ends: half a second, and a key counts only PAST it
 * (exe: 0x4912D7, 0x4912DA; `turns/start-waits.md`). A key pressed before that is
 * dropped, not kept: each step asks its own input. While the sergeant's line
 * plays nothing ends the beat at all (lib/game/battle/turnStart.ts).
 *
 * The computer's side answers after `AI_START_SECONDS` (lib/game/ai.ts), which
 * is longer.
 */
export const TURN_START_FLOOR_SECONDS = 0.5

/** Far under a step: a sum of steps that comes to the floor is not past it. */
const ROUNDING = 1e-6

export class Game {
  readonly players: Player[]
  readonly turnSeconds: number
  /**
   * The pigs whose markers asked for them to open the level inside the nearest
   * building or vehicle — the exe's `[pig+0x3C0]` set to 1. Read while the
   * battle is built (lib/game/startInside.ts, and the spies' disguise in
   * lib/game/hide.ts) and by nothing after, which is the exe's own count of
   * its readers (`objects/getting-inside.md` § Who reads `[pig+0x3C0]`).
   */
  readonly startingInside: ReadonlySet<Pig['id']>
  /**
   * **THE PIG LIST** — the exe's `[0x51EE18]`, the pigs in the order they were
   * built: each constructor appends its pig at the tail (0x466EAD..0x466EDD),
   * and `Map::Load` builds one per marker in the map's file order, either
   * side's (`objects/getting-inside.md` § The marker's bit, 0x4A5E2F,
   * 0x4A609C). The computer's target pick walks it in this order
   * (lib/game/targetPick.ts).
   */
  readonly pigList: readonly Pig['id'][]
  /**
   * Each pig's `[pig+0x1F0..0x1F8]` as `Map::Load` and `Game::NextTurn` write
   * them: the map script's fallback spot and the turns the pig has ended
   * (lib/game/fallbackSpot.ts). The computer's chooser reads them, and its
   * own take of the spot is the brain's (lib/game/walkMemory.ts).
   */
  private readonly fallbacks = new Map<Pig['id'], Fallback>()
  /** The marker record each map-fielded pig was built from (`PigSpawn.record`). */
  private readonly records = new Map<Pig['id'], MapObject['id']>()
  /**
   * **THE PIGS OFF THE FIELD** — the exe's state 1, each with the handover it
   * comes in on (`OffField.arrives`, `[pig+0x3A2]`). The constructor's arm
   * 0x466FAD gives such a pig state 1 (0x466FBC), clears its drawn byte
   * (0x466FB9) and takes its body out of the physics and the world's list
   * (0x466FD1..0x466FDD; `objects/getting-inside.md`): it is not drawn, is no
   * body and takes no turn until `letIn` brings it in.
   */
  private readonly offField = new Map<Pig['id'], OffField['arrives']>()
  /** `[game+0x40C]`: the handovers so far, 0 from the game record's
   * constructor (0x48F133), one more at each `Game::NextPlayer` (0x496609;
   * `turns/top-of-turn-pass.md`). */
  private handoverCount = 0
  private currentPlayerIndex = 0
  private turnNumber = 1
  private timeLeftSeconds: number
  /** Seconds the pause at the top of the turn has stood, null once the turn has
   * begun (TURN_START_SECONDS). */
  private startingSince: number | null = 0
  /**
   * How many PLAYERS the game is for — the exe's `[0x5206F0]`, not how many
   * sides stand on the map: the campaign is one player against two sides
   * (lib/game/muster.ts, `PLAYERS`), and a MULTI-PLAYER battle is as many as
   * its screen fields (ui/multiPlayer.ts). It picks the record every pig is
   * built from (lib/game/classRecords.ts).
   */
  readonly playerCount: number
  /**
   * `[ai+0x509]`, the campaign's second lap: the battle setup's tail raises it
   * on the campaign enemy's controller when the player's team's lap byte is
   * above 0 (0x430A13..0x430A25, `ai/aim-error.md` § The second lap). The
   * computer then aims with no error (0x446DF5) and prices the air strikes
   * from the first round (0x443864, 0x4438D0). Down in any battle not of the
   * campaign: a skirmish's teams are made with the byte 0 (0x4826E6).
   */
  readonly secondLap: boolean
  /**
   * **SELECT PIG** — `[game+0x321]`: a side picks which of its pigs plays each
   * turn (lib/game/selectPig.ts). It changes whose turn a handover hands over:
   * the side keeps its last pig (`endTurn`).
   */
  readonly selectPig: boolean
  /**
   * **THE SCORE GAME** — `[game+0x33D]` and its target `[game+0x33E]`, or null
   * for the survival game every battle but a DEATH MATCH is
   * (lib/game/deathMatch.ts, `scoreGameFor`). A pig that dies in it comes back
   * (lib/game/respawn.ts), and it ends on the score.
   */
  readonly scoreGame: ScoreGame | null
  /**
   * **HEALTH** — `[0x4D1008]`: every pig's health is its record's times this,
   * halved (lib/game/health.ts, `startingHealth`), as it steps in and as a
   * death-match pig comes back.
   */
  readonly healthFactor: HealthFactor
  /**
   * **SUDDEN DEATH** — the round at whose first turn every pig with health
   * left drops to one point, or null for OFF (lib/game/suddenDeath.ts).
   */
  readonly suddenDeath: SuddenDeath

  constructor(
    config: GameConfig,
    players: number = ONE_PLAYER,
    secondLap = false,
    scoreGame: ScoreGame | null = null
  ) {
    this.playerCount = players
    this.secondLap = secondLap
    this.selectPig = config.selectPig ?? false
    this.scoreGame = scoreGame
    this.healthFactor = config.health ?? NORMAL_HEALTH
    this.suddenDeath = config.suddenDeath ?? SUDDEN_DEATH_OFF
    // One is allowed: the training ground fields a single pig, and the turn
    // rotation over one player is simply that pig, turn after turn.
    if (config.players.length < 1) throw new Error('a game needs a player')
    this.turnSeconds = config.turnSeconds ?? DEFAULT_TURN_SECONDS
    this.timeLeftSeconds = this.turnSeconds
    const pigCount = config.players.reduce((sum, p) => sum + p.pigNames.length, 0)
    if (config.spawns.length !== pigCount) {
      throw new Error(`${pigCount} pigs need ${pigCount} spawns, got ${config.spawns.length}`)
    }
    let spawn = 0
    let id = 0
    const inside = new Set<Pig['id']>()
    this.players = config.players.map((player, side) => {
      if (player.pigNames.length === 0) throw new Error(`${player.name} has no pigs`)
      return {
        name: player.name,
        nation: player.nation ?? side,
        // The opening side starts on its first pig; the others are seated
        // when their turn first comes (`NO_CURSOR`).
        activePig: side === 0 ? 0 : NO_CURSOR,
        // Summed once every pig is built, below.
        strength: 0,
        pigs: player.pigNames.map((name, index) => {
          const at = config.spawns[spawn++]
          const pigClass = at.pigClass ?? GRUNT
          // The record the kit and the health come from: the class itself with
          // one player, its family with more (`Pig::Pig` 0x4669DE..0x466A65).
          const record = recordFor(pigClass, players)
          if (at.startsInside === true) inside.add(id)
          this.fallbacks.set(id, at.fallback ?? NO_FALLBACK)
          if (at.record !== undefined) this.records.set(id, at.record)
          if (at.offField !== undefined) this.offField.set(id, at.offField.arrives)
          return {
            id: id++,
            name,
            index,
            voice: player.pigVoices?.[index] ?? (index % VOICE_COUNT) + 1,
            origin: player.pigOrigins?.[index] ?? player.nation ?? side,
            nation: player.pigNations?.[index] ?? player.nation ?? side,
            // `record hp × [0x4D1008] / 2` (0x466A6F..0x466AAB): HEALTH's.
            health: startingHealth(record, this.healthFactor),
            exertion: 0,
            steps: createStepMemory(),
            medals: 0,
            carrying: outfit(record),
            holding: null,
            position: { x: at.x, y: at.y ?? 0, z: at.z },
            body: at.body ?? NO_BODY,
            heading: at.heading ?? 0,
            pigClass,
            record,
            gone: false,
            hidden: false,
            drop: at.drop ?? null
          }
        })
      }
    })
    this.startingInside = inside
    this.sumStrength()
    this.pigList = this.players
      .flatMap((player) => player.pigs)
      .map((pig, at) => ({ id: pig.id, listed: config.spawns[at].listed ?? at }))
      .sort((a, b) => a.listed - b.listed)
      .map((one) => one.id)
  }

  get turn(): number {
    return this.turnNumber
  }

  /** `[game+0x40C]`, the handovers the battle has had. */
  get handovers(): number {
    return this.handoverCount
  }

  /** A pig's fallback state (`fallbacks`). */
  fallbackOf(id: Pig['id']): Fallback {
    const state = this.fallbacks.get(id)
    if (state !== undefined) return state
    console.warn(`no fallback state for pig ${id}: every pig is given one as the game is built`)
    return NO_FALLBACK
  }

  /** The marker record a pig was built from, or null for a pig no map
   * fielded (`records`). */
  recordOf(id: Pig['id']): MapObject['id'] | null {
    return this.records.get(id) ?? null
  }

  /** Whether this pig is still off the field (`offField`). */
  waiting(pig: Pig): boolean {
    return this.offField.has(pig.id)
  }

  /** Every side's `strength` summed again, as 0x496CA0 sums them through
   * 0x4991A0 (lib/game/strengthStrip.ts, `strengthOf`). */
  sumStrength(): void {
    for (const player of this.players) player.strength = strengthOf(player.pigs, (pig) => this.waiting(pig))
  }

  /**
   * Whether a pig is passed over for a turn because it is off the field: one
   * in state 1 is, outside the score game, by `Team::NextPig` (0x4993CB..
   * 0x4993ED) and by `Pig::CanTakeTurn` (0x46A7CB..0x46A7DE). In the score game
   * neither looks: a pig waiting to come back can be the turn's pig, and the
   * walker lets it in at the top of that turn (`letIn`; `damage/respawn.md`
   * § Back on the field).
   */
  sitsOut(pig: Pig): boolean {
    return this.scoreGame === null && this.offField.has(pig.id)
  }

  /**
   * Take a pig off the field until the next handover: the score game's
   * respawn leaves it in state 1 (0x4676F7) with `[pig+0x3A2]` the handover
   * count and one (0x467702), so the walker lets it in at the top of the next
   * player's turn (`letIn`).
   */
  standBy(pig: Pig): void {
    this.offField.set(pig.id, this.handoverCount + 1)
  }

  /**
   * A pig waiting off the field is on it, and through no arrival: a breaking
   * building's state 0 written over its state 1 (0x46A5EB;
   * lib/game/revival.ts). The walker finds nobody to let in (0x4973B5).
   */
  takeField(pig: Pig): void {
    this.offField.delete(pig.id)
  }

  /** Every pig on the field — every pig but those still off it, side by side
   * in squad order: what is drawn, what is a body, what a blow can reach. */
  onField(): Pig[] {
    return this.players.flatMap((player) => player.pigs).filter((pig) => !this.offField.has(pig.id))
  }

  /**
   * **THE WALKER THAT LETS THE OFF-FIELD PIGS IN** — 0x4973A2..0x49743C in
   * 0x496E00, which `Game::NextTurn` runs as a turn starts, after it has picked
   * the turn's pig (`army/final-army.md` § 5, `parachute/drop-heights.md`
   * § The arrival). It walks the pig list `[0x51EE18]` and lets in every pig in
   * state 1 whose `[pig+0x3A2]` the handover count `[game+0x40C]` has reached,
   * equal or past (0x4973CD..0x4973D3), while its side has fewer than `FIELD_CAP` pigs that are
   * neither removed (state 8, `Pig.gone`) nor waiting (0x499040, tested at
   * 0x4973E4). It does not stop after one, and a pig let in counts for the
   * next: the arrival leaves it in state 5 (`StartParachuting`, 0x47173D).
   *
   * Answers the pigs let in, in the order the list met them; the caller lifts
   * each one (lib/game/battle/arrival.ts).
   */
  letIn(): Pig[] {
    const out: Pig[] = []
    for (const id of this.pigList) {
      // Not waiting at all (state 1, 0x4973B5)…
      const arrives = this.offField.get(id)
      if (arrives === undefined) continue
      // …waiting for nothing (0xFFFF, 0x4973C4), or not yet (0x4973CD).
      if (arrives === null || this.handoverCount < arrives) continue
      const side = this.players.find((player) => player.pigs.some((pig) => pig.id === id))
      const pig = side === undefined ? undefined : side.pigs.find((one) => one.id === id)
      if (side === undefined || pig === undefined) {
        console.warn(`pig ${id} is on the pig list and on no side`)
        continue
      }
      const fielded = side.pigs.filter((one) => !one.gone && !this.offField.has(one.id)).length
      if (fielded >= FIELD_CAP) continue
      this.offField.delete(id)
      out.push(pig)
    }
    return out
  }

  get currentPlayer(): Player {
    return this.players[this.currentPlayerIndex]
  }

  get currentPig(): Pig {
    const player = this.currentPlayer
    return player.pigs[player.activePig]
  }

  /** Seconds left on the turn clock. */
  get timeLeft(): number {
    return this.timeLeftSeconds
  }

  /**
   * Whether the turn has not begun yet — the beat the original waits out
   * before it starts counting (TURN_START_SECONDS).
   */
  get starting(): boolean {
    return this.startingSince !== null
  }

  /**
   * Whether the beat has stood long enough to take an answer: not until it is
   * past TURN_START_FLOOR_SECONDS.
   */
  get startingSettled(): boolean {
    return this.startingSince === null || this.startingSince > TURN_START_FLOOR_SECONDS + ROUNDING
  }

  /** Begin the turn now: what any input does, and what the wait does on its
   * own once it runs out. Refused — and answered `false` — while the floor
   * above still holds. */
  beginTurn(): boolean {
    if (!this.startingSettled) return false
    this.startingSince = null
    return true
  }

  /**
   * End the beat outright, floor and all — not the player's door. The
   * handover's, when the pig it reached dies there and no turn starts
   * (lib/game/battle/handover.ts), and the SPECS':
   *
   * The same thing `cutTurnBeat` is for the beat at the END of a turn
   * (lib/game/battle.ts): a suite this size cannot pay ten seconds a turn for
   * a card it is not testing, and a spec cannot press a key to skip it because
   * every key also drives the pig. The spec that IS about the beat goes
   * through `beginTurn` like a player and gets the floor with it.
   */
  cutTurnStart(): void {
    this.startingSince = null
  }

  /**
   * Cut the clock to `seconds`, and keep the turn.
   *
   * What a PLANTED charge does instead of ending one: the exe re-stamps the
   * turn's deadline out of the skill's own wait and hands control straight back
   * (0x4945a5, lib/game/spend.ts). A SET rather than a bonus — ninety seconds
   * left becomes four — so plant it and run.
   */
  hurryTurn(seconds: number): void {
    this.timeLeftSeconds = seconds
  }

  /**
   * Advance the turn clock. Returns true exactly when this tick ran the
   * clock out — the caller ends the turn (and owns whatever ceremony that
   * involves).
   *
   * `startHeld` keeps the pause at the top of the turn from ending on its own;
   * its time goes on, so one held past its end is over on the first tick free.
   */
  tick(deltaSeconds: number, startHeld = false): boolean {
    // The turn has not started yet: the pause runs instead of the clock, and
    // nothing can run out.
    if (this.startingSince !== null) {
      this.startingSince += deltaSeconds
      if (this.startingSince >= TURN_START_SECONDS && !startHeld) this.startingSince = null
      return false
    }
    if (this.timeLeftSeconds <= 0) return false
    this.timeLeftSeconds -= deltaSeconds
    return this.timeLeftSeconds <= 0
  }

  /** Move the acting pig — the clock is the only movement limit, so this
   * always succeeds; the caller validated the ground. `y` is the soles, and
   * comes from the locomotion state that worked the step out. */
  moveCurrentPig(x: number, y: number, z: number, heading: number): void {
    const pig = this.currentPig
    pig.position = { x, y, z }
    pig.heading = heading
  }

  /** Involuntary displacement — sliding, knockback. */
  displaceCurrentPig(x: number, y: number, z: number): void {
    this.currentPig.position = { x, y, z }
  }

  /** Turn the acting pig on the spot. */
  turnCurrentPig(heading: number): void {
    this.currentPig.heading = heading
  }

  /**
   * Whether this pig can be handed a turn: standing, and not passed over off
   * the field (`sitsOut`). `Team::NextPig` 0x499370 and `FirstAlive` 0x4992D0
   * pass over state 1 outside the score game (0x4993CB..0x4993ED;
   * `army/final-army.md` § 5).
   */
  private canAct(pig: Pig): boolean {
    return !isDead(pig) && !this.sitsOut(pig)
  }

  /** Whether a cursor may rest on this pig (`canAct`): what SELECT PIG's
   * cursor steps past (lib/game/selectPig.ts). */
  standingPig(pig: Pig): boolean {
    return this.canAct(pig)
  }

  /** Put the acting side's cursor on its pig `index` — `Team::SetCurrentPig`
   * 0x498F90, which SELECT PIG's cursor moves by (lib/game/selectPig.ts). */
  seatPig(index: number): void {
    const player = this.currentPlayer
    if (index < 0 || index >= player.pigs.length) {
      console.warn(`no pig ${index} on ${player.name} to seat`)
      return
    }
    player.activePig = index
  }

  /** The next pig on the pig list after this one, round to it again, that
   * answers `wanted`; null for none but itself (0x496D0C..0x496D7C). After no
   * pig, the first that does from the list's head (0x490F33). */
  nextOnList(after: Pig['id'] | null, wanted: (pig: Pig) => boolean): Pig | null {
    const from = after === null ? -1 : this.pigList.indexOf(after)
    const order = [...this.pigList.slice(from + 1), ...this.pigList.slice(0, Math.max(from, 0))]
    const pigs = this.players.flatMap((player) => player.pigs)
    for (const id of order) {
      const next = pigs.find((one) => one.id === id)
      if (next !== undefined && wanted(next)) return next
    }
    return null
  }

  /** Whether this side still has anyone standing ON THE FIELD. A side whose
   * only pigs left are off it is out: 0x4990D0 answers so for a side whose
   * every pig is in state 8 or, outside the score game, state 1
   * (0x4990D0..0x499111), and `NextPlayer` picks no side it says that of
   * (0x496619..0x496628; `objects/barrel-hidden.md`). */
  private standing(player: Player): boolean {
    return player.pigs.some((pig) => this.canAct(pig))
  }

  /** The first pig of a squad still standing, or −1 for one wiped out. */
  private firstStanding(player: Player): number {
    return player.pigs.findIndex((pig) => this.canAct(pig))
  }

  /** Where an unseated side's first turn falls: the pig AFTER its first
   * standing one — `Team::NextPig` on an empty cursor (`NO_CURSOR`). A squad
   * of one comes round to that one. */
  private seat(player: Player): number {
    return this.nextStanding(player, this.firstStanding(player))
  }

  /** The next pig of a squad still standing after `from`, or −1 for a side
   * that has been wiped out. A squad of one answers with the same pig. */
  private nextStanding(player: Player, from: number): number {
    for (let step = 1; step <= player.pigs.length; step++) {
      const at = (from + step) % player.pigs.length
      if (this.canAct(player.pigs[at])) return at
    }
    return -1
  }

  /** Whether anyone at all is left to play. */
  get over(): boolean {
    return !this.players.some((player) => this.standing(player))
  }

  /**
   * The acting pig of a battle that is over. The survival game's end and the
   * training ground's still run `NextPlayer` (0x48F9DD..0x48F9EF) but move no
   * cursor: the first side after this one still in it (0x496619..0x496628), on
   * the pig that played its last turn, fallen since or not. A side that never
   * had a turn is seated (0x48F9FA..0x48FA0B), under SELECT PIG on its head
   * (0x49662A..0x49664F). The score game's end asks for nobody (0x48F989), and
   * with no side left there is nobody to ask for (0x48F9DD..0x48F9EB).
   */
  pigAtTheEnd(): Pig {
    if (this.scoreGame !== null) return this.currentPig
    for (let step = 1; step <= this.players.length; step++) {
      const next = this.players[(this.currentPlayerIndex + step) % this.players.length]
      if (!this.standing(next)) continue
      if (next.activePig !== NO_CURSOR) return next.pigs[next.activePig]
      return next.pigs[this.selectPig ? 0 : this.seat(next)]
    }
    return this.currentPig
  }

  /**
   * Hand over to the next player; their squad advances to its next pig.
   *
   * The DEAD are stepped over on both counts — a fallen pig is handed no turn,
   * and a side with none left is passed by rather than handed a turn it cannot
   * take. A pig still off the field is passed over the same way outside the score
   * game (`sitsOut`), and
   * so is a side with nobody else. Only the proving ground's dummies ever come
   * up again, and they are up before this is asked
   * (lib/game/provingDummies.ts); an off-field pig comes in after it, the
   * turn's pig already picked (`letIn`). A battle with nobody
   * standing leaves everything where it is: `over` is what says so.
   */
  endTurn(): void {
    if (this.over) return
    // `Game::NextTurn` counts the turn on the pig whose turn is ending, before
    // the next side is chosen (0x48F726..0x48F72D), and `NextPlayer` the
    // handover (0x496609).
    const ending = this.currentPig
    this.fallbacks.set(ending.id, turnEnded(this.fallbackOf(ending.id)))
    this.handoverCount++
    const player = this.currentPlayer
    // **Under SELECT PIG the side keeps its last pig**: `NextTurn`'s arm for
    // the option calls no `NextPig` (0x48F86E → 0x48F870..0x48F8BB), so the
    // cursor stays where the side's own pick left it.
    const nextPig = this.selectPig ? player.activePig : this.nextStanding(player, player.activePig)
    if (nextPig >= 0) player.activePig = nextPig
    for (let step = 1; step <= this.players.length; step++) {
      const at = (this.currentPlayerIndex + step) % this.players.length
      const next = this.players[at]
      if (!this.standing(next)) continue
      // …having counted a handover for each side passed over on the way
      // (0x4965DD..0x496628).
      this.handoverCount += step - 1
      // **…and a side whose cursor is still empty is seated on its HEAD**,
      // the first pig of its list, standing or not (`NextPlayer` 0x49662A..
      // 0x49664F, the head 0x498FA0). Moving it off a pig that cannot play is
      // the handover's (lib/game/battle/selection.ts, `seatSelected`).
      if (this.selectPig) {
        if (next.activePig === NO_CURSOR) next.activePig = 0
      }
      // A side's FIRST turn is seated now, and it is not on its first pig
      // (`NO_CURSOR`).
      else if (next.activePig === NO_CURSOR) next.activePig = this.seat(next)
      // The pig THIS side left off on may have fallen since — it advances
      // when its own turn ends, so a squad coming back up can be pointing at
      // a body. Step it on before handing anything over.
      else if (!this.canAct(next.pigs[next.activePig])) {
        next.activePig = this.nextStanding(next, next.activePig)
      }
      // Coming back round to a side we have already had is a new turn — the
      // same rule as before, only now a wiped-out side does not get one.
      if (at <= this.currentPlayerIndex) this.turnNumber++
      this.currentPlayerIndex = at
      break
    }
    this.timeLeftSeconds = this.turnSeconds
    this.startingSince = 0
  }
}
