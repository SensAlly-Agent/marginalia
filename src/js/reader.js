// The reading page: one text, with room beside it. This file lays the page out and connects
// its parts (the lens, the layer of marks, the margin, the brief, the notebook); each part
// lives in its own file and talks to the others only through the object R built here.

L({
  "reader.back": ["书架", "Shelf"],
  "reader.brief": ["全文简报", "Brief of the whole text"],
  "reader.notebook": ["笔记本", "Notebook"],
  "reader.margin": ["页边批注", "Notes in the margin"],
  "reader.type": ["字号与主题", "Type size and theme"],
  "reader.settings": ["设置", "Settings"],
  "reader.web.on": ["回答时可以联网搜索（点击关闭）", "Answers may search the web (click to turn off)"],
  "reader.web.off": ["回答时不联网（点击开启）", "Answers stay offline (click to turn on)"],
  "reader.web.none": ["当前模型服务不支持联网搜索", "This service cannot search the web"],
  "reader.sample": ["示例", "Sample"],
  "reader.source": ["原文出处", "Source"],
  "reader.missing.title": ["这篇文章不在书架上了", "This text is no longer on the shelf"],
  "reader.missing.body": ["它可能已被删除，或者这个链接来自另一台设备。", "It may have been removed, or the link came from another device."],
  "reader.resume": ["已回到上次读到的地方", "Back where you left off"],
  "reader.resume.top": ["从头读", "Start over"],
  "reader.end": ["读完了", "The end"],
  "reader.end.stats": ["{notes} 条批注 · {marks} 处划线", "{notes} notes · {marks} highlights"],
  "reader.para.ask": ["选中第 {n} 段", "Select paragraph {n}"],
  "dock.ph": ["就全文提问…", "Ask about the whole text…"],
  "dock.send": ["提问", "Ask"],
  "type.size": ["字号", "Size"],
  "type.smaller": ["小一号", "Smaller"],
  "type.larger": ["大一号", "Larger"],
  "theme.auto": ["跟随系统", "Auto"],
  "theme.light": ["纸", "Paper"],
  "theme.dark": ["墨", "Ink"],
  "keys.title": ["快捷键", "Keyboard"],
  "keys.type": ["选中文字后直接打字", "With text selected, just type"],
  "keys.type.d": ["就这段话提问", "Ask about the selection"],
  "keys.slash": ["就全文提问", "Ask about the whole text"],
  "keys.brief": ["全文简报", "Brief"],
  "keys.notebook": ["笔记本", "Notebook"],
  "keys.prev": ["上一条 / 下一条批注", "Previous / next note"],
  "keys.esc": ["收起当前批注或面板", "Close the open note or panel"],
  "keys.help": ["显示这张表", "Show this list"],
});

const WIDE_MARGIN = "(min-width: 1080px)";

