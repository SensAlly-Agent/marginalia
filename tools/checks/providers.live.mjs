// Live check of the service adapters against the real APIs. Needs keys in the environment and
// spends a few cents. The adapters are the same code the page runs (fetch and streams behave
// the same in Node), so this proves the requests and the parsing; the page-side check proves CORS.
//
//   node tools/checks/providers.live.mjs [deepseek|openai|anthropic|all]

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { load, check, done, ROOT } from "./harness.mjs";

const which = process.argv[2] || "all";
const KEYS = { deepseek: process.env.DEEPSEEK_API_KEY || "", openai: process.env.OPENAI_API_KEY || "", anthropic: process.env.ANTHROPIC_API_KEY || "" };
const MODELS = { deepseek: "deepseek-flash", openai: "gpt-6-luna", anthropic: process.env.MG_CLAUDE_MODEL || "claude-haiku-5-5" };

const { ctx, run } = load(
  ["util.js", "providers.js"],
  { KEYS, MODELS },
  `const SETTINGS = { provider: "deepseek", models: { ...MODELS, custom: "" }, customUrl: "" }; const getKey = (p = SETTINGS.provider) => KEYS[p] || "";`
);
ctx.__req = null;

// A real text as the document, so caching has something worth caching.
const sample = JSON.parse(readFileSync(join(ROOT, "src/content/01-on-thinking-for-oneself.json"), "utf8"));
const docText = sample.blocks.map((b, i) => `[¶${i + 1}] ${b.runs.map((r) => r.text).join("")}`).join("\n\n");
const DOC = `Answer questions about the text below with a brief note.\n\n<text>\n${docText}\n</text>\n\nCite paragraphs as [¶n].`;

async function collect(req) {
  ctx.__req = req;
  return run(`(async () => {
    const events = []; let text = ""; const t0 = performance.now(); let first = 0;
    for await (const ev of streamChat(__req)) {
      events.push(ev.type === "text" ? { type: "text" } : ev);
      if (ev.type === "text") { text += ev.text; if (!first) first = Math.round(performance.now() - t0); }
      if (ev.type === "final") text = ev.text;
      if (__req.abortAfter && ev.type === "text" && text.length > __req.abortAfter) __req.controller.abort();
    }
    return { events, text, first, total: Math.round(performance.now() - t0) };
  })()`);
}
const kinds = (r) => r.events.map((e) => e.type).filter((t, i, a) => a[i - 1] !== t).join(" → ");
const last = (r, type) => [...r.events].reverse().find((e) => e.type === type);

