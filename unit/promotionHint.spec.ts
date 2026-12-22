// PHASE 001 (domain) - THE PROMOTION HINT: whom the squad screen gives it, what
// it does, and that it is given once a launch. Pure: the acts are recorded, the
// ambient particles are stepped with the stream pinned, the keeper is counted.
//
// The read is `frontend/help-box.md` § The hint and § The gate 0x419630.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'

import { MusicAct, keeperPass } from '../src/lib/game/frontMusic'
import { createPromotionHint } from '../src/lib/game/promotionHint'
import type { HintTeam, PromotionHint } from '../src/lib/game/promotionHint'
import { sargeFile } from '../src/lib/game/sergeant'
import { FrontendKind } from '../src/renderer/src/ui/particles/kinds'
import {
  clearParticles,
  particleCounts,
  setAmbient,
  spawnSteam,
  spawnSparkle,
  tickParticles
} from '../src/renderer/src/ui/particles/list'
import { walkRecord } from '../src/renderer/src/ui/settled'

/** A team the hint is for: a point unspent, all grunts, one mission in. */
const DUE: HintTeam = { naughty: false, careerChosen: false, points: 1, award: 0, position: 1 }

/** One launch's hint, and what it did, in order. */
function launch(speech = true): { hint: PromotionHint; did: string[] } {
  const did: string[] = []
  const hint = createPromotionHint({
    stopAmbient: () => did.push('ambient off'),
    stopMusic: () => did.push('music off'),
    speechOn: () => speech,
    say: (section, line) => did.push(sargeFile(section, line))
  })
  return { hint, did }
}

const ALL = ['ambient off', 'music off', 'Speech/Sku1/Sarge/SGEN2201.wav']

test('#91 R1 #698 R1 points, no career ever, position 5 or less: music off and SGEN2201', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § The hint, 0x42CCF0..0x42CD5E - the flag
  // (0x42CD36), the music (0x42CD4A), section 21 line 1 (0x42CD5E), whose file
  // is one higher: SGEN2201. The answer "yes" is the squad screen's to move
  // the light on (e2e/001/promotion-hint.spec.ts).
  const { hint, did } = launch()
  expect(hint.ask(DUE)).toBe(true)
  expect(did).toEqual(ALL)
  // exe: 0x42CD13..0x42CD17 - the position's test is `5 or less`, from the training
  // ground's 0.
  for (const position of [0, 5]) expect(launch().hint.ask({ ...DUE, position })).toBe(true)
})

test('#91 R2 #698 R2 no points, a career chosen, position 6, NAUGHTY PIGS: nothing', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § The hint - `[team+0x50]` 0, `[team+4]` bit 0,
  // `[team+0x53]` past 5 and `[0x51AB9C]` each leave the arm (0x42CCC0..0x42CD17).
  const others: Partial<HintTeam>[] = [{ points: 0 }, { careerChosen: true }, { position: 6 }, { naughty: true }]
  for (const other of others) {
    const { hint, did } = launch()
    expect(hint.ask({ ...DUE, ...other }), JSON.stringify(other)).toBe(false)
    expect(did, JSON.stringify(other)).toEqual([])
    // It was not spent on them: the first token landing is due it still.
    expect(hint.ask(DUE)).toBe(true)
  }
})

test('#91 R1 an award still to fly in is no point yet: the hint waits for its first token', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § When it fires in a campaign, frontend/coins.md -
  // the award leaves `[team+0x50]` as the tokens start (0x419762), inside the
  // walker and so before the hint's test of the same frame, and each landing
  // gives one back (0x4197E2).
  const { hint, did } = launch()
  expect(hint.ask({ ...DUE, points: 3, award: 3 }), 'all three to come').toBe(false)
  expect(hint.ask({ ...DUE, points: 0, award: 0 }), 'all three in the air').toBe(false)
  expect(did).toEqual([])
  expect(hint.ask({ ...DUE, points: 1, award: 0 }), 'the first landed').toBe(true)
  // A team that held one before the award has it at once.
  expect(launch().hint.ask({ ...DUE, points: 4, award: 3 })).toBe(true)
})

test('#91 R3 #698 R2 once a launch, whatever team comes next', { tag: '@nodata' }, () => {
  // exe: 0x42CD3E sets `[0x51AAD4]` bit 0 and nothing clears it
  // (frontend/help-box.md § The hint), so a second campaign gets none either.
  const { hint, did } = launch()
  hint.ask(DUE)
  expect(hint.ask(DUE)).toBe(false)
  expect(hint.ask({ ...DUE, points: 9, position: 0 })).toBe(false)
  expect(did).toEqual(ALL)
  // The next launch of the game starts clear.
  expect(launch().hint.ask(DUE)).toBe(true)
})