async function openReader(root, id) {
  const item = Lib.get(id);
  const article = item ? await Lib.text(id) : null;
  if (!item || !article) return missingText(root);
  await Marks.open(id);
  // What was translated on an earlier visit is read now, so it is on the page before the reader's
  // place in the text is worked out.
  const trCached = SETTINGS.translate ? await Translations.open(id, answerLanguage()) : null;

  const sc = scope();
  const ix = indexArticle(article);
  const script = item.script || article.script || articleStats(article.blocks).script;
  const textEls = new Map();
  const blockEls = new Map();
  let disposed = false;

  /* ── the page ── */

  const body = h("div.rbody", { lang: script === "cjk" ? "zh" : "en" });
  const layer = h("div.marks", { "aria-hidden": "true" });
  body.appendChild(layer);

  const runNode = (run) => {
    let node = document.createTextNode(run.text);
    const wrap = (tag, props) => {
      const el = h(tag, props);
      el.appendChild(node);
      node = el;
    };
    if (run.code) wrap("code");
    if (run.strong) wrap("strong");
    if (run.em) wrap("em");
    if (run.href && safeUrl(run.href)) wrap("a", { href: safeUrl(run.href), target: "_blank", rel: "noopener noreferrer" });
    return node;
  };

  let firstProse = true;
  let prevOrdered = false;
  for (const b of article.blocks) {
    const n = ix.numbers.get(b.id);
    const tag = b.type === "h2" ? "h2" : b.type === "h3" ? "h3" : b.type === "figure" ? "figure" : "div";
    const el = h(`${tag}.blk`, { dataset: { block: b.id, type: b.type } });
    if (n !== undefined) {
      el.dataset.n = String(n);
      const num = h("button.pnum.num", { type: "button", tabIndex: -1 }, String(n));
      num.dataset.tip = t("reader.para.ask", { n });
      num.dataset.tipSide = "left";
      num.addEventListener("click", (e) => {
        e.stopPropagation();
        const a = anchoring.ofBlock(b.id);
        if (a) lens.openOn(a);
      });
      el.appendChild(num);
    }
    if (b.type === "li") {
      if (b.ordered) {
        el.dataset.ordered = "";
        if (!prevOrdered) el.dataset.listStart = "";
      }
      prevOrdered = !!b.ordered;
    } else prevOrdered = false;

    if (b.type === "figure" && b.src) {
      const img = h("img.fig-img", { src: b.src, alt: b.alt || "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", draggable: false });
      img.addEventListener("load", () => {
        if (img.naturalWidth < 48) return el.remove();
        img.classList.add("is-loaded");
        remeasure();
      });
      // A picture that will not load folds away rather than leaving a hole.
      img.addEventListener("error", () => {
        el.remove();
        remeasure();
      });
      el.appendChild(img);
      if (b.runs.length) {
        const cap = h("figcaption.blk-text");
        for (const r of b.runs) cap.appendChild(runNode(r));
        el.appendChild(cap);
        textEls.set(b.id, cap);
      }
    } else if (b.type === "table" && b.rows) {
      const rows = b.head ? b.rows.slice(1) : b.rows;
      el.appendChild(
        h(
          "div.tbl",
          { tabIndex: 0, role: "region" },
          h("table", b.head ? h("thead", h("tr", b.rows[0].map((c) => h("th", { scope: "col" }, c)))) : null, h("tbody", rows.map((r) => h("tr", r.map((c) => h("td", c))))))
        )
      );
    } else {
      const text = h(b.type === "pre" ? "pre.blk-text" : "span.blk-text");
      for (const r of b.runs) text.appendChild(b.type === "pre" ? document.createTextNode(r.text) : runNode(r));
      el.appendChild(text);
      textEls.set(b.id, text);
      if (firstProse && b.type === "p") {
        firstProse = false;
        // A raised initial opens a Latin text of some length, as in a printed essay.
        if (script === "latin" && blockText(b).length > 240 && /^[A-Za-z]/.test(blockText(b))) el.dataset.lead = "";
      }
    }
    blockEls.set(b.id, el);
    body.appendChild(el);
  }

  const anchoring = createAnchoring(body, ix, textEls);
  const marks = createMarksLayer(layer, anchoring);

  // Header.
  const kicker = h("div.rkicker");
  const fillKicker = () => {
    const cur = Lib.get(id) || item;
    const bits = [];
    if (cur.topic && cur.topic !== "unsorted") bits.push(h("span.rkicker-topic", topicName(cur.topic)));
    const author = displayAuthor(cur);
    if (author) bits.push(h("span", author));
    if (cur.year) bits.push(h("span.num", String(cur.year)));
    bits.push(h("span.num", readingTime(cur.minutes || 1)));
    if (cur.origin === "sample") bits.push(h("span.rkicker-sample", t("reader.sample")));
    replace(kicker, bits.flatMap((b, i) => (i ? [h("i.dot"), b] : [b])));
  };
  fillKicker();
  const titleText = article.title || item.title || t("text.untitled");
  const title = h("h1.rtitle.serif", { dataset: { step: String(titleStep(titleText, countText(titleText).cjk > titleText.length / 3 ? "cjk" : "latin")) } }, titleText);
  title.style.viewTransitionName = "mg-title";
  const subtitle = h("p.rsubtitle.serif");
  const dek = h("p.rdek.serif");
  const fillHead = () => {
    const cur = Lib.get(id) || item;
    subtitle.textContent = LANG === "zh" && cur.titleZh ? cur.titleZh : "";
    subtitle.hidden = !subtitle.textContent;
    dek.textContent = pickLang(cur.dek);
    dek.hidden = !dek.textContent;
  };
  fillHead();
  const sourceUrl = safeUrl(article.sourceUrl || item.sourceUrl || "");
  const source = sourceUrl ? h("a.rsource", { href: sourceUrl, target: "_blank", rel: "noopener noreferrer" }, tx("span", "reader.source"), h("span.rsource-site", item.source || siteOf(sourceUrl)), icon("arrow-ur", 13)) : item.source ? h("p.rsource", h("span.rsource-site", item.source)) : null;
  const briefSlot = h("div.rbrief-slot");
  const head = h("header.rhead", kicker, title, subtitle, dek, source, briefSlot);

  const endStats = h("p.rend-stats.num");
  const end = h("footer.rend", brandMark(26), tx("p.rend-title.serif", "reader.end"), endStats);

  // Whole-text question box, resting at the foot of the text column.
  const dockInput = txAttr(h("input.dock-input", { type: "text", maxLength: 2000, autocomplete: "off" }), { placeholder: "dock.ph", "aria-label": "dock.ph" });
  const dockSuggest = h("div.dock-suggest");
  const dock = h("form.dock", dockSuggest, h("div.dock-field", icon("spark", 17, { class: "dock-spark" }), dockInput, h("kbd.dock-kbd", "/"), iconButton("send", "dock.send", { size: 16, class: "dock-send", type: "submit" })));
  const fillSuggest = () => {
    const own = sampleById(id)?.questions?.[LANG];
    const list = own?.length ? own : [t("ask.whole.1"), t("ask.whole.2"), t("ask.whole.3")];
    replace(
      dockSuggest,
      list.map((q, i) => h("button.dock-chip", { type: "button", style: { "--i": i }, onclick: () => askWhole(q) }, q))
    );
  };
  fillSuggest();

  const text = h("article.rtext", head, body, end, dock);
  const margin = h("aside.rmargin");
  const leader = document.createElementNS(SVG_NS, "svg");
  leader.setAttribute("class", "leader");
  leader.setAttribute("aria-hidden", "true");
  const rail = h("nav.rail");
  const marginClose = iconButton("close", "ui.close", { class: "rmargin-close", onclick: () => setState({ active: null, drawer: false }) });
  const marginWrap = h("div.rmargin-wrap", h("div.rmargin-panel", h("div.rmargin-head", tx("span.caps", "reader.margin"), marginClose), margin));
  const grid = h("div.rgrid", rail, text, leader, marginWrap);

  // Top bar.
  const barTitle = h("div.rbar-title.serif", titleText);
  const briefBtn = iconButton("brief", "reader.brief", { kbd: "B", onclick: () => brief?.toggle() });
  const noteBtn = iconButton("notebook", "reader.notebook", { kbd: "N", onclick: () => typeof openNotebook === "function" && openNotebook(R) });
  const noteBadge = h("span.badge");
  noteBtn.appendChild(noteBadge);
  const marginBtn = iconButton("margin", "reader.margin", { class: "rbar-margin", onclick: () => setState({ drawer: !R.state.drawer }) });
  const trBtn = iconButton("translate", "tr.off.zh", { kbd: "T", class: "rbar-tr", onclick: () => trView?.toggle() });
  const webBtn = iconButton("globe", "reader.web.on", {});
  const typeBtn = iconButton("type", "reader.type", {});
  const setBtn = iconButton("sliders", "reader.settings", { onclick: () => openSettings() });
  const progress = h("i");
  const bar = h(
    "div.rbar",
    h("button.rbar-back", { type: "button", onclick: () => navigate({ name: "home" }) }, icon("back", 18), tx("span", "reader.back")),
    barTitle,
    h("div.rbar-actions", briefBtn, noteBtn, marginBtn, trBtn, webBtn, typeBtn, setBtn),
    h("div.rbar-progress", progress)
  );
  const fillWeb = () => {
    const can = searchAvailable();
    const on = can && SETTINGS.search;
    webBtn.classList.toggle("is-on", on);
    webBtn.classList.toggle("is-off", !can);
    const key = !can ? "reader.web.none" : on ? "reader.web.on" : "reader.web.off";
    txAttr(webBtn, { "data-tip": key, "aria-label": key });
    webBtn.setAttribute("aria-pressed", String(on));
  };
  fillWeb();
  webBtn.addEventListener("click", () => {
    if (!searchAvailable()) return openSettings("service");
    setSettings({ search: !SETTINGS.search });
  });
  typeBtn.addEventListener("click", () => openTypePopover(typeBtn));

  const page = h("div.reader", { dataset: { script } }, bar, grid);
  root.appendChild(page);

  /* ── shared state ── */

  const mq = matchMedia(WIDE_MARGIN);
  const fresh = new Set();
  let pending = null;

  const R = {
    id,
    article,
    ix,
    anchoring,
    marks,
    el: { root: page, body, layer, margin, leader, text, rail, bar, briefSlot },
    state: { active: null, hover: null, activeHighlight: null, drawer: false },
    wide: () => mq.matches,
    blockEl: (bid) => blockEls.get(bid) || null,
    runNode,
    hasParagraph: (n) => ix.byNumber.has(n),
    orderOf(noteId) {
      const g = Marks.gloss(noteId);
      const hl = g ? null : Marks.highlights.find((x) => x.id === noteId);
      const p = g ? (g.anchor ? g.anchor.start : { b: g.at, o: 0 }) : hl?.anchor.start;
      return p ? (ix.order.get(p.b) ?? 0) * 1e6 + p.o : 0;
    },
    createdOf: (noteId) => Marks.gloss(noteId)?.createdAt ?? Marks.highlights.find((x) => x.id === noteId)?.createdAt ?? 0,
    setState,
    setPending(anchor) {
      pending = anchor;
      syncMarks();
    },
    ask,
    addHighlight({ anchor, color, note }) {
      const hl = { id: uid("h"), articleId: id, anchor, color: isMarker(color) ? color : SETTINGS.marker, createdAt: Date.now(), ...(note ? { note } : {}) };
      fresh.add(hl.id);
      Marks.addHighlight(hl);
      return hl;
    },
    openHighlight: (hl, opts) => lens.openHighlight(hl, opts),
    jumpToBlock,
    jumpTo: (n) => ix.byNumber.has(n) && jumpToBlock(ix.byNumber.get(n)),
    peek,
    remeasure: () => remeasure(),
    outline: () => outline,
  };

  const lens = createLens(R);
  const marginView = createMargin(R);
  R.lens = lens;
  R.margin = marginView;
  const brief = typeof createBrief === "function" ? createBrief(R) : null;
  R.brief = brief;
  const trView = typeof createTranslate === "function" ? createTranslate(R, trBtn) : null;
  R.translate = trView;

  function setState(patch) {
    const before = R.state;
    R.state = { ...before, ...patch };
    const s = R.state;
    // In a narrow window the notes live in a drawer: opening a note opens it, closing it closes the note.
    if (!R.wide() && "active" in patch && patch.active) s.drawer = true;
    if ("drawer" in patch && !patch.drawer) s.active = null;
    page.dataset.drawer = s.drawer && !R.wide() ? "1" : "0";
    marks.setState({ active: s.active, hover: s.hover, activeHighlight: s.activeHighlight });
    const changedNote = before.active !== s.active || before.activeHighlight !== s.activeHighlight;
    if (changedNote || before.hover !== s.hover) {
      for (const nid of new Set([before.active, s.active, before.hover, s.hover, before.activeHighlight, s.activeHighlight])) if (nid) marginView.updateOne(nid);
      marginView.layout();
    }
    if (before.active !== s.active && s.active) requestAnimationFrame(() => !disposed && marginView.reveal(s.active));
  }

  function syncMarks() {
    const list = [];
    for (const hl of Marks.highlights) list.push({ id: hl.id, kind: "hl", anchor: hl.anchor, color: hl.color || "yellow" });
    for (const g of Marks.glosses) if (g.anchor) list.push({ id: g.id, kind: "gloss", anchor: g.anchor });
    if (pending) list.push({ id: "__pending", kind: "pending", anchor: pending });
    marks.sync(list, fresh);
    marks.setState({ active: R.state.active, hover: R.state.hover, activeHighlight: R.state.activeHighlight });
  }

  function fillCounts() {
    const n = Marks.glosses.length;
    noteBadge.textContent = n ? String(n) : "";
    noteBadge.hidden = !n;
    marginBtn.classList.toggle("has-notes", n > 0);
    endStats.textContent = t("reader.end.stats", { notes: n, marks: Marks.highlights.length });
  }

  const remeasure = rafThrottle(() => {
    if (disposed) return;
    marks.measure();
    marginView.layout();
    lens.isOpen() && window.dispatchEvent(new Event("resize"));
  });

  /* ── asking ── */

  function ask({ anchor, at, action, question }) {
    const gid = Ask.start(ix, { anchor, at, action, question });
    fresh.add(gid);
    syncMarks();
    marginView.sync();
    setState({ active: gid, hover: null });
    return gid;
  }

  function askWhole(question) {
    const q = String(question || "").trim();
    if (!q) return;
    dockInput.value = "";
    dock.classList.remove("has-text");
    dockInput.blur();
    ask({ at: currentBlock() || article.blocks[0]?.id, action: "ask", question: q });
  }
  dock.addEventListener("submit", (e) => {
    e.preventDefault();
    askWhole(dockInput.value);
  });
  dockInput.addEventListener("input", () => dock.classList.toggle("has-text", !!dockInput.value.trim()));
  dockInput.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    dockInput.blur();
  });

  /* ── moving about the text ── */

  let current = null;
  function currentBlock() {
    return current;
  }

  function jumpToBlock(bid, { flash = true, smooth = true } = {}) {
    const el = blockEls.get(bid);
    if (!el) return;
    // The paragraph comes to rest a little above the middle of the window, where the eye already is.
    const restAt = Math.max(96, innerHeight * 0.28);
    window.scrollTo({ top: Math.max(0, scrollY + el.getBoundingClientRect().top - restAt), behavior: smooth && !reducedMotion() ? "smooth" : "auto" });
    if (flash) replayClass(el, "is-flash", 1900);
  }

  // Hovering a paragraph citation shows the paragraph; if it is on screen it is also lit in place.
  let peekEl = null;
  let peeked = null;
  function peek(n, anchorEl) {
    peekEl?.remove();
    peekEl = null;
    peeked?.classList.remove("is-peeked");
    peeked = null;
    if (n == null || !anchorEl) return;
    const bid = ix.byNumber.get(n);
    const blk = bid ? blockEls.get(bid) : null;
    if (!blk) return;
    const br = blk.getBoundingClientRect();
    if (br.bottom > 70 && br.top < innerHeight - 40) {
      peeked = blk;
      blk.classList.add("is-peeked");
    }
    const full = ix.texts.get(bid) || "";
    peekEl = h("div.peek", h("span.peek-n.num", `¶${n}`), h("p.peek-text.serif", full.length > 420 ? `${full.slice(0, 420).trimEnd()}…` : full));
    document.getElementById("layers").appendChild(peekEl);
    const r = anchorEl.getBoundingClientRect();
    const w = peekEl.offsetWidth;
    const ht = peekEl.offsetHeight;
    const left = clamp(r.left + r.width / 2 - w / 2, 12, innerWidth - w - 12);
    const above = r.top - ht - 10 > 60;
    peekEl.style.left = `${left}px`;
    peekEl.style.top = `${above ? r.top - ht - 10 : r.bottom + 10}px`;
    peekEl.dataset.below = above ? "0" : "1";
  }

  /* ── outline in the left rail: the brief's sections, or the text's own headings ── */

  let outline = [];
  function fillRail() {
    const b = Marks.brief?.status === "ready" ? Marks.brief.data : null;
    if (b?.sections?.length >= 2) outline = b.sections.map((s) => ({ title: s.title, bid: ix.byNumber.get(s.start) })).filter((s) => s.bid);
    else outline = article.blocks.filter((x) => x.type === "h2").map((x) => ({ title: blockText(x), bid: x.id }));
    if (outline.length < 2) outline = [];
    replace(
      rail,
      outline.length
        ? h(
            "ol.rail-list",
            outline.map((s, i) => h("li", h("button.rail-item", { type: "button", dataset: { i: String(i) }, onclick: () => jumpToBlock(s.bid, { flash: false }) }, h("i.rail-tick"), h("span.rail-label", s.title))))
          )
        : null
    );
    page.dataset.rail = outline.length ? "1" : "0";
    markRail();
  }
  function markRail() {
    if (!outline.length) return;
    const at = current ? ix.order.get(current) ?? 0 : 0;
    let on = 0;
    outline.forEach((s, i) => {
      if ((ix.order.get(s.bid) ?? 0) <= at) on = i;
    });
    for (const b of rail.querySelectorAll(".rail-item")) b.classList.toggle("is-on", Number(b.dataset.i) === on);
  }

  /* ── scroll: where the reader is, how far through, and whether the bar should show ── */

  let lastY = scrollY;
  let barHidden = false;
  const onScroll = rafThrottle(() => {
    if (disposed) return;
    const line = innerHeight * 0.32;
    let cur = null;
    for (const b of article.blocks) {
      const el = blockEls.get(b.id);
      if (!el || !el.isConnected) continue;
      const top = el.getBoundingClientRect().top;
      if (top <= line) cur = b.id;
      else if (top > innerHeight) break;
    }
    cur ||= article.blocks[0]?.id || null;
    const br = body.getBoundingClientRect();
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 48 || br.bottom < innerHeight * 0.75;
    const pct = scrollY < 120 ? 0 : atEnd ? 1 : clamp((innerHeight * 0.6 - br.top) / Math.max(1, br.height), 0, 1);
    progress.style.transform = `scaleX(${pct})`;
    if (cur !== current) {
      current = cur;
      markRail();
    }
    if (cur) Lib.setProgress(id, cur, pct);

    // The bar steps aside while reading down and comes back on any move upward.
    const y = scrollY;
    const past = head.getBoundingClientRect().bottom < 40;
    bar.dataset.solid = y > 12 ? "1" : "0";
    bar.dataset.titled = past ? "1" : "0";
    const hide = past && y > lastY + 4 && !document.documentElement.classList.contains("has-overlay");
    const show = y < lastY - 4 || !past;
    if (hide && !barHidden) barHidden = true;
    else if (show && barHidden) barHidden = false;
    bar.dataset.hidden = barHidden ? "1" : "0";
    lastY = y;
    if (peekEl) peek(null);
  });
  sc.on(window, "scroll", onScroll, { passive: true });
  sc.on(window, "resize", () => {
    onScroll();
    remeasure();
  });
  sc.on(window, "pointermove", (e) => {
    if (e.clientY < 64 && barHidden) {
      barHidden = false;
      bar.dataset.hidden = "0";
    }
  });

  /* ── pointer on the text: marks are part of the page, so they are found by position ── */

  sc.on(body, "click", (e) => {
    if (e.target.closest("a, button")) return;
    // A click that ends a selection is the selection's business, not a press on a mark.
    if (getSelection()?.isCollapsed === false) return;
    const hits = marks.hit(e.clientX, e.clientY);
    const g = hits.find((x) => x.kind === "gloss");
    const hl = hits.find((x) => x.kind === "hl");
    if (g) {
      e.stopPropagation();
      setState({ active: R.state.active === g.id ? null : g.id });
    } else if (hl) {
      e.stopPropagation();
      const found = Marks.highlights.find((x) => x.id === hl.id);
      if (found) lens.openHighlight(found);
    }
  });
  sc.on(
    body,
    "pointermove",
    rafThrottle((e) => {
      if (disposed || e.buttons) return;
      const hits = marks.hit(e.clientX, e.clientY);
      const g = hits.find((x) => x.kind === "gloss");
      body.classList.toggle("is-over-mark", hits.length > 0);
      const hover = g ? g.id : null;
      if (hover !== R.state.hover && (hover || !page.querySelector(".gloss:hover"))) setState({ hover });
    })
  );
  sc.on(body, "pointerleave", () => body.classList.remove("is-over-mark"));
  // A press anywhere that is not a note, a control or the text itself lets the open note go.
  sc.on(document, "click", (e) => {
    if (!R.state.active || e.defaultPrevented) return;
    if (e.target.closest(".gloss, .mnote, .lens, .dock, .rbar, .scrim, .menu, .peek, .tpop, .toasts, .rbody, .rbrief, .rmargin-head")) return;
    setState({ active: null });
  });
  sc.on(marginWrap, "click", (e) => {
    if (e.target === marginWrap && !R.wide()) setState({ drawer: false });
  });

  /* ── keyboard ── */

  /**
   * Opens the note after the open one (step 1) or before it (step -1), in the order the notes
   * stand in the text. With none open, forward starts at the first and backward at the last.
   */
  function stepNote(step) {
    const inOrder = [...Marks.glosses].sort((one, other) => R.orderOf(one.id) - R.orderOf(other.id));
    if (!inOrder.length) return;
    const open = inOrder.findIndex((note) => note.id === R.state.active);
    const to = open >= 0 ? open + step : step > 0 ? 0 : inOrder.length - 1;
    const note = inOrder[clamp(to, 0, inOrder.length - 1)];
    const bid = note.anchor ? note.anchor.start.b : note.at;
    if (bid) jumpToBlock(bid, { flash: false });
    setState({ active: note.id });
  }

  // One key, one thing. Letters work in either case.
  const KEYS = {
    "/": (e) => {
      e.preventDefault();
      dockInput.focus();
    },
    b: () => brief?.toggle(),
    n: () => typeof openNotebook === "function" && openNotebook(R),
    t: () => trView?.toggle(),
    "?": () => openShortcuts(),
    "[": () => stepNote(-1),
    "]": () => stepNote(1),
    Escape: () => {
      if (R.state.active) setState({ active: null });
      else if (R.state.drawer) setState({ drawer: false });
    },
  };
  sc.on(window, "keydown", (e) => {
    if (document.documentElement.classList.contains("has-overlay")) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    // Command-K goes to the question box from anywhere, a field included.
    if ((e.metaKey || e.ctrlKey) && key === "k") {
      e.preventDefault();
      dockInput.focus();
      return;
    }
    if (withModifier(e) || typingIn(e.target) || lens.isOpen()) return;
    if (Object.hasOwn(KEYS, key)) KEYS[key](e);
  });

  /* ── staying in step with the data ── */

  sc.on("glosses", (ev) => {
    if (ev?.added) fresh.add(ev.added);
    syncMarks();
    marginView.sync();
    fillCounts();
  });
  sc.on("gloss", (g) => {
    if (g.articleId !== id) return;
    marginView.updateOne(g.id);
    marginView.schedule();
  });
  sc.on("gloss:settled", (gid) => {
    if (gid === R.state.active) setTimeout(() => !disposed && marginView.settle(gid), 120);
  });
  sc.on("highlights", () => {
    syncMarks();
    marginView.sync();
    fillCounts();
  });
  sc.on("brief", () => fillRail());
  sc.on("library", () => {
    fillKicker();
    fillHead();
  });
  sc.on("lang", () => {
    fillKicker();
    fillHead();
    fillSuggest();
    fillCounts();
    fillWeb();
    marginView.sync();
    lens.close();
    for (const [bid, el] of blockEls) {
      const num = el.querySelector(".pnum");
      if (num) num.dataset.tip = t("reader.para.ask", { n: ix.numbers.get(bid) });
    }
  });
  sc.on("settings", ({ patch }) => {
    if ("search" in patch || "provider" in patch) fillWeb();
    if ("size" in patch || "theme" in patch) requestAnimationFrame(() => remeasure());
  });
  sc.on("keys", () => fillWeb());
  const onWide = () => {
    setState({ drawer: false });
    remeasure();
  };
  mq.addEventListener("change", onWide);
  sc.add(() => mq.removeEventListener("change", onWide));
  const ro = new ResizeObserver(() => remeasure());
  ro.observe(body);
  sc.add(() => ro.disconnect());
  document.fonts?.ready.then(() => !disposed && remeasure()).catch(() => {});

  /* ── first paint ── */

  syncMarks();
  marginView.sync();
  fillCounts();
  fillRail();
  brief?.mount();
  trView?.mount(trCached);
  Lib.patch(id, { openedAt: Date.now() }, { quiet: true });

  // Pick up where the reader left off.
  let scrollTop = 0;
  const saved = Lib.progress.get(id);
  if (saved?.block && blockEls.has(saved.block) && saved.pct > 0.03 && saved.pct < 0.97) {
    const r = blockEls.get(saved.block).getBoundingClientRect();
    scrollTop = Math.max(0, scrollY + r.top - innerHeight * 0.28);
    setTimeout(() => {
      if (!disposed) toast(t("reader.resume"), { action: t("reader.resume.top"), onAction: () => window.scrollTo({ top: 0, behavior: "smooth" }), duration: 4200 });
    }, 700);
  }
  requestAnimationFrame(() => {
    if (disposed) return;
    onScroll();
    remeasure();
  });

  return {
    scrollTop,
    R,
    dispose() {
      disposed = true;
      Ask.stopAll();
      peek(null);
      lens.destroy();
      marginView.destroy();
      brief?.destroy?.();
      trView?.destroy();
      Translations.close();
      closeMenu();
      closeTypePopover();
      sc.dispose();
      Marks.flush();
      Lib.flushProgress();
      Marks.close();
    },
  };
}

