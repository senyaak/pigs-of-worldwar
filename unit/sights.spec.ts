// PHASE 002 (domain) - down the SIGHTS: the zoom, and the sights holding still.
//
// The ZOOM is the exe's: 0x20 a frame, for skills 11 and 64 only, to the limit the
// scope's ray sets (0x1000 with nothing down the sights; unit/scopeZoom.spec.ts), and
// the aim STEP is divided by `(0x1000 - zoom) >> 12` on the way out of
// `[game+0x300]` so the sights get finer as they close in (0x495ecc, 0x495bc1).
//
// There is NO TREMOR: with no key and no stick the sights do not move. The stick
// down the sights is unit/scopeStick.spec.ts.

import { test, expect } from '@playwright/test'

import { NOTHING_HIT } from '../src/lib/game/scopeRay'
import { ZOOM_FULL, ZOOM_STEP, createZoom, updateZoom, zoomFraction, zoomsIn } from '../src/lib/game/zoom'
import { NO_PAIRS, layerFires, layerSights, weaponLayer } from '../src/lib/game/controls'
import { SKILL } from '../src/lib/game/skills'
import { createSights } from '../src/lib/game/sights'
import { STILL_STICK } from '../src/lib/game/stick'

test('only the two zooming skills zoom, and they creep to the cap', { tag: '@nodata' }, () => {
  expect(zoomsIn(11)).toBe(true)
  expect(zoomsIn(64)).toBe(true)
  expect(zoomsIn(19)).toBe(false)
  expect(zoomsIn(null)).toBe(false)

  const zoom = createZoom()
  updateZoom(zoom, 1, true, NOTHING_HIT)
  expect(zoom.value).toBe(ZOOM_STEP)
  // 0x20 a frame to 0x1000 with nothing down the sights - 128 engine frames, and it
  // stops there (exe: weapons/fire/scope-zoom-limit.md, 0x44F79E).
  updateZoom(zoom, 1000, true, NOTHING_HIT)
  expect(zoom.value).toBe(ZOOM_FULL)
  expect(zoomFraction(zoom)).toBe(1)
  // Letting the sights go winds it back out.
  updateZoom(zoom, 1000, false, NOTHING_HIT)
  expect(zoom.value).toBe(0)
})

test('with no key and no stick the sights hold still: there is no tremor', { tag: '@nodata' }, () => {
  // exe: weapons/fire/aim-view-input.md § What ELSE that handler does - `Pig::Aim`
  // (0x46a7f0), the shot's angle (0x47a2b6), the rifle cam (0x4a2e30), the
  // camera's shake (0x4a0520) and the engine's random walk (0x49e030) searched
  // and cleared; and a stick at rest reads 0 on the PC, its dead centre wide
  // (frontend/analog-input.md, 0x44C81B, 0x45D953..0x45D981).
  const sights = createSights()
  sights.rearm(SKILL.RIFLE)
  sights.setHeld(true)
  const frame = { holding: SKILL.RIFLE, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: 1 / 25, ray: NOTHING_HIT }
  const at = sights.angle()
  for (let step = 0; step < 250; step++) {
    expect(sights.turnStep(frame)).toEqual([])
    sights.advance(frame)
  }
  expect(sights.angle()).toBe(at)
})

test('a weapon brings its own LAYER, and only two of them have an aim view', { tag: '@nodata' }, () => {
  // Play's model: "каждое оружие — свой контроллер; можно ведь комбинировать их,
  // movement + melee или movement + gun?" This is that table.
  expect(weaponLayer(3)).toBe('melee')
  expect(weaponLayer(19)).toBe('lob')
  expect(weaponLayer(11)).toBe('gun')
  // An EMPTY hand is the only `none`. SKIP TURN has no weapon behind it and F
  // still uses it, so it is its own layer — play drew that line: "пропуск хода
  // это не none, там есть реакция на f, а без оружия нет!"
  expect(weaponLayer(null)).toBe('none')
  expect(weaponLayer(SKILL.SKIP_TURN)).toBe('skill')
  expect(layerFires('none')).toBe(false)
  for (const layer of ['skill', 'melee', 'gun', 'lob'] as const) {
    expect(layerFires(layer)).toBe(true)
  }
  expect(layerSights('skill')).toBe(false)
  // A BLADE has no aim view, which is the bug play kept hitting: G handed the
  // sights over, a set change drops the driving keys, and the pig stopped for
  // nothing. The exe agrees from the other end — 0x46a891 pins a bayonet's aim
  // angle to zero, so there is nothing for an aim view to show.
  expect(layerSights('melee')).toBe(false)
  expect(layerSights('none')).toBe(false)
  expect(layerSights('gun')).toBe(true)
  expect(layerSights('lob')).toBe(true)
})

