// The reading page, driven like a reader would: select, ask, read the answer, highlight.
// Uses the stand-in service, so it needs no key.   node tools/checks/reader.e2e.mjs [--shots]
import { openApp } from "./page.mjs";
import { check, eq, done } from "./harness.mjs";

const shots = process.argv.includes("--shots");
const p = await openApp({ hash: "#/read/on-thinking-for-oneself", lang: "zh", dpr: shots ? 2 : 1, storage: { provider: "mock" } });
const shot = async (name) => shots && p.shot(name);

/** Drags across part of a paragraph's text, by character offsets, the way a mouse would. */
async function selectText(blockId, from, to) {
  // Bring the paragraph on screen first, as a reader would have it.
  await p.app(`(() => { const el = App.view.R.blockEl(${JSON.stringify(blockId)}); const r = el.getBoundingClientRect(); if (r.top < 120 || r.bottom > innerHeight - 160) window.scrollTo({ top: scrollY + r.top - innerHeight * 0.38 }); })()`);
  await p.sleep(160);
  const r = await p.app(`(() => { const R = App.view.R; const a = { start: { b: ${JSON.stringify(blockId)}, o: ${from} }, end: { b: ${JSON.stringify(blockId)}, o: ${to} } }; const rows = R.anchoring.lineRects(a); const f = rows[0], l = rows[rows.length - 1]; return { x0: f.left + 1, y0: (f.top + f.bottom) / 2, x1: l.right - 1, y1: (l.top + l.bottom) / 2 }; })()`);
  await p.drag(r.x0, r.y0, r.x1, r.y1, 14);
  await p.sleep(120);
}
const lensMode = () => p.eval(`document.querySelector(".lens")?.dataset.mode || null`);

// ── the page as it opens
await p.sleep(1400);
eq("empty margin explains itself", await p.eval(`document.querySelector(".margin-empty-title")?.textContent`), "这里是页边。");
eq("paragraphs are numbered", await p.eval(`[...document.querySelectorAll(".blk[data-n]")].slice(0,3).map(e => e.dataset.n).join(",")`), "1,2,3");
check("first letter is raised", await p.eval(`document.querySelector(".blk[data-lead]") !== null`));
await shot("r1-open.png");

// ── selecting text brings the lens
await selectText("b1", 0, 108);
eq("lens opens on a selection", await lensMode(), "actions");
eq("lens offers five ready questions", await p.eval(`[...document.querySelectorAll(".lens-act")].map(b => b.textContent).join(" ")`), "解释 说简单点 核查 文内关联 反方");
check("lens sits above the passage, inside the window", await p.eval(`(() => { const r = document.querySelector(".lens-box").getBoundingClientRect(); return r.left >= 8 && r.right <= innerWidth - 8 && r.top > 56; })()`));
await p.sleep(350);
await shot("r2-lens.png");

