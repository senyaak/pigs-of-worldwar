// WHICH PROPS HAVE FACES IN ONE PLANE, lying over each other and turned the
// same way: the pairs whose winner is the order they are drawn in
// (three/sortList.ts).
//
// A bridge's sections, a windmill's two sails, a house's wall and its roof
// (docs/facts/prop-order.md). Few enough to be found once, when the map is
// built: a triangle is compared only with those of a prop whose box it reaches.

import * as THREE from 'three'

/** Closer than this, in world units, two planes are one: the rest is the
 * rounding of the two models' own turns. */
const ONE_PLANE = 0.1
/** …and turned the same way, as the product of the two unit normals. */
const SAME_WAY = 0.99999
/** Less than this in common, in square units, is two faces meeting at an edge. */
const LEAST_AREA = 1

/** One triangle: its corners, and its plane as `normal · p = off`. */
interface Face {
  corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3]
  normal: THREE.Vector3
  off: number
}

/** A mesh's drawn faces, in the space its own position is in: those of its
 * groups, a building set's corner stones being in none (lib/game/buildingSets.ts). */
function facesOf(mesh: THREE.Mesh): Face[] {
  mesh.updateMatrix()
  const position = mesh.geometry.getAttribute('position')
  const corner = (index: number): THREE.Vector3 =>
    new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrix)
  const faces: Face[] = []
  for (const group of mesh.geometry.groups) {
    for (let start = group.start; start < group.start + group.count; start += 3) {
      const corners = [corner(start), corner(start + 1), corner(start + 2)] as const
      const normal = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0]))
      if (normal.lengthSq() === 0) continue
      normal.normalize()
      faces.push({ corners, normal, off: normal.dot(corners[0]) })
    }
  }
  return faces
}

const inOnePlane = (a: Face, b: Face): boolean =>
  a.normal.dot(b.normal) > SAME_WAY &&
  b.corners.every((corner) => Math.abs(a.normal.dot(corner) - a.off) < ONE_PLANE)

/** The area two faces of one plane have in common: `b` cut by each side of `a`. */
function sharedArea(a: Face, b: Face): number {
  let shape: THREE.Vector3[] = [...b.corners]
  for (let side = 0; side < 3; side++) {
    const from = a.corners[side]
    const inward = a.normal.clone().cross(a.corners[(side + 1) % 3].clone().sub(from))
    const cut: THREE.Vector3[] = []
    shape.forEach((here, i) => {
      const next = shape[(i + 1) % shape.length]
      const hereIn = inward.dot(here) - inward.dot(from)
      const nextIn = inward.dot(next) - inward.dot(from)
      if (hereIn >= 0) cut.push(here)
      if (hereIn * nextIn < 0) cut.push(here.clone().lerp(next, hereIn / (hereIn - nextIn)))
    })
    shape = cut
  }
  let twice = 0
  for (let i = 2; i < shape.length; i++) {
    twice += shape[i - 1].clone().sub(shape[0]).cross(shape[i].clone().sub(shape[0])).dot(a.normal)
  }
  return twice / 2
}

/** Every two of these meshes, by index, with overlapping faces in one plane. */
export function sharingAPlane(meshes: readonly THREE.Mesh[]): [number, number][] {
  const faces = meshes.map(facesOf)
  const boxes = faces.map((own) => {
    const box = new THREE.Box3()
    for (const { corners } of own) for (const corner of corners) box.expandByPoint(corner)
    return box.expandByScalar(ONE_PLANE)
  })
  const reaching = (own: readonly Face[], box: THREE.Box3): Face[] =>
    own.filter(({ corners }) => new THREE.Box3().setFromPoints([...corners]).intersectsBox(box))
  const pairs: [number, number][] = []
  for (let one = 0; one < meshes.length; one++) {
    for (let other = one + 1; other < meshes.length; other++) {
      if (!boxes[one].intersectsBox(boxes[other])) continue
      const theirs = reaching(faces[other], boxes[one])
      if (theirs.length === 0) continue
      const meets = reaching(faces[one], boxes[other]).some((a) =>
        theirs.some((b) => inOnePlane(a, b) && sharedArea(a, b) >= LEAST_AREA)
      )
      if (meets) pairs.push([one, other])
    }
  }
  return pairs
}
