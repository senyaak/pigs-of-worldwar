// PHASE 002 (domain) — THE LAST MISSION'S ENEMY: IZZY alone for two turns, then
// an ACE for each nation but the player's, in by parachute (#704). Pure: FINAL's
// spawn markers as fixtures on flat ground, a headless engine, no install.
//
// `[exe]` `army/final-army.md`:
// - § 1: on map id 24 alone (0x41A580) the launch writes over the enemy's rolled
//   roster (0x41A589..0x41A633).
// - § 2: a computer marker's pig takes the next slot of the one computer side,
//   whatever side bit it carries (0x4A6052..0x4A6110).
// - § 3: the markers (`[measured]` `army/final-markers.py`).
// - § 5: the turns and the arrival.
// - § RETRY: a retried mission is not launched again.
//
// The same army off the shipped FINAL is e2e/002/final-army.spec.ts.

import { test, expect } from '@playwright/test'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'

import { terrain, terrainBlocks } from './fixture'
import { NO_BODY } from '../src/lib/game/body'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { wearerOf } from '../src/lib/game/face/art'
import { FINAL_MAP, finalNames } from '../src/lib/game/finalArmy'
import type { Game, Pig } from '../src/lib/game/game'
import { kill } from '../src/lib/game/health'
import { UNLIMITED } from '../src/lib/game/inventory'
import { BLANK_RECORD, rollTeam } from '../src/lib/game/nameRoll'
import { restingY } from '../src/lib/game/locomotion'
import { mapSquads, musterGame } from '../src/lib/game/muster'
import type { Squad } from '../src/lib/game/muster'
import { LARD, skinOf, speechOf } from '../src/lib/game/nations'
import { seeded } from '../src/lib/game/random'
import { pigBlips } from '../src/lib/game/scanner'
import { SKILL } from '../src/lib/game/skills'
import { spawnTeams } from '../src/lib/game/spawns'
import { walkGrantFor } from '../src/lib/game/walkGrant'
import { turnMusic } from '../src/renderer/src/audio/music'
import type { MapObject } from '../src/lib/formats/pog'

const GUNNER = 1
const ACE = 16
const IN = 0x20
const OFF = 0x40
const PLAYER = 1

/** FINAL's eleven markers, file order: name, class, side bit, field 28, field
 * 29, x, z (army/final-army.md § 3). */
const MARKERS: [string, number, number, number, number, number, number][] = [
  ['HV_ME', GUNNER, 1, IN, 0, 7424, -320],
  ['AC_ME', ACE, 1, OFF, 3, 9920, 8320],
  ['AC_ME', ACE, 2, OFF, 3, -8192, 9088],
  ['AC_ME', ACE, 3, OFF, 3, -7808, -9024],
  ['AC_ME', ACE, 4, OFF, 3, 8704, -8832],
  ['GR_ME', 0, 0, PLAYER, 0, 6912, 256],
  ['GR_ME', 0, 0, PLAYER, 0, -5760, -1152],
  ['GR_ME', 0, 0, PLAYER, 0, -10944, -10816],
  ['GR_ME', 0, 0, PLAYER, 0, 10944, 11264],
  ['AC_ME', ACE, 5, OFF | 4, 3, 1152, 6400],
  ['GR_ME', 0, 0, PLAYER, 0, 2368, 192]
]

const FINAL: MapObject[] = MARKERS.map(([name, type, side, field28, field29, x, z], at) => {
  const fields = new Int16Array(31)
  fields[28] = field28
  fields[29] = field29
  return {
    name,
    id: at + 1,
    type,
    x,
    y: 0,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
})

/** The places the ACEs come down on, in slot order. */
const SPOTS = [
  [9920, 8320],
  [-8192, 9088],
  [-7808, -9024],
  [8704, -8832],
  [1152, 6400]
]

/** The ACEs by nation, British, French, American, Russian, Japanese, German:
 * fetext 0x2F6 + nation (0x41A5EE); IZZY is 0x2F4 (0x41A589). */
const ACES = ['SAINT NICK', 'LE RENARD', 'BIG-MAT', 'YAKOBSKI', 'TAPAZUKI', 'HERR GUERIN']
const STRINGS: string[] = []
STRINGS[0x2f4] = 'IZZY'
ACES.forEach((name, nation) => (STRINGS[0x2f6 + nation] = name))

/** The six nations with a name for each of their nine rows, and Team Lard's twenty. */
const TEAMS = ['A', 'B', 'C', 'D', 'E', 'F', 'L'].map((name, nation) => ({
  name,
  pigNames: Array.from({ length: nation === LARD ? 20 : 9 }, (_, at) => `${name}${at + 1}`)
}))

/** The squads FINAL fields for a player of nation `own`. */
const squadsFor = (own: number, seed = 7): Squad[] =>
  mapSquads(FINAL, TEAMS, [own, LARD], undefined, 1, seeded(seed), finalNames(FINAL_MAP, STRINGS))

const flat = (): number => 0
const ground = terrain(flat)
const gameFor = (own: number, seed = 7): Game =>
  musterGame({ squads: squadsFor(own, seed), map: FINAL_MAP, ground, bodyOf: () => NO_BODY })

const enemy = (game: Game): Pig[] => game.players[1].pigs

/** FINAL's battle, the player Russian, its opening frame over. */
function battle() {
  const game = gameFor(3)
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: ground
  })
  engine.update(STEP_SECONDS)
  /** The turn run out on the spot and handed over. */
  const handOver = (): void => {
    game.cutTurnStart()
    game.hurryTurn(STEP_SECONDS / 2)
    engine.update(STEP_SECONDS)
    engine.battle.cutTurnBeat()
  }
  /** Every canopy down, and the still frames after, which put the card up. */
  const land = (): void => {
    for (let steps = 0; engine.battle.situation().dropping && steps < 2000; steps++) engine.update(STEP_SECONDS)
    expect(engine.dropIn.running(), 'everybody is down').toBe(false)
    engine.update(STEP_SECONDS)
  }
  return { game, engine, events, handOver, land }
}

