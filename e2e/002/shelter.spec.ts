// PHASE 002 — THE SHELTER: a pig jumps in, is gone from the picture, and the
// only thing it can do in there is skip the turn.
//
// Play: "давай бомбоубежище доделаем — свин должен запрыгивать внутрь. И видит
// бомбоубежище — в инвентаре скилы только постройки, и у бомбоубежища это только
// пропустить ход. И просвечивать должны стены, которые мы взрываем — не
// бомбоубежище."
//
// The last clause is the one worth a spec of its own: a building must NOT be
// faded, and the reason it must not is the reason there is nothing to fade for —
// a pig inside one is not drawn at all.
//
// Pure but for the last two, which drive the APP: being inside is invisible by
// design, so "did it work" is a question only the running scene can answer.

import { expect, test } from '../app'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR } from '../launch'
import {
  chooseSkill,
  debugState,
  hold,
  holding,
  hud,
  press,
  release,
  tap,
  warp
} from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { parsePog } from '../../src/lib/formats/pog'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseMcapClip } from '../../src/lib/formats/mcap'
import { ANIM, createLocomotion } from '../../src/lib/game/locomotion'
import type { LocomotionState } from '../../src/lib/game/locomotion'
import { WEAPON_TABLE } from '../../src/lib/game/weapons'
import { parsePmg } from '../../src/lib/formats/pmg'
import { TerrainQuery } from '../../src/lib/game/terrain'
import {
  BUILDING_NAMES,
  INOUT_CLIP,
  buildingHealth,
  buildingKind,
  buildingRoom,
  buildingSkills
} from '../../src/lib/game/buildings'
import { choosableIn, createIndoors } from '../../src/lib/game/indoors'
import { SCAN_RANGE } from '../../src/lib/game/doorScan'
import {
  DOOR_FRAMES,
  DOOR_FROM,
  DOOR_STEPS,
  DOOR_TO,
  advanceCarry,
  carryIn,
  exitHeading
} from '../../src/lib/game/doorway'
import { PHASE_UNITS } from '../../src/lib/game/melee'
import { sightBlockers } from '../../src/lib/game/seeThrough'
import { ObstacleField, boxOf, isSolid } from '../../src/lib/game/obstacles'
import { SKILL } from '../../src/lib/game/skills'
import { DAMAGE_UNIT } from '../../src/lib/game/projectile'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { Game } from '../../src/lib/game/game'
import { NO_BODY } from '../../src/lib/game/body'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const SHELTER = CAMP.find((one) => one.name.toUpperCase() === 'SHELTER')!

/** One side: the door scan asks whose side a pig is on, and these specs field one. */
const ONE_SIDE = (): number => 0

/**
 * A spot just outside the shelter's long face, and the heading that faces its
 * middle from there. The door scan wants a pig outside the 256 square round the
 * middle to FACE it within 45° (`objects/door-scan.md`, 0x46CB09); forward is
 * (sin h, cos h).
 */
const atTheWall = (): { x: number; z: number; heading: number } => {
  const box = boxOf(SHELTER)
  const x = box.x + Math.cos(box.turn) * (box.halfX + 40)
  const z = box.z - Math.sin(box.turn) * (box.halfX + 40)
  return { x, z, heading: Math.atan2(box.x - x, box.z - z) }
}

const campQuery = (): TerrainQuery =>
  new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

/** Which building the acting pig is in, which it could get into, and whether its
 * model is on the scene (three/debug.ts). */
const shelter = (
  page: Page
): Promise<{ inside: number | null; doorway: number | null; drawn: boolean }> =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          pow: {
            debug: {
              shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
            }
          }
        }
      ).pow.debug.shelter()
  )

/** What clip the acting pig is wearing (three/debug.ts). */
const pose = (page: Page): Promise<{ clip: number | null }> =>
  page.evaluate(
    () =>
      (window as unknown as { pow: { debug: { pose(): { clip: number | null } } } }).pow.debug.pose()
  )

/** Clip 7's frames, the climb in (counted off the archive below). */
const CLIMB_FRAMES = 54

/** The clips of a jump: its crouch, the air, and getting up off the landing. */
const HOPPING: ReadonlySet<number | null> = new Set([ANIM.JUMP_START, ANIM.JUMP_MIDDLE, ANIM.LAND])
/** …and those of a pig coming down thrown. */
const DOWN: ReadonlySet<number | null> = new Set([...HOPPING, ANIM.EJECTED])

