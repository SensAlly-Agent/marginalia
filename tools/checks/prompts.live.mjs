// Live check of the wording: do the prompts get the behaviour the interface depends on?
// Spends a few cents.   node tools/checks/prompts.live.mjs [deepseek|openai|anthropic] [--brief] [--only=check,ask,...]
//   --brief   also the brief and the filing (always on for deepseek)
//   --only=   just some of: explain, define, connect, check, ask, follow, brief, shelve

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { load, check, eq, done, ROOT } from "./harness.mjs";

const provider = process.argv[2] || "deepseek";
const only = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const wanted = (part) => !only.length || only.includes(part);
const KEYS = { deepseek: process.env.DEEPSEEK_API_KEY || "", openai: process.env.OPENAI_API_KEY || "", anthropic: process.env.ANTHROPIC_API_KEY || "" };
const MODELS = { deepseek: "deepseek-flash", openai: "gpt-6-luna", anthropic: process.env.MG_CLAUDE_MODEL || "claude-haiku-5-5" };
const doc = { documentElement: { dataset: { lang: "zh" }, lang: "" }, querySelectorAll: () => [] };

const { ctx, run } = load(
  ["util.js", "i18n.js", "article.js", "library.js", "providers.js", "prompts.js", "ask.js"],
  { KEYS, MODELS, PROVIDER: provider, document: doc, requestAnimationFrame: (f) => setTimeout(f, 0), cancelAnimationFrame: clearTimeout },
  `const SETTINGS = { provider: PROVIDER, models: { ...MODELS, custom: "" }, customUrl: "", length: "normal", search: true, autoFile: true };
   const getKey = (p = SETTINGS.provider) => KEYS[p] || "";
   let ANSWER_LANG = "zh"; const answerLanguage = () => ANSWER_LANG;`
);

ctx.SAMPLE = JSON.parse(readFileSync(join(ROOT, "src/content/01-on-thinking-for-oneself.json"), "utf8"));
run(`const IX = indexArticle(SAMPLE); const DOC = docPayload(IX);`);

const ask = async (thread, opts = {}, history = []) => {
  ctx.__a = { thread, opts, history };
  return run(`(async () => { const req = buildRequest(DOC, __a.thread, __a.history, { length: "normal", lang: "zh", ...__a.opts }); const t0 = performance.now(); const r = await completeChat(req); return { ...r, ms: Math.round(performance.now() - t0) }; })()`);
};
const show = (label, r) => console.log(`  ${label} (${r.ms}ms${r.usage ? `, 输入 ${r.usage.input}/缓存 ${r.usage.cached}/输出 ${r.usage.output}` : ""}):\n    ${(r.text || JSON.stringify(r.error)).replace(/\n+/g, "\n    ").slice(0, 520)}`);
const cjkRatio = (s) => (s.match(/[一-鿿]/g) || []).length / Math.max(1, s.replace(/\s/g, "").length);
const marks = (s) => (s.match(/==[^=]+==/g) || []).length;
/** A half-width comma, colon or semicolon standing between two Chinese characters. */
const halfWidth = (s) => (String(s || "").match(/[一-鿿][,;:](?=[一-鿿])/g) || []).length;

console.log(`\n── ${provider} (${MODELS[provider]}) ──`);
const quote = "A library may be very large; but if it is in disorder, it is not so useful as one that is small but well arranged.";

// The conversation sent on a follow-up includes the first answer (unit check, no network).
eq(
  "history carries the first answer",
  run(`Ask.historyOf({ turns: [{ role: "assistant", content: "A0" }, { role: "user", content: "U1" }, { role: "assistant", content: "", error: { code: "rate" } }, { role: "user", content: "U2" }, { role: "assistant", content: "", streaming: true }] })`),
  [{ role: "assistant", content: "A0" }, { role: "user", content: "U1" }, { role: "user", content: "U2" }]
);
eq("short selections", run(`[isShortSelection("erudition"), isShortSelection("the art of literature"), isShortSelection("a man may have a great mass of knowledge"), isShortSelection("博学"), isShortSelection("读书足以怡情，足以傅彩")]`), [true, true, false, true, false]);

