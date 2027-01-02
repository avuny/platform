// A parser for the YAML subset these workflows use, and a refusal for the rest.
//
// Test support, not production code. It exists so the CI-wiring assertion can read
// a workflow's structure instead of matching its lines: eight rounds of gate
// findings walked around a line reader, and every one of them was a place where a
// line is not a node - a quoted key, a space before a colon, a condition inline on
// a dash line, a nested `env.run`, an empty block scalar that looks like a value.
//
// The subset is deliberately small: block mappings, block sequences, plain and
// quoted scalars, comments, block scalars with their chomping indicators, and
// single-line flow collections of scalars (this repo's own workflows use one).
// Everything else is a refusal with a line number. A parser that guesses is worse
// than the regex it replaces, because the regex at least lost visibly.
//
// Not in the subset, on purpose: anchors, aliases, merge keys, tags, multiple
// documents, nested flow collections, complex keys. A workflow that needs any of
// them needs a real YAML library, and declaring one is a dependency decision this
// repo has not made.

export class YamlSubsetError extends Error {
  constructor(message, line) {
    super(`${message} (line ${line})`)
    this.name = "YamlSubsetError"
    this.line = line
  }
}

const isIgnorable = (raw) => {
  const trimmed = raw.trim()
  return trimmed === "" || trimmed.startsWith("#")
}

// `#` starts a comment only at the start of a line or after whitespace, and only
// outside quotes. `postgres://u:p#x@h/db` is a value, not a comment.
const stripComment = (raw) => {
  let out = ""
  let quote = null
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]
    if (quote) {
      out += char
      if (char === quote && raw[index - 1] !== "\\") quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      out += char
      continue
    }
    if (char === "#" && (index === 0 || /\s/.test(raw[index - 1]))) break
    out += char
  }
  return out
}

const indentOf = (raw, number) => {
  const match = /^( *)/.exec(raw)
  const spaces = match[1].length
  if (raw[spaces] === "\t") throw new YamlSubsetError("tab indentation", number)
  return spaces
}

const unquote = (text, number) => {
  const trimmed = text.trim()
  if (trimmed.startsWith('"')) {
    // An unterminated quoted scalar is not a value: YAML refuses it, and returning
    // it unchanged would let `DATABASE_URL: "postgres://x` read as a URL.
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw new YamlSubsetError("an unterminated quoted scalar", number)
    }
    return JSON.parse(trimmed)
  }
  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length < 2) {
      throw new YamlSubsetError("an unterminated quoted scalar", number)
    }
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }
  // YAML resolves these to null, not to the word: a `DATABASE_URL: null` is an
  // unset variable, and reading it as "null" would certify an empty environment.
  if (trimmed === "" || trimmed === "~" || trimmed === "null" || trimmed === "Null" || trimmed === "NULL") return null
  return trimmed
}

// Every mapping key is defined as an own property rather than assigned. Assignment
// invokes the setter a key names: `__proto__: {...}` would set the mapping's
// prototype instead of storing a key, and a consumer reading `job.steps` would then
// find the steps the document never put there - a workflow the guard reads as wired
// while the real one has nothing (advisory review 8305579947). The key is kept as a
// key, which is what YAML says it is.
const put = (mapping, key, value) => {
  Object.defineProperty(mapping, key, { value, enumerable: true, writable: true, configurable: true })
  return mapping
}

const KEY_PATTERN = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s:#][^:#]*?)\s*:(?:\s+(.*))?$/

const parseKey = (content, number) => {
  const match = KEY_PATTERN.exec(content)
  if (!match) return null
  // A key goes through the same refusal as a value: `&a if: false` resolves to the
  // key `if` in YAML, so a reader that kept "&a if" as a key would be reading a
  // different document from the one the runner acts on. Quoted keys are literals
  // and pass, which is why the refusal runs before the unquote.
  refuse(match[1], number)
  const key = unquote(match[1], number)
  if (key === "<<") throw new YamlSubsetError("a merge key", number)
  return { key, rest: (match[2] ?? "").trim() }
}

const refuse = (value, number) => {
  if (/^[&*]\S/.test(value)) throw new YamlSubsetError("an anchor or alias", number)
  if (/^!/.test(value)) throw new YamlSubsetError("a tag", number)

}

// A single-line flow collection of scalars: `{ node-version: 22, cache: pnpm }`.
// Flow collections are comma-separated, but a comma inside quotes is text:
// `["push, pull_request,"]` is one scalar, and splitting on every comma invented a
// `pull_request` item that the runner never receives.
const splitFlowItems = (inner, number) => {
  const items = []
  let current = ""
  let quote = null
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index]
    if (quote) {
      current += char
      if (char === quote && inner[index - 1] !== "\\") quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ",") {
      items.push(current.trim())
      current = ""
      continue
    }
    current += char
  }
  if (quote) throw new YamlSubsetError("an unterminated quoted scalar", number)
  if (current.trim() !== "") items.push(current.trim())
  return items
}

