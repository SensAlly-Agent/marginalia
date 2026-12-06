// Storage in real Chrome, from disk: keep, reload, cascade delete, backup round trip.
import { openApp } from "./page.mjs";
import { check, eq, done } from "./harness.mjs";

const p = await openApp();

eq("bundled texts on the shelf", await p.app(`Lib.items.map(x => x.id).sort()`), ["on-a-piece-of-chalk", "on-thinking-for-oneself", "walden-reading"]);
eq("sample text comes from the page", await p.app(`Lib.text("walden-reading").then(a => [a.title, a.blocks.length, a.origin])`), ["Reading", 12, "sample"]);
check("shelf entry has counts", await p.app(`(() => { const x = Lib.get("on-thinking-for-oneself"); return x.words > 5000 && x.minutes > 20 && x.script === "latin" && x.topic === "philosophy"; })()`));

// Keep a text, write on it, and see it all again after a reload.
const id = await p.app(`(async () => {
  const a = textToArticle("论读书\\n读书足以怡情，足以傅彩，足以长才。\\n其怡情也，最见于独处幽居之时。", { origin: "paste" });
  await Lib.add(a);
  await Marks.open(a.id);
  Marks.addHighlight({ id: "h1", articleId: a.id, anchor: { start: { b: "b1", o: 0 }, end: { b: "b1", o: 4 }, quote: "读书足以" }, color: "yellow", createdAt: 1 });
  Marks.addGloss({ id: "g1", articleId: a.id, action: "explain", anchor: { start: { b: "b1", o: 0 }, end: { b: "b1", o: 4 }, quote: "读书足以" }, turns: [{ role: "assistant", content: "", streaming: true }], createdAt: 2 });
  Marks.updateGloss("g1", g => ({ ...g, turns: [{ role: "assistant", content: "部分", streaming: true }] }));
  Marks.addGloss({ id: "g2", articleId: a.id, action: "ask", at: "b1", question: "?", turns: [{ role: "assistant", content: "", streaming: true }], createdAt: 3 });
  Marks.setBrief({ status: "ready", data: { gist: "g", claims: [], caveats: [], sections: [] }, at: 5 });
  Lib.setProgress(a.id, "b2", 0.5);
  Marks.flush(); Lib.flushProgress();
  await new Promise(r => setTimeout(r, 150));
  return a.id;
})()`);
eq("counts kept on the shelf entry", await p.app(`[Lib.get(${JSON.stringify(id)}).notes, Lib.get(${JSON.stringify(id)}).marks, Lib.get(${JSON.stringify(id)}).script]`), [2, 1, "cjk"]);

await p.reload();
await p.waitFor("document.documentElement.dataset.ready==='1'");
const after = await p.app(`(async () => { await Marks.open(${JSON.stringify(id)}); const a = await Lib.text(${JSON.stringify(id)}); return { title: a.title, blocks: a.blocks.length, shelf: Lib.items.length, hl: Marks.highlights.length, turns: Marks.glosses.map(g => g.turns[0]), brief: Marks.brief && Marks.brief.data.gist, pct: Lib.pct(${JSON.stringify(id)}) }; })()`);
eq("text survives reload", [after.title, after.blocks, after.shelf, after.hl, after.brief, after.pct], ["论读书", 2, 4, 1, "g", 0.5]);
eq("interrupted answer with text keeps it", after.turns[0], { role: "assistant", content: "部分", streaming: false, searching: false });
check("interrupted empty answer says so", after.turns[1].streaming === false && /中断/.test(after.turns[1].error || ""), after.turns[1]);

// Backup out, erase, backup in.
const roundTrip = await p.app(`(async () => {
  const backup = await exportAll();
  const text = JSON.stringify(backup);
  await eraseAll();
  const emptied = [Lib.items.length, (await DB.all("glosses")).length];
  const counts = await importAll(JSON.parse(text));
  await Marks.open(${JSON.stringify(id)});
  return { hasKeys: /apiKey|sk-/.test(text), emptied, counts, shelf: Lib.items.length, notes: Marks.glosses.length, kind: backup.kind };
})()`);
eq("erase leaves only bundled texts", roundTrip.emptied, [3, 0]);
eq("backup restores everything", [roundTrip.counts, roundTrip.shelf, roundTrip.notes, roundTrip.hasKeys], [{ texts: 4, highlights: 1, notes: 2 }, 4, 2, false]);
eq("a file that is not a backup is refused", await p.app(`importAll({ hello: 1 }).then(() => "accepted", e => e.message)`), "not-a-backup");

// Removing a text removes what was written on it; a removed sample stays removed.
const removed = await p.app(`(async () => {
  await Lib.remove(${JSON.stringify(id)});
  await Lib.remove("walden-reading");
  await Lib.load();
  return [Lib.items.map(x => x.id).sort(), (await DB.where("glosses", ${JSON.stringify(id)})).length, (await DB.where("highlights", ${JSON.stringify(id)})).length, await DB.get("texts", ${JSON.stringify(id)}) || null];
})()`);
eq("cascade delete", removed, [["on-a-piece-of-chalk", "on-thinking-for-oneself"], 0, 0, null]);
eq("samples can be restored", await p.app(`Lib.restoreSamples().then(() => Lib.items.length)`), 3);
eq("same text is recognised", await p.app(`(async () => { const a = textToArticle("Title\\n\\nA body paragraph to keep."); await Lib.add(a); const b = textToArticle("Title\\n\\nA body  paragraph to keep."); return Lib.findByFingerprint(b.fp)?.id === a.id; })()`), true);

check("no script errors", p.errors.length === 0, p.errors);
await p.close();
done("storage");