if (!KEYS[provider]) {
  console.log("(no key in the environment; skipping the live part)");
  done("prompts");
  process.exit();
}

// 1. Explain, in Chinese, about an English text.
if (wanted("explain")) {
const ex = await ask({ action: "explain", quote, from: 1, to: 1 }, { search: false });
show("解释", ex);
check("explain: answers in Chinese", ex.ok && cjkRatio(ex.text) > 0.5, ex.text);
check("explain: marks the key sentence exactly once", marks(ex.text) === 1, ex.text);
check("explain: cites a paragraph as [¶n]", /\[¶\d+\]/.test(ex.text), ex.text);
check("explain: stays near the length asked", ex.text.length < 330, ex.text.length);
check("explain: punctuated as Chinese, not with half-width marks", halfWidth(ex.text) === 0, ex.text);
}

// 2. Define a word, in English, short.
if (wanted("define")) {
const df = await ask({ action: "define", quote: "erudition", from: 4, to: 4 }, { lang: "en", length: "short", search: false });
show("Define", df);
check("define: answers in English and briefly", df.ok && cjkRatio(df.text) < 0.05 && df.text.split(/\s+/).length < 75, df.text);
}

// 3. Related: a list whose lines start with citations.
if (wanted("connect")) {
const co = await ask({ action: "connect", quote, from: 1, to: 1 }, { search: false });
show("文内关联", co);
check("connect: several lines begin with [¶n]", (co.text.match(/^\s*(?:[-*•]|\d+[.)、])?\s*\[¶\d+\]/gm) || []).length >= 2, co.text);
}

// 4. Fact-check must search, even for something the model thinks it knows.
if (wanted("check")) {
const ck = await ask({ action: "check", quote: "much reading deprives the mind of all elasticity", from: 4, to: 4 }, { search: true });
show("核查（联网）", ck);
check("check: a search was made and sources came back", ck.ok && ck.sources.length > 0 && (ck.usage?.searches || 0) > 0, { sources: ck.sources?.length, usage: ck.usage, error: ck.error });
const said = ck.text || "";
check("check: citations in the answer match the sources", [...said.matchAll(/\[(\d+)\]/g)].every((m) => ck.sources.some((s) => s.n === +m[1])) && /\[\d+\]/.test(said), said);
check("check: reports present-day evidence, not the text", /今|现|研究|证据|目前|当代/.test(said), said);
// A phrase quoted from a page in its own language is one thing; a note that is half in that language is another.
check("check: written in Chinese for the most part, whatever language the pages it found were in", cjkRatio(said.replace(/\[[^\]]*\]/g, "")) > 0.55, said);
// Models differ here from one run to the next: most mark the verdict, some set it in bold instead.
// The page copes with either (it falls back on the opening sentence), so two marks is the failure.
check("check: no more than one sentence is marked as the key", marks(said) <= 1, said);
console.log(`    ${marks(said) === 1 ? "the verdict is marked as the key sentence" : "note: the verdict was not marked with == this time"}`);
}

// 5. An ordinary question with search offered should NOT search for what the text says.
if (wanted("ask")) {
const nq = await ask({ action: "ask", quote, from: 1, to: 1, question: "作者在这里用图书馆比喻什么？" }, { search: true });
show("普通提问（提供搜索）", nq);
check("ask: no search for what the text itself says", (nq.usage?.searches || 0) === 0, nq.usage);
}

// 6. A whole-text question and a follow-up that only makes sense with the first answer in view.
if (wanted("follow")) {
const w1 = await ask({ action: "ask", at: 1, question: "这篇文章的核心论点是什么？" }, { search: false });
const w2 = await ask({ action: "ask", at: 1, question: "这篇文章的核心论点是什么？" }, { search: false, length: "short" }, [
  { role: "assistant", content: w1.text },
  { role: "user", content: "把你刚才的回答压缩成一句不超过二十个字的话。" },
]);
show("追问", w2);
check("follow-up: uses the earlier answer", w2.ok && w2.text.replace(/==|\[¶\d+\]|\s/g, "").length < 70, w2.text);
}

