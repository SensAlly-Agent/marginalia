// Places in the text, checked against the browser itself. The page counts characters its own
// way (reader-anchor.js); here every count is compared with what a DOM Range says the same
// stretch of text is, for every position in a few passages of the sample essay.
//
//   node tools/checks/anchor.e2e.mjs
import { openApp } from "./page.mjs";
import { check, eq, done } from "./harness.mjs";

const p = await openApp({ hash: "#/read/on-thinking-for-oneself", lang: "en" });
await p.waitFor(`document.querySelector("[data-block] .blk-text")`, 8000);
await p.sleep(400);

// 1. Every count turns into a position and back into the same count, and the browser agrees.
const counts = await p.app(`(() => {
  const out = { blocks: 0, places: 0, roundTrip: 0, browser: 0, gaps: 0, gapsOk: 0, firstBad: null };
  const els = [...document.querySelectorAll("[data-block] .blk-text")].filter((el) => el.querySelector("em, a, sup") || el.textContent.length > 300).slice(0, 14);
  const byRange = (el, node, offset) => { const r = document.createRange(); r.selectNodeContents(el); r.setEnd(node, offset); return r.toString().length; };
  for (const el of els) {
    out.blocks++;
    const len = el.textContent.length;
    for (let k = 0; k <= len; k++) {
      out.places++;
      const at = positionAt(el, k);
      if (charsBefore(el, at.node, at.offset) === k) out.roundTrip++;
      else out.firstBad ||= { block: el.closest("[data-block]").dataset.block, k, kind: "round trip" };
      if (byRange(el, at.node, at.offset) === k) out.browser++;
      else out.firstBad ||= { block: el.closest("[data-block]").dataset.block, k, kind: "browser" };
    }
    // Positions the browser gives as a gap between an element's children, not as a place in a text node.
    for (const host of [el, ...el.querySelectorAll("*")]) {
      for (let i = 0; i <= host.childNodes.length; i++) {
        out.gaps++;
        if (charsBefore(el, host, i) === byRange(el, host, i)) out.gapsOk++;
        else out.firstBad ||= { block: el.closest("[data-block]").dataset.block, tag: host.tagName, i, kind: "gap", got: charsBefore(el, host, i), want: byRange(el, host, i) };
      }
    }
  }
  return out;
})()`);
check("passages with emphasis, links and notes were found to test on", counts.blocks >= 8 && counts.places > 4000, counts);
eq("a count becomes a position and the same count again, everywhere", counts.roundTrip, counts.places);
eq("the browser's own range over the same stretch has that many characters", counts.browser, counts.places);
check("positions between an element's children are counted as the browser counts them", counts.gaps > 20 && counts.gapsOk === counts.gaps, counts);
check("nothing disagreed", !counts.firstBad, counts.firstBad);

// 2. An anchor's words are the words the browser would copy from the same range.
const words = await p.app(`(() => {
  const R = App.view.R;
  const ids = R.article.blocks.filter((b) => R.ix.texts.get(b.id)?.length > 200).map((b) => b.id);
  const cases = [
    { start: { b: ids[0], o: 0 }, end: { b: ids[0], o: 108 } },
    { start: { b: ids[1], o: 40 }, end: { b: ids[1], o: 190 } },
    { start: { b: ids[1], o: 150 }, end: { b: ids[3], o: 60 } },
    { start: { b: ids[2], o: 17 }, end: { b: ids[2], o: 18 } },
  ];
  return cases.map((c) => {
    const a = R.anchoring.trim(c);
    const range = a && R.anchoring.toRange(a);
    return { quote: a?.quote ?? null, copied: range ? range.toString() : null, rows: a ? R.anchoring.lineRects(a).length : 0, valid: !!a && R.anchoring.valid(a) };
  });
})()`);
const flat = (s) => (s || "").replace(/\s+/g, " ").trim();
check("within one passage: the quote is what the range holds", words[0].quote && words[0].quote === words[0].copied, words[0]);
check("from the middle of a passage: the same", words[1].quote && words[1].quote === words[1].copied, words[1]);
// Between passages the page also holds their numbers, which a range picks up and an anchor does not.
const parts = (words[2].quote || "").split("\n\n");
let from = 0;
const inOrder = parts.every((part) => { const at = (words[2].copied || "").indexOf(part, from); from = at + part.length; return at >= 0; });
check("across three passages: each passage's words in order, a blank line between them", parts.length === 3 && inOrder && flat(words[2].copied).length - flat(words[2].quote).length < 12, { parts: parts.map((x) => x.length), copied: (words[2].copied || "").length });
check("every anchor is drawn on at least one line and counts as valid", words.every((w) => !w.quote || (w.rows >= 1 && w.valid)), words.map((w) => [w.rows, w.valid]));
check("an anchor across passages is drawn on more lines than one within a passage", words[2].rows > words[0].rows, [words[0].rows, words[2].rows]);