/** Whether nobody drives. */
const locked = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { pow: { debug: { locked(): boolean } } }).pow.debug.locked())

/** Step until the acting pig's drawn height has stood still for `ms`. */
const heightAtRest = async (page: Page, what: string, ms: number, within: number): Promise<void> => {
  let last = NaN
  let still = 0
  await advanceUntil(
    page,
    what,
    async () => {
      const { nodeY } = await debugState(page)
      still = Math.abs(nodeY - last) < 0.5 ? still + STEP_SECONDS * 1000 : 0
      last = nodeY
      return still >= ms
    },
    within
  )
}

/** How many records are faded right now (three/props.ts). */
const faded = (page: Page): Promise<number> =>
  page.evaluate(
    () => (window as unknown as { pow: { debug: { props(): { faded: number } } } }).pow.debug.props().faded
  )

test("the SHELTER is a BUILDING, and a building carries its own health and room", () => {
  // Indices 1..6 of the object name table's BUILDINGS group, and the shelter is
  // the fifth of them.
  expect(BUILDING_NAMES).toHaveLength(6)
  expect(buildingKind('SHELTER')).toBe(5)
  expect(buildingKind('PILLBOX')).toBe(4)
  // …and everything else in the game is not one, which is what keeps the 349
  // breakable scenery names out of this (lib/game/breakable.ts).
  expect(buildingKind('STW04PPP')).toBeNull()
  expect(buildingKind('DUMMY')).toBeNull()

  // The 8-byte row at 0x4c2e08 that the constructor reads: health then capacity.
  // Three pigs fit in a shelter, one in a big gun.
  expect(buildingRoom(5)).toBe(3)
  expect(buildingRoom(1)).toBe(1)
  expect(buildingRoom(3)).toBe(4)
  // …and the health beside it, in the engine's 128ths. Read and NOT applied — a
  // building is not breakable in the remake yet — so this is the pin that keeps
  // the reading from rotting.
  expect(buildingHealth(5) / DAMAGE_UNIT, 'a shelter takes a hundred').toBe(100)
  expect(buildingHealth(1) / DAMAGE_UNIT, 'and a big gun two hundred').toBe(200)
  expect(buildingHealth(6) / DAMAGE_UNIT, 'a small tent twenty-five').toBe(25)

  // And a shelter offers NOTHING to do — which is what makes the menu inside it
  // one entry long. The PILLBOX is the other half of the same table and it
  // offers two: 45 HEAVY M-GUN and 46 FLAME THROWER, built now
  // (`weapons/emplaced.md`, lib/game/buildings.ts).
  expect(buildingSkills(5)).toEqual([])
  expect(buildingSkills(4)).toEqual([45, 46])
})

test("a pig at the shelter's wall can get in, and one walked off cannot", () => {
  const query = campQuery()
  // Standing right against its long face, in the box's own frame, facing in.
  const at = atTheWall()
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: at.x, z: at.z, y: query.height(at.x, at.z), heading: at.heading, body: NO_BODY }]
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const indoors = createIndoors(CAMP, bus.emit, ONE_SIDE)
  const pig = game.currentPig

  expect(indoors.all().length, 'CAMP has its one shelter').toBe(1)
  expect(indoors.reachable(pig)?.id, 'standing at the wall').toBe(SHELTER.id)

  // …and one that has walked off is not: nothing 1024 or further from the middle
  // is taken (objects/door-scan.md, 0x46C90B).
  pig.position.x += SCAN_RANGE * 2
  expect(indoors.reachable(pig), 'walked off').toBeNull()
})