// ── a ready-made question: the answer streams into the margin
await p.eval(`window.__mgMock = { delay: 16, chunk: 3, text: "这句是全文的开篇比喻：藏书再多，若杂乱无序，用处反不如小而有序的藏书 [¶1]。==知识的价值不在数量，而在是否经过自己的整理==。\\n\\n后文把它展开为两种头脑的对比：\\n- [¶3] 阅读把外来的思想压进头脑，像印章压在蜡上。\\n- [¶12] 读来的思想不会自己连成整体。" }`);
await p.clickOn('.lens-act[data-a="explain"]');
await p.sleep(450);
eq("lens closes after asking", await lensMode(), null);
const mid = await p.eval(`(() => { const g = document.querySelector(".gloss.is-open"); return g ? { hasCaret: !!g.querySelector(".caret"), ink: g.querySelectorAll(".ink").length, busy: g.querySelector(".gloss-follow").classList.contains("is-busy"), text: g.querySelector(".answer").textContent.length } : null; })()`);
check("answer is streaming into an open note", mid && mid.hasCaret && mid.busy && mid.text > 3, mid);
check("new words fade in", mid && mid.ink > 0, mid);
check("the passage is underlined in the text", await p.eval(`document.querySelectorAll(".mk-gloss").length > 0`));
await shot("r3-streaming.png");
await p.waitFor(`!document.querySelector(".gloss.is-open .caret") && document.querySelector(".gloss.is-open .usage")`, 15000);
const fin = await p.eval(`(() => { const g = document.querySelector(".gloss.is-open"); return { key: g.querySelector("mark.key")?.textContent, cites: [...g.querySelectorAll(".answer .cite")].map(c => c.textContent), items: g.querySelectorAll(".answer li").length, model: g.querySelector(".gloss-model").textContent, usage: g.querySelector(".usage").textContent, raw: /==|\\[¶/.test(g.querySelector(".answer").textContent) }; })()`);
eq("key sentence is marked", fin.key, "知识的价值不在数量，而在是否经过自己的整理");
eq("paragraph citations are live marks", fin.cites, ["¶1", "¶3", "¶12"]);
eq("list drawn, no raw marks left", [fin.items, fin.raw], [2, false]);
check("what the answer used is counted in Tokens, the word left as it is in Chinese", /^\d+(\.\d)?k? Tokens$/.test(fin.usage), fin.usage);
eq("the word takes its s for any count but one, in both languages", await p.app(`(() => { const say = (n) => usageLabel({ input: n, output: 0 }).textContent; const zh = [say(0), say(1), say(2), say(8123)]; const was = LANG; LANG = "en"; const en = [say(1), say(2)]; LANG = was; return [...zh, ...en]; })()`), ["0 Tokens", "1 Token", "2 Tokens", "8.1k Tokens", "1 token", "2 tokens"]);
check("note is level with its passage", await p.eval(`(() => { const g = document.querySelector(".gloss.is-open").getBoundingClientRect(); const m = document.querySelector(".mk-gloss").getBoundingClientRect(); return Math.abs(g.top - m.top) < 14; })()`));
await p.sleep(300);
await shot("r4-answer.png");

// ── citations: preview on hover, jump on click
const cite = await p.center('.gloss.is-open .cite[data-n="12"]');
await p.move(cite.x, cite.y);
await p.sleep(250);
check("hovering a citation previews the paragraph", await p.eval(`document.querySelector(".peek .peek-n")?.textContent === "¶12" && document.querySelector(".peek-text").textContent.length > 40`));
await shot("r5-peek.png");
await p.click(cite.x, cite.y);
await p.sleep(900);
check("clicking a citation goes there", await p.eval(`(() => { const r = document.querySelector('.blk[data-n="12"]').getBoundingClientRect(); return r.top > 40 && r.top < innerHeight * 0.6; })()`));
await p.eval(`window.scrollTo({ top: 0 })`);
await p.sleep(500);

// ── a follow-up carries the earlier answer
await p.eval(`window.__mgMock = { delay: 4, chunk: 8, text: "==读书只是思考的替代品==，真知须靠自己想通。" }`);
await p.clickOn(".gloss.is-open .gloss-input");
await p.type("把刚才的回答压缩成一句话");
await p.key("Enter");
await p.waitFor(`document.querySelectorAll(".gloss.is-open .turn-a").length === 2 && !document.querySelector(".gloss.is-open .caret") && document.querySelector(".gloss.is-open .turn-q")`, 10000);
const sent = await p.eval(`window.__mgLastRequest.messages.map(m => m.role + ":" + m.content.slice(0, 14))`);
check("follow-up sends the first answer back to the model", sent.length === 3 && sent[1].startsWith("assistant:这句是全文的开篇比喻") && sent[2].startsWith("user:把刚才的回答"), sent);
check("the text is the first, unchanging part of the request", await p.eval(`window.__mgLastRequest.system[0].includes("[¶1] A library may be very large") && /Simplified Chinese/.test(window.__mgLastRequest.system[1]) && !/Simplified Chinese|Today is/.test(window.__mgLastRequest.system[0])`));

