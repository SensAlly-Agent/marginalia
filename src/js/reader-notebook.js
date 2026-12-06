// The notebook: everything marked and asked on this text, in reading order, as something to
// scan, copy or take away. Each entry leads back to its place in the text.

L({
  "nb.title": ["笔记本", "Notebook"],
  "nb.empty.title": ["还没有内容", "Nothing here yet"],
  "nb.empty.body": ["选中一句话提问，或者给它划线。每一次问答和划线都会按阅读顺序收在这里。", "Select a line and ask about it, or highlight it. Every question, answer and highlight lands here, in reading order."],
  "nb.summary": ["{notes} 条批注 · {marks} 处划线", "{notes} notes · {marks} highlights"],
  "nb.copy": ["复制为 Markdown", "Copy as Markdown"],
  "nb.download": ["下载 Markdown 文件", "Download as Markdown"],
  "nb.all": ["全部", "All"],
  "nb.notes": ["批注", "Notes"],
  "nb.marks": ["划线", "Highlights"],
  "nb.go": ["回到原文", "Go to the passage"],
  "nb.remove": ["删除", "Remove"],
  "nb.local": ["这些内容只保存在这台设备的浏览器里。可以在设置里导出备份。", "These live in this browser on this device only. A backup can be exported from settings."],
  "nb.more": ["还有 {n} 轮追问", "{n} more exchanges"],
});

let notebookOpen = null;

function openNotebook(R) {
  if (notebookOpen) return notebookOpen.close();
  let filter = "all";
  const sc = scope();
  const list = h("ol.nb-list");
  const summary = h("p.nb-summary.num");
  const tabsSlot = h("div.nb-tabs");
  const script = R.el.root.dataset.script === "cjk" ? "zh" : "en";

  const markdown = () => notesMarkdown(metaOf(R.article, Lib.get(R.id)), Marks.glosses, Marks.highlights, R.ix, { brief: Marks.brief });
  const copyBtn = iconButton("copy", "nb.copy", {
    onclick: async () => {
      if (await copyText(markdown())) toast(t("ui.copied"));
    },
  });
  const dlBtn = iconButton("download", "nb.download", { onclick: () => downloadNotes(R.article, Lib.get(R.id), R.ix, Marks.glosses, Marks.highlights, Marks.brief) });

  const goTo = (entry) => {
    drawer.close();
    const bid = entry.kind === "hl" ? entry.h.anchor.start.b : entry.g.anchor?.start.b ?? entry.g.at;
    if (bid) R.jumpToBlock(bid, { flash: entry.kind === "hl" });
    if (entry.kind === "gloss") setTimeout(() => R.setState({ active: entry.g.id }), 380);
  };

  function entryEl(entry, i) {
    const li = h("li.nb-entry", { style: { "--i": Math.min(i, 9) }, dataset: { kind: entry.kind } });
    const startB = entry.kind === "hl" ? entry.h.anchor.start.b : entry.g.anchor?.start.b ?? entry.g.at;
    const n = startB ? R.ix.numbers.get(startB) : undefined;
    const where = n !== undefined ? h("span.nb-where.num", `¶${n}`) : null;
    const go = () => goTo(entry);

    if (entry.kind === "hl") {
      const hl = entry.h;
      li.dataset.c = hl.color || "yellow";
      append(li, [
        h("div.nb-head", h("span.nb-kind", t("nb.marks")), where, h("span.nb-space"), iconButton("trash", "nb.remove", { size: 15, class: "nb-act", onclick: (e) => (e.stopPropagation(), Marks.removeHighlight(hl.id)) })),
        h("blockquote.nb-quote.serif", { lang: script }, hl.anchor.quote.replace(/\s*\n+\s*/g, " ")),
        hl.note ? h("p.nb-own.serif", hl.note) : null,
      ]);
    } else {
      const g = entry.g;
      const pairs = pairsOf(g).filter((p) => p.a?.content || p.a?.error);
      const shown = pairs.slice(0, 2);
      append(li, [
        h("div.nb-head", h("span.nb-kind.is-zhu", g.anchor ? t(`act.${g.action}`) : t("gloss.whole")), where, h("span.nb-space")),
        g.anchor ? h("blockquote.nb-quote.serif", { lang: script }, g.anchor.quote.replace(/\s*\n+\s*/g, " ")) : null,
        ...shown.map((p) => {
          const body = h("div.nb-a.answer.serif");
          if (p.a?.content) renderAnswer(body, p.a.content, { sources: p.a.sources || [], ctx: null });
          else body.appendChild(h("p.nb-error", errorText(p.a.error)));
          return h("div.nb-pair", h("p.nb-q", p.q), body);
        }),
        pairs.length > shown.length ? h("p.nb-more", t("nb.more", { n: pairs.length - shown.length })) : null,
      ]);
    }
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.dataset.tip = t("nb.go");
    li.dataset.tipSide = "left";
    li.addEventListener("click", (e) => !e.target.closest("button, a") && go());
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target === li) go();
    });
    return li;
  }

  function fill() {
    const entries = notesInOrder(Marks.glosses, Marks.highlights, R.ix);
    const notes = Marks.glosses.length;
    const marks = Marks.highlights.length;
    summary.textContent = notes + marks ? t("nb.summary", { notes, marks }) : "";
    copyBtn.disabled = dlBtn.disabled = !entries.length;
    const both = notes > 0 && marks > 0;
    if (!both) filter = "all";
    replace(
      tabsSlot,
      both
        ? segmented(
            [
              { value: "all", label: `${t("nb.all")} ${entries.length}` },
              { value: "gloss", label: `${t("nb.notes")} ${notes}` },
              { value: "hl", label: `${t("nb.marks")} ${marks}` },
            ],
            filter,
            (v) => {
              filter = v;
              fill();
            }
          )
        : null
    );
    const shown = entries.filter((e) => filter === "all" || e.kind === filter);
    if (!entries.length) replace(list, h("li.nb-empty", brandMark(40), tx("p.nb-empty-title.serif", "nb.empty.title"), tx("p", "nb.empty.body")));
    else replace(list, shown.map(entryEl), h("li.nb-local", t("nb.local")));
  }

  const drawer = openDrawer({
    label: t("nb.title"),
    className: "nb",
    content: [h("header.nb-top", h("div.nb-titles", tx("h2.nb-title.serif", "nb.title"), summary), copyBtn, dlBtn, h("span.nb-sep"), iconButton("close", "ui.close", { onclick: () => drawer.close() })), tabsSlot, h("div.nb-scroll", list)],
    onClose: () => {
      sc.dispose();
      notebookOpen = null;
    },
  });
  notebookOpen = drawer;
  sc.on("glosses", fill);
  sc.on("highlights", fill);
  sc.on("gloss", debounce(fill, 300));
  sc.on("lang", fill);
  fill();
  return drawer;
}
