// Talking to model services, straight from the page. Four adapters (DeepSeek, OpenAI, Claude,
// and any OpenAI-compatible endpoint) behind one stream of events, so nothing above this file
// knows which service is answering:
//
//   { type: "search", queries }   a web search has started
//   { type: "sources", sources }  the numbered web sources cited so far: [{ n, url, title, site, date }]
//   { type: "text", text }        more of the answer
//   { type: "final", text }       the whole answer again, with web citations written as [n]
//   { type: "usage", usage }      { input, cached, output, searches }
//   { type: "done", truncated? } | { type: "error", code, status?, detail? } | { type: "aborted" }
//
// No SDK: the app is one file with no dependencies, so these are plain fetch calls. Each service
// was checked to accept requests from a page opened from disk or served over https. The shapes
// handled below are the ones the services actually send (recorded with real keys), not only the
// documented ones.

/** A stand-in service, set only by dev.js for the interface checks. Never set in normal use. */
let DEV_MOCK = null;

const PROVIDERS = {
  deepseek: {
    key: "deepseek",
    name: "DeepSeek",
    search: true,
    defaultModel: "deepseek-flash",
    keysUrl: "https://platform.deepseek.com/api_keys",
    keyHint: "sk-…",
  },
  openai: {
    key: "openai",
    name: "OpenAI",
    search: true,
    defaultModel: "gpt-6-luna",
    keysUrl: "https://platform.openai.com/api-keys",
    keyHint: "sk-…",
  },
  anthropic: {
    key: "anthropic",
    name: "Claude",
    search: true,
    defaultModel: "claude-opus-5-5",
    keysUrl: "https://platform.claude.com/settings/keys",
    keyHint: "sk-ant-…",
  },
  custom: {
    key: "custom",
    name: "Custom",
    search: false,
    defaultModel: "",
    keysUrl: "",
    keyHint: "",
  },
};
const PROVIDER_KEYS = Object.keys(PROVIDERS);

const modelFor = (provider = SETTINGS.provider) => (SETTINGS.models[provider] || "").trim() || PROVIDERS[provider].defaultModel;
/** Whether the chosen service can look things up, and the reader has left that on. */
const searchAvailable = (provider = SETTINGS.provider) => !!PROVIDERS[provider]?.search;
/** A service is ready when it has a key (a custom endpoint needs an address and a model instead). */
function providerReady(provider = SETTINGS.provider) {
  if (provider === "mock") return !!DEV_MOCK;
  if (provider === "custom") return !!customBase() && !!modelFor("custom");
  return !!getKey(provider);
}