test('…and going in takes the pig off the map, while coming out puts it back', () => {
  const query = campQuery()
  const box = boxOf(SHELTER)
  const at = atTheWall()
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby', 'Percy', 'Ginger', 'Den'] }],
    spawns: Array.from({ length: 4 }, () => ({
      x: at.x,
      z: at.z,
      y: query.height(at.x, at.z),
      heading: at.heading,
      body: NO_BODY
    }))
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const indoors = createIndoors(CAMP, bus.emit, ONE_SIDE)
  const [one, two, three, four] = game.players[0].pigs
  const doorstep = { ...one.position }
  // The FOOTING goes in with the pig, and comes back out with it — that is what
  // stops the door standing him on the shelter's own roof (lib/game/indoors.ts).
  const footingOf = (pig: (typeof game.players)[0]['pigs'][0]): LocomotionState =>
    createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
      y: pig.position.y,
      obstruction: new ObstacleField(CAMP)
    })
  const walkedIn = footingOf(one)

  expect(indoors.enter(one, walkedIn)).toBe(true)
  expect(indoors.inside(one)?.id).toBe(SHELTER.id)
  expect(heard.filter((e) => e.kind === 'wentIn')).toHaveLength(1)
  // It stands at the building's own middle, which is where the exe puts it —
  // 0x469fde copies the building's transform onto the pig.
  expect(one.position.x).toBe(box.x)
  expect(one.position.z).toBe(box.z)

  // THREE fit, and the fourth is turned away — `[+0xd8] == [+0xe4]` at 0x46ca50.
  expect(indoors.enter(two, footingOf(two))).toBe(true)
  expect(indoors.enter(three, footingOf(three))).toBe(true)
  expect(indoors.occupants(SHELTER.id)).toBe(3)
  expect(indoors.reachable(four), 'a full shelter takes nobody else').toBeNull()
  expect(indoors.enter(four, footingOf(four))).toBe(false)

  // …and coming out is the doorstep, exactly — the position AND the footing it
  // was standing on, which is the whole point of keeping the second one.
  const cameOut = indoors.leave(one)
  expect(cameOut, 'it came back out').not.toBeNull()
  expect(indoors.inside(one)).toBeNull()
  expect(one.position).toMatchObject(doorstep)
  expect(cameOut!.y, 'it came out onto the footing it walked in on').toBe(walkedIn.y)
  // …and it is a COPY: the live state moving on must not drag the stored one.
  expect(cameOut).not.toBe(walkedIn)
  expect(indoors.occupants(SHELTER.id)).toBe(2)
  expect(indoors.leave(one), 'twice').toBeNull()
})

test('the menu INSIDE is the building\'s, and a shelter offers only SKIP TURN', () => {
  const indoors = createIndoors(CAMP, createBus().emit, ONE_SIDE)
  const carrying = [
    { skill: SKILL.GRENADE, amount: 3 },
    { skill: SKILL.TNT, amount: 1 }
  ]
  // Outside, what the pig carries — the menu adds SKIP TURN itself
  // (ui/skillMenu.ts), which is why it is not in this list.
  expect(choosableIn(carrying, null, 0)).toEqual(carrying)
  // Inside, nothing of the pig's at all. The menu's own SKIP TURN is then the
  // whole of it, which is what play asked for.
  const building = indoors.all()[0]
  expect(choosableIn(carrying, building, 1)).toEqual([])
})

test('the way IN is CLIP 7, and the archive says it is a climb', () => {
  // Play: "там просто анимация входа — запрыгивание", against a first pass of mine
  // that claimed there was none. Wrong, and wrong in a specific way: it read a door
  // ARM, which sets no clip, and stopped — when the arm is reached FROM
  // `Pig::Attack`, which has already put the skill's own clip on.
  //
  // WHERE that clip is comes off `Pig::Attack` itself (0x469696): five 16-byte
  // slots per skill at `0x4d7320 + skill*80 + slot*16`. The pin on the reading is
  // TNT, whose slot 0 is the "Lay Mine" clip 77 this repo already knew.
  expect(WEAPON_TABLE[37][3], 'TNT lays with clip 77').toBe(77)
  expect(INOUT_CLIP).toBe(7)
  expect(WEAPON_TABLE[61][3], "skill 61 BUILDING INOUT's own clip").toBe(INOUT_CLIP)
  expect(WEAPON_TABLE[60][3], 'and the vehicle door uses the same one').toBe(INOUT_CLIP)

  // …and the archive says it is a CLIMB. Fifty-four frames, the body's own root
  // rising 494 units — a pig is 320 tall, so it lifts itself more than its own
  // height — where the jump's launch lifts 56 and the idle moves 3.
  const data = readFileSync(path.join(GAME_DIR, 'Chars', 'mcap.mad'))
  const { entries } = parseArchive(data)
  const clipAt = (index: number): ReturnType<typeof parseMcapClip> =>
    parseMcapClip(data.subarray(entries[index].offset, entries[index].offset + entries[index].size))
  const lift = (index: number): number => {
    const clip = clipAt(index)
    const ys = Array.from({ length: clip.frameCount }, (_, f) => clip.roots[f * 3 + 1])
    return Math.max(...ys) - Math.min(...ys)
  }
  expect(clipAt(INOUT_CLIP).frameCount).toBe(CLIMB_FRAMES)
  expect(Math.round(lift(INOUT_CLIP))).toBe(494)
  // 320 is the pig's own height in MODEL units, which is what a root track is in.
  expect(lift(INOUT_CLIP)).toBeGreaterThan(320)
  expect(lift(8), "the jump's own launch, for scale").toBeLessThan(60)
  expect(lift(ANIM.IDLE), 'and the idle barely moves').toBeLessThan(4)
})