const parseFlow = (value, number) => {
  const open = value[0]
  const close = open === "{" ? "}" : "]"
  if (!value.endsWith(close)) throw new YamlSubsetError("a multi-line flow collection", number)
  const inner = value.slice(1, -1).trim()
  if (inner === "") return open === "{" ? {} : []
  const parts = splitFlowItems(inner, number)
  for (const part of parts) {
    if (/[[\]{}]/.test(part)) throw new YamlSubsetError("a nested flow collection", number)
  }
  if (open === "[") {
    return parts.map((part) => {
      refuse(part, number)
      return unquote(part, number)
    })
  }
  const out = {}
  for (const part of parts) {
    const entry = parseKey(part, number)
    if (!entry) throw new YamlSubsetError("a flow mapping entry without a key", number)
    if (Object.hasOwn(out, entry.key)) throw new YamlSubsetError(`a duplicate key ${entry.key}`, number)
    refuse(entry.rest, number)
    put(out, entry.key, entry.rest === "" ? null : parseScalar(entry.rest, number))
  }
  return out
}

const parseScalar = (value, number) => {
  refuse(value, number)
  if (/^[[{]/.test(value)) return parseFlow(value, number)
  return unquote(value, number)
}

const BLOCK_INDICATOR = /^([|>])([+-]?)(\d*)([+-]?)$/

export const parseWorkflow = (text) => {
  const raw = text.replace(/\r\n/g, "\n").split("\n")
  let index = 0

  const skip = () => {
    while (index < raw.length && isIgnorable(raw[index])) index += 1
  }

  const currentLine = () => ({ raw: raw[index], number: index + 1, indent: indentOf(raw[index], index + 1) })

  const collectBlockScalar = (parentIndent, indicator, number) => {
    const [, style, chompA, digits, chompB] = indicator.match(BLOCK_INDICATOR)
    const chomp = chompA || chompB
    const explicit = digits ? parentIndent + Number(digits) : null
    const body = []
    let contentIndent = explicit
    while (index < raw.length) {
      const line = raw[index]
      if (line.trim() === "") {
        body.push("")
        index += 1
        continue
      }
      const lineIndent = indentOf(line, index + 1)
      if (lineIndent <= parentIndent) break
      if (contentIndent === null) contentIndent = lineIndent
      body.push(line.slice(Math.min(contentIndent, lineIndent)))
      index += 1
    }
    while (body.length && body[body.length - 1] === "") body.pop()
    if (body.length === 0) return ""
    let value = style === "|" ? body.join("\n") : body.join(" ").replace(/ {2,}/g, "\n")
    if (chomp === "-") return value
    if (chomp === "+") return `${value}\n`
    return `${value}\n`
  }

  const parseMapping = (indent) => {
    const out = {}
    for (;;) {
      skip()
      if (index >= raw.length) return out
      const line = currentLine()
      if (line.indent < indent) return out
      if (line.indent > indent) throw new YamlSubsetError("an unexpected indent", line.number)
      const content = stripComment(line.raw).trim()
      if (content === "---" || content === "...") return out
      if (/^-(\s|$)/.test(content)) return out
      const entry = parseKey(content, line.number)
      if (!entry) throw new YamlSubsetError("a mapping line without a key", line.number)
      if (Object.hasOwn(out, entry.key)) throw new YamlSubsetError(`a duplicate key ${entry.key}`, line.number)
      index += 1
      if (entry.rest === "") {
        skip()
        if (index < raw.length) {
          const next = currentLine()
          put(out, entry.key, next.indent > indent ? parseBlock(next.indent) : null)
        } else {
          put(out, entry.key, null)
        }
        continue
      }
      const indicator = BLOCK_INDICATOR.exec(entry.rest)
      if (indicator) {
        put(out, entry.key, collectBlockScalar(indent, entry.rest, line.number))
        continue
      }
      put(out, entry.key, parseScalar(entry.rest, line.number))
    }
  }

  const parseSequence = (indent) => {
    const out = []
    for (;;) {
      skip()
      if (index >= raw.length) return out
      const line = currentLine()
      if (line.indent < indent) return out
      if (line.indent > indent) throw new YamlSubsetError("an unexpected indent", line.number)
      const content = stripComment(line.raw).trim()
      if (content === "---" || content === "...") return out
      if (!/^-(\s|$)/.test(content)) return out
      const item = content.slice(1).trim()
      if (item === "") {
        index += 1
        skip()
        if (index < raw.length && currentLine().indent > indent) {
          out.push(parseBlock(currentLine().indent))
        } else {
          out.push(null)
        }
        continue
      }
      // `- key: value` is a mapping whose first key sits on the dash line. Rewrite
      // the dash as indentation so the same mapping reader can take it.
      const rewritten = `${" ".repeat(indent)}  ${item}`
      const inline = parseKey(item, line.number)
      if (inline) {
        raw[index] = rewritten
        out.push(parseMapping(indent + 2))
        continue
      }
      if (/^-(\s|$)/.test(item)) throw new YamlSubsetError("a nested sequence", line.number)
      index += 1
      out.push(parseScalar(item, line.number))
    }
  }

  const parseBlock = (indent) => {
    skip()
    if (index >= raw.length) return null
    const content = stripComment(currentLine().raw).trim()
    return /^-(\s|$)/.test(content) ? parseSequence(indent) : parseMapping(indent)
  }

  let result = null
  let parsed = false
  while (index < raw.length) {
    skip()
    if (index >= raw.length) break
    const content = stripComment(raw[index]).trim()
    if (content === "---") {
      if (parsed) throw new YamlSubsetError("a second document", index + 1)
      index += 1
      continue
    }
    if (content === "...") throw new YamlSubsetError("a document end marker", index + 1)
    if (parsed) throw new YamlSubsetError("a second document", index + 1)
    result = parseBlock(indentOf(raw[index], index + 1))
    parsed = true
  }
  return result
}
