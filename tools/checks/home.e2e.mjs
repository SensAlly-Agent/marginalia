// The first page, driven like a reader would: look at the shelf, bring texts in, tidy them,
// change settings. Uses the stand-in service.   node tools/checks/home.e2e.mjs [--shots]
import { openApp } from "./page.mjs";
import { check, eq, done } from "./harness.mjs";

const shots = process.argv.includes("--shots");
const p = await openApp({ lang: "zh", dpr: shots ? 2 : 1, storage: { provider: "mock", seenCover: false } });
const shot = async (name) => shots && p.shot(name);
const rows = () => p.eval(`[...document.querySelectorAll(".row .row-title")].map(e => e.textContent)`);

// ── the page as it opens
await p.sleep(1500);
eq("cover says what it is for", await p.eval(`document.querySelector(".hero-title").textContent`), "读到哪里，问到哪里。");
eq("three sample texts on the shelf", await rows(), ["On Thinking for Oneself", "On a Piece of Chalk", "Reading"]);
check("first visit: the cover fills the window", await p.eval(`document.querySelector(".hero").offsetHeight >= innerHeight - 1`));
check("a sample shows its Chinese title, author and topic", await p.eval(`(() => { const r = document.querySelector(".row"); return r.querySelector(".row-alt").textContent === "论独立思考" && /叔本华/.test(r.querySelector(".row-meta").textContent) && r.querySelector(".row-topic").textContent === "哲学"; })()`));
await shot("h1-cover.png");
await p.eval(`document.querySelector(".shelf").scrollIntoView({ block: "start" })`);
await p.sleep(700);
await shot("h2-shelf.png");