// 3. White space at either end is not part of an anchor, and an anchor of nothing but space is none.
const tidy = await p.app(`(() => {
  const R = App.view.R;
  const id = R.article.blocks.find((b) => R.ix.texts.get(b.id)?.length > 200).id;
  const text = R.ix.texts.get(id);
  const gap = text.indexOf(" ");
  const loose = R.anchoring.trim({ start: { b: id, o: gap }, end: { b: id, o: text.indexOf(" ", gap + 1) + 1 } });
  const empty = R.anchoring.trim({ start: { b: id, o: gap }, end: { b: id, o: gap + 1 } });
  const whole = R.anchoring.ofBlock(id);
  return { loose, word: text.slice(gap + 1, text.indexOf(" ", gap + 1)), empty, whole: whole && whole.quote === text.trim(), missing: R.anchoring.valid({ start: { b: "nope", o: 0 }, end: { b: id, o: 3 } }), beyond: R.anchoring.valid({ start: { b: id, o: 0 }, end: { b: id, o: text.length + 5 } }) };
})()`);
check("spaces at both ends are left out", tidy.loose && tidy.loose.quote === tidy.word && tidy.loose.end.o - tidy.loose.start.o === tidy.word.length, tidy);
eq("a selection of only a space anchors nothing", tidy.empty, null);
check("a whole passage can be anchored at once", tidy.whole === true);
check("an anchor to a passage the text does not have, or past its end, is not valid", tidy.missing === false && tidy.beyond === false, tidy);

// 4. A real drag with the mouse gives the anchor for exactly the words dragged over.
const line = await p.app(`(() => { const R = App.view.R; const id = R.article.blocks.find((b) => R.ix.texts.get(b.id)?.length > 200).id; const rows = R.anchoring.lineRects({ start: { b: id, o: 60 }, end: { b: id, o: 400 } }); const r = rows[1]; return { id, x0: r.left + 2, x1: r.right - 2, y: (r.top + r.bottom) / 2 }; })()`);
await p.drag(line.x0, line.y, line.x1, line.y, 14);
await p.sleep(250);
const dragged = await p.app(`(() => { const R = App.view.R; const a = R.anchoring.fromSelection(); return a ? { same: a.start.b === a.end.b, block: a.start.b, quote: a.quote, selected: getSelection().toString().trim(), inText: R.ix.texts.get(a.start.b).slice(a.start.o, a.end.o) } : null; })()`);
check("dragging along a line selects within one passage", dragged && dragged.same && dragged.block === line.id, dragged);
check("the anchor's words are the selected words", dragged && dragged.quote.length > 20 && dragged.quote === dragged.selected && dragged.quote === dragged.inText, dragged);
await p.key("Escape");

const errs = p.errors.filter((e) => !/401|Failed to load resource/.test(e));
check("no script errors", errs.length === 0, errs.slice(0, 5));
await p.close();
done("places in the text");
