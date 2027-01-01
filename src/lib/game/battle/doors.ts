// THE DOOR OF A BUILDING OR A VEHICLE: in, out, and the clip that carries the pig
// through it (lib/game/indoors.ts, lib/game/doorway.ts).

import { INOUT_CLIP } from '../buildings'
import { clipSeconds } from '../clips'
import {
  DOOR_FROM,
  carryIn,
  carryOut,
  clearHeight,
  doorwayStart,
  exitHeading,
  exitSpot,
  hangOn,
  heightOnLeaving,
  wedgeOnLeaving
} from '../doorway'
import { BUILDING_DOOR, VEHICLE_DOOR } from '../boardArm'
import type { Pig } from '../game'
import type { Building } from '../indoors'
import type { MountClass } from '../mounts'
import type { DoorSkill } from '../orders'
import { copyLocomotion, createLocomotion } from '../locomotion'
import { setWedge } from '../wedge'
import { withPigs } from '../obstacles'
import { outByDeath } from './bodies'
import type { BattleCore } from './core'
import { ShovedFrom, dropAndShove } from './dropAndShove'
import { glideOn } from './doorClip'
import { footingAt } from './handover'
import { doorTaken } from './runOut'
import { stowWeapon } from './weaponOut'

/** The door's skill for a mount of this class: 60 VEHICLE INOUT or 61
 * BUILDING INOUT, the one the door button puts in hand (0x492F6C..0x492F84). */
const doorSkillOf = (mount: MountClass): DoorSkill => (mount === 'vehicle' ? VEHICLE_DOOR : BUILDING_DOOR)

/**
 * **THE DOOR'S CLIP ENDS IN A SHOT.** At the clip's end the pig update calls
 * `Pig::Shoot` with the door's skill in hand (0x473638 → 0x47361D), and both
 * records carry neither a wait nor "watch the hurt", so its head lets the turn
 * clock go (0x479FAF) — before the toggle puts the pig in or out
 * (`turns/clock-hold.md` § The door button). Nothing else listens; the hold
 * only matters when something else raised it, such as a map script's crate
 * still coming down (lib/game/crateClock.ts).
 */
export const doorShot = (core: BattleCore, acting: Pig): void => {
  const { state } = core
  const skill = state.doorSkill
  state.doorSkill = null
  if (skill === null) {
    console.warn(`doors: pig ${acting.id} finished a door clip with no door skill in hand`)
    return
  }
  core.emit({ kind: 'shot', pig: acting.id, skill })
}

/**
 * **The climb IN, onto `doorway`**: the clip carries him, and he goes in when it
 * has run. The IN arm's first frame lists him on the mount already, before the
 * crouch (`Indoors.list`; 0x46A2C1, 0x469FBA), and names it as his
 * `[pig+0x170]` (0x46A2BB, 0x469FB4), which is where the clip's end puts him.
 */
export const climbInto = (core: BattleCore, acting: Pig, doorway: Building): void => {
  const { indoors, anim, state } = core
  // A pig already in the air has no crouch to do: both IN arms put the cursor
  // straight on the first marker for one (0x46A24A, 0x469F43).
  const inTheAir = state.loco.airborne !== null
  // The clip has the pig now, a jump still behind its step included.
  state.loco.jumpBehind = null
  doorTaken(core)
  state.climbing = acting
  state.climbingInto = doorway
  state.climbThrown = false
  state.doorSkill = doorSkillOf(doorway.mount)
  state.doorstep = copyLocomotion(state.loco)
  state.carry = carryIn(doorway, state.loco, clipSeconds(core.clips[INOUT_CLIP]), inTheAir)
  indoors.list(acting, doorway)
  anim.playOnce(acting, INOUT_CLIP, inTheAir ? DOOR_FROM : 0)
}

