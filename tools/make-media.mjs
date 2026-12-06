// The pictures in the README, taken from the real page in Chrome.
//
//   node tools/make-media.mjs [cover|reader|translate ...]
//
// No model service is called. The notes and translations in the pictures are written out
// below and played back through the stand-in service the checks use (see src/js/dev.js),
// which is why the notes are signed "Mock".
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { openApp } from "./checks/page.mjs";
import { ROOT } from "./checks/harness.mjs";

const OUT = join(ROOT, "media");
mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const wanted = (name) => !only.length || only.includes(name);
const save = async (p, name) => {
  const file = join(OUT, name);
  await p.screenshot(file, { format: "webp", quality: 86 });
  console.log(`  ${name}  ${(statSync(file).size / 1024).toFixed(0)} KB`);
};
const quiet = (p) => p.errors.filter((e) => !/401|Failed to load resource/.test(e));

const EXPLAIN = `The essay opens on a comparison: a large library in disorder is worth less than a small one in good order [¶1]. ==What knowledge is worth depends on what one's own thinking has made of it, not on how much of it there is.==

The same contrast comes back later as two kinds of mind:

- [¶3] Reading presses another's thoughts on the mind, as a seal presses wax.
- [¶12] Thoughts taken from books do not grow together into a whole.`;

const COUNTER = `The strongest objection is that reading is rarely this passive: a reader weighs, doubts and rearranges while reading [¶3]. ==To treat all reading as surrender is to judge it by its worst case.==

Schopenhauer would likely answer that he objects to reading in place of thinking, not to reading [¶7].`;

// The opening of Schopenhauer's essay in Chinese, passage by passage.
const ZH = {
  b1: "一座图书馆藏书再多，若是杂乱无章，也不如一座规模虽小却井然有序的图书馆有用。同样，一个人可以拥有大量的知识，但如果没有经过自己的思考加以消化，它的价值就远远比不上数量少得多、却经过反复琢磨的知识。因为只有从各个方面审视自己的知识，把一条真理同另一条真理相互比较、融会贯通，人才能完全掌握它，使它为自己所用。一个人只能思索他已经知道的东西，所以应当学习；但也只有经过思索的东西，才算真正知道。",
  b2: "读书和学习，是任何人都可以随意去做的事；*思考*却不然。思考必须像火借着气流那样被点燃，还要靠对眼前问题的某种兴趣来维持。这种兴趣可以是纯粹客观的，也可以只是主观的。后者只在与我们切身相关的事情上才起作用。客观的兴趣则只属于天生爱思考的头脑，对他们来说，思考如同呼吸一样自然；而这样的人极为罕见。这就是大多数学者身上很少见到它的缘故。",
  b3: "自己思考与读书相比，对头脑产生的影响之不同，简直令人难以置信。它延续并加深了两种头脑天性上原有的差别，正是这种差别使一种人去思考，另一种人去读书。我的意思是，读书把外来的思想强加给头脑，这些思想与头脑当时的倾向和心境格格不入，就像印章之于被它压上印记的蜡。头脑于是完全受制于外来的强迫，被驱使着去想这想那，尽管它此刻可能丝毫没有这样的冲动或意愿。",
  b4: "但一个人自己思考时，遵循的是自己头脑的冲动，这种冲动在当时或是由周围的环境、或是由某一段回忆所决定。眼前可见的世界并不像读书那样，把*某一个*确定的思想强加给他，而只是提供材料和机缘，引他去想那些合乎他天性和当下心境的东西。所以，读得太多会使头脑失去一切弹性，如同让弹簧一直受压。要想没有自己的思想，最稳妥的办法就是一有空闲便拿起书来。正是这种习惯，说明了为什么博学使大多数人变得比天生的更愚蠢、更糊涂，也使他们的著述毫无成就。用蒲柏的话说，他们始终是：",
  b5: "*永远在读，却永远不被人读！* [1]",
  b6: "学者是在书页里读书的人；思想家和天才则是径直去读自然这部大书的人，正是他们启迪了世界，推动人类向前。一个人的思想若要有真理和生命，终究必须是他自己的根本思想，因为只有这些思想他才能完全、彻底地理解。读别人的思想，就像吃一席我们未受邀请的宴席的残羹，或穿上陌生客人丢下的衣服。读来的思想之于我们自己心中生出的思想，犹如史前植物的化石印痕之于春天里萌芽的植物。",
  b7: "读书不过是自己思考的代用品，它意味着让别人牵着自己的思想走。书籍之多，只是表明歧路何其多，人若跟着其中任何一条走，会迷失得多么远。而由自己的天赋引导的人，自己思考、自发而准确地思考的人，才握有唯一能使他不偏航的罗盘。只有当自己的思想之泉枯滞时，才应当去读书，而这即使在最出色的头脑中也时常发生。反过来，为了赶走自己原有的思想而拿起书来，则是对圣灵的亵渎，这好比逃离大自然，去看植物标本陈列馆，或是凝视铜版画里的风景。",
};