// ── pasting anywhere opens the sheet with the text in it; rich text keeps its structure
await p.eval(`window.__mgMock = { json: { topic: "learning", tags: ["阅读方法", "叔本华", "学习与教育"], title: "不该出现的标题" }, jsonDelay: 500 }`);
const html = `<h1>读书与思考</h1><p>读书是别人替我们思考：我们不过是<strong>重复</strong>作者的思维过程而已。这就好比学童学写字，用笔去描老师事先写好的笔画。</p><ul><li>读过的东西，要经过反复思考才能化为己有；</li><li>不停地读而不去想，所读的东西便不会扎根。</li></ul><blockquote>纸上得来终觉浅，绝知此事要躬行。</blockquote>`;
await p.eval(`(() => { const dt = new DataTransfer(); dt.setData("text/html", ${JSON.stringify(html)}); dt.setData("text/plain", "读书与思考\\n读书是别人替我们思考：我们不过是重复作者的思维过程而已。这就好比学童学写字，用笔去描老师事先写好的笔画。\\n读过的东西，要经过反复思考才能化为己有；\\n不停地读而不去想，所读的东西便不会扎根。\\n纸上得来终觉浅，绝知此事要躬行。"); document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
await p.sleep(500);
const sheet = await p.eval(`(() => { const a = document.querySelector(".imp-area"); return a ? { value: a.value, count: document.querySelector(".imp-count").textContent, disabled: document.querySelector(".imp-read").disabled } : null; })()`);
check("paste opens the sheet with Markdown that keeps the structure", sheet && sheet.value.startsWith("# 读书与思考") && sheet.value.includes("**重复**") && sheet.value.includes("- 读过的东西") && sheet.value.includes("> 纸上得来终觉浅"), sheet);
check("the sheet says what will be kept", sheet && /《读书与思考》/.test(sheet.count) && /4 段/.test(sheet.count) && sheet.disabled === false, sheet);
await shot("h3-import.png");
await p.clickOn(".imp-read");
await p.waitFor(`document.documentElement.dataset.route === "read" && document.querySelector(".rtitle")`, 6000);
eq("the new text opens for reading", await p.eval(`[document.querySelector(".rtitle").textContent, document.querySelectorAll(".blk").length, document.querySelector(".reader").dataset.script]`), ["读书与思考", 4, "cjk"]);
await p.sleep(900);
// Filed in the background: a topic and tags from the model, never a new title for a text that has one.
const filed = await p.app(`(() => { const x = Lib.items.find(i => i.title === "读书与思考"); return [x.topic, x.tags, x.title]; })()`);
eq("filed under a topic with tags, title untouched", filed, ["learning", ["阅读方法", "叔本华"], "读书与思考"]);
check("the reader's heading shows the topic once filed", await p.eval(`document.querySelector(".rkicker-topic")?.textContent === "学习与教育"`));

// ── back to the shelf: the new text is first; pasting it again opens the copy already kept
await p.clickOn(".rbar-back");
await p.waitFor(`document.documentElement.dataset.route === "home" && document.querySelector(".row")`, 6000);
await p.sleep(500);
eq("back on the shelf, newest first", (await rows())[0], "读书与思考");
check("after the first visit the cover is shorter", await p.eval(`document.querySelector(".hero").dataset.tall === "0" && document.querySelector(".hero").offsetHeight < innerHeight`));
const before = await p.app(`Lib.items.length`);
await p.app(`importText(${JSON.stringify("# 读书与思考\n\n读书是别人替我们思考：我们不过是**重复**作者的思维过程而已。这就好比学童学写字，用笔去描老师事先写好的笔画。\n\n- 读过的东西，要经过反复思考才能化为己有；\n- 不停地读而不去想，所读的东西便不会扎根。\n\n> 纸上得来终觉浅，绝知此事要躬行。")})`);
await p.sleep(600);
eq("the same text is not kept twice", [await p.app(`Lib.items.length`), await p.eval(`document.documentElement.dataset.route`)], [before, "read"]);
await p.app(`navigate({ name: "home" })`);
await p.waitFor(`document.querySelector(".row")`, 6000);

// ── a file dropped on the page: a saved web page is read for its article
await p.eval(`window.__mgMock = { json: { topic: "science", tags: ["ink", "history of writing"] }, jsonDelay: 200 }`);
const page = `<!doctype html><html><head><title>How Ink Works | The Daily Paper</title><meta property="og:title" content="How Ink Works"><meta name="author" content="A. Writer"><meta property="og:site_name" content="The Daily Paper"></head><body><nav><a href="/">Home</a></nav><div class="post-content"><h1>How Ink Works</h1><p>Ink is a liquid that carries pigment, and for most of history it was made from soot, water and glue.</p><p>The oldest inks we know of, from China and Egypt, are more than four thousand years old, and many are still black today.</p></div><footer><p>Copyright 2026 The Daily Paper. All rights reserved, and so on and so forth for a while.</p></footer></body></html>`;
await p.app(`importFiles([new File([${JSON.stringify(page)}], "how-ink-works.html", { type: "text/html" })])`);
await p.waitFor(`document.documentElement.dataset.route === "read" && document.querySelector(".rtitle")?.textContent === "How Ink Works"`, 6000);
eq("a saved page becomes a text with its author and site", await p.app(`(() => { const x = Lib.items[0]; return [x.title, x.author, x.source, x.paragraphs, x.script]; })()`), ["How Ink Works", "A. Writer", "The Daily Paper", 2, "latin"]);
eq("an unsupported file is refused with a reason", await p.app(`importFiles([new File(["%PDF-1.7"], "paper.pdf", { type: "application/pdf" })]).then(() => [...document.querySelectorAll(".toast-text")].pop().textContent)`), "暂时只能读 .txt、.md 和 .html 文件。");
await p.app(`navigate({ name: "home" })`);
await p.waitFor(`document.querySelectorAll(".row").length === 5`, 6000);
await p.sleep(600);

// ── finding things: search, state, topic, order
await p.eval(`document.querySelector(".shelf").scrollIntoView({ block: "start" })`);
await p.clickOn(".shelf-search");
await p.type("叔本华");
await p.sleep(450);
eq("search looks at authors and tags in both languages", await rows(), ["读书与思考", "On Thinking for Oneself"]);
await p.key("Escape");
await p.sleep(350);
eq("Escape clears the search", (await rows()).length, 5);
const chips = await p.eval(`[...document.querySelectorAll(".shelf-topics .chip")].map(c => c.textContent)`);
eq("only topics in use are offered, with counts", chips, ["全部主题", "科学2", "哲学1", "学习与教育2"]);
await p.eval(`[...document.querySelectorAll(".shelf-topics .chip")].find(c => c.textContent.startsWith("科学")).click()`);
await p.sleep(500);
eq("a topic narrows the shelf", await rows(), ["How Ink Works", "On a Piece of Chalk"]);
await p.eval(`document.querySelector(".shelf-topics .chip").click()`);
await p.sleep(300);
await p.eval(`[...document.querySelectorAll(".shelf-status .seg-item")].find(b => b.textContent.startsWith("在读"))?.click()`);
await p.sleep(400);
check("reading state is a filter too", (await rows()).length < 5, await rows());
await p.eval(`document.querySelector(".shelf-status .seg-item").click()`);
await p.sleep(300);
await p.clickOn(".shelf-sort");
await p.eval(`[...document.querySelectorAll(".menu-item")].find(b => b.textContent.includes("篇幅")).click()`);
await p.sleep(500);
eq("shortest first", (await rows())[0], "How Ink Works");
await shot("h4-shelf-full.png");

// ── tidying: rename, move to another topic, remove
await p.eval(`(() => { const r = [...document.querySelectorAll(".row")].find(r => r.querySelector(".row-title").textContent === "How Ink Works"); r.querySelector(".row-more").click(); })()`);
await p.sleep(200);
eq("a text's menu", await p.eval(`[...document.querySelectorAll(".menu-item")].map(b => b.textContent)`), ["改主题", "改标题", "从书架移除"]);
await p.eval(`[...document.querySelectorAll(".menu-item")].find(b => b.textContent === "改标题").click()`);
await p.sleep(300);
await p.eval(`document.querySelector(".rename-field input").select()`);
await p.type("墨水的原理");
await p.key("Enter");
await p.sleep(500);
eq("renamed on the shelf and in the text itself", [await p.app(`Lib.items.some(x => x.title === "墨水的原理")`), await p.app(`DB.all("texts").then(a => a.some(x => x.title === "墨水的原理"))`)], [true, true]);
await p.eval(`(() => { const r = [...document.querySelectorAll(".row")].find(r => r.querySelector(".row-title").textContent === "墨水的原理"); r.querySelector(".row-more").click(); })()`);
await p.sleep(150);
await p.eval(`[...document.querySelectorAll(".menu-item")].find(b => b.textContent === "改主题").click()`);
await p.sleep(200);
await p.eval(`[...document.querySelectorAll(".menu-item")].find(b => b.textContent === "历史").click()`);
await p.sleep(400);
eq("moved by hand", await p.app(`Lib.items.find(x => x.title === "墨水的原理").topic`), "history");
await p.eval(`(() => { const r = [...document.querySelectorAll(".row")].find(r => r.querySelector(".row-title").textContent === "墨水的原理"); r.querySelector(".row-more").click(); })()`);
await p.sleep(150);
await p.eval(`[...document.querySelectorAll(".menu-item")].find(b => b.textContent === "从书架移除").click()`);
await p.sleep(500);
eq("a text with nothing written on it is removed at once", (await rows()).includes("墨水的原理"), false);

// ── settings: services, language, theme, data
await p.eval(`window.scrollTo({ top: 0 })`);
await p.clickOn(".hbar-svc");
await p.sleep(500);
eq("settings open on the service section", await p.eval(`[...document.querySelectorAll(".set .seg")[0].querySelectorAll(".seg-item")].map(b => b.textContent)`), ["DeepSeek", "OpenAI", "Claude", "自定义"]);
eq("an unknown service falls back to the first one", await p.app(`SETTINGS.provider`), "deepseek");
eq("no key yet", await p.eval(`document.querySelector(".svc-status").textContent`), "尚未连接");
const searchHint = await p.eval(`[...document.querySelectorAll(".set-row")].find(r => r.querySelector(".set-label")?.textContent === "联网搜索")?.querySelector(".set-hint")?.textContent || ""`);
check("the note on web search says it uses more Tokens, the word left as it is in Chinese", / Tokens。$/.test(searchHint) && !searchHint.includes("词元"), searchHint);
await shot("h5-settings.png");
await p.clickOn(".svc-key");
await p.type("sk-not-a-real-key");
await p.waitFor(`document.querySelector(".svc-status").dataset.kind === "bad"`, 15000);
check("a wrong key is checked against the service and said to be wrong", await p.eval(`/DeepSeek 没有接受这个密钥/.test(document.querySelector(".svc-status").textContent)`), await p.eval(`document.querySelector(".svc-status").textContent`));
await p.eval(`document.querySelector(".svc-key").select()`);
await p.key("Backspace");
await p.eval(`(() => { const k = document.querySelector(".svc-key"); k.value = ""; k.dispatchEvent(new Event("input", { bubbles: true })); })()`);
await p.sleep(900);
eq("clearing the field forgets the key", await p.app(`getKey("deepseek")`), "");
await p.eval(`[...document.querySelectorAll(".set .seg")[0].querySelectorAll(".seg-item")].find(b => b.textContent === "自定义").click()`);
await p.sleep(300);
check("a custom service asks for an address and says it cannot search", await p.eval(`!!document.querySelector('.svc input[type="url"]') && /不支持联网搜索/.test(document.querySelector(".svc-search").textContent) && document.querySelector(".set-row.is-off .set-label")?.textContent === "联网搜索"`));
await p.app(`setSettings({ provider: "mock" })`);
// Language: everything on the page changes at once, with no reload.
await p.eval(`[...document.querySelectorAll('.set-sec[data-sec="look"] .seg-item')].find(b => b.textContent === "English").click()`);
await p.sleep(400);
eq("switching language relabels the open sheet and the page behind it", await p.eval(`[document.querySelector(".sheet-title").textContent, document.querySelector(".hero-title").textContent, document.documentElement.lang]`), ["Settings", "Ask the page.It answers in the margin.", "en"]);
eq("answers follow the interface language unless told otherwise", await p.app(`[SETTINGS.answerLang, answerLanguage()]`), ["ui", "en"]);
await p.eval(`[...document.querySelectorAll('.set-sec[data-sec="look"] .seg-item')].find(b => b.textContent === "中文").click()`);
await p.sleep(300);
await p.eval(`[...document.querySelectorAll('.set-sec[data-sec="look"] .seg-item')].find(b => b.textContent.includes("墨")).click()`);
await p.sleep(1100);
eq("theme changes at once", await p.eval(`document.documentElement.dataset.theme`), "dark");
await shot("h6-settings-dark.png");
const backup = await p.app(`exportAll().then(d => [d.kind, d.shelf.length, d.texts.length, JSON.stringify(d).includes("sk-")])`);
eq("a backup has every text of the reader's own and no keys", backup, ["marginalia-backup", 4, 1, false]);
await p.key("Escape");
await p.sleep(400);
check("Escape closes settings", await p.eval(`!document.querySelector(".sheet-panel")`));
await p.app(`setSettings({ theme: "light" })`);

// ── from the shelf into a text and back with the browser's own Back
await p.clickOn(".row-main");
await p.waitFor(`document.documentElement.dataset.route === "read"`, 6000);
await p.eval(`history.back()`);
await p.waitFor(`document.documentElement.dataset.route === "home" && document.querySelector(".row")`, 6000);
check("Back returns to the shelf", true);

check("no script errors", p.errors.filter((e) => !/401|Failed to load resource/.test(e)).length === 0, p.errors);
await p.close();
done("home");
