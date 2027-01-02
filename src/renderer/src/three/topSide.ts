// WHICH SIDE OF THE GROUND IS DRAWN: its top, and that of whatever lies on it or
// under it — the shadows, the marks, a mine's tile, the water grid.
//
// The library drops every triangle whose corners turn counter-clockwise on the
// screen, one culling state for all it draws (`library/ground-from-below.md`,
// _d3d.dll 0x10006404), and it hands all of these over clockwise as seen from
// above. So an eye that gets under one of them does not see it, and the sky and
// what stands there show in its place.
//
// The meshes here keep the exe's own corner order, and the battle's root is a
// rotation, which turns no triangle over. three.js takes the counter-clockwise
// side for the front, so the side the exe draws is its BACK, as it is a ring's
// (three/ringMesh.ts). A model's is the front: its reader stores every face's
// corners the other way round (three/modelMesh.ts).

import * as THREE from 'three'

export const TOP_SIDE = THREE.BackSide
