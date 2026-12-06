// Translation on the reading page, in real Chrome with the stand-in service: what gets
// translated and when, what is sent, what is kept, and that the rest of the page still works
// with translations on it.   node tools/checks/translate.e2e.mjs [--shots]
import { openApp } from "./page.mjs";
import { check, eq, done } from "./harness.mjs";

const shots = process.argv.includes("--shots");
const p = await openApp({ hash: "#/read/on-thinking-for-oneself", lang: "zh", dpr: shots ? 2 : 1, storage: { provider: "mock" } });
const shot = async (name) => shots && p.shot(name);

const rows = () => p.eval(`[...document.querySelectorAll(".blk-tr")].map(e => [e.parentElement.dataset.block, e.dataset.state, e.dataset.lang, e.querySelector(".tr-text")?.textContent || ""])`);
const state = () => p.app(`App.view.R.translate.state`);
const request = () => p.eval(`window.__mgLastRequest ? { system: window.__mgLastRequest.system[0], user: window.__mgLastRequest.messages[0].content, search: !!window.__mgLastRequest.search, think: !!window.__mgLastRequest.think } : null`);
const toasts = () => p.eval(`[...document.querySelectorAll(".toast")].map(e => e.textContent).join(" | ")`);
const button = () => p.eval(`(() => { const b = document.querySelector(".rbar-tr"); return { on: b.classList.contains("is-on"), busy: b.classList.contains("is-busy"), stuck: b.classList.contains("is-stuck"), tip: b.dataset.tip, pressed: b.getAttribute("aria-pressed") }; })()`);
const mock = (code) => p.eval(`window.__mgMock = ${code}; window.__mgLastRequest = null; true`);
const topOf = (bid) => p.eval(`Math.round(document.querySelector('[data-block="${bid}"]').getBoundingClientRect().top)`);
/** Waits until at least `min` passages are translated and nothing more is on its way. */
const settled = (min = 1) => p.waitFor(`(() => { const s = window.__mg("App.view.R.translate.state"); return s.on && !s.busy && !document.querySelector('.blk-tr[data-state="busy"]') && document.querySelectorAll('.blk-tr[data-state="done"]').length >= ${min}; })()`, 9000);
const ZH = (id) => `译文${id}：藏书再多，若是杂乱无章，也不如一间小而井然有序的书房有用。`;
await mock(`{ chunk: 8, delay: 4, translate: (id) => "译文" + id + "：藏书再多，若是杂乱无章，也不如一间小而井然有序的书房有用。" }`);

/* ── off until asked for ── */
await p.sleep(1200);
eq("nothing is translated until the reader asks", [(await rows()).length, (await button()).on, (await request()) === null], [0, false, true]);
eq("the switch says what it will do", (await button()).tip, "边读边译成中文");

/* ── turned on: the passages the reader has reached, and no further ── */
await p.key("t", { code: "KeyT", text: "t" });
await p.sleep(120);
check("T turns it on and says so", (await button()).on && (await button()).pressed === "true" && /翻译已开启/.test(await toasts()), await toasts());
await settled();
const first = await rows();
const ids = first.map((r) => r[0]);
check("passages in and just below the window are translated, in order", ids.length >= 2 && ids.length <= 8 && ids[0] === "b1" && ids.every((id, i) => id === `b${i + 1}`), ids);
check("each shows its translation, marked as Chinese", first.every((r) => r[1] === "done" && r[2] === "zh" && r[3] === ZH(r[0])), first);
eq("the rest of the text is left for later", (await state()).done, ids.length);
check("the switch now offers to turn it off", /点击关闭/.test((await button()).tip) && !(await button()).busy);
const sent = await request();
check("the request names the text and its author, and asks for Chinese", /"On Thinking for Oneself", Arthur Schopenhauer, 1851/.test(sent.system) && /Simplified Chinese/.test(sent.system), sent.system.slice(0, 300));
check("it does not search the web or reason at length", sent.search === false && sent.think === false);
check("passages are tagged and carry the text that follows as context", /\[\[b\d+\]\]\n/.test(sent.user) && /Context only, do not translate\. What comes next:/.test(sent.user), sent.user.slice(0, 200));
await shot("t1-on.png");

