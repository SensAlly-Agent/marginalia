// Translation without a browser or a network: which passages are taken, what is sent with
// them, how a reply is read, and how the queue behaves when things go wrong.
//   node tools/checks/translate.test.mjs
import { load, check, eq, done } from "./harness.mjs";

const { ctx, run } = load(
  ["util.js", "article.js", "translate.js"],
  {},
  `const L = () => {};
   const errorNeedsSetup = (err) => !!err && ["no-key", "no-endpoint", "no-model", "auth", "balance", "model"].includes(err.code);
   const Translations = { saved: {}, set(id, t) { this.saved[id] = t; }, drop(id) { delete this.saved[id]; } };
   var __calls = [];
   var __reply = null;
   var __delay = 0;
   async function* streamChat(req) {
     const n = __calls.push(req);
     const r = typeof __reply === "function" ? __reply(req, n) : __reply;
     if (__delay) await new Promise((res) => setTimeout(res, __delay));
     if (r && r.error) return yield { type: "error", code: r.error };
     const text = (r && r.text) || "";
     for (let i = 0; i < text.length; i += 9) {
       await null;
       if (req.signal && req.signal.aborted) return yield { type: "aborted" };
       yield { type: "text", text: text.slice(i, i + 9) };
     }
     yield { type: "done", truncated: !!(r && r.truncated) };
   }`
);
const call = (code) => run(code);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── which language ── */
const lang = (s) => call(`passageLanguage(${JSON.stringify(s)})`);
eq("English prose", lang("A library may be very large; but if it is in disorder, it is not so useful as one that is small but well arranged."), "en");
eq("Chinese prose", lang("读书是别人替我们思考：我们不过是重复作者的思维过程而已。"), "zh");
eq("Chinese with a few foreign terms is still Chinese", lang("使用 React 构建用户界面的 JavaScript 库，由 Meta 维护。"), "zh");
eq("English quoting one Chinese word is still English", lang("The word 道 is usually rendered as the Way, though no single word in English will do."), "en");
eq("Japanese", lang("読書とは他人にものを考えてもらうことである。"), "ja");
eq("Korean", lang("독서는 다른 사람이 우리를 대신해 생각하는 것이다."), "ko");
eq("French is not English", lang("Lire, c'est penser avec la tête d'un autre au lieu de la sienne, et cela finit par nous rendre incapables de penser."), "other");
eq("German is not English", lang("Lesen heißt mit einem fremden Kopfe statt des eigenen denken, und das macht uns am Ende unfähig."), "other");
eq("Russian", lang("Чтение есть просто суррогат собственного мышления."), "other");
eq("a short English heading", lang("On Thinking for Oneself"), "en");
eq("a number is no language", lang("1851 — 42.5%"), "none");
eq("a rule of symbols is no language", lang("* * *"), "none");
const needs = (s, to) => call(`needsTranslation(${JSON.stringify(s)}, ${JSON.stringify(to)})`);
check("English is translated for a Chinese reader", needs("Reading is thinking with someone else's head.", "zh") === true);
check("Chinese is left alone for a Chinese reader", needs("读书是别人替我们思考。", "zh") === false);
check("Chinese is translated for an English reader", needs("读书是别人替我们思考。", "en") === true);
check("English is left alone for an English reader", needs("Reading is thinking with someone else's head.", "en") === false);
check("Japanese is translated for both", needs("読書とは他人にものを考えてもらうことである。", "zh") && needs("読書とは他人にものを考えてもらうことである。", "en"));
check("a bare number is never translated", needs("1851", "zh") === false && needs("1851", "en") === false);

