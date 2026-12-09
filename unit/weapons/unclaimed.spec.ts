// WEAPONS — the skills NO CLASS CARRIES.
//
// Thirty of the sixty-seven are in nobody's kit (`CLASS_KIT`), and "not in a
// kit" is NOT the same as "unreachable": a CRATE hands skills over by its own
// byte table (0x4D9DC8, `skillFromCrate`), and that table is wider than every
// kit put together — **72 entries, reaching every skill but the two the
// dispatchers do not fire.** So this file is where the suite asks the question
// the per-class files cannot — **what can end up in a pig's trotters that the
// fire key does not answer?**
//
// The answer is twenty-three things now (twenty-four before 59 was built), listed below — nearly
// twice what this file said an hour ago: the table had been transcribed 46
// entries long and play knew better ("это в ящиках находится"). Every byte
// from 46 up was answering nothing at all.
//
// **Eight of the twenty-three are now inert ON PURPOSE.** 45 HEAVY M-GUN and
// 46 FLAME THROWER are built and fire — from inside a PILLBOX, which is the
// only place their arm does anything in the exe either. Crate bytes 41 and 42
// hand them over all the same, and a pig standing in a field with one is
// exactly the case the exe answers with silence (lib/game/barrel.ts,
// `isEmplaced`). `unit/pillbox.spec.ts` is the other half: the same two, from
// a seat. 39 LONG RANGE SHELL, 40 MINE SHELL, 41 GAS SHELL, 42 FIRE RAIN
// SHELL, 43 1000 LBS SHELL and 44 SHOCK SHELL are the other six: built, and
// fired from a BIG_GUN's seat (`unit/bigGun.spec.ts`, `unit/mineShell.spec.ts`,
// `unit/gasShell.spec.ts`, `unit/fireRainShell.spec.ts`,
// `unit/heavyShells.spec.ts`); their arms open on the same gate (0x47B456, and
// 40's twin 0x47B521, `weapons/artillery.md`), so crate byte 35 hands over a
// shell that does nothing on foot, and so do the bytes for 40..44.
//
// **23 CONFUSION GAS is inert on purpose too.** Its crate byte, 22, is in the
// table, but no shipped map places it and no player can get it
// (docs/facts/weapons/reachable.md); neither fire dispatcher has an arm for it
// (`weapons/fire/hero-five.md`, 0x469580), and its build, #222, was closed not
// planned. The stand-in burst it had is gone.

import { test, expect } from '@playwright/test'

import { SKILL, SKILL_COUNT, skillFromCrate } from '../../src/lib/game/skills'
import { isPlanted, lobOf } from '../../src/lib/game/grenade'
import { DAMAGE_UNIT, isGun } from '../../src/lib/game/projectile'
import { weaponLayer } from '../../src/lib/game/controls'
import { endsTurn } from '../../src/lib/game/spend'
import { CARRIED, press, skillLabel } from './kit'

/** Every skill id no class kit holds, ascending. */
const UNCLAIMED = Array.from({ length: SKILL_COUNT }, (_, skill) => skill).filter(
  (skill) => !CARRIED.includes(skill)
)

/** …and every skill a CRATE's byte can hand over. */
const FROM_CRATE = [
  ...new Set(
    Array.from({ length: 80 }, (_, byte) => skillFromCrate(byte)).filter(
      (skill): skill is number => skill !== null
    )
  )
].sort((a, b) => a - b)

const routeOf = (skill: number): string => press(0, skill)

test.describe('the skills no class carries', () => {
  test('there are thirty-one of them, and the kits hold thirty-six', { tag: '@nodata' }, () => {
    expect(CARRIED).toHaveLength(36)
    expect(UNCLAIMED).toHaveLength(31)
    expect(CARRIED.length + UNCLAIMED.length).toBe(SKILL_COUNT)
  })

  test('the GRENADE family is the biggest piece of it, and every one works', { tag: '@nodata' }, () => {
    // 21, 22, 24 and 25 have full rows and answer the key; they simply have no
    // career. A crate is the only way to hold one. 23 is not among them: it is
    // in the hole below (the header says why).
    for (const skill of [21, 22, 24, 25]) {
      expect(lobOf(skill), skillLabel(skill)).not.toBeNull()
      expect(routeOf(skill), skillLabel(skill)).toBe('gauge')
      expect(FROM_CRATE).toContain(skill)
    }
  })

  test('…and so do the ROCKET and the ANTI-PERSONNEL MINE', { tag: '@nodata' }, () => {
    expect(isGun(15)).toBe(true)
    expect(routeOf(15)).toBe('gun')
    expect(routeOf(36)).toBe('lob')
    expect(endsTurn(36)).toBe(false)
  })
})

