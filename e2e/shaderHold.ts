// THE SHADERS' COMPILING HELD, at the driver's door: while it is, the page is
// told that no program is compiled yet, so a battle's load stands in its wait
// for them (src/renderer/src/three/shaders.ts) for as long as a spec needs to
// look at it. The app has no part in it: only what WebGL answers is changed.

import type { Page } from '@playwright/test'

/** `COMPLETION_STATUS_KHR`, of `KHR_parallel_shader_compile`. */
const COMPLETION_STATUS = 0x91b1

interface Hold {
  /** How often the page asked whether a program is compiled. */
  asked: number
  /** How many draw calls the battle's own canvas had. The other screens have
   * renderers of theirs, and the team screen's draws its pig on behind the
   * loading page once that screen has been opened. */
  draws: number
  letGo(): void
}

declare global {
  interface Window {
    shaderHold?: Hold
  }
}

/** Hold the compiling from here on, until `letShadersGo`. */
export const holdShaders = (page: Page): Promise<void> =>
  page.evaluate((status) => {
    if (window.shaderHold !== undefined) throw new Error('the shaders are held already')
    const gl = WebGL2RenderingContext.prototype
    const { getProgramParameter, drawElements, drawArrays } = gl
    const battles = (drawn: WebGL2RenderingContext): boolean =>
      drawn.canvas instanceof HTMLCanvasElement && drawn.canvas.closest('#battle-canvas') !== null
    const hold: Hold = {
      asked: 0,
      draws: 0,
      letGo() {
        Object.assign(gl, { getProgramParameter, drawElements, drawArrays })
        delete window.shaderHold
      }
    }
    gl.getProgramParameter = function (program, name) {
      if (name !== status) return getProgramParameter.call(this, program, name)
      hold.asked += 1
      return false
    }
    gl.drawElements = function (...call) {
      if (battles(this)) hold.draws += 1
      drawElements.apply(this, call)
    }
    gl.drawArrays = function (...call) {
      if (battles(this)) hold.draws += 1
      drawArrays.apply(this, call)
    }
    window.shaderHold = hold
  }, COMPLETION_STATUS)

/** Let the driver answer for itself again. Nothing to do when nothing is held. */
export const letShadersGo = (page: Page): Promise<void> => page.evaluate(() => window.shaderHold?.letGo())

/** Resolves once a load waits for its shaders, two looks in. */
export const shadersAwaited = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => {
    if (window.shaderHold === undefined) throw new Error('the shaders are not held')
    return window.shaderHold.asked > 1
  })
}

/** What the battle's canvas is drawn over the next `frames` frames of the page. */
export const drawsOver = (page: Page, frames: number): Promise<number> =>
  page.evaluate(async (count) => {
    const hold = window.shaderHold
    if (hold === undefined) throw new Error('the shaders are not held')
    const before = hold.draws
    for (let frame = 0; frame < count; frame++) await new Promise((done) => requestAnimationFrame(done))
    return hold.draws - before
  }, frames)