/* ── what is sent ── */
const md = (b) => call(`passageMarkdown(${JSON.stringify(b)})`);
eq(
  "inline marks become Markdown, with spaces kept outside them",
  md({ type: "p", runs: [{ text: "He calls it " }, { text: "second-hand ", em: true }, { text: "thought", strong: true }, { text: " (see " }, { text: "the essay", href: "https://example.org/a" }, { text: "), or " }, { text: "x*y", code: true }, { text: "." }] }),
  "He calls it *second-hand* **thought** (see [the essay](https://example.org/a)), or `x*y`."
);
eq("a literal asterisk is escaped", md({ type: "p", runs: [{ text: "2 * 3 = 6" }] }), "2 \\* 3 = 6");
eq("a heading, a list item and a quotation carry their mark", [md({ type: "h2", runs: [{ text: "Part One" }] }), md({ type: "h3", runs: [{ text: "A Note" }] }), md({ type: "li", runs: [{ text: "first" }] }), md({ type: "quote", runs: [{ text: "So it goes." }] })], ["## Part One", "### A Note", "- first", "> So it goes."]);

const req = call(`buildTranslateRequest(
  { title: "On Thinking for Oneself", author: "Arthur Schopenhauer", published: "1851" },
  [{ id: "b4", type: "p", text: "Reading is merely a surrogate for thinking for yourself." }, { id: "b5", type: "li", text: "- first" }],
  { section: "Part One", before: [{ text: "A library may be very large.", translated: "藏书可以很多。" }], after: "And so the scholar grows dull." },
  { lang: "zh" })`);
check("the request names the text, its author and the language", /"On Thinking for Oneself", Arthur Schopenhauer, 1851/.test(req.system[0]) && /Simplified Chinese/.test(req.system[0]), req.system[0].slice(0, 400));
const user = req.messages[0].content;
check("passages are tagged, in order", user.indexOf("[[b4]]\nReading is merely") > 0 && user.indexOf("[[b5]]\n- first") > user.indexOf("[[b4]]"), user);
check("what comes before is given as context, with its translation", /Context only, do not translate\. What comes just before:\n\nA library may be very large\.\n\(already translated as: 藏书可以很多。\)/.test(user), user);
check("what comes after is given as context", /What comes next:\n\nAnd so the scholar grows dull\./.test(user) && user.indexOf("What comes next") > user.indexOf("[[b5]]"), user);
check("the section heading is given", /come under the heading: Part One/.test(user));
check("no search, no reasoning, room to write", !req.search && !req.think && req.maxTokens >= 1600);
check("an English reader gets English", /Translate into English\./.test(call(`translateSystem({ title: "论读书" }, "en")`)));

/* ── reading the reply ── */
const parse = (raw, items, partial = false) => Object.fromEntries(call(`[...parseTranslation(${JSON.stringify(raw)}, ${JSON.stringify(items)}, ${partial})]`));
const two = [{ id: "b1", type: "p" }, { id: "b2", type: "p" }];
eq("two passages", parse("[[b1]]\n藏书可以很多。\n\n[[b2]]\n读书只是思考的替代品。", two), { b1: "藏书可以很多。", b2: "读书只是思考的替代品。" });
eq("a preamble and an unknown tag are ignored", parse("Here you go:\n[[b1]] 第一段\n[[b9]] 不该有\n[[b2]] 第二段", two), { b1: "第一段", b2: "第二段" });
eq("still arriving: a tag that has only begun is not shown", parse("[[b1]]\n藏书可以很多。\n\n[[b", two, true), { b1: "藏书可以很多。" });
eq("still arriving: the second passage shows as far as it has come", parse("[[b1]]\n第一段。\n\n[[b2]]\n第二", two, true), { b1: "第一段。", b2: "第二" });
eq("one passage needs no tag", parse("读书只是思考的替代品。", [{ id: "b7", type: "p" }]), { b7: "读书只是思考的替代品。" });
eq("with several passages and no tags, nothing is guessed", parse("第一段。\n\n第二段。", two), {});
eq("block marks are taken off", parse("[[h]]\n## 第一部分\n[[l]]\n- 第一条\n[[q]]\n> 事情就是这样。\n[[o]]\n1. 第一步", [{ id: "h", type: "h2" }, { id: "l", type: "li" }, { id: "q", type: "quote" }, { id: "o", type: "li" }]), { h: "第一部分", l: "第一条", q: "事情就是这样。", o: "第一步" });
eq("a passage broken over lines is one paragraph: no space in Chinese, a space in English", parse("[[b1]]\n读书是\n别人替我们思考。\n[[b2]]\nReading is\nthinking.", two), { b1: "读书是别人替我们思考。", b2: "Reading is thinking." });
eq("emphasis at the start of a passage is not mistaken for a list mark", parse("[[b1]]\n*重要*的是自己想。", [{ id: "b1", type: "p" }]), { b1: "*重要*的是自己想。" });

