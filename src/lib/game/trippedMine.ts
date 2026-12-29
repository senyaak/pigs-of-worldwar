// A MINE THAT IS GOING OFF: the projectile a buried mine becomes when it is set
// off (rows 40 and 41 of 0x4C2030), and a laid one the ground refused (rows 38
// and 39), from there to its blast. `weapons/tripped-mine.md`.
//
// What lies in the ground, who finds it and what a sapper lays is
// lib/game/mines.ts.
//
// **Whose doing it was decides how it goes.** One a ROUND set off is put
// straight into state 6 (0x435B90, called at 0x437BE4), so it bursts in the
// update it is born in, on the ground at the tile's middle. One a PIG set off
// is handed to nobody: it runs its row's fuse, and its first step meets the
// ground, which seats it there, its centre 32 up (0x437FC0..0x438048), or,
// where the ground there is water, puts it out (0x437CCE).
//
// Pure, seconds and game space (Y-DOWN), like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { AP_SHELLS, FUSE_JITTER, blastReach, inOrderMade, scattered } from './grenade'
import type { Scatter } from './grenade'
import { MINE_EFFECT_ID, burst } from './blast'
import type { BlastWorld } from './blast'
import { burstPoint } from './burstPoint'
import { chargeCentre, chargeHalfHeight } from './laidCharge'
import type { Lobs } from './lobs'
import type { Laid } from './mines'
import type { Point } from './pose'
import type { Random } from './random'
import { headingOfYaw } from './targeting'
import type { TerrainQuery } from './terrain'
import type { Emit } from './events'
import { sinkFor, startSink } from './waterSink'
import type { Sink } from './waterSink'

/** What set a buried mine off: its projectile's life hangs on it (top of this
 * file). */
export enum TrippedBy {
  /** A projectile meeting the ground on the tile (0x437A50). */
  Round,
  /** A pig on its feet (0x46BFD9), or one whose body met the ground
   * (0x476D30, lib/game/mineContact.ts). */
  Pig
}

/** The projectile kinds a mine goes off as. */
export enum MineKind {
  /** A laid MINE, skill 35's, refused its tile. */
  Laid = 38,
  /** …and a laid ANTI-PERSONNEL one, skill 36's. */
  LaidAntiPersonnel = 39,
  /** A buried mine. */
  Buried = 40,
  /** …and a buried anti-personnel one, bit 15 of the tile's word. */
  BuriedAntiPersonnel = 41
}

/**
 * The blast a tripped mine throws — projectile row 40/41 at 0x4c2030, read out
 * of the shipped exe.
 *
 * `damage` is 128ths of a point, so 2560 is twenty against a grunt's fifty
 * (lib/game/projectile.ts), and `blast` is the row's +0x04 the falloff is
 * measured from — the same 1024 a plain grenade carries.
 */
export const MINE_DAMAGE = 2560
export const MINE_BLAST = 1024
/** …and its FORCE, row +0x08: **3900** on row 40, the plain tile's
 * (0x4C2678, `weapons/mines/tripped-rows.md`), and on rows 38 and 39, a laid
 * mine refused its tile (0x4C2628, 0x4C2650, `weapons/mines/laying.md`). Half
 * again the grenade's 2600, which is why a mine throws harder than a grenade
 * while hurting less (lib/game/blast.ts, `flingSpeed`). */
export const MINE_FORCE = 3900
/** …and row 41's, the ANTI-PERSONNEL tile's: **2600**, a grenade's figure
 * (0x4C26A0, `weapons/mines/tripped-rows.md`). Its destructor arm, 0x433D1F,
 * reads the force off the row by the projectile's kind (0x433D52), so a
 * trodden anti-personnel tile throws two-thirds as hard as a plain one and
 * hurts as much. */
export const TRODDEN_AP_FORCE = 2600
/**
 * Row +0x18, in engine frames — and it is a FUSE rather than a delay before
 * anything is decided.
 *
 * The row's arming count (+0x14) is zero, which is what sends the constructor
 * straight past state 0 into the fuse (0x43200c dispatches on +0x1C only when
 * the arming count is nil), so twelve frames and the roll on top are the whole
 * of it.
 */
export const MINE_FUSE_FRAMES = 12