test('#698 R1 with SPEECH off only the line is missing', { tag: '@nodata' }, () => {
  // exe: 0x43B856 - the sergeant's player leaves on the switch; the flag, the
  // latch and the music's stop are before the call (0x42CD36..0x42CD4A).
  const { hint, did } = launch(false)
  expect(hint.ask(DUE)).toBe(true)
  expect(did).toEqual(['ambient off', 'music off'])
  expect(hint.ask(DUE)).toBe(false)
})

test('#698 R3 the music is back within 200 menu frames of the line ending', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § The hint; anim/cd-music.md § The keeper - the
  // keeper plays anew as `[0x51A5D0]` reaches 200 (0x42753B) with no track and
  // no line up. The hint leaves the count where it is, so from any count and
  // for any length of line the wait is 1..200 frames, never more.
  for (const from of [0, 1, 99, 150, 199]) {
    for (const line of [0, 1, 250, 1200]) {
      let count = from
      let frame = 0
      for (;;) {
        frame++
        const step = keeperPass(count, frame > line)
        count = step.count
        if (step.cue.act === MusicAct.Play) break
        // Under the line, nothing is played over it.
        if (frame > line + 200) throw new Error(`no music ${frame - line} frames after a line of ${line}, from ${from}`)
      }
      expect(frame, `from ${from}, line ${line}`).toBeGreaterThan(line)
      expect(frame - line, `from ${from}, line ${line}`).toBeLessThanOrEqual(200)
    }
  }
})

test.describe('#698 R4 the ambient gate', () => {
  const random = Math.random
  test.beforeEach(() => {
    // `rand % n` is 0 every time: each ambient arm spawns on every tick it may.
    Math.random = () => 0
    clearParticles()
    setAmbient(true)
    // A record standing, nothing asked of its widgets: the flag stays up.
    walkRecord(false)
  })
  test.afterEach(() => {
    Math.random = random
    clearParticles()
    setAmbient(true)
  })

  test('the menus puff and glint until the hint, and not after it', { tag: '@nodata' }, () => {
    // exe: frontend/help-box.md § The gate 0x419630 - `[0x512E48]` set and
    // `[0x51ABA0]` clear; its callers are the two ambient arms (0x41935F the
    // glints, 0x419426 the steam).
    tickParticles({ kind: FrontendKind.Machine })
    expect(particleCounts()).toMatchObject({ clouds: 1, sparkles: 1 })

    setAmbient(false)
    for (const kind of [FrontendKind.NameEntry, FrontendKind.Machine, FrontendKind.Team, FrontendKind.Player]) {
      clearParticles()
      for (let tick = 0; tick < 200; tick++) tickParticles({ kind })
      expect(particleCounts(), `kind ${kind}`).toMatchObject({ clouds: 0, sparkles: 0 })
    }
  })

  test('what is in the air lives out its life, and the screens\' own still come', { tag: '@nodata' }, () => {
    // exe: 0x419630 is asked by the spawner alone: a cloud dies at 51
    // (0x419D8B) and a sparkle past 8 (0x419620) as they always did.
    tickParticles({ kind: FrontendKind.Machine })
    setAmbient(false)
    for (let tick = 0; tick < 8; tick++) tickParticles({ kind: FrontendKind.Machine })
    expect(particleCounts()).toMatchObject({ clouds: 1, sparkles: 1 })
    for (let tick = 0; tick < 50; tick++) tickParticles({ kind: FrontendKind.Machine })
    expect(particleCounts()).toMatchObject({ clouds: 0, sparkles: 0 })
    // The squad's pair (0x42A399) and a coin's trail (0x4198E1) do not ask it.
    spawnSteam({ x: 600, y: 0, vx: 0, vy: 0 })
    spawnSparkle({ x: 323, y: 189 })
    expect(particleCounts()).toMatchObject({ clouds: 1, sparkles: 1 })
  })
})

test('#698 R5 no front-end screen carries a help panel', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § The help box - fetext 764..781 are the HELP
  // prompt, EXIT HELP and the panels, 782 the demo's line. They are printed
  // only with `[0x512E78]` set, which nothing writes, so 0x429EB7..0x429F72
  // never runs. A screen draws a string by its fetext number, so none of those
  // numbers may stand in a screen's code.
  const ui = path.join(__dirname, '../src/renderer/src/ui')
  const files = readdirSync(ui, { recursive: true, encoding: 'utf-8' }).filter((file) => file.endsWith('.ts'))
  expect(files.length).toBeGreaterThan(50)
  const HELP_TEXT = /(?<![\w.])(76[4-9]|77\d|78[0-2])(?![\w.])/
  const drawn = files.filter((file) => {
    const code = readFileSync(path.join(ui, file), 'utf-8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    return HELP_TEXT.test(code)
  })
  expect(drawn).toEqual([])
})