// ── typing with text selected starts a question; fact-check searches and cites the web
await p.key("Escape");
await p.sleep(200);
eq("Escape collapses the open note", await p.eval(`document.querySelectorAll(".gloss.is-open").length`), 0);
check("a collapsed note shows its question and one line", await p.eval(`(() => { const g = document.querySelector(".gloss.is-collapsed"); return /解释/.test(g.querySelector(".gloss-title").textContent) && g.querySelector(".gloss-gist").textContent.length > 8; })()`));
await selectText("b4", 0, 60);
// A real key press (not pasted text): the lens moves focus to its box while the key is going down.
await p.key("W", { code: "KeyW", text: "W" });
await p.sleep(150);
eq("typing turns the lens into a question box", await lensMode(), "ask");
check("the passage stays marked while typing", await p.eval(`document.querySelectorAll(".mk-pending").length > 0`));
eq("the key that started it lands in the box", await p.eval(`document.querySelector(".lens-input").value`), "W");
await p.eval(`document.querySelector(".lens-input").select()`);
await p.type("作者这里是在反对读书吗？");
await p.sleep(100);
await shot("r6-asking.png");
await p.eval(`window.__mgMock = { delay: 6, chunk: 6, search: true, searchDelay: 900, queries: ["reading and cognitive flexibility study"], text: "文本之外：今天的研究并不支持“多读使头脑失去弹性”的笼统说法。阅读与认知能力总体呈正相关；真正的问题是被动、走神的阅读。", sources: [{ n: 1, url: "https://example.org/meta", title: "Reading and cognition: a preregistered meta-analysis", site: "example.org", date: "2024-05-01", quotes: ["Across forty samples, more reading went with slightly better scores on tests of reasoning."] }, { n: 2, url: "https://example.com/mind-wandering", title: "Mind wandering while reading", site: "example.com" }], final: "文本之外：今天的研究并不支持“多读使头脑失去弹性”的笼统说法。阅读与认知能力总体呈正相关[1]；==真正的问题是被动、走神的阅读==[2]。" }`);
await p.key("Enter");
await p.sleep(500);
check("searching is announced with the query", await p.eval(`/正在联网搜索/.test(document.querySelector(".gloss.is-open .turn-wait")?.textContent || "") && /cognitive flexibility/.test(document.querySelector(".turn-queries")?.textContent || "")`));
await shot("r7-searching.png");
await p.waitFor(`document.querySelector(".gloss.is-open .sources")`, 15000);
const web = await p.eval(`(() => { const g = document.querySelector(".gloss.is-open"); return { q: g.querySelector(".gloss-question")?.textContent, web: [...g.querySelectorAll(".cite-web")].map(c => c.textContent + "→" + c.href), rows: g.querySelectorAll(".source").length, searched: window.__mgLastRequest.search }; })()`);
eq("question shown on the note", web.q, "作者这里是在反对读书吗？");
eq("web citations link to their sources", web.web, ["1→https://example.org/meta", "2→https://example.com/mind-wandering"]);
eq("sources listed under the answer", [web.rows, web.searched], [2, true]);
check("two notes do not overlap", await p.eval(`(() => { const a = [...document.querySelectorAll(".gloss")].map(g => g.getBoundingClientRect()).sort((x, y) => x.top - y.top); return a.length === 2 && a[0].bottom <= a[1].top + 1; })()`));
await p.sleep(400);
await shot("r8-web.png");
// The page's own words stay out of the note and behind the number: pointing at it shows them.
const kept = await p.eval(`(() => { const g = document.querySelector(".gloss.is-open"); const chips = [...g.querySelectorAll(".cite-web")]; return { inNote: /Across forty samples/.test(g.querySelector(".answer").textContent), first: chips[0].dataset.tipMore || "", second: chips[1].dataset.tipMore || "", row: g.querySelector(".source").dataset.tipMore || "" }; })()`);
check("a passage from the page is not printed in the note", kept.inNote === false, kept);
check("it is kept behind its source's number, and only where there is one", /Across forty samples/.test(kept.first) && kept.second === "" && /Across forty samples/.test(kept.row), kept);
const chip = await p.center(".gloss.is-open .cite-web");
await p.move(chip.x, chip.y);
await p.sleep(900);
const tip = await p.eval(`(() => { const t = document.querySelector(".tip.has-more"); if (!t) return null; const r = t.getBoundingClientRect(); return { name: t.querySelector("span").textContent, passage: t.querySelector(".tip-more").textContent, onScreen: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, width: Math.round(r.width) }; })()`);
check("pointing at the number shows the page's name and, under it, the passage", !!tip && /preregistered meta-analysis/.test(tip.name) && /^“Across forty samples.*reasoning\.”$/.test(tip.passage) && tip.onScreen && tip.width <= 340, tip);
await shot("r8b-passage.png");
await p.move(chip.x - 300, chip.y + 200);
await p.sleep(200);

