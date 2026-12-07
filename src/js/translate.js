// Translation, passage by passage, as a text is read.
//
// Only passages that are not already in the reader's language are translated, and only the
// ones the reader has reached. Each request carries what a translator would want beside the
// passage: the title and author, the section it falls under, the passages just before (with
// the translation already given for them, so names and terms stay the same) and the one after.
// A finished passage is stored and never asked for again.
//
// This file has no DOM in it: the language test, what is sent, how a reply is read, and the
// queue that decides what to ask for next. reader-translate.js puts the result on the page.

L({
  "tr.on.zh": ["正在边读边译成中文（点击关闭）", "Translating into Chinese as you read (click to turn off)"],
  "tr.on.en": ["正在边读边译成英文（点击关闭）", "Translating into English as you read (click to turn off)"],
  "tr.off.zh": ["边读边译成中文", "Translate into Chinese as you read"],
  "tr.off.en": ["边读边译成英文", "Translate into English as you read"],
  "tr.stuck": ["翻译暂停了（点击关闭）", "Translation is paused (click to turn off)"],
  "tr.lang.zh": ["中文", "Chinese"],
  "tr.lang.en": ["英文", "English"],
  "tr.started": ["翻译已开启：读到哪里，译到哪里。", "Translation is on: each passage is translated as you reach it."],
  "tr.same": ["这篇文章已经是{lang}，没有需要翻译的段落。", "This text is already in {lang}. There is nothing to translate."],
  "tr.again": ["重新翻译这一段", "Translate this passage again"],
  "tr.failed": ["这一段没有译出来", "This passage could not be translated"],
  "tr.retry": ["重试", "Retry"],
  "tr.paused": ["翻译暂停了：{why}", "Translation paused: {why}"],
  "tr.resume": ["继续翻译", "Resume"],
  "tr.setup": ["去设置", "Open settings"],
  "tr.label": ["译文", "Translation"],
  "keys.translate": ["开关边读边译", "Translation on / off"],
});

/* ── which language a passage is in ── */

const TR_ENGLISH = new Set(
  "the of and to a in is that it for as with was on be by this are or not at from have an but which he his they we you i had her she their has were been its if more when will would there what so no who can all one than into them these may our out up other some such only then do any about".split(
    " "
  )
);

/**
 * A rough but dependable guess: "zh", "ja", "ko", "en", "other" (some other language written
 * with letters), or "none" when there are no words in it at all (a number, a rule of dashes).
 */
