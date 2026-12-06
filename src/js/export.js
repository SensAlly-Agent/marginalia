// A reader's notes, written out as a Markdown document. For one text: its highlights (with
// whatever the reader wrote beside them) and its notes (each with its questions and answers),
// set down in the order the text itself gives them. Kept plain on purpose, so the result pastes
// cleanly into a message and opens as a file in any notes app.

L({
  "md.from": ["来自眉批的笔记，{date}", "Notes from Marginalia, {date}"],
  "md.whole": ["关于全文", "About the whole text"],
  "md.question": ["提问", "Question"],
  "md.brief": ["简报", "Brief"],
  "md.claims": ["核心论点", "Key claims"],
  "md.caveats": ["需要留意", "Keep in mind"],
});

/* ── what goes into the document ── */

/**
 * A note as a list of exchanges: [{ q, a }]. The opening question is the action that made the
 * note, or the reader's own words; every later question is a follow-up, and the reply that
 * comes after it is its answer.
 */
function pairsOf(g) {
  const [reply, ...later] = g.turns;
  const exchanges = [{ q: g.action === "ask" ? g.question || t("md.whole") : t(`act.${g.action}.q`), a: reply }];
  for (const turn of later) {
    if (turn.role === "user") exchanges.push({ q: turn.content });
    else exchanges[exchanges.length - 1].a = turn;
  }
  return exchanges;
}

/**
 * The notes and highlights of one text as a single list, sorted the way a reader comes to them:
 * by where in the text each begins, and for two that begin at the same spot, whichever was made
 * first. Entries are { kind: "gloss", g, id } and { kind: "hl", h, id }.
 */
function notesInOrder(glosses, highlights, ix) {
  const listed = [];
  const list = (entry, place, madeAt) => {
    // Without the text to go by (or for a place it no longer has), only the time made decides.
    const found = ix && place && ix.order.has(place.b);
    listed.push({ entry, block: found ? ix.order.get(place.b) : -1, chars: found ? place.o : 0, madeAt: madeAt || 0 });
  };
  for (const g of glosses) list({ kind: "gloss", g, id: g.id }, g.anchor ? g.anchor.start : { b: g.at, o: 0 }, g.createdAt);
  for (const hl of highlights) list({ kind: "hl", h: hl, id: hl.id }, hl.anchor.start, hl.createdAt);
  listed.sort((x, y) => x.block - y.block || x.chars - y.chars || x.madeAt - y.madeAt);
  return listed.map((x) => x.entry);
}

/* ── writing it out ── */

const mdDate = (ts = Date.now()) => new Date(ts).toLocaleDateString(LANG === "zh" ? "zh-CN" : "en-GB", { year: "numeric", month: LANG === "zh" ? "long" : "short", day: "numeric" });

/** The block of properties some notes apps read from the top of a file. */
function mdFrontMatter(meta) {
  const rows = ["title", "author", "published", "source"].filter((key) => key === "title" || meta[key]).map((key) => `${key}: ${JSON.stringify(String(meta[key] ?? ""))}`);
  if (meta.url) rows.push(`url: ${meta.url}`);
  return ["---", ...rows, "tags: [marginalia]", "---"].join("\n");
}

/** A passage set as a quotation, one ">" to a line; `from` (a paragraph number) goes on a last line of its own. */
function mdQuote(passage, from) {
  const rows = passage.split(/\n+/).map((row) => `> ${row}`);
  if (from) rows.push(`> (¶${from})`);
  return rows.join("\n");
}

/** The web pages an answer cites, as link definitions: a "[2]" left in the answer then still goes somewhere. */
const mdSources = (sources) => sources.map((src) => `[${src.n}]: ${src.url} "${String(src.title || src.site).replace(/"/g, "'")}"`).join("\n");

/**
 * meta: { title, author, published, source, url }   opts: { frontmatter, brief, level }
 * `level` is how deep the title's heading is, so that several texts can go into one file.
 */
