// Bringing a text in: paste it, or drop a file. Rich text copied from a web page keeps its
// headings, lists, quotations and links (it is turned into Markdown, which is what the box
// shows, so what is imported is what was seen). Nothing is fetched from the network.

L({
  "imp.title": ["新文章", "New text"],
  "imp.lead": ["粘贴文字，或把文件拖进来。从网页复制的内容会保留标题、列表和链接。", "Paste text, or drop a file. Text copied from a web page keeps its headings, lists and links."],
  "imp.ph": ["在这里粘贴…\n\n第一行如果很短，会被当作标题。", "Paste here…\n\nA short first line becomes the title."],
  "imp.read": ["开始读", "Read this"],
  "imp.file": ["选择文件", "Choose a file"],
  "imp.kinds": [".txt · .md · .html", ".txt · .md · .html"],
  "imp.count": ["{title}{paras} 段 · 约 {min}", "{title}{paras} paragraphs · about {min}"],
  "imp.count.title": ["《{t}》· ", "“{t}” · "],
  "imp.short": ["再多一点内容才能开始读。", "A little more text is needed to start reading."],
  "imp.empty": ["这里面没有读得出来的文字。", "Nothing in that could be read as text."],
  "imp.kind": ["暂时只能读 .txt、.md 和 .html 文件。", "Only .txt, .md and .html files can be read for now."],
  "imp.big": ["这个文件太大了（超过 8 MB）。", "That file is too large (over 8 MB)."],
  "imp.dup": ["这篇已经在书架上了", "This text is already on the shelf"],
  "imp.drop": ["松开，放到书架上", "Drop to put it on the shelf"],
  "imp.drop.hint": ["文本、Markdown、保存的网页，或眉批的备份文件", "Text, Markdown, a saved web page, or a Marginalia backup"],
  "imp.backup.title": ["从这份备份恢复？", "Restore from this backup?"],
  "imp.backup.body": ["备份里有 {texts} 篇文章。相同的条目会被备份里的版本替换，其余内容保持不变。", "The backup holds {texts} texts. Entries that already exist are replaced by the backup's copy; everything else stays."],
  "imp.backup.ok": ["恢复", "Restore"],
  "imp.backup.done": ["已恢复 {texts} 篇文章、{notes} 条批注、{highlights} 处划线", "Restored {texts} texts, {notes} notes, {highlights} highlights"],
  "imp.backup.bad": ["这不是眉批的备份文件。", "That is not a Marginalia backup."],
  "imp.full": ["浏览器的存储空间不够了，删掉一些文章后再试。", "The browser has no room left to keep this. Take a text or two off the shelf, then try again."],
});

const IMPORT_MAX_BYTES = 8 * 1024 * 1024;

/** Enough to be worth reading: a few sentences in either script. */
function longEnough(stats) {
  return stats.cjk + stats.words * 2 >= 40;
}

/** Keeps a parsed text and opens it. A text already on the shelf is opened instead of kept twice. */
async function keepAndOpen(article, { open = true } = {}) {
  if (!article.blocks.length) {
    toast(t("imp.empty"));
    return null;
  }
  const known = Lib.findByFingerprint(article.fp);
  if (known) {
    toast(t("imp.dup"));
    if (open) navigate({ name: "read", id: known.id });
    return known;
  }
  let item;
  try {
    item = await Lib.add(article);
  } catch (e) {
    console.error(e);
    toast(t("imp.full"));
    return null;
  }
  // Filed under a topic in the background; the reader never waits for it.
  Shelver.file(item.id);
  if (open) navigate({ name: "read", id: item.id });
  return item;
}

async function importText(text, extra = {}) {
  const article = textToArticle(text, { origin: "paste", ...extra });
  return keepAndOpen(article);
}

/** Reads dropped or chosen files. A backup is offered for restoring; anything else becomes a text. */
async function importFiles(files) {
  const list = [...files];
  let last = null;
  for (const file of list) {
    const name = file.name || "";
    const lower = name.toLowerCase();
    if (file.size > IMPORT_MAX_BYTES) {
      toast(t("imp.big"));
      continue;
    }
    if (lower.endsWith(".json")) {
      await restoreBackupFile(file);
      continue;
    }
    const isHtml = /\.(html?|xhtml)$/.test(lower) || file.type === "text/html";
    const isText = /\.(txt|text|md|markdown)$/.test(lower) || file.type.startsWith("text/");
    if (!isHtml && !isText) {
      toast(t("imp.kind"));
      continue;
    }
    let raw;
    try {
      raw = await file.text();
    } catch {
      toast(t("imp.empty"));
      continue;
    }
    const base = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
    let article;
    if (isHtml) {
      const page = htmlToMarkdown(raw, { whole: true });
      article = textToArticle(page.markdown, { origin: "file", title: page.title || undefined, author: page.author || undefined, source: page.site || name, sourceUrl: page.url || undefined });
    } else article = textToArticle(raw, { origin: "file", source: name });
    if (!article.title) article.title = base;
    // Several files at once are all kept; the last one is opened.
    last = await keepAndOpen(article, { open: list.indexOf(file) === list.length - 1 });
  }
  return last;
}

