// PHASE 002 — the game's own sounds.
//
// The install ships two numbered banks (`.srl`, plain CRLF text): 99 effects
// for the battle and 27 for the frontend. The exe refers to a sound by
// INDEX, so the bank is what will turn any decoded call site into a file —
// and meanwhile it is what the remake plays by name.
//
// WHICH sound belongs to which moment is not decoded for all of the pig
// noises. The spec pins the plumbing — a bank that parses, a sound that
// reaches the mixer when the pig does the thing — and leaves the choice of
// sound to play, where it can be corrected. The FOOTSTEPS are the exception:
// the exe's own switch on the ground picks those, and the spec holds it to it.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { parseSrl } from '../../src/lib/formats/srl'
import {
  BATTLE_SOUNDS,
  DRONE,
  STEP_UNDERLAY,
  SURFACE_DEFAULT,
  SURFACE_SOUNDS
} from '../../src/renderer/src/audio/battle'
import { CLIP_NOISE_SOUNDS } from '../../src/renderer/src/audio/clipNoiseSounds'
import { FAMILIES } from '../../src/renderer/src/audio/ambience'
import { ClipNoise } from '../../src/lib/game/clipNoises'
import { DEFAULT_ARM } from '../../src/lib/game/footsteps'
import { turnSecondsFor } from '../../src/lib/game/turns'
import { AI_START_SECONDS } from '../../src/lib/game/ai'
import { parsePog } from '../../src/lib/formats/pog'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'
import type { HeardSound } from '../../src/renderer/src/contracts/sound'
import {
  beginTurn,
  chooseSkill,
  debugState,
  hold,
  hud,
  press,
  release,
  releaseAll,
  skipTurn,
  swapMap,
  tap,
  warp,
  weaponOut
} from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { bankArrived } from '../sound'
import { EXE_FRAME_MS } from '../view'

const bank = (relPath: string): ReturnType<typeof parseSrl> =>
  parseSrl(readFileSync(path.join(GAME_DIR, relPath)))

/**
 * What is heard and is nobody's on the field. The war going on behind the hill
 * comes when it comes (exe: anim/ambience.md; audio/ambience.ts), and so does
 * the drone of the airship the battle sends over by itself (exe:
 * objects/airship.md, 0x49C930; lib/game/ambientAirships.ts).
 */
const ELSEWHERE: ReadonlySet<string> = new Set([...FAMILIES.flatMap((family) => family.sounds), DRONE.sound])

/** One lap of clip 4, turning on the spot, in the exe's frames. exe:
 * anim/audio-events.md § Where the events are, whose key-events.js reads the
 * clip out of the install: 13 frames, a footfall on the 6th and on the 12th. */
const TURN_LAP = 13
const HOOVES_A_LAP = 2
/** How long the turn of these specs is, and so how many hooves are heard. */
const TURN_LAPS = 2
const TURN_HOOVES = TURN_LAPS * HOOVES_A_LAP

/** Everything the field is heard to do while the acting pig turns on the spot
 * for `TURN_LAPS` laps of the clip, on the held clock. */
async function turnedOnTheSpot(page: Page): Promise<string[]> {
  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  const before = (await heard()).length
  await press(page, 'turnLeft')
  await advance(page, TURN_LAPS * TURN_LAP * EXE_FRAME_MS)
  await release(page, 'turnLeft')
  return (await heard()).slice(before).filter((sound) => !ELSEWHERE.has(sound))
}

