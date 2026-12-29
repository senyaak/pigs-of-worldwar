// PHASE 000 (formats) — WHICH SKILLS A PLAYER CAN GET, AND WHERE.
//
// The owner's order of 2026-11-29: nothing is built for a skill a player
// cannot meet. This is the measurement that order asks for, over the 61
// shipped POGs and the 17 class kits, one row per skill against every way a
// pig can come by one. `docs/facts/weapons/reachable.md` carries the result in
// words; the disasm note that lists every crate maker is
// `skills/crate-makers.md` (every caller of the crate constructor 0x464150).
//
// The ROUTES, each with where it was read:
//
// - KIT — `CLASS_KIT` (exe 0x4d02e0, lib/game/kits.ts). A kit counts for a
//   class the promotion tree reaches from the GRUNT (0x4D2980,
//   lib/game/ranks.ts), or for a class a spawn marker names (lib/game/spawns.ts).
//   That is the record a pig gets in a ONE-player game.
// - FAMILY — records 17..22 of the same table, the kit every pig gets in a
//   game of TWO OR MORE players (`FAMILY_KIT`, lib/game/kits.ts; the picker
//   that hands them out is lib/game/classRecords.ts).
// - CRATE — a POG record with field 14 = 19, its contents through 0x4D9DC8
//   (lib/game/pickups.ts, read at 0x4A5B7A; `Map::Load` builds it at 0x4A5C0C).
//   A crate with nothing written in it gives one of `RANDOM_DROP`'s 31 (0x465485);
//   the table does not print it, and the last test names the maps.
// - OBJECTIVE — a record whose COMMAND makes a crate: field 14 = 1 or 13 run by
//   0x4AA170 (0x4AA298, 0x4AA5A8) when the object is finished, 7 run by
//   0x4A7730 (0x4A7C55). The loader turns field 15's high byte into a skill
//   through 0x4D9DC8 for exactly these three (0x4A624A..0x4A6284), and 0xFF is
//   health. `skills/crate-makers.md`.
// - MOUNT — a building or vehicle whose own magazine the pig fires from
//   while inside (`MOUNT_SKILLS` below).
// - DOOR — a building or vehicle a pig can get into: the door button by it
//   puts 60 or 61 in the pig's hand without the menu (`DOOR_MODELS` below).
// - DROPS that no map data names: the airship's wreck, the random drop, the
//   generated level's crates and the AI's skip-turn ladder (the constants
//   below).
//
// A record counts only if the game builds it for that many players — the
// loader's own test at 0x4a58cb (lib/formats/pog.ts, `existsForPlayers`): ONE
// player on a campaign map (the campaign is one player, `[0x5206F0] == 1`,
// `debrief/notes.md`), any of one to four on the rest.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadGameText } from '../../src/main/assets'
import { MOST_PLAYERS, existsForPlayers, parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { CLASS_KIT, FAMILY_KIT } from '../../src/lib/game/kits'
import { CAMPAIGN, MAP_NAMES } from '../../src/lib/game/missions'
import { UNWRITTEN, pickupsOf } from '../../src/lib/game/pickups'
import { ROLLED_SKILLS } from '../../src/lib/game/crateRoll'
import { promotionsFrom } from '../../src/lib/game/ranks'
import { BUILDING_NAMES } from '../../src/lib/game/buildings'
import { SKILL_COUNT, skillFromCrate, skillName } from '../../src/lib/game/skills'
import { mapSpawns } from '../../src/lib/game/spawns'
import { VEHICLE_NAMES } from '../../src/lib/game/vehicles'

/** exe: objects/airship.md, 0x49AD7C — `rand % 3` picks 57, 58 or 59, on any
 * map but the training ground, while fewer than five crates are alive. */
const WRECK = [57, 58, 59]

/** exe: skills/crate-makers.md, GiveSkill 0x4654B4 and the 31-entry jump table
 * 0x465A28 — what a random-drop crate (model 0x16, skill −1, made at 0x49762E)
 * hands over, one in 31 each. The drop is shut unless the battle's setup
 * 0x4307B0 took its branch for more than one player (0x430862). */
const RANDOM_DROP = [
  5, 6, 8, 9, 10, 14, 15, 16, 17, 18, 20, 21, 22, 24, 25, 26, 28, 29, 31, 32, 33,
  34, 35, 36, 37, 38, 50, 56, 57, 58, 59
]

/** exe: skills/crate-makers.md, the 19-row `{skill, amount, weight}` table
 * 0x4532B0 builds (0x4532CF..0x453485) — the crates a GENERATED level lies
 * about, only for a map id of 0x35 or more (0x453F8A). */
const GENERATED = [50, 16, 31, 28, 11, 26, 25, 24, 32, 34, 15, 18, 54, 21, 13, 10, 38, 59, 58]

/** exe: skills/crate-makers.md, 0x496FDD / 0x4970CE / 0x4971C9 / 0x4972CA — the
 * crates an AI pig is handed for skipping turn after turn (the team test
 * vtbl+0x18 == 2 at 0x496ED6). Nobody on the player's side is ever given one. */
const SKIP_LADDER = [29, 57, 50, 58]

/** exe: skills/notes.md, the menu builder 0x468F13 — the menu's last cell is
 * 65 SKIP TURN, unlimited, whatever the pig carries. */
const ALWAYS_ON_MENU = [65]

/** The opcodes whose command makes a skill crate (exe 0x4A624A). */
const OBJECTIVE_OPCODES = [1, 7, 13]
/** Field 15's high byte that means a HEALTH crate, never remapped (0x4A626E). */
const HEALTH_BYTE = 0xff

/**
 * What each mount fires from while a pig is inside it, by the model name a
 * POG record carries:
 * - BIG_GUN — exe: weapons/artillery.md, 0x43F4B1: 39..44, its six shells;
 * - PILLBOX — exe: weapons/emplaced.md, 0x43F439: 45 and 46;
 * - TANK — exe: skills/crate-makers.md, 0x499B09: 47 and 48;
 * - AM_TANK — exe: skills/crate-makers.md, 0x499B90: 48 and 49;
 * - AMLAUNCH and CARRY, the troop carriers — exe: skills/menu.md § A
 *   vehicle's magazine, 0x499C15: 62 EJECT PIG, the menu's first cell.
 */
const MOUNT_SKILLS: ReadonlyMap<string, readonly number[]> = new Map([
  ['BIG_GUN', [39, 40, 41, 42, 43, 44]],
  ['PILLBOX', [45, 46]],
  ['TANK', [47, 48]],
  ['AM_TANK', [48, 49]],
  ['AMLAUNCH', [62]],
  ['CARRY', [62]]
])

/**
 * What the door button hands a pig by a building or vehicle it can get into,
 * and by which model names a POG record places one (exe: skills/menu.md § 60
 * VEHICLE INOUT and 61 BUILDING INOUT, the door button's writes 0x492997 and
 * 0x492F0C): 60 by a vehicle, 61 by a building. The scans that pick what a pig
 * may get into (objects/door-scan.md, 0x46C680 for a vehicle, 0x46C8F0 for a
 * building) refuse no kind of building and, of the vehicles, only PP1
 * (0x46C742). Every building kind has room (objects/buildings.md, 0x4c2e08).
 */
const DOOR_MODELS: ReadonlyMap<number, readonly string[]> = new Map([
  [60, VEHICLE_NAMES.filter((name) => name !== 'PP1')],
  [61, BUILDING_NAMES]
])

/** Which part of the game a POG belongs to. */
enum Part {
  /** One of the 26 maps the campaign walks (0x4D17F0). */
  Campaign = 'campaign',
  /** A map id past the campaign: the skirmish arenas, the GEN* sets, and DEMO,
   * DVAL and DEMO2, which no menu offers (exe: frontend/skirmish-level-select.md,
   * the lists 0x4D2B10..0x4D2ED0). The table prints those three too; no
   * verdict rests on them. */
  Other = 'other',
  /** A file no map id names (0x4D1990), which nothing can load. */
  Unnamed = 'unnamed'
}

interface GameMap {
  name: string
  part: Part
  objects: MapObject[]
}

/** The 61 POGs, the campaign's in its own order, then the rest of the map
 * table in id order, then what no id names. */
function shippedMaps(): GameMap[] {
  const dir = path.join(GAME_DIR, 'Maps')
  const files = new Map(
    readdirSync(dir)
      .filter((file) => file.toUpperCase().endsWith('.POG'))
      .map((file) => [file.replace(/\.pog$/i, '').toUpperCase(), file])
  )
  const campaign: readonly string[] = CAMPAIGN.map((id) => MAP_NAMES[id])
  const other = MAP_NAMES.filter((name) => !campaign.includes(name))
  const unnamed = [...files.keys()]
    .filter((name) => !(MAP_NAMES as readonly string[]).includes(name))
    .sort()
  const ordered: [string, Part][] = [
    ...campaign.map((name): [string, Part] => [name, Part.Campaign]),
    ...other.map((name): [string, Part] => [name, Part.Other]),
    ...unnamed.map((name): [string, Part] => [name, Part.Unnamed])
  ]
  return ordered.map(([name, part]) => {
    const file = files.get(name)
    if (file === undefined) throw new Error(`no ${name}.POG in ${dir}`)
    const all = parsePog(readFileSync(path.join(dir, file)))
    const players = part === Part.Campaign ? [1] : [1, 2, 3, 4].slice(0, MOST_PLAYERS)
    return {
      name,
      part,
      objects: all.filter((object) => players.some((n) => existsForPlayers(object, n)))
    }
  })
}

/** Every class the promotion tree reaches from the GRUNT. */
function treeClasses(): Set<number> {
  const reached = new Set([0])
  const queue = [0]
  while (queue.length > 0) {
    const from = queue.shift() as number
    for (const step of promotionsFrom(from)) {
      if (reached.has(step.to)) continue
      reached.add(step.to)
      queue.push(step.to)
    }
  }
  return reached
}

/** Where a player meets a skill, best first. */
enum Verdict {
  /** In the campaign, in the player's own hands. */
  Campaign = 'CAMPAIGN',
  /** In the campaign only in an ENEMY's hands — used against the player, and
   * the player's only by theft (54 PICK POCKET, lib/game/pickpocket.ts): a
   * death spills no kit slot (`skills/shockwave-held.md`, 0x468477). */
  CampaignEnemy = 'CAMPAIGN-ENEMY',
  /** Only off the campaign: another map, or a drop only those games have. */
  Skirmish = 'SKIRMISH',
  /** Only in a game of two or more players, which the campaign never is
   * (`[0x5206F0] == 1`, `debrief/notes.md`): a family record's kit
   * (`FAMILY_KIT`), or the random drop (0x430862). */
  TwoOrMorePlayers = 'TWO-OR-MORE-PLAYERS',
  Nowhere = 'NOWHERE'
}

interface Row {
  skill: number
  name: string
  /** Tree classes whose kit holds it. */
  kit: number[]
  /** Family records (17..22) whose kit holds it. */
  family: number[]
  /** A class outside the tree whose kit holds it → `MAP(side)` entries. */
  marked: string[]
  crates: string[]
  objectives: string[]
  mounts: string[]
  /** The buildings or vehicles whose door hands it over → `MODEL@MAP,…`. */
  doors: string[]
  drops: string[]
  verdict: Verdict
}

/** `NAME×n` per map, in map order. */
function tally(hits: string[]): string[] {
  const counts = new Map<string, number>()
  for (const hit of hits) counts.set(hit, (counts.get(hit) ?? 0) + 1)
  return [...counts].map(([map, n]) => (n === 1 ? map : `${map}×${n}`))
}

function measure(maps: GameMap[], strings: string[]): Row[] {
  const tree = treeClasses()
  const campaignMaps = new Set(maps.filter((m) => m.part === Part.Campaign).map((m) => m.name))
  const reachable = maps.filter((m) => m.part !== Part.Unnamed)

  // Every hit, per skill, as the map name it was on.
  const crateHits = new Map<number, string[]>()
  const objectiveHits = new Map<number, string[]>()
  // The maps every model name stands on, for the mounts and the doors.
  const modelMaps = new Map<string, Set<string>>()
  const markerSides = new Map<number, Set<string>>()
  const push = <K>(into: Map<K, string[]>, key: K, map: string): void => {
    into.set(key, [...(into.get(key) ?? []), map])
  }
  for (const map of reachable) {
    for (const pickup of pickupsOf(map.objects)) {
      if (pickup.kind === 'crate' && pickup.skill !== null && pickup.skill !== UNWRITTEN) push(crateHits, pickup.skill, map.name)
    }
    for (const object of map.objects) {
      const opcode = object.fields[14]
      const byte = (object.fields[15] >> 8) & 0xff
      if (OBJECTIVE_OPCODES.includes(opcode) && byte !== HEALTH_BYTE) {
        const skill = skillFromCrate(byte)
        if (skill !== null) push(objectiveHits, skill, map.name)
      }
      const model = object.name.toUpperCase()
      modelMaps.set(model, (modelMaps.get(model) ?? new Set()).add(map.name))
    }
    for (const spawn of mapSpawns(map.objects)) {
      if (tree.has(spawn.pigClass)) continue
      const side = spawn.player ? 'player' : 'enemy'
      markerSides.set(
        spawn.pigClass,
        (markerSides.get(spawn.pigClass) ?? new Set()).add(`${map.name}(${side})`)
      )
    }
  }

  const rows: Row[] = []
  for (let skill = 0; skill < SKILL_COUNT; skill++) {
    const holders = CLASS_KIT.flatMap((kit, pigClass) =>
      kit.some(([held]) => held === skill) ? [pigClass] : []
    )
    const kit = holders.filter((pigClass) => tree.has(pigClass))
    const family = [...FAMILY_KIT]
      .filter(([, held]) => held.some(([one]) => one === skill))
      .map(([record]) => record)
    const marked = holders
      .filter((pigClass) => !tree.has(pigClass))
      .flatMap((pigClass) => [...(markerSides.get(pigClass) ?? [])].map((at) => `${pigClass}:${at}`))
    const crates = tally(crateHits.get(skill) ?? [])
    const objectives = tally(objectiveHits.get(skill) ?? [])
    const placed = (model: string): string[] => {
      const on = [...(modelMaps.get(model) ?? [])]
      return on.length === 0 ? [] : [`${model}@${on.join(',')}`]
    }
    const mounts = [...MOUNT_SKILLS]
      .filter(([, skills]) => skills.includes(skill))
      .flatMap(([mount]) => placed(mount))
    const doorModels = DOOR_MODELS.get(skill) ?? []
    const doors = doorModels.flatMap(placed)
    const drops = [
      WRECK.includes(skill) ? 'wreck' : '',
      RANDOM_DROP.includes(skill) ? 'random' : '',
      GENERATED.includes(skill) ? 'generated' : '',
      SKIP_LADDER.includes(skill) ? 'ladder(AI)' : '',
      ALWAYS_ON_MENU.includes(skill) ? 'menu' : ''
    ].filter((one) => one !== '')

    const onCampaign = (entries: string[]): boolean =>
      entries.some((entry) => campaignMaps.has(entry.split('×')[0]))
    const onCampaignMap = (model: string): boolean =>
      [...(modelMaps.get(model) ?? [])].some((m) => campaignMaps.has(m))
    const mountOnCampaign = [...MOUNT_SKILLS].some(
      ([mount, skills]) => skills.includes(skill) && onCampaignMap(mount)
    )
    const doorOnCampaign = doorModels.some(onCampaignMap)
    const markedOn = (side: string, campaign: boolean): boolean =>
      marked.some((entry) => {
        const [, at] = entry.split(':')
        const map = at.split('(')[0]
        return at.endsWith(`(${side})`) && campaignMaps.has(map) === campaign
      })
    let verdict = Verdict.Nowhere
    if (
      kit.length > 0 ||
      onCampaign(crates) ||
      onCampaign(objectives) ||
      mountOnCampaign ||
      doorOnCampaign ||
      WRECK.includes(skill) ||
      ALWAYS_ON_MENU.includes(skill) ||
      markedOn('player', true)
    ) {
      verdict = Verdict.Campaign
    } else if (markedOn('enemy', true) || SKIP_LADDER.includes(skill)) {
      // The ladder is the AI's alone (0x496ED6), and it runs in the campaign.
      verdict = Verdict.CampaignEnemy
    } else if (
      crates.length > 0 ||
      objectives.length > 0 ||
      mounts.length > 0 ||
      doors.length > 0 ||
      GENERATED.includes(skill) ||
      markedOn('player', false) ||
      markedOn('enemy', false)
    ) {
      verdict = Verdict.Skirmish
    } else if (family.length > 0 || RANDOM_DROP.includes(skill)) {
      verdict = Verdict.TwoOrMorePlayers
    }
    rows.push({
      skill,
      name: skillName(strings, skill),
      kit,
      family,
      marked,
      crates,
      objectives,
      mounts,
      doors,
      drops,
      verdict
    })
  }
  return rows
}

const line = (row: Row): string =>
  [
    `${row.skill} ${row.name}`,
    row.verdict,
    `kit ${row.kit.join(',') || '-'}`,
    `family ${row.family.join(',') || '-'}`,
    `marker ${row.marked.join(' ') || '-'}`,
    `crate ${row.crates.join(' ') || '-'}`,
    `objective ${row.objectives.join(' ') || '-'}`,
    `mount ${row.mounts.join(' ') || '-'}`,
    `door ${row.doors.join(' ') || '-'}`,
    `drop ${row.drops.join(',') || '-'}`
  ].join(' | ')

let rows: Row[] = []

test.beforeAll(async () => {
  const maps = shippedMaps()
  // measured: the install's own Maps/ folder — 61 POGs, two of them named by
  // no map id (EASY and HILLBASE).
  expect(maps.length).toBe(61)
  expect(maps.filter((m) => m.part === Part.Unnamed).map((m) => m.name)).toEqual(['EASY', 'HILLBASE'])
  rows = measure(maps, await loadGameText(GAME_DIR, 'gtext'))
  console.log(rows.map(line).join('\n'))
})

test('R1: the table, one row per skill', () => {
  expect(rows.map(line)).toEqual(PINNED)
})

test('R1: 23 CONFUSION, 24 FREEZE and 25 MADNESS', () => {
  const [confusion, freeze, madness] = [23, 24, 25].map((skill) => rows[skill])
  // CONFUSION: in no kit (exe 0x4d02e0), in no crate or command of any map
  // (measured: the 61 POGs), and on neither drop table (exe 0x465A28,
  // 0x4532B0) — nowhere.
  expect(line(confusion)).toBe(
    '23 CONFUSION GAS | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -'
  )
  // FREEZE and MADNESS: in no kit and on no campaign map, but placed crates
  // carry them on skirmish arenas (measured: the 61 POGs, contents through
  // 0x4D9DC8), and both are on the random drop's list (exe 0x465A28, a game of
  // two or more players) and the generated level's table (exe 0x4532B0, the
  // GEN* sets) — skirmish only.
  expect(line(freeze)).toBe(
    '24 FREEZE GAS | SKIRMISH | kit - | family - | marker - | crate DVAL×6 ICE DVAL2×6 | objective - | mount - | door - | drop random,generated'
  )
  expect(line(madness)).toBe(
    '25 MADNESS GAS | SKIRMISH | kit - | family - | marker - | crate DBOWL×12 CMASS×9 DEMO2 | objective - | mount - | door - | drop random,generated'
  )
})

test('#1669: a placed crate that hands over a roll gives no skill a new verdict', () => {
  // exe: 0x4654B4..0x4655C7 — the random drop's own hand-over.
  expect([...ROLLED_SKILLS].sort((a, b) => a - b)).toEqual(RANDOM_DROP)
  const maps = shippedMaps().filter((map) =>
    pickupsOf(map.objects).some((one) => one.kind === 'crate' && one.skill === UNWRITTEN)
  )
  // measured: skirmish maps all, so each of the 31 is met at least there…
  expect(maps.map(({ name, part }) => `${name} ${part}`).sort()).toEqual(['CMASS other', 'DEMO2 other', 'ICEFLOW other', 'RIDGE other', 'SEPIA1 other'])
  // …which each is without them.
  for (const skill of ROLLED_SKILLS) {
    expect([Verdict.Campaign, Verdict.Skirmish, Verdict.CampaignEnemy], `${skill}`).toContain(rows[skill].verdict)
  }
})

test('R1: 30 GRENADE LAUNCHER, with two or more players', () => {
  // exe: skills/class-records.md, 0x4669DE..0x466A65 — with more than one
  // player every pig's kit is its family record's (copied at 0x466CB7), and
  // records 17, 19, 20 and 21 hold 30 unlimited (skills/class-records.py). No
  // class's own row 0..16 holds it (exe 0x4d02e0), no crate, command or mount
  // of the 61 POGs gives it (measured), and no drop table lists it (exe
  // 0x49AD7C, 0x465A28, 0x4532B0, 0x496FDD..0x4972CA) — so only in a game of
  // two or more players.
  expect(line(rows[30])).toBe(
    '30 GRENADE LAUNCHER | TWO-OR-MORE-PLAYERS | kit - | family 17,19,20,21 | marker - | crate - | objective - | mount - | door - | drop -'
  )
})

test('the skills had only with two or more players', () => {
  // exe: skills/class-records.md — of the skills the family records 17..22
  // hold, only 30 is in no one-player route; every other one of them reads
  // CAMPAIGN in the table. The random drop's (exe 0x465A28) all have a
  // one-player route too.
  expect(
    rows.filter((row) => row.verdict === Verdict.TwoOrMorePlayers).map((row) => row.skill)
  ).toEqual([30])
})

test('R1: the controls 60, 61, 62 in the campaign; 63, 64, 66 nowhere', () => {
  const campaign = new Set<string>(CAMPAIGN.map((id) => MAP_NAMES[id]))
  /** The campaign maps a `MODEL@MAP,…` list names, sorted. */
  const campaignMapsOf = (entries: string[]): string[] =>
    [...new Set(entries.flatMap((entry) => entry.split('@')[1].split(',')))]
      .filter((map) => campaign.has(map))
      .sort()
  const [vehicle, building, eject] = [60, 61, 62].map((skill) => rows[skill])

  // exe: skills/menu.md § 60 VEHICLE INOUT and 61 BUILDING INOUT, 0x492997 —
  // the door button by a vehicle puts 60 in hand, never the menu; the scan
  // 0x46C680 refuses only PP1 (0x46C742). The campaign places vehicles on
  // three maps (objects/vehicle-kinds.md, over the 61 POGs): six TANKs on
  // OASIS, two CARRYs on SNAKE, one AMLAUNCH on BAY.
  expect(vehicle.verdict).toBe(Verdict.Campaign)
  expect(campaignMapsOf(vehicle.doors)).toEqual(['BAY', 'OASIS', 'SNAKE'])

  // exe: skills/menu.md, 0x492F0C — by a building the door button puts 61 in
  // hand; the scan 0x46C8F0 refuses no kind (objects/door-scan.md). Every
  // kind is placed on a campaign map: the BIG_GUNs of GUNS, MEDIX and KEEP
  // and the PILLBOXes of TWIN, FJORDS, SNAKE, KEEP, TESTER and FINAL
  // (weapons/artillery.md § Where the guns stand), and the tents and shelters
  // (measured: the 61 POGs) — seventeen campaign maps in all.
  expect(building.verdict).toBe(Verdict.Campaign)
  expect(building.doors.map((entry) => entry.split('@')[0])).toEqual(BUILDING_NAMES)
  expect(campaignMapsOf(building.doors)).toEqual([
    'BRIDGE', 'CAMP', 'EMPLACE', 'FINAL', 'FJORDS', 'GUNS', 'KEEP', 'LIBERATE', 'MASHED',
    'MEDIX', 'RUMBLE', 'SNAKE', 'SNIPER', 'SUPLINE', 'TESTER', 'TRENCH', 'TWIN'
  ])

  // exe: skills/menu.md § A vehicle's magazine, 0x499C15 — the troop
  // carriers, AMLAUNCH and CARRY, hold {62, 0} as the menu's first cell;
  // menu-skills.py finds them on BAY (one AMLAUNCH) and SNAKE (two CARRYs).
  expect(eject.verdict).toBe(Verdict.Campaign)
  expect(eject.mounts).toEqual(['AMLAUNCH@BAY', 'CARRY@SNAKE'])

  // exe: skills/menu.md § 63 MAP VIEW, 64 BINOCULARS, 66 SURRENDER — the
  // builder's one literal skill is 65 (0x468F13), and no slot, magazine or
  // map byte ever holds them: no route.
  for (const skill of [63, 64, 66]) {
    expect(line(rows[skill])).toBe(
      `${skill} ${rows[skill].name} | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -`
    )
  }
})

test('the skills found nowhere', () => {
  expect(rows.filter((row) => row.verdict === Verdict.Nowhere).map((row) => row.skill)).toEqual(
    NOWHERE
  )
})

/** measured: the skills that no route above reaches. */
const NOWHERE = [0, 23, 63, 64, 66]

/** measured: the table, as the first run over the install printed it. */
const PINNED = [
  '0 NONE | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -',
  '1 TROTTER | CAMPAIGN | kit 1,2,3,5,6,7 | family 18,19 | marker - | crate - | objective - | mount - | door - | drop -',
  '2 KNIFE | CAMPAIGN | kit 4,8,9,10,11,12,13 | family 20,21 | marker - | crate - | objective - | mount - | door - | drop -',
  '3 BAYONET | CAMPAIGN | kit 0 | family 17 | marker - | crate CAMP | objective - | mount - | door - | drop -',
  '4 SWORD | CAMPAIGN | kit 14 | family - | marker 16:FINAL(enemy) | crate - | objective - | mount - | door - | drop -',
  '5 CATTLE PROD | CAMPAIGN | kit 10 | family 22 | marker - | crate LECPROD×4 | objective - | mount - | door - | drop random',
  '6 PISTOL | CAMPAIGN | kit 1,2,3 | family 18 | marker - | crate - | objective - | mount - | door - | drop random',
  '7 RIFLE | CAMPAIGN | kit 0,8,11,12,13 | family 17 | marker - | crate CAMP | objective - | mount - | door - | drop -',
  '8 RIFLE BURST | CAMPAIGN | kit 13 | family 21 | marker - | crate DEVI SEPIA1 | objective - | mount - | door - | drop random',
  '9 MACHINE GUN | CAMPAIGN | kit 4 | family 22 | marker - | crate DEMO ICE×2 DEMO2 | objective - | mount - | door - | drop random',
  '10 HEAVY M-GUN | CAMPAIGN | kit 14 | family - | marker 16:FINAL(enemy) | crate ICE MAZE×4 | objective - | mount - | door - | drop random,generated',
  '11 SNIPER RIFLE | CAMPAIGN | kit 4,9,10,14 | family 20 | marker - | crate CAMP ESTU DEMO | objective - | mount - | door - | drop generated',
  '12 SHOTGUN | CAMPAIGN | kit 5,6 | family 19 | marker - | crate - | objective - | mount - | door - | drop -',
  '13 SUPER SHOTGUN | CAMPAIGN | kit 7 | family - | marker - | crate - | objective - | mount - | door - | drop generated',
  '14 FLAME THROWER | CAMPAIGN | kit 3 | family 18 | marker - | crate DEMO ICE | objective - | mount - | door - | drop random',
  '15 ROCKET LAUNCHER | CAMPAIGN | kit - | family - | marker - | crate SNIPER SNAKE SUPLINE×4 KEEP DEMO ICE×3 SEPIA1 MLAKE×12 ICEFLOW×4 RIDGE×2 ARCHI×2 DEMO2 ISLAND LAKE×2 ONEWAY×4 | objective FJORDS×5 BAY×5 | mount - | door - | drop random,generated',
  '16 GUIDED MISSILE | CAMPAIGN | kit - | family - | marker - | crate TESTER FOOT×3 DVAL×2 MLAKE×2 DVAL2×4 ISLAND LAKE×3 ONEWAY | objective SUPLINE×5 | mount - | door - | drop random,generated',
  '17 MEDICINE DART | CAMPAIGN | kit 4,12,13,14 | family - | marker - | crate - | objective - | mount - | door - | drop random',
  '18 TRANQUILISER | CAMPAIGN | kit 13 | family 21 | marker 16:FINAL(enemy) | crate DVAL×6 DVAL2×6 | objective - | mount - | door - | drop random,generated',
  '19 GRENADE | CAMPAIGN | kit 0,11,12,13 | family - | marker - | crate CAMP×2 | objective - | mount - | door - | drop -',
  '20 CLUSTER GRENADE | CAMPAIGN | kit 4,14 | family 17 | marker 16:FINAL(enemy) | crate TRENCH×2 MASHED MEDIX BRIDGE DESVAL TESTER SEPIA1 MLAKE CMASS×19 | objective - | mount - | door - | drop random',
  '21 H-EXPL. GRENADE | CAMPAIGN | kit - | family 17 | marker - | crate ICE×4 MAZE×4 | objective EMPLACE×5 | mount - | door - | drop random,generated',
  '22 ROLLER GRENADE | SKIRMISH | kit - | family - | marker - | crate LECPROD×4 MLAKE | objective - | mount - | door - | drop random',
  '23 CONFUSION GAS | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -',
  '24 FREEZE GAS | SKIRMISH | kit - | family - | marker - | crate DVAL×6 ICE DVAL2×6 | objective - | mount - | door - | drop random,generated',
  '25 MADNESS GAS | SKIRMISH | kit - | family - | marker - | crate DBOWL×12 CMASS×9 DEMO2 | objective - | mount - | door - | drop random,generated',
  '26 POISON GAS | CAMPAIGN | kit 4,8,9,10,14 | family 20 | marker 16:FINAL(enemy) | crate - | objective - | mount - | door - | drop random,generated',
  '27 SHRAPNEL GRENADE | CAMPAIGN | kit 6,7 | family 19 | marker - | crate RIDGE×4 | objective - | mount - | door - | drop -',
  '28 MORTAR | CAMPAIGN | kit 2,3 | family 18 | marker - | crate DEVI MASHED×3 GUNS BHILL×10 LECPROD×6 ARTGUN×4 | objective - | mount - | door - | drop random,generated',
  '29 BAZOOKA | CAMPAIGN | kit 1,2,3,4,14 | family 18,22 | marker 16:FINAL(enemy) | crate CAMP ESTU ROAD ARTGUN×4 | objective - | mount - | door - | drop random,ladder(AI)',
  '30 GRENADE LAUNCHER | TWO-OR-MORE-PLAYERS | kit - | family 17,19,20,21 | marker - | crate - | objective - | mount - | door - | drop -',
  '31 AIRBURST | CAMPAIGN | kit 3,4,14 | family - | marker 16:FINAL(enemy) | crate EYRIE×5 DEMO BOOM×4 LECPROD×4 DVAL×8 ICE SEPIA1 DVAL2×8 DEMO2 | objective DEVI×5 RUMBLE BHILL | mount - | door - | drop random,generated',
  '32 SUPER AIRBURST | CAMPAIGN | kit - | family - | marker - | crate ZULUS DVAL×4 DVAL2×4 | objective - | mount - | door - | drop random,generated',
  '33 MEDICINE BALL | CAMPAIGN | kit 12,13 | family - | marker - | crate MEDIX EMPLACE×10 ICE×2 | objective - | mount - | door - | drop random',
  '34 HOMING MISSILE | CAMPAIGN | kit - | family - | marker - | crate LIBERATE EYRIE EMPLACE×4 KEEP TESTER ICE×2 | objective LIBERATE OASIS×5 | mount - | door - | drop random,generated',
  '35 MINE | CAMPAIGN | kit 5,6,7 | family - | marker - | crate MLAKE RIDGE×2 ARCHI ISLAND | objective - | mount - | door - | drop random',
  '36 ANTI-P MINE | CAMPAIGN | kit - | family - | marker - | crate FJORDS MLAKE | objective - | mount - | door - | drop random',
  '37 TNT | CAMPAIGN | kit 4,5,6,7,10,14 | family 19 | marker 16:FINAL(enemy) | crate CAMP ESTU ROAD GUNS ICEFLOW×3 ARCHI DEMO2 ONEWAY×2 | objective TRENCH×2 | mount - | door - | drop random',
  '38 SUPER TNT | CAMPAIGN | kit - | family - | marker - | crate TWIN×2 GUNS DESVAL SEPIA1 | objective MASHED×5 MEDIX×5 | mount - | door - | drop random,generated',
  '39 LONG RANGE SHELL | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '40 MINE SHELL | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '41 GAS SHELL | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '42 FIRE RAIN SHELL | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '43 1000 LBS SHELL | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '44 SHOCK SHELL | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '45 HEAVY M-GUN | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount PILLBOX@TWIN,FJORDS,SNAKE,KEEP,TESTER,FINAL,SEPIA1,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '46 FLAME THROWER | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount PILLBOX@TWIN,FJORDS,SNAKE,KEEP,TESTER,FINAL,SEPIA1,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '47 AIRBURST | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount TANK@OASIS,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '48 BAZOOKA | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount TANK@OASIS,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA AM_TANK@GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '49 MORTAR | SKIRMISH | kit - | family - | marker - | crate - | objective - | mount AM_TANK@GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA | door - | drop -',
  '50 JETPACK | CAMPAIGN | kit 4,14 | family 22 | marker 16:FINAL(enemy) | crate SNIPER×2 MASHED FJORDS BAY SNAKE KEEP×3 TESTER DEMO BHILL×12 LECPROD×8 DVAL×10 ICE×5 BUTE×8 SEPIA1 DBOWL×8 MLAKE×8 ARTGUN×5 DVAL2×12 ICEFLOW ARCHI ISLAND×4 | objective LIBERATE FINAL×2 BOOM×10 ARTGUN×4 | mount - | door - | drop random,generated,ladder(AI)',
  '51 SUICIDE | CAMPAIGN | kit 6,7,9 | family - | marker - | crate - | objective - | mount - | door - | drop -',
  '52 HEALING HANDS | CAMPAIGN | kit 11,12,13 | family 21 | marker - | crate - | objective - | mount - | door - | drop -',
  '53 SELF HEAL | CAMPAIGN | kit 14 | family - | marker 16:FINAL(enemy) | crate - | objective - | mount - | door - | drop -',
  '54 PICK POCKET | CAMPAIGN | kit 8,9,10 | family - | marker - | crate - | objective - | mount - | door - | drop generated',
  '55 HIDE | CAMPAIGN | kit 4,8,9,10,14 | family 20 | marker - | crate - | objective - | mount - | door - | drop -',
  '56 SHOCKWAVE | CAMPAIGN-ENEMY | kit - | family - | marker 16:FINAL(enemy) | crate - | objective - | mount - | door - | drop random',
  '57 SPECIAL OPS | CAMPAIGN | kit 14 | family - | marker 16:FINAL(enemy) | crate - | objective - | mount - | door - | drop wreck,random,ladder(AI)',
  '58 AIRSTRIKE | CAMPAIGN | kit 14 | family - | marker 16:FINAL(enemy) | crate MASHED LIBERATE OASIS×2 FJORDS×2 BAY SNAKE KEEP DVAL×2 ICE BUTE×8 | objective FINAL×2 | mount - | door - | drop wreck,random,generated,ladder(AI)',
  '59 F-RAIN AIRSTRIKE | CAMPAIGN | kit - | family - | marker 16:FINAL(enemy) | crate ICE | objective RUMBLE | mount - | door - | drop wreck,random,generated',
  '60 VEHICLE INOUT | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount - | door AMLAUNCH@BAY AM_TANK@GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA TANK@OASIS,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA CARRY@SNAKE | drop -',
  '61 BUILDING INOUT | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount - | door BIG_GUN@GUNS,MEDIX,KEEP,BHILL,ICE,ARTGUN,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA M_TENT1@BRIDGE M_TENT2@SNIPER,GUNS,EMPLACE PILLBOX@TWIN,FJORDS,SNAKE,KEEP,TESTER,FINAL,SEPIA1,GENSNOW,GENDESRT,GENBRACK,GENMUD,GENCHALK,GENLAVA SHELTER@CAMP,TRENCH,RUMBLE,SNIPER,MASHED,LIBERATE,SUPLINE,KEEP,TESTER TENT_S@TRENCH,MASHED | drop -',
  '62 EJECT PIG | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount AMLAUNCH@BAY CARRY@SNAKE | door - | drop -',
  '63 MAP VIEW | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -',
  '64 BINOCULARS | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -',
  '65 SKIP TURN | CAMPAIGN | kit - | family - | marker - | crate - | objective - | mount - | door - | drop menu',
  '66 SURRENDER | NOWHERE | kit - | family - | marker - | crate - | objective - | mount - | door - | drop -'
]
