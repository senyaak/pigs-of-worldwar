// PHASE 000 — WHERE A ROUND IS BORN ON A POSED PIG (#1918): beside the hand, by the
// gun and the aim, whatever the legs' clip is doing under it.
//
// `[exe]` `weapons/fire/muzzle-in-box.md` (the disasm repo), its first table, whose
// script runs the library's own pose over the shipped clips. Headless, the real
// skeleton and the real clips: no window.

import path from 'node:path'

import { expect, test } from '@playwright/test'

import { loadClips, loadModel } from '../../src/main/assets'
import { aimPhase } from '../../src/lib/game/aim'
import { createAnim } from '../../src/lib/game/anim'
import { bodyExtent } from '../../src/lib/game/body'
import { createBonePose } from '../../src/lib/game/bonePose'
import { birthOffset } from '../../src/lib/game/bullets'
import { rootAt } from '../../src/lib/game/clipPose'
import { CLIP_FPS } from '../../src/lib/game/clips'
import type { Pig } from '../../src/lib/game/game'
import { ANIM } from '../../src/lib/game/locomotion'
import { HAND_BONE } from '../../src/lib/game/pose'
import { weaponOf } from '../../src/lib/game/weapons'
import { benchInstalled } from '../bench'
import { GAME_DIR } from '../launch'

test.skip(!benchInstalled(), `no game at ${GAME_DIR}`)

const AIMS = [512, 256, 0, -256, -512] as const

/** Forward, up and to the side from the middle of the body, 160 over the feet, by aim.
 * The note's last column, −1023, is left out: the exe poses the aim's whole frame 63
 * there and ours all but 64, a few units on. */
type Spot = readonly [number, number, number]
const HANDS: { skills: readonly number[]; spots: readonly Spot[] }[] = [
  { skills: [6], spots: [[103, 113, -18], [135, 82, -19], [154, 42, -19], [157, -3, -19], [142, -45, -19]] },
  { skills: [7, 8, 17, 18], spots: [[17, 54, 41], [35, 50, 41], [58, 46, 41], [67, 33, 41], [77, 18, 41]] },
  { skills: [9], spots: [[-3, 4, 49], [1, 1, 48], [7, -4, 48], [35, -15, 48], [62, -27, 48]] },
  { skills: [10], spots: [[4, -4, 60], [5, -9, 59], [7, -14, 59], [31, -24, 59], [55, -34, 59]] },
  { skills: [11], spots: [[21, 50, 25], [38, 45, 25], [58, 40, 25], [64, 28, 25], [73, 13, 25]] },
  { skills: [12, 13], spots: [[22, 49, 41], [38, 43, 41], [58, 38, 41], [64, 26, 41], [72, 12, 41]] },
  { skills: [14], spots: [[-9, 10, 60], [-2, 9, 59], [7, 5, 59], [39, -6, 59], [68, -21, 59]] },
  { skills: [15, 29, 30, 31, 32, 34], spots: [[-45, 103, 61], [2, 107, 61], [44, 101, 61], [83, 69, 60], [108, 34, 60]] }
]

/** DIFFERS: every pig's body stands this much too high over its feet, as in
 * `rifle-eye.spec.ts`. #1553 owns it, and with it this goes. */
const BODY_TOO_HIGH = 13
/** The table's whole numbers, cut toward zero, and the script's own way to the side. */
const NEAR = 2

/** The legs' clips at the frames where their hips are turned the most one way and the
 * other: 27 stands and breathes, 0 and 1 run (the hurt pig's the second). */
const LEGS = [
  { clip: ANIM.IDLE, frames: [0, 9, 18, 27] },
  { clip: 0, frames: [0, 4, 8, 12] },
  { clip: 1, frames: [0, 6, 12, 18] }
]

test('R3: every gun’s round is born where the exe’s is, a breath or a step in the legs or not', async () => {
  const chars = path.join(GAME_DIR, 'Chars')
  const clips = await loadClips(chars)
  const { skeleton, model } = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const { footOffset } = bodyExtent(model.positions)
  const pig = { position: { x: 0, y: 0, z: 0 }, heading: 0, body: { footOffset } } as unknown as Pig

  for (const { skills, spots } of HANDS) {
    for (const skill of skills) {
      const row = birthOffset(skill)
      if (row === null) throw new Error(`no row for skill ${skill}`)
      for (const { clip, frames } of LEGS) {
        for (const frame of frames) {
          const root = rootAt(clips[clip], frame / CLIP_FPS)
          AIMS.forEach((aim, k) => {
            const anim = createAnim(clips)
            anim.setClip(pig, clip)
            anim.update(frame / CLIP_FPS)
            // exe: 0x46A8FC..0x46A91E — the aim's clip, its cursor by the aim.
            anim.overlay(pig, weaponOf(skill).aimClip, aimPhase(aim))
            const born = createBonePose({ skeleton, clips, anim }).boneToWorld(pig, HAND_BONE, row)
            if (born === null) throw new Error('nothing posed')
            // At heading 0 a pig faces +z. Of the legs' clip only the root's own move is
            // in it, halved (_d3d.dll 0x10011B05..0x10011B5F).
            const got = [born.z - root.x / 2, -born.y + root.y / 2 - 160 - BODY_TOO_HIGH, -born.x]
            spots[k].forEach((want, axis) =>
              expect(Math.abs(got[axis] - want), `skill ${skill}, aim ${aim}, clip ${clip}, frame ${frame}: ${got}`).toBeLessThanOrEqual(NEAR)
            )
          })
        }
      }
    }
  }
})
