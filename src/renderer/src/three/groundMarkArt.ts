// THE MARKS ON THE GROUND, drawn: a group a mark, laid once where the engine put
// it and faded as its clock runs (lib/game/groundMarks.ts). Which image, how it is
// turned and where its pieces lie are all on the mark; the meshes and their
// material are the shadow's (three/groundPieces.ts).
//
// Each piece is a mesh of its own, standing at its first corner: the exe hands the
// library one piece at a time and the library sorts what it is handed by the first
// corner's depth (`effects/blast-scorch.md` § The draw). A scorch is up to 3584
// across, so sorted whole by its middle it would lie over smoke that stands
// between its near half and the eye.
//
// Marks have no cap, so the pieces out of the picture are left out of the frame.
//
// The library moves the image 1/512 inward on every edge of a piece — half a
// texel of its 256-wide page, 0x100040FD..0x100041DB — so that a piece's edge
// never takes in what lies beside the image (`effects/hoof-print.md` § The draw
// and the end).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { GroundMark, GroundMarkShot } from '../../../lib/game/groundMarks'
import type { SquarePiece } from '../../../lib/game/groundSquare'
import type { TimImage } from '../api'
import { groundMaterial, groundMesh, groundTexture, layPieces } from './groundPieces'

/** The images the marks wear, by name (lib/game/explTims.ts). */
export type GroundMarkImages = ReadonlyMap<GroundMark['image'], TimImage>

/** One drawn mark, as a spec reads it back: which it is, its image, the centre
 * of its square on the ground (game space), its side and its alpha, 0..1. */
export interface DrawnGroundMark {
  id: GroundMarkShot['id']
  image: GroundMark['image']
  x: number
  y: number
  z: number
  side: number
  opacity: number
}

export interface GroundMarkArt {
  /** Draw exactly these and nothing else. Once a frame. */
  draw(marks: readonly GroundMarkShot[]): void
  /** The marks on the scene now — the scene's own word, read off its meshes. */
  drawn(): DrawnGroundMark[]
  /** Take every mark off the picture, or put them back; it stays until put
   * back — a paint check's with and without over one frozen frame. */
  show(visible: boolean): void
  dispose(): void
}

/** The piece with its image moved `du`, `dv` inward along each edge. */
const inset = (piece: SquarePiece, du: number, dv: number): SquarePiece => {
  const midU = (piece[0].u + piece[2].u) / 2
  const midV = (piece[0].v + piece[2].v) / 2
  const [a, b, c, d] = piece.map((corner) => ({
    ...corner,
    u: corner.u + Math.sign(midU - corner.u) * du,
    v: corner.v + Math.sign(midV - corner.v) * dv
  }))
  return [a, b, c, d]
}

/** A mark whose image is not in `images` is not drawn: a battle that failed to
 * load one plays without what wears it. */
export function createGroundMarkArt(root: THREE.Object3D, images: GroundMarkImages): GroundMarkArt {
  const maps = new Map([...images].map(([name, art]) => [name, { map: groundTexture(art), art }]))
  const down = new Map<GroundMarkShot['id'], { mark: GroundMarkShot; group: THREE.Group; pieces: THREE.Mesh[]; material: THREE.MeshBasicMaterial }>()
  let shown = true

  const lay = (mark: GroundMarkShot): void => {
    const worn = maps.get(mark.image)
    if (worn === undefined) return
    const { map, art } = worn
    const material = groundMaterial(map, mark.alpha / 255)
    const group = new THREE.Group()
    group.position.set(mark.laid.x, mark.ground, mark.laid.z)
    const pieces = mark.laid.pieces.map((piece) => {
      const mesh = groundMesh(material, 1)
      const [first] = piece
      layPieces(mesh, [inset(piece, 0.5 / art.width, 0.5 / art.height)], first)
      mesh.position.sub(group.position)
      group.add(mesh)
      return mesh
    })
    group.visible = shown
    root.add(group)
    down.set(mark.id, { mark, group, pieces, material })
  }

  const lift = (id: GroundMarkShot['id']): void => {
    const one = down.get(id)
    if (one === undefined) return
    root.remove(one.group)
    for (const piece of one.pieces) piece.geometry.dispose()
    one.material.dispose()
    down.delete(id)
  }

  return {
    draw(marks) {
      const now = new Set(marks.map((mark) => mark.id))
      for (const id of [...down.keys()]) if (!now.has(id)) lift(id)
      for (const mark of marks) {
        const one = down.get(mark.id)
        if (one === undefined) lay(mark)
        else one.material.opacity = mark.alpha / 255
      }
    },
    drawn: () =>
      [...down.values()]
        .filter(({ group }) => group.visible)
        .map(({ mark, group, material }) => ({
          id: mark.id,
          image: mark.image,
          x: group.position.x,
          y: group.position.y,
          z: group.position.z,
          side: 2 * mark.laid.r,
          opacity: material.opacity
        })),
    show(visible) {
      shown = visible
      for (const { group } of down.values()) group.visible = visible
    },
    dispose() {
      for (const id of [...down.keys()]) lift(id)
      for (const { map } of maps.values()) map.dispose()
      maps.clear()
    }
  }
}
