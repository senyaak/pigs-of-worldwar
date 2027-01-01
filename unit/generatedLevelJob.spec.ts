// A GENERATED LEVEL OFF THE MAIN PROCESS'S THREAD is the level the generator
// makes on it, byte for byte (#1523).
//
// The numbers of a level are the exe's and are held by unit/generatedGround.spec.ts
// and unit/generatedObjects.spec.ts; what is held here is that nothing of it
// changes on the way across. No game file is read: a set's `.GEN` is written out
// of `terrain/gen-file.md`'s table (unit/generatedSets.ts), its POG has the
// template's four large records, and the art is made up. The installed game's six
// sets cross the built worker in `e2e/000/generated-worker.spec.ts`.

import { expect, test } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MessageChannel } from 'node:worker_threads'

import { FIELD_COUNT, POG_RECORD_SIZE } from '../src/lib/formats/pog'
import { groundRepaint, modelRepaint } from '../src/lib/formats/repaint'
import { parseTim } from '../src/lib/formats/tim'
import { SPAWNED_MODELS } from '../src/lib/game/ammo'
import { parseGen } from '../src/lib/game/generated/genFile'
import type { GenSettings } from '../src/lib/game/generated/genFile'
import { GROUND_SET_MAPS, GroundSet, levelFromCode } from '../src/lib/game/generated/levelCode'
import { missionColoursFor } from '../src/lib/game/missionColours'
import { loadGeneratedLevel } from '../src/main/generatedLevel'
import type { GeneratedLevelRequest, LoadedGeneratedLevel } from '../src/main/generatedLevel'
import { JOBS } from '../src/main/worker/jobs'
import { ToldKind, serveJobs } from '../src/main/worker/thread'
import type { Asked, Told } from '../src/main/worker/thread'
import { PIGS_ON_FIELD, SETS } from './generatedSets'

const LARGE = ['TANK', 'AM_TANK', 'PILLBOX', 'BIG_GUN']

/** A set's settings as the text `parseGen` reads them out of. */
const genText = (set: GenSettings): string =>
  [
    `${set.snow ? 'snow ' : ''}TEXTURES TOTAL ${set.total} MINE_TEXTURES ${set.mineTextures}`,
    ...set.joins.slice(2).map((joins, i) => `+${i + 2} JOINS ${joins}`),
    'TEXTINFO',
    ...set.textInfo.map((type, i) => `+${i}: ${type}`),
    `INTERIOR ${set.interior.length}`,
    ...set.interior.map((one) => `+ ${one.terrain} TRIES ${one.tries} TARGET ${one.target} SPREAD ${one.spread} WIGGLY ${one.wiggly}`),
    `OBJECTS LARGE ${set.large.length} ${set.large.map((name) => `+${name}/`).join(' ')}`
  ].join('\n')

/** The template's large records: the name, and fields 9 and 12
 * ([measured] `objects/gen-objects.py`, as unit/generatedObjects.spec.ts has them). */
function pogBytes(health: number): Buffer {
  const file = Buffer.alloc(2 + LARGE.length * POG_RECORD_SIZE)
  file.writeUInt16LE(LARGE.length)
  LARGE.forEach((name, i) => {
    const at = 2 + i * POG_RECORD_SIZE
    file.write(name, at, 'latin1')
    const fields = new Int16Array(FIELD_COUNT)
    fields[9] = [6, 6, 7, 16][i]
    fields[12] = health
    fields.forEach((value, f) => file.writeInt16LE(value, at + 32 + f * 2))
  })
  return file
}