test('the sound banks are numbered lists of files', () => {
  const battle = bank('Audio/sfxday.srl')
  expect(battle.name).toBe('AUDIO\\SFXDAY')
  expect(battle.entries).toHaveLength(99)
  // The ids are the file's own, and they run without a gap.
  expect(battle.entries.map((entry) => entry.id)).toEqual(
    battle.entries.map((_, index) => index)
  )

  // The thirteen footsteps sit together, one per surface material.
  const steps = battle.entries.filter((entry) => entry.name.startsWith('FT_'))
  expect(steps.map((entry) => entry.name)).toEqual([
    'FT_GRASS',
    'FT_ICE',
    'FT_LAVA',
    'FT_METAL',
    'FT_MUD',
    'FT_QUAG',
    'FT_ROCK',
    'FT_SAND',
    'FT_SNOW',
    'FT_STONE',
    'FT_SWIM',
    'FT_WATER',
    'FT_WOOD'
  ])
  expect(steps.map((entry) => entry.id)).toEqual([14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26])

  // Everything the battle asks for by name is really in there.
  const names = new Set(battle.entries.map((entry) => entry.name))
  for (const cue of Object.values(BATTLE_SOUNDS)) expect(names.has(cue.sound), cue.sound).toBe(true)
  // …the footsteps included, which are asked for by the GROUND rather than by
  // the moment (audio/battle.ts).
  for (const sound of [...Object.values(SURFACE_SOUNDS), SURFACE_DEFAULT, STEP_UNDERLAY])
    expect(names.has(sound), sound).toBe(true)

  // A cue the exe names by NUMBER is the bank's entry at that number.
  // exe: weapons/fire/hero-five.md, 0x469547 — the press of 51..53 plays 0x4E.
  expect(battle.entries[0x4e].name).toBe(BATTLE_SOUNDS.pressMutter.sound)
  // exe: weapons/fire/burst.md, 0x47A6B2 — 10 HEAVY M-GUN's round plays 0x26.
  expect(battle.entries[0x26].name).toBe(BATTLE_SOUNDS.heavyMg.sound)
  // exe: weapons/fire/burst.md, 0x479E3C — 14 FLAME THROWER's burst plays 0x25
  // on frames 20 and 60.
  expect(battle.entries[0x25].name).toBe(BATTLE_SOUNDS.flame.sound)
  // exe: anim/audio-events.md, 0x473D31 — key-frame event 25, the winded
  // pant, plays 0x30.
  expect(battle.entries[0x30].name).toBe(BATTLE_SOUNDS.pant.sound)
  // exe: anim/clip-event-sounds.md § The arms — every index a clip event's arm
  // plays (#710) is the bank's entry of the name the renderer gives it.
  for (const [index, sound] of Object.entries(CLIP_NOISE_SOUNDS))
    expect(battle.entries[Number(index)].name, `index ${index}`).toBe(sound)

  // The night bank ships too and is the same list — the PC release has no
  // separate night set, whatever the two file names promise.
  expect(bank('Audio/sfxnight.srl').entries).toEqual(battle.entries)

  const frontend = bank('FESounds/Fesounds.srl')
  expect(frontend.entries).toHaveLength(27)
  expect(frontend.entries.map((entry) => entry.name)).toContain('CLICK5')
})

test('the pig is heard jumping and landing', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  // The bank loads beside the scene, so the first sounds may be silence.
  await expect.poll(async () => (await heard()) !== null).toBe(true)

  // Somewhere flat, so the jump is a jump and not a fall — and ALONG the flat:
  // the jump carries the pig on by its facing, and the next tile that way, +z,
  // is a wall, which a pig that lands on it is thrown off again, slip and
  // second landing and all (exe: movement/walls.md, 0x46D8A9; 0x46FBD0).
  await warp(page, -4352, 8448, Math.PI / 2)
  const surface = await page.evaluate(() => window.pow!.debug!.surface())

  // From a BASELINE, not against the whole list: the level opens with a
  // parachute drop that has already made its own noises (002/parachute), and
  // `arrayContaining` over everything heard so far would be satisfied by the
  // drop's landing before this jump had even come down.
  //
  // The bank has to have landed FIRST, or the jump is asked of a silent one.
  // A turn handed over inside the slice adds nothing to it: CAMP fields one
  // side, the player's, and a human pig's turn opens on its line, not on a
  // bank sound (exe: anim/idle.md row 7, 0x4724E2; army/team-kind.md).
  await expect.poll(() => bankArrived(page)).toBe(true)
  const beforeJump = (await heard()).length
  await tap(page, 'jump')
  // From a stand the jump winds up first, clip 8, whose event 22 at frame 11 of
  // its 14 is the heave's P_EXERT (exe: anim/key-events.js 8, 0x473C0A), and the
  // launch's own snort follows at the clip's end (0x46C239..0x46C254).
  //
  // exe: movement/landing.md § A plain landing is another routine — `Pig::Land`
  // plays I_PICKUP (0x470B0C) and then a footstep on the tile (0x470B19), which
  // is the ground's own file over the sand layer (anim/audio-events.md § THE
  // FOOTSTEP ITSELF, 0x475010).
  await expect
    .poll(async () => (await heard()).slice(beforeJump).filter((sound) => !ELSEWHERE.has(sound)), {
      message: 'the jump and the landing'
    })
    .toEqual([
      BATTLE_SOUNDS.exert.sound,
      BATTLE_SOUNDS.jump.sound,
      BATTLE_SOUNDS.land.sound,
      SURFACE_SOUNDS[surface] ?? SURFACE_DEFAULT,
      STEP_UNDERLAY
    ])

  expect(app.errors()).toEqual([])
})

