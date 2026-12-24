// The MARK over a projectile, HUNG in the world: the "!" over a laid mine and the
// countdown over a burning fuse. Which projectile wears which, and what it reads,
// is the engine's (lib/game/projectileMark.ts); the letters are the dashboard's
// (contracts/overlay.ts, `MarkLetters`). This file is where it is drawn and how
// big — the dll's side, read in weapons/fire/mark-over-projectile.md § How big it
// is and what hides it:
//
// - **One size on screen.** The projected arm of `afDrawText` builds every glyph
//   from the pen in screen pixels and nothing in its loop reads the depth, so a
//   glyph is 24 pixels tall on the 480-line battle screen near or far, the "!" 4
//   wide and a digit 5 to 8 — and the sniper's zoom moves the anchor but does not
//   enlarge the glyph.
// - **Hung, not centred.** The pen starts 8 pixels above the anchor's projection
//   (the extra −8.0 at dll 0x1000DE2C) and runs right from it.
// - **The anchor moved half a glyph along world −x first.** The exe's centring
//   subtracts half the measured width from the anchor's WORLD x before the dll
//   projects it (`markShift`), so it moves the point, not the glyph.
// - **Hidden by what stands in front.** The text is a flat quad at its anchor's
//   depth, depth-tested against a z-buffer already holding the scene, so a wall
//   or a pig between the camera and the anchor covers it pixel by pixel; an
//   anchor behind the eye draws nothing (dll 0x1000DDF2).
//
// A screen-sized SPRITE at the anchor is all three at once: three.js keeps a
// sprite without size attenuation one size in the view and stands its quad at
// the depth of its centre, and a sprite behind the camera is clipped away.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { MARK_LIFT } from '../../../lib/game/projectileMark'
import type { ProjectileMark } from '../../../lib/game/projectileMark'
import type { Point } from '../../../lib/game/pose'
import type { MarkLetters } from '../contracts/overlay'
import { MARK_ORDER } from './addedOrder'

/** The lines of the battle screen the exe's sizes are in: 640×480
 * (`library/notes.md`), so a glyph of 24 is a twentieth of the view's height. */
export const MARK_SCREEN_LINES = 480

/** How far above the anchor's projection the glyph's top edge is, in those
 * lines: the extra −8.0 in the projected arm's y (dll 0x1000DE2C). */
export const MARK_PEN_RISE = 8

/** The library's alpha test, on for the text as for all (`library/notes.md` § Sprite TIM
 * transparency, 0x10006540): so round its glyphs a mark hides nothing. */
const ALPHA_CUT = 8 / 255

/**
 * A sprite's scale that draws `lines` of the 480-line screen, under a
 * projection whose y focal factor is `focal` (`projectionMatrix.elements[5]`).
 *
 * Without size attenuation three.js multiplies the scale by the depth before
 * projecting, so what lands on the screen is `scale × focal` of the two units
 * the view spans top to bottom — the same along x, the aspect cancelling. Read
 * off the camera drawing it, so a zoom that narrows the view does not grow the
 * glyph.
 */
export const markScale = (lines: number, focal: number): number =>
  (2 * lines) / (MARK_SCREEN_LINES * focal)

/**
 * Where the anchor sits in the sprite, as three's `center` (0..1 from the
 * bottom-left): on its LEFT edge, `MARK_PEN_RISE` lines below its top.
 */
export const markCentre = (height: number): { x: number; y: number } => ({
  x: 0,
  y: 1 - MARK_PEN_RISE / height
})

/**
 * How far the anchor moves along world −x, in world units, for a mark `width`
 * lines wide: half of it, divided whole and toward zero (0x43104B..0x43104E).
 *
 * Alignment 4, which the anchor setter picks (0x430E90), subtracts half the
 * measured width from `[+0x58]` (0x43103E..0x431054). In a 2D print that is a
 * screen offset, but the 3D setter has put the anchor's world x there
 * (0x431B5A), and that word becomes the record's 3D anchor (0x431115) — so the
 * width, in glyph pixels, is taken off a world coordinate
 * (weapons/fire/mark-over-projectile.md § Where the anchor is, before the dll
 * sees it). The measure is the glyphs' widths summed, with no tracking in a
 * mission (ui/font.ts): the width of the lettering `ui/hud/markLetters.ts`
 * paints. The exe's horizontal units are the remake's (lib/game/terrain.ts,
 * "everything horizontal … is unaffected"), and game x is the exe's x.
 */
export const markShift = (width: number): number => Math.trunc(width / 2)

/** One mark as it was last drawn: what it reads and its anchor, game space. */
export interface DrawnMark {
  text: string
  at: Point
}

