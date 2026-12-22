// THE PAGE'S HALF OF THE HELD CLOCK (e2e/heldClock.ts, docs/testing.md § The
// held clock): one function, handed whole to `page.evaluate`, so everything it
// uses is inside it.
//
// The app reads the time where every page does — `performance.now`, `Date`,
// `requestAnimationFrame` and the timers, looked up on the window at each call
// — so putting others there is enough to hold it, and the app has no part in
// it.

/** What a page whose clock was held once carries, as `window.heldClock`. */
export interface HeldClock {
  held(): boolean
  /** Stop the time, on a frame drawn at that time. */
  hold(): Promise<void>
  /** Run `ms` of it, a frame at a time, and end on a frame drawn at the end. */
  advance(ms: number): Promise<void>
  /** The next frame: stepped while the clock is held, waited for otherwise. */
  frame(): Promise<void>
  /** Run `ms` of it and `look` once every `every` ms, with the frame then drawn
   * on the screen: as many looks on every run. `every` is one frame unless said. */
  watch(ms: number, look: () => void, every?: number): Promise<void>
  /** Run it until `reached`, asked now and once every `every` ms, says so. Past
   * `within` ms of it the wait fails, with `what` for its reason. */
  until(what: string, reached: () => boolean, within: number, every?: number): Promise<void>
  /** Let the time run on from where it stands. */
  letGo(): void
}

declare global {
  interface Window {
    heldClock?: HeldClock
  }
}

/** Put `window.heldClock` on the page. Nothing else changes until its first
 * `hold`. `frameMs` is the length of a stepped frame. */
