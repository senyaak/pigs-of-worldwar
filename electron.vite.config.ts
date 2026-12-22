import { resolve } from 'node:path'

import { defineConfig } from 'electron-vite'

// THREE entries in the main build, not one. `index` is the app's lifecycle;
// `brain` is the AI's own Node process (src/brain/), forked by it — a turn's
// plan floods the whole map and used to do it on the frame the renderer was
// about to draw; `worker` is the main process's own second thread
// (src/main/worker/), for a loader's work longer than a frame. electron-vite
// emits one file per input into `out/main/`, and `utilityProcess.fork` and
// `new Worker` want a path, so both land beside `index.js`.
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          brain: resolve(__dirname, 'src/brain/index.ts'),
          worker: resolve(__dirname, 'src/main/worker/index.ts')
        }
      }
    }
  },
  // …and two pages with a bridge each: the game, and the start-up launcher that
  // stands before it (src/main/launcher.ts).
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          launcher: resolve(__dirname, 'src/preload/launcher.ts')
        }
      }
    }
  },
  renderer: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          launcher: resolve(__dirname, 'src/renderer/launcher.html')
        }
      }
    }
  }
})