test('the CLIP says when he leaves the ground: nothing moves for the first half', () => {
  // Play: "прыжок в и из бункера — свина надо двигать после начала прыжка, не во
  // время подготовки." The clip carries the window and the exe reads it out:
  // `0x4734B0` walks clip 7's own key-frame list and copies the phase of the row
  // carrying event **68** into `[pig+0x218]` and event **69** into `[+0x21A]`,
  // and the per-frame step is the difference over the frames between them. Both
  // events have an empty arm in the dispatcher — they are markers.
  expect(DOOR_FROM).toBe(1950)
  expect(DOOR_TO).toBe(3300)
  expect(DOOR_FROM / PHASE_UNITS).toBeGreaterThan(0.45)

  const query = campQuery()
  const building = createIndoors(CAMP, () => {}, ONE_SIDE).all()[0]
  const from = { x: SHELTER.x + 900, y: query.height(SHELTER.x + 900, SHELTER.z), z: SHELTER.z }
  const whole = 2 // seconds of clip, round for the arithmetic
  const one = carryIn(building, from, whole, false)
  const footing = createLocomotion(query, from.x, from.z, 0, {
    y: from.y,
    obstruction: new ObstacleField(CAMP)
  })

  // The wind-up: not a unit of it moves.
  advanceCarry(one, footing, (whole * DOOR_FROM) / PHASE_UNITS - 0.01)
  expect(Math.hypot(footing.x - from.x, footing.z - from.z), 'still on the step').toBeLessThan(1)

  // …then it travels, and it is DONE before the clip is — the last fifth is his
  // own again.
  advanceCarry(one, footing, (whole * (DOOR_TO - DOOR_FROM)) / PHASE_UNITS + 0.02)
  // exe: objects/getting-inside.md, 0x46A2DA and 0x46E148 — seventeen in the divisor
  // and eighteen frames of it, so he finishes that far past the middle.
  const past = footing.x - building.box.x
  const reach = from.x - building.box.x
  expect(past, 'went past the middle').toBeCloseTo(reach - (reach * DOOR_FRAMES) / DOOR_STEPS, 3)
  expect(one.left, 'and the carry is spent with clip left to run').toBe(0)
})

test('a BUILDING is never faded — the wall we blow up is', () => {
  // Play: "просвечивать должны стены, которые мы взрываем — не бомбоубежище."
  const blockers = sightBlockers(CAMP)
  expect(blockers.some((one) => one.id === SHELTER.id), 'the shelter is a blocker').toBe(false)
  // …and it is solid all the same: it is a thing to walk into, just not a thing
  // to see through.
  expect(isSolid(SHELTER)).toBe(true)

  // The house's own pieces DO fade, which is the half that stays.
  const wall = CAMP.find((one) => one.name.toUpperCase().startsWith('STW') && isSolid(one))!
  expect(blockers.some((one) => one.id === wall.id)).toBe(true)
})

