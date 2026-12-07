// Translation against the real services: does each one keep to the form asked for (a tag before
// every passage, nothing else), translate into the right language, keep inline marks, and use
// the context it is given. Needs keys in the environment and spends a little (about a dozen
// short requests per service).
//
//   node tools/checks/translate.live.mjs [deepseek|openai|anthropic|all]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { load, check, done, ROOT } from "./harness.mjs";

const which = process.argv[2] || "all";
const KEYS = { deepseek: process.env.DEEPSEEK_API_KEY || "", openai: process.env.OPENAI_API_KEY || "", anthropic: process.env.ANTHROPIC_API_KEY || "" };
// Each service is checked with the model the app chooses for it. For Claude that matters: the
// smallest model, at the low effort translation asks for, was seen to leave a line quoted in a
// third language as it stood and to drop emphasis, where the default model does neither.
// MG_CLAUDE_MODEL tries another.
const MODELS = { deepseek: "deepseek-flash", openai: "gpt-6-luna", anthropic: process.env.MG_CLAUDE_MODEL || "claude-opus-5-5" };

const { ctx, run } = load(
  ["util.js", "article.js", "providers.js", "translate.js"],
  { KEYS, MODELS },
  `const SETTINGS = { provider: "deepseek", models: { ...MODELS, custom: "" }, customUrl: "" };
   const getKey = (p = SETTINGS.provider) => KEYS[p] || "";
   const L = () => {};
   const errorNeedsSetup = (err) => !!err && ["no-key", "no-endpoint", "no-model", "auth", "balance", "model"].includes(err.code);
   const Translations = { set() {}, drop() {} };`
);
// Every request is timed and its usage kept, so the cost of translating can be reported, not guessed.
run(`var __log = [];
  const __stream = streamChat;
  streamChat = async function* (req) {
    const rec = { t0: performance.now(), first: 0, end: 0, usage: null, sent: req.messages[0].content.length + req.system[0].length, error: null };
    __log.push(rec);
    for await (const ev of __stream(req)) {
      if (ev.type === "text" && !rec.first) rec.first = performance.now() - rec.t0;
      if (ev.type === "usage") rec.usage = ev.usage;
      if (ev.type === "error") rec.error = ev.code + (ev.detail ? ": " + ev.detail : "");
      yield ev;
    }
    rec.end = performance.now() - rec.t0;
  };`);

const sample = JSON.parse(readFileSync(join(ROOT, "src/content/01-on-thinking-for-oneself.json"), "utf8"));
ctx.__en = sample;
// Two Chinese texts for an English reader. The first was written for this check, so no model can
// have read it: what comes back is translation and nothing else, and its marks can be judged.
// The second is two paragraphs of Bacon's "Of Studies" in Chinese, which every model has read in
// English: it shows whether a model translates what is in front of it or recites what it remembers.
ctx.__zh = run(`textToArticle(${JSON.stringify(
  "改稿的三件事\n\n写文章的人常以为，文章好不好全看词藻。其实一篇文章站得住，靠的是三件事：想清楚，说明白，删干净。\n\n## 删的功夫\n\n初稿写得太满是懒，修辞堆得太多是装，*全凭感觉下笔*则是新手的通病。详见[《改稿手记》](https://example.org/notes)。\n\n- 先写给自己看\n- 再改给别人看\n- 最后删到不能再删\n\n> 好文章不是写出来的，是改出来的。"
)}, { origin: "paste", author: "佚名" })`);
ctx.__bacon = run(`textToArticle(${JSON.stringify(
  "论读书\n\n读书足以怡情，足以傅彩，足以长才。其怡情也，最见于独处幽居之时；其傅彩也，最见于高谈阔论之中；其长才也，最见于处世判事之际。\n\n读书费时过多易惰，文采藻饰太盛则矫，全凭条文断事乃学究故态。"
)}, { origin: "paste", author: "培根" })`);

const han = (s) => (s.match(/[一-鿿]/g) || []).length;
const latin = (s) => (s.match(/[A-Za-z]+/g) || []).length;

/** Runs the real queue over some passages and waits for it to finish. */
// MG_WAIT_MS: how long to wait for one set of passages. Two minutes is plenty unless a model
// has been set to think at length before it writes.
async function translate(articleVar, lang, ids, ms = Number(process.env.MG_WAIT_MS) || 120000) {
  run(`globalThis.__tr = createTranslator({ article: ${articleVar}, ix: indexArticle(${articleVar}), lang: ${JSON.stringify(lang)} }); __tr.want(${JSON.stringify(ids)});`);
  const end = Date.now() + ms;
  for (;;) {
    await new Promise((r) => setTimeout(r, 250));
    const left = run(`${JSON.stringify(ids)}.filter((id) => __tr.wants(id) && (!__tr.get(id) || __tr.get(id).status === "busy")).length`);
    if (!left || run(`!!__tr.paused`) || Date.now() > end) break;
  }
  return Object.fromEntries(ids.map((id) => [id, run(`__tr.get(${JSON.stringify(id)})`)]));
}