test('the VIEW key opens a camera for ANY hand, and the scope only over a gun', { tag: '@nodata' }, () => {
  // Play, twice: "g, по-моему, для без оружия и для штыка например — вроде
  // тоже двигало камеру", then "в оригинале вроде g всегда работает." Right
  // both times, and the exe says why: its aim branch is entered on the pad
  // bit alone and the last arm — the TR cam — takes anything `MayAct` turns
  // away, an empty hand first of all (0x492e7a). What a hand that does not
  // aim never gets is the aim SET (`layerSights`), so the walk keys go on
  // walking under the new view — which is the other half of play's ruling,
  // "G, когда целиться нельзя, останавливает ходьбу — БАГ".
  const sights = createSights()
  sights.setHeld(true)
  for (const [skill, what] of [
    [null, 'empty hands'],
    [SKILL.BAYONET, 'a bayonet'],
    [SKILL.SKIP_TURN, 'SKIP TURN'],
    [SKILL.TNT, 'a planted charge'],
    [SKILL.GRENADE, 'a grenade']
  ] as const) {
    expect(sights.sighting(skill), `${what} answered the view key`).toBe(true)
    expect(sights.scoped(skill, true), `${what} went first person`).toBe(false)
  }
  expect(sights.sighting(SKILL.RIFLE), 'a rifle').toBe(true)
  expect(sights.scoped(SKILL.RIFLE, true), 'a rifle goes first person').toBe(true)
  // exe: weapons/fire/may-act.md, 0x492DF1 → 0x492E7A — a gun the pig may not
  // act with yet is shown by the throw camera, not down the barrel.
  expect(sights.sighting(SKILL.RIFLE), 'a refused rifle keeps the aim view').toBe(true)
  expect(sights.scoped(SKILL.RIFLE, false), 'a refused rifle stays out of first person').toBe(false)
  // …and letting go is letting go, whatever was held.
  sights.setHeld(false)
  expect(sights.sighting(null)).toBe(false)
})

test('the bayonet and the cattle prod stay level whatever the aim keys do', { tag: '@nodata' }, () => {
  // exe: weapons/notes.md, 0x46A891..0x46A89B — skills 3 and 5 put back to 0 after every
  // change.
  const CATTLE_PROD = 5
  const sights = createSights()
  const angles = (holding: number, direction: number): number[] => {
    sights.rearm(holding)
    sights.push(direction)
    const frame = { holding, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: 1 / 25, ray: NOTHING_HIT }
    return Array.from({ length: 25 }, () => {
      sights.advance(frame)
      return sights.angle()
    })
  }
  for (const skill of [SKILL.BAYONET, CATTLE_PROD])
    for (const direction of [-1, 1]) expect(new Set(angles(skill, direction).map(Math.abs)), `${skill}, ${direction}`).toEqual(new Set([0]))
  // The same keys do move a rifle.
  expect(angles(SKILL.RIFLE, 1).at(-1)).toBeGreaterThan(0)
})

test('letting the sights go puts the zoom back to none on the next frame, with no glide', { tag: '@nodata' }, () => {
  // exe: library/sights-switches.md — leaving mode 0x0E calls `afResetZoom`
  // (0x49F8AE), which writes 15 into both the live zoom and its target
  // (dll 0x1000FB90..0x1000FB9F): nothing is left to glide, the view is ×1 on
  // the next frame. The remake's zoom is the 0..0x1000 creep, and the field of
  // view is laid off it each frame (three/battle/show.ts).
  const sights = createSights()
  // Nothing down the sights: the ray misses, so the zoom creeps to 0x1000
  // (0x4A0550 answers -1, taken as 0x1000 at 0x44F79E).
  const frame = { holding: SKILL.SNIPER_RIFLE, mayAct: true, firing: false, turning: 0, walkKeys: false, pairs: NO_PAIRS, stick: STILL_STICK, delta: 1 / 25, ray: NOTHING_HIT }
  sights.rearm(SKILL.SNIPER_RIFLE)
  sights.setHeld(true)
  for (let step = 0; step < 40; step++) sights.advance(frame)
  expect(sights.zoom()).toBeGreaterThan(0.25)
  expect(sights.magnify()).toBeGreaterThan(1)
  sights.setHeld(false)
  sights.advance(frame)
  expect(sights.zoom()).toBe(0)
  expect(sights.magnify(), 'the focal is back at rest, nothing left to glide').toBe(1)
})

test('a kick moves the aim at once, and stops at the sights\' own stop', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, 0x479CBD — ChangeAimAngle(16), whose stop is ±0x3FF
  // (0x46A82F..0x46A846).
  const sights = createSights()
  sights.rearm(SKILL.RIFLE_BURST)
  sights.kick(16, SKILL.RIFLE_BURST)
  expect(sights.angle()).toBe(16)
  for (let round = 0; round < 100; round++) sights.kick(16, SKILL.RIFLE_BURST)
  expect(sights.angle()).toBe(1023)
})