/* ── the queue ── */
const P = (id, text, type = "p") => ({ id, type, runs: [{ text }] });
const long = (n, seed) => Array.from({ length: n }, (_, i) => `Sentence ${seed}-${i} of the passage, which is there to give it some length and no more.`).join(" ");
const article = {
  title: "A Test Text",
  author: "Somebody",
  published: "1900",
  blocks: [
    P("b1", "Part One", "h2"),
    P("b2", "A library may be very large; but if it is in disorder, it is not so useful as one that is small but well arranged."),
    P("b3", "读书是别人替我们思考：我们不过是重复作者的思维过程而已。"),
    { id: "b4", type: "pre", runs: [{ text: "const x = 1;" }] },
    P("b5", "Reading is merely a surrogate for thinking for yourself; it means letting someone else direct your thoughts."),
    P("b6", "first of the list, with enough words that it is plainly English", "li"),
    P("b7", "second of the list, with enough words that it is plainly English", "li"),
    P("b8", long(25, "a")),
    P("b9", long(25, "b")),
    P("b10", "The last passage of the text is a short one and it is in English."),
  ],
};
ctx.__article = article;
const echo = `(req) => ({ text: [...req.messages[0].content.split("Translate these:")[1].split("What comes next")[0].matchAll(/\\[\\[(\\w+)\\]\\]/g)].map((m) => "[[" + m[1] + "]]\\n译" + m[1]).join("\\n\\n") })`;
const make = (opts = "") =>
  call(`(() => {
    __calls = []; Translations.saved = {};
    var events = [];
    var tr = createTranslator({ article: __article, ix: indexArticle(__article), lang: "zh", emit: (id) => events.push(id), onPause: (e) => (globalThis.__paused = e), ${opts} });
    globalThis.__paused = null; globalThis.__tr = tr; globalThis.__events = events;
    return true;
  })()`);
const st = (id) => call(`__tr.get(${JSON.stringify(id)})`);
const asked = (i) => [...call(`__calls[${i}].messages[0].content`).split("Translate these:")[1].split("What comes next")[0].matchAll(/\[\[(\w+)\]\]/g)].map((m) => m[1]);

// 1. The reader is at the top: neighbouring passages go together, in reading order.
call(`__reply = ${echo}`);
make();
eq("only passages in another language are counted", call(`__tr.count()`), { total: 8, done: 0 });
check("Chinese, code and unknown blocks are not wanted", call(`[__tr.wants("b3"), __tr.wants("b4"), __tr.wants("zz")]`).every((x) => x === false) && call(`__tr.wants("b2")`) === true);
call(`__tr.want(["b5", "b1", "b2", "b3", "b4", "b6", "b7"])`);
await sleep(60);
eq("one request for the run of passages in view, skipping what needs none", asked(0), ["b1", "b2", "b5", "b6", "b7"]);
eq("all of them done and kept", ["b1", "b2", "b5", "b6", "b7"].map((id) => st(id)?.status + ":" + st(id)?.text), ["done:译b1", "done:译b2", "done:译b5", "done:译b6", "done:译b7"]);
eq("stored for next time", call(`Translations.saved`), { b1: "译b1", b2: "译b2", b5: "译b5", b6: "译b6", b7: "译b7" });
check("the page was told about each", ["b1", "b2", "b5", "b6", "b7"].every((id) => call(`__events`).includes(id)));
check("nothing beyond what the reader reached", st("b8") === null && call(`__calls.length`) === 1);