test('R1 the enemy opens as IZZY alone, a Team Lard gunner whose marker puts him inside', { tag: '@nodata' }, () => {
  const { game, engine } = battle()
  const [izzy, ...aces] = enemy(game)
  // exe: 0x41A589..0x41A5D4 — slot 0's name is fetext 0x2F4; the first marker in
  // the file is the gunner's (army/final-army.md § 3), inside by bit 5 of field
  // 28 (0x4A5D0F).
  expect(izzy).toMatchObject({ name: 'IZZY', pigClass: GUNNER, position: { x: 7424, z: -320 } })
  expect(game.startingInside.has(izzy.id)).toBe(true)
  // exe: 0x41A5D4 leaves slot 0's nation the launch's own, 6, so he wears skin
  // 6 (0x4A60E1) and Lard's face table: relaxed eyes are drawn angry (0x441277).
  expect(izzy.nation).toBe(LARD)
  expect(wearerOf(izzy.pigClass, skinOf(izzy.nation)).lard).toBe(true)
  // Nobody else is there — exe: the constructor's off-field arm, 0x466FAD.
  expect(aces.every((ace) => game.waiting(ace))).toBe(true)
  expect(engine.snapshot().pigs.map((pig) => pig.id)).toEqual([...game.players[0].pigs, izzy].map((pig) => pig.id))
})

test('R1 IZZY keeps the voice and the origin the launch rolled for slot 0', { tag: '@nodata' }, () => {
  // exe: 0x41A589..0x41A5D4 writes slot 0's name and nothing else, so `+2` and
  // `+3` stay the Lard row's (0x48263F, 0x48264C).
  const [row] = rollTeam(LARD, BLANK_RECORD, seeded(7))
  expect(enemy(gameFor(3))[0]).toMatchObject({ voice: row.identity + 1, origin: row.nation })
})

test('R2 the five ACEs: every nation but the player\'s in the exe\'s order, each on its own spot', { tag: '@nodata' }, () => {
  for (let own = 0; own < 6; own++) {
    const aces = enemy(gameFor(own)).slice(1)
    // exe: 0x41A5DE..0x41A633 — n = 0..5 but the player's nation into the next
    // slot from 1 on: the name fetext 0x2F6 + n, the nation n.
    const abroad = [0, 1, 2, 3, 4, 5].filter((nation) => nation !== own)
    expect(aces.map((ace) => ace.name), `for nation ${own}`).toEqual(abroad.map((nation) => ACES[nation]))
    // exe: each wears its own nation's skin (0x41A621, 0x4A60E1) and speaks its
    // language (0x41A629).
    expect(aces.map((ace) => ace.nation)).toEqual(abroad)
    expect(aces.map((ace) => ace.origin)).toEqual(abroad)
    // exe: the markers take the slots in file order (0x4A6052..0x4A6110).
    expect(aces.map((ace) => [ace.position.x, ace.position.z])).toEqual(SPOTS)
  }
})

