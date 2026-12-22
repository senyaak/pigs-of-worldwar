// THE SHADOW: a round dark spot on the ground under a pig, a pickup and a
// projectile.
//
// One routine of the exe lays it, 0x44EBA0 (`library/shadow.md`), called from
// `Pig::Draw` (0x440D42) and from the generic draw of a pickup or a projectile
// (0x45E38C); a vehicle, a building and every other object leave that draw
// before the call (0x45E26A) and get none. What it lays is a square of the
// expltims TIM `Shad_org` — a 64×64 filled disc of one flat near-black — whose
// side is two thirds of the caller's size and shrinks as the thing rises, cut
// where it crosses a tile edge so each piece lies on its own tile, every corner
// seated on the TERRAIN under it 5 units up, and drawn a quarter opaque after
// the landscape and among everything else by distance.
//
// This file is the arithmetic and the verdicts: how big, and who casts one.
// Where its pieces lie is `lib/game/groundSquare.ts`; drawing it is
// `three/shadowArt.ts`; gathering who stands where is `three/battle/shadows.ts`.
//
// Pure. Game space, Y-down; the exe's vertical numbers go through `toExeY` /
// `fromExeY` like every other (docs/facts/space-and-scale.md).

import { laySquare } from './groundSquare'
import type { GroundAt, LaidSquare } from './groundSquare'
import { GUIDED_KIND } from './guided'
import { HOMING_KIND } from './homing'
import { lobOf } from './grenade'
import { stillsOnTouch } from './laidCharge'
import { lobLift } from './lobFlight'
import { ANIM } from './locomotion'
import { PIG_CORNER_RADIUS } from './pigBox'
import { projectileOf } from './projectile'
import { colliderRadius, cornerRadius, projectileCollider } from './projectileCollider'
import { SKILL } from './skills'
import { HOMING_SKILL } from './targeting'
import { toExeY } from './terrain'
import type { ProjectileKind } from './waterContact'

/** The disc's art: entry 15 of `EXPLTIMS.MAD`, `Shad_org.tim`
 * (`library/shadow.md` § The texture; the base `[[0x520668]+0x3F0]` plus 15,
 * 0x44EBEA..0x44EBF0; lib/game/explTims.ts). */
export const SHADOW_IMAGE = 'shad_org'

/** How opaque the disc is drawn: every vertex's colour word carries alpha 0x40
 * and the library's blend is the ordinary SRCALPHA:INVSRCALPHA, so the ground
 * shows through at 0.749 (`library/shadow.md` § What the library does with it,
 * 0x44EF4A..0x44EF6C, 0x100040CF). */
export const SHADOW_ALPHA = 0x40 / 255

/**
 * **A pig's size: 195**, the corner radius of the pig's box of 160 × 320 × 160
 * made whole (`library/shadow.md` § A pig, 195.96, lib/game/pigBox.ts;
 * `Pig::Draw` reads `[shape+0xC]` at 0x440A7E). The same for every class and
 * every pose: nothing resizes the box.
 */
export const PIG_SHADOW_SIZE = Math.trunc(PIG_CORNER_RADIUS)

/**
 * The size a projectile of this kind lays its shadow at: TWICE its collider's
 * radius made whole (0x45E270, `lea eax, [ebp+ebp]` at 0x45E351). A grenade's
 * 128, a dart's 32, a laid mine's 110.
 */
export function projectileShadowSize(kind: ProjectileKind): number {
  return 2 * Math.trunc(colliderRadius(kind))
}

/** The exe's projectile kind of what this skill fires, throws or lays, or null
 * for a skill that makes none. The guns' and the lobs' rows carry it; the two
 * missiles keep theirs beside their own flight (lib/game/guided.ts,
 * lib/game/homing.ts); the two LAID mines are kinds 38 and 39, skills 35 and
 * 36 (`weapons/laid-mine-draw.md`, 0x431F8A), and the JETPACK's pack is row
 * 435, kind 47 (lib/game/ammo.ts). */
export function projectileKindOf(skill: number): ProjectileKind | null {
  const gun = projectileOf(skill)
  if (gun) return gun.kind
  const lob = lobOf(skill)
  if (lob) return lob.kind
  if (skill === SKILL.GUIDED_MISSILE) return GUIDED_KIND
  if (skill === HOMING_SKILL) return HOMING_KIND
  return OTHER_KINDS.get(skill) ?? null
}

const OTHER_KINDS: ReadonlyMap<number, ProjectileKind> = new Map([
  [35, 38],
  [36, 39],
  [SKILL.JETPACK, 47]
])

/** A TRODDEN mine, rows 428 and 429 of the name table (lib/game/ammo.ts): kind
 * 40, a box of 64 like the laid ones (0x432226). */
export const TRODDEN_MINE_KIND: ProjectileKind = 40

/**
 * The pickups, by the model that names their kind (`[obj+0x80]` = model −
 * 0x14, `skills/crate-makers.md` 0x4641D8), and the box the pickup
 * constructor gives each kind (0x4643AF..0x4643E2, `library/shadow.md` § A
 * pickup and a projectile).
 */