/** The endpoint a reader typed, tidied: "host/v1", "host/v1/" and "host/v1/chat/completions" all work. */
function customBase(raw = SETTINGS.customUrl) {
  let u = String(raw || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  u = u.replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  try {
    return new URL(u).href.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

/* ── server-sent events ── */

const STREAM_IDLE_MS = 90000;

/** Reads a response body as SSE frames. Gives up if the stream goes silent for too long. */
async function* readSSE(res, signal) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      let timer;
      const idle = new Promise((_, rej) => (timer = setTimeout(() => rej(new ProviderError("network", { detail: "stream went silent" })), STREAM_IDLE_MS)));
      let chunk;
      try {
        chunk = await Promise.race([reader.read(), idle]);
      } finally {
        clearTimeout(timer);
      }
      if (chunk.done) break;
      buf += decoder.decode(chunk.value, { stream: true });
      if (buf.includes("\r")) buf = buf.replace(/\r\n?/g, "\n");
      let at;
      while ((at = buf.indexOf("\n\n")) >= 0) {
        const frame = buf.slice(0, at);
        buf = buf.slice(at + 2);
        let event = "message";
        let data = "";
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += (data ? "\n" : "") + line.slice(5).replace(/^ /, "");
        }
        if (data) yield { event, data };
      }
      if (signal?.aborted) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/* ── errors ── */

class ProviderError extends Error {
  constructor(code, { status, detail } = {}) {
    super(detail || code);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/** Turns an HTTP failure into one of a few causes the interface can explain. */
function errorFromResponse(status, bodyText) {
  let detail = String(bodyText || "").slice(0, 400);
  try {
    const j = JSON.parse(bodyText);
    const e = j.error ?? j;
    detail = (typeof e === "string" ? e : e.message || e.msg || j.message || detail).toString().slice(0, 400);
  } catch {}
  let code = "bad";
  if (status === 401 || status === 403) code = "auth";
  else if (status === 402 || /insufficient.{0,12}(balance|quota|credit)|billing|payment/i.test(detail)) code = "balance";
  else if (status === 429) code = "rate";
  else if (status === 404) code = "model";
  else if (status >= 500) code = "server";
  else if (/context.{0,20}(length|window)|too (long|large|many tokens)|maximum.{0,20}tokens|prompt is too long/i.test(detail)) code = "too-long";
  else if (/model.{0,40}(not (found|exist)|does not exist|unknown|invalid)|no such model|supported.{0,24}model names/i.test(detail)) code = "model";
  return new ProviderError(code, { status, detail });
}

async function post(url, headers, body, signal) {
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal?.aborted) throw new ProviderError("aborted");
    throw new ProviderError("network", { detail: String(e?.message || e) });
  }
  if (!res.ok || !res.body) throw errorFromResponse(res.status, await res.text().catch(() => ""));
  return res;
}

/* ── web sources ── */

/** Tracking parameters services add to the addresses they return. */
function cleanSourceUrl(url) {
  try {
    const address = new URL(url);
    const tracking = [...address.searchParams.keys()].filter((name) => /^(utm_|trk$|ref$|ref_src$|fbclid$|gclid$)/i.test(name));
    tracking.forEach((name) => address.searchParams.delete(name));
    if (/^#\d+$/.test(address.hash)) address.hash = "";
    return address.href;
  } catch {
    return url;
  }
}

/** Numbers each source the first time it is cited; the same page keeps its number. */
function sourceList() {
  const list = [];
  const byUrl = new Map();
  return {
    list,
    cite(rawUrl, title, date) {
      const url = safeUrl(cleanSourceUrl(rawUrl || ""));
      if (!url) return 0;
      const hit = byUrl.get(url);
      if (hit) {
        if (title && (!hit.title || hit.title === hit.site)) hit.title = String(title).trim().slice(0, 160);
        return hit.n;
      }
      const site = siteOf(url);
      const s = { n: list.length + 1, url, title: String(title || site).trim().slice(0, 160) || site, site };
      const d = String(date || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) s.date = d;
      list.push(s);
      byUrl.set(url, s);
      return s.n;
    },
    /**
     * Keeps a passage of the page behind its number: the page's own words that a statement in
     * the answer rests on. A reader sees it by pointing at the number. Three to a source at
     * most; a passage that is part of one already kept is not kept twice.
     */
    quote(n, words) {
      const s = list[n - 1];
      const passage = String(words || "").replace(/\s+/g, " ").trim().slice(0, 320);
      if (!s || passage.length < 12) return false;
      const kept = (s.quotes ||= []);
      const at = kept.findIndex((q) => q.includes(passage) || passage.includes(q));
      if (at >= 0) {
        if (passage.length <= kept[at].length) return false;
        kept[at] = passage;
        return true;
      }
      if (kept.length >= 3) return false;
      kept.push(passage);
      return true;
    },
    snapshot() {
      return list.map((s) => (s.quotes ? { ...s, quotes: [...s.quotes] } : { ...s }));
    },
  };
}

/** How many characters the longest run shared by two strings has. Both are short (a sentence, a passage). */
function longestShared(a, b) {
  let best = 0;
  let above = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const row = new Uint16Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) {
      if (a.charCodeAt(i - 1) !== b.charCodeAt(j - 1)) continue;
      row[j] = above[j - 1] + 1;
      if (row[j] > best) best = row[j];
    }
    above = row;
  }
  return best;
}

/**
 * Whether a stretch of an answer is the page's passage over again, not a statement about it:
 * most of the shorter of the two is one unbroken run found in the other.
 */
function repeatsPassage(words, passage) {
  const plain = (s) => String(s || "").toLowerCase().replace(/[\s\u00a0]+/g, " ").replace(/[“”"'‘’]/g, "").trim();
  const a = plain(words);
  const b = plain(passage);
  if (a.length < 20 || b.length < 20) return false;
  return longestShared(a, b) >= Math.max(20, Math.min(a.length, b.length) * 0.6);
}

/**
 * How far a stretch of words is from the language of the note it sits in: 0 when it is in the
 * note's language, 1 for a phrase in another (no Chinese at all in a Chinese note, nothing but
 * Chinese in an English one), 2 when that phrase is as long as a sentence.
 */
function foreignToNote(words, noteIsChinese) {
  const han = (words.match(/[\u3400-\u9fff]/g) || []).length;
  const latin = (words.match(/[A-Za-z]{2,}/g) || []).length;
  if (noteIsChinese) return han > 0 || latin < 4 ? 0 : latin >= 8 ? 2 : 1;
  return latin > 1 || han < 8 ? 0 : han >= 16 ? 2 : 1;
}

/**
 * Whether a stretch that carries a source is the page speaking and not the note. Seen on the
 * wire: the smallest model states a finding in the reader's language and then sets down a
 * sentence of the page, in the page's language, before the mark. Often that sentence is the
 * passage the service quotes, word for word; as often it is another sentence of the same page.
 * So a whole sentence in the page's language counts by itself, and a shorter phrase counts when
 * it repeats the quoted passage.
 */
function pageSpeaking(words, passages, noteIsChinese) {
  const far = foreignToNote(words, noteIsChinese);
  return far === 2 || (far === 1 && passages.some((p) => repeatsPassage(words, p)));
}

/**
 * Markdown links in an answer become numbered citations: "([site](url))" → "[1]". Services
 * that search write their sources inline this way; the reader sees one consistent style.
 */
function linksToCitations(text, sources) {
  const link = "\\[([^\\]]*)\\]\\((https?:\\/\\/(?:[^\\s()]|\\([^\\s()]*\\))+)\\)";
  const group = new RegExp(`[ \\t]*\\(?\\s*${link}(?:\\s*[,;，；]?\\s*${link})*\\s*\\)?`, "g");
  const one = new RegExp(link, "g");
  return text.replace(group, (whole) => {
    const marks = [];
    for (const m of whole.matchAll(one)) {
      const n = sources.cite(m[2], m[1]);
      if (n && !marks.includes(n)) marks.push(n);
    }
    return marks.length ? marks.map((n) => `[${n}]`).join("") : whole;
  });
}

/** Inserts [n] marks at positions counted in characters (code points), from the end backwards. */
function insertMarks(text, marksAt) {
  const chars = Array.from(text);
  const ends = [...marksAt.keys()].sort((a, b) => b - a);
  for (const end of ends) {
    const at = clamp(end, 0, chars.length);
    // A citation follows the words it supports, before any space left where the service removed its own mark.
    let i = at;
    while (i > 0 && /\s/.test(chars[i - 1])) i--;
    chars.splice(i, at - i, marksAt.get(end).map((n) => `[${n}]`).join(""));
  }
  // The same gap can sit on the other side of the mark, before the full stop.
  return chars.join("").replace(/((?:\[\d+\])+)[ \t]+(?=[.,;:!?。，；：！？)）])/g, "$1");
}

/* ── OpenAI-compatible chat completions: DeepSeek and custom endpoints ── */

async function* chatCompletionsStream(req, cfg) {
  const messages = [...req.system.filter(Boolean).map((content) => ({ role: "system", content })), ...req.messages];
  const body = { model: req.model, messages, stream: true, stream_options: { include_usage: true }, max_tokens: req.maxTokens };
  if (cfg.deepseek) {
    // Thinking is off for notes in the margin (measured: a third of the time, and with it on a
    // search can spend the whole budget before a word is written) and on for the brief.
    body.thinking = { type: req.think ? "enabled" : "disabled" };
    if (!req.think) body.temperature = 0.4;
    if (req.search) body.tools = [{ type: "deepseek_web_search" }];
  } else body.temperature = 0.4;
  if (req.json) body.response_format = { type: "json_object" };

  const headers = req.key ? { authorization: `Bearer ${req.key}` } : {};
  let res;
  try {
    res = await post(cfg.url, headers, body, req.signal);
  } catch (e) {
    // Some compatible servers reject fields they do not know. Try once more with only the basics.
    if (!cfg.deepseek && e.code === "bad") {
      delete body.stream_options;
      delete body.response_format;
      res = await post(cfg.url, headers, body, req.signal);
    } else throw e;
  }

  const sources = sourceList();
  const found = new Map();
  let text = "";
  let sawReasoning = false;
  let annotations = null;
  let usage = null;
  let finish = null;

  for await (const frame of readSSE(res, req.signal)) {
    if (frame.data === "[DONE]") break;
    let chunk;
    try {
      chunk = JSON.parse(frame.data);
    } catch {
      continue;
    }
    if (chunk.error) throw new ProviderError("server", { detail: chunk.error.message || String(chunk.error) });
    const choice = chunk.choices?.[0];
    const ev = choice?.server_tool_event;
    if (ev?.type === "call_started" && ev.call?.type === "deepseek_web_search") yield { type: "search", queries: ev.call.action?.queries || [] };
    if (ev?.type === "call_completed") for (const s of ev.call?.sources || []) if (s.url) found.set(cleanSourceUrl(s.url), s);
    const delta = choice?.delta;
    if (delta?.reasoning_content || delta?.reasoning) sawReasoning = true;
    if (delta?.content) {
      text += delta.content;
      yield { type: "text", text: delta.content };
    }
    if (delta?.annotations?.length) annotations = delta.annotations;
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (chunk.usage && typeof chunk.usage.completion_tokens === "number") {
      const u = chunk.usage;
      usage = {
        input: u.prompt_tokens || 0,
        cached: u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? 0,
        output: u.completion_tokens || 0,
        searches: u.server_tool_use?.tool_search || 0,
      };
    }
  }
  if (req.signal?.aborted) return yield { type: "aborted" };

  // DeepSeek says which stretch of the answer each source supports only once the answer is whole.
  if (annotations) {
    const marksAt = new Map();
    for (const a of annotations) {
      const c = a.url_citation || a;
      if (!c?.url || typeof c.end_index !== "number") continue;
      const known = found.get(cleanSourceUrl(c.url));
      const n = sources.cite(c.url, c.title || known?.title, known?.published_at);
      if (!n) continue;
      const at = marksAt.get(c.end_index) || [];
      if (!at.includes(n)) at.push(n);
      marksAt.set(c.end_index, at);
    }
    if (marksAt.size) {
      text = insertMarks(text, marksAt);
      yield { type: "sources", sources: sources.snapshot() };
      yield { type: "final", text };
    }
  }
  if (usage) yield { type: "usage", usage };
  if (!text.trim()) throw new ProviderError(sawReasoning ? "only-thinking" : "empty");
  yield { type: "done", truncated: finish === "length" };
}

/* ── OpenAI: the Responses API ── */

const openaiReasons = (model) => /^(gpt-[5-9]|o\d)/i.test(model);

async function* openaiStream(req) {
  const input = [...req.system.filter(Boolean).map((content) => ({ role: "system", content })), ...req.messages];
  const body = { model: req.model, input, stream: true, max_output_tokens: req.maxTokens, store: false };
  if (req.search) body.tools = [{ type: "web_search" }];
  if (openaiReasons(req.model)) body.reasoning = { effort: req.think ? "medium" : "low" };
  if (req.json) body.text = { format: { type: "json_object" } };

  let res;
  try {
    res = await post("https://api.openai.com/v1/responses", { authorization: `Bearer ${req.key}` }, body, req.signal);
  } catch (e) {
    // OpenAI turns a wrong key away with a reply that a web page is not allowed to read, so
    // from here a wrong key looks exactly like no connection. Its list of models does answer
    // in a way the page can read: one more question there tells the two apart.
    if (e?.code !== "network") throw e;
    const told = await listModels("openai", { key: req.key }).then(
      () => null,
      (why) => why
    );
    throw told?.code === "auth" ? told : e;
  }
  const sources = sourceList();
  let text = "";
  let usage = null;
  let truncated = false;
  let searching = new Set();

  for await (const frame of readSSE(res, req.signal)) {
    let ev;
    try {
      ev = JSON.parse(frame.data);
    } catch {
      continue;
    }
    switch (ev.type) {
      case "response.web_search_call.in_progress":
      case "response.web_search_call.searching":
        if (!searching.has(ev.item_id)) {
          searching.add(ev.item_id);
          yield { type: "search", queries: [] };
        }
        break;
      case "response.output_item.done":
        if (ev.item?.type === "web_search_call") {
          const a = ev.item.action || {};
          const queries = a.queries || (a.query ? [a.query] : []);
          if (queries.length) yield { type: "search", queries };
        }
        break;
      case "response.output_text.delta":
        if (ev.delta) {
          text += ev.delta;
          yield { type: "text", text: ev.delta };
        }
        break;
      case "response.refusal.delta":
        if (ev.delta) {
          text += ev.delta;
          yield { type: "text", text: ev.delta };
        }
        break;
      case "response.output_text.annotation.added":
        if (ev.annotation?.type === "url_citation" && sources.cite(ev.annotation.url, ev.annotation.title)) yield { type: "sources", sources: sources.snapshot() };
        break;
      case "response.completed":
      case "response.incomplete": {
        const u = ev.response?.usage;
        if (u) usage = { input: u.input_tokens || 0, cached: u.input_tokens_details?.cached_tokens || 0, output: u.output_tokens || 0, searches: searching.size };
        if (ev.type === "response.incomplete") truncated = true;
        break;
      }
      case "response.failed":
        throw new ProviderError("server", { detail: ev.response?.error?.message || "response failed" });
      case "error":
        throw new ProviderError("server", { detail: ev.message || ev.error?.message || "stream error" });
    }
  }
  if (req.signal?.aborted) return yield { type: "aborted" };

  // After a search the answer carries its sources as inline links; they become the same numbered
  // marks as everywhere else. With no search, a link is part of what was written (a translated
  // passage keeps the links of its original) and is left exactly as it is.
  const searched = req.search && (searching.size > 0 || sources.list.length > 0);
  const cited = searched ? linksToCitations(text, sources) : text;
  if (cited !== text) {
    text = cited;
    yield { type: "sources", sources: sources.snapshot() };
    yield { type: "final", text };
  }
  if (usage) yield { type: "usage", usage };
  if (!text.trim()) throw new ProviderError("empty");
  yield { type: "done", truncated };
}

/* ── Claude: the Messages API ── */

const ANTHROPIC_VERSION = "2026-10-21";
/** Effort is the depth control on current models; the oldest ones still served reject the field. */
const claudeTakesEffort = (m) => !/(claude-3|haiku-4|sonnet-4-5|opus-4-[015](?!\d)|sonnet-4-0|opus-4-0)/.test(m);
/** Models that take the current web search tool; the rest get the earlier one. */
const claudeNewSearch = (m) => /(fable|mythos|opus-(4-[6-9]|[5-9])|sonnet-(4-6|[5-9]))/.test(m);
/**
 * How long a model looks before it writes. The larger models answer well at "low", and take
 * "medium" for the brief. The smallest one runs at "medium" throughout, a level found by trying
 * them all against the real service: at "low" it broke the finer rules (a quoted line left in
 * its own language, its own second thoughts written into a translation); at "medium" it kept
 * every one for a second or so more; at "max" it kept them too, but took minutes over each
 * answer and cost more than the next model up does at "low".
 */
const claudeThinksMore = (m) => claudeTakesEffort(m) && /haiku/.test(m);
const claudeEffort = (m, think) => (think || claudeThinksMore(m) ? "medium" : "low");
/** Models that can hand a declined request to another model on the server. */
const claudeFallback = (m) => /^claude-(fable-5-[12]|opus-5|sonnet-5-5)/.test(m);

async function* anthropicStream(req) {
  const [doc, ...notes] = req.system.filter(Boolean);
  // The text being read goes first and is marked cacheable: every follow-up on the same text reads it at the cached rate.
  const system = [{ type: "text", text: doc, cache_control: { type: "ephemeral" } }, ...notes.map((text) => ({ type: "text", text }))];
  const headers = { "x-api-key": req.key, "anthropic-version": ANTHROPIC_VERSION, "anthropic-dangerous-direct-browser-access": "true" };
  // Thinking is spent from the same allowance as the answer. A model asked to think more is
  // given twice the room, and never so little that the thinking alone could use it up: a
  // model that thinks its allowance away stops before it has written a word.
  const maxTokens = claudeThinksMore(req.model) ? Math.max(4000, req.maxTokens * 2) : req.maxTokens;
  const body = { model: req.model, max_tokens: maxTokens, stream: true, system, messages: req.messages.map(({ role, content }) => ({ role, content })) };
  if (claudeTakesEffort(req.model)) body.output_config = { effort: claudeEffort(req.model, req.think) };
  if (req.search) {
    // Called directly, not through code execution: measured at about a third of the wait, and each
    // claim comes back tied to the page that supports it.
    // Two searches at most: each one adds ten to thirty thousand tokens of results to the prompt.
    body.tools = [claudeNewSearch(req.model) ? { type: "web_search_20260209", name: "web_search", max_uses: 2, allowed_callers: ["direct"] } : { type: "web_search_20250305", name: "web_search", max_uses: 2 }];
  }
  if (claudeFallback(req.model)) {
    headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
    body.fallbacks = "default";
  }

  const sources = sourceList();
  const usage = { input: 0, cached: 0, output: 0, searches: 0 };
  let text = "";
  let stop = null;

  // A long search can pause the turn; it is resumed by sending back what came so far.
  for (let round = 0; round < 4; round++) {
    const res = await post("https://api.anthropic.com/v1/messages", headers, body, req.signal);
    const blocks = [];
    const partial = new Map();
    /**
     * A stretch of the answer that carries a source is kept back until it ends. It is a clause
     * at most, so the reader waits a moment for it, and only then can it be told what it is:
     * the answer's own words, which are written out with the mark after them ("…2026.[1] Next"),
     * or the page's passage over again in the page's language, which the smallest model
     * sometimes sets down straight after saying the same thing in the reader's. That passage
     * is not written into the note a second time. Nothing is thrown away: it is kept with its
     * source, and pointing at the number shows it.
     */
    const held = new Map();
    // Spaces at the end of a plain stretch wait to see what follows. Before words they are
    // written; before a mark standing alone (its words left out) they are dropped, so that the
    // mark sits against the statement it belongs to.
    let space = "";
    stop = null;

    for await (const frame of readSSE(res, req.signal)) {
      let ev;
      try {
        ev = JSON.parse(frame.data);
      } catch {
        continue;
      }
      if (ev.type === "error") throw new ProviderError(/overloaded/.test(ev.error?.type || "") ? "server" : "bad", { detail: ev.error?.message });
      if (ev.type === "message_start") {
        const u = ev.message?.usage || {};
        usage.cached += u.cache_read_input_tokens || 0;
        usage.input += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      } else if (ev.type === "content_block_start") {
        const b = ev.content_block || {};
        blocks[ev.index] = { ...b };
        if (b.type === "server_tool_use" && b.name === "web_search") {
          partial.set(ev.index, "");
          yield { type: "search", queries: b.input?.query ? [b.input.query] : [] };
        } else if (b.type === "text" && Array.isArray(b.citations)) held.set(ev.index, { words: b.text || "", marks: [], passages: [] });
        if (b.type === "text" && b.text && !held.has(ev.index)) {
          text += space + b.text;
          yield { type: "text", text: space + b.text };
          space = "";
        }
      } else if (ev.type === "content_block_delta") {
        const d = ev.delta || {};
        const b = blocks[ev.index];
        if (d.type === "text_delta" && d.text) {
          if (b) b.text = (b.text || "") + d.text;
          const h = held.get(ev.index);
          if (h) h.words += d.text;
          else {
            const all = space + d.text;
            const solid = all.replace(/[ \t]+$/, "");
            space = all.slice(solid.length);
            if (solid) {
              text += solid;
              yield { type: "text", text: solid };
            }
          }
        } else if (d.type === "citations_delta" && d.citation) {
          if (b) (b.citations ||= []).push(d.citation);
          const n = d.citation.url ? sources.cite(d.citation.url, d.citation.title) : 0;
          const h = held.get(ev.index) || held.set(ev.index, { words: "", marks: [], passages: [] }).get(ev.index);
          if (n) h.passages.push({ n, words: d.citation.cited_text || "" });
          if (n && !h.marks.includes(n)) {
            h.marks.push(n);
            yield { type: "sources", sources: sources.snapshot() };
          }
        } else if (d.type === "input_json_delta") {
          if (partial.has(ev.index)) partial.set(ev.index, partial.get(ev.index) + (d.partial_json || ""));
          if (b) b._json = (b._json || "") + (d.partial_json || "");
        } else if (d.type === "thinking_delta") {
          if (b) b.thinking = (b.thinking || "") + (d.thinking || "");
        } else if (d.type === "signature_delta") {
          if (b) b.signature = d.signature;
        }
      } else if (ev.type === "content_block_stop") {
        const b = blocks[ev.index];
        if (b && b._json !== undefined) {
          try {
            b.input = JSON.parse(b._json || "{}");
          } catch {}
          delete b._json;
        }
        if (partial.has(ev.index) && b?.input?.query) yield { type: "search", queries: [b.input.query] };
        const h = held.get(ev.index);
        if (h) {
          held.delete(ev.index);
          const words = h.words.replace(/\s+$/, "");
          const gap = h.words.slice(words.length);
          const noteIsChinese = req.lang ? req.lang === "zh" : /[\u3400-\u9fff]/.test(text);
          const repeated = pageSpeaking(words, h.passages.map((p) => p.words), noteIsChinese);
          // Everything goes behind the number: first the words left out of the note, if any, so
          // that nothing the model wrote is lost, then the passage the service quotes.
          let kept = false;
          for (const p of h.passages) {
            if (repeated) kept = sources.quote(p.n, words) || kept;
            kept = sources.quote(p.n, p.words) || kept;
          }
          const out = (repeated ? "" : space + words) + h.marks.map((n) => `[${n}]`).join("") + gap;
          space = "";
          if (out) {
            text += out;
            yield { type: "text", text: out };
          }
          if (kept) yield { type: "sources", sources: sources.snapshot() };
        }
      } else if (ev.type === "message_delta") {
        if (ev.delta?.stop_reason) stop = ev.delta.stop_reason;
        const u = ev.usage || {};
        if (u.output_tokens) usage.output += u.output_tokens;
        if (u.server_tool_use?.web_search_requests) usage.searches += u.server_tool_use.web_search_requests;
        // The closing count includes what searches added to the prompt; keep the larger figure.
        const total = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
        if (round === 0 && total > usage.input) usage.input = total;
      }
    }
    if (req.signal?.aborted) return yield { type: "aborted" };
    // Whatever space was still waiting belongs to the text: a turn that pauses goes on after it.
    if (space) {
      text += space;
      yield { type: "text", text: space };
    }
    if (stop !== "pause_turn") break;
    const sofar = blocks
      .filter((b) => b && !(b.type === "text" && !b.text))
      .map((b) => {
        if (b.type !== "text" || b.citations?.length) return b;
        const { citations, ...rest } = b;
        return rest;
      });
    body.messages = [...body.messages, { role: "assistant", content: sofar }];
  }

  if (stop === "refusal" && !text.trim()) throw new ProviderError("refused");
  yield { type: "usage", usage };
  // Nothing written, and the allowance spent: it went on thinking.
  if (!text.trim()) throw new ProviderError(stop === "max_tokens" ? "only-thinking" : "empty");
  yield { type: "done", truncated: stop === "max_tokens" };
}

/* ── one way in ── */

/**
 * Streams an answer from the reader's chosen service.
 *   system: [the text being read, ...short notes]   messages: [{ role, content }]
 *   search: allow a web search   think: reason first (the brief)   json: the reply is one JSON object
 */
async function* streamChat(req) {
  const provider = req.provider || SETTINGS.provider;
  const key = req.key ?? getKey(provider);
  const model = (req.model || modelFor(provider)).trim();
  const think = !!req.think;
  const full = {
    ...req,
    provider,
    key,
    model,
    think,
    search: !!req.search && searchAvailable(provider),
    // Models that reason spend from the same budget before they write, so they get more room.
    maxTokens: req.maxTokens || (think ? 16000 : provider === "anthropic" || provider === "openai" ? 4000 : 1400),
  };
  try {
    if (provider === "mock" && DEV_MOCK) return yield* DEV_MOCK(full);
    if (provider !== "custom" && !key) throw new ProviderError("no-key");
    if (provider === "custom" && !customBase()) throw new ProviderError("no-endpoint");
    if (!model) throw new ProviderError("no-model");
    if (provider === "deepseek") yield* chatCompletionsStream(full, { deepseek: true, url: "https://api.deepseek.com/chat/completions" });
    else if (provider === "openai") yield* openaiStream(full);
    else if (provider === "anthropic") yield* anthropicStream(full);
    else yield* chatCompletionsStream(full, { url: `${customBase()}/chat/completions` });
  } catch (e) {
    if (req.signal?.aborted || e?.code === "aborted") yield { type: "aborted" };
    else if (e instanceof ProviderError) yield { type: "error", code: e.code, status: e.status, detail: e.detail, provider };
    else {
      console.error(e);
      yield { type: "error", code: "bad", detail: String(e?.message || e), provider };
    }
  }
}

/** Runs a request to the end and returns what it produced. */
async function completeChat(req) {
  let text = "";
  let sources = [];
  let usage = null;
  let truncated = false;
  for await (const ev of streamChat(req)) {
    if (ev.type === "text") text += ev.text;
    else if (ev.type === "final") text = ev.text;
    else if (ev.type === "sources") sources = ev.sources;
    else if (ev.type === "usage") usage = ev.usage;
    else if (ev.type === "done") truncated = !!ev.truncated;
    else if (ev.type === "error") return { ok: false, error: ev, usage };
    else if (ev.type === "aborted") return { ok: false, aborted: true };
  }
  return { ok: true, text, sources, usage, truncated };
}

/** A reply that should be one JSON object: taken from the first brace to the last, whatever surrounds it. */
async function completeJSON(req) {
  const r = await completeChat({ ...req, json: true });
  if (!r.ok) return r;
  const raw = r.text;
  const from = raw.indexOf("{");
  const to = raw.lastIndexOf("}");
  if (from < 0 || to <= from) return { ok: false, error: { type: "error", code: "not-json" } };
  try {
    return { ok: true, data: JSON.parse(raw.slice(from, to + 1)), usage: r.usage };
  } catch {
    return { ok: false, error: { type: "error", code: "not-json" } };
  }
}

/* ── models and keys ── */

const NOT_CHAT = /(image|realtime|transcribe|tts|audio|embedding|moderation|whisper|dall-e|live|search-preview|instruct|babbage|davinci|computer-use|sora|codex)/i;

/**
 * The models a key can use, newest first. Doubles as the key check: listing models costs
 * nothing and fails cleanly when a key is wrong.
 */
async function listModels(provider, { key = getKey(provider), signal } = {}) {
  let url;
  let headers = {};
  if (provider === "deepseek") {
    url = "https://api.deepseek.com/models";
    headers = { authorization: `Bearer ${key}` };
  } else if (provider === "openai") {
    url = "https://api.openai.com/v1/models";
    headers = { authorization: `Bearer ${key}` };
  } else if (provider === "anthropic") {
    url = "https://api.anthropic.com/v1/models?limit=100";
    headers = { "x-api-key": key, "anthropic-version": ANTHROPIC_VERSION, "anthropic-dangerous-direct-browser-access": "true" };
  } else {
    if (!customBase()) throw new ProviderError("no-endpoint");
    url = `${customBase()}/models`;
    if (key) headers = { authorization: `Bearer ${key}` };
  }
  let res;
  try {
    res = await fetch(url, { headers, signal: signal || AbortSignal.timeout(12000) });
  } catch (e) {
    throw new ProviderError("network", { detail: String(e?.message || e) });
  }
  if (!res.ok) throw errorFromResponse(res.status, await res.text().catch(() => ""));
  const j = await res.json().catch(() => ({}));
  const rows = Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : [];
  let models = rows
    .map((m) => ({ id: m.id || m.name, label: m.display_name || m.id || m.name, created: typeof m.created === "number" ? m.created : Date.parse(m.created_at || "") / 1000 || 0 }))
    .filter((m) => typeof m.id === "string" && m.id);
  if (provider === "openai") models = models.filter((m) => /^(gpt-|o\d|chatgpt-)/i.test(m.id) && !NOT_CHAT.test(m.id));
  models.sort((a, b) => b.created - a.created || a.id.localeCompare(b.id));
  return models;
}