// ── highlighting: one press on a colour, drawn across the line
await p.key("Escape");
await selectText("b2", 0, 86);
await p.clickOn('.lens-dot[data-c="yellow"]');
await p.sleep(80);
check("a highlight is drawn on", await p.eval(`document.querySelectorAll(".mk-hl.is-new").length > 0`));
await p.sleep(900);
eq("highlight saved with its words", await p.app(`Marks.highlights.map(h => [h.color, h.anchor.quote.slice(0, 28)])`), [["yellow", "Reading and learning are thi"]]);
// Clicking the highlight reopens the lens on it; a note of one's own is written there.
const hl = await p.eval(`(() => { const r = document.querySelector(".mk-hl").getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 }; })()`);
await p.click(hl.x, hl.y);
await p.sleep(200);
check("clicking a highlight reopens the lens on it", await p.eval(`document.querySelector(".lens-dot.is-on")?.dataset.c === "yellow" && !!document.querySelector(".lens .icon-trash")`));
await p.clickOn(".lens .icon-feather");
await p.type("思考要有兴趣来点燃——这点和我的经验一致。");
await p.key("Enter");
await p.sleep(400);
eq("own note kept on the highlight and shown in the margin", [await p.app(`Marks.highlights[0].note`), await p.eval(`document.querySelector(".mnote-text")?.textContent`)], ["思考要有兴趣来点燃——这点和我的经验一致。", "思考要有兴趣来点燃——这点和我的经验一致。"]);
await shot("r9-highlight.png");

// ── a question about the whole text, from the box at the foot
await p.eval(`window.__mgMock = { delay: 3, chunk: 10, text: "==独立思考得来的知识才真正属于自己==，读书只是它的替代品 [¶7]。" }`);
await p.key("/");
await p.sleep(250);
check("slash focuses the whole-text box and offers this text's own questions", await p.eval(`document.activeElement.classList.contains("dock-input") && document.querySelector(".dock-chip").textContent === "他真的反对读书吗？"`));
await shot("r10-dock.png");
await p.type("这篇文章的核心论点是什么？");
await p.key("Enter");
await p.waitFor(`document.querySelectorAll(".gloss").length === 3 && !document.querySelector(".caret")`, 10000);
check("whole-text question asked from the reader's place", await p.eval(`/A question about the whole text: 这篇文章的核心论点是什么？/.test(window.__mgLastRequest.messages[0].content) && /The reader has got as far as about \\[¶\\d+\\]/.test(window.__mgLastRequest.messages[0].content)`));

