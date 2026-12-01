// A MOUNT'S MENU — the mount's own cells, then the pig's own 57 SPECIAL OPS,
// 58 AIR STRIKE and 59 CLUSTER AIR STRIKE, then SKIP TURN.
//
// The reading is `skills/menu.md` § The builder (0x468BD6..0x468F43), in the
// disasm repo: a pig in a vehicle (`[pig+0x2EC]` 3, 0x468C26) or a building (4,
// 0x468CA0) gets the mount's list first, skips the builder's first pass, and
// in the other two keeps only 57, 58 and 59 of its own slots (0x468DEF..0x468DFC,
// 0x468EAF..0x468EBE); SKIP TURN is written last (0x468F13).

import { test, expect } from '@playwright/test'

import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import type { Slot } from '../src/lib/game/inventory'
import { UNLIMITED } from '../src/lib/game/inventory'
import { mountMagazine } from '../src/lib/game/mounts'
import { SKILL } from '../src/lib/game/skills'
import type { MapObject } from '../src/lib/formats/pog'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'

const HIGH_EXPLOSIVE = 21
const BIG_GUN = 1

const record = (name: string): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null
  }) as unknown as MapObject

/** The one mount on a map that holds only it. */
const mountOn = (name: string): Building => createIndoors([record(name)], () => {}, () => 0).all()[0]

/** Every cell the menu shows, in its order, read by walking the cursor along
 * it: the list `choosableIn` gives plus the menu's own SKIP TURN. */
function cellsShown(offered: Slot[]): number[] {
  const menu = createSkillMenu()
  menu.toggle(offered)
  const cells: number[] = []
  for (let i = 0; i < 16; i++) {
    const skill = menu.chosen()
    if (skill === null) break
    cells.push(skill)
    if (skill === SKILL.SKIP_TURN) break
    menu.move(1, 0)
  }
  return cells
}

test.describe("R1 a mount's menu lists the pig's own 57..59 after its cells", () => {
  test('in a TANK: 47, 48, then the 58 with its amount, then SKIP TURN', { tag: '@nodata' }, () => {
    const carrying = [{ skill: SKILL.AIR_STRIKE, amount: 2 }]
    const offered = choosableIn(carrying, mountOn('TANK'), 1)
    // exe: skills/menu.md § The builder — the vehicle's list first (0x468C26;
    // a TANK's {47, 1}, {48, -1}, § A vehicle's magazine, 0x499B09), then the
    // pig's own 58 with its own amount (0x468DEF..0x468DFC).
    expect(offered).toEqual([
      { skill: SKILL.TANK_AIRBURST, amount: 1 },
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED },
      { skill: SKILL.AIR_STRIKE, amount: 2 }
    ])
    // exe: 0x468F13 — SKIP TURN is written after them, last.
    expect(cellsShown(offered)).toEqual([
      SKILL.TANK_AIRBURST,
      SKILL.TANK_BAZOOKA,
      SKILL.AIR_STRIKE,
      SKILL.SKIP_TURN
    ])
  })

  test("in a BIG_GUN: the gun's cells, then 57 and 59 in the pig's slot order, then SKIP TURN", { tag: '@nodata' }, () => {
    const gun = mountOn('BIG_GUN')
    // The gun's own cells (39..44) are #79's to fill; whatever they are, they
    // come first (exe: 0x468CA0, the building's list).
    const own = mountMagazine('building', BIG_GUN)
    // exe: 0x468D81 / 0x468E4A — each pass walks the pig's slots from the
    // first, so the three come in the order the pig holds them.
    const asHeld = [
      { skill: SKILL.SPECIAL_OPS, amount: 1 },
      { skill: SKILL.CLUSTER_AIR_STRIKE, amount: 1 }
    ]
    expect(choosableIn(asHeld, gun, 1)).toEqual([...own, ...asHeld])
    const reversed = [
      { skill: SKILL.CLUSTER_AIR_STRIKE, amount: 1 },
      { skill: SKILL.SPECIAL_OPS, amount: 1 }
    ]
    expect(choosableIn(reversed, gun, 1)).toEqual([...own, ...reversed])
    expect(cellsShown(choosableIn(asHeld, gun, 1))).toEqual([
      ...own.map((cell) => cell.skill),
      SKILL.SPECIAL_OPS,
      SKILL.CLUSTER_AIR_STRIKE,
      SKILL.SKIP_TURN
    ])
  })

  test('in a PILLBOX: 45, 46, then 57 and 59, then SKIP TURN', { tag: '@nodata' }, () => {
    const carrying = [
      { skill: SKILL.SPECIAL_OPS, amount: 1 },
      { skill: SKILL.CLUSTER_AIR_STRIKE, amount: 3 }
    ]
    // exe: weapons/emplaced.md, 0x43F43E / 0x43F454 — the pillbox's 45 and 46;
    // skills/menu.md, 0x468CA0 then 0x468DEF..0x468DFC and 0x468F13.
    expect(cellsShown(choosableIn(carrying, mountOn('PILLBOX'), 1))).toEqual([
      45,
      46,
      SKILL.SPECIAL_OPS,
      SKILL.CLUSTER_AIR_STRIKE,
      SKILL.SKIP_TURN
    ])
  })

  test('in a carrier: EJECT PIG, the 58, SKIP TURN — and not the 21', { tag: '@nodata' }, () => {
    const carrying = [
      { skill: HIGH_EXPLOSIVE, amount: 2 },
      { skill: SKILL.AIR_STRIKE, amount: 1 }
    ]
    // exe: skills/menu.md — in a vehicle the first pass (the pig's skills under
    // 50, 0x468D17) is skipped and the other two keep only 57..59
    // (0x468DEF..0x468DFC, 0x468EAF..0x468EBE), so 21 is never listed; the
    // carrier's {62, 0} alone at the wheel (0x499C15, 0x49A324).
    const offered = choosableIn(carrying, mountOn('CARRY'), 1)
    expect(offered).toEqual([
      { skill: SKILL.EJECT_PIG, amount: 0 },
      { skill: SKILL.AIR_STRIKE, amount: 1 }
    ])
    expect(cellsShown(offered)).toEqual([SKILL.EJECT_PIG, SKILL.AIR_STRIKE, SKILL.SKIP_TURN])
  })
})