function missingText(root) {
  root.appendChild(h("main.rmissing", brandMark(40), tx("h1.serif", "reader.missing.title"), tx("p", "reader.missing.body"), button("reader.back", { variant: "primary", icon: "back", onclick: () => navigate({ name: "home" }) })));
  return { dispose() {} };
}

/* ── type size and theme, one press away while reading ── */

let typePop = null;
function closeTypePopover() {
  typePop?.close();
}
function openTypePopover(anchor) {
  if (typePop) return typePop.close();
  const sizeLabel = h("span.tpop-size.num");
  const smaller = iconButton("type", "type.smaller", { size: 14, class: "tpop-step" });
  const larger = iconButton("type", "type.larger", { size: 19, class: "tpop-step" });
  const fill = () => {
    sizeLabel.textContent = `${SETTINGS.size + 1} / 4`;
    smaller.disabled = SETTINGS.size <= 0;
    larger.disabled = SETTINGS.size >= 3;
  };
  smaller.addEventListener("click", () => (setSettings({ size: SETTINGS.size - 1 }), fill()));
  larger.addEventListener("click", () => (setSettings({ size: SETTINGS.size + 1 }), fill()));
  fill();
  const theme = segmented(
    [
      { value: "light", key: "theme.light", icon: "sun" },
      { value: "dark", key: "theme.dark", icon: "moon" },
      { value: "auto", key: "theme.auto" },
    ],
    SETTINGS.theme,
    (v, el) => setTheme(v, el),
    { label: "reader.type" }
  );
  const el = h("div.tpop", { role: "dialog" }, h("div.tpop-row", tx("span.caps", "type.size"), h("div.tpop-stepper", smaller, sizeLabel, larger)), theme);
  document.getElementById("layers").appendChild(el);
  const r = anchor.getBoundingClientRect();
  el.style.top = `${r.bottom + 10}px`;
  el.style.left = `${clamp(r.right - el.offsetWidth, 12, innerWidth - el.offsetWidth - 12)}px`;
  const off = scope();
  const close = () => {
    off.dispose();
    el.remove();
    typePop = null;
    anchor.classList.remove("is-on");
  };
  off.on(document, "pointerdown", (e) => !el.contains(e.target) && !anchor.contains(e.target) && close(), true);
  off.on(document, "keydown", (e) => e.key === "Escape" && close(), true);
  off.on(window, "scroll", close, { passive: true });
  anchor.classList.add("is-on");
  typePop = { close };
}

function openShortcuts() {
  const rows = [
    ["keys.type", "keys.type.d"],
    ["/", "keys.slash"],
    ["B", "keys.brief"],
    ["N", "keys.notebook"],
    ["T", "keys.translate"],
    ["[ ]", "keys.prev"],
    ["Esc", "keys.esc"],
    ["?", "keys.help"],
  ];
  const sheet = openSheet({
    className: "sheet-keys",
    label: t("keys.title"),
    content: [
      sheetHead("keys.title", () => sheet.close()),
      h(
        "div.sheet-body",
        h(
          "dl.keys",
          rows.map(([k, d]) => [h("dt", k.includes(".") ? tx("span.keys-phrase", k) : k.split(" ").map((x) => h("kbd", x))), tx("dd", d)])
        )
      ),
    ],
  });
}