test.describe('THE CRATE HOLE — what a pickup can put in a hand that does nothing', () => {
  // This is the list the per-class files cannot produce: a crate reaches
  // further than any kit, so a skill can be inert AND reachable. Every entry
  // is read-and-not-built rather than unknown, or built and inert off a mount —
  // the BIG_GUN's shells (39..44, all built and fired from the gun's seat,
  // unit/bigGun.spec.ts, unit/mineShell.spec.ts, unit/gasShell.spec.ts,
  // unit/fireRainShell.spec.ts and unit/heavyShells.spec.ts), the emplaced weapons (45..49) belong to the
  // pillbox and the vehicle (34 HOMING MISSILE left when its targeting view
  // was wired, unit/homingAim.spec.ts, 32 SUPER
  // AIRBURST when it was built, unit/superAirburst.spec.ts, 30 GRENADE
  // LAUNCHER when it was, unit/grenadeLauncher.spec.ts, 62 EJECT PIG when
  // it was, unit/ejectPig.spec.ts, 56 SHOCKWAVE when it was,
  // unit/shockwave.spec.ts, 16 GUIDED MISSILE when it was,
  // unit/guided.spec.ts, 58 AIR STRIKE when it was,
  // unit/airStrike.spec.ts, 57 SPECIAL OPS when it was,
  // unit/specialOps.spec.ts, and 59 CLUSTER AIR STRIKE when it was,
  // unit/clusterAirStrike.spec.ts).
  const HOLE = [
    // 23 CONFUSION GAS: measured, docs/facts/weapons/reachable.md — NOWHERE;
    // exe, weapons/fire/hero-five.md, 0x469580 — no arm in either dispatcher.
    0, 23, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49,
    // …and the tools, which answer somewhere else or nowhere yet.
    60, 61, 63, 64, 66,
    // 68..72 are what indices 46..50 hand over: past the skill list entirely,
    // and no shipped map places one.
    68, 69, 70, 71, 72
  ]

  test('a crate can hand over twenty-three things the fire key ignores', { tag: '@nodata' }, () => {
    const inert = FROM_CRATE.filter((skill) => routeOf(skill) === 'inert')
    // Named, not counted: when one is built this fails with the list, and
    // whoever built it deletes a number.
    expect(inert.map(skillLabel)).toEqual(HOLE.map(skillLabel))
  })

  test('and NONE of them is in somebody kit any more', { tag: '@nodata' }, () => {
    // The short table made this list one long. With the whole of it, the
    // HERO's unbuilt skills were crate-reachable as well as carried, and
    // each left it when it was built: 31 AIRBURST
    // (unit/airburst.spec.ts), 50 JETPACK when it was (unit/jetpack.spec.ts),
    // 53 MEDIC when it was (unit/firstAid.spec.ts), and 56 SHOCKWAVE when it
    // was (unit/shockwave.spec.ts), 58 AIR STRIKE when it was
    // (unit/airStrike.spec.ts), and 57 SPECIAL OPS when it was
    // (unit/specialOps.spec.ts), and 59 CLUSTER AIR STRIKE, the last, when it
    // was (unit/clusterAirStrike.spec.ts).
    expect(HOLE.filter((skill) => CARRIED.includes(skill))).toEqual([])
  })

  test('THE TABLE IS 72 LONG, and the five that look skipped are at its END', { tag: '@nodata' }, () => {
    // The head, which was never in doubt.
    expect(skillFromCrate(0)).toBe(SKILL.NONE)
    expect(skillFromCrate(18)).toBe(SKILL.GRENADE)
    expect(skillFromCrate(34)).toBe(SKILL.TNT)
    // …and the tail, which is what a 46-entry transcription lost: 38 SUPER
    // TNT, 55 HIDE, 13 SUPER SHOTGUN, 27 SHRAPNEL GRENADE, 30 GRENADE
    // LAUNCHER. Play knew: "это в ящиках находится".
    expect([67, 68, 69, 70, 71].map((byte) => skillFromCrate(byte))).toEqual([38, 55, 13, 27, 30])
    // The JETPACK is byte 51 and stands on a third of the shipped maps; under
    // the short table it handed over nothing at all.
    expect(skillFromCrate(51)).toBe(50)
    // And 72 is where it ends.
    expect(skillFromCrate(72)).toBeNull()
  })
})

