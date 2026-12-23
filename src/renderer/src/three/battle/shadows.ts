// WHO CASTS A SHADOW THIS FRAME, and where: every pig, pickup and projectile as
// it is DRAWN, handed to the shadow art (three/shadowArt.ts) with its square
// laid by the engine's own arithmetic (lib/game/shadow.ts).
//
// The exe lays it from the draw of each thing, so it goes where the thing is
// drawn: a pig's node, a pickup's mesh, a flight where the tween puts it. The
// square is always on the TERRAIN under it (`Map::SampleHeight`), whatever deck,
// roof or hull the thing stands on (`library/shadow.md` § What the player sees).

import type { GroundAt } from '../../../../lib/game/groundSquare'
import { PICKUP_MODELS, pickupModelOf } from '../../../../lib/game/pickupModel'
import {
  PIG_SHADOW_SIZE,
  TRODDEN_MINE_KIND,
  lobCentreOver,
  pickupShadowSize,
  pigCastsShadow,
  projectileKindOf,
  projectileShadowSize,
  shadowOf
} from '../../../../lib/game/shadow'
import { drawsNothing } from '../../../../lib/game/droplet'
import { SKILL } from '../../../../lib/game/skills'
import { packLook } from '../../../../lib/game/packLook'
import type { FlightShot } from '../../../../lib/game/snapshot'
import type { ProjectileKind } from '../../../../lib/game/waterContact'
import type { ShadowCast } from '../shadowArt'
import type { SceneCore } from './core'
import { drawnAt, pigShot } from './drawn'

/** Lay this frame's shadows. Once a frame, after everything has been placed. */
export function castShadows(core: SceneCore): void {
  const { query, state, squad, props, mines, shadowArt } = core
  const ground: GroundAt = (x, z) => query.height(x, z)
  const casts: ShadowCast[] = []
  const cast = (of: string, at: { x: number; y: number; z: number }, size: number, over = 0): void => {
    const laid = shadowOf(at, size, ground, over)
    casts.push({ of, laid, ground: ground(laid.x, laid.z) })
  }

  // THE PIGS: every one drawn — a pig removed, disguised or the one on turn in
  // the rifle view is not (three/battle/show.ts, watch.ts) — at its FEET
  // (0x440AC2), unless it swims or the targeting view is up.
  const targeting = state.now.target !== null
  for (const soldier of squad.members) {
    if (!soldier.node.visible) continue
    const shot = pigShot(core, soldier.pig.id)
    if (!shot || !pigCastsShadow(shot.clip, targeting)) continue
    const { x, y, z } = soldier.node.position
    cast(`pig:${soldier.pig.id}`, { x, y: y + soldier.mesh.footOffset, z }, PIG_SHADOW_SIZE)
  }

  // THE PICKUPS on the map, a crate coming down under its canopy among them, at
  // the centre of the mesh, which is where a record's art is placed (three/props.ts).
  for (const one of props.wearing(PICKUP_MODELS)) {
    const model = pickupModelOf(one.name)
    if (model === null) continue
    cast(`pickup:${one.id}`, one, pickupShadowSize(model))
  }

  // THE PROJECTILES still above water, at their centres (0x45E343) — a lob's
  // `over` its place (lib/game/shadow.ts, `lobCentreOver`).
  const flight = (key: string, shot: FlightShot, over: (kind: ProjectileKind) => number = () => 0): void => {
    if (shot.sinking) return
    const kind = projectileKindOf(shot.skill)
    if (kind === null) {
      console.warn(`a flight of skill ${shot.skill} has no projectile kind to size its shadow by`)
      return
    }
    // …and not a fire-rain DROPLET, which nothing draws (lib/game/droplet.ts,
    // `drawsNothing`: the gate the object draw loop tests is cleared, 0x4324F2).
    if (drawsNothing(kind)) return
    cast(key, drawnAt(core, key, shot), projectileShadowSize(kind), over(kind))
  }
  for (const shot of state.now.bullets) flight(`shot:${shot.id}`, shot)
  for (const lob of state.now.lobs) flight(`lob:${lob.id}`, lob, lobCentreOver)
  if (state.now.missile) flight('missile', state.now.missile)
  // …34's homing missile among them: a projectile like 16's, kind 35, which
  // the generic draw takes by its type (0x45E267) and lays at 0x45E351.
  if (state.now.homing) flight('homing', state.now.homing)
  // …the jetpack's pack, once it is let go and drawn on its own, and not
  // while the water has it (lib/game/packLook.ts), where the pack is drawn…
  const pack = state.now.jetpack.pack
  if (pack !== null && packLook(pack).shadow) {
    const kind = projectileKindOf(SKILL.JETPACK)
    if (kind !== null) cast('pack', drawnAt(core, 'pack', pack), projectileShadowSize(kind))
  }
  // …the mines a sapper laid and the trodden ones, lying where the engine says.
  for (const [index, mine] of mines.laid().entries()) {
    const kind = projectileKindOf(mine.skill)
    if (kind !== null) cast(`laid:${index}`, mine, projectileShadowSize(kind))
  }
  for (const [index, mine] of mines.at().entries()) {
    // …until the water puts one out (0x45E343..0x45E34B).
    if (mine.sink !== null) continue
    cast(`trodden:${index}`, mine, projectileShadowSize(TRODDEN_MINE_KIND))
  }

  shadowArt.draw(casts)
}
