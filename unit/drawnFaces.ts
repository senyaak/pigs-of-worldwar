// Which triangles of a mesh three.js draws, seen from a point: its own culling
// rule, worked on the mesh as the scene holds it. Shared by unit/modelSides.spec.ts,
// unit/groundFromAbove.spec.ts and e2e/000/model-sides.spec.ts.
//
// three.js's rule, not this project's: a material's `side` is FrontSide,
// BackSide or DoubleSide; WebGLRenderer culls the back with the front face
// counter-clockwise on the screen, and turns that to clockwise for an object
// whose world matrix has a negative determinant (a mirror). So, for a
// perspective eye, a triangle is front-facing when the normal of its corners in
// the order stored, worked in the world, points toward the eye.

import * as THREE from 'three'

/** One stored triangle: its first corner (three per triangle) and the draw
 * group, so the material, it belongs to. */
export interface Triangle {
  corner: number
  group: number
}

/** Every triangle of a mesh's geometry, with its group. */
export function trianglesOf(mesh: THREE.Mesh): Triangle[] {
  const out: Triangle[] = []
  mesh.geometry.groups.forEach((group, index) => {
    for (let corner = group.start; corner < group.start + group.count; corner += 3) {
      out.push({ corner, group: index })
    }
  })
  return out
}

/** The material of a draw group, as three picks it: by the group's index. */
const materialOf = (mesh: THREE.Mesh, group: number): THREE.Material => {
  const materials = mesh.material
  if (!Array.isArray(materials)) return materials
  const index = mesh.geometry.groups[group].materialIndex
  if (index === undefined) throw new Error(`group ${group} has no material index`)
  return materials[index]
}

/** Whether three draws that triangle of the mesh, seen from `eye` in the world.
 * The mesh's world matrix must be up to date. */
export function drawnFrom(mesh: THREE.Mesh, triangle: Triangle, eye: THREE.Vector3): boolean {
  const side = materialOf(mesh, triangle.group).side
  if (side === THREE.DoubleSide) return true
  const position = mesh.geometry.getAttribute('position')
  const corners = [0, 1, 2].map((k) =>
    new THREE.Vector3().fromBufferAttribute(position, triangle.corner + k).applyMatrix4(mesh.matrixWorld)
  )
  const normal = new THREE.Vector3()
    .subVectors(corners[1], corners[0])
    .cross(new THREE.Vector3().subVectors(corners[2], corners[0]))
  // A mirror turns the screen winding; three turns its front face with it.
  if (mesh.matrixWorld.determinant() < 0) normal.negate()
  const front = normal.dot(new THREE.Vector3().subVectors(eye, corners[0])) > 0
  return side === THREE.FrontSide ? front : !front
}