/* ── reading on: the next passages, with what was already said passed along ── */
const lastId = ids[ids.length - 1];
const nextId = `b${ids.length + 1}`;
await p.eval(`document.querySelector('[data-block="${lastId}"]').scrollIntoView({ block: "start" })`);
await settled(first.length + 1);
const later = await rows();
check("scrolling on translates the passages now reached", later.length > first.length && later.some((r) => r[0] === nextId && r[1] === "done"), later.map((r) => r[0]));
const sent2 = await request();
const firstAsked = Number(sent2.user.split("Translate these:")[1].match(/\[\[b(\d+)\]\]/)[1]);
check("each request shows how the passage just before was translated", new RegExp(`\\(already translated as: 译文b${firstAsked - 1}：[^)]*\\)\\n\\n———`).test(sent2.user) && firstAsked > ids.length, sent2.user.slice(0, 900));
check("nothing is translated twice", new Set(later.map((r) => r[0])).size === later.length && !sent2.user.split("Translate these:")[1].includes(`[[${lastId}]]`));

/* ── a quick pass through the text asks for nothing ── */
await mock(`{ chunk: 8, delay: 4, translate: (id) => "译文" + id + "：藏书再多，若是杂乱无章，也不如一间小而井然有序的书房有用。" }`);
const before = (await rows()).length;
for (let i = 0; i < 12; i++) {
  await p.eval(`scrollBy(0, 900)`);
  await p.sleep(60);
}
await p.eval(`scrollTo(0, 0)`);
await p.sleep(700);
await settled();
eq("passages that only flew past are not translated", [(await rows()).length, await request()], [before, null]);

/* ── the rest of the page still works with translations on it ── */
await p.eval(`scrollTo(0, 0)`);
await p.sleep(300);
const quote = await p.app(`(async () => {
  const R = App.view.R;
  const a = { start: { b: "b2", o: 0 }, end: { b: "b2", o: 60 } };
  window.scrollTo({ top: scrollY + R.blockEl("b2").getBoundingClientRect().top - innerHeight * 0.3 });
  await new Promise((r) => setTimeout(r, 200));
  const rows = R.anchoring.lineRects(a);
  return { x0: rows[0].left + 2, y0: (rows[0].top + rows[0].bottom) / 2, x1: rows.at(-1).right - 2, y1: (rows.at(-1).top + rows.at(-1).bottom) / 2, text: R.ix.texts.get("b2").slice(0, 60) };
})()`);
await p.drag(quote.x0, quote.y0, quote.x1, quote.y1, 14);
await p.sleep(250);
check("selecting the original still brings the lens", (await p.eval(`document.querySelector(".lens")?.dataset.mode || null`)) === "actions");
const picked = await p.app(`(() => { const a = App.view.R.anchoring.fromSelection(); return a ? { b: [a.start.b, a.end.b], quote: a.quote } : null; })()`);
check("and anchors the words that were selected, not the translation", picked && picked.b.join() === "b2,b2" && quote.text.includes(picked.quote.slice(0, 30)) && !/译文/.test(picked.quote), picked);
await p.key("Escape");
await p.sleep(200);
// A selection that runs from the original into its translation ends with the original.
const into = await p.app(`(() => {
  const R = App.view.R; const el = R.blockEl("b2"); const tr = el.querySelector(".blk-tr .tr-text");
  const rows = R.anchoring.lineRects({ start: { b: "b2", o: 40 }, end: { b: "b2", o: 50 } }); const t = tr.getBoundingClientRect();
  return { x0: rows[0].left + 1, y0: (rows[0].top + rows[0].bottom) / 2, x1: t.left + 120, y1: t.top + 10, len: R.ix.texts.get("b2").length };
})()`);
await p.drag(into.x0, into.y0, into.x1, into.y1, 14);
await p.sleep(250);
const spill = await p.app(`(() => { const a = App.view.R.anchoring.fromSelection(); return a ? [a.start.b, a.start.o, a.end.b, a.end.o] : null; })()`);
check("a selection dragged into the translation stops at the end of the passage", spill && spill[0] === "b2" && spill[2] === "b2" && Math.abs(spill[1] - 40) <= 2 && spill[3] === into.len, { spill, len: into.len });
await p.key("Escape");
await p.sleep(200);
// Inside a translation: plain text to copy, nothing more.
const inside = await p.eval(`(() => { const t = document.querySelector('[data-block="b2"] .tr-text').getBoundingClientRect(); return { x0: t.left + 30, y: t.top + 10, x1: t.left + 220 }; })()`);
await p.drag(inside.x0, inside.y, inside.x1, inside.y, 10);
await p.sleep(300);
const sel = await p.eval(`getSelection().toString()`);
check("text inside a translation can be selected to copy", sel.length >= 3 && /[一-鿿]/.test(sel), sel);
check("but it does not bring the lens or anchor anything", (await p.eval(`!document.querySelector(".lens") || document.querySelector(".lens").hidden || !document.querySelector(".lens").isConnected || getComputedStyle(document.querySelector(".lens")).visibility === "hidden" || document.querySelector(".lens").dataset.open === "0"`)) && (await p.app(`App.view.R.anchoring.fromSelection()`)) === null, await p.eval(`document.querySelector(".lens")?.outerHTML.slice(0, 160)`));
await p.eval(`getSelection().removeAllRanges()`);

