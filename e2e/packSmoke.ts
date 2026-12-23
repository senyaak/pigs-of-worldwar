// The jetpack's smoke as the scene last drew it: the exhaust 0x21 and 0x22 and the puff 6
// of the let-go (three/packSmokeArt.ts, `pow.debug.packSmoke`), read by the specs of the
// jetpack on screen.

import type { Page } from '@playwright/test'

import { ExhaustId } from '../src/lib/game/packSmoke'

export interface SmokeMote {
  effect: number
  x: number
  y: number
  z: number
  age: number
  width: number
}

/** What a spec does to it in the page, beside its own reads. */
export interface PackSmokeDebug {
  packSmoke(): SmokeMote[]
  paintPackSmoke(live: boolean): void
}

/** A sphere round where the particles stand, world space, and how many there are. */
export interface Cloud {
  x: number
  y: number
  z: number
  radius: number
  count: number
}

export const packSmoke = (page: Page): Promise<SmokeMote[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: PackSmokeDebug } }).pow.debug.packSmoke())

/** Those of `effects` in one cloud, or null with none up. */
export function cloudOf(motes: readonly SmokeMote[], effects: readonly number[]): Cloud | null {
  const of = motes.filter((one) => effects.includes(one.effect))
  if (of.length === 0) return null
  const middle = (axis: 'x' | 'y' | 'z'): { at: number; reach: number } => {
    const values = of.map((one) => one[axis])
    const [least, most] = [Math.min(...values), Math.max(...values)]
    return { at: (least + most) / 2, reach: (most - least) / 2 }
  }
  const [x, y, z] = [middle('x'), middle('y'), middle('z')]
  return { x: x.at, y: y.at, z: z.at, radius: Math.hypot(x.reach, y.reach, z.reach), count: of.length }
}

/** The exhaust alone, its jet and its smoke. */
export const exhaustOf = async (page: Page): Promise<Cloud | null> =>
  cloudOf(await packSmoke(page), [ExhaustId.Jet, ExhaustId.Smoke])