async function restoreBackupFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    data = null;
  }
  if (!data || data.kind !== BACKUP_KIND || !Array.isArray(data.shelf)) return toast(t("imp.backup.bad"));
  const ok = await confirmDialog({ title: t("imp.backup.title"), body: t("imp.backup.body", { texts: data.shelf.length }), confirm: t("imp.backup.ok") });
  if (!ok) return;
  try {
    const counts = await importAll(data);
    toast(t("imp.backup.done", counts), { duration: 5000 });
  } catch (e) {
    console.error(e);
    toast(t("imp.backup.bad"));
  }
}

/** The sheet for pasting a text. `text` prefills it (a paste made anywhere on the shelf). */
function openImport({ text = "" } = {}) {
  const area = txAttr(h("textarea.imp-area.serif", { spellcheck: false, autofocus: true }), { placeholder: "imp.ph", "aria-label": "imp.title" });
  area.value = text;
  const count = h("span.imp-count.num");
  const read = button("imp.read", { variant: "primary", icon: "chev-right", class: "imp-read" });
  const picker = h("input", { type: "file", accept: ".txt,.text,.md,.markdown,.html,.htm,.json,text/plain,text/markdown,text/html", multiple: true, hidden: true });
  const choose = button("imp.file", { variant: "quiet", size: "sm", icon: "file", onclick: () => picker.click() });

  let parsed = null;
  const measure = debounce(() => {
    const value = area.value;
    if (!value.trim()) {
      parsed = null;
      count.textContent = "";
      read.disabled = true;
      return;
    }
    parsed = parseText(value);
    const ok = longEnough(parsed.stats);
    read.disabled = !ok;
    count.textContent = ok ? t("imp.count", { title: parsed.title ? t("imp.count.title", { t: parsed.title.length > 26 ? `${parsed.title.slice(0, 26)}…` : parsed.title }) : "", paras: parsed.blocks.filter(isNumbered).length, min: readingTime(parsed.stats.minutes) }) : t("imp.short");
    count.classList.toggle("is-short", !ok);
  }, 140);

  const go = async () => {
    if (read.disabled) return;
    const value = area.value;
    sheet.close();
    await importText(value);
  };
  read.addEventListener("click", go);
  area.addEventListener("input", measure);
  area.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      go();
    }
  });
  // Rich text from a web page is pasted as Markdown, structure kept.
  area.addEventListener("paste", (e) => {
    const html = e.clipboardData?.getData("text/html");
    const plain = e.clipboardData?.getData("text/plain") || "";
    if (!html) return;
    const md = clipboardToText(html, plain);
    if (md === plain) return;
    e.preventDefault();
    area.setRangeText(md, area.selectionStart, area.selectionEnd, "end");
    measure.flush();
  });
  picker.addEventListener("change", async () => {
    if (!picker.files?.length) return;
    sheet.close();
    await importFiles(picker.files);
  });

  const body = h("div.imp-body", area);
  // A file dropped on the sheet is read straight away.
  let depth = 0;
  body.addEventListener("dragenter", (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    depth++;
    body.classList.add("is-drop");
  });
  body.addEventListener("dragover", (e) => [...(e.dataTransfer?.types || [])].includes("Files") && e.preventDefault());
  body.addEventListener("dragleave", () => {
    depth = Math.max(0, depth - 1);
    if (!depth) body.classList.remove("is-drop");
  });
  body.addEventListener("drop", async (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    e.stopPropagation();
    sheet.close();
    await importFiles(e.dataTransfer.files);
  });

  const sheet = openSheet({
    className: "sheet-wide imp",
    label: t("imp.title"),
    content: [sheetHead("imp.title", () => sheet.close(), "imp.lead"), body, h("footer.sheet-foot", h("div.imp-left", choose, tx("span.imp-kinds", "imp.kinds"), picker), h("div.imp-right", count, read))],
  });
  measure.flush();
  if (text) setTimeout(() => read.focus(), 60);
  return sheet;
}

/**
 * Paste and drop anywhere on a page (the shelf). A paste of some length opens the sheet with it,
 * to be looked at before it is kept; a dropped file is read at once.
 */
function installImportAnywhere(sc) {
  const inField = (target) => !!target?.closest?.("input, textarea, [contenteditable]");
  sc.on(document, "paste", (e) => {
    if (inField(e.target) || document.documentElement.classList.contains("has-overlay")) return;
    const html = e.clipboardData?.getData("text/html");
    const plain = e.clipboardData?.getData("text/plain") || "";
    const text = clipboardToText(html, plain);
    const c = countText(text);
    if (c.cjk + c.words * 2 < 40) return;
    e.preventDefault();
    openImport({ text });
  });

  let overlay = null;
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const show = () => {
    if (overlay) return;
    overlay = h("div.dropzone", h("div.dropzone-card", icon("inbox", 34), tx("p.dropzone-title.serif", "imp.drop"), tx("p.dropzone-hint", "imp.drop.hint")));
    document.getElementById("layers").appendChild(overlay);
  };
  const hide = () => {
    depth = 0;
    overlay?.remove();
    overlay = null;
  };
  sc.on(window, "dragenter", (e) => {
    if (!hasFiles(e) || document.documentElement.classList.contains("has-overlay")) return;
    e.preventDefault();
    depth++;
    show();
  });
  sc.on(window, "dragover", (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  sc.on(window, "dragleave", () => {
    depth = Math.max(0, depth - 1);
    if (!depth) hide();
  });
  sc.on(window, "drop", async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const had = !!overlay;
    hide();
    if (had && e.dataTransfer.files.length) await importFiles(e.dataTransfer.files);
  });
  sc.add(hide);
}