// A highlight drawn over the original sits on the original.
const mark = await p.app(`(async () => {
  const R = App.view.R;
  const hl = R.addHighlight({ anchor: R.anchoring.trim({ start: { b: "b2", o: 0 }, end: { b: "b2", o: 80 } }), color: "green" });
  await new Promise((r) => setTimeout(r, 300));
  const text = R.blockEl("b2").querySelector(".blk-text").getBoundingClientRect();
  const tr = R.blockEl("b2").querySelector(".blk-tr").getBoundingClientRect();
  const rects = [...document.querySelectorAll('.marks [data-id="' + hl.id + '"], .marks [data-mark="' + hl.id + '"]')].map((e) => e.getBoundingClientRect());
  const hit = R.marks.hit(text.left + 20, text.top + 12).map((x) => x.id).includes(hl.id);
  const miss = R.marks.hit(tr.left + 40, tr.top + 12).length === 0;
  return { hit, miss, n: rects.length, inside: rects.every((r) => r.top >= text.top - 3 && r.bottom <= text.bottom + 3), id: hl.id };
})()`);
check("a highlight lies on the original and not on its translation", mark.hit && mark.miss && (mark.n === 0 || mark.inside), mark);
await p.app(`Marks.removeHighlight(${JSON.stringify(mark.id)})`);

/* ── one passage again ── */
await mock(`{ chunk: 8, delay: 4, translate: (id) => "重译" + id }`);
await p.eval(`document.querySelector('[data-block="b2"] .tr-again').click()`);
await p.waitFor(`document.querySelector('[data-block="b2"] .blk-tr[data-state="done"] .tr-text')?.textContent === "重译b2"`, 9000);
eq("a passage can be translated again on its own", [(await rows()).find((r) => r[0] === "b2")[3], (await request()).user.split("Translate these:")[1].match(/\[\[b\d+\]\]/g).join()], ["重译b2", "[[b2]]"]);

