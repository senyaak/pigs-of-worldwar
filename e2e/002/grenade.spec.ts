// PHASE 002 (app) — the grenade, end to end: charge the power gauge, let go,
// and knock a dummy down with what lands.
//
// The pure halves are pinned next door; what this covers is the wiring, which
// is where every previous weapon's bug lived — and it earned its keep on the
// first run. `grenades.update` had been spliced into the wrong block (the
// aftermath's, not the frame's), so a grenade left the hand and then hung in
// the air for ever. Nothing but a real throw could have shown that, and the
// position this spec reads is what showed it.
//
// No crate on the training ground carries a grenade, so it comes from the
// console the same way a map does (`pow.give`, ui/battle.ts).

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { beginTurn, chooseSkill, press, release, tap, warp, weaponOut } from '../controller'
import { parsePog } from '../../src/lib/formats/pog'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { GAUGE_SECONDS, GAUGE_STEP } from '../../src/lib/game/gauge'
import { BLAST_CORE } from '../../src/lib/game/grenade'
import { exeSpace, meetsSphere } from '../../src/lib/game/projectileBody'
import { AIM_LOB } from '../../src/lib/game/aim'
import { fromExeFrames } from '../../src/lib/game/ballistics'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { chargeAndFire } from '../gauge'
import { advance, advanceUntil } from '../heldClock'
import { openBattle } from '../load'

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const GRENADE = 19
/** The frames it is in the air before a press may set it off: row 24's +0x14. */
const ARMING_FRAMES = 3
/** The one dummy CAMP has standing before the map script does anything.
 *
 * Filtered by NAME first, because every scenery record on the map is a target
 * now — the house's walls and the 85 firs among them (lib/game/breakable.ts) —
 * and the first of those in file order is a tree. */
const DUMMIES = CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL)
const FIRST = targetsOf(DUMMIES)[0]

type Page = import('@playwright/test').Page

interface Live {
  x: number
  y: number
  z: number
  fuse: number
}

interface Debug {
  holding(): number | null
  aim(): number | null
  charging(): number | null
  grenades(): Live[]
  props(): { at: { name: string }[] }
}

const look = (
  page: Page
): Promise<{
  holding: number | null
  charge: number | null
  aim: number | null
  live: Live[]
  dummies: number
}> =>
  page.evaluate(() => {
    const debug = (window as unknown as { pow: { debug: Debug } }).pow.debug
    return {
      holding: debug.holding(),
      aim: debug.aim(),
      charge: debug.charging(),
      live: debug.grenades(),
      dummies: debug.props().at.filter((one) => /DUMMY/i.test(one.name)).length
    }
  })

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate(
    (s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s),
    skill
  )

/** Stand `backBy` short of the first dummy, holding a grenade, clock running. */
const armed = async (page: Page, backBy: number): Promise<void> => {
  await openBattle(page)
  await warp(page, FIRST.x, FIRST.z - backBy, 0)
  await beginTurn(page)
  expect(await give(page, GRENADE)).toBe(true)
  await expect.poll(async () => (await look(page)).holding).toBe(GRENADE)
  await weaponOut(page)
}

/**
 * Hold the clock on the first frame a lob is in the air. The clock runs until
 * then: the throw waits for the pig's line to be over, which is the sound's
 * time and not the game's (exe: speech/line-handle.md § How long the shot
 * waits, 0x46DBD6), and the hold is made in the page, so no frame of the
 * flight goes by before it. `chargeAndFire` has put the clock there.
 */
const holdAtBirth = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const { heldClock, pow } = window
    if (!heldClock) throw new Error('no clock to hold: fire with chargeAndFire first')
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    while (pow.debug.grenades().length === 0) await heldClock.frame()
    await heldClock.hold()
  })

/** The one lob in the air. */
const theLob = async (page: Page): Promise<Live> => {
  const { live } = await look(page)
  expect(live, 'one grenade in the air').toHaveLength(1)
  return live[0]
}

/** How far a lob is from the first dummy, centre to centre. */
const fromFirst = (lob: Live): number => Math.hypot(lob.x - FIRST.x, lob.y - FIRST.y, lob.z - FIRST.z)

