// PHASE 000 (formats) — several models dressed in one nation's skins decode its
// archive ONCE (main/assets.ts, `loadModels`; issue #1522 R1). A battle asks
// once a nation (`unit/bodyArts.spec.ts`), so once a nation is once a battle.
//
// The archive is the install's own. A decoding reads it whole first, so the
// reads of the file are counted, at the one door they go through.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadModel, loadModels } from '../../src/main/assets'

const CHARS = path.join(GAME_DIR, 'Chars')
const MODELS = path.join(CHARS, 'british.mad')

/** Two classes' three models each: a grunt's and a heavy's (three/soldiers.ts). */
const NAMES = ['pcgru_hi', 'pcgru_me', 'gr_hi', 'pchvy_hi', 'pchvy_me', 'hv_hi']

/** The texture archives read while `work` runs, by name, in the order read. */
async function archivesRead(work: () => Promise<unknown>): Promise<string[]> {
  const read: string[] = []
  const readFile = fs.readFile
  const counted = (...args: Parameters<typeof readFile>): ReturnType<typeof readFile> => {
    if (typeof args[0] === 'string' && /\.mtd$/i.test(args[0])) read.push(path.basename(args[0]))
    return readFile(...args)
  }
  fs.readFile = counted as typeof readFile
  try {
    await work()
  } finally {
    fs.readFile = readFile
  }
  return read
}

test('R1 two classes in a nation\'s skins decode its archive once', async () => {
  // issue #1522 R1. The British archive is the one paired with the models and
  // goes unnamed; the other nations' are named (lib/game/nations.ts, exe 0x4D51F0).
  expect(await archivesRead(() => loadModels(MODELS, NAMES))).toEqual(['british.mtd'])
  expect(await archivesRead(() => loadModels(MODELS, NAMES, path.join(CHARS, 'FRENCH.MTD')))).toEqual(['FRENCH.MTD'])
})

test('the models asked for together are the ones asked for one by one', async () => {
  const together = await loadModels(MODELS, NAMES)
  // `[measured]` docs/facts/nations.md: a nation's archive holds 120 entries.
  expect(together.textures).toHaveLength(120)
  for (const [index, name] of NAMES.entries()) {
    const alone = await loadModel(MODELS, name)
    expect(together.models[index], name).toEqual(alone.model)
    expect(together.textures, name).toEqual(alone.textures)
    expect(together.skeleton, name).toEqual(alone.skeleton)
  }
})

test('R3 a skin archive that is not there fails the load', async () => {
  // issue #1522 R3: as it did before.
  await expect(loadModels(MODELS, NAMES, path.join(CHARS, 'NOBODY.MTD'))).rejects.toThrow(/ENOENT/)
})