/* ── turning it off and on keeps the reader's place ── */
await p.eval(`document.querySelector('[data-block="b3"]').scrollIntoView({ block: "start" }); scrollBy(0, -140)`);
await p.sleep(500);
await settled();
// The passage held still is the first one that begins on screen. Translations above it (out of
// sight) come and go too, so without care it would jump by their height.
const held = await p.eval(`[...document.querySelectorAll(".blk")].find((e) => e.getBoundingClientRect().top >= 56).dataset.block`);
const at = await topOf(held);
const above = await p.eval(`[...document.querySelectorAll(".blk-tr")].filter((e) => e.getBoundingClientRect().top < ${at}).reduce((n, e) => n + e.offsetHeight, 0)`);
await p.eval(`document.querySelector(".rbar-tr").click()`);
await p.sleep(300);
check("there are translations above that passage, so the check means something", above > 30 && held !== "b1", { held, above });
eq("off: translations leave the page, the passage being read stays where it was", [(await rows()).length, (await button()).on, Math.abs((await topOf(held)) - at) <= 2], [0, false, true]);
await mock(`{ chunk: 8, delay: 4, translate: (id) => "不该再问" }`);
await p.eval(`document.querySelector(".rbar-tr").click()`);
await p.sleep(900);
await settled();
const back = await rows();
check("on again: what was translated comes back at once, without asking again", back.length >= later.length && back.find((r) => r[0] === "b2")[3] === "重译b2" && back.every((r) => r[3] !== "不该再问") && (await request()) === null, back.map((r) => r[0] + ":" + r[3].slice(0, 6)));
check("and the passage being read is still in place", Math.abs((await topOf(held)) - at) <= 2, [at, await topOf(held)]);

/* ── kept across a reload, and in place before the reader's position is restored ── */
await p.sleep(1000);
await p.reload();
await p.waitFor("document.documentElement.dataset.ready==='1'", 10000);
await p.eval(`window.__mgMock = { translate: () => "不该再问" }; window.__mgLastRequest = null`);
await p.sleep(1300);
const again = await rows();
check("after a reload the translations are there, from this browser's own store", again.length >= back.length && again.find((r) => r[0] === "b2")?.[3] === "重译b2" && again.every((r) => r[3] !== "不该再问"), again.map((r) => r[0] + ":" + r[3].slice(0, 6)));
// The page reopens at the passage the reader was in (b2 here, with b3 below it). Its place is
// worked out with the translations already on the page, so it lands where it should.
check("and the reader is back at the passage they were in", Math.abs((await topOf("b2")) - (await p.eval(`innerHeight`)) * 0.28) <= 30, [await topOf("b2"), await topOf("b3")]);
await shot("t2-reload.png");

/* ── when the service refuses: said once, shown where it happened, and picked up again ── */
await mock(`{ error: "auth" }`);
await p.eval(`scrollTo(0, document.documentElement.scrollHeight * 0.5)`);
await p.sleep(1400);
check("a refused key pauses translation and says why, once", /翻译暂停了：.*密钥/.test(await toasts()) && (await p.eval(`[...document.querySelectorAll(".toast")].filter((e) => /翻译暂停了/.test(e.textContent)).length`)) === 1 && /去设置/.test(await toasts()), await toasts());
check("the switch shows it is stuck and says so; no passage is marked as failed", (await button()).stuck && (await button()).tip === "翻译暂停了（点击关闭）" && (await rows()).every((r) => r[1] === "done"), [await button(), (await rows()).map((r) => r[1])]);
await mock(`{ chunk: 8, delay: 4, translate: (id) => "补译" + id }`);
await p.app(`bus.emit("keys")`);
await p.waitFor(`[...document.querySelectorAll(".tr-text")].some((e) => e.textContent.startsWith("补译"))`, 9000);
await settled();
check("once the key is put right, translation carries on by itself", !(await button()).stuck && (await rows()).every((r) => r[1] === "done"), (await rows()).map((r) => r[1]));

