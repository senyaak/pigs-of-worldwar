// What a projectile's body collides as: the collider `Object::MakeCollider`
// 0x4AA830 gives each kind, by the switch at 0x432211
// (`weapons/fire/collider-by-kind.md`). The shadow takes its size off it
// (lib/game/shadow.ts) and a thrown grenade meets the ground as its sphere
// (lib/game/sphereGround.ts).
//
// Pure.

import type { ProjectileKind } from './waterContact'

/** What a projectile's collider is (`weapons/fire/collider-by-kind.md`: the
 * switch at 0x432211 and `Object::MakeCollider` 0x4AA830). */
export type Collider = { sphere: number } | { box: [number, number, number] }

/** A sphere of this radius (0x4AAA69, the radius its fourth argument). */
const sphere = (radius: number): Collider => ({ sphere: radius })
/** The null point, a sphere of radius 16 as far as `[shape+0xC]` goes
 * (0x4AAF45, the last write 0x4AAFAF). */
const POINT = sphere(16)
/** A box of these sides, the birth box re-sided (0x4AA95C..0x4AA990). */
const box = (a: number, b: number, c: number): Collider => ({ box: [a, b, c] })

/**
 * Every projectile kind's collider, by the byte map 0x432690 and the arm each
 * index jumps to through 0x43260C (`weapons/fire/collider-by-kind.md`).
 * A kind past 0x36 takes the sphere of 64 (the `ja` at 0x432211).
 */
const COLLIDERS: readonly Collider[] = (() => {
  const out: Collider[] = []
  const set = (kinds: readonly number[], collider: Collider): void => {
    for (const kind of kinds) out[kind] = collider
  }
  const run = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  set([0, 1, 48], box(64, 256, 64)) // 0x43228A
  set([2, 3, 10, 20, 42, 43, 47, 49, 51, 53], box(64, 128, 64)) // 0x4322A2
  set(run(4, 9), box(128, 320, 128)) // 0x43224A
  set([11, 50], box(64, 64, 64)) // 0x432281
  set([...run(12, 19), 36, 44, 54], POINT) // 0x432243
  set([21, 22], sphere(128)) // 0x432232
  set([23, 24, 25, 29, 30, 31, 32, 33, 37, 45], sphere(64)) // 0x4322AE
  set([26, 27, 28], sphere(64)) // 0x432278
  set([34, 35, 46], box(64, 64, 64)) // 0x43225C
  set(run(38, 41), box(64, 64, 64)) // 0x432226
  set([52], box(64, 192, 64)) // 0x432296
  return out
})()

/** The collider a projectile of this kind is given. */
export const projectileCollider = (kind: ProjectileKind): Collider => COLLIDERS[kind] ?? sphere(64)

/**
 * The corner radius of a box of these sides — what the exe keeps at
 * `[shape+0xC]` for a box, the halves' diagonal (0x405650, which halves the
 * sides and writes it at 0x4056E2; `library/shadow.md` § A pickup).
 */
export const cornerRadius = (a: number, b: number, c: number): number => Math.hypot(a / 2, b / 2, c / 2)

/**
 * A projectile's collider's `[shape+0xC]`: a sphere's radius — 16 for the
 * null point — or a box's corner radius (`weapons/fire/collider-by-kind.md`
 * § What MakeCollider writes to `[shape+0xC]`).
 */
export function colliderRadius(kind: ProjectileKind): number {
  const collider = projectileCollider(kind)
  return 'sphere' in collider ? collider.sphere : cornerRadius(...collider.box)
}

/** Whether a projectile of this kind is the null point — the guns' rounds,
 * the darts and the HMG's (0x432243): the point class 0x4BC0D0, whose pair
 * tests take its position alone, its radius entering nowhere
 * (`movement/collision-box.md` § Box and point). */
export const isNullPoint = (kind: ProjectileKind): boolean => COLLIDERS[kind] === POINT