test.describe('the TOOLS, which are skills and are not weapons', () => {
  test('SKIP TURN is the one the fire key answers by ending the turn', { tag: '@nodata' }, () => {
    expect(routeOf(SKILL.SKIP_TURN)).toBe('skip')
    // …and it is the one skill always in the hands, whatever the pig carries
    // (ui/skillMenu.ts).
    expect(endsTurn(SKILL.SKIP_TURN)).toBe(true)
  })

  test('62 EJECT PIG answers it too, and keeps the turn', { tag: '@nodata' }, () => {
    // exe: skills/menu.md § 62 EJECT PIG — the fire routine's byte map
    // 0x4943EC sends 62 down the doors' road to `Pig::Attack`'s arm 0x46A3FD
    // (lib/game/ejectPig.ts, unit/ejectPig.spec.ts).
    expect(routeOf(SKILL.EJECT_PIG)).toBe('eject')
    // measured: lib/game/spend.ts — record 62's +0x1c is 0, among the
    // thirteen that keep the turn.
    expect(endsTurn(SKILL.EJECT_PIG)).toBe(false)
  })

  test('the other five answer somewhere else, or not yet at all', { tag: '@nodata' }, () => {
    // 60 the VEHICLE's door and 61 the BUILDING's are the JUMP key's business
    // (lib/game/buildings.ts); 64 BINOCULARS rides the same machinery; 63 MAP
    // VIEW is a camera mode and 66 SURRENDER a menu row. None of them is a
    // fire-key weapon, so `inert` here is correct rather than a hole.
    // measured: lib/game/spend.ts — all five records' +0x1c is 0.
    for (const skill of [60, 61, 63, 64, 66]) {
      expect(routeOf(skill), skillLabel(skill)).toBe('inert')
      expect(endsTurn(skill), skillLabel(skill)).toBe(false)
    }
  })

  test('no kit carries one — but the CRATE table reaches every one of them', { tag: '@nodata' }, () => {
    // Which is a curiosity of the exe's own table rather than a mistake here:
    // it runs 51..66 straight through, so bytes exist that would hand a pig
    // MAP VIEW or SURRENDER out of a box. No shipped map places one — the
    // bytes measured over the 61 POGs stop at 34 and then jump to 51, 58, 59,
    // 67 and 70 — so nothing turns on it either way.
    for (const skill of [60, 61, 62, 63, 64, 65, 66]) {
      expect(CARRIED, skillLabel(skill)).not.toContain(skill)
      expect(FROM_CRATE, skillLabel(skill)).toContain(skill)
    }
    // 65 SKIP TURN is the one of the seven that ANSWERS, so it is not in the
    // hole above.
    expect(routeOf(65)).toBe('skip')
  })
})

test.describe('38 SUPER TNT — the biggest weapon in the game, and it is IN THE CRATES', () => {
  test('it is PLANTED, and it answers the fire key like the TNT it is', { tag: '@nodata' }, () => {
    // It sat INERT for months: `weaponLayer` put it in the charge family
    // through `isPlanted`, but `attack.ts` opens that branch on
    // `isLobbed || isMine` and 38 had no row in `LOBS`. Play named it —
    // "супер тнт — там огромный отброс и урон" — and the row was there all
    // along.
    expect(weaponLayer(38)).toBe('charge')
    expect(isPlanted(38)).toBe(true)
    expect(lobOf(38)).not.toBeNull()
    expect(routeOf(38)).toBe('lob')
    // The same four seconds to get clear, and it keeps the turn to spend them.
    expect(endsTurn(38)).toBe(false)
  })

  test('TWO HUNDRED points and the hardest shove in the table', { tag: '@nodata' }, () => {
    const superTnt = lobOf(38)!
    const tnt = lobOf(37)!
    expect(superTnt.damage).toBe(200 * DAMAGE_UNIT)
    expect(superTnt.force).toBe(6500)
    // Four times TNT's damage, and harder again than its 5200 — the largest
    // of either column in the whole weapon table.
    expect(superTnt.damage).toBe(tnt.damage * 4)
    expect(superTnt.force).toBeGreaterThan(tnt.force)
    // Everything else is TNT's row to the byte: it goes down at the trotters
    // on the same clock.
    expect([superTnt.speed, superTnt.arming, superTnt.fuse, superTnt.blast]).toEqual([
      tnt.speed,
      tnt.arming,
      tnt.fuse,
      tnt.blast
    ])
  })

  test('no kit carries one — a CRATE is the only door, and four maps have it', { tag: '@nodata' }, () => {
    // This test asserted the opposite for about an hour, off a crate table
    // transcribed 46 entries long. Play: "это в ящиках находится". Byte
    // **67** is the door, and DESVAL, GUNS, SEPIA1 and TWIN place one
    // (measured over the 61 shipped POGs).
    expect(CARRIED).not.toContain(38)
    expect(FROM_CRATE).toContain(38)
    expect(skillFromCrate(67)).toBe(38)
  })
})
