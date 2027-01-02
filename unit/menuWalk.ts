// The open skill menu read and walked by its cursor, which is all a spec sees of
// its cells: the exe's own moves (`skills/menu-cursor.md` in the disasm repo),
// pinned in unit/skillMenuCursor.spec.ts.

import { SKILL } from '../src/lib/game/skills'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { CELLS, COLUMNS } from '../src/renderer/src/ui/skillMenuLayout'

/** Put the cursor on `cell` from wherever it stands, by way of cell 0. An empty
 * cell sends it on to SKIP TURN. */
export function walkTo(menu: SkillMenu, cell: number): void {
  // From SKIP TURN the first LEFT may only be the jump to the last skill.
  for (let step = 0; step < COLUMNS; step++) menu.move(-1, 0)
  for (let step = 0; step < CELLS / COLUMNS; step++) menu.move(0, -1)
  for (let row = 0; row < Math.floor(cell / COLUMNS); row++) menu.move(0, 1)
  for (let column = 0; column < cell % COLUMNS; column++) menu.move(1, 0)
}

/** Every skill on the menu in its cells' order, SKIP TURN the last. */
export function listed(menu: SkillMenu): Array<number | null> {
  const skills: Array<number | null> = []
  for (let cell = 0; cell < CELLS && skills.at(-1) !== SKILL.SKIP_TURN; cell++) {
    walkTo(menu, cell)
    skills.push(menu.chosen())
  }
  return skills
}
