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
import { footingAt } from './handover'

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
const doorShot = (core: BattleCore, acting: Pig): void => {
  const { state } = core
  const skill = state.doorSkill
  state.doorSkill = null
  if (skill === null) {
    console.warn(`doors: pig ${acting.id} finished a door clip with no door skill in hand`)
    return
  }
  core.emit({ kind: 'shot', pig: acting.id, skill })
}

/** The door key, and a climb or a leap finishing; true when the door has the frame. */
export const doorBeat = (core: BattleCore, acting: Pig): boolean => {
  const { query, scenery, indoors, anim, everyone, state } = core
  // **THE DOOR OF A BUILDING, on its own key.**
  //
  // Play: "бомбоубежище не работает — нельзя залезть внутрь", then "свин должен
  // запрыгивать внутрь", and then the correction that matters here — "я не
  // говорил по пробелу; сделай отдельную кнопку, пробел уже прыжок." So the
  // door is `enterBuilding` and the jump key is untouched by any of it: a pig
  // standing against a shelter can still hop.
  //
  // It is answered before the walk, because a pig INSIDE is not driven at all —
  // it is not drawn, its whole turn is standing there, and the two things it
  // can do are skip the turn and come back out.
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
  /** The climb IN, onto `doorway`: the clip carries him, and he goes in when it
   * has run. */
  const climbInto = (doorway: Building): void => {
    // A pig already in the air has no crouch to do: both IN arms put the cursor
    // straight on the first marker for one (0x46A24A, 0x469F43).
    const inTheAir = state.loco.airborne !== null
    state.climbing = acting
    state.doorSkill = doorSkillOf(doorway.mount)
    state.doorstep = copyLocomotion(state.loco)
    state.carry = carryIn(doorway, state.loco, clipSeconds(core.clips[INOUT_CLIP]), inTheAir)
    anim.playOnce(acting, INOUT_CLIP, inTheAir ? DOOR_FROM : 0)
  }
  // **THE COMPUTER'S DOOR IN**, onto the mount its request names: from its feet,
  // or from inside a building, whose IN arm into a vehicle tests no state
  // (0x469BF6 → 0x469F21; `objects/building-to-vehicle.md`). Unseen from a
  // building: a pig inside is not drawn.
  if (state.doorInto !== null) {
    const into = state.doorInto
    state.doorInto = null
    climbInto(into)
    state.climbingInto = into
    return true
  }
  if (state.doorRequested) {
    state.doorRequested = false
    const within = indoors.inside(acting)
    if (within) {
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
          .filter((pig) => pig !== acting && indoors.inside(pig) === null && !dead(pig))
          .map((pig) => ({ ...pig.position }))
      )
      const { x, z } = exitSpot(within, state.loco)
      const to = { x, y: clearHeight(query.height(x, z), way, x, z), z }
      state.carry = carryOut(state.loco, to, clipSeconds(core.clips[INOUT_CLIP]))
      state.leaving = { pig: acting, mount: within.mount }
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
      climbInto(doorway)
      return true
    }
  }
  // …and the climb finishing is what puts him inside. Asked before anything is
  // driven, so the frame he lands in is the frame he is gone.
  if (state.climbing === acting && !anim.animating(acting)) {
    state.climbing = null
    state.carry = null
    doorShot(core, acting)
    // …and the footing he climbed FROM goes in with him, to be handed back at
    // the door — not the one the glide ended on, which is the middle of a box.
    // The computer's climb goes into the mount it named (`goIn`).
    if (state.climbingInto !== null) indoors.goIn(acting, state.climbingInto, state.doorstep ?? state.loco)
    else indoors.enter(acting, state.doorstep ?? state.loco)
    state.climbingInto = null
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
    const { mount } = state.leaving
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
    return true
  }
  return false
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
  const mount = indoors.all().find((one) => one.id === id)
  if (mount === undefined) throw new Error(`door ${skill} asked of mount ${id}, which is off the map`)
  state.doorInto = mount
}