if ((provider === "deepseek" || process.argv.includes("--brief")) && wanted("brief")) {
  // 7. The brief.
  const br = await run(`(async () => { const t0 = performance.now(); const r = await completeJSON(buildBriefRequest(DOC, { lang: "zh" })); return { ok: r.ok, error: r.error, usage: r.usage, raw: r.data, data: r.ok ? cleanBrief(r.data, DOC) : null, ms: Math.round(performance.now() - t0) }; })()`);
  console.log(`  简报 (${br.ms}ms, ${JSON.stringify(br.usage)}):`);
  if (br.ok) {
    console.log(`    要旨：${br.data.gist}`);
    for (const c of br.data.claims) console.log(`    论点 ¶${c.cite}：${c.text}`);
    for (const c of br.data.caveats) console.log(`    留意 ¶${c.cite}：${c.text}`);
    console.log(`    章节：${br.data.sections.map((s) => `${s.start} ${s.title}`).join(" | ")}`);
  } else console.log("    ", br.error);
  check("brief: well formed", br.ok && br.data.gist.length > 10 && br.data.claims.length >= 3 && br.data.claims.length <= 5 && br.data.sections.length >= 4, br.data);
  check("brief: in Chinese", br.ok && cjkRatio(br.data.gist) > 0.5 && cjkRatio(br.data.sections.map((s) => s.title).join("")) > 0.5, br.data);
  check("brief: every claim cites a real paragraph", br.ok && br.data.claims.every((c) => c.cite >= 1 && c.cite <= 67), br.data?.claims);
  check("brief: sections start at the first paragraph and rise", br.ok && br.data.sections[0].start === 1 && br.data.sections.every((s, i, a) => i === 0 || s.start > a[i - 1].start), br.data?.sections);
  check("brief: has at least one caveat", br.ok && br.data.caveats.length >= 1, br.data?.caveats);
  check("brief: punctuated as Chinese, not with half-width marks", br.ok && halfWidth([br.data.gist, ...br.data.claims.map((c) => c.text), ...br.data.caveats.map((c) => c.text)].join("\n")) === 0, br.data?.gist);
}

if ((provider === "deepseek" || process.argv.includes("--brief")) && wanted("shelve")) {
  // 8. Filing: a topic and tags; and a title when the text has none.
  const sh = await run(`(async () => { const input = { title: SAMPLE.title, author: SAMPLE.author, excerpt: excerptOf(SAMPLE.blocks) }; const r = await completeJSON(buildShelveRequest(input, { lang: "zh" })); return r.ok ? cleanShelving(r.data, input) : r; })()`);
  console.log(`  归类：${JSON.stringify(sh)}`);
  // An essay by a philosopher on reading and thinking sits as well under one as under the other.
  check("shelve: files it under philosophy or learning, with tags", ["philosophy", "learning"].includes(sh.topic) && sh.tags.length >= 1, sh);
  const st = await run(`(async () => { const input = { excerpt: "读书足以怡情，足以傅彩，足以长才。其怡情也，最见于独处幽居之时；其傅彩也，最见于高谈阔论之中；其长才也，最见于处世判事之际。练达之士虽能分别处理细事或一一判别枝节，然纵观统筹、全局策划，则舍好学深思者莫属。", needTitle: true }; const r = await completeJSON(buildShelveRequest(input, { lang: "zh" })); return r.ok ? cleanShelving(r.data, input) : r; })()`);
  console.log(`  无标题文章：${JSON.stringify(st)}`);
  check("shelve: proposes a title in the text's language", typeof st.title === "string" && /[一-鿿]/.test(st.title) && st.title.length <= 20, st);
}

done(`prompts (${provider})`);
