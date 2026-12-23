// The guard's rules about files: a file that holds a secret is not opened, and a
// spec the owner has locked is not edited, without the owner's yes. guard.md
// lists the rules.
//
// It is the PreToolUse hook on the file tools, in exec form like guard.mjs, and
// guard.mjs asks it about the shell commands that print a file. In an owner
// session it asks; in a fleet session, where nobody answers, it refuses. When
// it fails itself it asks too: a protection that is off is said, not passed over.

import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

import { isFleetSession } from './guard.mjs'
import { simpleCommands, splitEnv } from './shell.mjs'
import { specConfig } from './spec-read.mjs'

const EXAMPLE = /\.(example|sample|template|dist)$/i
const SECRET = [
  /^\.env(\..+)?$/i,
  /\.(pem|pfx|p12|jks|keystore|pass)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /^(credentials|secrets?)\.(json|ya?ml|toml)$/i,
  /^\.(pypirc|netrc|git-credentials)$/i,
]
const SECRET_DIR = /^\.(secrets|ssh|aws|gnupg)$/i

export function isSecret(path) {
  const parts = String(path).split(/[\\/]+/).filter(Boolean)
  const name = parts.at(-1) ?? ''
  if (EXAMPLE.test(name) || /\.pub$/i.test(name)) return false
  return parts.slice(0, -1).some((part) => SECRET_DIR.test(part)) || SECRET.some((pattern) => pattern.test(name))
}

const PRINTS = new Set([
  'cat', 'bat', 'head', 'tail', 'less', 'more', 'tac', 'nl', 'strings', 'xxd', 'od', 'base64',
  'grep', 'egrep', 'rg', 'sed', 'awk', 'cut', 'sort', 'jq', 'source', '.',
  'type', 'gc', 'get-content', 'select-string', 'sls',
])

// The secret file a shell command would print, or null.
export function secretInCommand(command) {
  for (const words of simpleCommands(command)) {
    const { rest } = splitEnv(words)
    const name = (rest[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase()
    if (!PRINTS.has(name)) continue
    const found = rest.slice(1).find((word) => !word.startsWith('-') && isSecret(word))
    if (found) return found
  }
  return null
}

export const secretReason = (path) => `${path} holds secrets. Say what you need from it, or ask the owner to put the value where it belongs.`

const LOCKED = /^> \*\*Locked\*\*/m

// The reason a file tool's call needs the owner's yes, or null.
export function fileReason(input, project) {
  const { file_path: file, notebook_path: notebook, path, glob } = input.tool_input ?? {}
  const target = file ?? notebook ?? path
  if (target && isSecret(target)) return secretReason(target)
  if (glob && isSecret(glob)) return secretReason(glob)
  if (!file || !project || !['Edit', 'Write'].includes(input.tool_name)) return null
  const full = isAbsolute(file) ? file : join(project, file)
  const inside = relative(project, full).replace(/\\/g, '/')
  if (!inside.endsWith('.md') || !inside.startsWith(`${specConfig(project).dir}/`) || !existsSync(full)) return null
  if (!LOCKED.test(readFileSync(full, 'utf8').slice(0, 1000))) return null
  return `${inside} is locked: the owner has settled its rules. A change to it is the owner's decision (.claude/rules/specs.md).`
}

export function answer(reason, fleet) {
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: fleet ? 'deny' : 'ask',
      permissionDecisionReason: `[fleet guard] ${reason}`,
    },
  })
}

async function main() {
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  let fleet = false
  let reason
  try {
    const input = JSON.parse(text)
    fleet = isFleetSession(input, process.env)
    reason = fileReason(input, process.env.CLAUDE_PROJECT_DIR || input.cwd)
  } catch (error) {
    reason = `guard-files.mjs failed (${error.message}), so secrets and locked specs were not checked.`
  }
  if (reason) process.stdout.write(answer(reason, fleet))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