/** The door asked for, and a climb or a leap finishing; true when the door has the frame. */
export const doorBeat = (core: BattleCore, acting: Pig): boolean => {
  const { game, query, scenery, indoors, anim, everyone, state } = core
  // It is answered before the walk, because a pig INSIDE is not driven at all —
  // it is not drawn, its whole turn is standing there, and the two things it
  // can do are skip the turn and come back out. The key is ACTION, which is the
  // door's only where there is one (lib/game/battle/actionKey.ts).
  // **AND THE CLIP CARRIES HIM.** Play: "свин прыгает на месте — должен прыгать
  // в центр строения и выпрыгивать из центра строения наверх." Read, and it is
  // one mechanism with four arms (`lib/game/doorway.ts`): each sets a fixed
  // per-frame step and the pig's own update adds it to the body's position
  // (0x46E1A1). IN goes to the mount's own transform. OUT of a building goes
  // straight up; OUT of a vehicle goes off to one side and down to the ground.
  // **ONE DOOR AT A TIME.** Play: "запрыгивание и выпрыгивание из бункера не
  // блокирует ввод — можно спамить." A clip that carries the pig is an
  // animation nobody may walk out of, the same rule the lay clip has
  // (`attack.busy()`): while a climb or a leap is running, the key does
  // nothing at all.
  if (state.climbing !== null || state.leaving !== null || state.carry !== null) {
    state.doorRequested = false
    state.doorInto = null
  }
  // **THE COMPUTER'S DOOR IN**, onto the mount its request names: from its feet,
  // or from inside a building, whose IN arm into a vehicle tests no state
  // (0x469BF6 → 0x469F21; `objects/building-to-vehicle.md`). Unseen from a
  // building: a pig inside is not drawn.
  if (state.doorInto !== null) {
    const into = state.doorInto
    state.doorInto = null
    climbInto(core, acting, into)
    return true
  }
  if (state.doorRequested) {
    state.doorRequested = false
    const within = indoors.inside(acting)
    if (within) {
      // The hands are emptied inside, before the clip (0x492F61). On the way in the
      // hands' own step does it, on foot, as the climb begins.
      stowWeapon(core, acting)
      doorTaken(core)
      // OUT: he is put back on the picture at the mount's own middle, turned the
      // way the arm turns him, and goes from the clip's first marker — there is no
      // crouch on the way out. `leave` hands back the footing he walked in on,
      // which is not where he is going — but it is what the battle rebuilds from
      // if the glide is cut short.
      indoors.leave(acting)
      state.loco = doorwayStart(within, footingAt(core, acting))
      state.loco.heading = exitHeading(within)
      acting.heading = state.loco.heading
      // The sweep counts every body still in the world, and one inside something
      // has left it (0x47CB70, 0x47CABC), as a dead one has (`outByDeath`).
      const dead = outByDeath(core)
      const way = withPigs(
        scenery.obstacles,
        everyone()
          .filter((pig) => pig !== acting && !indoors.holdsBody(pig) && !dead(pig))
          .map((pig) => ({ ...pig.position }))
      )
      const { x, z } = exitSpot(within, state.loco)
      const to = { x, y: clearHeight(query.height(x, z), way, x, z), z }
      state.carry = carryOut(state.loco, to, clipSeconds(core.clips[INOUT_CLIP]))
      state.leaving = { pig: acting, from: within }
      state.doorSkill = doorSkillOf(within.mount)
      anim.playOnce(acting, INOUT_CLIP, DOOR_FROM)
      return true
    }
    // …and IN the other way round: the climb first, and he goes in when it has
    // run. `climbing` is what holds him to it — the same rule a lay clip has
    // (`attack.busy()`), and the same reason: an animation nobody may walk out
    // of. The footing he LEFT is kept whole, because that is what the door has
    // to hand back (lib/game/indoors.ts).
    const doorway = indoors.reachable(acting)
    if (doorway) {
      climbInto(core, acting, doorway)
      return true
    }
  }
  // …and the climb finishing is what puts him inside. Asked before anything is
  // driven, so the frame he lands in is the frame he is gone. A climb another
  // pig's landing threw waits for the climber to come down and get up: the
  // tumbling clip never runs out while it flies, and the get-up after it is the
  // climb's last clip (`objects/climb-thrown.md` § The climb goes on inside the
  // update's attack path, 0x46E5E6..0x46E5F4, 0x4714E7).
  const thrownStill = state.climbThrown && state.loco.airborne !== null
  if (state.climbing === acting && !thrownStill && !anim.animating(acting)) {
    const into = state.climbingInto
    state.climbing = null
    state.climbingInto = null
    state.climbThrown = false
    state.carry = null
    doorShot(core, acting)
    // …and the footing he climbed FROM goes in with him, to be handed back at
    // the door — not the one the glide ended on, which is the middle of a box.
    // He is already on the mount's list: the toggle's IN half seats him through
    // `[pig+0x170]` and adds nothing (0x47CB5B..0x47CB9B).
    if (into === null) console.warn(`doors: pig ${acting.id} finished a climb with no mount named`)
    else indoors.settle(acting, into, state.doorstep ?? state.loco)
    // …and one that climbed to an airship is left where the climb ended
    // (`objects/airship-boarding.md`).
    if (indoors.hanging(acting)) hangOn(state.loco, acting)
    state.doorstep = null
    return true
  }
  // …and the leap OUT finishing hands him back to the world FALLING, which is
  // what the exe leaves behind: it stops stepping the position and the physics
  // has him (the toggle arms at the end of the clip, 0x47CB13 and 0x47C8A6).
  //
  // Not `footingAt`. That asks where he RESTS, and a pig hanging over a roof
  // rests nowhere — `standOn` finds nothing within reach above the box and the
  // fallback is the ground, so the door ended by teleporting him down through
  // the shelter. Play: "выпрыгивание не работает — проваливаюсь обратно сквозь
  // крышу." The footing is built at the height the glide left him, so the
  // step-up envelope is measured from the thing he is about to land on rather
  // than from the ground under it, and then a still velocity lets the ordinary
  // landing put him on it.
  if (state.leaving?.pig === acting && !anim.animating(acting)) {
    const { mount } = state.leaving.from
    state.leaving = null
    state.carry = null
    doorShot(core, acting)
    const { x, z, heading } = state.loco
    const ground = query.height(x, z)
    const y = heightOnLeaving(mount, ground, state.loco.y)
    // …and stood on a wall tile, he is on the wedge clock already, past the throw:
    // the next frame hops him off it (0x47CA0E..0x47CA1E).
    const wedged = wedgeOnLeaving(mount, ground, state.loco.y, !query.walkable(x, z))
    state.loco = createLocomotion(query, x, z, heading, { y, obstruction: scenery.obstacles })
    state.loco.y = y
    setWedge(state.loco, wedged)
    if (y !== ground) state.loco.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
    // Then who is left on nothing or pressed into something, himself among them
    // (lib/game/battle/dropAndShove.ts), and the settle beat
    // (lib/game/battle/settleBeat.ts): out of a building when that has moved a pig
    // (0x47CB3E..0x47CB51); out of a vehicle whatever it answers, and neither of the
    // two on a water tile (0x47CA79..0x47CAA0).
    game.moveCurrentPig(x, y, z, heading)
    if (mount === 'building') {
      if (dropAndShove(core, acting.id, ShovedFrom.WayOut)) state.settleOwed = true
    } else if (!query.isWater(x, z)) {
      dropAndShove(core, acting.id, ShovedFrom.WayOut)
      state.settleOwed = true
    }
    return true
  }
  return false
}

