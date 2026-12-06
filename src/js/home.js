// The first page: a cover, then the shelf. The shelf is a plain list, like a table of contents:
// title, who and when, how long, where you are in it, and what you have written on it.

L({
  "home.kicker": ["眉批 · Marginalia", "Marginalia · 眉批"],
  "home.title.1": ["读到哪里，", "Ask the page."],
  "home.title.2": ["问到哪里。", "It answers in the margin."],
  "home.lead": ["选中任意一句话，直接提问。回答写在页边，并指回它所依据的段落。", "Select any line and ask. The answer is written beside it, pointing back to the paragraphs it rests on."],
  "home.new": ["新文章", "New text"],
  "home.new.hint": ["粘贴文字或拖入文件", "Paste text or drop a file"],
  "home.sample": ["先读一篇示例", "Start with a sample"],
  "home.foot": ["只是一个文件。没有服务器，没有账号，文章和笔记都留在这台设备上。", "Just one file. No server, no account. Texts and notes stay on this device."],
  "home.scroll": ["书架", "Shelf"],
  "home.connect": ["连接模型", "Connect a model"],
  "home.connected": ["{name} 已连接", "{name} connected"],
  "home.lang": ["Switch to English", "切换到中文"],
  "home.theme": ["切换纸 / 墨", "Switch paper / ink"],
  "home.settings": ["设置", "Settings"],
  "shelf.title": ["书架", "Shelf"],
  "shelf.count": ["{n} 篇", "{n} texts"],
  "shelf.search": ["搜索标题、作者、标签", "Search titles, authors, tags"],
  "shelf.all": ["全部", "All"],
  "shelf.unread": ["未读", "Unread"],
  "shelf.reading": ["在读", "Reading"],
  "shelf.finished": ["读完", "Finished"],
  "shelf.sort": ["排序", "Sort"],
  "shelf.sort.added": ["最近添加", "Recently added"],
  "shelf.sort.opened": ["最近阅读", "Recently read"],
  "shelf.sort.length": ["篇幅从短到长", "Shortest first"],
  "shelf.sort.title": ["标题", "Title"],
  "shelf.topics": ["全部主题", "All topics"],
  "shelf.none.title": ["没有符合条件的文章", "Nothing matches"],
  "shelf.none.clear": ["清除筛选", "Clear filters"],
  "shelf.empty.title": ["书架是空的", "The shelf is empty"],
  "shelf.empty.body": ["粘贴一篇文章，或者把文件拖到这里。", "Paste a text, or drop a file here."],
  "shelf.notes": ["{n} 条批注", "{n} notes"],
  "shelf.marks": ["{n} 处划线", "{n} highlights"],
  "shelf.filing": ["正在归类", "Filing"],
  "shelf.more": ["更多", "More"],
  "shelf.topic": ["改主题", "Change topic"],
  "shelf.rename": ["改标题", "Rename"],
  "shelf.remove": ["从书架移除", "Remove from shelf"],
  "shelf.removed": ["已移除《{t}》", "Removed “{t}”"],
  "shelf.remove.title": ["移除《{t}》？", "Remove “{t}”?"],
  "shelf.remove.body": ["这篇文章以及上面的 {notes} 条批注、{marks} 处划线会被一起删除，无法撤销。", "The text and its {notes} notes and {marks} highlights will be removed. This cannot be undone."],
  "shelf.remove.ok": ["移除", "Remove"],
  "shelf.rename.title": ["改标题", "Rename"],
  "shelf.rename.ok": ["保存", "Save"],
  "shelf.pct": ["读到 {n}%", "{n}% read"],
});

const SHELF_KEY = "marginalia:shelf";