/** A mine that could NOT plant runs its own row's fuse, +0x18 = 25 frames,
 * against the trodden tile's twelve. */
export const LAID_FUSE_FRAMES = 25

/** What a mine goes off with, by the kind of projectile it is: its row's fuse,
 * damage and force, and what it throws out. A laid anti-personnel one hurts
 * more, **3200**, than the same mine trodden on. */
const ROWS: Record<MineKind, { fuse: number; damage: number; force: number; shells: Scatter | null }> = {
  [MineKind.Laid]: { fuse: LAID_FUSE_FRAMES, damage: MINE_DAMAGE, force: MINE_FORCE, shells: null },
  [MineKind.LaidAntiPersonnel]: { fuse: LAID_FUSE_FRAMES, damage: 3200, force: MINE_FORCE, shells: AP_SHELLS },
  [MineKind.Buried]: { fuse: MINE_FUSE_FRAMES, damage: MINE_DAMAGE, force: MINE_FORCE, shells: null },
  [MineKind.BuriedAntiPersonnel]: { fuse: MINE_FUSE_FRAMES, damage: MINE_DAMAGE, force: TRODDEN_AP_FORCE, shells: AP_SHELLS }
}

/** The kind a laid mine's projectile is: 38 for the MINE, 39 for the
 * ANTI-PERSONNEL (`weapons/laid-mine-draw.md`, 0x431F8A). */
export const laidKind = (skill: number): MineKind => (skill === 36 ? MineKind.LaidAntiPersonnel : MineKind.Laid)

/** The damage of the mine this skill lays, off its own row. */
export const laidDamage = (skill: number): number => ROWS[laidKind(skill)].damage

/** A mine about to burst: its UNDERSIDE, which is the place every laid thing is
 * kept at (lib/game/laidCharge.ts), what it is, and the way it faces. */
export interface MineBody extends Point {
  kind: MineKind
  /** This engine's heading, which an anti-personnel mine's three angled shells
   * go round from. */
  heading: number
}

/** One mine going off: trodden on, shot, or laid and REFUSED its tile. */
export interface Tripped extends MineBody {
  /** The laid mine it was, by its name (`Laid.id`), or null for one trodden on:
   * what the camera on it knows it by (lib/game/shotCamera.ts). */
  of: Laid['id'] | null
  /**
   * The exe's frames its fuse has left. It is in state 1, the fuse, down to
   * nought; the frame below that is state 6 (0x436A6E), and the next one
   * bursts it (0x43614C) — two updates over the row's figure.
   */
  left: number
  /** Its frames until its first step meets the ground, or null for one that
   * already has. */
  lands: number | null
  /** Its way down once the water has put it out (lib/game/waterSink.ts). */
  sink: Sink | null
  /** Seconds not yet spent as a whole frame of the exe's. */
  carry: number
}

/** What a mine going off needs of the battle: the blast's world and the lobs,
 * which take an anti-personnel mine's shells. */
export interface MineBlastWorld extends BlastWorld {
  drop: Lobs['drop']
}

/** The constructor's roll on top of the row's fuse, which it makes for every
 * mine, one a round sets off included (0x432072..0x432095). */
export const fuseOf = (kind: MineKind, random: Random): number =>
  ROWS[kind].fuse + Math.floor(random() * (FUSE_JITTER + 1))

/**
 * The projectile a buried mine becomes: born with its CENTRE on the ground at
 * the tile's middle, `at` (0x437AA8), facing yaw 0, whose first update comes in
 * the step it is born in (`effects/child-first-update.md`).
 */
export function trippedMine(at: Point, antiPersonnel: boolean, by: TrippedBy, random: Random): Tripped {
  const kind = antiPersonnel ? MineKind.BuriedAntiPersonnel : MineKind.Buried
  const fuse = fuseOf(kind, random)
  return {
    of: null,
    x: at.x,
    y: at.y + chargeHalfHeight(kind),
    z: at.z,
    kind,
    heading: headingOfYaw(0),
    // A round's is in state 6 from the start (0x435E7B).
    left: by === TrippedBy.Round ? -1 : fuse,
    lands: 1,
    sink: null,
    carry: FRAME_SECONDS
  }
}