test('a walking pig sounds like the ground it is on', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  await expect.poll(async () => (await heard()) !== null).toBe(true)
  // The bank first, or the first hooves fall on a silent one and are not heard.
  await expect.poll(() => bankArrived(page)).toBe(true)
  await holdClock(page)

  await warp(page, -4352, 8448, 0)
  // What is under the pig right now decides which of the thirteen FT_ files it
  // plays — the exe's own twelve-way switch on the tile's terrain type
  // (audio/battle.ts, `SURFACE_SOUNDS`).
  const surface = await page.evaluate(() => window.pow!.debug!.surface())
  const material = SURFACE_SOUNDS[surface] ?? SURFACE_DEFAULT

  // TURNING on the spot rather than walking off: clip 4 carries two footfalls
  // a lap the way the run cycle does (lib/game/footsteps.ts), and a pig that
  // stays on its own tile cannot walk onto a different material.
  const steps = await turnedOnTheSpot(page)

  // Nothing else fires while a pig merely turns, so everything heard is a hoof,
  // and each one is the material over the exe's own sand layer, in that order.
  expect(steps, 'the hooves').toEqual(Array.from({ length: TURN_HOOVES }, () => [material, STEP_UNDERLAY]).flat())

  expect(app.errors()).toEqual([])
})

test('…and up on a BRIDGE the feet are held off the ground: the default arm, stone', async ({ app }) => {
  // exe: effects/hoof-puff.md § The call, anim/audio-events.md — the footstep
  // reads the pig's TILE and its feet-down flag and nothing else (0x475010);
  // with the feet more than 32 over the landscape (0x4750cd..0x4750e0) it takes
  // the switch's default arm, FT_STONE. A deck has no sound of its own, and up
  // on CAMP's span the feet are held off the ditch.
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  await expect.poll(async () => (await heard()) !== null).toBe(true)

  // The route 002/ramp.spec.ts walks: from the bank, west onto the near deck
  // of CAMP's first bridge — well onto it and well short of the GAP.
  // The bank first, or the first hooves fall on a silent one and are not heard.
  await expect.poll(() => bankArrived(page)).toBe(true)
  await holdClock(page)
  await warp(page, 800, 7424, -Math.PI / 2)
  await beginTurn(page)
  await hold(page, 'walkForward', 1400)
  expect((await debugState(page)).x, 'it walked onto the bridge').toBeLessThan(256)

  // What a hoof landing here would play — neither a deck of its own nor the
  // tile it spans, but the default arm.
  expect(await page.evaluate(() => window.pow!.debug!.surface())).toBe(DEFAULT_ARM)

  // And it is heard. Turning on the spot rather than walking on: clip 4 carries
  // two footfalls a lap (lib/game/footsteps.ts) and the pig stays on the deck.
  const steps = await turnedOnTheSpot(page)
  expect(steps, 'the hooves').toEqual(Array.from({ length: TURN_HOOVES }, () => [SURFACE_DEFAULT, STEP_UNDERLAY]).flat())

  await releaseAll(page)
  expect(app.errors()).toEqual([])
})