/** A 4×2 picture of 16 colours, no two of them alike. */
function timBytes(seed: number): Buffer {
  const file = Buffer.alloc(8 + 12 + 32 + 12 + 4)
  file.writeUInt32LE(0x10, 0)
  file.writeUInt32LE(8, 4)
  file.writeUInt32LE(12 + 32, 8)
  file.writeUInt16LE(16, 16)
  file.writeUInt16LE(1, 18)
  for (let i = 0; i < 16; i++) file.writeUInt16LE((seed * 1009 + i * 37) & 0xffff, 20 + i * 2)
  file.writeUInt32LE(12 + 4, 52)
  file.writeUInt16LE(1, 60)
  file.writeUInt16LE(2, 62)
  file.writeUInt32LE((seed * 2654435761) >>> 0, 64)
  return file
}

const ptgBytes = (count: number): Buffer => {
  const head = Buffer.alloc(4)
  head.writeUInt32LE(count)
  return Buffer.concat([head, ...Array.from({ length: count }, (_, i) => timBytes(i))])
}

/** A named archive: 24 bytes an entry, then the bodies. */
function archiveBytes(entries: [name: string, body: Buffer][]): Buffer {
  const table = Buffer.alloc(entries.length * 24)
  let offset = table.length
  entries.forEach(([name, body], i) => {
    table.write(name, i * 24, 'latin1')
    table.writeUInt32LE(offset, i * 24 + 16)
    table.writeUInt32LE(body.length, i * 24 + 20)
    offset += body.length
  })
  return Buffer.concat([table, ...entries.map(([, body]) => body)])
}

/** A model of one triangle. */
function modelEntries(name: string, seed: number): [string, Buffer][] {
  const vtx = Buffer.alloc(3 * 8)
  for (let i = 0; i < 9; i++) vtx.writeInt16LE(seed * 31 + i * 7, Math.trunc(i / 3) * 8 + (i % 3) * 2)
  const no2 = Buffer.alloc(3 * 16)
  for (let i = 0; i < 9; i++) no2.writeFloatLE((seed + i) / 10, Math.trunc(i / 3) * 16 + (i % 3) * 4)
  const fac = Buffer.alloc(16 + 4 + 32 + 4)
  fac.writeUInt32LE(1, 16)
  for (let i = 0; i < 6; i++) fac[20 + i] = seed + i
  for (let i = 0; i < 3; i++) {
    fac.writeUInt16LE(i, 26 + i * 2)
    fac.writeUInt16LE(i, 32 + i * 2)
  }
  return [[`${name}.VTX`, vtx], [`${name}.NO2`, no2], [`${name}.FAC`, fac]]
}

let maps = ''
test.beforeAll(() => {
  maps = mkdtempSync(path.join(tmpdir(), 'pow-generated-'))
  for (const set of [GroundSet.Snow, GroundSet.Desert, GroundSet.Mud]) {
    const file = (ext: string): string => path.join(maps, `${GROUND_SET_MAPS[set]}.${ext}`)
    writeFileSync(file('GEN'), genText(SETS[set]), 'latin1')
    writeFileSync(file('POG'), pogBytes(set === GroundSet.Mud ? 25 : 255))
    writeFileSync(file('PTG'), ptgBytes(SETS[set].total))
    writeFileSync(file('MAD'), archiveBytes([...LARGE, SPAWNED_MODELS[0]].flatMap(modelEntries)))
    writeFileSync(file('MTD'), archiveBytes(LARGE.map((name, i) => [`${name}.TIM`, timBytes(100 + i)])))
  }
})
test.afterAll(() => rmSync(maps, { recursive: true, force: true }))

const requestOf = (code: string): GeneratedLevelRequest => ({ ...levelFromCode(code), pigsOnField: PIGS_ON_FIELD })

/** The worker's own jobs over a real channel, which clones and hands over as a
 * thread's does. */
function openWorker(): { ask(name: string, input: unknown): Promise<Told>; close(): void } {
  const { port1, port2 } = new MessageChannel()
  serveJobs(port1, JOBS)
  return {
    ask: (name, input) =>
      new Promise((resolve) => {
        port2.once('message', resolve)
        port2.postMessage({ id: 1, name, input } satisfies Asked)
      }),
    close: () => port2.close()
  }
}