// 1. The cover and the top of the shelf, on paper and at night.
if (wanted("cover")) {
  for (const theme of ["light", "dark"]) {
    const p = await openApp({ lang: "en", theme, dpr: 1.5, storage: { seenCover: true } });
    await p.sleep(4200);
    // The lens rests where a hand would have left it: over the open pages.
    for (let i = 0; i <= 14; i++) {
      await p.move(1440 * (0.3 + 0.36 * (i / 14)), 900 * (0.82 - 0.36 * (i / 14)));
      await p.sleep(30);
    }
    await p.sleep(1500);
    await save(p, `cover-${theme}.webp`);
    console.log(`  ${quiet(p).length ? "ERRORS: " + quiet(p).slice(0, 3).join(" | ") : "no script errors"}`);
    await p.close();
  }
}

// 2. Reading: a note open beside its passage, a second one folded, a highlight with the reader's own remark.
if (wanted("reader")) {
  const p = await openApp({ hash: "#/read/on-thinking-for-oneself", lang: "en", theme: "light", dpr: 1.5, storage: { provider: "mock", answerLang: "en" } });
  await p.sleep(900);
  const ask = async (code, text) => {
    await p.eval(`window.__mgMock = ${JSON.stringify({ delay: 2, chunk: 16, text })}`);
    await p.app(`(() => { const R = App.view.R; ${code} })()`);
    await p.waitFor(`document.querySelector(".gloss.is-open .usage")`, 12000);
    await p.sleep(500);
  };
  await p.app(`(() => { const R = App.view.R; R.addHighlight({ anchor: R.anchoring.trim({ start: { b: "b2", o: 87 }, end: { b: "b2", o: 204 } }), color: "green", note: "Interest comes first; thought follows it." }); })()`);
  await ask(`R.ask({ anchor: R.anchoring.trim({ start: { b: "b3", o: 0 }, end: { b: "b3", o: 118 } }), action: "counter" });`, COUNTER);
  await ask(`R.ask({ anchor: R.anchoring.trim({ start: { b: "b1", o: 0 }, end: { b: "b1", o: 108 } }), action: "explain" });`, EXPLAIN);
  await p.eval(`scrollTo(0, 512)`);
  await p.sleep(1200);
  await save(p, "reader.webp");
  console.log(`  ${quiet(p).length ? "ERRORS: " + quiet(p).slice(0, 3).join(" | ") : "no script errors"}`);
  await p.close();
}

// 3. Translate as you read: an English essay with Chinese set under each passage, at night.
if (wanted("translate")) {
  const p = await openApp({ hash: "#/read/on-thinking-for-oneself", lang: "en", theme: "dark", dpr: 1.5, storage: { provider: "mock", answerLang: "zh", translate: true } });
  await p.eval(`window.__ZH = ${JSON.stringify(ZH)}; window.__mgMock = { chunk: 8, delay: 4, translate: (id) => window.__ZH[id] || "" }`);
  await p.sleep(3200);
  await p.eval(`scrollTo(0, 508)`);
  await p.sleep(2600);
  const state = await p.app(`JSON.stringify(App.view.R.translate.state)`);
  await save(p, "translate.webp");
  console.log(`  translation ${state}`);
  console.log(`  ${quiet(p).length ? "ERRORS: " + quiet(p).slice(0, 3).join(" | ") : "no script errors"}`);
  await p.close();
}