/** A laid mine as the projectile it always was: where it lies. */
export const laidBody = (mine: Omit<Laid, 'id' | 'arming'>): MineBody => ({
  x: mine.x,
  y: mine.y,
  z: mine.z,
  kind: laidKind(mine.skill),
  heading: mine.heading
})

/** A mine lying where it is with its fuse running, `left` of the exe's frames
 * of it, and `carry` seconds not yet counted off them: one the plant pass
 * turned down, put in state 1 with its counter at nought (0x43759D,
 * 0x4375A7) where it lies, or come down since (lib/game/fallingMine.ts). */
export const lyingMine = (of: Laid['id'], body: MineBody, left: Tripped['left'], carry: Tripped['carry']): Tripped => ({
  ...body,
  of,
  left,
  lands: null,
  sink: null,
  carry
})

/** How a step left a mine that is going off. */
export enum MineStep {
  /** Still there. */
  Waits,
  /** Its fuse is out: it bursts. */
  Bursts,
  /** The water has taken it, with no blast. */
  Sunk
}

/** What the ground under a mine is: `wet` by the picture its tile shows now
 * (lib/game/mines.ts). */
export interface MineGround {
  height: TerrainQuery['height']
  wet: (x: number, z: number) => boolean
}

/**
 * Its first step has met the ground: seated there, its box's bottom on it
 * (0x437FC0..0x438048), or put out where that is water (0x437CCE), which says
 * so with the douse's own noise and rings (0x437CEE, 0x437D26) and stops the
 * fuse.
 */
const land = (mine: Tripped, ground: MineGround, emit: Emit): void => {
  mine.lands = null
  if (!ground.wet(mine.x, mine.z)) {
    mine.y = ground.height(mine.x, mine.z)
    return
  }
  emit({ kind: 'doused', at: chargeCentre(mine, mine.kind) })
  mine.sink = startSink(mine)
}

/** One of the exe's frames: the world's physics first, then the mine's own
 * update (0x4A8930). */
const frame = (mine: Tripped, ground: MineGround, emit: Emit): MineStep => {
  if (mine.sink !== null) return sinkFor(mine, mine.sink, FRAME_SECONDS) ? MineStep.Sunk : MineStep.Waits
  if (mine.lands === 0) {
    land(mine, ground, emit)
    // The sink's first frame is the douse's own, and the update stops at it
    // (0x435F8E).
    if (mine.sink !== null) return MineStep.Waits
  } else if (mine.lands !== null) mine.lands -= 1
  mine.left -= 1
  return mine.left < -1 ? MineStep.Bursts : MineStep.Waits
}

/** Run `delta` seconds of a mine that is going off, on the exe's frames. */
export function stepTripped(mine: Tripped, delta: number, ground: MineGround, emit: Emit): MineStep {
  mine.carry += delta
  // The nudge keeps a sum of the battle's steps from landing a hair short of a
  // frame, as the sink's does (lib/game/waterSink.ts).
  while (mine.carry + 1e-9 >= FRAME_SECONDS) {
    mine.carry -= FRAME_SECONDS
    const after = frame(mine, ground, emit)
    if (after !== MineStep.Waits) return after
  }
  return MineStep.Waits
}

/**
 * A mine's destructor: its shells, then the blast, on its own row — the mine's
 * effect 0x4c, which reads parameter row 14 (lib/game/effects.ts), not a
 * grenade's.
 *
 * Both stand on the projectile's own centre, made whole
 * (lib/game/burstPoint.ts, 0x432862..0x4328A8): half its box over the underside
 * it lies on, 32 over the ground where it rests
 * (`weapons/fire/blast-push-projectile.md` § Where the blast is centred).
 */
export function blow(mine: MineBody, world: MineBlastWorld, emit: Emit): void {
  const { damage, force, shells } = ROWS[mine.kind]
  const at = burstPoint(chargeCentre(mine, mine.kind))
  if (shells !== null) {
    for (const shell of inOrderMade(scattered(shells, mine.heading))) {
      world.drop(shell.skill, { x: at.x, y: at.y - shell.rise, z: at.z }, shell.heading, shell.aim, shell.charge)
    }
  }
  burst(at, { damage, reach: blastReach(MINE_BLAST), effect: MINE_EFFECT_ID, force }, world, emit)
  emit({ kind: 'detonated', at, projectile: mine.kind, damage })
}
