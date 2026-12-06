// Translation on the reading page. Each translated passage is set under its original, smaller
// and quieter, the way a commentary runs under its text. The original stays what the reader
// selects, marks and asks about; the translation is there to be read beside it.
//
// The page watches which passages the reader has reached (in view, or about to be) and, once
// the scrolling has paused, hands them to the translator in translate.js.

function createTranslate(R, button) {
  const sc = scope();
  const { article, ix } = R;
  const els = new Map();
  const dirty = new Set();
  const zone = new Set();
  let tr = null;
  let io = null;
  let disposed = false;
  let starting = 0;

  const target = () => answerLanguage();
  const dot = h("i.tr-dot", { "aria-hidden": "true" });
  button.appendChild(dot);

  function fillButton() {
    const on = !!SETTINGS.translate;
    const key = on && tr?.paused ? "tr.stuck" : `tr.${on ? "on" : "off"}.${target()}`;
    txAttr(button, { "data-tip": key, "aria-label": key });
    button.classList.toggle("is-on", on);
    button.classList.toggle("is-busy", on && !!tr?.busy);
    button.classList.toggle("is-stuck", on && !!tr?.paused);
    button.setAttribute("aria-pressed", String(on));
  }

  /* ── one passage ── */

  function paint(bid) {
    const host = R.blockEl(bid);
    const st = tr?.get(bid);
    let el = els.get(bid);
    if (!host || !st) {
      el?.remove();
      els.delete(bid);
      return;
    }
    if (!el) {
      el = h("div.blk-tr", { lang: tr.lang === "zh" ? "zh-CN" : "en", dataset: { lang: tr.lang } });
      els.set(bid, el);
      host.appendChild(el);
    }
    const was = el.dataset.state;
    el.dataset.state = st.status;
    if (st.status === "error") {
      const retry = h("button.tr-retry", { type: "button", onclick: () => tr?.retry(bid) }, t("tr.retry"));
      el.replaceChildren(h("span.tr-err", t("tr.failed")), retry);
    } else if (!st.text) {
      // Nothing has arrived yet: lines of the right kind of length stand in for it.
      if (was !== "busy" || !el.querySelector(".tr-wait")) el.replaceChildren(h("span.tr-wait", { "aria-label": t("tr.label") }, h("i"), ix.texts.get(bid).length > 140 ? h("i") : null));
    } else {
      const text = h("span.tr-text");
      for (const run of inlineRuns(st.text)) text.appendChild(R.runNode(run));
      const kids = [text];
      if (st.status === "done") {
        kids.push(iconButton("retry", "tr.again", { class: "tr-again", size: 13, onclick: () => tr?.retry(bid) }));
        // Done: there is nothing more to wait for here.
        io?.unobserve(host);
        zone.delete(bid);
      }
      el.replaceChildren(...kids);
    }
  }
  const flush = rafThrottle(() => {
    if (disposed) return;
    for (const bid of dirty) paint(bid);
    dirty.clear();
  });

  /* ── where the reader is ── */

  // Asked for only once the reader has stopped on a stretch of text, not while it flies past.
  const settle = debounce(() => {
    if (!disposed && tr) tr.want([...zone]);
  }, 260);

  function watch() {
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const bid = e.target.dataset.block;
          if (e.isIntersecting) zone.add(bid);
          else zone.delete(bid);
        }
        settle();
      },
      // A little above what is on screen, and most of a screen below it: read ahead, not behind.
      { rootMargin: "12% 0px 70% 0px" }
    );
    for (const b of article.blocks) {
      const el = R.blockEl(b.id);
      if (el && tr.wants(b.id) && tr.get(b.id)?.status !== "done") io.observe(el);
    }
  }

  /* ── keeping the reader's place when many lines appear or go at once ── */

  // The passage held still is the first one that begins on screen: that is where the eye is.
  // Only when one long passage fills the window is it the passage the window is in the middle of.
  function place() {
    let within = null;
    for (const b of article.blocks) {
      const el = R.blockEl(b.id);
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.top >= 56 && r.top < innerHeight - 40) return { el, top: r.top };
      if (!within && r.bottom > 72) within = { el, top: r.top };
      if (r.top >= innerHeight) break;
    }
    return within;
  }
  function keep(at) {
    if (!at || !at.el.isConnected) return;
    const moved = at.el.getBoundingClientRect().top - at.top;
    // At once: the page glides when it is scrolled by hand, but this must not be seen at all.
    if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: "instant" });
  }
  /** Makes a change that adds or removes many lines at once, with the reader's passage held still. */
  function still(change) {
    // The browser would also try to hold something still, and not necessarily the same thing;
    // for this one change the page does it alone.
    const roots = [document.documentElement, document.body];
    const was = roots.map((el) => el.style.overflowAnchor);
    roots.forEach((el) => (el.style.overflowAnchor = "none"));
    const at = place();
    change();
    keep(at);
    requestAnimationFrame(() => requestAnimationFrame(() => roots.forEach((el, i) => (el.style.overflowAnchor = was[i]))));
  }

  /* ── on and off ── */

  function onPause(err) {
    fillButton();
    const setup = errorNeedsSetup(err);
    toast(t("tr.paused", { why: errorText(err) }), {
      action: t(setup ? "tr.setup" : "tr.resume"),
      onAction: () => (setup ? openSettings("service") : resume()),
      duration: 9000,
    });
  }

  function begin(cached, { announce = false, hold = false } = {}) {
    if (tr || disposed) return;
    const lang = target();
    tr = createTranslator({
      article,
      ix,
      lang,
      cached: cached || {},
      emit(bid) {
        dirty.add(bid);
        flush();
      },
      onPause,
      onBusy: fillButton,
    });
    // What was translated on an earlier visit is there from the start.
    const show = () => {
      for (const b of article.blocks) if (tr.get(b.id)) paint(b.id);
    };
    if (hold) still(show);
    else show();
    watch();
    fillButton();
    if (announce) toast(tr.count().total ? t("tr.started") : t("tr.same", { lang: t(`tr.lang.${lang}`) }));
  }

  async function start(opts) {
    const turn = ++starting;
    const lang = target();
    const cached = await Translations.open(R.id, lang);
    // Turned off again, or another language chosen, while the store was being read.
    if (disposed || turn !== starting || !SETTINGS.translate || lang !== target()) return;
    begin(cached, { ...opts, hold: true });
  }

  function end() {
    starting++;
    if (!tr) return fillButton();
    tr.stop();
    tr = null;
    io?.disconnect();
    io = null;
    zone.clear();
    dirty.clear();
    still(() => {
      for (const el of els.values()) el.remove();
      els.clear();
    });
    Translations.flush();
    fillButton();
  }

  function resume() {
    if (!tr) return;
    tr.resume();
    fillButton();
    settle();
  }

  sc.on("settings", ({ patch }) => {
    if ("translate" in patch) SETTINGS.translate ? start({ announce: true }) : end();
    else if ("answerLang" in patch && tr && tr.lang !== target()) {
      end();
      start();
    } else if (("provider" in patch || "models" in patch || "customUrl" in patch) && tr?.paused) resume();
    if ("answerLang" in patch) fillButton();
  });
  sc.on("lang", () => {
    fillButton();
    if (tr && tr.lang !== target()) {
      end();
      start();
    } else for (const bid of els.keys()) paint(bid);
  });
  sc.on("keys", () => tr?.paused && resume());

  fillButton();

  return {
    /** Called once while the page is being built, with what the store already holds. */
    mount(cached) {
      if (SETTINGS.translate) begin(cached);
    },
    toggle() {
      setSettings({ translate: !SETTINGS.translate });
    },
    /** For the checks. */
    get state() {
      return { on: !!tr, lang: tr?.lang || null, busy: !!tr?.busy, paused: tr?.paused || null, shown: els.size, ...(tr ? tr.count() : {}) };
    },
    destroy() {
      disposed = true;
      starting++;
      tr?.stop();
      tr = null;
      io?.disconnect();
      sc.dispose();
    },
  };
}