for (const provider of ["deepseek", "openai", "anthropic"]) {
  if (which !== "all" && which !== provider) continue;
  if (!KEYS[provider]) {
    console.log(`(skipping ${provider}: no key in the environment)`);
    continue;
  }
  console.log(`\n── ${provider} (${MODELS[provider]}) ──`);
  const base = { provider, system: [DOC, "Length: one or two sentences. Today is 2026-12-06."] };

  // 1. A plain answer about the text.
  const a = await collect({ ...base, messages: [{ role: "user", content: "In one sentence: what does the author compare a disordered mind to? Cite the paragraph." }] });
  console.log(`  plain: ${kinds(a)} | first ${a.first}ms total ${a.total}ms | usage ${JSON.stringify(last(a, "usage")?.usage)}`);
  console.log(`    “${a.text.slice(0, 160).replace(/\n/g, " ")}”`);
  check(`${provider}: plain answer streams`, a.text.length > 20 && a.events.at(-1).type === "done", kinds(a));
  check(`${provider}: cites a paragraph`, /¶\s?\d+/.test(a.text), a.text);
  check(`${provider}: usage reported`, last(a, "usage")?.usage.input > 5000 && last(a, "usage")?.usage.output > 0, last(a, "usage"));

  // 2. The same text again: the document should come from the cache.
  const b = await collect({ ...base, messages: [{ role: "user", content: "In one sentence: what does he say reading forces upon the mind?" }] });
  const cached = last(b, "usage")?.usage.cached || 0;
  console.log(`  follow-up: cached ${cached} of ${last(b, "usage")?.usage.input} input tokens`);
  check(`${provider}: document is served from cache on the next question`, cached > 4000, last(b, "usage"));

  // 3. A question that needs the web.
  // Something no model can know without looking: models skip the search when they think they know.
  const s = await collect({ ...base, search: true, messages: [{ role: "user", content: "Use web search for this, it is outside the text: what is the latest stable version of Node.js today? One sentence, with a citation." }] });
  const src = last(s, "sources")?.sources || [];
  console.log(`  search: ${kinds(s)} | first ${s.first}ms total ${s.total}ms | sources ${src.length} | searches ${last(s, "usage")?.usage.searches}`);
  console.log(`    “${s.text.slice(0, 200).replace(/\n/g, " ")}”`);
  if (src[0]) console.log(`    [1] ${src[0].title} — ${src[0].site}${src[0].date ? " · " + src[0].date : ""}`);
  check(`${provider}: search announced`, s.events.some((e) => e.type === "search"), kinds(s));
  check(`${provider}: answer gives a version`, /2\d(\.\d+|\b)/.test(s.text), s.text);
  const marks = [...s.text.matchAll(/\[(\d+)\]/g)].map((m) => +m[1]);
  check(`${provider}: citations are numbered and each has a source`, marks.length > 0 && marks.every((n) => src.some((x) => x.n === n)), { marks, n: src.map((x) => x.n), text: s.text });
  check(`${provider}: no raw link markup left in the answer`, !/\]\(https?:/.test(s.text), s.text);

  // 4. A JSON reply with reasoning on (the brief's path).
  ctx.__req = { ...base, think: true, messages: [{ role: "user", content: 'Return JSON only, with this shape: {"gist": "one sentence on what the text argues", "cite": <the number of the paragraph that best supports it>}' }] };
  const j = await run(`completeJSON(__req)`);
  console.log(`  json: ${JSON.stringify(j.ok ? j.data : j.error).slice(0, 200)} | usage ${JSON.stringify(j.usage)}`);
  check(`${provider}: JSON reply parses`, j.ok && typeof j.data.gist === "string" && Number.isFinite(+j.data.cite), j);

  // 5. Stopping an answer part-way.
  const controller = new AbortController();
  const x = await collect({ ...base, signal: controller.signal, controller, abortAfter: 40, system: [DOC, "Length: thorough, about 300 words."], messages: [{ role: "user", content: "Summarise the whole essay in detail." }] });
  check(`${provider}: stop ends the stream quietly`, x.events.at(-1).type === "aborted", kinds(x));

  // 6. What a wrong key and a wrong model look like.
  const badKey = await collect({ ...base, key: "sk-invalid-key-for-testing", messages: [{ role: "user", content: "hi" }] });
  check(`${provider}: wrong key → auth`, badKey.events.at(-1).code === "auth", badKey.events.at(-1));
  const badModel = await collect({ ...base, model: "no-such-model-xyz", messages: [{ role: "user", content: "hi" }] });
  check(`${provider}: wrong model → model`, badModel.events.at(-1).code === "model", badModel.events.at(-1));

  // 7. Listing models (also the key check).
  ctx.__p = provider;
  const models = await run(`listModels(__p).then(m => m.map(x => x.id))`);
  console.log(`  models: ${models.slice(0, 8).join(", ")}${models.length > 8 ? ` … (${models.length})` : ""}`);
  check(`${provider}: models listed, default among them`, models.length > 0 && models.includes(run(`PROVIDERS[__p].defaultModel`)), models);
  const denied = await run(`listModels(__p, { key: "sk-invalid" }).then(() => "ok", e => e.code)`);
  check(`${provider}: listing with a wrong key → auth`, denied === "auth", denied);
}

done("providers (live)");