/**
 * **A door clip runs on through the beat after a blow.** A blast in mode 6 — a
 * mine the pig trod on, going off 13 to 21 steps later — changes no mode of the
 * exe (`objects/climb-hit.md` § Which blasts a mode-6 step sees), and a climb
 * holds mode 11 until its clip runs out into the toggle (0x46E704, 0x473600).
 * The remake's beat after a blow answers nothing past it and waits on the climb
 * (`settling`), so the clip's carry and its end are stepped here, before that
 * beat; the beat's own `flyOn` steps a pig whose climb a hurt has cut.
 */
export const doorThroughBlow = (core: BattleCore, acting: Pig, delta: number): void => {
  const { game, indoors, state } = core
  if (state.aftermath === null) return
  const leaving = state.leaving !== null && state.leaving.pig === acting
  if (state.climbing !== acting && !leaving) return
  if (doorBeat(core, acting)) return
  glideOn(state, delta)
  // A pig climbing from a building into a vehicle is still in the building, and
  // not on the map (lib/game/battle/driving.ts).
  if (indoors.inside(acting) === null) {
    game.moveCurrentPig(state.loco.x, state.loco.y, state.loco.z, state.loco.heading)
  }
}

/**
 * **The computer's door request** — 61 BUILDING INOUT or 60 VEHICLE INOUT, as
 * the arms of kinds 0x80 and 0x200 ask for them (lib/game/boardArm.ts) and the
 * fire routine sends them to the doors (`objects/building-to-vehicle.md` § The
 * request reaches the vehicle's IN arm). In the mount of its own class it is the
 * way out, the player's own door (the OUT arms 0x46A0F6 and 0x469BF6). Anywhere
 * else it is the way IN to the mount the pig's door scan names: `[pig+0x314]`
 * for 61, `[pig+0x310]` for 60 (lib/game/indoors.ts, `doorScan`).
 */
export const askDoor = (core: BattleCore, acting: Pig, skill: DoorSkill): void => {
  const { indoors, state } = core
  const within = indoors.inside(acting)
  const ownClass = skill === BUILDING_DOOR ? 'building' : 'vehicle'
  if (within !== null && within.mount === ownClass) {
    state.doorRequested = true
    return
  }
  // 61 from a vehicle would be the building arm in state 3, which is not read;
  // no arm asks it (lib/game/boardArm.ts).
  if (skill === BUILDING_DOOR && within !== null) throw new Error('61 BUILDING INOUT asked from a vehicle')
  const scan = indoors.doorScan(acting)
  const id = skill === BUILDING_DOOR ? scan.building : scan.vehicle
  if (id === null) throw new Error(`door ${skill} asked with no mount in the door scan`)
  const mount = indoors.mount(id)
  if (mount === null) throw new Error(`door ${skill} asked of mount ${id}, which is off the map`)
  state.doorInto = mount
}
