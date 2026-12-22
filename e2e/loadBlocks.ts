// HOW LONG A BATTLE'S LOAD HOLDS A THREAD — each of its 17 stages, in the
// renderer and in the main process.
//
// Chromium's own trace says it: every task the two threads ran, begin and
// length, with no floor (the page's long-task observer starts at 50 ms, three
// times a frame). A task is the unbroken thing: while one runs, its thread
// draws nothing and answers nobody, and what awaited it, run as it ends, is of the
// same piece. Electron's main process runs its Node code in such tasks too. The
// load leaves its stages on the same timeline
// (`src/renderer/src/ui/battle/loadStages.ts`), so the two are laid over each
// other here, outside the app, and the app is not changed by being measured.

import type { ElectronApplication } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import path from 'node:path'

import { LOAD_BEGINS, LoadStage, STAGE_ENDS } from '../src/renderer/src/ui/battle/loadStages'

/** The stages that are read together, from the load's begin, landing in any
 * order. Every other one begins where the one before it ends. */
const TOGETHER: readonly LoadStage[] = [
  LoadStage.Ground,
  LoadStage.Clips,
  LoadStage.FrontText,
  LoadStage.BattleText,
  LoadStage.Dashboard
]

/** What a block among those stages ran through: which of them is not told. */
const READ_TOGETHER = 'the files read together'

/** An unbroken piece of work, in milliseconds from the load's begin. */
export interface Block {
  from: number
  /** How long it held its thread. */
  ms: number
  /** How much of that the thread was working rather than waiting. */
  cpu: number
  /** The stages it ran through. */
  stages: (LoadStage | typeof READ_TOGETHER)[]
}

export interface StageCost {
  stage: LoadStage
  /** From where the stage began to its end. */
  ms: number
  /** The longest unbroken piece of the stage in each process. For the stages
   * read together: in the renderer the one its answer landed in, in main the
   * longest of all of them, whose answers it makes in turn. */
  renderer: number
  main: number
}

export interface LoadCost {
  /** The load's begin to its last stage's end. */
  ms: number
  stages: StageCost[]
  /** The blocks of the load, longest first. */
  renderer: Block[]
  main: Block[]
  /** The longest block after the load: the battle's first frame. */
  firstFrame: Block
}

interface TraceEvent {
  name: string
  ph: string
  pid: number
  tid: number
  /** Microseconds. */
  ts: number
  dur?: number
  tdur?: number
  args: { name?: string }
}

/** With POW_LOAD_PROFILE=1 the trace carries a CPU profile of both threads as
 * well, which says what a block does and makes it a little longer: open the
 * file in the browser's Performance panel. */
const PROFILE = process.env['POW_LOAD_PROFILE'] === '1' ? ['devtools.timeline', 'v8', 'disabled-by-default-v8.cpu_profiler'] : []

/** Trace both processes while `work` opens a battle, into `file`. */
export async function traceLoad(app: ElectronApplication, file: string, work: () => Promise<void>): Promise<LoadCost> {
  mkdirSync(path.dirname(file), { recursive: true })
  await app.evaluate(
    ({ contentTracing }, categories) =>
      contentTracing.startRecording({ included_categories: categories, excluded_categories: ['*'] }),
    ['toplevel', 'blink.user_timing', ...PROFILE]
  )
  await work()
  await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file)
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: TraceEvent[] }
  return readLoad(traceEvents)
}

const TASK = 'ThreadControllerImpl::RunTask'
/** What awaited a task, run as the task ends. For most tasks it is inside
 * them; for one the page posted itself (`scheduler.postTask`, the load's own
 * breaks) the trace has it after the task and beside it, and the thread is no
 * freer for that. */
const AWAITED = 'BlinkScheduler_PerformMicrotaskCheckpoint'
/** Between a task and what awaited it, at the most: the trace's own rounding. */
const SEAM_MS = 0.2

/** The tasks of one thread with what awaited them, in milliseconds from `zero`. */
const tasksOf = (events: readonly TraceEvent[], thread: TraceEvent, zero: number): Block[] => {
  const tasks: Block[] = []
  const mine = events
    .filter((one) => (one.name === TASK || one.name === AWAITED) && one.ph === 'X' && one.pid === thread.pid && one.tid === thread.tid)
    .sort((a, b) => a.ts - b.ts)
  for (const { name, ts, dur, tdur } of mine) {
    const from = (ts - zero) / 1000
    const ms = (dur ?? 0) / 1000
    const cpu = (tdur ?? 0) / 1000
    const last = tasks.at(-1)
    if (name === TASK || last === undefined || from > last.from + last.ms + SEAM_MS) {
      tasks.push({ from, ms, cpu, stages: [] })
    } else if (from + ms > last.from + last.ms) {
      last.ms = from + ms - last.from
      last.cpu += cpu
    }
  }
  return tasks
}

const longest = (blocks: readonly Block[]): number => Math.max(0, ...blocks.map((one) => one.ms))

/** The pieces of `blocks` between two moments. */
const within = (blocks: readonly Block[], from: number, to: number): Block[] =>
  blocks
    .map((one) => {
      const start = Math.max(one.from, from)
      return { ...one, from: start, ms: Math.min(one.from + one.ms, to) - start }
    })
    .filter((one) => one.ms > 0)

