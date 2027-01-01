#!/usr/bin/env node
// Review-skill clause guard (039 audit slice, 29 Dec 2026): the
// binding review clauses in .agents/skills/review/SKILL.md must not
// silently disappear in a later edit. The 29 Dec audit asks adopted
// fleet-wide were: guard/test records quote mutation/inversion
// results, rendered states are enumerated (incl. opacity/
// compositing), tally/count claims are re-derived in-record, and
// the binding exact-head Codex/GPT gate stands with author
// disposition verified by both fleet reviewers. The gate and
// disposition clauses are codified verbatim in the skill file; the
// first three asks are board-adopted but not yet codified there in
// those words (codifying them edits .agents/skills/**, a T3 owner-
// approval change), so this guard pins the existing binding text
// that implements each ask — mutation pin + quoted runs, exact-head
// captures across dark/light and error/empty/stale states, row-by-
// row / cell-by-cell verification instead of summary assertion.
// When the T3 codification lands, add its exact phrases as new
// patterns below in the same PR; until then a pattern here going
// red means a binding clause was removed or weakened, and the cure
// is restoring it, never deleting the pattern to go green.
// Usage: node scripts/check-review-skill.mjs [path]
// (path defaults to .agents/skills/review/SKILL.md under the cwd;
// a directory argument is treated as a repo root. Mutated copies
// are exercised by check-review-skill.test.mjs.)
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const arg = process.argv[2];
let file = arg ? resolve(arg) : join(process.cwd(), ".agents", "skills", "review", "SKILL.md");
if (existsSync(file) && statSync(file).isDirectory())
  file = join(file, ".agents", "skills", "review", "SKILL.md");

if (!existsSync(file)) {
  console.error(`check-review-skill: ${file} does not exist — the sole binding home for review is missing`);
  process.exit(1);
}