// 2. Further down: long passages are split by size, two requests at a time, each with what came before.
call(`__tr.want(["b7", "b8", "b9", "b10"])`);
await sleep(80);
eq("long passages go separately; the short one that follows travels with the second", [asked(1), asked(2)], [["b8"], ["b9", "b10"]]);
const c8 = call(`__calls[1].messages[0].content`);
check("context: the passages before, with the translation already given", /first of the list[\s\S]*\(already translated as: 译b6\)[\s\S]*second of the list[\s\S]*\(already translated as: 译b7\)/.test(c8.split("Translate these:")[0]), c8.split("Translate these:")[0]);
check("context: the section heading and what comes next", /come under the heading: Part One/.test(c8) && /What comes next:\n\nSentence b-0/.test(c8), c8.slice(-300));
check("context is cut to size", c8.split("Translate these:")[0].length < 1500 && c8.split("What comes next:")[1].split("\n\n———\n\n")[0].length < 420);
check("the request closes by naming what must not slip: all of it translated, every mark kept", /Before you reply, check two things\.[^\n]*Simplified Chinese[^\n]*another language included[^\n]*inline mark[^\n]*$/.test(c8), c8.slice(-360));
check("a passage waits for the one before it, and is sent with that translation", /\(already translated as: 译b8\)/.test(call(`__calls[2].messages[0].content`).split("Translate these:")[0]));
eq("everything translated", call(`__tr.count()`), { total: 8, done: 8 });

// 3. A second visit: what is stored is not asked for again.
make(`cached: { b1: "旧译一", b2: "旧译二" }`);
call(`__tr.want(["b1", "b2", "b5"])`);
await sleep(40);
eq("stored passages are shown, only the new one is asked for", [st("b1").text, st("b2").text, asked(0)], ["旧译一", "旧译二", ["b5"]]);
check("and the stored translation of what came before is passed along", /\(already translated as: 旧译二\)/.test(call(`__calls[0].messages[0].content`)));

// 4. A passage the reply left out goes round once more on its own, then waits for the reader.
call(`__reply = (req) => ({ text: req.messages[0].content.includes("[[b2]]") && req.messages[0].content.includes("[[b1]]") ? "[[b1]]\\n译b1" : "" })`);
make();
call(`__tr.want(["b1", "b2"])`);
await sleep(120);
eq("the one that came back is done; the other was asked for again, then marked", [st("b1").status, st("b2").status, st("b2").error?.code, call(`__calls.length`)], ["done", "error", "empty", 2]);
call(`__reply = ${echo}`);
call(`__tr.retry("b2")`);
await sleep(40);
eq("the reader's retry gets it", [st("b2").status, st("b2").text], ["done", "译b2"]);
call(`__tr.retry("b1")`);
await sleep(40);
check("translating a finished passage again asks the service again", st("b1").status === "done" && asked(call(`__calls.length`) - 1).join() === "b1");

// 5. A key the service refuses stops everything at once, and says so once.
call(`__reply = { error: "auth" }`);
make();
call(`__tr.want(["b1", "b2", "b5", "b8", "b9"])`);
await sleep(60);
check("stopped after the first refusal", call(`__paused && __paused.code`) === "auth" && call(`__tr.paused && __tr.paused.code`) === "auth" && call(`__calls.length`) <= 2, call(`__calls.length`));
check("the passages are not marked as failed: nothing is wrong with them, they wait", st("b1") === null && st("b2") === null);
call(`__reply = ${echo}`);
call(`__tr.resume()`);
await sleep(80);
check("resuming picks everything up again", st("b1").status === "done" && st("b9").status === "done" && call(`__tr.paused`) === null);