test('#457 R1 R2 the computer\'s turn opens on a hum and the MUSIC; the player\'s on neither', async ({ app }) => {
  const machineTurn = (AI_START_SECONDS + turnSecondsFor('LIBERATE') + 15) * 1000
  // The machine's whole turn is waited out below, past the default 30 s.
  test.setTimeout(machineTurn + 60_000)
  // Play: nothing played at all, and nothing in the remake had ever opened the
  // MUSIC folder — so this asserts the whole road rather than one link: the
  // file is found, decoded, and sounding.
  //
  // exe: speech/pigs.md § The MUSIC, 0x491208 (0x490D9D, 0x48FC12) — the
  // start-of-turn music plays only when the acting side answers 2, the
  // computer's kind (army/team-kind.md); 0x491240 plays clip counter + 4·set
  // at volume 0x46, then steps the counter. The stepping, turn by turn, is
  // unit/turnMusic.spec.ts's; this is the wiring, from the handover to the
  // file. LIBERATE: side 0 the player's, side 1 the machine's.
  const { page } = app
  await openBattle(page, 'LIBERATE')
  await expect(page.locator('#battle')).toBeVisible()

  const music = (): Promise<{ clip: number | null; track: string | null; played: number[] }> =>
    page.evaluate(() => window.pow!.music!.now())
  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  await expect.poll(() => bankArrived(page)).toBe(true)

  // The player's turn: no music of its own, and no hum (its pig speaks instead).
  await expect.poll(() => hud(page)).toMatchObject({ turn: 1, side: "TOMMY'S TROTTERS" })
  // What has played is the battle's opening, one of the event stings
  // (exe: turns/pregame-card.md, 0x496C25).
  const { played: opening } = await music()
  expect(opening, 'no music of the player\'s turn\'s own').toHaveLength(1)
  expect([24, 25, 26, 27]).toContain(opening[0])
  const beforeMachine = (await heard()).length
  await skipTurn(page)

  // The computer's turn: its pig hums (exe: anim/idle.md row 7, 0x4725FB —
  // P_HMMM, kind 2's arm)…
  await expect.poll(() => hud(page)).toMatchObject({ turn: 1, side: 'GARLIC GRUNTS' })
  await expect
    .poll(async () => (await heard()).slice(beforeMachine), { message: 'the computer\'s pig hums' })
    .toContain(BATTLE_SOUNDS.ready.sound)
  // …and its side's music steps. The track is fetched and decoded before it
  // sounds, so it lands a beat into the turn it belongs to.
  await expect.poll(async () => (await music()).clip, { timeout: 15_000 }).toBe(8)
  const first = await music()
  // exe: speech/pigs.md § The MUSIC — the set is the skin: LIBERATE's enemy
  // is the French (e2e/002/battle.spec.ts), skin 2, set 8..11; a side's first
  // turn opens on the first of its four, since the exe plays the counter's
  // clip and THEN steps it.
  expect(first.played, 'the French computer\'s first of four, and nothing but the opening before it').toEqual([...opening, 8])
  // Clip N is the MCI pair (N+3, N+4), so the file is Track{N+3} (0x43b4c0).
  expect(first.track).toBe('MUSIC/Track11.ogg')

  // …and the turn after, the player's again, asks for nothing more. Nothing is
  // pressed: the machine ends its own turn, which may take the whole clock
  // (e2e/002/battle.spec.ts says how long, and why).
  await expect
    .poll(() => hud(page), { timeout: machineTurn, message: 'the machine plays its own turn' })
    .toMatchObject({ turn: 2, side: "TOMMY'S TROTTERS" })
  expect((await music()).played, 'no music on the player\'s second turn').toEqual([...opening, 8])

  expect(app.errors()).toEqual([])
})

