// PHASE 002 (audio) — 50 JETPACK's pilot lets go over water and comes down in it: one
// FT_WATER (#1252), whoever of the two that listen for the acting pig's water plays it. The
// whole headless engine, its events to the battle's listener and its acting pig to the
// poll, each frame as the scene does it (three/battle/show.ts). Pure, no Electron.

import { expect, test } from '@playwright/test'

import { PilotPhase } from '../src/lib/game/jetpack'
import { SKILL } from '../src/lib/game/skills'
import { createBattleSounds } from '../src/renderer/src/audio/battle'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Place } from '../src/renderer/src/audio/ears'
import type { Ask } from '../src/renderer/src/audio/ears'
import { earsThat } from './listening'
import { SHORE, drawn, runOut, scene, swimming } from './waterScene'
import type { Scene } from './waterScene'

/** One sound of the water's as the exe asks for it: 0x470272. */
const SPLASH = { sound: 'FT_WATER', volume: 100, pitch: 100, place: Place.Point }

/** A commando on the shore with the pack on, everything of its water kept from here. */
const listening = (): { one: Scene; water: Ask[]; frame: () => void; frames: (done: () => boolean, what: string) => void } => {
  const one = scene(SHORE + 100, { facing: 'water' })
  one.take(SKILL.JETPACK)
  drawn(one)
  const water: Ask[] = []
  const ears = earsThat((ask) => void (ask.sound === 'FT_WATER' && ask.volume === 100 && water.push(ask)))
  const sounds = createBattleSounds(ears)
  one.bus.on(createBattleAudio(ears).listen)
  one.bus.on(sounds.listen)
  const follow = (): void => {
    const { loco } = one.engine.battle.view()
    sounds.follow(loco, loco.swimming)
  }
  follow()
  const frame = (): void => {
    one.step()
    follow()
  }
  const frames = (done: () => boolean, what: string): void => {
    for (let k = 0; !done(); k++) {
      if (k > 3000) throw new Error(`never: ${what}`)
      frame()
    }
  }
  return { one, water, frame, frames }
}

/** Off the shore, out over the water, and let go there. */
const letGo = ({ one, frames }: ReturnType<typeof listening>): void => {
  const pilot = (): PilotPhase | null => one.engine.jetpack.state().pilot?.phase ?? null
  one.press()
  frames(() => pilot() === PilotPhase.Riding, 'the take-off')
  frames(() => one.pig.position.x < SHORE - 1500, 'over the water')
  one.press()
  frames(() => pilot() !== PilotPhase.Riding, 'the let-go')
}

test('WHEN a let-go pilot comes down in the water THEN one FT_WATER at 100/100', { tag: '@nodata' }, () => {
  const heard = listening()
  letGo(heard)
  expect(heard.water).toEqual([])
  heard.frames(() => swimming(heard.one), 'down in the water')
  for (let k = 0; k < 30; k++) heard.frame()
  // exe: parachute/notes.md § Landing — 0x471BE0 by 0x470190 plays 25 FT_WATER at
  // 100/100 once (0x470272), and nothing else on the way.
  expect(heard.water).toEqual([SPLASH])
})

test('…and with the clock run out under the canopy, one too', { tag: '@nodata' }, () => {
  const heard = listening()
  letGo(heard)
  runOut(heard.one)
  heard.frames(() => swimming(heard.one), 'down in the water')
  for (let k = 0; k < 10; k++) heard.frame()
  // exe: 0x470272 — the same landing, whoever's turn it ends.
  expect(heard.water).toEqual([SPLASH])
})