function notesMarkdown(meta, glosses, highlights, ix, opts = {}) {
  const level = opts.level || 1;
  const heading = (deeper, words) => `${"#".repeat(level + deeper)} ${words}`;
  const paragraphOf = (blockId) => (ix && blockId ? ix.numbers.get(blockId) : undefined);
  const withPlace = (words, n) => (n ? `${words} (¶${n})` : words);
  // The document as a list of its paragraphs; a blank line goes between each two at the end.
  const doc = [];

  if (opts.frontmatter) doc.push(mdFrontMatter(meta));
  const byline = [meta.author, meta.published].filter(Boolean).join(LANG === "zh" ? "，" : ", ");
  doc.push([heading(0, meta.title || t("text.untitled")), byline, opts.frontmatter ? "" : meta.url].filter(Boolean).join("\n"));
  doc.push(`*${t("md.from", { date: mdDate() })}*`);

  const brief = opts.brief?.status === "ready" ? opts.brief.data : null;
  if (brief?.gist) {
    doc.push(heading(1, t("md.brief")), brief.gist);
    if (brief.claims?.length) doc.push(`**${t("md.claims")}**`, brief.claims.map((claim, i) => `${i + 1}. ${withPlace(claim.text, claim.cite)}`).join("\n"));
    if (brief.caveats?.length) doc.push(`**${t("md.caveats")}**`, brief.caveats.map((caveat) => `- ${withPlace(caveat.text, caveat.cite)}`).join("\n"));
  }

  for (const entry of notesInOrder(glosses, highlights, ix)) {
    if (entry.kind === "hl") {
      const hl = entry.h;
      doc.push(mdQuote(hl.anchor.quote, paragraphOf(hl.anchor.start.b)));
      if (hl.note?.trim()) doc.push(hl.note.trim());
      continue;
    }
    const g = entry.g;
    // A note whose answer never arrived has nothing to say.
    if (!g.turns.some((turn) => turn.content)) continue;
    doc.push(heading(1, withPlace(g.anchor ? t(`act.${g.action}`) : t("md.question"), paragraphOf(g.anchor ? g.anchor.start.b : g.at))));
    if (g.anchor) doc.push(mdQuote(g.anchor.quote));
    for (const { q, a } of pairsOf(g)) {
      doc.push(`**${q}**`);
      if (!a?.content) continue;
      doc.push(unmark(a.content).trim());
      if (a.sources?.length) doc.push(mdSources(a.sources));
    }
  }
  return `${doc.join("\n\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

/* ── as files ── */

/** What is known about a text, from the text itself or, failing that, from its entry on the shelf. */
const metaOf = (article, item) => ({
  title: article?.title || item?.title || "",
  author: article?.author || item?.author,
  published: article?.published || (item?.year ? String(item.year) : undefined),
  source: article?.source || item?.source,
  url: safeUrl(article?.sourceUrl || item?.sourceUrl || "") || undefined,
});

const todayStamp = () => new Date().toISOString().slice(0, 10);

/** Saves the notes of the text being read as one Markdown file. */
function downloadNotes(article, item, ix, glosses, highlights, brief) {
  const text = notesMarkdown(metaOf(article, item), glosses, highlights, ix, { frontmatter: true, brief });
  downloadFile(`${fileSafe(article.title || item?.title || "notes")}.md`, text, "text/markdown;charset=utf-8");
}

/**
 * Saves the notes of every text into one Markdown file, texts in shelf order with a rule
 * between them. Texts with nothing written on them are left out. Returns how many went in.
 */
async function exportAllNotes() {
  Marks.flush();
  const [glosses, highlights, briefs] = await Promise.all([DB.all("glosses"), DB.all("highlights"), DB.all("briefs")]);
  const ofText = (rows, id) => rows.filter((row) => row.articleId === id);
  const sections = [];
  for (const item of Lib.items) {
    const notes = ofText(glosses, item.id);
    const marks = ofText(highlights, item.id);
    if (!marks.length && !notes.some((g) => g.turns.some((turn) => turn.content))) continue;
    const article = await Lib.text(item.id);
    const brief = briefs.find((row) => row.articleId === item.id);
    sections.push(notesMarkdown(metaOf(article, item), notes, marks, article ? indexArticle(article) : null, { brief }).trim());
  }
  if (sections.length) downloadFile(`${APP.name}-notes-${todayStamp()}.md`, `${sections.join("\n\n---\n\n")}\n`, "text/markdown;charset=utf-8");
  return sections.length;
}

/** Saves everything the reader has made here as one backup file, and returns what went into it. */
async function downloadBackup() {
  const data = await exportAll();
  downloadFile(`${APP.name}-backup-${todayStamp()}.json`, JSON.stringify(data), "application/json");
  return data;
}