test('#711 a pig hurt to one side of the camera squeals on that side, and quieter from farther off', async ({ app }) => {
  // exe: anim/audio-events.md § Where the sound is — the volume falls off with
  // the square of the distance from the camera (0x43ADA5..0x43ADDA), and the pan
  // is −100 sin(bearing − the camera's yaw) (0x43AE51..0x43AE86). The arithmetic
  // is unit/soundPlacing.spec.ts's; this is the wiring: that the camera which
  // hears is the battle's own, and the squeal is where the pig is.
  const { page } = app
  await openBattle(page, 'LIBERATE')
  await expect(page.locator('#battle')).toBeVisible()
  await beginTurn(page)
  await expect.poll(() => bankArrived(page)).toBe(true)

  // All in one go, so that no frame moves the camera and nobody starts or
  // stops speaking between one squeal and the next.
  const [near, ahead, right, left] = await page.evaluate(() => {
    const { debug } = window.pow!
    if (debug === undefined) throw new Error('no battle stands')
    const acting = debug.hud().pig
    const other = debug.faces().find((face) => face.name !== acting)
    if (other === undefined) throw new Error('one pig only')
    const { eye } = debug.map()
    // Looking along (cos, sin), the right hand is (sin, −cos) (library/handedness.md).
    const [cos, sin] = [Math.cos(eye.heading), Math.sin(eye.heading)]
    const hurt = (forward: number, aside: number): HeardSound => {
      debug.standPig(other.id, eye.x + cos * forward + sin * aside, eye.z + sin * forward - cos * aside)
      const before = debug.heard().length
      debug.wound(other.id, 1)
      return debug.heard()[before]
    }
    return [hurt(300, 0), hurt(8000, 0), hurt(0, 3000), hurt(0, -3000)]
  })
  for (const squeal of [near, ahead, right, left]) {
    // exe: 0x477D87 — argument 7 is the pig: it rides, on channels 4 to 11.
    expect(squeal).toMatchObject({ asked: BATTLE_SOUNDS.squeal.volume, riding: true })
    expect([4, 5, 6, 7, 8, 9, 10, 11]).toContain(squeal.channel)
  }
  // 8000 off is 76% of the volume on the flat, and a camera over the pig's head
  // makes it a little farther yet. What it is 76% of is the squeal's own 70, or
  // 52 with a line up (0x43AB2D): close by, hardly any of it is gone.
  const asked = near.volume > 52 ? 70 : 52
  expect(near.volume / asked).toBeGreaterThan(0.85)
  expect(ahead.volume / asked).toBeGreaterThan(0.65)
  expect(ahead.volume / asked).toBeLessThanOrEqual(0.76)
  expect(Math.abs(near.pan)).toBeLessThanOrEqual(2)
  expect(Math.abs(ahead.pan)).toBeLessThanOrEqual(2)
  expect(right.pan).toBeGreaterThanOrEqual(98)
  expect(left.pan).toBeLessThanOrEqual(-98)
  console.log(`[sound placing] ${JSON.stringify({ near, ahead, right, left })}`)

  expect(app.errors()).toEqual([])
})

test('the bank SURVIVES a mission restart — the second battle still sounds', async ({ app }) => {
  // Play: "перезапуск миссии ломает звуки." The bank is ONE promise for the
  // whole app (`sharedBank`, audio/bank.ts) and the first battle's dispose
  // used to flip its `disposed` flag — so every battle after the first got
  // the same silenced object back, and nothing played again until the app
  // was closed. The sergeant already had the rule this pins: BORROWED things
  // are stopped, never disposed.
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  // The first battle's bank arrives.
  await expect.poll(() => bankArrived(page)).toBe(true)

  // A RESTART: the same battle torn down and built again, which is what the
  // debrief's RETRY and a step back both do (ui/battle.ts `start`).
  expect(await swapMap(page, 'CAMP')).toBe(true)
  await beginTurn(page)

  // The SECOND battle's own noise — a fresh sound list (the debug surface was
  // rebuilt with the scene), so hearing a driven noise land end to end is the
  // whole assertion. Before the fix it starved: the shared bank came back
  // disposed and every play() returned early. CONTAINS rather than the first
  // jump test's exact pair: a restarted battle has its own stragglers (a
  // hoof) and which of them shares the slice is not what this spec is about —
  // hearing anything at all is.
  await warp(page, -4352, 8448, 0)
  const before = (await heard()).length
  await tap(page, 'jump')
  await expect
    .poll(async () => (await heard()).slice(before), { message: 'the second battle went quiet' })
    .toEqual(
      expect.arrayContaining([BATTLE_SOUNDS.jump.sound, BATTLE_SOUNDS.land.sound])
    )

  expect(app.errors()).toEqual([])
})

test('moving the highlight in the weapon menu clicks, and the cancel is heard', async ({ app }) => {
  // exe: anim/moment-sounds.md § A skill chosen — a cursor move plays 97
  // S_SELECT (0x49328E, right) and the cancel 96 S_OPEN alone (0x4934D8). The
  // mixes are unit/momentSounds.spec.ts's; this is the wiring, from the key to
  // the bank.
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  await expect.poll(() => bankArrived(page)).toBe(true)

  // Open the menu — its own noise — then step the cursor once.
  await press(page, 'skills')
  await expect.poll(async () => (await heard()).includes(BATTLE_SOUNDS.menuOpen.sound)).toBe(true)
  const before = (await heard()).length
  await tap(page, 'turnRight')
  await expect
    .poll(async () => (await heard()).slice(before), { message: 'the cursor moved in silence' })
    .toContain(BATTLE_SOUNDS.menuMove.sound)

  const moved = (await heard()).length
  await tap(page, 'action')
  await expect
    .poll(
      async () => (await heard()).slice(moved).filter((name) => ['S_OPEN', 'S_SELECT', 'S_UNHOLS'].includes(name)),
      { message: 'the menu was cancelled in silence' }
    )
    .toEqual(['S_OPEN'])
  expect(app.errors()).toEqual([])
})

