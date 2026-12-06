// The lens: what appears when text is selected. Its first row is a question box, because
// asking is the point: select, then just type. Its second row lays out everything else in
// plain words, with nothing folded away: five ready-made questions, four highlighters,
// a note of your own, and copy.
//
// Three modes: "actions" (the selection is live), "ask" (typing a question; the passage stays
// marked while the browser's own selection is gone), "note" (writing a note of your own).

L({
  "lens.ask.ph": ["就这段话提问，直接打字即可", "Ask about this passage. Just type."],
  "lens.ask.word": ["问问这个词，直接打字即可", "Ask about this word. Just type."],
  "lens.send": ["提问", "Ask"],
  "lens.web.on": ["联网搜索：开", "Web search: on"],
  "lens.web.off": ["联网搜索：关", "Web search: off"],
  "lens.hl": ["划线 · {name}", "Highlight · {name}"],
  "lens.note": ["写一条自己的笔记", "Add a note of your own"],
  "lens.note.edit": ["修改笔记", "Edit note"],
  "lens.note.ph": ["用自己的话记一笔", "A note, in your own words"],
  "lens.note.hint": ["回车保存 · Shift 回车换行", "Enter to keep · Shift Enter for a new line"],
  "lens.note.keep": ["保存", "Keep"],
  "lens.copy": ["复制引文", "Copy quotation"],
  "lens.remove": ["去掉划线", "Remove highlight"],
  "lens.start.word.1": ["换成别的词会怎样？", "What would change with another word?"],
  "lens.start.word.2": ["这个词从哪里来？", "Where does this word come from?"],
  "lens.start.word.3": ["再造个句子看看", "Show it in another sentence"],
  "lens.start.pass.1": ["举个具体的例子", "Give a concrete example"],
  "lens.start.pass.2": ["这一点为什么要紧？", "Why does this matter?"],
  "lens.start.pass.3": ["作者凭什么这么说？", "What supports this?"],
});