/* ── a fault that is nobody's to fix: marked where it happened, with a way to try again ── */
await mock(`{ error: "server" }`);
await p.eval(`scrollTo(0, document.documentElement.scrollHeight * 0.72)`);
await p.waitFor(`!!document.querySelector('.blk-tr[data-state="error"] .tr-retry')`, 9000);
check("a passing fault is written under the passages it hit", (await rows()).some((r) => r[1] === "error") && /没有译出来/.test(await p.eval(`document.querySelector('.blk-tr[data-state="error"]').textContent`)));
await mock(`{ chunk: 8, delay: 4, translate: (id) => "再译" + id }`);
await p.eval(`document.querySelector('.blk-tr[data-state="error"] .tr-retry').click()`);
await p.waitFor(`!document.querySelector('.blk-tr[data-state="error"]') && [...document.querySelectorAll(".tr-text")].some((e) => e.textContent.startsWith("再译"))`, 9000);
await settled();
check("and a retry puts it right", (await rows()).every((r) => r[1] === "done") && !(await button()).stuck);

/* ── the language follows the reader's choice ── */
await p.app(`setSettings({ answerLang: "en" })`);
await p.sleep(900);
// (One passage of this essay is a couplet of Goethe's left in German: for an English reader
// that is the only thing in it to translate, and it is not on screen here.)
eq("an English reader has all but nothing to translate in an English text", [(await rows()).length, (await state()).total], [0, 1]);
check("and the switch names the language", /英文/.test((await button()).tip), (await button()).tip);
await p.app(`setSettings({ answerLang: "ui" })`);
await p.sleep(900);
await settled();
check("back to Chinese: the stored translations return", (await rows()).length > 0 && (await rows()).every((r) => r[2] === "zh"));

/* ── a Chinese text: nothing to do for a Chinese reader; an English reader gets English ── */
const zhId = await p.app(`(async () => {
  const a = textToArticle("论读书\\n\\n读书足以怡情，足以傅彩，足以长才。其怡情也，最见于独处幽居之时；其傅彩也，最见于高谈阔论之中。\\n\\nReading maketh a full man; conference a ready man; and writing an exact man. And therefore, if a man write little, he had need have a great memory.\\n\\n书籍好比食物，有些只须浅尝，有些可以吞下，只有少数需要咀嚼消化。", { origin: "paste", author: "培根" });
  await Lib.add(a);
  return a.id;
})()`);
await mock(`{ chunk: 8, delay: 4, translate: (id) => "译：" + id }`);
await p.eval(`location.hash = "#/read/${zhId}"`);
await p.waitFor(`document.querySelector(".rtitle")?.textContent === "论读书"`, 8000);
await p.sleep(900);
await settled();
eq("going straight from one text to another leaves one page on screen", await p.eval(`document.querySelectorAll(".reader").length`), 1);
const mixed = await rows();
eq("in a text of two languages only the passage in the other one is translated", [mixed.length, mixed[0]?.[0], mixed[0]?.[3]], [1, "b2", "译：b2"]);
const sent3 = await request();
check("with the passages around it and the author as context", /"论读书", 培根/.test(sent3.system) && /读书足以怡情/.test(sent3.user.split("Translate these:")[0]) && /书籍好比食物/.test(sent3.user.split("What comes next:")[1] || ""), sent3.user);
await mock(`{ chunk: 8, delay: 4, translate: (id) => "Englished " + id }`);
await p.app(`setSettings({ answerLang: "en" })`);
await settled(2);
const en = await rows();
eq("for an English reader it is the Chinese passages that are translated", [en.map((r) => r[0]).join(), en.every((r) => r[2] === "en" && r[1] === "done"), en[0][3]], ["b1,b3", true, "Englished b1"]);
check("and the request asks for English", /Translate into English\./.test((await request()).system));
await shot("t3-english.png");
await p.app(`setSettings({ answerLang: "ui" })`);
await p.sleep(700);