test('#122 R1 a skill CHOSEN clicks twice, and the weapon comes out and goes away with S_UNHOLS', async ({ app }) => {
  // exe: anim/moment-sounds.md § A skill chosen — the pick plays 96 S_OPEN then
  // 97 S_SELECT (0x493355, 0x49336E), and the draw clip's event 45 plays 98
  // S_UNHOLS (0x474662). The mixes are unit/momentSounds.spec.ts's; this is
  // the wiring, from the key to the bank.
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  await expect.poll(() => bankArrived(page)).toBe(true)

  await press(page, 'skills')
  await expect.poll(async () => (await heard()).includes(BATTLE_SOUNDS.menuOpen.sound)).toBe(true)
  const before = (await heard()).length
  // exe: 0x4932E4..0x4934A6 — FIRE // SELECT chooses inside the menu.
  await tap(page, 'fire')
  await expect
    .poll(
      async () =>
        (await heard()).slice(before).filter((name) => ['S_OPEN', 'S_SELECT', 'S_UNHOLS'].includes(name)),
      { message: 'the choice and the draw' }
    )
    .toEqual(['S_OPEN', 'S_SELECT', 'S_UNHOLS'])

  await weaponOut(page)
  const drawn = (await heard()).length
  // exe: 0x4936FD — ACTION puts it back, and event 45 stows with 98 S_UNHOLS
  // (0x4746AC).
  await tap(page, 'action')
  await expect
    .poll(async () => (await heard()).slice(drawn).filter((name) => name === 'S_UNHOLS'), { message: 'the stow' })
    .toEqual(['S_UNHOLS'])
  expect(app.errors()).toEqual([])
})

test('R1 a thrown grenade is heard as the pig: its line, a grunt, its steps — no report', async ({ app }) => {
  // exe: weapons/fire/throw-sounds.md — the fire arm 0x47B1CA plays nothing; the
  // press says the attack line (0x46949C), clip 19's event 22 grunts P_EXERT at
  // frame 10 (0x473C0A), and its footsteps fall at frames 14, 27, 31 and 34.
  //
  // On the proving ground and not on CAMP, whose instructor opens the battle
  // with sixteen seconds of talk: a pig's line asked for under him is refused
  // (exe: speech/line-handle.md § When no line starts, 0x43AF85..0x43AF98).
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await expect(page.locator('#battle')).toBeVisible()
  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  const barks = (): Promise<number> => page.evaluate(() => window.pow!.debug!.barks().length)
  // The bank first, so the throw's noises are heard.
  await expect.poll(() => bankArrived(page)).toBe(true)
  expect(await page.evaluate(() => window.pow!.give!(19))).toBe(true)
  await expect.poll(() => page.evaluate(() => window.pow!.debug!.holding())).toBe(19)
  await weaponOut(page)

  const before = (await heard()).length
  const lines = await barks()
  await tap(page, 'fire')
  // Four footfalls, each the ground's file over the sand layer: eight FT_ cues.
  await expect
    .poll(async () => (await heard()).slice(before).filter((sound) => sound.startsWith('FT_')).length, {
      message: 'the four footsteps of the throw',
      // The throw waits for the pig to finish its line (lib/game/shot.ts),
      // which can run to six seconds, and then the clip's 35 frames.
      timeout: 15_000
    })
    .toBeGreaterThanOrEqual(8)
  const slice = (await heard()).slice(before)
  expect(await barks(), 'the attack line at the press').toBe(lines + 1)
  expect(slice.filter((sound) => sound === BATTLE_SOUNDS.exert.sound), 'one grunt').toHaveLength(1)
  // The grunt at frame 10 comes before the first step at frame 14.
  expect(slice.indexOf(BATTLE_SOUNDS.exert.sound)).toBeLessThan(slice.findIndex((sound) => sound.startsWith('FT_')))
  // …and the grenade leaves the hand with no report of its own.
  expect(slice.filter((sound) => sound.startsWith('L_')), 'a report').toEqual([])

  expect(app.errors()).toEqual([])
})