export function installHeldClock(frameMs: number): void {
  if (window.heldClock) return

  /** Added to every step, so that a count of whole steps never ends a rounding
   * error short: a ten-thousandth of a millisecond. */
  const OVER = 1e-4

  interface Timer {
    /** When it is due, on the app's time. */
    at: number
    /** An interval's period; null for a timeout. */
    every: number | null
    run: () => void
    /** The machine's own timer behind it, while the clock runs. */
    machine: number | undefined
  }
  interface Frame {
    run: FrameRequestCallback
    machine: number | undefined
  }

  const performanceNow = performance.now.bind(performance)
  const requestFrame = window.requestAnimationFrame.bind(window)
  const cancelFrame = window.cancelAnimationFrame.bind(window)
  const startTimeout = window.setTimeout.bind(window)
  const stopTimeout = window.clearTimeout.bind(window)
  const MachineDate = Date
  const epoch = MachineDate.now() - performanceNow()

  /** The time the clock is held at, or null while it runs. */
  let at: number | null = null
  /** How far the app's time is ahead of the machine's while it runs: what the
   * holds so far have added or lost. */
  let ahead = 0
  let replaced = false
  let stepping = false
  const timers = new Map<number, Timer>()
  const frames = new Map<number, Frame>()
  // Far above the browser's own, so one is never taken for the other.
  let nextId = 1e9

  const now = (): number => (at === null ? performanceNow() + ahead : at)

  /** One callback of the app's. An error in it is the page's to report, as an
   * error in the browser's own callback is (e2e/reports.ts). */
  const call = (work: () => void): void => {
    try {
      work()
    } catch (error) {
      reportError(error)
    }
  }

  const fire = (id: number, timer: Timer): void => {
    if (timer.every === null) timers.delete(id)
    else {
      timer.at = now() + timer.every
      if (at === null) startTimer(id, timer)
    }
    call(timer.run)
  }
  const startTimer = (id: number, timer: Timer): void => {
    timer.machine = startTimeout(() => fire(id, timer), timer.at - now())
  }
  const startFrame = (id: number, frame: Frame): void => {
    frame.machine = requestFrame((time) => {
      frames.delete(id)
      frame.run(time + ahead)
    })
  }

  const addTimer = (handler: TimerHandler, delay: number, repeats: boolean, args: unknown[]): number => {
    if (typeof handler !== 'function') throw new Error('the held clock runs functions, not strings')
    const id = nextId++
    // The browser's own floor for a timer inside a timer is higher; what
    // matters here is that a step always gets past one.
    const wait = Math.max(1, delay)
    const timer: Timer = { at: now() + wait, every: repeats ? wait : null, run: () => handler(...args), machine: undefined }
    timers.set(id, timer)
    if (at === null) startTimer(id, timer)
    return id
  }
  /** A timer set before the first hold is still the browser's. */
  const clearTimer = (id?: number): void => {
    const timer = id === undefined ? undefined : timers.get(id)
    if (id === undefined || timer === undefined) return stopTimeout(id)
    stopTimeout(timer.machine)
    timers.delete(id)
  }

  /** The app's way to the time from the first hold on, held or let go. */
  const replace = (): void => {
    if (replaced) return
    replaced = true
    performance.now = now
    const wall = (): number => Math.floor(epoch + now())
    Object.assign(window, {
      Date: new Proxy(MachineDate, {
        construct: (target, args, made) => Reflect.construct(target, args.length === 0 ? [wall()] : args, made),
        get: (target, key, receiver) => (key === 'now' ? wall : Reflect.get(target, key, receiver))
      }),
      setTimeout: (handler: TimerHandler, delay = 0, ...args: unknown[]) => addTimer(handler, delay, false, args),
      setInterval: (handler: TimerHandler, delay = 0, ...args: unknown[]) => addTimer(handler, delay, true, args),
      clearTimeout: clearTimer,
      clearInterval: clearTimer,
      requestAnimationFrame: (run: FrameRequestCallback): number => {
        const id = nextId++
        const frame: Frame = { run, machine: undefined }
        frames.set(id, frame)
        if (at === null) startFrame(id, frame)
        return id
      },
      cancelAnimationFrame: (id: number): void => {
        const frame = frames.get(id)
        if (frame === undefined) return cancelFrame(id)
        if (frame.machine !== undefined) cancelFrame(frame.machine)
        frames.delete(id)
      }
    })
  }

  /** Let the promises the last callback settled go on, and what other
   * processes have sent come in. */
  const breathe = (): Promise<void> =>
    new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => {
        port1.close()
        resolve()
      }
      port2.postMessage(null)
    })

  const nextDue = (to: number): [number, Timer] | null => {
    let first: [number, Timer] | null = null
    for (const one of timers) if (one[1].at <= to && (first === null || one[1].at < first[1].at)) first = one
    return first
  }

  const stillHeld = (): number => {
    if (at === null) throw new Error('the clock was let go while it was being stepped')
    return at
  }

  /** Everything due up to `to`, in order, and then the frame drawn at `to`. */
  const step = async (to: number): Promise<void> => {
    for (let due = nextDue(to); due !== null; due = nextDue(to)) {
      at = Math.max(stillHeld(), due[1].at)
      fire(...due)
      await breathe()
    }
    stillHeld()
    at = to
    // Those asked for already: what they ask for is the next frame's.
    for (const id of [...frames.keys()]) {
      const frame = frames.get(id)
      if (frame === undefined) continue
      frames.delete(id)
      call(() => frame.run(to))
    }
    await breathe()
  }

  const advance = (ms: number): Promise<void> =>
    alone(async () => {
      if (at === null) throw new Error('the clock is running: hold it before stepping it')
      if (!(ms > 0)) throw new Error(`the clock cannot be stepped by ${ms} ms`)
      const from = at + OVER
      for (let frame = 1; ; frame++) {
        const passed = frame * frameMs
        // The last frame is as long as what is left.
        if (passed >= ms - OVER) return step(from + ms)
        await step(from + passed)
      }
    })

  /** One stepping at a time: two at once would share the frames between them. */
  const alone = async (work: () => Promise<void>): Promise<void> => {
    if (stepping) throw new Error('the held clock is being stepped already: await the step before this one')
    stepping = true
    try {
      await work()
    } finally {
      stepping = false
    }
  }

  window.heldClock = {
    held: () => at !== null,

    hold: () =>
      alone(async () => {
        if (at !== null) throw new Error('the clock is held already')
        const from = Math.ceil(now())
        at = from
        replace()
        for (const timer of timers.values()) stopTimeout(timer.machine)
        for (const frame of frames.values()) if (frame.machine !== undefined) cancelFrame(frame.machine)
        // The frames asked for before the first hold are the browser's. They
        // run once more, ahead of this one, and what they ask for is ours.
        await new Promise<void>((resolve) => requestFrame(() => resolve()))
        await breathe()
        // …and one of ours takes up what had passed since the last frame.
        await step(from)
      }),

    advance,

    watch: async (ms, look, every = frameMs) => {
      for (let looks = 1; (looks - 1) * every < ms - OVER; looks++) {
        await advance(Math.min(every, ms - (looks - 1) * every))
        look()
      }
    },

    until: async (what, reached, within, every = frameMs) => {
      for (let steps = 0; !reached(); steps++) {
        if (steps * every >= within) throw new Error(`${what}: not within ${within} ms of the held clock`)
        await advance(every)
      }
    },

    frame: () => {
      if (at === null) return new Promise((resolve) => requestFrame(() => resolve()))
      const to = at + frameMs + OVER
      return alone(() => step(to))
    },

    letGo: () => {
      if (at === null) return
      ahead = at - performanceNow()
      at = null
      for (const [id, timer] of timers) startTimer(id, timer)
      for (const [id, frame] of frames) startFrame(id, frame)
    }
  }
}
