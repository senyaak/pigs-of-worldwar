// PHASE 002 (battle) — THE BATTLE'S LAST PICTURE, which the load screen after it
// lies over (#1346): the 3D view with the dashboard on it, read off the canvases.

import { expect, test } from '../app'
import { openBattle } from '../load'

test('#1346 R1: the load screen after a battle lies over its last picture, the view and the dashboard on it', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'CAMP')
  // In one task, so that no frame is drawn between the battle's last picture
  // and its being put away.
  const seen = await page.evaluate(() => {
    const view = document.querySelector('#battle-canvas canvas:not(#battle-hud)')
    const dashboard = document.getElementById('battle-hud')
    const leave = document.getElementById('battle-leave')
    if (!(view instanceof HTMLCanvasElement) || !(dashboard instanceof HTMLCanvasElement) || !leave) {
      throw new Error('no battle is up')
    }
    const read = (canvas: HTMLCanvasElement): Uint8ClampedArray => {
      const flat = document.createElement('canvas')
      flat.width = canvas.width
      flat.height = canvas.height
      const context = flat.getContext('2d')
      if (!context) throw new Error('no 2d context to read a canvas in')
      context.drawImage(canvas, 0, 0)
      return context.getImageData(0, 0, flat.width, flat.height).data
    }
    const bare = read(view)
    const brass = read(dashboard)
    leave.dispatchEvent(new Event('click'))
    const copy = window.pow?.battle?.lastScreen()
    if (!copy) throw new Error('the battle left no last picture')
    const last = read(copy)

    const sizes = [view, dashboard, copy].map(({ width, height }) => `${width}x${height}`)
    const shows = (from: Uint8ClampedArray, at: number): boolean =>
      [0, 1, 2].every((channel) => Math.abs(last[at + channel] - from[at + channel]) <= 1)
    const colours = new Set<number>()
    const counts = { clear: 0, clearAsView: 0, solid: 0, solidAsDashboard: 0 }
    for (let at = 0; at < last.length; at += 4) {
      const alpha = brass[at + 3]
      if (alpha === 0) {
        counts.clear++
        if (shows(bare, at)) counts.clearAsView++
        colours.add((last[at] << 16) | (last[at + 1] << 8) | last[at + 2])
      } else if (alpha === 255) {
        counts.solid++
        if (shows(brass, at)) counts.solidAsDashboard++
      }
    }
    return { sizes, pixels: last.length / 4, colours: colours.size, ...counts }
  })
  expect(new Set(seen.sizes).size, `one size: ${seen.sizes.join(', ')}`).toBe(1)
  // exe: pigmap/load-screen.md § The two branches, 0x480327..0x480385 — the
  // screen as it stands is copied off: the view wherever the dashboard leaves
  // it clear, most of the screen…
  expect(seen.clear).toBeGreaterThan(seen.pixels / 2)
  expect(seen.clearAsView).toBe(seen.clear)
  // …which is a picture and no flat ground…
  expect(seen.colours).toBeGreaterThan(500)
  // …and the dashboard over it.
  expect(seen.solid).toBeGreaterThan(1000)
  expect(seen.solidAsDashboard).toBe(seen.solid)
})