test('#250 going into the shelter snorts, strains and scuffs; coming out snorts and strains at once', async ({ app }) => {
  // exe: anim/moment-sounds.md § Going in and coming out — the door arms play
  // nothing; clip 7's rows do: event 16 P_SNORT2 at frame 4, event 22 P_EXERT at
  // 13, event 43 the coin-flip fart at 24, event 3 the scuff at 44. Coming out
  // the cursor is written to 1950 (0x46A1F9) and the pump fires one row a frame
  // (0x473467..0x473498): the snort and the effort on the first two frames out.
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()
  const heard = (): Promise<string[]> => page.evaluate(() => window.pow!.debug!.sounds())
  const shelter = (): Promise<{ inside: number | null; doorway: number | null }> =>
    page.evaluate(() => window.pow!.debug!.shelter())
  /** What the pig made since `from`. The turn skipped below hands back to
   * the player's own pig, whose turn opens on its line and not on a bank
   * sound (exe: anim/idle.md row 7, 0x4724E2; army/team-kind.md). */
  const since = async (from: number): Promise<string[]> => (await heard()).slice(from)
  const snort = CLIP_NOISE_SOUNDS[ClipNoise.Snort2]
  const exert = BATTLE_SOUNDS.exert.sound

  // Against the CAMP SHELTER's long face, facing its middle (e2e/002/shelter.spec.ts).
  const camp = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
  const record = camp.find((one) => one.name.toUpperCase() === 'SHELTER')
  if (record === undefined) throw new Error('CAMP has no SHELTER')
  const box = boxOf(record)
  const x = box.x + Math.cos(box.turn) * (box.halfX + 40)
  const z = box.z - Math.sin(box.turn) * (box.halfX + 40)
  await warp(page, x, z, Math.atan2(box.x - x, box.z - z))
  await expect.poll(() => bankArrived(page)).toBe(true)
  await expect.poll(async () => (await shelter()).doorway, { timeout: 4000 }).not.toBeNull()

  // IN: the snort, then the effort, then the scuff — 54 frames, two seconds.
  const beforeIn = (await heard()).length
  await tap(page, 'action')
  await expect.poll(async () => (await shelter()).inside, { timeout: 6000 }).not.toBeNull()
  const goingIn = await since(beforeIn)
  expect(goingIn.filter((sound) => sound === snort || sound === exert), 'the snort and the effort').toEqual([
    snort,
    exert
  ])
  const scuff = goingIn.findIndex((sound) => sound.startsWith('FT_'))
  expect(scuff, 'the scuff at frame 44').toBeGreaterThan(goingIn.indexOf(exert))

  // The turn skipped from inside, and back to the same pig: CAMP fields one.
  const turn = (await hud(page)).turn
  expect(await chooseSkill(page, SKILL.SKIP_TURN)).toBe(true)
  const beforeSkip = (await heard()).length
  await press(page, 'fire')
  await release(page, 'fire')
  await expect.poll(async () => (await hud(page)).turn, { timeout: 6000 }).toBeGreaterThan(turn)
  await beginTurn(page)
  // The skip is heard as two scuffs, the second about as the turn changes: it is
  // waited for, and the clock held, so that nothing of it comes after the press.
  await holdClock(page)
  await advanceUntil(page, "the skip's second scuff", async () =>
    (await since(beforeSkip)).filter((sound) => sound.startsWith('FT_')).length === 2)

  // OUT: the snort and the effort come first, before any scuff or landing.
  const beforeOut = (await heard()).length
  await tap(page, 'action')
  await advanceUntil(page, 'the pig out of the shelter', async () => (await shelter()).inside === null)
  await advanceUntil(page, 'the snort and the effort coming out', async () =>
    (await since(beforeOut)).filter((sound) => sound === snort || sound === exert).length === 2)
  const comingOut = await since(beforeOut)
  expect(comingOut.slice(0, 2), 'on the first frames out, ahead of anything else').toEqual([snort, exert])

  expect(app.errors()).toEqual([])
})