test('#706 R4 FINAL on the second lap: IZZY in the former nation\'s uniform, the five ACEs never German', { tag: '@nodata' }, () => {
  // exe: army/campaign-lap.md § 4 — on the lap the player is nation 6 and the
  // enemy at every position the former nation, American here (the debrief's
  // stamp, 0x484F2E; read at the launch, 0x41A401). Slot 0 keeps the launch's
  // nation (0x41A5D4); the ACE loop skips only nation 6, so the slots from 1
  // take n = 0..4 and run out before the German, 5 (0x41A5DE..0x41A633).
  const former = 2
  const squads = mapSquads(FINAL, TEAMS, [LARD, former], undefined, 1, seeded(7), finalNames(FINAL_MAP, STRINGS))
  const [izzy, ...aces] = enemy(musterGame({ squads, map: FINAL_MAP, ground, bodyOf: () => NO_BODY }))
  expect([izzy.name, izzy.nation]).toEqual(['IZZY', former])
  expect(aces.map((ace) => [ace.name, ace.nation])).toEqual([0, 1, 2, 3, 4].map((nation) => [ACES[nation], nation]))
})

test('R2 all five come in at once when the enemy\'s second turn starts, each from 2560 up', { tag: '@nodata' }, () => {
  const { game, engine, events, handOver } = battle()
  const [izzy, ...aces] = enemy(game)
  // The enemy's first turn is handover 1 and the player's second 2: still alone.
  handOver()
  expect(game.currentPig).toBe(izzy)
  handOver()
  expect(aces.every((ace) => game.waiting(ace))).toBe(true)
  const from = events.length
  handOver()
  // exe: handover 3 reaches every ACE's field 29, and the walker does not stop
  // after one (0x4973CD..0x4973D3, 0x4973A2..0x49743C).
  expect(game.handovers).toBe(3)
  expect(events.slice(from).filter((event) => event.kind === 'arrived')).toEqual(
    aces.map((ace) => ({ kind: 'arrived', pig: ace.id }))
  )
  // exe: 0x467820 — 0xA00, 2560, above the spot.
  for (const ace of aces) {
    expect(restingY(ground, ace.position.x, ace.position.z) - ace.position.y).toBeCloseTo(0xa00)
  }
  expect(engine.dropIn.running()).toBe(true)
  // …and the turn is IZZY's still: NextTurn picks its pig (0x48F8C6) before it
  // lets them in (0x48FBB9).
  expect(game.currentPig).toBe(izzy)
})

test('R3 an ACE has 200 points, the Hero\'s walk and the SHOCKWAVE without end; IZZY is a plain gunner', { tag: '@nodata' }, () => {
  const [izzy, ...aces] = enemy(gameFor(0))
  for (const ace of aces) {
    // exe: class record 16, 0x4D0AE0 — health 0x6400, walk 15, the kit's last
    // pair 56 ∞ (army/final-army.md § 4), the eleventh slot once the copy is
    // re-sorted (skills/shockwave-held.md, 0x466D10).
    expect(ace).toMatchObject({ pigClass: ACE, health: 200 })
    expect(walkGrantFor(ace.record)).toBe(15)
    expect(ace.carrying[10]).toEqual({ skill: SKILL.SHOCKWAVE, amount: UNLIMITED })
    // exe: 0x441277 — Lard's angry eyes go by skin 6, and an ACE's is its own.
    expect(wearerOf(ace.pigClass, skinOf(ace.nation)).lard).toBe(false)
  }
  // exe: class record 1, 0x4D0360 — 0x2580, 75 points, walk 13.
  expect(izzy.health).toBe(75)
  expect(walkGrantFor(izzy.record)).toBe(13)
})

test('R3 an ACE speaks and is played in its own nation\'s language, IZZY in his Lard row\'s', { tag: '@nodata' }, () => {
  const { game, events, handOver, land } = battle()
  const heard = new Map<Pig['id'], Extract<BattleEvent, { kind: 'turnBegan' }>>()
  for (let turn = 1; turn <= 15; turn++) {
    handOver()
    land()
    const began = events.filter((event) => event.kind === 'turnBegan').at(-1)
    if (began?.kind !== 'turnBegan') throw new Error('no turn began')
    heard.set(began.pig, began)
  }
  // The player is Russian: British, French, American, Japanese, German. exe:
  // the set a turn's sting is picked from is the acting pig's `[pig+0x1E9]`, as
  // a skin (0x49122E), and its lines' language the same byte (0x43B00E).
  // (No brain sits in this engine, so the side is said to be the computer's here.)
  const turns = enemy(game).map((pig) => heard.get(pig.id))
  const skins = turns.map((turn) => (turn ? turnMusic({ ...turn, computer: true })?.skin : undefined))
  expect(skins.slice(1)).toEqual([0, 2, 1, 5, 3])
  expect(turns.slice(1).map((turn) => turn && speechOf(turn.origin))).toEqual(['EN', 'FR', 'AM', 'JA', 'GE'])
  // IZZY's is his row's nation, never Lard's seventh set.
  const [row] = rollTeam(LARD, BLANK_RECORD, seeded(7))
  expect(skins[0]).toBe(skinOf(row.nation))
})