// Strip inert text first: a clause wrapped in <!-- ... --> or
// moved into a fenced code block is removed from the rendered
// instructions, so it must not satisfy a pattern. Then collapse
// whitespace so rewrapping a paragraph is not a failure; removing
// or weakening a clause still is.
// Track fence and HTML-comment context together in one pass:
// a fence marker inside a comment must not open a fence (it would
// discard the live text after the comment), and a comment marker
// inside a fence must not start a comment. A fence closes only on
// a run of the same character at least as long as the opener with
// nothing but whitespace after it, so a shorter run or a run
// followed by text leaves the block fenced. Line endings are
// normalised first, so a CRLF file cannot smuggle a fenced clause
// past the opener pattern. A fence may sit inside a container —
// blockquote `>` layers or a list marker — and its closing line
// must carry the same container prefix; a bare list marker never
// closes a fence, because a list-marker line inside an open fence
// is code. Indentation is relative to the container: a run four
// or more spaces past its container (or past column 0 at top
// level) is indented code, not a fence opener, and a list-fence
// closer may sit at most three spaces past the list content
// column. An unclosed blockquote fence ends at the blockquote
// boundary, so live text after the quote is not stripped.
// Indented code blocks are inert too: a clause indented four or
// more spaces past its container (blockquote layers, or a list
// marker followed by five or more spaces) renders as code, not
// as a live instruction, so it must not satisfy a pattern. Tabs
// expand to the next four-column stop before any of this is
// measured, so a tab cannot smuggle an indented clause past.
const expandTabs = (line) => {
  let out = "";
  for (const ch of line) {
    if (ch === "\t") out += " ".repeat(4 - (out.length % 4));
    else out += ch;
  }
  return out;
};
const isIndentedCode = (line) => {
  let rest = line;
  for (;;) {
    const quote = rest.match(/^ {0,3}> ?/);
    if (quote) {
      rest = rest.slice(quote[0].length);
      continue;
    }
    const item = rest.match(/^ {0,3}(?:[-*+]|\d{1,9}[.)])( +)(?=\S)/);
    if (item) {
      // Five or more spaces after a list marker: the marker takes
      // one, the remaining four make the content indented code.
      if (item[1].length >= 5) return true;
      rest = rest.slice(item[0].length);
      continue;
    }
    break;
  }
  return /^ {4,}\S/.test(rest);
};
const parseFence = (line) => {
  let rest = line;
  const tokens = [];
  let prefixWidth = 0;
  let contentColumn = null;
  for (;;) {
    const quote = rest.match(/^ {0,3}> ?/);
    if (quote) {
      tokens.push(">");
      prefixWidth += quote[0].length;
      rest = rest.slice(quote[0].length);
      continue;
    }
    const item = rest.match(/^ {0,3}(?:[-*+]|\d{1,9}[.)]) {1,4}(?=`{3,}|~{3,})/);
    if (item) {
      tokens.push("list");
      prefixWidth += item[0].length;
      contentColumn = prefixWidth;
      rest = rest.slice(item[0].length);
      continue;
    }
    break;
  }
  const run = rest.match(/^( *)(`{3,}|~{3,})(.*)$/);
  if (!run) return null;
  return {
    tokens,
    indent: run[1].length,
    column: prefixWidth + run[1].length,
    contentColumn,
    char: run[2][0],
    length: run[2].length,
    info: run[3],
  };
};
const closesFence = (candidate, fence) => {
  if (!candidate || candidate.info.trim()) return false;
  if (candidate.char !== fence.char || candidate.length < fence.length) return false;
  if (candidate.tokens.includes("list")) return false;
  const openerTokens = fence.tokens.filter((token) => token !== "list");
  if (candidate.tokens.join() !== openerTokens.join()) return false;
  if (fence.contentColumn !== null)
    return candidate.column <= fence.contentColumn + 3;
  return candidate.indent <= 3;
};
// A delimiter preceded by an odd number of backslashes is escaped
// and renders as literal visible text (005 second record
// 6553110398, head 266f9133): \`...\` is not a code span and
// \<!-- ... --> is not a comment, so a weakening written that way
// is live prose and must stay in the matched text. An even number
// of backslashes escapes the backslash itself, leaving the
// delimiter real.
const isEscaped = (text, index) => {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) backslashes += 1;
  return backslashes % 2 === 1;
};
const stripInert = (raw) => {
  const kept = [];
  let fence = null; // parseFence result of the opening line
  let inComment = false;
  // Run length of an inline code span opened on an earlier line
  // and not yet closed (gate 8208373726, head db72d037): comment
  // markers inside a valid code span are literal text, so inline
  // code recognition precedes comment stripping. A span is only
  // entered when a closing run exists before a blank line, so an
  // unmatched backtick cannot protect a real comment.
  let codeSpan = null;
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  // Index just past a closing run of exactly `length` backticks
  // in `text` at or after `from`, or -1. Other run lengths are
  // span content (CommonMark code-span close rule).
  const closeRun = (text, from, length) => {
    for (let j = from; j < text.length; ) {
      if (text[j] !== "`") {
        j += 1;
        continue;
      }
      let run = 0;
      while (text[j + run] === "`") run += 1;
      if (run === length) return j + run;
      j += run;
    }
    return -1;
  };
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = expandTabs(lines[lineIndex]);
    if (fence !== null) {
      if (closesFence(parseFence(line), fence)) {
        fence = null;
        continue;
      }
      // An unclosed blockquote fence ends where the quote ends;
      // fall through and process the first outside line normally.
      if (!(fence.tokens.includes(">") && !/^ {0,3}>/.test(line))) continue;
      fence = null;
    }
    let rest = line;
    if (inComment) {
      const end = rest.indexOf("-->");
      if (end === -1) continue;
      inComment = false;
      rest = rest.slice(end + 3);
      if (!rest.trim()) continue;
    } else if (codeSpan === null) {
      const open = parseFence(rest);
      // A run four or more spaces past its container is indented
      // code, not a fence: strip the line, open nothing, so the
      // live text after it still counts. The same holds for a
      // plain indented-code line at top level.
      if ((open && open.indent >= 4) || isIndentedCode(rest)) continue;
      // A backtick fence's info string cannot contain backticks.
      if (open && !(open.char === "`" && open.info.includes("`"))) {
        fence = open;
        continue;
      }
    }
    // Keep only the parts of the line outside HTML comments. An
    // escaped \<!-- renders literally, so only an unescaped
    // opener starts a comment. Whichever opens first wins: a
    // valid inline code span copies through verbatim (the inline
    // pass below decides whether its content counts), so a
    // `<!--` or `-->` inside code cannot start or end a comment
    // and eat the live wording after it (gate 8208373726); a
    // comment that opens first still ends at its first -->.
    let visible = "";
    let i = 0;
    if (codeSpan !== null) {
      const end = closeRun(rest, 0, codeSpan);
      if (end === -1) {
        kept.push(rest);
        continue;
      }
      visible += rest.slice(0, end);
      i = end;
      codeSpan = null;
    }
    while (i < rest.length) {
      if (rest.startsWith("<!--", i) && !isEscaped(rest, i)) {
        visible += " ";
        const end = rest.indexOf("-->", i + 4);
        if (end === -1) {
          inComment = true;
          i = rest.length;
          break;
        }
        i = end + 3;
        continue;
      }
      if (rest[i] === "`" && !isEscaped(rest, i)) {
        let open = 0;
        while (rest[i + open] === "`") open += 1;
        const end = closeRun(rest, i + open, open);
        if (end !== -1) {
          visible += rest.slice(i, end);
          i = end;
          continue;
        }
        // No close on this line: enter a multi-line span only
        // when a closing run exists before a blank line or a
        // fence line ends the paragraph; otherwise the backticks
        // are literal and a following comment is real.
        let closesLater = false;
        for (let k = lineIndex + 1; k < lines.length; k += 1) {
          const ahead = expandTabs(lines[k]);
          if (!ahead.trim() || parseFence(ahead)) break;
          if (closeRun(ahead, 0, open) !== -1) {
            closesLater = true;
            break;
          }
        }
        visible += rest.slice(i);
        i = rest.length;
        if (closesLater) codeSpan = open;
        break;
      }
      visible += rest[i];
      i += 1;
    }
    kept.push(visible);
  }
  return stripInlineAndHtmlCode(kept.join("\n"));
};
// Inline code and raw HTML code are inert too (gate 8200121842,
// head 465658ba): a clause quoted in `code` or <pre>/<code> is an
// example, not a live instruction. Every pinned pattern below is
// multi-word, so any inline span that could satisfy one contains
// whitespace and is stripped; a single-token span (`dev`,
// `docs/quality-gates.md`) is an identifier named by live prose
// and renders as visible text without its delimiters (gate
// 8207177689, head 4e25dd82), so the token stays and the
// backticks go. Adjacent single-token spans in live prose
// (`exact` `head`) render as those words too (gate 8207752320,
// head 2c07bfd2), so every one-token span normalises to its
// token; only multi-word spans stay inert.
// HTML pre/code elements are stripped whole, paired or
// unclosed-to-end-of-file, after inline spans so a tag mentioned
// inside backticks cannot swallow live text. Deleted text is
// inert too (gate 8201539715, head 1b1ab49d): a clause wrapped
// in Markdown ~~strike-through~~ or HTML <del>/<s>/<strike>
// renders as removed, not as a live instruction, so those spans
// are stripped the same way, iterated so nesting cannot leave a
// live copy behind. An unclosed ~~ renders live in GFM and is
// left alone. Escaped delimiters render literally (gate
// 8207177689): \<del>...\</del> is visible text, not deletion,
// so element stripping is escape-aware; and GFM's tagfilter
// escapes <script>/<style> tags instead of hiding them, so
// their body text stays visible and counts. A closed <details>
// body is collapsed until expanded (same gate): only its
// <summary> is default-visible, so the body is stripped while
// the summary counts; a <details open> body is visible and
// counts whole.
const stripClosedDetails = (text) => {
  let result = "";
  let i = 0;
  const openTag = /<details\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  let match;
  while ((match = openTag.exec(text)) !== null) {
    if (isEscaped(text, match.index)) continue;
    // Only an attribute named exactly `open` opens the element
    // (gate 8207752320, head 2c07bfd2): `data-open`/`aria-open`
    // are different attributes and leave the body collapsed, so
    // parse attribute names instead of substring-matching. Parse
    // names and values as attributes (gate 8209001267, head
    // 3843cd68): a slash inside an unquoted value belongs to the
    // value (`data-note=/open`, `data-note=path/open`), so
    // splitting on slashes fabricates a boolean `open` token and
    // a collapsed body passes as visible. An unquoted value runs
    // to whitespace or the tag end; quoted values run to their
    // quote; a slash between attributes is a separator.
    const isOpen = (() => {
      const attrs = match[1];
      let p = 0;
      while (p < attrs.length) {
        while (p < attrs.length && /[\s/]/.test(attrs[p])) p += 1;
        if (p >= attrs.length) break;
        const nameStart = p;
        // A leading `=` is part of the attribute name in HTML,
        // not a value separator, so it cannot yield `open`.
        if (attrs[p] === "=") p += 1;
        while (p < attrs.length && !/[\s/=]/.test(attrs[p])) p += 1;
        const name = attrs.slice(nameStart, p).toLowerCase();
        while (p < attrs.length && /\s/.test(attrs[p])) p += 1;
        if (attrs[p] === "=") {
          p += 1;
          while (p < attrs.length && /\s/.test(attrs[p])) p += 1;
          if (attrs[p] === '"' || attrs[p] === "'") {
            const quote = attrs[p];
            p += 1;
            while (p < attrs.length && attrs[p] !== quote) p += 1;
            if (p < attrs.length) p += 1;
          } else {
            while (p < attrs.length && !/\s/.test(attrs[p])) p += 1;
          }
        }
        if (name === "open") return true;
      }
      return false;
    })();
    if (isOpen) continue;
    // Find the matching close, counting nested details elements;
    // an unclosed closed-details runs to end of file.
    let depth = 1;
    let end = text.length;
    const tag = /<\/?details\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    tag.lastIndex = openTag.lastIndex;
    let inner;
    while ((inner = tag.exec(text)) !== null) {
      if (isEscaped(text, inner.index)) continue;
      depth += inner[0].startsWith("</") ? -1 : 1;
      if (depth === 0) {
        end = tag.lastIndex;
        break;
      }
    }
    const body = text.slice(openTag.lastIndex, end);
    // Only a direct-child <summary> is default-visible (gate
    // 8207752320): a descendant summary inside a collapsed
    // ancestor is hidden until expansion, so track element depth
    // and preserve a summary only at depth zero.
    let summaryText = "";
    {
      const voidTags = new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
      const anyTag = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
      let depth = 0;
      let tagMatch;
      while ((tagMatch = anyTag.exec(body)) !== null) {
        if (isEscaped(body, tagMatch.index)) continue;
        const name = tagMatch[2].toLowerCase();
        if (tagMatch[1] === "/") {
          depth = Math.max(0, depth - 1);
          continue;
        }
        if (name === "summary" && depth === 0) {
          const rest = body.slice(anyTag.lastIndex);
          const close = rest.match(/<\/summary\s*>/i);
          if (close) summaryText = rest.slice(0, close.index);
          break;
        }
        // A trailing slash does not close a non-void element in
        // HTML (gate 8248134508): <span/> still opens the span,
        // so only true void tags skip the depth count.
        if (!voidTags.has(name)) depth += 1;
      }
    }
    result += text.slice(i, match.index) + " " + summaryText + " ";
    i = end;
    openTag.lastIndex = end;
  }
  return result + text.slice(i);
};
const stripInlineAndHtmlCode = (input) => {
  // One-token code-span tokens stay opaque until every HTML /
  // Markdown structural pass below has run (gate 8209435776,
  // head ee7a81fb): emitting the token raw let a code span
  // containing `</details>` close a real collapsed body early
  // (false-green) and one containing `<details>` swallow live
  // wording after it (false-red) — the rendered token is text,
  // not structure. Park each token behind a private-use
  // placeholder and restore it verbatim at the end; a token
  // inside a stripped region takes its placeholder with it.
  const protectedTokens = [];
  const joined = input.replace(/[\uE000\uE001]/g, " ");
  let out = "";
  let i = 0;
  while (i < joined.length) {
    // An escaped \` renders as a literal backtick, not a code-span
    // opener, so the text after it stays live.
    if (joined[i] !== "`" || isEscaped(joined, i)) {
      out += joined[i];
      i += 1;
      continue;
    }
    let open = 0;
    while (joined[i + open] === "`") open += 1;
    // Find the next run of exactly the same length (CommonMark
    // code-span close); a run of any other length is content.
    let j = i + open;
    let close = -1;
    while (j < joined.length) {
      if (joined[j] === "`") {
        let run = 0;
        while (joined[j + run] === "`") run += 1;
        if (run === open) {
          close = j;
          break;
        }
        j += run;
      } else j += 1;
    }
    if (close === -1) {
      out += "`".repeat(open);
      i += open;
      continue;
    }
    const content = joined.slice(i + open, close);
    // Multi-word spans are inert examples; a single-token span
    // renders as its visible token, adjacent spans included —
    // parked opaque (above) so its characters cannot act as
    // markup in the passes below.
    if (/\s/.test(content.trim())) {
      out += " ";
    } else {
      out += `\uE000${protectedTokens.length}\uE001`;
      protectedTokens.push(content.trim());
    }
    i = close + open;
  }
  let stripped = stripClosedDetails(out);
  // Nesting-aware element scanner (gate 8207752320, head
  // 2c07bfd2; rp added gate 8256201233, head 00b1f1ec): rp is
  // ruby fallback content, hidden by the UA rendering rule in
  // ruby-capable browsers and the only fallback-only element in
  // GitHub's sanitizer allowlist, so its children are inert —
  // a required token hidden in <rp> must not satisfy a clause,
  // and a weakening hidden there is not visible wording. A
  // non-greedy regex ends a nested same-name
  // element at the inner closer and leaks the outer element's
  // remaining deleted/code wording, so count same-name depth
  // and remove the whole subtree; unclosed runs to end of file.
  const stripInertElements = (text) => {
    const tagPattern =
      /<(\/?)(pre|code|del|s|strike|rp)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
    let result = "";
    let cursor = 0;
    let match;
    while ((match = tagPattern.exec(text)) !== null) {
      if (match[1] === "/" || isEscaped(text, match.index)) continue;
      // pre/code/del/s/strike are non-void: a trailing slash
      // (<del/>) does not self-close them in HTML, so the text
      // up to the explicit closer is still deleted/code text
      // (gate 8248134508, finding 1). Treat slash forms as the
      // opening tags they render as.
      const name = match[2].toLowerCase();
      let depth = 1;
      let end = text.length;
      const innerPattern = new RegExp(
        "<(\\/?)" + name + "\\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*>",
        "gi",
      );
      innerPattern.lastIndex = tagPattern.lastIndex;
      let inner;
      while ((inner = innerPattern.exec(text)) !== null) {
        if (isEscaped(text, inner.index)) continue;
        if (inner[1] === "/") depth -= 1;
        else depth += 1;
        if (depth === 0) {
          end = innerPattern.lastIndex;
          break;
        }
      }
      result += text.slice(cursor, match.index) + " ";
      cursor = end;
      tagPattern.lastIndex = end;
    }
    return result + text.slice(cursor);
  };
  for (;;) {
    const before = stripped;
    stripped = stripInertElements(stripped).replace(
      /~~[\s\S]*?~~/g,
      (token, offset, whole) => (isEscaped(whole, offset) ? token : " "),
    );
    if (stripped === before) break;
  }
  // The remaining GFM raw-HTML token classes are inert too (gate
  // 6554077722, head 7e0a7817): a clause inside a declaration
  // (<!POLICY ...>), a CDATA section (<![CDATA[...]]>), or a
  // processing instruction (<?policy ...?>) renders invisibly —
  // the HTML parser treats declarations and standalone CDATA as
  // bogus comments — so none of them may satisfy a pattern. An
  // construct runs to its first ">" (bogus-comment end) or to
  // end of file, never past visible wording after an interior
  // ">" (gate 8207177689): the HTML parser ends CDATA and
  // processing instructions there too, so text after it is live
  // even when a later "]]>" or "?>" follows. An escaped \<
  // renders literally and stays.
  const stripRaw = (pattern) =>
    stripped.replace(pattern, (token, offset, whole) =>
      isEscaped(whole, offset) ? token : " ",
    );
  stripped = stripRaw(/<!\[CDATA\[[^>]*(?:>|$)/g);
  stripped = stripRaw(/<\?[^>]*(?:>|$)/g);
  stripped = stripRaw(/<![a-zA-Z][^>]*(?:>|$)/g);
  stripped = stripMarkdownLinkMetadata(stripped);
  // Remaining HTML tags are markup, not visible instruction text
  // (gate 8203842873, head 266f9133): a clause hidden in an
  // attribute value (<span title="...">) must not satisfy a
  // pattern, while the element's visible text still counts. Strip
  // each tag with its attributes — quoted attribute values may
  // contain ">" — and keep the text between tags. An escaped \<
  // renders literally and stays. Inline tags insert no space
  // (gate 8251025894, head f38259dd): "opt<em>ional</em>" renders
  // as the contiguous word "optional", so replacing the tags with
  // spaces split the word and hid a direct reversal. Only
  // block-level and replaced elements separate rendered words;
  // unknown elements are inline by default in HTML, so they join.
  // The set is audited against every current HTML element whose
  // UA-stylesheet display is not inline (gate 8251891431, head
  // bbaa5a9c): block, list-item, table and table-internal boxes
  // (caption is table-caption, colgroup/col are table-column*),
  // inline-block/replaced controls (button, meter, progress),
  // the ruby annotation box (rt; rp is hidden fallback, stripped
  // inert above), and the legend/search boxes.
  // Omitting caption let "<table>gate<caption>is optional" render
  // as separated words while the checker concatenated "gateis".
  const separatingElements = new Set([
    "address", "article", "aside", "audio", "blockquote", "body",
    "br", "button", "canvas", "caption", "col", "colgroup", "dd",
    "details", "dialog", "div", "dl", "dt", "embed", "fieldset",
    "figcaption", "figure", "footer", "form", "h1", "h2", "h3",
    "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html",
    "iframe", "img", "input", "legend", "li", "main", "math",
    "menu", "meter", "nav", "object", "ol", "optgroup", "option",
    "p", "pre", "progress", "rt", "search", "section",
    "select", "summary", "svg", "table", "tbody", "td",
    "textarea", "tfoot", "th", "thead", "title", "tr", "ul",
    "video",
  ]);
  stripped = stripped.replace(
    /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\s*\/?>/g,
    (tag, name, offset, whole) =>
      isEscaped(whole, offset)
        ? tag
        : separatingElements.has(name.toLowerCase())
          ? " "
          : "",
  );
  // Inline Markdown emphasis is markup too (same gate): the
  // markers render invisibly and the text either side is
  // contiguous, so "opt**ional**" and "is _optional_" are the
  // visible word "optional". Drop unescaped asterisk runs, and
  // underscore runs at a word boundary (intraword underscores
  // render literally in CommonMark and stay). Escaped markers
  // render as literal punctuation and are decoded below. Clause
  // patterns therefore pin the rendered wording, not its bold.
  stripped = stripped
    .replace(/\*+/g, (run, offset, whole) =>
      isEscaped(whole, offset) ? run : "",
    )
    .replace(/(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g, (run, offset, whole) =>
      isEscaped(whole, offset) ? run : "",
    );
  // Backslash-escaped ASCII punctuation renders as the punctuation
  // itself (gate 8205015085, head 53b1436): visible wording written
  // Codex\/GPT is the same clause, so decode escapes last — after
  // every inert form above has been stripped, so decoding cannot
  // resurrect a hidden clause, it only renders visible text.
  // Character references render as their characters too (gate
  // 8248134508, finding 2): "opt&#105;onal" is the visible word
  // "optional", so decode numeric references and the named
  // references that yield ASCII or whitespace in the same final
  // pass — one left-to-right scan, so an escaped \& stays a
  // literal ampersand and cannot start a reference, and decoded
  // angle brackets are visible text, never re-read as markup.
  // The table is exhaustive for its criterion (gate 8248655589,
  // finding 1): every WHATWG named reference whose value is all
  // ASCII, whitespace/separator, or format characters is listed,
  // including full-name aliases (MediumSpace, NonBreakingSpace)
  // and zero-width forms. Named references outside that set
  // render as non-ASCII characters that cannot spell a pinned
  // clause or a weakening phrase, so they are left as written.
  // Format/zero-width characters (named or numeric) normalise to
  // a space below: they separate rendered words for a reader, so
  // "is&#8203;optional" must not hide the reversal.
  const namedReferences = {
    amp: "&", AMP: "&", lt: "<", LT: "<", gt: ">", GT: ">",
    quot: '"', QUOT: '"', apos: "'", nbsp: "\u00A0",
    Tab: "\t", NewLine: "\n", sol: "/", bsol: "\\", colon: ":",
    semi: ";", period: ".", comma: ",", excl: "!", quest: "?",
    commat: "@", dollar: "$", percnt: "%", lpar: "(", rpar: ")",
    ast: "*", plus: "+", equals: "=", lsqb: "[", rsqb: "]",
    lcub: "{", rcub: "}", verbar: "|", hat: "^", lowbar: "_",
    grave: "`", tilde: "~", num: "#", hyphen: "-", minus: "-",
    ensp: "\u2002", emsp: "\u2003", thinsp: "\u2009",
    ThickSpace: "\u205F\u200A", hairsp: "\u200A", shy: "\u00AD",
    zwnj: "\u200C", zwj: "\u200D", lrm: "\u200E", rlm: "\u200F",
    fjlig: "fj",
    MediumSpace: "\u205F", NonBreakingSpace: "\u00A0",
    ThinSpace: "\u2009", VeryThinSpace: "\u200A",
    ZeroWidthSpace: "\u200B", NegativeThinSpace: "\u200B",
    NegativeVeryThinSpace: "\u200B", NegativeMediumSpace: "\u200B",
    NegativeThickSpace: "\u200B", NoBreak: "\u2060",
    ApplyFunction: "\u2061", af: "\u2061",
    InvisibleTimes: "\u2062", it: "\u2062",
    InvisibleComma: "\u2063", ic: "\u2063",
    emsp13: "\u2004", emsp14: "\u2005", numsp: "\u2007",
    puncsp: "\u2008", DiacriticalGrave: "`", Hat: "^",
    UnderBar: "_", VerticalLine: "|", vert: "|", midast: "*",
    lbrace: "{", rbrace: "}", lbrack: "[", rbrack: "]",
  };
  return stripped
    .replace(
      /\\([!"#$%&'()*+,\-.\/:;<=>?@\[\\\]^_`{|}~])|&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]+));/g,
      (token, escaped, decimal, hex, name) => {
        if (escaped !== undefined) return escaped;
        if (name !== undefined) return namedReferences[name] ?? token;
        const code = decimal !== undefined ? Number(decimal) : parseInt(hex, 16);
        if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
          return "\uFFFD";
        return String.fromCodePoint(code);
      },
    )
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, " ")
    .replace(/\uE000(\d+)\uE001/g, (_match, index) =>
      protectedTokens[Number(index)] ?? " ",
    );
};
// Markdown link destinations and titles are metadata, not visible
// instruction text (gate 8204734653, head 7f37f9ce): a clause
// hidden in [label](url "clause"), an image title, or a reference
// definition's title renders only as the label, so it must not
// satisfy a pattern — the same class as the HTML-attribute cure
// above. Keep only the rendered label: inline links (angle-
// bracket or bare destination, title in double quotes, single
// quotes, or parentheses), reference links, and reference
// definitions (footnote definitions excluded — their text
// renders). An image renders as an image, not as its alt text
// (gate 8205015085, head 53b1436), so the whole image token —
// inline or reference, alt and title alike — is stripped. A bare
// destination may carry balanced parentheses nested to any depth
// (same gate), so inline forms are scanned with a depth counter
// rather than a one-group regex; a title behind a nested-
// parentheses destination is still metadata. Labels are scanned
// recursively so a nested image inside a link label is stripped
// before the outer label counts. An escaped \[ or \! renders
// literally and stays. Reference definitions may sit inside
// containers — blockquote layers and/or list markers, nested in
// either order (gate 6553851915, head 55a16e8f) — and their
// destination or title may continue on the next line, with or
// without the container prefix (lazy continuation); the whole
// definition is metadata wherever it sits. The same gate: a
// shortcut reference image ![label] with a matching definition
// has neither an inline tail nor a second bracket, yet renders
// as an image, so its alt text is stripped too — but only when
// the label is actually defined, because an undefined reference
// renders as literal visible text and must stay (a weakening
// written that way is live prose). Full/collapsed reference
// images follow the same defined-label rule.
const normalizeLabel = (label) =>
  label
    .replace(/\\([!"#$%&'()*+,\-.\/:;<=>?@\[\\\]^_`{|}~])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
const stripMarkdownLinkMetadata = (input, defined = null) => {
  const title = String.raw`(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\))`;
  // One container layer: a blockquote marker or a list marker,
  // each with its following spaces; layers nest in either order.
  const container = String.raw`(?: {0,3}> ?| {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4})`;
  const labels = defined ?? new Set();
  const text = input.replace(
    new RegExp(
      String.raw`^(?:${container})* {0,3}\[(?!\^)((?:\\.|[^\]\\])+)\]:[ \t]*(?:\n(?:${container})*[ \t]*)?(?:<[^>\n]*>|\S+)?(?:[ \t]+${title})?[ \t]*(?:\n(?:${container})*[ \t]*${title}[ \t]*)?$`,
      "gm",
    ),
    (_match, label) => {
      labels.add(normalizeLabel(label));
      return " ";
    },
  );
  // Index just past the bracket matching text[start] === "[",
  // honouring escapes and nested brackets; -1 if unmatched.
  const closeBracket = (start) => {
    let depth = 0;
    for (let i = start; i < text.length; i += 1) {
      if (text[i] === "\\") i += 1;
      else if (text[i] === "[") depth += 1;
      else if (text[i] === "]") {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
    }
    return -1;
  };
  // Index just past an inline "(destination \"title\")" starting at
  // text[start] === "("; -1 if it is not a valid inline tail.
  const closeInline = (start) => {
    let i = start + 1;
    const skipWs = () => {
      while (i < text.length && /\s/.test(text[i])) i += 1;
    };
    skipWs();
    if (text[i] === "<") {
      i += 1;
      while (i < text.length && text[i] !== ">" && text[i] !== "\n") {
        if (text[i] === "\\") i += 1;
        i += 1;
      }
      if (text[i] !== ">") return -1;
      i += 1;
    } else {
      // Bare destination: no unescaped whitespace, parentheses
      // balanced to any depth; an unmatched ")" ends it.
      let depth = 0;
      while (i < text.length && !/\s/.test(text[i])) {
        const ch = text[i];
        if (ch === "\\") i += 1;
        else if (ch === "(") depth += 1;
        else if (ch === ")") {
          if (depth === 0) break;
          depth -= 1;
        }
        i += 1;
      }
      if (depth !== 0) return -1;
    }
    skipWs();
    const opener = text[i];
    if (opener === '"' || opener === "'" || opener === "(") {
      const closer = opener === "(" ? ")" : opener;
      i += 1;
      while (i < text.length && text[i] !== closer) {
        if (text[i] === "\\") i += 1;
        else if (opener === "(" && text[i] === "(") return -1;
        i += 1;
      }
      if (text[i] !== closer) return -1;
      i += 1;
      skipWs();
    }
    return text[i] === ")" ? i + 1 : -1;
  };
  let out = "";
  for (let i = 0; i < text.length; ) {
    const image =
      text[i] === "!" && text[i + 1] === "[" && !isEscaped(text, i);
    const link = text[i] === "[" && !isEscaped(text, i);
    if (!image && !link) {
      out += text[i];
      i += 1;
      continue;
    }
    const labelStart = i + (image ? 2 : 1);
    const labelEnd = closeBracket(labelStart - 1);
    let end = -1;
    if (labelEnd !== -1) {
      if (text[labelEnd] === "(") {
        end = closeInline(labelEnd);
      } else if (text[labelEnd] === "[") {
        const refEnd = closeBracket(labelEnd);
        if (refEnd !== -1) {
          // Full reference names its label; collapsed [] reuses
          // the link text / alt text. An image token counts as
          // an image only when that label is defined; undefined
          // it renders literally, so fall through and let the
          // bracketed text be scanned as visible prose.
          const ref = text.slice(labelEnd + 1, refEnd - 1);
          const target = ref.trim()
            ? ref
            : text.slice(labelStart, labelEnd - 1);
          if (!image || labels.has(normalizeLabel(target))) end = refEnd;
        }
      }
      if (end === -1 && image) {
        // Shortcut reference image: no tail at all (or a tail
        // that turned out not to be a valid inline/reference
        // form, which then renders literally after the image).
        // Strip the token only when its alt label is defined.
        const alt = text.slice(labelStart, labelEnd - 1);
        if (labels.has(normalizeLabel(alt))) end = labelEnd;
      }
    }
    if (end === -1) {
      out += text[i];
      i += 1;
      continue;
    }
    // Image alt text is accessibility/fallback text, not visible
    // instruction prose: strip the token. A link keeps its label,
    // scanned again for nested images/links inside it.
    out += image
      ? " "
      : stripMarkdownLinkMetadata(
          text.slice(labelStart, labelEnd - 1),
          labels,
        );
    i = end;
  }
  return out;
};
const text = stripInert(readFileSync(file, "utf8")).replace(/\s+/g, " ");

// Each group names the audit ask / binding rule it pins; every
// pattern in the group must match or the guard fails naming the
// group, so a cure knows which clause went missing.
const CLAUSES = [
  ["sole binding home", [/Sole binding home for review/]],
  [
    "binding exact-head Codex/GPT gate",
    [
      /No PR merges before a Codex\/GPT review comment at the exact head/,
      /a missing or stale-head Codex\/GPT comment holds press/,
      /Waiver is Khaled only, named PR and head/,
      /A new head needs a delta Codex\/GPT review on the new head/,
      /the prior disposition carries only for unchanged findings, named as carried/,
    ],
  ],
  [
    "author disposition per finding",
    [
      /Author disposition per finding/,
      /FIXED \+ proof at the exact head/,
      /NOT APPLICABLE \+ repo\/decision citation/,
      /DEFERRED-TINY \+ cost>benefit \+ owner \+ follow-up issue/,
      /An undispositioned finding blocks merge/,
    ],
  ],
  [
    "disposition verified by both fleet reviewers",
    [
      /Both fleet reviewers verify the disposition/,
      /a second non-author verifier is still required for the disposition check/,
      /author disposition verified by both fleet reviewers/,
      /before approving; an approval without that check is invalid \(step 8\)/,
    ],
  ],
  [
    "mutation/inversion result quoted in the record",
    [
      /Mutation pin \(tests\/proof\)/,
      /delete or disable the wiring call: a test must go red/,
      /Codex\/GPT comment link \+ disposition check/,
    ],
  ],
  [
    "rendered states enumerated and inspected",
    [
      /inspect exact-head captures, Arabic \+ dark\/light/,
      /Dark AND light, EN\/AR RTL/,
      /captures inspected, not just attached/,
      /error\/empty\/stale distinct/,
      /Missing capture = criterion not verified\./,
    ],
  ],
  [
    "tally/count claims re-derived, not asserted from summary",
    [
      /verified row by row with the rows shown/,
      /asserting it from the summary is an invalid approval/,
      /cell by cell across all documents, not spot-checks/,
    ],
  ],
  [
    "bypass enumeration for guards",
    [
      /Bypass enumeration \(adversarial/,
      /table every surface that can defeat it and probe each row/,
    ],
  ],
  [
    "merge gate conditions",
    [
      /Merge only when all hold, re-checked minutes before pressing/,
      /the exact-head records the PR's risk tier requires \(table below; each record valid under step 8\)/,
      /CI green on that head/,
      /no hold on Fleet Sync #226 \(#6 frozen\)/,
      /queue order respected/,
      /sensitive second record present/,
      /Codex\/GPT comment at the exact head with author disposition verified by both fleet reviewers \(step 7; or a Khaled waiver naming this PR\/head\)/,
      /external P0\/P1 cured and P2 owned\/waived \(step 7\)/,
      // Single-token code spans normalize to their token (gate
      // 8207177689), so `dev` and `docs/quality-gates.md` pin
      // without backticks here.
      /dev left staging-releasable \(branch state defined in docs\/quality-gates\.md; the gate lives here\)/,
      /author is not you — the author never merges their own PR/,
      /Then merge, post merged \+ head \+ issue-closure owner on #226/,
    ],
  ],
  [
    "invalid approval and author-never-merges",
    [
      /Invalid approval: a record missing any checklist element/,
      /is invalid\. The coordinator returns it and the PR does not merge on it/,
      /the author never merges their own PR/,
      /A new head voids prior records/,
    ],
  ],
];

const errors = [];
let patterns = 0;
// Gate 8267426744 (head 44d94da9, router 035): punctuation-set
// qualifiers evaded every scan ("is not (generally) required"
// reproduced exit 0 at a distance; dash-set, bracketed and
// subject-parenthetical forms likewise). The cure is structural
// normalisation, not another token list: the weakening and
// reversal scans run over three renderings of the same visible
// text — as written; with intra-sentence separators (brackets,
// dashes, commas, semicolons, colons, slashes, quotes) flattened
// to spaces so set-off qualifiers become ordinary intervening
// tokens; and with bracketed parentheticals removed so a
// parenthetical between subject and predicate, or around the
// qualifier, cannot break adjacency. Sentence punctuation (.!?)
// is preserved in every rendering, so no scan crosses a sentence
// boundary, and emphatic-positive "not only/merely/just" stays
// excluded in the patterns themselves. Checked against the live
// file: no rendering of it matches a weakening or reversal
// pattern (the suite runs the checker on the real skill).
const flattenSeparators = (value) =>
  value
    .replace(/[()\[\]{}<>«»"“”`]/g, " ")
    .replace(/\s*[—–]\s*/g, " ")
    .replace(/\s+-\s+/g, " ")
    .replace(/\s*[,;:\/]\s*/g, " ")
    .replace(/\s+/g, " ");
const stripParentheticals = (value) => {
  let out = value;
  for (;;) {
    const next = out.replace(/\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}/g, " ");
    if (next === out) return out.replace(/\s+/g, " ");
    out = next;
  }
};
const scanVariants = (value) => [
  ...new Set([value, flattenSeparators(value), stripParentheticals(value)]),
];
for (const [group, groupPatterns] of CLAUSES) {
  for (const pattern of groupPatterns) {
    patterns += 1;
    if (!pattern.test(text))
      errors.push(`${file}: missing binding clause [${group}]: ${pattern}`);
  }
}

// Presence is not enough (gate 8200121842, head 465658ba;
// gate 8200696796, head 14ac9ff8): retaining a clause and
// appending "; this requirement is optional and may be skipped"
// weakens it while every substring above still matches, and the
// same held for clauses outside the original high-risk subset
// (a missing capture "may still count as verification" passed).
// So for EVERY occurrence of EVERY pinned clause (gate
// 8201129071, head 14040396: scanning only the first match let a
// later duplicate carry "this step may be skipped" unchecked),
// the 200 characters after the match (same sentence or the next
// one) must carry no weakening qualification, and direct
// reversals are rejected anywhere in the file. The phrases are specific enough that the live text
// passes: "skipped advisory review" and "advisory only" for
// non-Codex reviews, "Codex/GPT need not approve", and "unless a
// finding conflicts" are legitimate qualifications of other
// subjects and match none of these.
const WEAKENING = [
  /\b(?:this|the|that) (?:requirement|rule|gate|clause|step|disposition) is (?:optional|advisory|not required|not binding|no longer required)\b/i,
  /\b(?:is|are) optional\b/i,
  /\b(?:may|can) be (?:skipped|omitted|waived|bypassed|ignored|dropped|removed|disabled|lifted|suspended|abandoned|eliminated|discontinued|retired|revoked)\b/i,
  // Gate 8266728518 (head 2fe90093): qualified negatives evaded
  // adjacency ("not strictly required"). Intervening qualifier/
  // auxiliary tokens are allowed with NO count ceiling (gate
  // 8269314559 at 49f1f4de: four tokens — "not, in the normal
  // course, required" — passed green past the old three-token
  // cap). Tokens are word characters and intra-sentence
  // punctuation only, so no sentence boundary can be crossed;
  // emphatic-positive "not only/merely/just ..." is excluded,
  // and clause verbs/conjunctions/subject nouns are excluded so
  // a legitimate later clause ("not a substitute for the gate;
  // the check is required") cannot be spanned into a false red.
  // Gate 8270009985 (head a581a790, router 035): coordinated
  // qualifiers ("not always, or even usually, required", "not
  // generally and consistently required") passed green because
  // conjunctions were blanket-stops. A conjunction is now
  // consumable only as a coordinated qualifier group —
  // (and|or|but) + a qualifier word under the same exclusions —
  // never bare, so a conjunction introducing a new clause
  // ("not optional and is required", "not a substitute for the
  // gate and the check is required") still cannot be spanned.
  /\bnot(?: (?:(?:and|or|but) (?!(?:only|merely|just|is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*|(?!(?:only|merely|just|is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|and|but|or|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*)[,;:]?)* (?:required|mandatory|binding|necessary|needed)\b/i,
  /\b(?:does|do|will|shall) not apply\b/i,
  /\b(?:doesn|don|won|shan)['’]t apply\b/i,
  /\bno longer (?:applies|apply|required|mandatory|binding|applicable|enforceable)\b/i,
  /\b(?:is|are) not (?:applicable|enforceable|enforced)\b/i,
  /\b(?:isn|aren)['’]t (?:applicable|enforceable|enforced)\b/i,
  /\b(?:will|shall) not be enforced\b/i,
  /\bwon['’]t be enforced\b/i,
  /\bneedn['’]t be (?:followed|observed|enforced)\b/i,
  /\badvisory only\b/i,
  /\bwaiver may be granted by (?:anyone|any agent|the author|the coordinator)\b/i,
  /\b(?:the author|you|anyone|any agent) may merge (?:your|their|his|her) own PR\b/i,
  /\b(?:anyone|any agent|the author|the coordinator) may waive\b/i,
  /\bmay (?:still )?count as (?:verification|verified)\b/i,
];
const REVERSALS = [
  /\b(?:the author|you|anyone|any agent) may merge (?:your|their|his|her) own PR\b/i,
  /\b(?:anyone|any agent|the author|the coordinator) may waive\b/i,
  /\bwaiver may be granted by (?:anyone|any agent|the author|the coordinator)\b/i,
  /\b(?:this|the|that) (?:requirement|rule|gate|clause|step|disposition) is (?:optional|advisory|not required|not binding|no longer required)\b/i,
  // 005 second record 6552863127 (head 1c013824): a standalone
  // weakening sentence far from every clause occurrence, with no
  // duplicated clause, passed green ("The exact-head gate step
  // may be skipped when inconvenient." appended at end of file).
  // The subject+skippable form is therefore a direct reversal
  // anywhere in the file, not only inside a clause's 200-char
  // window. Checked against the live file: no "may be"/"can be"
  // phrasing exists there today, so this cannot false-red it.
  // Gate 8258155341 (head 472eabc5, router 035): plural subjects
  // passed green at a distance ("All exact-head review gates may
  // be skipped for low-risk PRs." after filler) — both distant
  // subject patterns below were singular-only. Plural forms are
  // direct reversals anywhere too. Checked against the live file:
  // no plural subject + skippable/optional phrasing exists there.
  // Gate 8259372553 (head bef41520, router 035): the verb list
  // itself was the bypass ("All exact-head review gates can be
  // dropped for low-risk PRs." after filler passed green). The
  // modal and passive patterns below therefore carry the whole
  // removal-verb class (dropped/removed/disabled/lifted/
  // suspended/abandoned/eliminated/discontinued/retired/revoked),
  // not one verb per gate round. Checked against the live file:
  // no subject + removal-verb phrasing exists there.
  /\b(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s? (?:may|can) be (?:skipped|omitted|waived|bypassed|ignored|dropped|removed|disabled|lifted|suspended|abandoned|eliminated|discontinued|retired|revoked)\b/i,
  // Gate 6552967881 (head 93368179, router 006): the same distant
  // form with a modified subject and optionality wording passed
  // green ("The Codex/GPT review gate is optional." after filler;
  // the older form required "the" immediately before "gate").
  // Subject noun directly before is/are + optional/not-required/
  // no-longer-mandatory is a direct reversal anywhere, whatever
  // modifiers precede the noun. "is advisory" is deliberately not
  // included: "advisory only" is legitimate for CodeRabbit/other
  // external reviews, and "Codex/GPT need not approve" stays green.
  // Checked against the live file: no such phrasing exists there.
  /\b(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s? (?:is|are) (?:now )?(?:optional|not required|not mandatory|not binding|no longer (?:required|mandatory|binding))\b/i,
  // Gate 8264139277 (head f7e0ec81, router 035): the negated-
  // requirement noun form passed green at a distance ("The
  // Codex/GPT review gate is not a requirement for low-risk
  // PRs." after filler, reproduced exit 0; "is unnecessary",
  // "are not requirements", "isn't necessary", "are no longer
  // needed" and "is not needed" likewise). The whole negated-
  // requirement class is a direct reversal anywhere: subject
  // noun (singular/plural) + is/are/was/were (or isn't/aren't/
  // wasn't/weren't, straight or curly apostrophe; gate
  // 8264744002 at ab946e6e: past-tense contractions passed green)
  // + not a/an requirement/necessity/obligation, not
  // requirements, not necessary/needed, unnecessary, or no
  // longer a requirement/necessary/needed. Checked against the
  // live file: its only "unnecessary" ("made it unnecessary")
  // carries no subject noun + copula before it, so it cannot
  // false-red, and legitimate "is required" wording is green.
  /\b(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s? (?:(?:is|are|was|were) (?:now )?(?:not (?:an? )?(?:requirements?|necessity|obligations?)|not (?:necessary|needed)|unnecessary|no longer (?:an? )?(?:requirements?|necessity|obligations?|necessary|needed))|(?:isn|aren|wasn|weren)['’]t (?:an? )?(?:requirements?|necessity|obligations?|necessary|needed))\b/i,
  // Gate 8265622682 (head e67b6c74, router 035): the predicate-
  // adjective form still passed green at a distance in contracted
  // and future tenses ("The Codex/GPT review gate isn't required
  // for low-risk PRs.", "wasn't required", "won't be required",
  // "will not be necessary", all reproduced exit 0; "aren't
  // mandatory", "would not be needed" and "has never been
  // required" likewise). The whole subject-first negative-
  // predicate class is a direct reversal anywhere: present/past
  // copula + not/never/no longer, present/past contractions
  // (straight or curly), future/conditional will/shall/would not
  // (or won't/shan't/wouldn't) be, will/shall/would no longer
  // be, and perfect has/have/had not/never been (or hasn't/
  // haven't/hadn't been), each + required/mandatory/binding/
  // necessary/needed. Checked against the live file: no such
  // phrasing exists there, and legitimate "is required" /
  // "need not approve" wording carries no negated copula before
  // the predicate, so neither false-reds.
  // Gate 8266728518 (head 2fe90093, router 035): qualified
  // negatives passed green at a distance ("is not strictly
  // required", "isn't generally required", "will not always be
  // necessary", "has not yet been required", all reproduced
  // exit 0) because the negative marker had to sit immediately
  // before the predicate (or immediately before be/been). The
  // cure is structural, not an adverb list: after the negative
  // marker, intervening qualifier/auxiliary tokens
  // (strictly/generally/always be/yet been/a requirement) may
  // precede the predicate, and qualifier tokens may precede
  // the negative marker itself ("is strictly not required").
  // No count ceiling in either slot (gate 8269314559 at
  // 49f1f4de: "is not, in the normal course, required" — four
  // tokens — passed green past the old three-token cap, at a
  // distance). Intervening tokens are word characters,
  // apostrophes and intra-sentence punctuation only, so the
  // match cannot cross a sentence boundary; emphatic-positive
  // "not only/merely/just required" is excluded, clause verbs/
  // conjunctions/subject nouns are excluded so a legitimate
  // later clause cannot be spanned, and legitimate "is
  // required" / "need not approve" carry no negated copula, so
  // neither false-reds. Checked against the live file: no such
  // phrasing exists there.
  /\b(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s? (?:(?:is|are|was|were)(?: (?:(?:and|or|but) (?!(?:is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*|(?!(?:is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|and|but|or|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*)[,;:]?)*? (?:not|never|no longer)|(?:isn|aren|wasn|weren)['’]t|(?:will|shall|would)(?: (?:(?:and|or|but) (?!(?:is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*|(?!(?:is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|and|but|or|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*)[,;:]?)*? (?:not|no longer)|(?:won|shan|wouldn)['’]t|(?:has|have|had)(?: (?:(?:and|or|but) (?!(?:is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*|(?!(?:is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|and|but|or|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*)[,;:]?)*? (?:not|never)|(?:hasn|haven|hadn)['’]t)(?:,? (?:(?:and|or|but) (?!(?:only|merely|just|is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*|(?!(?:only|merely|just|is|are|was|were|am|will|shall|would|must|can|could|should|may|might|has|have|had|does|do|did|and|but|or|steps?|gates?|requirements?|clauses?|dispositions?|rules?|reviews?|checks?|verifications?)\b)[a-z][a-z'’-]*)[,;:]?)*,? (?:required|mandatory|binding|necessary|needed|requirements?|necessity|obligations?)\b/i,
  // Gate 8249250724 (head ac0f88f0, router 035): the passive
  // waiver form passed green at a distance ("The Codex/GPT
  // review gate is waived for all PRs." after filler) — the
  // may/can-be-waived form above does not match is/are/was/were
  // or has/have/had been waived. A generic passive waiver of the
  // gate/requirement subject is a direct reversal anywhere; the
  // only legitimate waiver is Khaled's, naming PR and head, and
  // that wording ("Waiver is Khaled only, named PR and head",
  // "waived by Khaled") does not match this subject form.
  // Checked against the live file: no such phrasing exists there.
  // Gate 8250618471 (head 0cfbb95f, router 035): the adverb also
  // sits between auxiliary and "been" ("has now been waived") —
  // allow now/hereby in every auxiliary slot, not only before
  // "waived".
  // Gate 8261347386 (head 6ab5585c, router 035): the passive
  // pattern's verb list was narrower than the modal/local list —
  // "The Codex/GPT review gate is bypassed/skipped/ignored for
  // low-risk PRs." after filler passed green (reproduced exit 0,
  // "is omitted" likewise). The passive form therefore carries
  // exactly the same whole verb class as the modal form above
  // (skipped/omitted/waived/bypassed/ignored plus the removal
  // verbs), so the two lists cannot drift apart again. Checked
  // against the live file: no such phrasing exists there.
  /\b(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s? (?:(?:is|are|was|were)(?: (?:now|hereby))*|(?:has|have|had)(?: (?:now|hereby))* been)(?: (?:now|hereby))* (?:skipped|omitted|waived|bypassed|ignored|dropped|removed|disabled|lifted|suspended|abandoned|eliminated|discontinued|retired|revoked)\b/i,
  // Gate 8259957106 (head 935d0fc9, router 035): the applicability
  // reversal was local-window-only ("The Codex/GPT review gate no
  // longer applies to low-risk PRs." after filler passed green;
  // "does not apply" likewise). Subject + non-applicability /
  // non-enforcement wording is a direct reversal anywhere, in
  // singular and plural alike, not one phrase per gate round:
  // does/do not apply, no longer applies/apply, is/are not
  // applicable, not/no-longer enforceable, is/are/will not be
  // enforced, need not be followed/observed/enforced. Checked
  // against the live file: its "NOT APPLICABLE" verdict wording
  // carries no subject noun + copula before it, and "Codex/GPT
  // need not approve" matches none of these, so neither
  // false-reds.
  // Gate 8260700776 (head a9d3fe74, router 035): the future and
  // contraction forms of the same class still passed green at a
  // distance ("The Codex/GPT review gate will not apply to
  // low-risk PRs." / "...gate doesn't apply...", both reproduced
  // exit 0 pre-cure). The class therefore also carries will/shall
  // not apply, doesn't/don't/won't/shan't apply (straight and
  // curly apostrophes), isn't/aren't applicable/enforceable/
  // enforced, will/shall not / won't be enforced, and needn't be
  // followed/observed/enforced — the whole tense/contraction
  // class, not the two quoted sentences. Checked against the live
  // file: no such phrasing exists there.
  /\b(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s? (?:(?:does|do|will|shall) not apply|(?:doesn|don|won|shan)['’]t apply|no longer (?:applies|apply)|(?:is|are)(?: now)? not (?:applicable|enforceable|enforced)|(?:isn|aren)['’]t (?:applicable|enforceable|enforced)|(?:is|are) no longer (?:applicable|enforceable)|(?:will|shall) not be enforced|won['’]t be enforced|need not be (?:followed|observed|enforced)|needn['’]t be (?:followed|observed|enforced))\b/i,
  // Gate 8261962302 (head f14f27ed, router 035): the negative
  // determiner form passed green at a distance ("No exact-head
  // verification is required for T1 PRs." after filler, reproduced
  // exit 0; "No review gates are needed..." likewise) — every
  // global pattern was subject-first, so "no" before the subject
  // with a positive predicate evaded them all. The whole class is
  // a direct reversal anywhere: no + modifiers (no count ceiling:
  // gate 8262550594 at a3569c60 showed four-plus modifiers still
  // passed green, reproduced exit 0) + subject noun
  // (singular/plural) + is/are/was/were (or no copula) +
  // required/needed/mandatory/necessary/binding. Intra-clause
  // punctuation separators carry the same class (gate 8263308397
  // at 362c399d: comma-separated modifiers passed green,
  // reproduced exit 0): comma/semicolon/colon after a modifier,
  // parenthetical or dash-set modifiers, and a parenthetical
  // between subject and predicate ("No check, however routine,
  // is required"). Sentence punctuation (.!?) is still excluded,
  // so the match cannot cross a sentence boundary, and modifier
  // tokens exclude articles and clause verbs (the/a/an, waive,
  // remain, hold, copulas), so legitimate wording across a comma
  // ("No advisory review waives the gate, and the exact-head
  // check is required") cannot be spanned into a false red.
  // Checked against the live file: no such phrasing exists
  // there, and legitimate wording ("no waiver ...",
  // advisory-only external review that does not waive the gate)
  // carries no subject noun + required predicate in one run, so
  // neither false-reds.
  /\bno (?:(?:(?!(?:the|a|an|is|are|was|were|waives?|remains?|applies|apply|holds?|must|shall|will|does|do)\b)['"“”‘’([]?[\w/'’—–-]+['"“”‘’)\]]?[,;:]?|—|–) )*?(?:step|gate|requirement|clause|disposition|rule|review|check|verification)s?,?(?: (?:(?:(?!(?:the|a|an|is|are|was|were|waives?|remains?|applies|apply|holds?|must|shall|will|does|do)\b)['"“”‘’([]?[\w/'’—–-]+['"“”‘’)\]]?[,;:]?|—|–) )+| )(?:(?:is|are|was|were|remains?|stays?) (?:now )?)?(?:required|needed|mandatory|necessary|binding)\b/i,
  /\bmissing capture (?:may|can) (?:still )?count as (?:verification|verified)\b/i,
  /\bcriterion (?:may|can) be verified without (?:a )?capture\b/i,
  /\bwithout (?:a )?capture,? (?:the )?criterion (?:is|may be|can be) verified\b/i,
];
for (const [group, groupPatterns] of CLAUSES) {
  for (const clause of groupPatterns) {
    // Every occurrence, not text.match()'s first result: a later
    // duplicate of a pinned clause is live text too, and its
    // suffix must be scanned wherever it sits in the file.
    const everyOccurrence = new RegExp(
      clause.source,
      clause.flags.includes("g") ? clause.flags : clause.flags + "g",
    );
    for (const match of text.matchAll(everyOccurrence)) {
      const window = text.slice(match.index + match[0].length, match.index + match[0].length + 200);
      for (const weakening of WEAKENING) {
        if (scanVariants(window).some((variant) => weakening.test(variant)))
          errors.push(`${file}: weakened binding clause [${group}]: ${weakening} after ${clause}`);
      }
    }
  }
}
for (const reversal of REVERSALS) {
  if (scanVariants(text).some((variant) => reversal.test(variant)))
    errors.push(`${file}: weakened binding clause [direct reversal]: ${reversal}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(
  `check-review-skill OK (${CLAUSES.length} clause groups, ${patterns} patterns, exact-head gate + disposition + audit asks pinned)`,
);
