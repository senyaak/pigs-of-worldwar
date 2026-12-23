// Reading a shell command for the guard: its simple commands and their words.

// Split a shell command into pipelines, each a list of simple commands, each a
// list of words with the quotes removed. Enough of the shell for the commands
// agents write: quotes, backslash escapes, the separators && || ; | & and
// newlines, and the & of a redirection (2>&1, &>). Substitutions stay inside
// their word, which is all the guard's rules need.
export function pipelines(command) {
  const found = []
  let commands = []
  let words = []
  let word = ''
  let inWord = false
  let quote = null
  const endWord = () => {
    if (inWord) words.push(word)
    word = ''
    inWord = false
  }
  const endCommand = () => {
    endWord()
    if (words.length) commands.push(words)
    words = []
  }
  const endPipeline = () => {
    endCommand()
    if (commands.length) found.push(commands)
    commands = []
  }
  for (let i = 0; i < command.length; i++) {
    const c = command[i]
    if (quote === "'") {
      if (c === "'") quote = null
      else word += c
      continue
    }
    if (quote === '"') {
      if (c === '"') quote = null
      else if (c === '\\' && i + 1 < command.length && '"\\$`'.includes(command[i + 1])) word += command[++i]
      else word += c
      continue
    }
    if (c === "'" || c === '"') {
      quote = c
      inWord = true
    } else if (c === '\\' && i + 1 < command.length) {
      if (command[i + 1] !== '\n') {
        word += command[i + 1]
        inWord = true
      }
      i++
    } else if (c === ' ' || c === '\t') {
      endWord()
    } else if (c === '&' && (command[i + 1] === '>' || word.endsWith('>'))) {
      if (command[i + 1] === '>') endWord()
      word += c
      inWord = true
    } else if (c === '|' && command[i + 1] !== '|') {
      endCommand()
      if (command[i + 1] === '&') i++
    } else if (c === '\n' || c === ';' || c === '|' || c === '&') {
      endPipeline()
      if (command[i + 1] === c && c !== '\n') i++
    } else {
      word += c
      inWord = true
    }
  }
  endPipeline()
  return found
}

export const simpleCommands = (command) => pipelines(command).flat()

// Leading NAME=value words and an `env` prefix are the command's environment.
export function splitEnv(words) {
  const env = {}
  let i = 0
  if (words[0] === 'env') i = 1
  for (; i < words.length; i++) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(words[i])
    if (!m) break
    env[m[1]] = m[2]
  }
  return { env, rest: words.slice(i) }
}