export enum PickupModel {
  /** kind 0, a skill crate */
  Crate = 'CRATE1',
  /** kind 1, health */
  Health = 'CRATE2',
  /** kind 2, a skill crate */
  Crate4 = 'CRATE4',
  /** kind 3, the medal */
  Medal = 'PROPOINT',
  /** kinds 4 and 5, the drums */
  Drum = 'DRUM',
  Drum2 = 'DRUM2'
}

const PICKUP_BOXES: Readonly<Record<PickupModel, readonly [number, number, number]>> = {
  [PickupModel.Crate]: [256, 192, 192],
  [PickupModel.Health]: [256, 128, 128],
  [PickupModel.Crate4]: [256, 192, 192],
  [PickupModel.Medal]: [192, 384, 192],
  [PickupModel.Drum]: [256, 384, 256],
  [PickupModel.Drum2]: [256, 384, 256]
}

/** The models a pickup is drawn as, upper case — what the scene looks for. */
export const PICKUP_MODELS: ReadonlySet<string> = new Set(Object.values(PickupModel))

/** The pickup model a drawn record's name is, or null for anything else. */
export const pickupModelOf = (name: string): PickupModel | null => {
  const wanted = name.toUpperCase()
  return Object.values(PickupModel).find((model) => model === wanted) ?? null
}

/**
 * The size a pickup lays its shadow at: a THIRD of its box's corner radius made
 * whole (0x45E359, `imul 0x55555556` at 0x45E36F). 62 for a skill crate, 52
 * for health, 78 for the medal, 87 for a drum.
 */
export function pickupShadowSize(model: PickupModel): number {
  const [a, b, c] = PICKUP_BOXES[model]
  return Math.trunc(Math.trunc(cornerRadius(a, b, c)) / 3)
}

/**
 * **The half-side of the square, `r`, for a caller's size and how far ABOVE the
 * ground under it the thing is**, in the exe's own heights (0x44EBA6..0x44EC47):
 * a third of the size, less 5 for every 512 of height (both made whole toward
 * zero), and never under a quarter of the size plus 5. A thing below the ground
 * gets a larger one.
 */
export function shadowRadius(size: number, aboveExe: number): number {
  const floor = Math.trunc(size * 0.25 + 5)
  const drop = Math.trunc((Math.trunc(aboveExe) / 512) * 5)
  return Math.max(Math.trunc(size / 3) - drop, floor)
}

/**
 * How far over a LOB's place its body's centre is, in the exe's own units: the
 * place is what the engine keeps (lib/game/lobFlight.ts), and the exe hands
 * the shadow the centre (0x45E34D; `weapons/fire/grenade-centre.md` § The
 * shadow). A sphere's is the lift the ground seats it by, 63 for a grenade; a
 * laid thing's half its box's height, its place being its underside
 * (lib/game/laidCharge.ts); any other box's is its place.
 */
export function lobCentreOver(kind: ProjectileKind): number {
  const collider = projectileCollider(kind)
  if ('sphere' in collider) return lobLift(collider.sphere)
  return stillsOnTouch(kind) ? collider.box[1] / 2 : 0
}

/**
 * The whole of it for one thing: its place made whole (both callers push whole
 * numbers), how far it stands above the ground under it, and the square laid.
 * `y` is what the caller hands the exe — a pig's FEET (0x440AC2), a pickup's or
 * a projectile's CENTRE (0x45E328..0x45E330) — or, with `over`, that many of
 * the exe's units under it (`lobCentreOver`): a body's own size is the same in
 * both worlds, only a height over the ground is doubled.
 */
export function shadowOf(at: { x: number; y: number; z: number }, size: number, ground: GroundAt, over = 0): LaidSquare {
  const x = Math.trunc(at.x)
  const z = Math.trunc(at.z)
  const above = toExeY(ground(x, z) - at.y) + over
  return laySquare(x, z, shadowRadius(size, above), ground)
}

/**
 * The clips a pig casts NO shadow in: the two swims and the drowning stroke.
 * The clip setter 0x440E30 clears `[pig+0x164]` for 5, 6 and 0x4A and sets it
 * for any other (0x440E6E..0x440E8C), and `Pig::Draw` lays the shadow only
 * with it set (0x440D26).
 */
export const SHADOWLESS_CLIPS: ReadonlySet<number> = new Set([ANIM.SWIM, 6, ANIM.DROWNING])

/**
 * Whether a pig that IS drawn casts one: not in a shadowless clip, and not in
 * the targeting view, camera mode 9, where `Pig::Draw` puts up the flag and
 * returns for every pig (0x440B2B). A pig not drawn at all — removed, hidden,
 * the pig on turn in the rifle view — never reaches `Pig::Draw`
 * (`library/shadow.md` § A pig).
 */
export const pigCastsShadow = (clip: number | null, targeting: boolean): boolean =>
  !targeting && (clip === null || !SHADOWLESS_CLIPS.has(clip))
