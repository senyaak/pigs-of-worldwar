// WHERE THINGS ARE DRAWN between two engine steps: the acting pig's stances,
// the tween over everything else that moves, and the snapshot's own pigs.

import type { Aftermath } from '../../../../lib/game/aftermath'
import type { Point } from '../../../../lib/game/pose'
import { unseen } from '../../../../lib/game/snapshot'
import type { PigShot } from '../../../../lib/game/snapshot'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'

export const pigShot = ({ state }: SceneCore, id: number): PigShot | undefined => state.now.pigs.find((one) => one.id === id)

/** The acting pig's model drawn, or not, as the engine has it, while the camera
 * is on something else. A pig off the field has no model to draw. */
export const drawActing = (core: SceneCore, active: Soldier | undefined): void => {
  if (active === undefined) return
  const shot = pigShot(core, active.pig.id)
  active.node.visible = shot === undefined || !unseen(shot)
}

/** Where the acting pig stood at a step boundary — the two the picture is
 * drawn between. */
export interface Stance {
  x: number
  y: number
  z: number
  heading: number
  /** Whose stance it is: the battle hands the turn on inside a step, and one
   * pig's place is not the next one's to be drawn between. */
  pig: number
  /** The engine's own word on whether it is in the water (three/chase.ts). */
  swimming: boolean
  /** Which way the barrel of the vehicle it is in points, or null
   * (`BattleSnapshot.barrel`). */
  barrel: number | null
}
export const stanceNow = ({ engine }: Pick<SceneCore, 'engine'>): Stance => {
  const at = engine.snapshot()
  const { x, y, z, heading, swimming } = at.loco
  return { x, y, z, heading, swimming, barrel: at.barrel, pig: at.acting }
}
/** A jump in the state is not a movement to draw: a new turn, a warp, the
 * moment the squad lands. Both ends become the same place, so nothing is
 * tweened across the map. */
export const settle = (core: SceneCore): void => {
  const { state } = core
  state.after = stanceNow(core)
  state.before = state.after
}

/** What the beat after a blow follows, as the tween keeps it: each thing under a
 * name of its own, so that on the step the look turns to another there is no history
 * to draw it from (`watchedSpot`). Null for a spot nothing moves on. */
const lookKey = ({ on }: Aftermath): string | null => (on === null ? null : `aftermath:${on}`)

export const marks = (core: SceneCore): [unknown, Point][] => {
  const { engine } = core
  const at = engine.snapshot()
  const out: [unknown, Point][] = []
  for (const shot of at.bullets) out.push([`shot:${shot.id}`, shot])
  for (const lob of at.lobs) out.push([`lob:${lob.id}`, lob])
  // There is only ever one guided missile, so it needs no number either.
  if (at.missile) out.push(['missile', at.missile])
  // …and only ever one homing missile.
  if (at.homing) out.push(['homing', at.homing])
  // …and only ever one jetpack's pack.
  if (at.jetpack.pack) out.push(['pack', at.jetpack.pack])
  // A crate only moves DOWN, and `raise` is the only thing that reads it.
  for (const one of at.crates) out.push([`crate:${one.id}`, { x: 0, y: one.y, z: 0 }])
  for (const one of at.pigs) if (one.arriving) out.push([`drop:${one.id}`, one])
  if (at.aftermath !== null) {
    const followed = lookKey(at.aftermath)
    if (followed !== null) out.push([followed, at.aftermath.at])
  }
  return out
}

/** Where to DRAW something the engine moves. */
export const drawnAt = ({ engine, tween }: SceneCore, key: unknown, now: Point): Point => tween.at(key, now, engine.alpha())

/**
 * Where the look of the beat after a blow is drawn.
 *
 * Between two steps while it follows one thing. **At once when it turns to
 * another**: `SetSubject` and mode 0's arm of `SetMode` write the new subject's own
 * place into the look point (0x49ECEA..0x49ED58, 0x49FD12..0x49FD86), and only from
 * there does the look ease after it as it moves (0x4A0A70).
 */
export const watchedSpot = (core: SceneCore, aftermath: Aftermath): Point => {
  const followed = lookKey(aftermath)
  return followed === null ? aftermath.at : drawnAt(core, followed, aftermath.at)
}

/**
 * Where a pig is being DRAWN — which is what the camera frames, never the
 * engine's own numbers.
 *
 * Three ways a pig gets a position, and each has its own history: one still
 * on a canopy is coming down under it, the acting one is walking, and
 * anything else is standing exactly where it stands.
 */
export const drawnStance = (core: SceneCore, soldier: Soldier): Omit<Stance, 'pig'> => {
  const { engine, state } = core
  // Only the acting pig is DRIVEN, so only it has a locomotion state to ask
  // whether it is in the water; nothing else is followed closely enough for
  // the swim framing to matter (three/chase.ts).
  const swimming = soldier.pig.id === state.now.acting && state.now.loco.swimming
  const shot = pigShot(core, soldier.pig.id)
  if (shot?.arriving) {
    const at = drawnAt(core, `drop:${shot.id}`, shot)
    return { ...at, heading: shot.heading, swimming, barrel: null }
  }
  if (soldier.pig.id === state.now.acting) return stanceAt(core, engine.alpha())
  const at = shot ?? soldier.pig.position
  // The ending's acting pig may be another than the last to have played.
  const barrel = state.now.ending?.watching === soldier.pig.id ? state.now.barrel : null
  return { x: at.x, y: at.y, z: at.z, heading: shot?.heading ?? soldier.pig.heading, swimming, barrel }
}

/** The barrel's heading `alpha` of the way from the one to the other. A step that begins
 * or ends it is no turn of a barrel: it is where the step ENDED. */
const barrelAt = ({ before, after }: SceneCore['state'], alpha: number): Stance['barrel'] => {
  if (before.barrel === null || after.barrel === null) return after.barrel
  const turn = after.barrel - before.barrel
  return before.barrel + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha
}

/** Where to draw it, `alpha` of the way from the one to the other. Heading
 * takes the SHORT way round, or a pig crossing north spins the long way. */
export const stanceAt = (core: SceneCore, alpha: number): Omit<Stance, 'pig'> => {
  const { state } = core
  const turn = ((state.after.heading - state.before.heading + Math.PI) % (2 * Math.PI)) - Math.PI
  return {
    x: state.before.x + (state.after.x - state.before.x) * alpha,
    y: state.before.y + (state.after.y - state.before.y) * alpha,
    z: state.before.z + (state.after.z - state.before.z) * alpha,
    heading: state.before.heading + turn * alpha,
    // Not a thing to interpolate: it is where the pig ENDED the step.
    swimming: state.after.swimming,
    barrel: barrelAt(state, alpha)
  }
}