function createLens(R) {
  let lens = null; // { anchor, mode, highlightId }
  let el = null;
  let parts = null;
  let dragging = false;
  let released = false;
  let timer = 0;
  let lastX = null;
  const sc = scope();

  const highlightOf = (id) => Marks.highlights.find((x) => x.id === id);

  /* ── building ── */

  function build() {
    const short = isShortSelection(lens.anchor.quote);
    const existing = lens.highlightId ? highlightOf(lens.highlightId) : null;

    const input = txAttr(h("input.lens-input", { type: "text", maxLength: 2000, autocomplete: "off", spellcheck: false }), { placeholder: short ? "lens.ask.word" : "lens.ask.ph", "aria-label": short ? "lens.ask.word" : "lens.ask.ph" });
    const web = searchAvailable() ? iconButton("globe", SETTINGS.search ? "lens.web.on" : "lens.web.off", { size: 15, class: `lens-icon lens-web${SETTINGS.search ? " is-on" : ""}` }) : null;
    web?.addEventListener("click", () => {
      setSettings({ search: !SETTINGS.search });
      web.classList.toggle("is-on", SETTINGS.search);
      txAttr(web, { "data-tip": SETTINGS.search ? "lens.web.on" : "lens.web.off", "aria-label": SETTINGS.search ? "lens.web.on" : "lens.web.off" });
    });
    const send = iconButton("send", "lens.send", { size: 15, class: "lens-send", type: "submit", kbd: "↵" });
    const askRow = h("form.lens-askrow", icon("spark", 16, { class: "lens-spark" }), input, web, send);

    const acts = h("div.lens-acts");
    for (const a of ["explain", short ? "define" : "simplify", "check", "connect", "counter"]) {
      const b = txAttr(h("button.lens-act", { type: "button", dataset: { a } }, tx("span", `act.${a}`)), { "data-tip": `act.${a}.hint` });
      b.addEventListener("click", () => run(a));
      acts.appendChild(b);
    }
    const colors = h("div.lens-colors", { role: "group" });
    for (const m of MARKERS) {
      const dot = h("button.lens-dot", { type: "button", dataset: { c: m.key } });
      dot.dataset.tip = t("lens.hl", { name: LANG === "zh" ? m.zh : m.en });
      dot.setAttribute("aria-label", dot.dataset.tip);
      if (existing ? (existing.color || "yellow") === m.key : SETTINGS.marker === m.key) dot.classList.add("is-on");
      dot.addEventListener("click", () => highlight(m.key));
      colors.appendChild(dot);
    }
    const tools = h(
      "div.lens-tools",
      iconButton("feather", existing?.note ? "lens.note.edit" : "lens.note", { size: 15, class: "lens-icon", onclick: () => toNote() }),
      existing ? iconButton("trash", "lens.remove", { size: 15, class: "lens-icon", onclick: () => removeHighlight() }) : iconButton("copy", "lens.copy", { size: 15, class: "lens-icon", onclick: () => copyQuote() })
    );
    const actionRow = h("div.lens-actionrow", acts, h("span.lens-sep"), colors, h("span.lens-sep"), tools);

    const starters = h("div.lens-starters");
    [1, 2, 3].forEach((i, k) => {
      const key = `lens.start.${short ? "word" : "pass"}.${i}`;
      const b = h("button.lens-starter", { type: "button", style: { "--i": k } }, tx("span", key));
      b.addEventListener("click", () => run("ask", t(key)));
      starters.appendChild(b);
    });

    const noteArea = txAttr(h("textarea.lens-notearea.serif", { rows: 1, maxLength: 4000 }), { placeholder: "lens.note.ph", "aria-label": "lens.note.ph" });
    const noteRow = h("form.lens-noterow", noteArea, h("div.lens-notefoot", tx("span", "lens.note.hint"), iconButton("check", "lens.note.keep", { size: 15, class: "lens-send", type: "submit" })));

    // An existing note is shown above the tools, as it would be read.
    const noteShown = existing?.note ? h("button.lens-noteshown.serif", { type: "button", onclick: () => toNote() }, existing.note) : null;

    const box = h("div.lens-box", noteShown, askRow, actionRow, starters, noteRow);
    const arrow = h("span.lens-arrow", { "aria-hidden": "true" });
    const root = h("div.lens", { role: "dialog" }, box, arrow);

    askRow.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (q) run("ask", q);
    });
    input.addEventListener("focus", () => lens && lens.mode === "actions" && toAsk());
    input.addEventListener("input", () => root.classList.toggle("has-text", !!input.value.trim()));
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      consume(e);
      close();
    });
    noteRow.addEventListener("submit", (e) => {
      e.preventDefault();
      saveNote();
      close();
    });
    noteArea.addEventListener("keydown", (e) => {
      // Return keeps the remark (Shift-Return is a new line in it); Escape leaves things as they were.
      const keep = e.key === "Enter" && !e.shiftKey && !isComposing(e);
      if (!keep && e.key !== "Escape") return;
      if (keep) {
        e.preventDefault();
        saveNote();
      } else consume(e);
      close();
    });
    autoGrow(noteArea, 168);
    // Pressing on the lens must not clear the selection it is about.
    root.addEventListener("mousedown", (e) => {
      if (!e.target.closest("input, textarea")) e.preventDefault();
    });
    parts = { input, noteArea, box, arrow, starters, actionRow };
    return root;
  }

  function open(next) {
    const fresh = !el;
    lens = next;
    lastX = null;
    el?.remove();
    el = build();
    el.dataset.mode = lens.mode;
    document.getElementById("layers").appendChild(el);
    place();
    if (fresh) el.classList.add("is-entering");
    R.setState({ activeHighlight: lens.highlightId || null });
    if (lens.mode === "note") {
      parts.noteArea.value = (lens.highlightId && highlightOf(lens.highlightId)?.note) || "";
      parts.noteArea.dispatchEvent(new Event("input"));
      focusEnd(parts.noteArea);
    }
  }

  function close(clearSelection = true) {
    if (!lens) return;
    lens = null;
    const old = el;
    el = null;
    parts = null;
    if (old) {
      old.classList.add("is-leaving");
      setTimeout(() => old.remove(), reducedMotion() ? 0 : 130);
    }
    R.setPending(null);
    R.setState({ activeHighlight: null });
    if (clearSelection) getSelection()?.removeAllRanges();
  }

  const focusEnd = (field) => {
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  };

  /* ── where it sits ── */

  function place(keepX = false) {
    if (!lens || !el) return;
    const sel = getSelection();
    const live = lens.mode === "actions" && !lens.highlightId && sel && sel.rangeCount > 0 && !sel.isCollapsed;
    let rows = R.anchoring.lineRects(lens.anchor);
    if (live && !rows.length) rows = [...sel.getRangeAt(0).getClientRects()].filter((r) => r.width > 0);
    if (!rows.length) return;
    const first = rows[0];
    const last = rows[rows.length - 1];
    const w = el.offsetWidth;
    const ht = el.offsetHeight;
    const left = Math.min(...rows.map((r) => r.left));
    const right = Math.max(...rows.map((r) => r.right));
    const centre = rows.length > 1 ? (left + right) / 2 : (first.left + first.right) / 2;
    const above = first.top - ht - 12;
    let below = above < 66;
    let y = below ? last.bottom + 12 : above;
    if (below && y + ht > innerHeight - 10) {
      // A selection too tall for either: the lens goes above after all, lying over its first lines.
      below = false;
      y = Math.max(66, above);
    }
    const ideal = keepX && lastX !== null ? lastX : centre - w / 2;
    lastX = ideal;
    const x = clamp(ideal, 12, innerWidth - w - 12);
    const pointAt = below ? (last.left + last.right) / 2 : rows.length > 1 ? centre : (first.left + first.right) / 2;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    el.dataset.below = below ? "1" : "0";
    const ax = clamp(pointAt - x, 20, w - 20);
    parts.arrow.style.left = `${ax}px`;
    el.style.setProperty("--ox", `${ax}px`);
    // Off screen with its passage: hidden, not closed, so scrolling back finds it again.
    el.classList.toggle("is-away", last.bottom < 52 || first.top > innerHeight - 8);
  }

  /* ── modes ── */

  function toAsk() {
    if (!lens || lens.mode === "ask") return;
    lens.mode = "ask";
    el.dataset.mode = "ask";
    if (!lens.highlightId) R.setPending(lens.anchor);
    getSelection()?.removeAllRanges();
    if (document.activeElement !== parts.input) focusEnd(parts.input);
    requestAnimationFrame(() => place(true));
  }

  function toNote() {
    if (!lens) return;
    lens.mode = "note";
    el.dataset.mode = "note";
    if (!lens.highlightId) R.setPending(lens.anchor);
    getSelection()?.removeAllRanges();
    parts.noteArea.value = (lens.highlightId && highlightOf(lens.highlightId)?.note) || "";
    parts.noteArea.dispatchEvent(new Event("input"));
    focusEnd(parts.noteArea);
    requestAnimationFrame(() => place(true));
  }

  /* ── what it does ── */

  function run(action, question) {
    if (!lens) return;
    const anchor = lens.anchor;
    close();
    R.ask({ anchor, action, question });
  }

  function highlight(color) {
    if (!lens) return;
    if (color !== SETTINGS.marker) setSettings({ marker: color });
    const existing = lens.highlightId ? highlightOf(lens.highlightId) : null;
    if (existing) Marks.patchHighlight(existing.id, { color });
    else R.addHighlight({ anchor: lens.anchor, color });
    close();
  }

  function removeHighlight() {
    if (!lens?.highlightId) return;
    const id = lens.highlightId;
    close();
    Marks.removeHighlight(id);
  }

  /**
   * Saves the reader's own remark. It goes on the highlight the lens was opened from, or else a
   * new highlight is made to carry it. Clearing the box takes a remark off again.
   */
  function saveNote() {
    if (!lens || lens.mode !== "note") return;
    const note = parts.noteArea.value.trim() || undefined;
    const mark = lens.highlightId ? highlightOf(lens.highlightId) : null;
    if (!mark) {
      if (note) R.addHighlight({ anchor: lens.anchor, color: SETTINGS.marker, note });
    } else if ((mark.note || undefined) !== note) Marks.patchHighlight(mark.id, { note });
  }

  async function copyQuote() {
    if (!lens) return;
    const n = R.ix.numbers.get(lens.anchor.start.b);
    const title = R.ix.article.title;
    const text = LANG === "zh" ? `“${lens.anchor.quote}”（${title ? `《${title}》` : ""}${n ? `${title ? "，" : ""}¶${n}` : ""}）` : `“${lens.anchor.quote}” (${[title, n ? `¶${n}` : ""].filter(Boolean).join(", ")})`;
    if (await copyText(text.replace(/[（(][)）]$/, ""))) toast(t("ui.copied"));
    close();
  }

  /* ── reading the selection ── */

  function evaluate() {
    if (lens?.mode === "ask" || lens?.mode === "note") return;
    const a = R.anchoring.fromSelection();
    if (a) {
      // The same passage, still selected: leave the lens as it is.
      if (lens && !lens.highlightId && lens.anchor.quote === a.quote && lens.anchor.start.b === a.start.b && lens.anchor.start.o === a.start.o) return place(true);
      open({ anchor: a, mode: "actions" });
    } else if (lens && !lens.highlightId) close(false);
  }

  sc.on(
    document,
    "pointerdown",
    (e) => {
      if (el?.contains(e.target)) return;
      dragging = R.el.body.contains(e.target);
      // A remark in the middle of being written is not lost by pressing somewhere else: it is saved as it stands.
      if (lens?.mode === "note") saveNote();
      if (lens && (lens.mode !== "actions" || lens.highlightId)) close(false);
    },
    true
  );
  sc.on(
    document,
    "pointerup",
    () => {
      if (!dragging) return;
      dragging = false;
      clearTimeout(timer);
      released = true;
      timer = setTimeout(() => {
        released = false;
        evaluate();
      }, 10);
    },
    true
  );
  sc.on(document, "selectionchange", () => {
    // The browser may report the finished selection just after the button is let go. The look
    // that the release has already arranged is the one that counts; it must not be put off.
    if (dragging || released) return;
    clearTimeout(timer);
    timer = setTimeout(evaluate, 140);
  });
  const onMove = rafThrottle(() => place(true));
  sc.on(window, "scroll", onMove, { passive: true });
  sc.on(window, "resize", onMove);

  // With text selected, typing anything starts a question. Focus moves to the box during the
  // key press itself, so the character (or an input method's composition) lands in it unaided.
  sc.on(
    window,
    "keydown",
    (e) => {
      if (!lens || lens.mode !== "actions" || withModifier(e) || typingIn(e.target)) return;
      // A character, or the first key of an input method's composition.
      const typed = (e.key.length === 1 && e.key !== " ") || e.key === "Process" || e.keyCode === 229;
      if (e.key === "Escape") {
        consume(e);
        close();
      } else if (e.key === "Enter") {
        e.preventDefault();
        toAsk();
      } else if (typed) {
        e.stopPropagation();
        toAsk();
      }
    },
    true
  );

  return {
    /** Opens on an existing highlight: to recolour it, note on it, remove it, or ask about it. */
    openHighlight(hl, { note = false } = {}) {
      getSelection()?.removeAllRanges();
      open({ anchor: hl.anchor, mode: "actions", highlightId: hl.id });
      if (note) toNote();
    },
    /** Opens on a passage chosen some other way (a whole paragraph, from its number). */
    openOn(anchor) {
      R.anchoring.select(anchor);
      open({ anchor, mode: "actions" });
    },
    close,
    isOpen: () => !!lens,
    contains: (node) => !!el && el.contains(node),
    relabel() {
      if (lens && el) {
        const mode = lens.mode;
        open({ ...lens });
        el.dataset.mode = mode;
      }
    },
    destroy() {
      clearTimeout(timer);
      sc.dispose();
      el?.remove();
      el = null;
      lens = null;
    },
  };
}
