// A SCENE'S SHADERS, READY BEFORE ITS FIRST PICTURE. three.js asks for a
// program and waits for it at the first draw that wears it, and the whole
// thread stands still with it. Here they are all asked for at once, compiled
// beside this thread, and waited for a look at a time (docs/facts/
// loading-page.md § What a load costs).
//
// three's own `compileAsync` is not used, for two of its ends: it never settles
// when a material it waits for is disposed of on the way (a battle put away
// while it opens), and it says nothing of a program that did not compile.

import type * as THREE from 'three'

/** How often the programs are looked at, in milliseconds: three's own pace. */
const LOOK_MS = 10

/** Let the thread go, for `delay` milliseconds or for one task. The machine's
 * time and not the page's timers: a spec may hold those
 * (e2e/heldClockPage.ts), and the driver compiles on. */
const letGo = (delay = 0): Promise<void> => scheduler.postTask(() => {}, { delay })

/**
 * Compile every program `scene` is drawn with through `camera` and resolve with
 * all of them ready to use. Rejects when one of them does not compile, or the
 * context is lost. Nothing may draw the scene meanwhile: a draw waits for its
 * program (`SceneHost.ready`).
 *
 * What is waited for is the renderer's own list of programs, read again on
 * every look, so a program whose last material is gone is not waited for.
 */
export async function readyShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  const gl = renderer.getContext()
  const programs = (): { shader: string; program: WebGLProgram; use: () => void }[] =>
    (renderer.info.programs ?? []).map((one) => ({
      // The key begins with which of three's shaders it is: `sprite`, `physical`.
      shader: one.cacheKey.split(',')[0],
      // three's types leave the WebGL object behind its own class unnamed.
      program: one.program as WebGLProgram,
      use: () => void one.getUniforms()
    }))

  await letGo()
  renderer.compile(scene, camera)

  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  if (parallel !== null) {
    // A lost context never says yes: it is told apart below.
    while (!gl.isContextLost() && !programs().every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === true)) {
      await letGo(LOOK_MS)
    }
  }

  // The first use of each: where its uniforms are, which three asks of the
  // driver one by one.
  const used = new Set<WebGLProgram>()
  for (;;) {
    if (gl.isContextLost()) throw new Error('the WebGL context was lost')
    const next = programs().find(({ program }) => !used.has(program))
    if (next === undefined) return
    if (gl.getProgramParameter(next.program, gl.LINK_STATUS) !== true) {
      throw new Error(`the ${next.shader} shader did not compile: ${(gl.getProgramInfoLog(next.program) ?? '').trim()}`)
    }
    used.add(next.program)
    next.use()
    await letGo()
  }
}
