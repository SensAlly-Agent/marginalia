// Screenshots of the reading page in the states a test cannot judge: dark ground, a Chinese
// text, a narrow window. Looked at by eye.   node tools/checks/reader.visual.mjs
import { openApp } from "./page.mjs";

const ZH = `读书与思考

读书是别人替我们思考：我们不过是重复作者的思维过程而已。这就好比学童学写字，用笔去描老师事先写好的笔画。所以读书的时候，思考的工作大部分已经由别人代劳了。

正因如此，当我们从专注于自己的思想转入阅读时，会明显感到一种轻松。可是在阅读的时候，我们的头脑其实只是别人思想的游乐场。等到这些东西最终离去，留下来的又是什么呢？

因此，谁要是几乎整天都在大量阅读，其间只以不动脑筋的消遣来休息，他就会渐渐失去自己思考的能力，如同一个总是骑马的人最终忘了怎样走路。许多学者的情形正是如此：**他们把自己读蠢了**。

> 纸上得来终觉浅，绝知此事要躬行。

要点有三：

- 读过的东西，要经过反复思考才能化为己有；
- 不停地读而不去想，所读的东西便不会扎根，大多会丢失；
- 精神的食粮和身体的食粮一样，吸收的不过是吃下去的五十分之一。`;

const p = await openApp({ hash: "#/read/on-thinking-for-oneself", lang: "zh", theme: "dark", dpr: 2, storage: { provider: "mock" } });
await p.sleep(700);
const ask = async (expr, mock) => {
  await p.eval(`window.__mgMock = ${JSON.stringify(mock)}`);
  await p.app(`(() => { const R = App.view.R; ${expr} })()`);
  await p.waitFor(`document.querySelector(".gloss.is-open .usage")`, 12000);
  await p.sleep(500);
};

// 1. Dark ground: an open note with a list and citations, a highlight, a collapsed note.
await p.app(`(() => { const R = App.view.R; R.addHighlight({ anchor: R.anchoring.trim({ start: { b: "b2", o: 87 }, end: { b: "b2", o: 204 } }), color: "green" }); })()`);
await ask(`R.ask({ anchor: R.anchoring.trim({ start: { b: "b3", o: 0 }, end: { b: "b3", o: 118 } }), action: "counter" });`, { delay: 2, chunk: 14, text: "最有力的反驳是：阅读并不是被动地“被压印”，读者始终在筛选、质疑和重组 [¶3]。==把阅读等同于放弃思考，是把最差的读法当成了全部==。\n\n作者大概会回答：他反对的不是读书本身，而是用读书代替思考 [¶7]。" });
await ask(`R.ask({ anchor: R.anchoring.trim({ start: { b: "b1", o: 0 }, end: { b: "b1", o: 108 } }), action: "explain" });`, { delay: 2, chunk: 14, text: "开篇的比喻：藏书多而杂乱，不如少而有序 [¶1]。==知识的价值不在数量，而在是否经过自己的整理==。" });
await p.shot("v1-dark.png");

// 2. A Chinese text on paper: justified setting, a quotation, a list, the lens open on a selection.
await p.app(`setSettings({ theme: "light" })`);
const id = await p.app(`(async () => { const a = textToArticle(${JSON.stringify(ZH)}, { origin: "paste" }); await Lib.add(a, { topic: "learning", tags: ["阅读", "叔本华"] }); return a.id; })()`);
await p.app(`navigate({ name: "read", id: ${JSON.stringify(id)} })`);
await p.sleep(900);
await ask(`R.ask({ anchor: R.anchoring.trim({ start: { b: "b3", o: 0 }, end: { b: "b3", o: 58 } }), action: "explain" });`, { delay: 2, chunk: 14, text: "这是全文的转折：前两段说读书省力，这里指出省力的代价 [¶2]。==长期只读不想，思考的能力会像久不走路的腿一样退化==。“骑马忘了走路”是说能力因不用而废，不是说骑马本身有错。" });
await p.app(`(() => { const R = App.view.R; R.addHighlight({ anchor: R.anchoring.trim({ start: { b: "b1", o: 0 }, end: { b: "b1", o: 26 } }), color: "pink" }); R.setState({ active: null }); })()`);
await p.sleep(700);
const r = await p.app(`(() => { const R = App.view.R; const rows = R.anchoring.lineRects({ start: { b: "b2", o: 0 }, end: { b: "b2", o: 30 } }); const f = rows[0], l = rows[rows.length - 1]; return { x0: f.left + 1, y0: (f.top + f.bottom) / 2, x1: l.right - 1, y1: (l.top + l.bottom) / 2 }; })()`);
await p.drag(r.x0, r.y0, r.x1, r.y1, 12);
await p.sleep(500);
await p.shot("v2-cjk.png");
await p.key("Escape");

// 3. A narrow window: the notes are a drawer.
await p.resize(820, 900, 2);
await p.sleep(500);
await p.app(`(() => { const R = App.view.R; R.setState({ active: Marks.glosses[0].id }); })()`);
await p.sleep(900);
await p.shot("v3-narrow.png");

console.log(p.errors.length ? "ERRORS:\n" + p.errors.join("\n") : "no script errors");
await p.close();