async function openHome(root) {
  const sc = scope();
  let disposed = false;
  let prefs = { status: "all", topic: "", sort: "added" };
  try {
    prefs = { ...prefs, ...(JSON.parse(localStorage.getItem(SHELF_KEY) || "{}") || {}) };
  } catch {}
  let query = "";
  const savePrefs = () => {
    try {
      localStorage.setItem(SHELF_KEY, JSON.stringify(prefs));
    } catch {}
  };

  /* ── top bar ── */
  const svcBtn = h("button.hbar-svc", { type: "button", onclick: () => openSettings("service") });
  const fillSvc = () => {
    const ready = providerReady();
    svcBtn.dataset.ready = ready ? "1" : "0";
    const name = SETTINGS.provider === "custom" ? t("set.custom") : PROVIDERS[SETTINGS.provider]?.name || "";
    replace(svcBtn, h("i.hbar-dot"), h("span", ready ? name : t("home.connect")));
    svcBtn.dataset.tip = ready ? `${t("home.connected", { name })} · ${modelFor()}` : t("set.st.none");
  };
  const langBtn = h("button.hbar-lang", { type: "button", onclick: () => setSettings({ lang: LANG === "zh" ? "en" : "zh" }) });
  const fillLang = () => {
    langBtn.textContent = LANG === "zh" ? "EN" : "中";
    langBtn.dataset.tip = t("home.lang");
    langBtn.setAttribute("aria-label", t("home.lang"));
  };
  const themeBtn = iconButton("sun", "home.theme", {});
  const fillTheme = () => replace(themeBtn, icon(resolveTheme() === "dark" ? "sun" : "moon", 18));
  themeBtn.addEventListener("click", () => setTheme(resolveTheme() === "dark" ? "light" : "dark", themeBtn));
  const bar = h("header.hbar", h("a.hbar-brand", { href: "#/", "aria-label": APP.name }, brandMark(26), tx("span.hbar-name.serif", "app.name")), h("div.hbar-actions", svcBtn, langBtn, themeBtn, iconButton("sliders", "home.settings", { onclick: () => openSettings() })));

  /* ── cover ── */
  const stage = h("div.hero-stage", { "aria-hidden": "true" });
  const firstSample = () => Lib.items.find((x) => x.origin === "sample");
  const sampleBtn = button("home.sample", { variant: "outline", size: "lg", class: "hero-sample", onclick: () => firstSample() && go(firstSample().id) });
  const hero = h(
    "section.hero",
    { dataset: { tall: SETTINGS.seenCover ? "0" : "1" } },
    stage,
    h(
      "div.hero-copy",
      tx("p.hero-kicker", "home.kicker"),
      h("h1.hero-title.serif", tx("span.hero-line", "home.title.1"), tx("span.hero-line", "home.title.2")),
      tx("p.hero-lead", "home.lead"),
      h("div.hero-cta", h("button.btn.btn-accent.btn-lg.hero-new", { type: "button", onclick: () => openImport() }, icon("plus", 18), tx("span", "home.new"), h("kbd.hero-kbd", /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘V" : "Ctrl V")), sampleBtn),
      tx("p.hero-foot", "home.foot")
    ),
    h("button.hero-scroll", { type: "button", onclick: () => shelf.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" }) }, tx("span", "home.scroll"), icon("chev-down", 16))
  );
  const heroScene = typeof createHero === "function" ? createHero(stage) : null;

  /* ── shelf ── */
  const count = h("span.shelf-count.num");
  const search = txAttr(h("input.shelf-search", { type: "search", autocomplete: "off", spellcheck: false }), { placeholder: "shelf.search", "aria-label": "shelf.search" });
  const sortBtn = h("button.btn.btn-quiet.btn-sm.shelf-sort", { type: "button" }, icon("filter", 15), h("span.shelf-sort-label"));
  const statusSlot = h("div.shelf-status");
  const topicSlot = h("div.shelf-topics");
  const listEl = h("ol.shelf-list");
  const shelf = h(
    "section.shelf",
    h("header.shelf-head", h("div.shelf-heading", tx("h2.shelf-title.serif", "shelf.title"), count), h("div.shelf-tools", h("label.shelf-searchwrap", icon("search", 16), search), sortBtn, button("home.new", { variant: "primary", icon: "plus", class: "shelf-new", onclick: () => openImport() }))),
    h("div.shelf-filters", statusSlot, topicSlot),
    listEl
  );
  const page = h("div.home", bar, hero, shelf, h("footer.hfoot", brandMark(18), tx("span", "home.foot")));
  root.appendChild(page);

  const SORTS = ["added", "opened", "length", "title"];
  const fillSort = () => (sortBtn.querySelector(".shelf-sort-label").textContent = t(`shelf.sort.${prefs.sort}`));
  sortBtn.addEventListener("click", () =>
    openMenu(
      sortBtn,
      SORTS.map((k) => ({
        label: t(`shelf.sort.${k}`),
        checked: prefs.sort === k,
        onSelect: () => {
          prefs.sort = k;
          savePrefs();
          fillSort();
          renderList(true);
        },
      })),
      { align: "end" }
    )
  );

  const sorted = (items) => {
    const by = [...items];
    const length = (x) => (x.cjk || 0) / 430 + (x.words || 0) / 230;
    if (prefs.sort === "opened") by.sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0) || (b.addedAt || 0) - (a.addedAt || 0));
    else if (prefs.sort === "length") by.sort((a, b) => length(a) - length(b));
    else if (prefs.sort === "title") by.sort((a, b) => displayTitle(a).localeCompare(displayTitle(b), LANG === "zh" ? "zh-CN" : "en"));
    else by.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    return by;
  };
  const stateOf = (item) => statusOf(item, Lib.progress.get(item.id)?.max ?? Lib.pct(item.id));

  function fillFilters() {
    const items = Lib.items;
    const counts = { all: items.length, unread: 0, reading: 0, finished: 0 };
    for (const x of items) counts[stateOf(x)]++;
    replace(
      statusSlot,
      segmented(
        ["all", "unread", "reading", "finished"].map((k) => ({ value: k, label: `${t(`shelf.${k}`)}${counts[k] && k !== "all" ? ` ${counts[k]}` : ""}` })),
        prefs.status,
        (v) => {
          prefs.status = v;
          savePrefs();
          renderList(true);
        }
      )
    );
    // Only the topics that have something on them; with one or none there is nothing to choose between.
    const byTopic = new Map();
    for (const x of items) {
      const k = topicOf(x.topic);
      byTopic.set(k, (byTopic.get(k) || 0) + 1);
    }
    const keys = TOPICS.map((tp) => tp.key).filter((k) => byTopic.has(k));
    if (prefs.topic && !byTopic.has(prefs.topic)) prefs.topic = "";
    replace(
      topicSlot,
      keys.length > 1
        ? [
            h("button.chip", { type: "button", "aria-pressed": String(!prefs.topic), onclick: () => setTopic("") }, t("shelf.topics")),
            ...keys.map((k) => h("button.chip", { type: "button", "aria-pressed": String(prefs.topic === k), onclick: () => setTopic(prefs.topic === k ? "" : k) }, topicName(k), h("span.count", String(byTopic.get(k))))),
          ]
        : null
    );
  }
  function setTopic(k) {
    prefs.topic = k;
    savePrefs();
    for (const chip of topicSlot.querySelectorAll(".chip")) chip.setAttribute("aria-pressed", "false");
    fillFilters();
    renderList(true);
  }

  /* ── rows ── */

  /** A ring that fills as the text is read; a tick once it is finished. */
  function ringFor(item) {
    const state = stateOf(item);
    const pct = clamp(Lib.progress.get(item.id)?.max ?? Lib.pct(item.id), 0, 1);
    const el = h("span.row-ring", { dataset: { state } });
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    const track = document.createElementNS(SVG_NS, "circle");
    track.setAttribute("class", "ring-track");
    const arc = document.createElementNS(SVG_NS, "circle");
    arc.setAttribute("class", "ring-arc");
    for (const c of [track, arc]) {
      c.setAttribute("cx", "12");
      c.setAttribute("cy", "12");
      c.setAttribute("r", "9");
      c.setAttribute("fill", "none");
    }
    arc.setAttribute("pathLength", "100");
    arc.setAttribute("stroke-dasharray", `${state === "finished" ? 100 : Math.round(pct * 100)} 100`);
    svg.append(track, arc);
    if (state === "finished") {
      const tick = document.createElementNS(SVG_NS, "path");
      tick.setAttribute("d", "M8.2 12.4l2.6 2.6 5-5.4");
      tick.setAttribute("class", "ring-tick");
      svg.appendChild(tick);
    }
    el.appendChild(svg);
    if (state === "reading") el.dataset.tip = t("shelf.pct", { n: Math.round(pct * 100) });
    else if (state !== "unread") el.dataset.tip = t(`shelf.${state}`);
    return el;
  }

  function rowFor(item, i) {
    const title = h("span.row-title.serif", displayTitle(item));
    const zh = LANG === "zh" && item.titleZh ? h("span.row-alt.serif", item.titleZh) : null;
    const meta = [displayAuthor(item), item.year ? String(item.year) : "", item.source && !item.author ? item.source : "", readingTime(item.minutes || 1)].filter(Boolean);
    const dekText = pickLang(item.dek);
    const side = h("span.row-side");
    if (item.topic && item.topic !== "unsorted") side.appendChild(h("span.row-topic", topicName(item.topic)));
    else if (Shelver.isFiling(item.id)) side.appendChild(h("span.row-filing", h("span.dots", h("i"), h("i"), h("i")), t("shelf.filing")));
    for (const tag of (item.tags || []).slice(0, 2)) side.appendChild(h("span.row-tag", tag));
    const marks = h("span.row-marks.num");
    if (item.notes) marks.appendChild(h("span.row-notes", icon("feather", 13), String(item.notes)));
    if (item.marks) marks.appendChild(h("span.row-hl", icon("marker", 13), String(item.marks)));
    if (item.notes || item.marks) marks.dataset.tip = [item.notes ? t("shelf.notes", { n: item.notes }) : "", item.marks ? t("shelf.marks", { n: item.marks }) : ""].filter(Boolean).join(" · ");

    const link = h(
      "a.row-main",
      { href: `#/read/${encodeURIComponent(item.id)}` },
      ringFor(item),
      h("span.row-body", h("span.row-titles", title, zh), h("span.row-meta.num", meta.flatMap((m, k) => (k ? [h("i.dot"), h("span", m)] : [h("span", m)]))), dekText ? h("span.row-dek", dekText) : null),
      h("span.row-end", side, marks),
      icon("chev-right", 16, { class: "row-go" })
    );
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      go(item.id, title);
    });
    const more = iconButton("more", "shelf.more", { class: "row-more", onclick: (e) => (e.preventDefault(), e.stopPropagation(), rowMenu(item, more)) });
    return h("li.row", { dataset: { id: item.id }, style: { "--i": Math.min(i, 12) } }, link, more);
  }

  function rowMenu(item, anchor) {
    const items = [
      {
        label: t("shelf.topic"),
        icon: "tag",
        onSelect: () =>
          openMenu(
            anchor,
            TOPICS.map((tp) => ({ label: tp[LANG === "zh" ? "zh" : "en"], checked: topicOf(item.topic) === tp.key, onSelect: () => Lib.patch(item.id, { topic: tp.key }) })),
            { align: "end" }
          ),
      },
    ];
    if (item.origin !== "sample") items.push({ label: t("shelf.rename"), icon: "type", onSelect: () => rename(item) });
    items.push("-", { label: t("shelf.remove"), icon: "trash", danger: true, onSelect: () => remove(item) });
    openMenu(anchor, items, { align: "end" });
  }

  async function remove(item) {
    const title = displayTitle(item);
    // A text with nothing written on it goes without ceremony; anything more is asked about first.
    if (item.notes || item.marks) {
      const ok = await confirmDialog({ title: t("shelf.remove.title", { t: title }), body: t("shelf.remove.body", { notes: item.notes || 0, marks: item.marks || 0 }), confirm: t("shelf.remove.ok"), danger: true });
      if (!ok) return;
    }
    await Lib.remove(item.id);
    toast(t("shelf.removed", { t: title.length > 24 ? `${title.slice(0, 24)}…` : title }));
  }

  function rename(item) {
    const input = h("input.field", { type: "text", value: item.title || "", maxLength: 200, autofocus: true });
    const save = async () => {
      const title = input.value.replace(/\s+/g, " ").trim();
      sheet.close();
      if (!title || title === item.title) return;
      await Lib.patch(item.id, { title });
      const text = await DB.get("texts", item.id);
      if (text) await DB.put("texts", { ...text, title });
    };
    input.addEventListener("keydown", (e) => e.key === "Enter" && !isComposing(e) && save());
    const sheet = openSheet({
      className: "sheet-confirm",
      label: t("shelf.rename.title"),
      content: h("div.confirm", tx("h2.confirm-title.serif", "shelf.rename.title"), h("div.rename-field", input), h("div.confirm-actions", h("button.btn.btn-ghost", { type: "button", onclick: () => sheet.close() }, t("ui.cancel")), h("button.btn.btn-primary", { type: "button", onclick: save }, t("shelf.rename.ok")))),
    });
    setTimeout(() => input.select(), 60);
  }

  let firstRender = true;
  function renderList(animated = false) {
    const items = sorted(Lib.items.filter((x) => (prefs.status === "all" || stateOf(x) === prefs.status) && (!prefs.topic || topicOf(x.topic) === prefs.topic) && matchesQuery(x, query)));
    count.textContent = t("shelf.count", { n: Lib.items.length });
    const fill = () => {
      if (!Lib.items.length) replace(listEl, h("li.shelf-empty", brandMark(40), tx("p.shelf-empty-title.serif", "shelf.empty.title"), tx("p", "shelf.empty.body"), button("home.new", { variant: "primary", icon: "plus", onclick: () => openImport() })));
      else if (!items.length)
        replace(
          listEl,
          h(
            "li.shelf-empty",
            tx("p.shelf-empty-title.serif", "shelf.none.title"),
            button("shelf.none.clear", {
              variant: "ghost",
              onclick: () => {
                prefs.status = "all";
                prefs.topic = "";
                query = "";
                search.value = "";
                savePrefs();
                fillFilters();
                renderList(true);
              },
            })
          )
        );
      else replace(listEl, items.map(rowFor));
    };
    if (animated && !firstRender && !reducedMotion()) {
      // Rows that stay glide to their new places; rows that arrive fade up.
      const before = new Map([...listEl.querySelectorAll(".row")].map((el) => [el.dataset.id, el.getBoundingClientRect()]));
      fill();
      for (const el of listEl.querySelectorAll(".row")) {
        const was = before.get(el.dataset.id);
        el.style.animation = "none";
        if (!was) {
          el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
          continue;
        }
        const now = el.getBoundingClientRect();
        const dy = was.top - now.top;
        if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 460, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      }
    } else fill();
    firstRender = false;
  }

  /** Opens a text. Its title on the shelf becomes its title on the page. */
  function go(id, titleEl) {
    if (titleEl) titleEl.style.viewTransitionName = "mg-title";
    if (!SETTINGS.seenCover) setSettings({ seenCover: true });
    navigate({ name: "read", id });
  }

  search.addEventListener(
    "input",
    debounce(() => {
      query = search.value;
      renderList(true);
    }, 120)
  );
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      search.value = "";
      query = "";
      renderList(true);
      search.blur();
    }
  });
  sc.on(window, "keydown", (e) => {
    if (withModifier(e) || typingIn(e.target) || document.documentElement.classList.contains("has-overlay")) return;
    if (e.key === "/") {
      e.preventDefault();
      shelf.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      search.focus({ preventScroll: true });
    } else if (e.key === "n" || e.key === "N") openImport();
  });

  // The bar turns solid once the cover has been left behind; seeing the shelf once is enough to shorten the cover next time.
  const onScroll = rafThrottle(() => {
    if (disposed) return;
    bar.dataset.solid = scrollY > 24 ? "1" : "0";
    if (!SETTINGS.seenCover && scrollY > innerHeight * 0.5) setSettings({ seenCover: true });
    heroScene?.scroll?.(clamp(scrollY / Math.max(1, hero.offsetHeight), 0, 1));
  });
  sc.on(window, "scroll", onScroll, { passive: true });

  sc.on("library", () => {
    fillFilters();
    renderList(true);
  });
  sc.on("filed", () => {
    fillFilters();
    renderList(true);
  });
  sc.on("lang", () => {
    fillSvc();
    fillLang();
    fillSort();
    fillFilters();
    renderList();
  });
  sc.on("settings", ({ patch }) => {
    if ("provider" in patch || "models" in patch || "customUrl" in patch) fillSvc();
    if ("theme" in patch) {
      fillTheme();
      heroScene?.theme?.(resolveTheme());
    }
  });
  sc.on("keys", () => {
    fillSvc();
    Shelver.backfill();
  });
  installImportAnywhere(sc);

  fillSvc();
  fillLang();
  fillTheme();
  fillSort();
  fillFilters();
  renderList();
  Shelver.backfill();
  requestAnimationFrame(onScroll);

  return {
    scrollTop: 0,
    dispose() {
      disposed = true;
      heroScene?.dispose?.();
      closeMenu();
      sc.dispose();
    },
  };
}
