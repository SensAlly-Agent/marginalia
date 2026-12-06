// The brief: a reader's first look at a text before committing to it. Two sentences of gist,
// the claims that carry it (each tied to its paragraph), the cautions a careful reader would
// want first, and a map of its parts. The map also becomes the outline in the left rail.

L({
  "brief.title": ["简报", "Brief"],
  "brief.make": ["先看要点", "Read the brief first"],
  "brief.make.hint": ["要旨、核心论点、需要留意的地方，和一张章节地图", "The gist, the key claims, what to keep in mind, and a map of the text"],
  "brief.reading": ["正在通读全文", "Reading the whole text"],
  "brief.reading.hint": ["要核对文中的数字和论据，通常需要十几秒", "Checking the text's figures against its evidence usually takes ten seconds or more"],
  "brief.stop": ["取消", "Cancel"],
  "brief.claims": ["核心论点", "Key claims"],
  "brief.caveats": ["需要留意", "Keep in mind"],
  "brief.map": ["章节", "Parts"],
  "brief.redo": ["重新生成", "Write it again"],
  "brief.count": ["{parts} 个章节 · {claims} 条论点", "{parts} parts · {claims} claims"],
  "brief.partial": ["这篇文章很长，简报只覆盖了其中一部分。", "This text is long; the brief covers only part of it."],
  "brief.again": ["再试一次", "Try again"],
  "brief.collapse": ["收起简报", "Collapse the brief"],
  "brief.expand": ["展开简报", "Open the brief"],
});

function createBrief(R) {
  const slot = R.el.briefSlot;
  let open = true;
  let timer = 0;
  const sc = scope();

  const section = (titleKey, body) => [tx("h3.rbrief-h.caps", titleKey), body];
  /** A claim or caveat: its sentence, then the paragraph it rests on as a live citation. */
  const cited = (item) => {
    const el = h("span.rbrief-text.serif");
    renderAnswer(el, item.cite ? `${item.text} [¶${item.cite}]` : item.text, { ctx: R });
    // The renderer wraps prose in a paragraph; in a list item it reads inline.
    const p = el.querySelector("p");
    if (p) replace(el, ...p.childNodes);
    return el;
  };

  function render() {
    clearInterval(timer);
    const b = Marks.brief;
    clear(slot);
    if (!b) {
      slot.appendChild(
        h(
          "button.rbrief-make",
          { type: "button", onclick: () => Ask.brief(R.ix) },
          icon("brief", 20, { class: "rbrief-make-icon" }),
          h("span.rbrief-make-text", tx("span.rbrief-make-title.serif", "brief.make"), tx("span.rbrief-make-hint", "brief.make.hint")),
          h("kbd", "B"),
          icon("chev-right", 16, { class: "rbrief-make-go" })
        )
      );
      return;
    }
    if (b.status === "loading") {
      const secs = h("span.num", "0″");
      const t0 = performance.now();
      timer = setInterval(() => (secs.textContent = `${Math.round((performance.now() - t0) / 1000)}″`), 500);
      slot.appendChild(
        h(
          "div.rbrief.is-loading",
          h("div.rbrief-loading", h("span.rbrief-scan", { "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("i"), h("i")), h("div.rbrief-loading-text", h("p", tx("span", "brief.reading"), " ", secs), tx("p.rbrief-loading-hint", "brief.reading.hint")), button("brief.stop", { variant: "quiet", size: "sm", onclick: () => Ask.stopBrief() }))
        )
      );
      return;
    }
    if (b.status === "error") {
      const actions = h("div.rbrief-error-actions", button("brief.again", { variant: "ghost", size: "sm", icon: "retry", onclick: () => Ask.brief(R.ix) }));
      if (errorNeedsSetup(b.error)) actions.prepend(button(b.error.code === "no-key" ? "gloss.connect" : "gloss.setup", { variant: "accent", size: "sm", onclick: () => openSettings("service") }));
      slot.appendChild(h("div.rbrief.is-error", h("p.rbrief-error", errorText(b.error)), actions));
      return;
    }

    const d = b.data;
    const toggleBtn = h(
      "button.rbrief-top",
      { type: "button", "aria-expanded": String(open), onclick: () => setOpen(!open) },
      icon("brief", 17),
      tx("span.rbrief-title", "brief.title"),
      h("span.rbrief-count.num", t("brief.count", { parts: d.sections.length, claims: d.claims.length })),
      h("span.rbrief-space"),
      icon("chev-down", 16, { class: "rbrief-chev" })
    );
    const gist = h("div.rbrief-gist.serif");
    renderAnswer(gist, d.gist, { ctx: R });
    const body = h(
      "div.rbrief-body",
      gist,
      d.claims.length ? section("brief.claims", h("ol.rbrief-claims", d.claims.map((c, i) => h("li", { style: { "--i": i } }, h("span.rbrief-n.num", String(i + 1)), cited(c))))) : null,
      d.caveats.length ? section("brief.caveats", h("ul.rbrief-caveats", d.caveats.map((c, i) => h("li", { style: { "--i": i } }, h("i.rbrief-dot"), cited(c))))) : null,
      d.sections.length
        ? section(
            "brief.map",
            h(
              "ol.rbrief-map",
              d.sections.map((s, i) => {
                const next = d.sections[i + 1]?.start;
                const endN = next ? next - 1 : R.ix.paragraphs;
                return h(
                  "li",
                  { style: { "--i": i } },
                  h("button.rbrief-part", { type: "button", onclick: () => R.jumpTo(s.start) }, h("span.rbrief-n.num", String(i + 1)), h("span.rbrief-part-title", s.title), h("span.rbrief-part-range.num", `¶${s.start}${endN > s.start ? `–${endN}` : ""}`))
                );
              })
            )
          )
        : null,
      b.partial ? tx("p.rbrief-partial", "brief.partial") : null,
      h("footer.rbrief-foot", h("span", [PROVIDERS[b.provider]?.name, b.model].filter(Boolean).join(" · ")), b.usage ? usageLabel(b.usage) : null, h("span.rbrief-space"), button("brief.redo", { variant: "quiet", size: "sm", icon: "retry", onclick: () => Ask.brief(R.ix) }))
    );
    const wrap = h("div.rbrief-wrap", h("div.rbrief-clip", body));
    slot.appendChild(h(`section.rbrief${open ? ".is-open" : ""}`, toggleBtn, wrap));
  }

  function setOpen(next) {
    open = next;
    const el = slot.querySelector(".rbrief");
    if (!el) return;
    el.classList.toggle("is-open", open);
    el.querySelector(".rbrief-top")?.setAttribute("aria-expanded", String(open));
    // The text below moves when the brief opens or closes; marks and notes follow it.
    const follow = () => R.remeasure();
    follow();
    setTimeout(follow, 460);
  }

  sc.on("brief", () => {
    render();
    R.remeasure();
  });
  sc.on("lang", () => render());

  return {
    mount: render,
    /** B: write the brief if there is none, otherwise open or close it. Comes back to the top to show it. */
    toggle() {
      const b = Marks.brief;
      if (!b || b.status === "error") Ask.brief(R.ix);
      else if (b.status === "ready") setOpen(scrollY > 400 ? true : !open);
      if (scrollY > 400) window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    },
    destroy() {
      clearInterval(timer);
      sc.dispose();
    },
  };
}