test.describe('R2 the amounts are as on foot', () => {
  test('a 57..59 cell at nothing is listed, and SELECT refuses it', { tag: '@nodata' }, () => {
    const offered = choosableIn([{ skill: SKILL.AIR_STRIKE, amount: 0 }], mountOn('TANK'), 1)
    // exe: skills/menu.md, 0x468DE5 / 0x468EA5 — a cell of amount 0 gets state
    // 1; SELECT takes only a state above 1 (0x493333).
    expect(offered[2]).toEqual({ skill: SKILL.AIR_STRIKE, amount: 0 })
    const menu = createSkillMenu()
    menu.toggle(offered)
    menu.move(2, 0)
    expect(menu.chosen()).toBe(SKILL.AIR_STRIKE)
    expect(menu.selectable()).toBe(false)
    // …and one with something in it is taken.
    const counted = createSkillMenu()
    counted.toggle(choosableIn([{ skill: SKILL.AIR_STRIKE, amount: 1 }], mountOn('TANK'), 1))
    counted.move(2, 0)
    expect(counted.chosen()).toBe(SKILL.AIR_STRIKE)
    expect(counted.selectable()).toBe(true)
  })

  test('UNCHANGED: on foot, the pig carries what it carries', { tag: '@nodata' }, () => {
    const carrying = [
      { skill: HIGH_EXPLOSIVE, amount: 2 },
      { skill: SKILL.AIR_STRIKE, amount: 1 }
    ]
    expect(choosableIn(carrying, null, 0)).toEqual(carrying)
  })

  test("UNCHANGED: inside with none of 57..59, the mount's list alone", { tag: '@nodata' }, () => {
    const carrying = [
      { skill: SKILL.GRENADE, amount: 3 },
      { skill: SKILL.JETPACK, amount: 1 }
    ]
    // exe: skills/menu.md — pass 2 takes 50 and up but, inside, only 57..59
    // (0x468DEF..0x468DFC), so the 50 JETPACK is not listed either.
    expect(choosableIn(carrying, mountOn('TANK'), 1)).toEqual([
      { skill: SKILL.TANK_AIRBURST, amount: 1 },
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED }
    ])
    expect(cellsShown(choosableIn(carrying, mountOn('SHELTER'), 1))).toEqual([SKILL.SKIP_TURN])
  })

  test("the pig's own cells are copies: the menu does not hold its slots", { tag: '@nodata' }, () => {
    const carrying = [{ skill: SKILL.AIR_STRIKE, amount: 2 }]
    const offered = choosableIn(carrying, mountOn('TANK'), 1)
    offered[2].amount = 0
    expect(carrying[0].amount).toBe(2)
  })
})