/** Whether a sphere of `radius` round a lob meets the first dummy's box. */
const meetsFirst = (lob: Live, radius: number): boolean => {
  if (FIRST.box === null) throw new Error('the dummy has no box')
  return meetsSphere({ box: FIRST.box }, { sphere: exeSpace(lob), radius })
}

test('the gauge fills while F is held and the throw comes on the release', async ({ app }) => {
  const { page } = app
  await armed(page, 900)

  // The gauge is SHOWN as soon as a weapon that has one is in hand — which is
  // what the original does with it — so this reads 0 rather than null.
  expect((await look(page)).charge).toBe(0)

  // Hold it: 0x50 a frame toward 0xfff (lib/game/gauge.ts).
  await press(page, 'fire')
  await expect
    .poll(async () => (await look(page)).charge ?? 0, { timeout: 4000 })
    .toBeGreaterThan(0.3)
  expect((await look(page)).charge ?? 0).toBeLessThanOrEqual(1)

  // Letting go arms the same ten-frame fuse a gun's press arms, and then it is
  // in the air with the row's own 150 frames on it, three of arming and a
  // jitter of up to seven — 153..160, which is **6.12 to 6.40 seconds** at the
  // engine's 25 Hz.
  //
  // **Caught on the FIRST FRAME it exists, from inside the page.** This used to
  // read the fuse over a round trip and check it against a flat 4.5..5.5
  // window, which measured the machine: the fuse burns while the reading is in
  // flight, so a busy run came back under the floor (#125) and a fast
  // one would now come back OVER the ceiling, the window having been written
  // when the clock was 1/30. A watcher armed before the release sees the lob
  // appear and takes the fuse there and then; the only slack left is the step
  // the lob was born in.
  const watching = page.evaluate(
    () =>
      new Promise<number | null>((done) => {
        const pow = (window as unknown as { pow: { debug: { grenades(): { fuse: number }[] } } })
          .pow
        const until = performance.now() + 8000
        const tick = (): void => {
          const live = pow.debug.grenades()
          if (live.length > 0) done(live[0].fuse)
          else if (performance.now() > until) done(null)
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
  )
  await release(page, 'fire')
  const fuse = await watching
  expect(fuse, 'the lob never appeared').not.toBeNull()
  // One engine step of slack under the floor, and none over the ceiling: the
  // jitter is the only thing that can put it above 153 frames.
  expect(fuse!).toBeGreaterThan(fromExeFrames(153) - 2 * STEP_SECONDS)
  expect(fuse!).toBeLessThanOrEqual(fromExeFrames(160))

  // …and it goes off on its own, without having hit anything.
  await expect.poll(async () => (await look(page)).live.length, { timeout: 12000 }).toBe(0)
})

test('a SECOND press sets it off where it lies', async ({ app }) => {
  const { page } = app
  await armed(page, 900)

  // Throw one, and let it through its arming: a press in the first three frames
  // finds it in state 0 and is turned away (exe: weapons/missiles.md § The
  // HAND-DETONATE, 0x435BBE..0x435BC0; the count is its row's +0x14, 3,
  // weapons/fire/grenade-state-machine.md, 0x4369E3; unit/armingPress.spec.ts
  // holds the refusal). A press in the frame after them is the first that counts.
  await chargeAndFire(page, GAUGE_STEP)
  await holdAtBirth(page)
  await advance(page, fromExeFrames(ARMING_FRAMES + 1) * 1000)
  const left = (await theLob(page)).fuse
  expect(left, 'it has seconds to run').toBeGreaterThan(2)

  // Play's own rule — "при повторном нажатии f граната должна взрываться" — and it
  // survived being broken once: a rule of one blow a turn, since removed,
  // swallowed the press before the detonator could see it, which is exactly the
  // kind of thing that stays broken quietly. Setting off what is already in the air is the END of
  // a blow, not a second one.
  await press(page, 'fire')
  await release(page, 'fire')
  // …and it is the press and not the fuse, which has its two seconds still: a
  // fifth of one is all the time it gets.
  await advanceUntil(page, 'the press sets it off', async () => (await look(page)).live.length === 0, 200)

  expect(app.errors()).toEqual([])
})

test('a grenade comes up lobbing, and Q and E move it', async ({ app }) => {
  const { page } = app
  await armed(page, 900)

  // It comes out already pointing up: 45°, which is the 0x200 `ReadyWeapon`
  // writes for everything that is not a gun (lib/game/aim.ts).
  expect((await look(page)).aim).toBe(AIM_LOB)

  // …and the keys move it. This is what was broken: the angle was tracking
  // all along, but `aim()` reported null for anything with no aiming POSE, so
  // nothing on the dashboard ever showed it.
  await press(page, 'aimDown')
  try {
    await expect
      .poll(async () => (await look(page)).aim ?? 0, { timeout: 3000 })
      .toBeLessThan(AIM_LOB - 40)
  } finally {
    await release(page, 'aimDown')
  }
})

test('holding F to the top throws by itself', async ({ app }) => {
  const { page } = app
  await armed(page, 900)

  // The exe throws on the release OR when the charge tops out (0x493b39), so
  // a button held past the fill time does not sit there charging for ever.
  await press(page, 'fire')
  try {
    await expect
      .poll(async () => (await look(page)).live.length, { timeout: (GAUGE_SECONDS + 4) * 1000 })
      .toBeGreaterThan(0)
  } finally {
    await release(page, 'fire')
  }
})

test('a blast flattens a dummy inside its core that the grenade never touched', async ({ app }) => {
  const { page } = app
  // Far enough back that the lob is still well short of the dummy when it
  // leaves the hand, with room to be caught on its way in.
  await armed(page, 1200)
  const before = (await look(page)).dummies

  // The softest throw there is, let go on the gauge's first step — and it does
  // not drop at the feet: the fire routine raises any charge under 0x400 to it
  // (exe: weapons/fire/gauge.md § 2, 0x493E58..0x493E6B), so the grenade leaves
  // at a quarter of its row's 300, 75 a frame (0x432159..0x432173). Left to its
  // fuse from 412 short of this dummy it goes over it, turns back on the slope
  // beyond and bursts 1800 away (measured for #1529), which no blast of 1024
  // reaches. So WHERE it goes off is not left to the roll.
  await chargeAndFire(page, GAUGE_STEP)
  await holdAtBirth(page)

  // In to 100 inside the CORE — 512 units, over which the exe takes nothing off
  // the damage (exe: weapons/fire/damage.md § The falloff, 0x48CC25..0x48CC33)
  // — the 100 being more than it flies in the steps of a press.
  const inside = BLAST_CORE - 100
  await advanceUntil(page, `the grenade ${inside} from the dummy`, async () => fromFirst(await theLob(page)) <= inside)
  // …where it is still clear of the dummy by more than those steps too: its
  // collider is a sphere of 64 (exe: weapons/fire/collider-by-kind.md,
  // 0x4322AE), and one 100 bigger does not meet the dummy's box. So what
  // reaches the dummy is the BLAST and not the grenade.
  expect(meetsFirst(await theLob(page), 64 + 100), 'the grenade is at the dummy').toBe(false)
  expect((await look(page)).dummies, 'the dummy fell before the blast').toBe(before)

  // The second press sets it off where it is (exe: weapons/missiles.md § The
  // HAND-DETONATE, 0x494839, 0x435B90), and a dummy has one point against the
  // blast's thirty (exe: damage/dummy.md, 0x4D6E44; the row's +0x0C, 3840).
  await tap(page, 'fire')
  await advanceUntil(page, 'the grenade goes off', async () => (await look(page)).live.length === 0, 200)
  await advanceUntil(page, 'the dummy goes down', async () => (await look(page)).dummies < before, 200)
  expect((await look(page)).dummies, 'the one dummy it was beside').toBe(before - 1)
})

test('a thrown weapon has a camera of its own, and two of them', async ({ app }) => {
  const { page } = app
  await armed(page, 900)
  // The console's `give` puts the grenade in the hand by re-seating the battle
  // on the pig, and it is TAKING a weapon in hand that the view follows: the
  // pick stamps mode 4's thrown row, where the turn opens on the blade's (exe:
  // weapons/fire/weapon-in-hand-stamp.md, 0x493BB0 at 0x49339E, 0x493C89;
  // 0x48FB2E). So the hand is emptied with ACTION (exe: 0x4936D1..0x49372B)
  // and the grenade taken out of the menu the way a player takes it.
  await tap(page, 'action')
  await expect.poll(async () => (await look(page)).holding, { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, GRENADE), 'the grenade is not in the menu').toBe(true)
  await weaponOut(page)

  // Play: "когда в руки берёшь оружие — меняется камера", and "есть отдельная
  // кнопка, которая меняет вид пока держишь (у нас G)". Both are the exe's own
  // (three/chase.ts): taking a thrown weapon in HAND runs 0x493BB0's dispatch,
  // which asks for camera mode 4 at 3500, and the VIEW KEY gives mode 0x12, the
  // TR cam, at 1700 and close over his back. **The fire button is not part of
  // it**, which is what this spec is really pinning: it was, for one commit,
  // and that was the bug.
  const view = (): Promise<string> =>
    page.evaluate(() => (window as unknown as { pow: { debug: { view(): string } } }).pow.debug.view())
  const eye = (): Promise<{ x: number; y: number; z: number }> =>
    page.evaluate(() =>
      (window as unknown as { pow: { debug: { camera(): { x: number; y: number; z: number } } } })
        .pow.debug.camera()
    )

  // The rig EASES between two views (three/chase.ts), so every reading here is
  // taken once the camera has stopped moving — a position read on the frame the
  // view changed is still the last view's.
  const settled = async (): Promise<{ x: number; y: number; z: number }> => {
    let last = await eye()
    await expect
      .poll(
        async () => {
          const now = await eye()
          const still = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) < 1
          last = now
          return still
        },
        { timeout: 5000, message: 'the camera to settle' }
      )
      .toBe(true)
    return last
  }

  // Nothing pressed: the grenade is in his hands and that is enough.
  expect(await view(), 'the weapon in hand changes the view').toBe('lob')
  const aiming = await settled()
  // Where the pig is, to measure both cameras' distance from. Game space is
  // Y-down and the rig is Y-up, hence the z sign in `outFrom` below.
  const subject = await page.evaluate(() =>
    (window as unknown as { pow: { debug: { currentPig(): { x: number; z: number } } } })
      .pow.debug.currentPig()
  )

  await press(page, 'aimMode')
  await expect.poll(view, { timeout: 2000 }).toBe('throw')
  const behind = await settled()
  // The key-held view COMES IN: 1700 against the in-hand view's 3500, which is
  // the two modes' own rows and the sharpest difference between them.
  const outFrom = (at: { x: number; z: number }): number =>
    Math.hypot(at.x - subject.x, at.z + subject.z)
  expect(outFrom(behind), 'the view key brings the camera in').toBeLessThan(
    outFrom(aiming) - 1
  )

  // Letting the key go brings the raised view back — it is HELD, the way the exe
  // holds its own on a pad bit (input/actions.ts).
  await release(page, 'aimMode')
  await expect.poll(view, { timeout: 2000 }).toBe('lob')
  // …and it stands OVER the ordinary chase, which is what "выше, чтобы удобно
  // целиться" asks for. The lift is the remake's and three/chase.ts says why.
  expect(aiming.y, 'the in-hand view is the raised one').toBeGreaterThan(behind.y)

  // **And the CHARGE does not take the view away.** Play: "она отменяется когда
  // нажимаешь f — и вот тут должна переживать пока зарядка идёт." The filling
  // gauge is its own control set and it sits ABOVE the sights in the priority
  // list (lib/game/controls.ts), which is what used to drop the flag; the exe
  // holds its own aim camera on the pad bit alone. Letting go of F throws, so
  // the reading ends there.
  await press(page, 'aimMode')
  await expect.poll(view, { timeout: 2000 }).toBe('throw')
  await press(page, 'fire')
  try {
    await expect
      .poll(async () => (await look(page)).charge ?? 0, { timeout: 4000 })
      .toBeGreaterThan(0.2)
    expect(await view(), 'the charge kept the view').toBe('throw')
  } finally {
    await release(page, 'fire')
    await release(page, 'aimMode')
  }
  expect(app.errors()).toEqual([])
})
