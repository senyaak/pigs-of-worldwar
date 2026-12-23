// The battle's canvas alone, drawn from a point of the game's space at another, as a PNG
// among the test's own results: no panel, no pause menu, for whoever looks at it.

import { writeFileSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { test } from './app'

interface Spot {
  x: number
  y: number
  z: number
}

interface Looks {
  pow: { debug: { pixelsFrom(eye: Spot, at: Spot, spots: [number, number][]): unknown } }
}

export const picture = async (page: Page, eye: Spot, at: Spot, name: string): Promise<void> => {
  const url = await page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as Looks).pow
      debug.pixelsFrom(eye, at, [])
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      if (canvas === null) throw new Error('no battle canvas')
      return canvas.toDataURL('image/png')
    },
    { eye, at }
  )
  writeFileSync(test.info().outputPath(name), Buffer.from(url.split(',')[1], 'base64'))
}