test('the made-up sets read back as their own', { tag: '@nodata' }, () => {
  for (const set of [GroundSet.Snow, GroundSet.Desert, GroundSet.Mud]) expect(parseGen(genText(SETS[set]))).toEqual(SETS[set])
})

test('a code\'s level comes across the same, each time it is asked', { tag: '@nodata' }, async () => {
  const worker = openWorker()
  try {
    // One code a set, and the first of them again: what the worker handed over
    // the first time is nothing it still needed.
    for (const [code, set] of [
      ['ABCDEFGHIJK', GroundSet.Snow],
      ['ZZZZZZZZZZZ', GroundSet.Desert],
      ['MUDLEVELCDX', GroundSet.Mud],
      ['ABCDEFGHIJK', GroundSet.Snow]
    ] as const) {
      const request = requestOf(code)
      expect(request.parameters.groundSet).toBe(set)
      const direct = await loadGeneratedLevel(maps, request)
      expect(direct.terrain.blocks).toHaveLength(256)
      expect(direct.objects.props.length).toBeGreaterThan(0)
      const told = await worker.ask('generatedLevel', { maps, request })
      expect(told, code).toStrictEqual({ kind: ToldKind.Answered, id: 1, value: direct })
      if (told.kind !== ToldKind.Answered) throw new Error('not answered')
      const { objects, generator } = told.value as LoadedGeneratedLevel
      // The props of one archive still share one list of its pictures.
      for (const prop of objects.props) expect(prop.textures).toBe(objects.props[0].textures)
      // [measured] terrain/gen-level.py: the random after the object list 0x454150 builds.
      const after: Partial<Record<GroundSet, number>> = { [GroundSet.Snow]: 455353964, [GroundSet.Mud]: 1811378035 }
      if (after[set] !== undefined) expect(generator).toBe(after[set])
    }
  } finally {
    worker.close()
  }
})

test('its ground and its models take the colours of the record its sky picks', { tag: '@nodata' }, async () => {
  // exe: 0x41A4E0..0x41A54E — the mission record; 0x48540A, dll 0x1000FD7A — both handed it.
  for (const [code, sky, record] of [['ABCDEFGHIJK', 0, 'ROAD'], ['MUDLEVELCDX', 1, 'SNIPER'], ['ZZZZZZZZZZZ', 2, 'BAY']] as const) {
    const request = requestOf(code)
    expect(request.parameters.sky).toBe(sky)
    const colours = missionColoursFor(record)
    const { terrain, objects } = await loadGeneratedLevel(maps, request)
    const tim = timBytes(0)
    expect(terrain.textures[0].rgba, code).toEqual(parseTim(tim, groundRepaint(colours)).rgba)
    const skin = objects.props[0].textures.find(({ name }) => name.toUpperCase().startsWith('TANK'))
    expect(skin?.rgba, code).toEqual(parseTim(timBytes(100), modelRepaint(colours)).rgba)
  }
})

test('a set with a file missing, or a .GEN that is none, fails with the loader\'s own words', { tag: '@nodata' }, async () => {
  const worker = openWorker()
  const broken = mkdtempSync(path.join(tmpdir(), 'pow-generated-'))
  try {
    const request = requestOf('ABCDEFGHIJK')
    expect(await worker.ask('generatedLevel', { maps: broken, request })).toEqual({
      kind: ToldKind.Failed,
      id: 1,
      message: `no GENSNOW.GEN in ${broken}`
    })
    writeFileSync(path.join(broken, 'GENSNOW.GEN'), 'no settings at all')
    expect(await worker.ask('generatedLevel', { maps: broken, request })).toEqual({
      kind: ToldKind.Failed,
      id: 1,
      message: 'a .GEN with no TEXTURES'
    })
  } finally {
    worker.close()
    rmSync(broken, { recursive: true, force: true })
  }
})