test('IN THE APP: the pig jumps into the shelter and is gone from the picture', async ({
  app
}) => {
  const { page } = app
  await openBattle(page)

  // Up against its long face, facing in. A warp is how a spec reaches a spot
  // without testing the walk on the way (docs/testing.md).
  const box = boxOf(SHELTER)
  const at = atTheWall()
  await warp(page, at.x, at.z, at.heading)
  const turnBefore = (await hud(page)).turn
  await expect.poll(async () => (await shelter(page)).doorway, { timeout: 4000 }).not.toBeNull()
  expect((await shelter(page)).inside, 'not in it yet').toBeNull()
  expect((await shelter(page)).drawn, 'and drawn while it is outside').toBe(true)
  await holdClock(page)

  // JUMP is only a jump: a pig standing against a shelter can hop. The door puts
  // a pig in when its clip has run, so that is how long the key is given; and
  // the hop is over, the pig on its feet, before anything is read off it.
  await tap(page, 'jump')
  await advance(page, (CLIMB_FRAMES + 1) * FRAME_SECONDS * 1000)
  expect((await shelter(page)).inside, 'the jump key put it inside').toBeNull()
  await advanceUntil(page, 'the hop to end', async () => !HOPPING.has((await pose(page)).clip))

  // Where he is standing when he goes in — the doorstep, which is what he has
  // to be given back when he comes out again.
  const doorstep = await debugState(page)

  // exe: 0x49293C..0x4929D9 — ACTION is the door's key.
  await tap(page, 'action')
  // **AND HE CLIMBS IN FIRST.** Play: "там просто анимация входа — запрыгивание",
  // and the clip is read rather than invented: skill 61's own attack clip is 7,
  // fifty-four frames that lift the body 494 units (lib/game/buildings.ts). He is
  // still outside and still drawn while it runs.
  await advanceUntil(page, 'the climb', async () => (await pose(page)).clip === INOUT_CLIP, 2000)
  expect((await shelter(page)).inside, 'he was inside before the clip ran').toBeNull()
  expect((await shelter(page)).drawn, 'and he is on screen for it').toBe(true)
  // **AND THE CLIP CARRIES HIM INTO THE MIDDLE.** Play: "свин прыгает на месте —
  // должен прыгать в центр строения." The arm sets a per-frame step from where he
  // stands to the building's own transform and the pig's update adds it every frame
  // (lib/game/doorway.ts), so he is nearer the middle a moment into the clip than he
  // was at the door.
  const reach = Math.hypot(doorstep.x - box.x, doorstep.z - box.z)
  const fromTheMiddle = async (): Promise<number> => {
    const now = await debugState(page)
    return Math.hypot(now.x - box.x, now.z - box.z)
  }
  await advanceUntil(page, 'the climb to take him off the door', async () => (await fromTheMiddle()) < reach - 32, 3000)
  // …and the clip finishing is what takes him in.
  await advanceUntil(page, 'the clip to take him in', async () => (await shelter(page)).inside !== null, 4000)
  // **AND IT IS NOT DRAWN.** The exe clears `[pig+0x30]`, which is the byte its
  // own draw loop gates every object on.
  await advanceUntil(page, 'the pig off the picture', async () => !(await shelter(page)).drawn, 4000)
  // …nor is the shelter faded for it with the patch on (lib/game/patches.ts,
  // `seeThrough`): there is nothing behind the wall to see.
  await page.evaluate(() => window.pow!.debug!.seeThrough(true))
  await advance(page, STEP_SECONDS * 1000)
  expect(await faded(page), 'the shelter went see-through').toBe(0)

  // Driving does nothing at all in there. The door held the controls, and the
  // frame that gives them back lets go of every key that is down
  // (input/battleInput.ts, `liveMode`): it is stepped first, or the walk key
  // below would never reach the pig.
  await advance(page, STEP_SECONDS * 1000)
  const held = await debugState(page)
  await press(page, 'walkForward')
  await advance(page, 400)
  await release(page, 'walkForward')
  const now = await debugState(page)
  expect(Math.hypot(now.x - held.x, now.z - held.z), 'it walked out of the shelter').toBeLessThan(1)
  expect((await shelter(page)).inside, 'and it is still in there').not.toBeNull()

  // **AND THE MENU IN THERE HAS ONE THING IN IT.** Play: "в инвентаре скилы только
  // постройки, и у бомбоубежища это только пропустить ход." Nothing the pig is
  // carrying is offered, and `chooseSkill` walks the whole grid — so landing on
  // SKIP TURN on the first cell is the menu having exactly one entry.
  expect(await chooseSkill(page, SKILL.SKIP_TURN), 'SKIP TURN was not in the menu').toBe(true)
  expect(await holding(page)).toBe(SKILL.SKIP_TURN)
  // …and it is not a decoration: it ENDS the turn from inside, which is the whole
  // of what a pig sitting one out in a bomb shelter is there to do.
  await press(page, 'fire')
  await release(page, 'fire')
  await advanceUntil(page, 'SKIP TURN to end the turn', async () => (await hud(page)).turn > turnBefore, 6000)
  // The next turn's card takes no press at first (docs/facts/turn-start-card.md).
  await advanceUntil(page, 'the card to take a press', async () => (await hud(page)).startingSettled)

  // **AND OUT OF THE MIDDLE, STRAIGHT UP.** Play: "должен … выпрыгивать из центра
  // строения наверх", and the exe says the same thing in one line: the leave arm
  // WRITES the x and z steps as zero (0x46A150, 0x46A15E) and gives only the
  // vertical a value. So he reappears at the building's own middle and rises,
  // and nothing moves him sideways while he does.
  await tap(page, 'action')
  await advanceUntil(page, 'the door to let him out', async () => (await shelter(page)).inside === null, 4000)
  await advanceUntil(page, 'the pig on the picture again', async () => (await shelter(page)).drawn, 4000)
  // He reappears at the building's own middle. Stepped to rather than read once:
  // `leave` puts the pig back on its doorstep and the door moves it to the
  // middle on the frame after, so a single read can catch the doorstep.
  await advanceUntil(page, 'him coming out of the middle', async () => (await fromTheMiddle()) < 32, 3000)
  const out = await debugState(page)
  // exe: objects/getting-inside.md, 0x46A123 on 0x43F3A3 — he comes out turned off
  // the building's own yaw, not the way he walked in.
  const facing = exitHeading(createIndoors(CAMP, () => {}, ONE_SIDE).all()[0])
  expect(Math.sin(out.heading), 'the way he faces coming out').toBeCloseTo(Math.sin(facing), 3)
  expect(Math.cos(out.heading), 'the way he faces coming out').toBeCloseTo(Math.cos(facing), 3)
  // …rising. Game space is Y-DOWN, so going up is the number going DOWN. STEPPED
  // only for the frames the door block takes to start: the arm puts the clip's
  // cursor on event 68 at once (0x46A200), so there is no crouch on the way out.
  await advanceUntil(page, 'his rise', async () => (await debugState(page)).nodeY < out.nodeY - 8, 4000)
  const risen = await debugState(page)
  expect(Math.hypot(risen.x - out.x, risen.z - out.z), 'the rise drifted sideways')
    .toBeLessThan(1)

  // **AND HE STAYS UP.** Play: "выпрыгивание не работает — проваливаюсь обратно
  // сквозь крышу." The glide aims at the first clear step over the roof
  // (lib/game/doorway.ts, `clearHeight`) and the door hands him to gravity from
  // where it left him, which is above the box (lib/game/battle/doors.ts).
  // The rise is over before the clip is, and he hangs there until it runs out: so
  // the clip first, then the drop onto the roof, and THEN look, him on his feet.
  // The question is where he is left, not where he passes through.
  await advanceUntil(page, 'the leap out to end', async () => (await pose(page)).clip !== INOUT_CLIP)
  // exe: 0x47CB3E, 0x47D9CD, 0x47D9E6 → 0x470CF5 — nothing is within 32 under him up
  // there, so he comes down in the thrown clip.
  expect((await pose(page)).clip, 'he tumbles onto the roof').toBe(ANIM.EJECTED)
  await heightAtRest(page, 'him to stop moving', 300, 8000)
  await advanceUntil(page, 'him on his feet', async () => !DOWN.has((await pose(page)).clip))
  // …and he is the player's again once the world has been still for a frame
  // (0x47CB51 → 0x495420; 0x4952BC). The frame that gives the controls back lets go of
  // every key that is down, so it is stepped before the walk.
  await advanceUntil(page, 'the controls to come back', async () => !(await locked(page)))
  await advance(page, STEP_SECONDS * 1000)
  const settled = await debugState(page)
  // …and he is UP: a whole shelter above the doorstep, not back on the ground
  // inside it. Y-DOWN, so up is the smaller number.
  expect(settled.nodeY, 'he sank back through the roof').toBeLessThan(doorstep.nodeY - 300)
  const still = settled

  // …**AND THE CONTROLS COME BACK.** The same bug held them: a pig standing at
  // the shelter's own centre is inside a solid box and cannot take a step, so the
  // door read as never letting go. Play: "применение — отключает управление пока
  // не завершится действие."
  await hold(page, 'walkForward', 600)
  const walked = await debugState(page)
  expect(
    Math.hypot(walked.x - still.x, walked.z - still.z),
    'it could not be driven after the door'
  ).toBeGreaterThan(50)
  // …and it survived the handover in there: CAMP fields ONE pig, so the turn that
  // came back is the same pig's, still standing in the shelter it skipped from.
})