export interface MarkArt {
  /** Show exactly these, once a frame. `where` is a mark's place as it is DRAWN
   * between two steps (three/tween.ts), so it hangs over the lob the picture
   * shows, from the centre its model is on (three/lobSeat.ts). */
  draw(marks: readonly ProjectileMark[], where: (mark: ProjectileMark) => Point): void
  /** Every mark on the scene, with its anchor — what a spec aims a paint check
   * at. */
  drawn(): DrawnMark[]
  /** Take every mark off the picture, or put it back, until the next `draw` —
   * a paint check's with and without over one frozen frame. */
  show(visible: boolean): void
  dispose(): void
}

interface Lettering {
  texture: THREE.CanvasTexture
  width: number
  height: number
}

export function createMarkArt(root: THREE.Object3D, letters: MarkLetters): MarkArt {
  /** One texture per text: there are a dozen of them in a battle at most. */
  const lettering = new Map<string, Lettering>()
  const pool: THREE.Sprite[] = []
  /** What each sprite of the pool wears, by the same index. */
  const wearing: Lettering[] = []
  const shown: DrawnMark[] = []

  const letteringOf = (text: string): Lettering | null => {
    const had = lettering.get(text)
    if (had) return had
    const canvas = letters(text)
    // The letters are still loading: nothing this frame, and asked again next.
    if (canvas === null) return null
    const texture = new THREE.CanvasTexture(canvas)
    // The glyph's own pixels, enlarged rather than smeared: the 480-line screen
    // is drawn on whatever the view is.
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
    texture.generateMipmaps = false
    texture.colorSpace = THREE.SRGBColorSpace
    const made = { texture, width: canvas.width, height: canvas.height }
    lettering.set(text, made)
    return made
  }

  const spriteAt = (i: number): THREE.Sprite => {
    const had = pool[i]
    if (had) return had
    const material = new THREE.SpriteMaterial({
      sizeAttenuation: false,
      transparent: true,
      depthTest: true,
      alphaTest: ALPHA_CUT,
      // Blended over what is behind it, and tested against it. The depth it writes
      // hides the near squares that stand behind it (§ What is drawn after it).
      depthWrite: true,
      fog: false,
      // White is the texel times 0xFF (0x45E2A8), not a tone-mapped white.
      toneMapped: false
    })
    const sprite = new THREE.Sprite(material)
    // After everything but the effects' squares near the eye: every text record goes in
    // sort bucket 1, whatever its depth, and the flush walks far to near (dll
    // 0x10008F5F..0x10008F87, 0x10003BEF; the same note § The order), so no snow in front
    // of a mark dims it. The depth test still hides it.
    sprite.renderOrder = MARK_ORDER
    // Its size is the camera's to say (`markScale`), and the camera drawing it
    // is not always the battle's own — a spec's lens is another. Set here, just
    // before its matrices are taken for this draw.
    sprite.onBeforeRender = (_renderer, _scene, camera) => {
      const art = wearing[i]
      const focal = camera.projectionMatrix.elements[5]
      sprite.scale.set(markScale(art.width, focal), markScale(art.height, focal), 1)
      sprite.updateMatrixWorld()
    }
    root.add(sprite)
    pool[i] = sprite
    return sprite
  }

  const shrink = (to: number): void => {
    for (let i = to; i < pool.length; i++) {
      root.remove(pool[i])
      pool[i].material.dispose()
    }
    pool.length = Math.min(pool.length, to)
    wearing.length = Math.min(wearing.length, to)
  }

  return {
    draw(marks, where) {
      shown.length = 0
      let used = 0
      for (const mark of marks) {
        const art = letteringOf(mark.text)
        if (art === null) continue
        wearing[used] = art
        const sprite = spriteAt(used++)
        if (sprite.material.map !== art.texture) {
          sprite.material.map = art.texture
          sprite.material.needsUpdate = true
        }
        const centre = markCentre(art.height)
        sprite.center.set(centre.x, centre.y)
        // The point MARK_LIFT above the projectile's centre (up is a smaller y),
        // moved half the glyph's width along −x (`markShift`).
        const under = where(mark)
        const at = { x: under.x - markShift(art.width), y: under.y - mark.up - MARK_LIFT, z: under.z }
        sprite.position.set(at.x, at.y, at.z)
        sprite.visible = true
        shown.push({ text: mark.text, at })
      }
      shrink(used)
    },
    drawn: () => shown.map((one) => ({ text: one.text, at: { ...one.at } })),
    show(visible) {
      for (const sprite of pool) sprite.visible = visible
    },
    dispose() {
      shrink(0)
      for (const { texture } of lettering.values()) texture.dispose()
      lettering.clear()
    }
  }
}
