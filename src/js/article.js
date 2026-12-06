// The document model and the text importer. No DOM in this file, so it is checked in Node.
//
// A text is a list of blocks; a block is a list of runs (text with marks). Paragraph numbers
// are the address system the reader and the model share: [¶12] means the same thing to both.

/* ── scripts and counting ── */

const CJK_RE = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/;
const CJK_G = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/g;
const isCjkChar = (ch) => !!ch && CJK_RE.test(ch);
/** CJK letters and the full-width punctuation that travels with them. */
const isCjkish = (ch) => !!ch && /[　-〿぀-ヿ㐀-䶿一-鿿豈-﫿＀-￯‘’“”—…]/.test(ch);

/** Counts a text the way each script is read: Han and kana by the character, everything else by the word. */
function countText(text) {
  const cjk = (text.match(CJK_G) || []).length;
  const words = (text.replace(CJK_G, " ").match(/[A-Za-z0-9À-ɏЀ-ӿ]+(?:['’\-][A-Za-z0-9À-ɏ]+)*/g) || []).length;
  return { cjk, words };
}

/** Minutes to read: about 430 characters a minute for Chinese, 230 words a minute for English. */
const minutesFor = ({ cjk, words }) => Math.max(1, Math.round(cjk / 430 + words / 230));

/** A rough token count, good enough to keep a request inside a model's window. */
function estimateTokens(text) {
  const cjk = (text.match(CJK_G) || []).length;
  return Math.ceil(cjk * 0.8 + (text.length - cjk) / 3.8);
}

/* ── blocks ── */

/** The words of a block, with their marks taken off. */
function blockText(block) {
  return block.runs.reduce((words, run) => words + run.text, "");
}
const HEADING_TYPES = new Set(["h2", "h3"]);
const isHeading = (block) => HEADING_TYPES.has(block.type);
/** Paragraph numbers go to what is read as running text: headings and pictures have none. */
const isNumbered = (block) => !isHeading(block) && block.type !== "figure";

/** A block as it is handed to the model. A table goes row by row, a bar between cells; the rest is just its words. */
function modelText(block) {
  if (block.type !== "table" || !block.rows) return blockText(block);
  return block.rows.map((cells) => cells.join(" | ")).join("\n");
}

/**
 * The look-up tables for one text, drawn up once when it is opened:
 *   texts    block id → its plain words       order      block id → its place among the blocks
 *   byId     block id → the block             numbers    block id → its paragraph number
 *   byNumber paragraph number → block id      paragraphs how many numbered paragraphs there are
 */
function indexArticle(article) {
  const ix = { article, texts: new Map(), order: new Map(), byId: new Map(), numbers: new Map(), byNumber: new Map(), paragraphs: 0 };
  let place = 0;
  for (const block of article.blocks) {
    ix.byId.set(block.id, block);
    ix.order.set(block.id, place++);
    ix.texts.set(block.id, blockText(block));
    if (!isNumbered(block)) continue;
    ix.paragraphs += 1;
    ix.numbers.set(block.id, ix.paragraphs);
    ix.byNumber.set(ix.paragraphs, block.id);
  }
  return ix;
}

function articleStats(blocks) {
  let cjk = 0;
  let words = 0;
  for (const b of blocks) {
    const c = countText(b.type === "table" ? modelText(b) : blockText(b));
    cjk += c.cjk;
    words += c.words;
  }
  const script = cjk > words * 1.2 ? "cjk" : "latin";
  return { cjk, words, minutes: minutesFor({ cjk, words }), script, count: script === "cjk" ? cjk + words : words + cjk };
}

/** The same text gives the same fingerprint, so pasting something twice opens the copy already kept. */
function fingerprint(blocks) {
  let s = "";
  for (const b of blocks) {
    s += b.type === "table" ? modelText(b) : blockText(b);
    if (s.length > 60000) break;
  }
  const bare = s.replace(/\s+/g, "");
  return `${hash(bare)}-${bare.length.toString(36)}`;
}

/**
 * How a text begins, in plain words: enough for the shelf to judge what it is about.
 * Pictures, tables and code say little about that and are passed over.
 */
const EXCERPT_CHARS = 2000;
function excerptOf(blocks) {
  const prose = [];
  let taken = 0;
  for (const block of blocks) {
    if (["figure", "table", "pre"].includes(block.type)) continue;
    const line = `${blockText(block)}\n`;
    prose.push(line);
    taken += line.length;
    if (taken > EXCERPT_CHARS) break;
  }
  return prose.join("").slice(0, EXCERPT_CHARS);
}

/**
 * What is sent to the model: every numbered paragraph, or, for a very long text, a window
 * grown outward from where the reader is until the budget is spent.
 */
const DOC_TOKEN_BUDGET = 90000;
function docPayload(ix, focusBlockId) {
  const { title, author, published } = ix.article;
  const paras = ix.article.blocks
    .filter((block) => ix.numbers.has(block.id))
    .map((block) => ({ n: ix.numbers.get(block.id), text: block.type === "table" ? modelText(block) : ix.texts.get(block.id) || "" }));
  // A paragraph weighs its words, and a little more for the number it travels with.
  const weights = paras.map((para) => estimateTokens(para.text) + 6);
  const whole = weights.reduce((sum, weight) => sum + weight, 0);
  if (whole <= DOC_TOKEN_BUDGET) return { title, author, published, paras, tokens: whole };

  // Too long to send whole. Begin with the paragraph being read and take its neighbours in
  // turn, the one after and then the one before, for as long as either of them still fits.
  const reading = focusBlockId ? ix.numbers.get(focusBlockId) ?? nearestNumber(ix, focusBlockId) : 1;
  let first = Math.max(0, paras.findIndex((para) => para.n === reading));
  let last = first;
  let spent = weights[first] || 0;
  const fits = (i) => i >= 0 && i < paras.length && spent + weights[i] <= DOC_TOKEN_BUDGET;
  for (let grew = true; grew; ) {
    grew = false;
    if (fits(last + 1)) {
      spent += weights[++last];
      grew = true;
    }
    if (fits(first - 1)) {
      spent += weights[--first];
      grew = true;
    }
  }
  return { title, author, published, paras: paras.slice(first, last + 1), partial: true, tokens: spent };
}
/** For a block that carries no number (a heading, a picture): the number of the first paragraph after it. */
function nearestNumber(ix, blockId) {
  const after = ix.article.blocks.slice(ix.order.get(blockId) ?? 0).find((block) => ix.numbers.has(block.id));
  return after ? ix.numbers.get(after.id) : ix.paragraphs || 1;
}

/* ── titles ── */

// Words a headline leaves in lower case unless it opens with one: the articles, the joining
// words, and the short prepositions.
const MINOR_WORDS = "a an the · and but for nor or · as at by from in into of on onto over per than to up upon via with · v vs".split(/[ ·]+/);

/** Whether a headline is set mostly in capitals. */
function isShouting(title) {
  const letters = title.match(/[A-Za-zÀ-ɏ]/g) || [];
  const capitals = letters.filter((ch) => ch !== ch.toLowerCase());
  return letters.length >= 5 && capitals.length > letters.length * 0.75;
}
/**
 * Sets a shouted headline the way a book would: a capital to open each word, the minor words
 * left small unless one comes first. Nothing is added or dropped, only the case changes.
 */
function titleCase(title) {
  let opening = true;
  const parts = title.toLowerCase().split(/([\s-]+)/);
  return parts
    .map((part) => {
      // A gap between words, or a part with no letter in it (a number, a dash): left as it is.
      const at = part.search(/[a-zà-ɏ]/);
      if (at < 0 || /^[\s-]/.test(part)) return part;
      const minor = !opening && MINOR_WORDS.includes(part.replace(/[^a-z]/g, ""));
      opening = false;
      return minor ? part : part.slice(0, at) + part[at].toUpperCase() + part.slice(at + 1);
    })
    .join("");
}
/** A title as it will be shown: runs of white space closed up, and brought down from capitals if it shouted. */
function tidyTitle(raw) {
  const title = String(raw || "").split(/\s+/).filter(Boolean).join(" ");
  return isShouting(title) ? titleCase(title) : title;
}

/* ── inline marks ── */

const PUA = 0xe000;
const shieldEscapes = (s) => s.replace(/\\([\\`*_{}\[\]()#+\-.!|~<>$%&])/g, (_, c) => String.fromCharCode(PUA + c.charCodeAt(0)));
const unshield = (s) => s.replace(/[-]/g, (c) => String.fromCharCode(c.charCodeAt(0) - PUA));
/** Backslash-escapes the characters that would otherwise be read as Markdown. */
function mdEscape(text) {
  return String(text).replace(/([\\`*_\[\]<>])/g, "\\$1");
}

const INLINE_RE = new RegExp(
  [
    "(`+)([^`](?:[^`]|(?!\\1)`)*?)\\1", // 1,2 code
    "\\[([^\\]]+)\\]\\(\\s*<?((?:[^\\s()<>]|\\([^\\s()]*\\))+)>?(?:\\s+\"[^\"]*\")?\\s*\\)", // 3,4 link (one level of parentheses allowed in the address)
    "<(https?:\\/\\/[^\\s>]+)>", // 5 autolink
    "(\\*\\*\\*|___)(?=\\S)(.+?)(?<=\\S)\\6", // 6,7 strong+em
    "(\\*\\*|__)(?=\\S)(.+?)(?<=\\S)\\8", // 8,9 strong
    "\\*(?=[^\\s*])(.+?)(?<=[^\\s*])\\*", // 10 em with *
    "(?<![A-Za-z0-9_])_(?=[^\\s_])(.+?)(?<=[^\\s_])_(?![A-Za-z0-9_])", // 11 em with _
    "(?<![\\w/\\]\\(])(https?:\\/\\/[^\\s<>\"'\\u3000-\\u303f\\uff00-\\uffef]+[^\\s<>\"'.,;:!?)\\]}\\u3000-\\u303f\\uff00-\\uffef])", // 12 bare url
  ].join("|"),
  "g"
);

/** **strong**, *em*, `code`, [text](url), bare links. Deliberately small, nested where it reads naturally. */
function inlineRuns(input) {
  const out = [];
  walkInline(shieldEscapes(input), {}, out, 0);
  const merged = [];
  for (const r of out) {
    r.text = unshield(r.text);
    if (!r.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && !!prev.em === !!r.em && !!prev.strong === !!r.strong && !!prev.code === !!r.code && prev.href === r.href) prev.text += r.text;
    else merged.push(r);
  }
  return merged.length ? merged : [{ text: unshield(shieldEscapes(input)) }];
}

function walkInline(s, marks, out, depth) {
  const push = (text, extra) => {
    if (text) out.push({ text, ...marks, ...(extra || {}) });
  };
  if (depth > 4) return push(s);
  // What has been dealt with so far; each match gets its own copy of the pattern, so a mark
  // inside a mark can be read while this pass is still going.
  let done = 0;
  for (const m of s.matchAll(INLINE_RE)) {
    push(s.slice(done, m.index));
    if (m[2] != null) push(m[2].replace(/^ (.+) $/, "$1"), { code: true });
    else if (m[3] != null) {
      const href = safeUrl(unshield(m[4]));
      if (href) walkInline(m[3], { ...marks, href }, out, depth + 1);
      else walkInline(m[3], marks, out, depth + 1);
    } else if (m[5] != null) push(m[5], { href: safeUrl(m[5]) || undefined });
    else if (m[7] != null) walkInline(m[7], { ...marks, strong: true, em: true }, out, depth + 1);
    else if (m[9] != null) walkInline(m[9], { ...marks, strong: true }, out, depth + 1);
    else if (m[10] != null) walkInline(m[10], { ...marks, em: true }, out, depth + 1);
    else if (m[11] != null) walkInline(m[11], { ...marks, em: true }, out, depth + 1);
    else if (m[12] != null) push(m[12], { href: safeUrl(m[12]) || undefined });
    done = m.index + m[0].length;
  }
  push(s.slice(done));
}

/** Straight quotes become typographic ones in Latin-script prose. Code is left alone. */
function smartQuotes(runs) {
  let prev = " ";
  for (const r of runs) {
    if (r.code) {
      if (r.text) prev = r.text[r.text.length - 1];
      continue;
    }
    let out = "";
    for (const ch of r.text) {
      if (ch === '"') out += /[\s(\[{—–-]/.test(prev) ? "“" : "”";
      else if (ch === "'") out += /[\s(\[{—–-]/.test(prev) ? "‘" : "’";
      else out += ch;
      prev = ch;
    }
    r.text = out;
  }
  return runs;
}

/* ── text into blocks ── */

const TERMINAL = /[.!?。！？…:：;；"”’」』）)\]】》]$/;
const LIST_RE = /^\s{0,3}(?:[-*+•·▪◦‣]|\d{1,3}[.)、]|[（(]\d{1,3}[)）])\s+(.*)$/;
const ORDERED_RE = /^\s{0,3}(?:\d{1,3}[.)、]|[（(]\d{1,3}[)）])\s+/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE_RE = /^\s{0,3}(```+|~~~+)\s*([\w+-]*)\s*$/;
const HR_RE = /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,}|(?:—\s*){2,}|(?:=\s*){3,})$/;
const IMAGE_RE = /^\s*!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)\s*$/;
const TABLE_RULE_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** Joins a wrapped line to the one before: no space between Chinese characters, one space otherwise. */
function joinWrapped(a, b) {
  if (!a) return b;
  if (!b) return a;
  return isCjkish(a[a.length - 1]) && isCjkish(b[0]) ? a + b : `${a} ${b}`;
}

/**
 * Decides how to read single line breaks. Text from an editor or email wraps lines inside a
 * paragraph; text copied from a web page or a chat puts one paragraph on each line. When most
 * lines end a sentence, or are far longer than any wrap width, each line is its own paragraph.
 */
function linesAreParagraphs(lines) {
  const prose = lines.filter((l) => l.trim() && !/^\s*(#{1,6}\s|>|```|~~~|\||!\[)/.test(l) && !LIST_RE.test(l));
  if (prose.length < 2) return true;
  const lens = prose.map((l) => l.trim().length).sort((a, b) => a - b);
  const median = lens[Math.floor(lens.length / 2)];
  const cjk = prose.filter((l) => CJK_RE.test(l)).length > prose.length / 2;
  if (median > (cjk ? 60 : 110)) return true;
  const ending = prose.filter((l) => TERMINAL.test(l.trim())).length / prose.length;
  // Wrapped text: lines cluster just under one width and few of them end a sentence.
  const max = lens[Math.floor(lens.length * 0.9)] || median;
  const clustered = prose.filter((l) => l.trim().length >= max * 0.72).length / prose.length;
  const wrapped = clustered > 0.62 && ending < 0.55 && median >= (cjk ? 14 : 30);
  return !wrapped;
}

/** The cells of one row of a table, as plain words. A bar with a backslash before it belongs to its cell. */
function splitRow(line) {
  const inner = line.trim().replace(/^\||\|$/g, "");
  return inner.split(/(?<!\\)\|/).map((cell) => inlineRuns(cell.trim()).reduce((words, run) => words + run.text, ""));
}

/**
 * Reads a text into blocks. It takes plain text as it comes, and understands the everyday
 * Markdown marks: headings, lists, quotations, code fences, tables, pictures. Whatever is pasted
 * or dropped in as a .txt or .md file comes through here, and so do web pages, which
 * html-import.js writes out as Markdown first.
 */
function parseText(input, { title, takeTitle = true } = {}) {
  const text = String(input || "")
    .replace(/\r\n?/g, "\n")
    .replace(/^﻿/, "")
    .replace(/[​‌⁠﻿]/g, "")
    .replace(/ /g, " ");
  const lines = text.split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  const perLine = linesAreParagraphs(lines);

  const blocks = [];
  let firstH1 = null;
  let para = [];
  const flushPara = () => {
    if (!para.length) return;
    const joined = para.reduce((a, l) => joinWrapped(a, l.trim()), "");
    para = [];
    if (joined) blocks.push({ type: "p", runs: inlineRuns(joined) });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      flushPara();
      continue;
    }

    const fence = line.match(FENCE_RE);
    if (fence) {
      flushPara();
      const body = [];
      const close = new RegExp(`^\\s{0,3}${fence[1][0] === "`" ? "`" : "~"}{${fence[1].length},}\\s*$`);
      i++;
      while (i < lines.length && !close.test(lines[i])) body.push(lines[i++]);
      const code = body.join("\n").replace(/\s+$/, "");
      if (code.trim()) blocks.push({ type: "pre", runs: [{ text: code, code: true }], ...(fence[2] ? { lang: fence[2] } : {}) });
      continue;
    }

    if (HR_RE.test(line)) {
      flushPara();
      continue;
    }

    const head = line.match(HEADING_RE);
    if (head && head[2]) {
      flushPara();
      const level = head[1].length;
      const runs = inlineRuns(head[2].trim());
      if (level === 1 && firstH1 == null && blocks.length === 0) firstH1 = runs.map((r) => r.text).join("");
      else blocks.push({ type: level <= 2 ? "h2" : "h3", runs });
      continue;
    }

    const img = line.match(IMAGE_RE);
    if (img) {
      flushPara();
      const src = safeUrl(img[2]);
      const caption = (img[3] || "").trim();
      if (src) blocks.push({ type: "figure", runs: caption ? inlineRuns(caption) : [], src, ...(img[1].trim() ? { alt: unshield(shieldEscapes(img[1].trim())) } : {}) });
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && TABLE_RULE_RE.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      flushPara();
      const rows = [splitRow(line)];
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(splitRow(lines[i++]));
      i--;
      const width = rows.reduce((most, cells) => Math.max(most, cells.length), 0);
      // A short row is filled out with empty cells, so that the table is a rectangle.
      const square = rows.map((cells) => cells.concat(new Array(width - cells.length).fill("")));
      if (rows.length >= 2 && width >= 2) blocks.push({ type: "table", runs: [], rows: square, head: true });
      else for (const cells of rows) blocks.push({ type: "p", runs: [{ text: cells.join("  ") }] });
      continue;
    }

    if (/^\s{0,3}>/.test(line)) {
      flushPara();
      let buf = "";
      const flushQuote = () => {
        if (buf.trim()) blocks.push({ type: "quote", runs: inlineRuns(buf.trim()) });
        buf = "";
      };
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        const inner = lines[i].replace(/^\s{0,3}>\s?/, "").replace(/^(?:>\s?)+/, "");
        // Marked lines that follow one another are one quotation; an empty ">" line starts the next.
        if (!inner.trim()) flushQuote();
        else buf = joinWrapped(buf, inner.trim());
        i++;
      }
      flushQuote();
      i--;
      continue;
    }

    const li = line.match(LIST_RE);
    if (li && li[1].trim()) {
      flushPara();
      let buf = li[1].trim();
      const ordered = ORDERED_RE.test(line);
      // Lines indented under an item continue it.
      while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1]) && !LIST_RE.test(lines[i + 1])) buf = joinWrapped(buf, lines[++i].trim());
      blocks.push({ type: "li", runs: inlineRuns(buf), ...(ordered ? { ordered: true } : {}) });
      continue;
    }

    // Chinese prose often opens a paragraph with full-width spaces; they are layout, not text.
    const plain = line.replace(/^[\s　]+/, "");
    if (perLine) {
      flushPara();
      para.push(plain);
      flushPara();
    } else para.push(plain);
  }
  flushPara();

  let resolved = title || firstH1 || null;
  // A short opening line that does not end a sentence reads as the title.
  if (takeTitle && !resolved && blocks.length > 1 && blocks[0].type === "p") {
    const first = blockText(blocks[0]);
    const limit = CJK_RE.test(first) ? 42 : 110;
    if (first.length <= limit && !/[.!?。！？；;，,]$/.test(first)) {
      resolved = first;
      blocks.shift();
    }
  }
  if (!takeTitle && firstH1 && !title) blocks.unshift({ type: "h2", runs: [{ text: firstH1 }] });

  const kept = blocks.filter((b) => b.type === "figure" || b.type === "table" || blockText(b).trim());
  const stats = articleStats(kept);
  if (stats.script === "latin") for (const b of kept) if (b.type !== "pre") smartQuotes(b.runs);
  kept.forEach((b, i) => (b.id = `b${i + 1}`));
  return { title: resolved ? tidyTitle(resolved) : null, blocks: kept, stats };
}

/** A text ready for the shelf. */
function textToArticle(input, { title, origin = "paste", source, sourceUrl, author } = {}) {
  const parsed = parseText(input, { title });
  return makeArticle({ title: parsed.title, blocks: parsed.blocks, origin, source, sourceUrl, author });
}

function makeArticle({ id, title, blocks, origin = "paste", source, sourceUrl, author, published, addedAt }) {
  const stats = articleStats(blocks);
  return {
    id: id || uid("t"),
    title: title || "",
    ...(author ? { author } : {}),
    ...(published ? { published } : {}),
    ...(source ? { source } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    blocks,
    origin,
    script: stats.script,
    fp: fingerprint(blocks),
    addedAt: addedAt || Date.now(),
  };
}

/** How large to set a text's title on its page: the longer the title, the smaller the step. 1 is the largest of four. */
function titleStep(title, script) {
  const n = script === "cjk" ? title.length * 2.1 : title.length;
  if (n <= 26) return 1;
  if (n <= 50) return 2;
  if (n <= 90) return 3;
  return 4;
}
