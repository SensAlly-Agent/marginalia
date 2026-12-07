// How an answer is drawn. A deliberately small Markdown: paragraphs, lists, bold, italic, code,
// links; paragraph citations ([¶12], [¶3-5], (¶7)) as live marks that preview and jump; web
// citations ([1], [2][3]) as links to their sources; and one ==sentence== in each answer set
// apart as its key, for the reader who only glances down the margin.
//
// Small enough to draw again on every frame of a streaming answer. Words that have just arrived
// fade in like ink taking to paper, and keep fading across redraws.

/** An answer with the marks around its key sentence taken off: the form that is copied and exported. */
function unmark(answer) {
  return String(answer || "").split("==").join("");
}

/** An answer as plain prose: no marks, no emphasis, citations left readable. */
function plainAnswer(s) {
  return unmark(s)
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(?<![*\w])\*([^*\s][^*]*)\*(?![*\w])/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

const CITE_ANY = /[\[(（]\s*¶[^\])）]{0,60}[\])）]/g;

// What comes out of a line to leave only its words, in the order it has to come out.
const NOT_WORDS = [
  [CITE_ANY, ""], // where in the text: [¶12], (¶3)
  [/\s?\[\d{1,2}(?:\s*,\s*\d{1,2})*\]/g, ""], // where on the web: [1], [2, 3]
  [/\[([^\]]+)\]\(https?:[^)]+\)/g, "$1"], // a link keeps its words and loses its address
  [/==|[*`]/g, ""], // emphasis of every kind
  [/\s+/g, " "],
  [/ (?=[,.;:!?，。；：！？])/g, ""], // the gap a citation leaves in front of a full stop
];
const wordsOnly = (line) => NOT_WORDS.reduce((rest, [what, into]) => rest.replace(what, into), line).trim();

/**
 * A single line to show in place of a whole answer, as on a note that is folded away. It is the
 * sentence the answer marked as its key; an answer that marked none is shown by how it opens.
 */
function keyLine(answer) {
  const text = String(answer || "");
  const key = /==((?:(?!==)[\s\S])+?)==/.exec(text);
  if (key) return wordsOnly(key[1]);
  // The first line with anything on it, less the bullet or number of a list…
  const lines = text.split(/\n+/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)、])(?:\s+|$)/, ""));
  const opening = wordsOnly(lines.find((line) => line.trim()) || "");
  // …read a sentence at a time until it says something: "No." by itself would say very little.
  let shown = "";
  for (const sentence of opening.match(/[^.!?。！？]+(?:[.!?。！？]+["”’」』]?|$)/g) || []) {
    shown += sentence;
    if (shown.trim().length >= 44 || countText(shown).cjk >= 16) break;
  }
  return shown.trim() || opening;
}

/* ── structure: paragraphs and lists, each line remembered by where it sits in the raw text ── */

const LIST_LINE = /^(\s*)([-*•]|\d+[.)、])\s+/;

function answerBlocks(text) {
  const blocks = [];
  let cur = null;
  let at = 0;
  for (const line of text.split("\n")) {
    const start = at;
    at += line.length + 1;
    if (!line.trim()) {
      cur = null;
      continue;
    }
    const m = line.match(LIST_LINE);
    if (m) {
      const kind = /\d/.test(m[2]) ? "ol" : "ul";
      if (!cur || cur.kind !== kind) blocks.push((cur = { kind, items: [] }));
      cur.items.push([{ from: start + m[0].length, to: start + line.length }]);
    } else if (cur && cur.kind !== "p" && /^\s{2,}\S/.test(line)) {
      // An indented line under a list item continues it.
      cur.items[cur.items.length - 1].push({ from: start + line.match(/^\s*/)[0].length, to: start + line.length });
    } else {
      if (!cur || cur.kind !== "p") blocks.push((cur = { kind: "p", items: [[]] }));
      cur.items[0].push({ from: start + line.match(/^\s*/)[0].length, to: start + line.length });
    }
  }
  return blocks;
}

/* ── inline ── */

const INLINE_TOKEN = new RegExp(
  [
    "(\\*\\*)(?=\\S)(.+?)(?<=\\S)\\*\\*", // 1,2 strong
    "(?<![*\\w])\\*(?=[^\\s*])([^*]+?)(?<=[^\\s*])\\*(?![*\\w])", // 3 em
    "`([^`]+)`", // 4 code
    "\\[([^\\]]+)\\]\\((https?:\\/\\/(?:[^\\s()]|\\([^\\s()]*\\))+)\\)", // 5,6 link
    "([\\[(（]\\s*¶[^\\])）]{0,60}[\\])）])", // 7 paragraph citation in brackets
    "(¶\\s?\\d+(?:\\s?[-–~]\\s?¶?\\s?\\d+)?)", // 8 bare ¶12
    "(\\[\\d{1,2}(?:\\s*,\\s*\\d{1,2})*\\])", // 9 web citation
  ].join("|"),
  "g"
);

const INK_MS = 420;

/**
 * A link that leaves the page. It opens in a tab of its own, tells the site it goes to nothing
 * about this one, and does not count as a click on the note it sits in.
 */
function outLink(selector, href, ...inside) {
  const stayPut = (event) => event.stopPropagation();
  return h(selector, { href, rel: "noopener noreferrer", target: "_blank", onclick: stayPut }, ...inside);
}

/**
 * Draws an answer into `el`. opts: { sources, ctx, fresh }
 *   ctx: the reader, for citations ({ hasParagraph, jumpTo, peek }); without it citations are plain text.
 *   fresh: [{ from, to, born }] stretches of the raw text that arrived recently and are still fading in.
 */
function renderAnswer(el, text, { sources = [], ctx = null, streaming = false, fresh = [] } = {}) {
  const now = performance.now();
  const live = fresh.filter((s) => now - s.born < INK_MS);
  clear(el);

  /** Text from raw[from, to), with any part that just arrived wrapped so it fades in. */
  const put = (parent, from, to) => {
    if (to <= from) return;
    if (!live.length) return void parent.appendChild(document.createTextNode(text.slice(from, to)));
    let at = from;
    for (const s of live) {
      const a = Math.max(from, s.from);
      const b = Math.min(to, s.to);
      if (b <= a) continue;
      if (a > at) parent.appendChild(document.createTextNode(text.slice(at, a)));
      const span = h("span.ink", text.slice(a, b));
      // A negative delay resumes the fade where it had got to before this redraw.
      span.style.animationDelay = `${-Math.round(now - s.born)}ms`;
      parent.appendChild(span);
      at = b;
    }
    if (at < to) parent.appendChild(document.createTextNode(text.slice(at, to)));
  };

  const paragraphCites = (parent, raw) => {
    let any = false;
    for (const [, first, through] of raw.matchAll(/(\d+)(?:\s*[-–~]\s*¶?\s*(\d+))?/g)) {
      const n = Number(first);
      const label = through ? `${first}–${through}` : first;
      const known = !ctx || ctx.hasParagraph(n);
      const chip = h("button.cite", { type: "button", disabled: !known, dataset: { n: String(n) }, "aria-label": `¶${label}` }, h("span.cite-pilcrow", "¶"), label);
      if (ctx && known) {
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          ctx.peek(null);
          ctx.jumpTo(n);
        });
        chip.addEventListener("pointerenter", () => ctx.peek(n, chip));
        chip.addEventListener("pointerleave", () => ctx.peek(null));
        chip.addEventListener("focus", () => ctx.peek(n, chip));
        chip.addEventListener("blur", () => ctx.peek(null));
      }
      parent.appendChild(chip);
      any = true;
    }
    return any;
  };

  const tokens = (parent, from, to) => {
    const slice = text.slice(from, to);
    // How much of the slice has been drawn. Plain words between two marks go through put().
    let done = 0;
    for (const m of slice.matchAll(INLINE_TOKEN)) {
      const a = from + m.index;
      put(parent, from + done, a);
      if (m[2] != null) tokens(parent.appendChild(h("strong")), a + 2, a + 2 + m[2].length);
      else if (m[3] != null) tokens(parent.appendChild(h("em")), a + 1, a + 1 + m[3].length);
      else if (m[4] != null) put(parent.appendChild(h("code")), a + 1, a + 1 + m[4].length);
      else if (m[5] != null) {
        const href = safeUrl(m[6]);
        if (href) parent.appendChild(outLink("a.alink", href, m[5]));
        else put(parent, a, a + m[0].length);
      } else if (m[7] != null || m[8] != null) {
        if (!paragraphCites(parent, m[7] ?? m[8])) put(parent, a, a + m[0].length);
      } else if (m[9] != null) {
        // "[2]" is a link only when a source really carries that number. A bracket holding any
        // number that nothing answers to is left exactly as the model wrote it.
        const cited = (m[9].match(/\d+/g) || []).map(Number).map((n) => sources.find((source) => source.n === n));
        if (cited.length && !cited.includes(undefined)) {
          for (const source of cited) {
            const link = outLink("a.cite.cite-web", source.url, String(source.n));
            link.dataset.tip = source.title && source.title !== source.site ? `${source.title} · ${source.site}` : source.site;
            // The page's own words, where the service gave them: seen by pointing at the number.
            const passage = passageTip(source);
            if (passage) link.dataset.tipMore = passage;
            parent.appendChild(link);
          }
        } else put(parent, a, a + m[0].length);
      }
      done = m.index + m[0].length;
    }
    put(parent, from + done, to);
  };

  /**
   * Sets the ==key sentence== apart. While an answer is still arriving its closing mark may not
   * be here yet, and the key then takes in everything up to the end of what has come.
   */
  const inline = (parent, from, to) => {
    const slice = text.slice(from, to);
    if (!slice.includes("==")) return tokens(parent, from, to);
    let done = 0;
    // The sentence inside may itself contain an equals sign ("g = 0.14"); only a pair closes it.
    for (const m of slice.matchAll(/==((?:(?!==)[\s\S])*?)(?:==|$)/g)) {
      tokens(parent, from + done, from + m.index);
      if (m[1].trim()) tokens(parent.appendChild(h("mark.key")), from + m.index + 2, from + m.index + 2 + m[1].length);
      done = m.index + m[0].length;
    }
    tokens(parent, from + done, to);
  };

  /** The lines of one paragraph or item, joined the way they would be read. */
  const lines = (parent, ranges) => {
    ranges.forEach((r, i) => {
      if (i > 0) {
        const prev = text[ranges[i - 1].to - 1];
        if (!(isCjkish(prev) && isCjkish(text[r.from]))) parent.appendChild(document.createTextNode(" "));
      }
      inline(parent, r.from, r.to);
    });
  };

  for (const part of answerBlocks(text)) {
    if (part.kind === "p") lines(el.appendChild(h("p")), part.items[0]);
    else {
      const list = el.appendChild(h(part.kind));
      for (const item of part.items) lines(list.appendChild(h("li")), item);
    }
  }
  if (streaming) {
    const caret = h("span.caret", { "aria-hidden": "true" });
    const lastBlock = el.lastElementChild;
    const host = lastBlock ? (lastBlock.tagName === "P" ? lastBlock : lastBlock.lastElementChild || lastBlock) : el.appendChild(h("p"));
    host.appendChild(caret);
  }
}