for (const provider of ["deepseek", "openai", "anthropic"]) {
  if (which !== "all" && which !== provider) continue;
  if (!KEYS[provider]) {
    console.log(`(skipping ${provider}: no key in the environment)`);
    continue;
  }
  run(`SETTINGS.provider = ${JSON.stringify(provider)}; __log = [];`);
  const name = `${provider} ${MODELS[provider]}`;

  // 1. An English essay for a Chinese reader: the opening passages, then the stretch with Goethe's couplet in German.
  const a = await translate("__en", "zh", ["b1", "b2", "b3", "b4"]);
  const first = Object.values(a);
  check(`${name}: every passage comes back, under its own tag`, first.every((s) => s && s.status === "done"), first.map((s) => s?.status + (s?.error ? ":" + s.error.code : "")));
  check(`${name}: in Chinese, and nothing but the translation`, first.every((s) => s?.text && han(s.text) > 40 && latin(s.text) < 12 && !/\[\[|Translate|翻译如下|译文[:：]/.test(s.text)), first.map((s) => (s?.text || "").slice(0, 60)));
  check(`${name}: about the length a Chinese translation should be`, first.every((s, i) => { const src = sample.blocks[i].runs.map((r) => r.text).join("").length; const n = han(s?.text || ""); return n > src * 0.2 && n < src * 0.75; }), first.map((s, i) => [sample.blocks[i].runs.map((r) => r.text).join("").length, han(s?.text || "")]));
  check(`${name}: one paragraph each, no line breaks`, first.every((s) => !/\n/.test(s?.text || "")));
  check(`${name}: the opening figure is kept (a library, in disorder)`, /图书馆|藏书|书库/.test(a.b1?.text || "") && /杂乱|无序|凌乱|混乱|没有条理|不加整理/.test(a.b1?.text || ""), a.b1?.text);
  check(`${name}: emphasis survives (the word "thinking" in the second passage)`, run(`inlineRuns(${JSON.stringify(a.b2?.text || "")}).some((r) => r.em)`), a.b2?.text);
  const b = await translate("__en", "zh", ["b8", "b9", "b10"]);
  check(`${name}: a couplet in German is translated too, and its footnote mark kept`, b.b9?.status === "done" && han(b.b9.text) >= 10 && /\[1\]/.test(b.b9.text), b.b9);
  const laterReq = run(`__log.length`);

  // 2. A Chinese text for an English reader: a heading, emphasis and a link, list items, a quotation.
  const ids = run(`__zh.blocks.map((x) => x.id)`);
  const c = await translate("__zh", "en", ids);
  const got = Object.values(c).filter(Boolean);
  check(`${name}: into English: everything comes back`, got.length === ids.length && got.every((s) => s.status === "done"), Object.entries(c).map(([k, s]) => k + ":" + s?.status));
  check(`${name}: into English: in English`, got.every((s) => latin(s.text) >= 2 && han(s.text) === 0), got.map((s) => s.text.slice(0, 50)));

  const types = run(`__zh.blocks.map((x) => x.type)`);
  const at = (type) => got[types.indexOf(type)]?.text || "";
  check(`${name}: a heading stays a short heading, without its mark`, at("h2").length > 3 && at("h2").length < 60 && !/^#|[.。]$/.test(at("h2")), at("h2"));
  check(`${name}: list items stay separate, without their marks`, types.map((t, i) => (t === "li" ? got[i].text : null)).filter(Boolean).every((s) => s.length > 5 && s.length < 120 && !/^[-*•]/.test(s)), types.map((t, i) => (t === "li" ? got[i].text : null)).filter(Boolean));
  check(`${name}: a quotation comes back without its mark`, at("quote").length > 20 && !/^>/.test(at("quote")), at("quote"));
  const marked = got[types.indexOf("h2") + 1]?.text || "";
  check(`${name}: emphasis and the link are kept, the link's words translated, its address untouched`, run(`(() => { const r = inlineRuns(${JSON.stringify(marked)}); return r.some((x) => x.em) && r.some((x) => x.href === "https://example.org/notes"); })()`) && han(marked) === 0, marked);

  // 3. A famous essay coming back into the language it was written in. Using the original's own
  //    words for what the passage says is a good translation; adding its best-known line, which
  //    these two paragraphs do not contain, is not.
  const baconIds = run(`__bacon.blocks.map((x) => x.id)`);
  const d = Object.values(await translate("__bacon", "en", baconIds)).filter(Boolean);
  const recited = d.map((s) => s.text || "").join(" ");
  check(`${name}: a well-known essay: both paragraphs come back, in English`, d.length === baconIds.length && d.every((s) => s.status === "done" && latin(s.text) > 8 && han(s.text) === 0), d.map((s) => (s.text || "").slice(0, 60)));
  check(`${name}: a well-known essay: only what the passage says, nothing recited from memory`, !/full man|ready man|exact man|crafty men|simple men|wise men/i.test(recited), recited);

  const log = run(`__log.map((r) => ({ first: Math.round(r.first), end: Math.round(r.end), input: r.usage?.input || 0, cached: r.usage?.cached || 0, output: r.usage?.output || 0, error: r.error }))`);
  check(`${name}: no request failed`, log.every((r) => !r.error), log.filter((r) => r.error));
  const sum = (k) => log.reduce((n, r) => n + r[k], 0);
  console.log(`  ${name}: ${log.length} requests (${laterReq} for the essay) · first words after ${Math.round(sum("first") / log.length)} ms on average, done after ${Math.round(sum("end") / log.length)} ms · tokens in ${sum("input")} (cached ${sum("cached")}), out ${sum("output")}`);
  console.log(`  sample: ${(a.b1?.text || "").slice(0, 120)}`);
  console.log(`  sample: ${(c[ids[0]]?.text || "").slice(0, 160)}`);
}

if (!Object.values(KEYS).some(Boolean)) console.log("(no key in the environment; nothing was sent)");
done("translation, live");