function passageLanguage(text) {
  const s = String(text || "");
  let han = 0;
  let kana = 0;
  let hangul = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x20000 && c <= 0x323af)) han++;
    else if (c >= 0x3040 && c <= 0x30ff) kana++;
    else if (c >= 0xac00 && c <= 0xd7af) hangul++;
  }
  const words = s.match(/[A-Za-zÀ-ɏЀ-ӿ]+(?:['’-][A-Za-zÀ-ɏ]+)*/g) || [];
  if (!han && !kana && !hangul && !words.length) return "none";
  if (kana >= 2 && kana * 8 >= han) return "ja";
  if (hangul > han && hangul > words.length) return "ko";
  // Two characters do about the work of one word.
  if ((han + kana) / 2 > words.length || (han && !words.length)) return "zh";
  if (!words.length) return "other";
  const lower = words.map((w) => w.toLowerCase());
  if (lower.some((w) => /[Ѐ-ӿ]/.test(w))) return "other";
  // Too short to judge by its small words: plain letters are taken for English.
  if (lower.length < 6) return lower.some((w) => /[^a-z'’-]/.test(w)) ? "other" : "en";
  return lower.filter((w) => TR_ENGLISH.has(w)).length / lower.length >= 0.1 ? "en" : "other";
}

/** Whether a passage is in some language other than the one the reader chose. */
function needsTranslation(text, target) {
  const lang = passageLanguage(text);
  return lang !== "none" && lang !== (target === "en" ? "en" : "zh");
}

const TR_TYPES = new Set(["p", "h2", "h3", "quote", "li", "note", "figure"]);
/** Prose can be translated; code and tables are left as they are. */
const isPassage = (b) => !!b && TR_TYPES.has(b.type) && blockText(b).trim().length > 1;

/* ── what is sent ── */

/** A passage as inline Markdown, so emphasis, code and links survive the round trip. */
function passageMarkdown(b) {
  let s = "";
  for (const r of b.runs) {
    const lead = r.text.match(/^\s*/)[0];
    const trail = r.text.slice(lead.length).match(/\s*$/)[0];
    const core = r.text.slice(lead.length, r.text.length - trail.length);
    if (!core) {
      s += r.text;
      continue;
    }
    let x = r.code ? "`" + core.replace(/`/g, "'") + "`" : core.replace(/([\\`*])/g, "\\$1");
    if (!r.code) {
      if (r.strong) x = `**${x}**`;
      if (r.em) x = `*${x}*`;
    }
    if (r.href) x = `[${x}](${r.href})`;
    s += lead + x + trail;
  }
  s = s.replace(/\s+/g, " ").trim();
  return b.type === "h2" ? `## ${s}` : b.type === "h3" ? `### ${s}` : b.type === "li" ? `- ${s}` : b.type === "quote" ? `> ${s}` : s;
}

// `given` and `reply` are a worked example in each direction. It shows the form of a reply and
// the two things that slip most easily: a word that was emphasised stays emphasised, and a line
// quoted in a third language (Latin here) is translated like everything else, its note mark kept.
const TR_LANGUAGE = {
  zh: {
    name: "Simplified Chinese (简体中文)",
    note: "Write natural, modern written Chinese with Chinese punctuation （，。；：？！“”《》）. Put no space between Chinese characters. For a well-known person, place or work use the name Chinese readers know it by.",
    given: "[[x1]]\nHe was not *reading* the book; he was copying it out. As the old rule has it:\n\n[[x2]]\n*Festina lente.* [2]",
    reply: "[[x1]]\n他不是在*读*这本书，而是在抄它。正如那条古训所说：\n\n[[x2]]\n*欲速则不达。* [2]",
  },
  en: {
    name: "English",
    note: "Write natural, idiomatic English with English punctuation. For a well-known person, place or work use the name English readers know it by.",
    given: "[[x1]]\n他不是在*读*这本书，而是在抄它。正如那条古训所说：\n\n[[x2]]\n*Festina lente.* [2]",
    reply: "[[x1]]\nHe was not *reading* the book; he was copying it out. As the old rule has it:\n\n[[x2]]\n*Make haste slowly.* [2]",
  },
};

function translateSystem(meta, lang) {
  const to = TR_LANGUAGE[lang === "en" ? "en" : "zh"];
  const credit = [meta.author, meta.published].filter(Boolean).map((part) => `, ${part}`).join("");
  return `You translate a text for someone reading it in Marginalia (眉批), a few passages at a time, as they reach them. Each translation is printed directly under its original passage, so the two are read together.

The text is "${meta.title || "Untitled"}"${credit}.
Translate into ${to.name}.

How to translate:
1. Faithful first, then natural. Say what the author says, the way a good writer of the target language would put it. Keep the author's tone, register and figures of speech. Do not summarise, explain, soften, modernise, or add anything of your own.
2. Translate the words in front of you, and only those. You may well recognise the work. Even so, never bring in a sentence from its original, or from a published translation of it, that is not in the passage you were given.
3. Translate all of it. Where the author quotes a third language (a Latin tag, a line of German verse), that goes into ${to.name} with the rest: the reader does not read that language either.
4. Stay consistent. Where you are shown how earlier passages were translated, use the same names and terms. Keep a little-known proper name in its original spelling.
5. Carry over every inline mark: *emphasis*, **strong**, \`code\`, [words](address), and note marks such as [1]. The words inside a mark are translated like the rest, the words of a link included, and the mark goes round their translation: whatever the author emphasised is emphasised in the translation too. Never translate code and never change an address.
6. Keep each passage what it is. One that begins with ## or ### is a heading: keep that mark and keep it short, with no full stop. One that begins with - is one list item, and one that begins with > is a quotation: keep the mark.
7. One passage in, one passage out. Never merge, split, reorder or leave out passages. Never translate what is given only as context.
${to.note}

The passages to translate each begin with a tag on its own line, such as [[b12]]. Reply with the same tags in the same order, each on its own line and followed by the translation of that passage. Write nothing else: no notes, no alternatives, no original text.

An example. Given these two passages:

${to.given}

the whole reply is:

${to.reply}`;
}

const cutTail = (s, n) => (s.length > n ? `…${s.slice(s.length - n)}` : s);
const cutHead = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

/**
 * Everything sent for one group of passages.
 *   meta: { title, author, published }
 *   items: [{ id, text }] where text comes from passageMarkdown()
 *   ctx: { section, before: [{ text, translated }], after }
 */
function buildTranslateRequest(meta, items, ctx = {}, opts = {}) {
  const lang = opts.lang === "en" ? "en" : "zh";
  const parts = [];
  if (ctx.section) parts.push(`These passages come under the heading: ${ctx.section}`);
  if (ctx.before?.length) {
    parts.push(`Context only, do not translate. What comes just before:\n\n${ctx.before.map((c) => c.text + (c.translated ? `\n(already translated as: ${c.translated})` : "")).join("\n\n")}`);
  }
  parts.push(`Translate these:\n\n${items.map((it) => `[[${it.id}]]\n${it.text}`).join("\n\n")}`);
  if (ctx.after) parts.push(`Context only, do not translate. What comes next:\n\n${ctx.after}`);
  // Said last, where it is freshest: the two things a translator is most tempted to let slip.
  parts.push(`Before you reply, check two things. Each tagged passage is in ${TR_LANGUAGE[lang].name} from its first word to its last, a line it quotes in another language included. And every inline mark of the original (*emphasis*, a link, a note mark such as [1]) is there, round the words that translate the marked ones.`);
  const size = items.reduce((n, it) => n + estimateTokens(it.text), 0);
  return {
    system: [translateSystem(meta, lang)],
    messages: [{ role: "user", content: parts.join("\n\n———\n\n") }],
    // Room for the translation and, on models that reason first, for that too.
    maxTokens: clamp(Math.round(size * 2.4) + 900, 1600, 8000),
  };
}

/* ── reading the reply ── */

function tidyPassage(raw, type, partial) {
  let s = String(raw || "");
  // The next tag has only begun to arrive: it is not part of this passage.
  if (partial) s = s.replace(/\s*\[{1,2}[A-Za-z0-9_-]*\]?$/, "");
  s = s.trim();
  if (type === "h2" || type === "h3") s = s.replace(/^#{1,6}\s*/, "");
  else if (type === "li") s = s.replace(/^(?:[-*•]|\d{1,3}[.)、])\s+/, "");
  else if (type === "quote") s = s.replace(/^>\s*/, "");
  // A passage is one paragraph. Lines are joined, with no space where Chinese meets Chinese.
  s = s.replace(/\s*\n+\s*(?:>\s*)?/g, (m, at, all) => (isCjkish(all[at - 1]) || isCjkish(all[at + m.length]) ? "" : " "));
  return s.trim();
}

/**
 * The translations in a reply, by passage: Map(id -> text). `items` are the passages asked for
 * ({ id, type }). While the reply is still arriving (`partial`), the last one is unfinished.
 */
function parseTranslation(raw, items, partial = false) {
  const out = new Map();
  const text = String(raw || "");
  const types = new Map(items.map((it) => [it.id, it.type]));
  const cuts = [];
  const re = /\[\[\s*([A-Za-z0-9_-]+)\s*\]\]/g;
  let m;
  while ((m = re.exec(text))) cuts.push({ id: m[1], at: m.index, from: re.lastIndex });
  cuts.forEach((c, i) => {
    // A tag nobody asked for still ends the passage before it; what follows it is dropped.
    if (!types.has(c.id)) return;
    const last = i === cuts.length - 1;
    const body = tidyPassage(text.slice(c.from, last ? text.length : cuts[i + 1].at), types.get(c.id), partial && last);
    if (body && !out.has(c.id)) out.set(c.id, body);
  });
  // One passage needs no tag: a model that left it off has still answered.
  if (!cuts.length && items.length === 1 && !/\[\[/.test(text)) {
    const body = tidyPassage(text, items[0].type, partial);
    if (body) out.set(items[0].id, body);
  }
  return out;
}

/** A translation as plain words, for showing the model what was said before. */
const plainPassage = (md) => inlineRuns(md).map((r) => r.text).join("");

/* ── the queue ── */

const TR_BATCH = { tokens: 620, blocks: 8, parallel: 2 };

/**
 * Translates one text into one language.
 *   cached: { blockId: text } already stored      emit(blockId): that passage changed
 *   onPause(error): stopped until resumed          onBusy(): the number of requests changed
 * State of a passage: undefined (not asked for), or { status: "busy" | "done" | "error", text, error }.
 */
function createTranslator({ article, ix, lang, cached = {}, emit = () => {}, onPause = () => {}, onBusy = () => {} }) {
  const meta = { title: article.title, author: article.author, published: article.published };
  const blocks = article.blocks;
  const state = new Map();
  const tries = new Map();
  const running = new Set();
  const wanted = new Map();
  let near = [];
  let paused = null;
  let failures = 0;
  let stopped = false;

  const wants = (b) => {
    if (!wanted.has(b.id)) wanted.set(b.id, isPassage(b) && needsTranslation(blockText(b), lang));
    return wanted.get(b.id);
  };
  for (const b of blocks) if (cached[b.id] && wants(b)) state.set(b.id, { status: "done", text: cached[b.id] });

  /** The passage that gets translated just before this one, if there is one. */
  function previousWanted(bid) {
    for (let i = ix.order.get(bid) - 1; i >= 0; i--) if (wants(blocks[i])) return blocks[i].id;
    return null;
  }

  /** The next run of neighbouring passages the reader is at that nobody has asked for yet. */
  function nextBatch() {
    const first = near.find((bid) => !state.has(bid) && ix.byId.has(bid) && wants(ix.byId.get(bid)));
    if (!first) return null;
    // A passage waits for the one before it: its translation is part of what is sent, so that
    // names and terms carry over. Only a jump to another part of the text runs alongside.
    const prev = previousWanted(first);
    if (prev && state.get(prev)?.status === "busy") return null;
    const zone = new Set(near);
    const items = [];
    let size = 0;
    for (let i = ix.order.get(first); i < blocks.length && items.length < TR_BATCH.blocks; i++) {
      const b = blocks[i];
      if (!wants(b)) continue;
      if (state.has(b.id) || !zone.has(b.id)) break;
      const tokens = estimateTokens(blockText(b));
      if (items.length && size + tokens > TR_BATCH.tokens) break;
      items.push(b);
      size += tokens;
    }
    return items;
  }

  function contextFor(items) {
    const i0 = ix.order.get(items[0].id);
    const i1 = ix.order.get(items[items.length - 1].id);
    const before = [];
    let section = "";
    for (let i = i0 - 1; i >= 0 && (before.length < 2 || !section); i--) {
      const b = blocks[i];
      if (!isPassage(b)) continue;
      if (isHeading(b)) {
        if (!section) section = blockText(b).trim();
        // A heading that is not the one right above belongs to an earlier part: stop looking back.
        if (before.length) break;
        continue;
      }
      if (before.length < 2) {
        const st = state.get(b.id);
        before.unshift({ text: cutTail(blockText(b).trim(), 520), translated: st?.status === "done" ? cutTail(plainPassage(st.text), 420) : "" });
      }
    }
    let after = "";
    for (let i = i1 + 1; i < blocks.length; i++) {
      if (isPassage(blocks[i])) {
        after = cutHead(blockText(blocks[i]).trim(), 360);
        break;
      }
    }
    return { section, before, after };
  }

  function pause(err) {
    if (paused) return;
    paused = err;
    onPause(err);
  }

  async function run(items) {
    const ids = items.map((b) => b.id);
    const ctrl = new AbortController();
    running.add(ctrl);
    onBusy();
    for (const bid of ids) {
      state.set(bid, { status: "busy", text: "" });
      emit(bid);
    }
    const asked = items.map((b) => ({ id: b.id, type: b.type, text: passageMarkdown(b) }));
    const req = buildTranslateRequest(meta, asked, contextFor(items), { lang });
    let raw = "";
    let err = null;
    let truncated = false;
    try {
      for await (const ev of streamChat({ ...req, signal: ctrl.signal })) {
        if (ev.type === "text" || ev.type === "final") {
          raw = ev.type === "final" ? ev.text : raw + ev.text;
          for (const [bid, text] of parseTranslation(raw, asked, true)) {
            const st = state.get(bid);
            if (st && st.status === "busy" && st.text !== text) {
              st.text = text;
              emit(bid);
            }
          }
        } else if (ev.type === "done") truncated = !!ev.truncated;
        else if (ev.type === "error") err = ev;
        else if (ev.type === "aborted") err = { code: "stopped" };
      }
    } catch (e) {
      err = { code: "bad", detail: String(e?.message || e) };
    }
    running.delete(ctrl);
    if (stopped) return;
    if (err) {
      failures++;
      // Nothing is wrong with these passages when the fault is a missing or refused key: they
      // simply wait, and the reader is told once. Any other fault is marked where it happened.
      const setup = errorNeedsSetup(err);
      for (const bid of ids) {
        if (setup) state.delete(bid);
        else state.set(bid, { status: "error", error: err });
        emit(bid);
      }
      if (setup || failures >= 2) pause(err);
    } else {
      failures = 0;
      const parts = parseTranslation(raw, asked, false);
      // Cut off for length: the last passage that arrived may be missing its end.
      if (truncated && parts.size) parts.delete([...parts.keys()].pop());
      for (const bid of ids) {
        const text = parts.get(bid);
        if (text) {
          state.set(bid, { status: "done", text });
          Translations.set(bid, text);
        } else {
          // Left out of the reply: it goes round once more, then waits for the reader to retry.
          const n = (tries.get(bid) || 0) + 1;
          tries.set(bid, n);
          if (n < 2) state.delete(bid);
          else state.set(bid, { status: "error", error: { code: "empty" } });
        }
        emit(bid);
      }
    }
    onBusy();
    pump();
  }

  function pump() {
    if (stopped || paused) return;
    while (running.size < TR_BATCH.parallel) {
      const items = nextBatch();
      if (!items || !items.length) break;
      run(items);
    }
  }

  return {
    lang,
    get: (bid) => state.get(bid) || null,
    /** Whether this passage is one that gets translated at all. */
    wants: (bid) => ix.byId.has(bid) && wants(ix.byId.get(bid)),
    /** How many passages need translating, and how many are done. */
    count() {
      let total = 0;
      let done = 0;
      for (const b of blocks) {
        if (!wants(b)) continue;
        total++;
        if (state.get(b.id)?.status === "done") done++;
      }
      return { total, done };
    },
    /** The passages the reader is at, in reading order. */
    want(ids) {
      near = ids.slice().sort((a, b) => (ix.order.get(a) ?? 0) - (ix.order.get(b) ?? 0));
      pump();
    },
    /** Asks for one passage again, whatever happened to it before. */
    retry(bid) {
      if (state.get(bid)?.status === "busy") return;
      state.delete(bid);
      tries.delete(bid);
      Translations.drop(bid);
      if (!near.includes(bid)) near = [bid, ...near];
      emit(bid);
      this.resume();
    },
    resume() {
      paused = null;
      failures = 0;
      for (const [bid, st] of state) {
        if (st.status !== "error") continue;
        state.delete(bid);
        tries.delete(bid);
        emit(bid);
      }
      pump();
    },
    get paused() {
      return paused;
    },
    get busy() {
      return running.size > 0;
    },
    stop() {
      stopped = true;
      for (const c of running) c.abort();
      running.clear();
    },
  };
}