// ── the brief: written on request, cleaned, and kept
await p.eval(`window.scrollTo({ top: 0 })`);
await p.eval(`window.__mgMock = { jsonDelay: 700, json: { gist: "文本主张知识须经自己思考才真正被掌握。==这一点== [¶2] 之所以重要，是因为博学不能代替它。", claims: [{ text: "藏书再多，不整理也无用。", cite: 1 }, { text: "读书把外来的思想强加给头脑。", cite: 3 }, { text: "这一条引用了不存在的段落。", cite: 999 }], caveats: [{ text: "这是一篇 1851 年的随笔，没有给出可核查的证据。", cite: 4 }], sections: [{ title: "思考须被点燃", start: 2 }, { title: "藏书与思想", start: 1 }, { title: "不存在的章节", start: 500 }, { title: "读书过多的代价", start: 12 }] } }`);
await p.key("b");
await p.sleep(250);
check("brief shows that it is reading", await p.eval(`/正在通读全文/.test(document.querySelector(".rbrief.is-loading")?.textContent || "")`));
await shot("r12-brief-loading.png");
await p.waitFor(`document.querySelector(".rbrief.is-open .rbrief-gist")`, 8000);
const br = await p.eval(`(() => { const b = document.querySelector(".rbrief"); return { gist: b.querySelector(".rbrief-gist").textContent, claims: [...b.querySelectorAll(".rbrief-claims li")].map(li => li.querySelectorAll(".cite").length), parts: [...b.querySelectorAll(".rbrief-part")].map(x => x.textContent), think: window.__mgLastRequest.think, json: window.__mgLastRequest.json }; })()`);
check("brief gist is clean of marks", !/==|\[¶/.test(br.gist) && br.gist.length > 20, br.gist);
eq("claims cite real paragraphs only", br.claims, [1, 1, 0]);
eq("sections sorted, unknown ones dropped, each with its range", br.parts, ["1藏书与思想¶1", "2思考须被点燃¶2–11", "3读书过多的代价¶12–67"]);
eq("brief is asked for with reasoning on, as JSON", [br.think, br.json], [true, true]);
await p.sleep(700);
await shot("r13-brief.png");
await p.clickOn(".rbrief-part:nth-child(1)");
await p.eval(`document.querySelectorAll(".rbrief-part")[2].click()`);
await p.sleep(900);
check("a section in the map jumps to its paragraph", await p.eval(`(() => { const r = document.querySelector('.blk[data-n="12"]').getBoundingClientRect(); return r.top > 40 && r.top < innerHeight * 0.6; })()`));

// ── the notebook: everything in reading order, and out as Markdown
await p.key("n");
await p.sleep(600);
const nb = await p.eval(`(() => { const d = document.querySelector(".drawer-panel.nb"); return { kinds: [...d.querySelectorAll(".nb-entry")].map(e => e.dataset.kind), summary: d.querySelector(".nb-summary").textContent, tabs: d.querySelectorAll(".seg-item").length }; })()`);
eq("notebook lists notes and highlights in reading order", nb, { kinds: ["gloss", "gloss", "hl", "gloss"], summary: "3 条批注 · 1 处划线", tabs: 3 });
await shot("r14-notebook.png");
const md = await p.app(`notesMarkdown(metaOf(App.view.R.article, Lib.get(App.view.R.id)), Marks.glosses, Marks.highlights, App.view.R.ix, { brief: Marks.brief, frontmatter: true })`);
check("markdown has front matter, title and brief", /^---\ntitle: "On Thinking for Oneself"\nauthor: "Arthur Schopenhauer"/.test(md) && md.includes("# On Thinking for Oneself") && md.includes("## 简报") && md.includes("1. 藏书再多，不整理也无用。 (¶1)"), md.slice(0, 400));
check("markdown keeps the highlight with its place and the reader's own note", md.includes("> Reading and learning are things") && md.includes("> (¶2)") && md.includes("思考要有兴趣来点燃"), md);
check("markdown keeps questions, follow-ups and web sources as link definitions", md.includes("**这段话是什么意思？**") && md.includes("**把刚才的回答压缩成一句话**") && md.includes('[1]: https://example.org/meta "Reading and cognition: a preregistered meta-analysis"') && !md.includes("=="), md);
await p.eval(`document.querySelector(".nb-entry[data-kind=gloss]").click()`);
await p.sleep(1100);
check("an entry leads back to its note in the text", await p.eval(`!document.querySelector(".drawer-panel.nb") && !!document.querySelector(".gloss.is-open")`));
await p.key("Escape");

// ── everything survives a reload
// Reloaded the instant the last answer ends: nothing may still be waiting in memory.
await p.reload();
await p.waitFor("document.documentElement.dataset.ready==='1'");
await p.sleep(900);
eq("notes, highlight, own note and brief are back after a reload", await p.eval(`[document.querySelectorAll(".gloss").length, document.querySelectorAll(".mk-hl").length > 0, document.querySelectorAll(".mnote").length, document.querySelector(".rbar .badge").textContent, document.querySelectorAll(".rbrief-part").length]`), [3, true, 1, "3", 3]);

// ── when no service is connected, the note says so and offers the way out
await p.app(`setSettings({ provider: "deepseek" })`);
await selectText("b6", 0, 40);
await p.clickOn('.lens-act[data-a="explain"]');
await p.sleep(500);
check("no key: the note explains and offers to connect", await p.eval(`/还没有连接模型服务/.test(document.querySelector(".gloss.is-open .turn-error")?.textContent || "") && !!document.querySelector(".gloss.is-open .turn-error .btn-accent")`));
await shot("r11-nokey.png");

check("no script errors", p.errors.length === 0, p.errors);
await p.close();
done("reader");