/**
 * Keeps one answer drawn as its text grows. Remembers which stretches are new so their fade
 * continues smoothly however often the answer is redrawn.
 */
function answerView(el, ctx) {
  let prev = "";
  let fresh = [];
  return {
    update(text, { sources, streaming } = {}) {
      const now = performance.now();
      if (streaming && text.length > prev.length && text.startsWith(prev)) fresh.push({ from: prev.length, to: text.length, born: now });
      else if (text !== prev) fresh = [];
      fresh = fresh.filter((s) => now - s.born < INK_MS);
      prev = text;
      renderAnswer(el, text, { sources, ctx, streaming, fresh: reducedMotion() ? [] : fresh });
    },
  };
}

/**
 * The passages a source was cited for, as the lines of a tooltip. They are the page's own words
 * and stay out of the note itself; a reader who wants to see what a statement rests on points
 * at its number.
 */
function passageTip(source) {
  const passages = Array.isArray(source.quotes) ? source.quotes.filter((q) => typeof q === "string" && q.trim()) : [];
  return passages.map((q) => `“${q.trim()}”`).join("\n");
}

/** The list set below an answer that drew on the web: each source it used, under the number the answer gives it. */
function sourcesList(sources) {
  const list = h("ol.sources");
  for (const source of sources) {
    const titled = source.title && source.title !== source.site;
    const row = outLink(
      "a.source",
      source.url,
      h("span.source-n.num", String(source.n)),
      h("span.source-title", titled ? source.title : source.site),
      h("span.source-site", titled ? source.site : source.date || ""),
      icon("arrow-ur", 12, { class: "source-go" })
    );
    const passage = passageTip(source);
    if (passage) {
      row.dataset.tip = titled ? source.title : source.site;
      row.dataset.tipMore = passage;
    }
    list.appendChild(h("li", row));
  }
  return list;
}

/* ── usage ── */

L({
  "usage.tokens": ["{n} Tokens", "{n} tokens"],
  "usage.token": ["{n} Token", "{n} token"],
  "usage.detail": ["输入 {input}（其中 {cached} 来自缓存），输出 {output}", "{input} in ({cached} from cache), {output} out"],
  "usage.searches": ["，联网搜索 {n} 次", ", {n} web searches"],
});

/** "8.2k tokens", with the breakdown as its tooltip. */
function usageLabel(usage) {
  if (!usage) return null;
  const total = (usage.input || 0) + (usage.output || 0);
  const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n));
  const el = h("span.usage.num", t(total === 1 ? "usage.token" : "usage.tokens", { n: k(total) }));
  el.dataset.tip = t("usage.detail", { input: (usage.input || 0).toLocaleString(), cached: (usage.cached || 0).toLocaleString(), output: (usage.output || 0).toLocaleString() }) + (usage.searches ? t("usage.searches", { n: usage.searches }) : "");
  return el;
}