// 6. A passing fault is tolerated once; twice in a row pauses.
call(`var __n = 0; __reply = (req, n) => (++__n <= 1 ? { error: "server" } : (${echo})(req))`);
make();
call(`__tr.want(["b1", "b2"])`);
await sleep(60);
check("one failure does not pause", call(`__paused`) === null && st("b1").status === "error");
call(`__tr.want(["b5", "b6"])`);
await sleep(60);
check("and the next passages go through", st("b5").status === "done" && call(`__paused`) === null);
call(`__reply = { error: "network" }`);
make();
call(`__tr.want(["b1", "b2", "b5", "b8", "b9"])`);
await sleep(80);
check("two failures in a row pause", call(`__paused && __paused.code`) === "network");

// 7. A reply cut off for length: the last passage is not trusted.
call(`__reply = { text: "[[b1]]\\n译b1\\n\\n[[b2]]\\n译了一半", truncated: true }`);
make();
call(`__tr.want(["b1", "b2"])`);
await sleep(30);
check("a cut-off reply keeps what was whole", st("b1").status === "done" && st("b1").text === "译b1" && st("b2")?.text !== "译了一半", st("b2"));

// 8. Turning it off stops what is under way and keeps nothing half-done.
call(`__reply = ${echo}; __delay = 50`);
make();
call(`__tr.want(["b1", "b2", "b5"])`);
await sleep(10);
check("under way", call(`__tr.busy`) === true && st("b1").status === "busy");
call(`__tr.stop()`);
await sleep(120);
check("stopped: nothing stored", call(`__tr.busy`) === false && Object.keys(call(`Translations.saved`)).length === 0);
call(`__delay = 0`);

// 8b. Neighbouring passages go one request after another; a jump elsewhere runs alongside.
call(`__reply = ${echo}; __delay = 40`);
make();
call(`__tr.want(["b1", "b2", "b5", "b6", "b7", "b8"])`);
await sleep(10);
eq("the run in view is one request at a time", call(`__calls.length`), 1);
call(`__tr.want(["b10"])`);
await sleep(10);
eq("a jump to another part starts at once, beside it", [call(`__calls.length`), asked(1)], [2, ["b10"]]);
await sleep(200);
call(`__delay = 0`);
check("both finish", st("b1").status === "done" && st("b10").status === "done");

// 9. While a reply arrives, the page sees each passage grow.
call(`__reply = { text: "[[b1]]\\n第一部分\\n\\n[[b2]]\\n藏书可以很多，但若杂乱无章，就不如一间小而有序的书房有用。" }`);
call(`(() => {
  __calls = []; Translations.saved = {}; globalThis.__seen = [];
  globalThis.__tr = createTranslator({ article: __article, ix: indexArticle(__article), lang: "zh", emit: (id) => { const s = __tr.get(id); if (id === "b2" && s) __seen.push(s.status + ":" + s.text.length); } });
})()`);
call(`__tr.want(["b1", "b2"])`);
await sleep(40);
const seen = call(`__seen`);
check("a passage is shown as it arrives, then settles", seen.length > 3 && seen[0] === "busy:0" && seen.at(-1).startsWith("done:") && seen.some((s) => /^busy:[1-9]/.test(s)), seen);

// 10. An English reader: the Chinese passage is the one translated.
call(`__reply = ${echo}`);
call(`(() => { __calls = []; Translations.saved = {}; globalThis.__tr = createTranslator({ article: __article, ix: indexArticle(__article), lang: "en" }); })()`);
eq("for an English reader only the Chinese passage counts", call(`__tr.count()`), { total: 1, done: 0 });
call(`__tr.want(["b1", "b2", "b3", "b5"])`);
await sleep(40);
eq("and only it is sent", [asked(0), st("b3").text], [["b3"], "译b3"]);

done("translation");