test('R4 the enemy\'s turns go IZZY, IZZY, the five ACEs in order, IZZY, and pass over the dead', { tag: '@nodata' }, () => {
  const { game, handOver, land } = battle()
  const takes = (turns: number): string[] => {
    const names: string[] = []
    while (names.length < turns) {
      handOver()
      land()
      if (game.currentPlayer === game.players[1]) names.push(game.currentPig.name)
    }
    return names
  }
  // exe: Team::NextPig takes the next pig of the list that is in neither state 8
  // nor 1 (0x4993CB..0x4993ED); the list is the markers' order.
  const ORDER = ['SAINT NICK', 'LE RENARD', 'BIG-MAT', 'TAPAZUKI', 'HERR GUERIN']
  expect(takes(8)).toEqual(['IZZY', 'IZZY', ...ORDER, 'IZZY'])
  const fallen = enemy(game)[2]
  kill(fallen, () => {})
  fallen.gone = true
  expect(takes(5)).toEqual(['SAINT NICK', 'BIG-MAT', 'TAPAZUKI', 'HERR GUERIN', 'IZZY'])
})

test('the battle map colours each ACE by its own uniform', { tag: '@nodata' }, () => {
  const { game, handOver, land } = battle()
  for (let turn = 1; turn <= 3; turn++) {
    handOver()
    land()
  }
  const scene = { away: (pig: Pig) => game.waiting(pig), inside: () => false, targeting: false }
  const colours = pigBlips([game.players[1]], -1, 0, scene, SHIPPED_PATCHES).map((blip) => blip.colour.join())
  // exe: scanner/blips.md, 0x440C13 — `[pig+0x1E4]` picks the colour, so five
  // uniforms are five colours.
  expect(new Set(colours.slice(1)).size).toBe(5)
})

test('RETRY meets the same six pigs: the army is its launch\'s roll and nothing else', { tag: '@nodata' }, () => {
  // exe: RETRY's road out of the debrief (0x47E712, 0x47E8DA, 0x47E91F) reaches
  // neither the launch 0x41A320 nor Team::Create on the enemy's record, so the
  // roster stands as it was left (army/final-army.md § RETRY).
  const roster = (seed: number) =>
    enemy(gameFor(0, seed)).map(({ name, voice, origin, nation }) => ({ name, voice, origin, nation }))
  expect(roster(7)).toEqual(roster(7))
  expect(roster(7)).not.toEqual(roster(8))
})

test('RETRY against any Team Lard side meets the same pigs, and a fresh start rolls others (#1284)', { tag: '@nodata' }, () => {
  // exe: 0x41A320 rolls them, and RETRY's road never runs it (0x47E712,
  // 0x47E8DA). That the app keeps the roll is e2e/002/final-army.spec.ts's.
  const side = (launchRoll: number) => {
    const [, theirs] = mapSquads(FINAL, TEAMS, [0, LARD], undefined, 1, seeded(launchRoll), finalNames('DEVI', STRINGS))
    return { voices: theirs.pigVoices, origins: theirs.pigOrigins }
  }
  expect(side(7), 'R1').toEqual(side(7))
  expect(side(8), 'R2').not.toEqual(side(7))
})

test('UNCHANGED: off FINAL the names are nobody\'s, and a Lard side stays the rolled one', { tag: '@nodata' }, () => {
  // exe: `cmp eax, 0x18` on the map id, 0x41A580.
  expect(finalNames('DEVI', STRINGS)).toBeNull()
  const [, theirs] = mapSquads(FINAL, TEAMS, [0, LARD], undefined, 1, seeded(7), finalNames('DEVI', STRINGS))
  expect(theirs.pigNations).toEqual(Array.from({ length: 6 }, () => LARD))
  expect(theirs.pigOrigins).toEqual(rollTeam(LARD, BLANK_RECORD, seeded(7)).slice(0, 6).map((row) => row.nation))
})

test('UNCHANGED: players\' markers are still one side a bit, the computer\'s one side last', { tag: '@nodata' }, () => {
  // exe: 0x4A5D2A — only a marker with bit 0 of field 28 clear is the computer's.
  expect(spawnTeams(FINAL).map((side) => side.map((at) => at.record))).toEqual([
    [6, 7, 8, 9, 11],
    [1, 2, 3, 4, 5, 10]
  ])
  const arena = FINAL.map((marker) => {
    const fields = new Int16Array(marker.fields)
    fields[28] = PLAYER
    return { ...marker, fields }
  })
  expect(spawnTeams(arena).map((side) => side[0].team)).toEqual([0, 1, 2, 3, 4, 5])
})