/* ── a text already in the reader's language ── */
const pureId = await p.app(`(async () => { const a = textToArticle("纯中文\\n\\n读书足以怡情，足以傅彩，足以长才。\\n\\n书籍好比食物，有些只须浅尝。", { origin: "paste" }); await Lib.add(a); return a.id; })()`);
await p.app(`setSettings({ translate: false })`);
await p.eval(`location.hash = "#/read/${pureId}"`);
await p.waitFor(`document.querySelector(".rtitle")?.textContent === "纯中文"`, 8000);
await p.sleep(600);
await mock(`{ translate: () => "不该翻译" }`);
await p.eval(`document.querySelector(".rbar-tr").click()`);
await p.sleep(900);
check("turning it on where there is nothing to translate says so and asks for nothing", /已经是中文/.test(await toasts()) && (await rows()).length === 0 && (await request()) === null, await toasts());

/* ── kept in a backup, gone with the text ── */
const kept = await p.app(`(async () => { await Translations.flush(); const all = await Translations.all(); return all.map((x) => [x.articleId, x.lang, Object.keys(x.items).length]).sort(); })()`);
check("translations are stored per text and per language", kept.some((x) => x[0] === "on-thinking-for-oneself" && x[1] === "zh" && x[2] >= 4) && kept.some((x) => x[0] === zhId && x[1] === "en" && x[2] === 2) && kept.some((x) => x[0] === zhId && x[1] === "zh" && x[2] === 1), kept);
const backup = await p.app(`exportAll().then((b) => ({ n: b.translations.length, one: b.translations.find((x) => x.articleId === ${JSON.stringify(zhId)} && x.lang === "en")?.items }))`);
eq("a backup carries them", [backup.n >= 3, backup.one], [true, { b1: "Englished b1", b3: "Englished b3" }]);
await p.eval(`location.hash = "#/"`);
await p.waitFor(`!!document.querySelector(".shelf")`, 8000);
const afterRemove = await p.app(`(async () => { await Lib.remove(${JSON.stringify(zhId)}); return (await Translations.all()).filter((x) => x.articleId === ${JSON.stringify(zhId)}).length; })()`);
eq("removing a text removes its translations", afterRemove, 0);
const restored = await p.app(`(async () => {
  const b = await exportAll();
  b.translations.push({ articleId: "on-a-piece-of-chalk", lang: "zh", items: { b1: "粉笔" , bad: 7 }, at: 5 });
  await importAll(b);
  return (await Translations.all()).find((x) => x.articleId === "on-a-piece-of-chalk")?.items;
})()`);
eq("bringing a backup in restores them, and only well-formed ones", restored, { b1: "粉笔" });

/* ── back and forward through the browser's history: still one page, translations in place ── */
await p.app(`setSettings({ translate: true })`);
await p.app(`navigate({ name: "read", id: "on-thinking-for-oneself" })`);
await p.waitFor(`!!document.querySelector(".rbar-tr")`, 8000);
await p.sleep(900);
await p.eval(`history.back()`);
await p.waitFor(`!!document.querySelector(".shelf") && !document.querySelector(".reader")`, 8000);
await p.sleep(500);
await p.eval(`history.forward()`);
await p.waitFor(`!!document.querySelector(".rbar-tr")`, 8000);
await p.sleep(1200);
const fwd = await p.eval(`({ pages: document.querySelectorAll(".reader").length, perBlock: Math.max(0, ...[...document.querySelectorAll(".blk")].map((b) => b.querySelectorAll(".blk-tr").length)), shown: document.querySelectorAll(".blk-tr").length })`);
eq("forward into a text: one page, one translation to a passage", [fwd.pages, fwd.perBlock, fwd.shown > 0], [1, 1, true]);
await p.app(`setSettings({ translate: false })`);

/* ── the shortcut is listed ── */
await p.sleep(300);
await p.key("?", { code: "Slash", text: "?" });
await p.sleep(400);
check("the keyboard list names the shortcut", await p.eval(`[...document.querySelectorAll(".keys dt")].some((d) => d.textContent.trim() === "T") && /边读边译/.test(document.querySelector(".keys")?.textContent || "")`));

const errs = p.errors.filter((e) => !/401|Failed to load resource/.test(e));
check("no script errors", errs.length === 0, errs.slice(0, 6));
await p.close();
done("translation on the page");