function readLoad(events: readonly TraceEvent[]): LoadCost {
  const begin = events.find((one) => one.name === LOAD_BEGINS)
  if (begin === undefined) throw new Error('no battle load in the trace')
  const at = (one: TraceEvent): number => (one.ts - begin.ts) / 1000
  const ends = events
    .filter((one) => one.name.startsWith(STAGE_ENDS))
    .map((one) => ({ stage: one.name.slice(STAGE_ENDS.length) as LoadStage, at: at(one) }))
    .sort((a, b) => a.at - b.at)
  const known = Object.values(LoadStage)
  if (ends.length !== known.length) throw new Error(`the trace holds ${ends.length} stages of ${known.length}`)
  const browser = events.find((one) => one.name === 'thread_name' && one.args.name === 'CrBrowserMain')
  if (browser === undefined) throw new Error('no main process in the trace')

  const endOf = (stage: LoadStage): number => {
    const end = ends.find((one) => one.stage === stage)
    if (end === undefined) throw new Error(`the load never ended ${stage}`)
    return end.at
  }
  const last = ends[ends.length - 1].at
  const together = Math.max(...TOGETHER.map(endOf))

  const renderer = tasksOf(events, begin, begin.ts)
  const main = tasksOf(events, browser, begin.ts)
  const landedIn = (moment: number): Block => {
    const task = renderer.find((one) => one.from <= moment && moment <= one.from + one.ms)
    if (task === undefined) throw new Error(`a stage ends ${moment} ms in, outside every task of the trace`)
    return task
  }
  const landings = TOGETHER.filter((stage) => stage !== LoadStage.Dashboard).map((stage) => landedIn(endOf(stage)))

  const stages = known.map((stage): StageCost => {
    const end = endOf(stage)
    if (TOGETHER.includes(stage)) {
      // The dashboard is many answers and the pictures made of them: what the
      // renderer did meanwhile that was not the landing of one of the others.
      const own = stage === LoadStage.Dashboard ? renderer.filter((one) => !landings.includes(one)) : [landedIn(end)]
      return { stage, ms: end, renderer: longest(within(own, 0, end)), main: longest(within(main, 0, together)) }
    }
    const before = Math.max(...known.slice(0, known.indexOf(stage)).map(endOf))
    return {
      stage,
      ms: end - before,
      renderer: longest(within(renderer, before, end)),
      main: longest(within(main, before, end))
    }
  })

  /** The load's own blocks: from its begin, the last one to where it lets go. */
  const held = (tasks: readonly Block[]): Block[] =>
    within(tasks.filter((one) => one.from <= last), 0, Infinity)
      .map((one) => ({
        ...one,
        stages: ends
          .filter((end, i) => end.at > one.from && (i === 0 ? 0 : ends[i - 1].at) < one.from + one.ms)
          .map((end) => (TOGETHER.includes(end.stage) ? READ_TOGETHER : end.stage))
      }))
      .sort((a, b) => b.ms - a.ms)
  const after = renderer.filter((one) => one.from > last).sort((a, b) => b.ms - a.ms)
  if (after.length === 0) throw new Error('the trace ends with the load: no frame after it')
  return { ms: last, stages, renderer: held(renderer), main: held(main), firstFrame: after[0] }
}

/** How much of the machine is at work, everything on it counted, from this
 * call to the call of what it returns: 0 to 1. */
export function machineLoad(): () => number {
  const read = (): { busy: number; all: number } =>
    cpus().reduce(
      (sum, { times }) => {
        const all = times.user + times.nice + times.sys + times.idle + times.irq
        return { busy: sum.busy + all - times.idle, all: sum.all + all }
      },
      { busy: 0, all: 0 }
    )
  const from = read()
  return () => {
    const to = read()
    return (to.busy - from.busy) / (to.all - from.all)
  }
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** `12.3 (10.1-20.4)`: the median of the loads, the least and the most. */
const spread = (values: readonly number[]): string =>
  `${median(values).toFixed(1)} (${Math.min(...values).toFixed(1)}-${Math.max(...values).toFixed(1)})`

/** Several loads of one map as a table in Markdown: a stage a line, its length
 * and its longest block in each process, then the longest whole blocks. */
export function loadTable(loads: readonly LoadCost[]): string {
  const row = (name: string, ...cells: string[]): string => `| ${name} | ${cells.join(' | ')} |`
  const whole = (name: string, of: (load: LoadCost) => Block): string =>
    row(name, spread(loads.map((one) => of(one).ms)), spread(loads.map((one) => of(one).cpu)), [...new Set(loads.map((one) => [...new Set(of(one).stages)].join(', ')))].join(' / '))
  return [
    row('stage', 'length, ms', 'renderer held, ms', 'main held, ms'),
    row('-', '-', '-', '-'),
    ...loads[0].stages.map(({ stage }, i) =>
      row(stage, spread(loads.map((one) => one.stages[i].ms)), spread(loads.map((one) => one.stages[i].renderer)), spread(loads.map((one) => one.stages[i].main)))
    ),
    row('the whole load', spread(loads.map((one) => one.ms)), spread(loads.map((one) => one.renderer[0].ms)), spread(loads.map((one) => one.main[0].ms))),
    '',
    row('whole block', 'held, ms', 'of it working, ms', 'through'),
    row('-', '-', '-', '-'),
    whole('the renderer, longest', (one) => one.renderer[0]),
    whole('the renderer, second', (one) => one.renderer[1]),
    whole('the renderer, third', (one) => one.renderer[2]),
    whole('main, longest', (one) => one.main[0]),
    whole('after the load, longest', (one) => one.firstFrame)
  ].join('\n')
}
