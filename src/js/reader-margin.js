// The margin: every note beside the passage it is about. The open note sits exactly level with
// its passage, and the rest make room for it above and below without ever overlapping. Where
// several passages crowd together, closed notes shrink to one line each, like a list.
//
// In a narrow window there is no room beside the text, so the same notes become a list in a
// drawer (the reader decides which with R.wide()).

L({
  "gloss.whole": ["全文", "Whole text"],
  "gloss.follow.ph": ["追问…", "Ask a follow-up…"],
  "gloss.searching": ["正在联网搜索", "Searching the web"],
  "gloss.thinking": ["正在读", "Reading"],
  "gloss.copy": ["复制", "Copy"],
  "gloss.retry": ["重写这条回答", "Write this answer again"],
  "gloss.delete": ["删除批注", "Delete note"],
  "gloss.collapse": ["收起", "Collapse"],
  "gloss.stop": ["停止", "Stop"],
  "gloss.send": ["发送", "Send"],
  "gloss.deleted": ["批注已删除", "Note deleted"],
  "gloss.truncated": ["回答到长度上限，被截断了。", "The answer reached the length limit and was cut off."],
  "gloss.stopped": ["已停止。", "Stopped."],
  "gloss.setup": ["去设置", "Open settings"],
  "gloss.connect": ["连接模型服务", "Connect a model"],
  "gloss.again": ["再试一次", "Try again"],
  "gloss.show": ["在文中显示", "Show in the text"],
  "gloss.followups": ["追问 {n}", "{n} more"],
  "gloss.sources": ["来源", "Sources"],
  "margin.empty.title": ["这里是页边。", "This is the margin."],
  "margin.empty.body": ["选中正文里的任意一段，直接打字提问，回答就写在这里。", "Select any passage and just start typing. The answer is written here."],
  "note.yours": ["你的笔记", "Your note"],
});

// Pixels left between two notes in the margin. Two folded notes, a line each, need far less.
const MARGIN_GAP = 14;
const MARGIN_GAP_MINI = 3;
// Passages that begin within this many pixels of one another are crowded: their notes fold.
const MARGIN_CROWD = 84;

/**
 * Works out where each note goes: [{ id, want, h, mini }], in the order of `want` (the height
 * of the note's passage), in; a top for each, out. One note holds its ground, the open one, or
 * failing that the first, and every other note moves just far enough not to touch its neighbour.
 */
function placeNotes(items, activeId) {
  const tops = items.map((item) => item.want);
  if (!items.length) return tops;
  const spacing = (upper, lower) => (upper.mini && lower.mini ? MARGIN_GAP_MINI : MARGIN_GAP);
  /** The highest that note `i` can start and still clear the note above it. */
  const floorOf = (i) => tops[i - 1] + items[i - 1].h + spacing(items[i - 1], items[i]);
  /** The lowest that note `i` can start and still clear the note below it. */
  const ceilingOf = (i) => tops[i + 1] - spacing(items[i], items[i + 1]) - items[i].h;
  const settleDownFrom = (first) => {
    for (let i = first; i < items.length; i++) tops[i] = Math.max(tops[i], floorOf(i));
  };

  const held = Math.max(0, items.findIndex((item) => item.id === activeId));
  tops[held] = Math.max(0, tops[held]);
  settleDownFrom(held + 1);
  for (let i = held - 1; i >= 0; i--) tops[i] = Math.min(tops[i], ceilingOf(i));
  // Notes pushed up past the head of the column: the stack starts at the head instead, and
  // everything under it gives way, the note that was holding its ground included.
  if (tops[0] < 0) {
    tops[0] = 0;
    settleDownFrom(1);
  }
  return tops;
}

function createMargin(R) {
  const col = R.el.margin;
  const leader = R.el.leader;
  /** id → { el, kind: "gloss" | "note", open, mini, top, placed, views, update, destroy } */
  const cards = new Map();
  let raf = 0;
  let empty = null;
  const ro = new ResizeObserver(() => schedule());

  const schedule = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      layout();
    });
  };

  /* ── a note written by the model ── */

  function glossCard(id) {
    const el = h("article.gloss", { dataset: { gloss: id } });
    const card = { id, kind: "gloss", el, open: false, mini: false, top: null, placed: false, turnEls: [], views: [], built: "" };

    const label = (g) => (g.anchor ? t(`act.${g.action}`) : t("gloss.whole"));
    /** The paragraphs a note is about, as a label ("¶4", "¶4–6"), and the block to go to when the label is pressed. */
    const whereOf = (g) => {
      const bid = g.anchor ? g.anchor.start.b : g.at;
      const first = R.ix.numbers.get(bid);
      if (first === undefined) return null;
      const last = g.anchor && R.ix.numbers.get(g.anchor.end.b);
      return { bid, text: last && last !== first ? `¶${first}–${last}` : `¶${first}` };
    };

    /** What a turn shows before, instead of, or under its answer. */
    function turnState(g, turn, isLast) {
      const out = [];
      if (turn.streaming && !turn.content) {
        out.push(h("div.turn-wait", h("span.dots", h("i"), h("i"), h("i")), turn.searching ? tx("span", "gloss.searching") : tx("span", "gloss.thinking"), turn.searching && turn.queries?.length ? h("span.turn-queries", turn.queries.slice(0, 2).join(" · ")) : null));
      } else if (turn.streaming && turn.searching) out.push(h("div.turn-wait", h("span.dots", h("i"), h("i"), h("i")), tx("span", "gloss.searching")));
      if (turn.error) {
        const row = h("div.turn-error", h("p", errorText(turn.error)));
        const actions = h("div.turn-error-actions");
        if (errorNeedsSetup(turn.error)) actions.appendChild(button(turn.error.code === "no-key" ? "gloss.connect" : "gloss.setup", { variant: "accent", size: "sm", onclick: () => openSettings("service") }));
        if (isLast && turn.error.code !== "no-key") actions.appendChild(button("gloss.again", { variant: "ghost", size: "sm", icon: "retry", onclick: () => Ask.retry(R.ix, g.id) }));
        if (actions.childNodes.length) row.appendChild(actions);
        out.push(row);
      }
      if (!turn.streaming && turn.truncated) out.push(tx("p.turn-note", "gloss.truncated"));
      if (!turn.streaming && turn.stopped) out.push(tx("p.turn-note", "gloss.stopped"));
      return out;
    }

    function buildOpen(g) {
      clear(el);
      card.turnEls = [];
      card.views = [];
      const w = whereOf(g);
      const top = h(
        "header.gloss-top",
        h("span.gloss-label", label(g)),
        w ? txAttr(h("button.cite.gloss-where", { type: "button", onclick: (e) => (e.stopPropagation(), R.jumpToBlock(w.bid)) }, w.text), { "data-tip": "gloss.show" }) : null,
        h("span.gloss-space"),
        iconButton("close", "gloss.collapse", { size: 15, class: "gloss-close", kbd: "Esc", onclick: (e) => (e.stopPropagation(), R.setState({ active: null })) })
      );
      el.appendChild(top);
      if (g.anchor) {
        const q = h("blockquote.gloss-quote.serif", { lang: R.el.root.dataset.script === "cjk" ? "zh" : "en", onclick: () => R.jumpToBlock(g.anchor.start.b) }, g.anchor.quote.replace(/\s*\n+\s*/g, " "));
        el.appendChild(q);
      }
      if (g.action === "ask" && g.question) el.appendChild(h("p.gloss-question", g.question));
      const turns = h("div.turns");
      g.turns.forEach((turn, i) => {
        if (turn.role === "user") {
          const q = h("div.turn.turn-q", icon("chev-right", 12), h("p", turn.content));
          turns.appendChild(q);
          card.turnEls.push(q);
          card.views.push(null);
          return;
        }
        const body = h("div.answer.serif");
        const extra = h("div.turn-extra");
        const wrap = h("div.turn.turn-a", body, extra);
        turns.appendChild(wrap);
        card.turnEls.push(wrap);
        card.views.push({ body, extra, view: answerView(body, R), shown: null });
      });
      el.appendChild(turns);

      // Follow-up: always there on an open note, so asking again is one click and a few words.
      const input = txAttr(h("textarea.gloss-input", { rows: 1, maxLength: 2000 }), { placeholder: "gloss.follow.ph", "aria-label": "gloss.follow.ph" });
      const send = iconButton("send", "gloss.send", { size: 15, class: "gloss-send", type: "submit" });
      const stop = iconButton("stop", "gloss.stop", { size: 15, class: "gloss-stop", onclick: () => Ask.stop(g.id) });
      const form = h("form.gloss-follow", input, send, stop);
      const fit = autoGrow(input, 120);
      const submit = () => {
        const q = input.value.trim();
        if (!q || Ask.isBusy(g.id)) return;
        input.value = "";
        fit();
        Ask.followUp(R.ix, g.id, q);
      };
      form.addEventListener("submit", (e) => (e.preventDefault(), submit()));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !isComposing(e)) {
          e.preventDefault();
          submit();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          input.blur();
          R.setState({ active: null });
        }
      });
      input.addEventListener("input", () => form.classList.toggle("has-text", !!input.value.trim()));
      el.appendChild(form);
      card.input = input;
      card.form = form;

      card.foot = h("footer.gloss-foot");
      el.appendChild(card.foot);
    }

    function fillFoot(g) {
      const last = [...g.turns].reverse().find((x) => x.role === "assistant");
      const model = last?.model ? `${PROVIDERS[last.provider]?.name || ""} · ${last.model}`.replace(/^ · /, "") : "";
      replace(
        card.foot,
        h("span.gloss-model", model),
        last?.usage ? usageLabel(last.usage) : null,
        h("span.gloss-space"),
        iconButton("copy", "gloss.copy", { size: 15, onclick: () => copyGloss(g.id) }),
        iconButton("retry", "gloss.retry", { size: 15, onclick: () => Ask.retry(R.ix, g.id), disabled: Ask.isBusy(g.id) }),
        iconButton("trash", "gloss.delete", { size: 15, onclick: () => removeGloss(g.id) })
      );
    }

    function updateOpen(g) {
      const shape = `open:${g.turns.map((x) => x.role[0]).join("")}:${LANG}`;
      if (card.built !== shape) {
        buildOpen(g);
        card.built = shape;
      }
      g.turns.forEach((turn, i) => {
        const v = card.views[i];
        if (!v) return;
        const sig = `${turn.content.length}:${turn.streaming ? 1 : 0}:${turn.sources?.length || 0}:${turn.searching ? 1 : 0}:${turn.error?.code || ""}:${turn.truncated ? 1 : 0}:${turn.stopped ? 1 : 0}:${turn.queries?.length || 0}`;
        if (v.shown === sig) return;
        v.shown = sig;
        v.view.update(turn.content, { sources: turn.sources || [], streaming: !!turn.streaming && !!turn.content });
        v.body.hidden = !turn.content;
        const isLast = i === g.turns.length - 1;
        replace(v.extra, turnState(g, turn, isLast), !turn.streaming && turn.sources?.length ? sourcesList(turn.sources) : null);
      });
      const busy = g.turns.some((x) => x.streaming);
      card.form.classList.toggle("is-busy", busy);
      fillFoot(g);
    }

    function updateClosed(g) {
      const first = g.turns[0];
      const follow = Math.floor((g.turns.length - 1) / 2);
      const w = whereOf(g);
      const title = h("p.gloss-title");
      if (g.action === "ask" && g.question) title.appendChild(document.createTextNode(g.question));
      else {
        title.appendChild(h("span.gloss-label", label(g)));
        if (g.anchor) title.appendChild(h("span.gloss-quoted", ` ${g.anchor.quote.replace(/\s*\n+\s*/g, " ")}`));
      }
      let gist;
      const busy = g.turns.some((x) => x.streaming);
      if (first.error && !first.content) gist = h("p.gloss-gist.is-error", errorText(first.error));
      else if (!first.content) gist = h("p.gloss-gist.is-wait", h("span.dots", h("i"), h("i"), h("i")), first.searching ? tx("span", "gloss.searching") : tx("span", "gloss.thinking"));
      else gist = h("p.gloss-gist.serif", keyLine(first.content));
      replace(el, h("div.gloss-row", title, follow > 0 ? h("span.gloss-more.num", `+${follow}`) : null, w ? h("span.gloss-at.num", w.text) : null), gist);
      el.classList.toggle("is-busy", busy);
      card.built = "closed";
      card.views = [];
    }

    card.update = () => {
      const g = Marks.gloss(id);
      if (!g) return;
      const open = R.state.active === id;
      const changed = open !== card.open;
      card.open = open;
      el.classList.toggle("is-open", open);
      el.classList.toggle("is-collapsed", !open);
      el.classList.toggle("is-mini", !open && card.mini);
      el.classList.toggle("is-hover", R.state.hover === id && !open);
      if (open) {
        el.removeAttribute("role");
        el.removeAttribute("tabindex");
        updateOpen(g);
      } else {
        el.setAttribute("role", "button");
        el.tabIndex = 0;
        updateClosed(g);
      }
      if (changed && open && !reducedMotion()) {
        // The note opens like a sheet of paper being laid down.
        el.animate([{ opacity: 0.6, clipPath: "inset(0 0 60% 0 round 14px)" }, { opacity: 1, clipPath: "inset(0 0 0 0 round 14px)" }], { duration: 380, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      }
    };

    el.addEventListener("click", (e) => {
      if (card.open) return;
      e.stopPropagation();
      R.setState({ active: id });
    });
    el.addEventListener("keydown", (e) => {
      if (card.open || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      R.setState({ active: id });
    });
    el.addEventListener("pointerenter", () => R.setState({ hover: id }));
    el.addEventListener("pointerleave", () => R.state.hover === id && R.setState({ hover: null }));
    return card;
  }

  /* ── a note written by the reader, on one of their highlights ── */

  function noteCard(id) {
    const el = txAttr(h("button.mnote", { type: "button", dataset: { note: id } }), { "data-tip": "note.yours" });
    el.dataset.tipSide = "left";
    const card = { id, kind: "note", el, open: false, mini: false, top: null, placed: false };
    /** The highlight this note was written on, while it still exists. */
    const marked = () => Marks.highlights.find((mark) => mark.id === id);
    card.update = () => {
      const mark = marked();
      if (!mark) return;
      el.dataset.c = mark.color || "yellow";
      replace(el, h("span.mnote-text.serif", mark.note));
      el.classList.toggle("is-active", R.state.activeHighlight === id);
    };
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const mark = marked();
      if (mark) R.openHighlight(mark, { note: true });
    });
    return card;
  }

  /* ── actions on a note ── */

  async function copyGloss(id) {
    const g = Marks.gloss(id);
    if (!g) return;
    const body = g.turns
      .filter((x) => x.content)
      .map((x) => (x.role === "user" ? `Q: ${x.content}` : plainAnswer(x.content)))
      .join("\n\n");
    const head = g.anchor ? `“${g.anchor.quote}”\n\n` : g.question ? `Q: ${g.question}\n\n` : "";
    if (await copyText(head + body)) toast(t("ui.copied"));
  }

  function removeGloss(id) {
    const g = Marks.gloss(id);
    if (!g) return;
    Ask.stop(id);
    if (R.state.active === id) R.setState({ active: null });
    Marks.removeGloss(id);
    toast(t("gloss.deleted"), {
      action: t("ui.undo"),
      duration: 6000,
      onAction: () => Marks.addGloss({ ...g, turns: g.turns.map((x) => ({ ...x, streaming: false, searching: false })) }),
    });
  }

  /* ── keeping the column in step ── */

  function sync() {
    const want = new Map();
    for (const g of Marks.glosses) want.set(g.id, "gloss");
    for (const hl of Marks.highlights) if (hl.note) want.set(hl.id, "note");
    for (const [id, card] of cards) {
      if (want.get(id) === card.kind) continue;
      ro.unobserve(card.el);
      card.el.remove();
      cards.delete(id);
    }
    for (const [id, kind] of want) {
      if (cards.has(id)) continue;
      const card = kind === "gloss" ? glossCard(id) : noteCard(id);
      cards.set(id, card);
      col.appendChild(card.el);
      ro.observe(card.el);
    }
    for (const card of cards.values()) card.update();
    if (!cards.size && !empty) {
      empty = h("div.margin-empty", tx("p.margin-empty-title", "margin.empty.title"), tx("p", "margin.empty.body"));
      col.appendChild(empty);
    } else if (cards.size && empty) {
      empty.remove();
      empty = null;
    }
    layout();
  }

  /** One note changed (an answer is streaming in): redraw just that one. */
  function updateOne(id) {
    cards.get(id)?.update();
  }

  /**
   * Where a note would like to sit (`want`) and where the line that ties it to its passage
   * begins (`anchorX`, `anchorY`), all measured from the head of the column. Null when the
   * passage cannot be found on the page.
   */
  function wantOf(card, base) {
    const besideLine = (line) => line && { want: line.top - base - 5, anchorY: (line.top + line.bottom) / 2 - base, anchorX: line.right };
    if (card.kind !== "gloss") {
      const mark = Marks.highlights.find((x) => x.id === card.id);
      return (mark && besideLine(R.anchoring.firstRect(mark.anchor))) || null;
    }
    const g = Marks.gloss(card.id);
    if (!g) return null;
    if (g.anchor) return besideLine(R.anchoring.firstRect(g.anchor)) || null;
    // A note on the whole text goes by the paragraph the reader had reached when asking.
    const block = g.at ? R.blockEl(g.at) : null;
    if (!block) return null;
    const head = block.getBoundingClientRect().top - base;
    return { want: head - 2, anchorY: head + 13, anchorX: null };
  }

  function layout() {
    const wide = R.wide();
    col.classList.toggle("is-list", !wide);
    if (!wide) {
      // A list in reading order; no positions to work out.
      const order = [...cards.values()].sort((a, b) => R.orderOf(a.id) - R.orderOf(b.id));
      for (const card of order) {
        card.el.style.transform = "";
        card.el.style.visibility = "";
        if (card.mini) {
          card.mini = false;
          card.update();
        }
        col.appendChild(card.el);
      }
      col.style.minHeight = "";
      clear(leader);
      if (empty) empty.style.top = "";
      return;
    }
    const base = col.getBoundingClientRect().top;
    const activeId = R.state.active ?? (R.state.activeHighlight && cards.has(R.state.activeHighlight) ? R.state.activeHighlight : null);
    const items = [];
    for (const card of cards.values()) {
      const w = wantOf(card, base);
      if (!w) {
        card.el.style.visibility = "hidden";
        continue;
      }
      items.push({ id: card.id, card, ...w, created: R.createdOf(card.id), h: 0, mini: false });
    }
    items.sort((one, other) => one.want - other.want || one.created - other.created);
    // Whether a note folds is decided by how near its passage is to its neighbours' passages and
    // by nothing else. Were it decided by the notes' own heights, folding one would change the
    // answer, and the margin could flicker between the two.
    let relaid = false;
    const crowds = (item, neighbour) => !!neighbour && Math.abs(neighbour.want - item.want) < MARGIN_CROWD;
    items.forEach((item, i) => {
      item.mini = item.card.kind === "gloss" && item.id !== activeId && (crowds(item, items[i - 1]) || crowds(item, items[i + 1]));
      if (item.card.mini !== item.mini) {
        item.card.mini = item.mini;
        item.card.update();
        relaid = true;
      }
    });
    for (const it of items) it.h = it.card.el.offsetHeight;
    const tops = placeNotes(items, activeId);
    let height = 0;
    items.forEach((it, i) => {
      const top = Math.round(tops[i]);
      const el = it.card.el;
      // The first time, a note appears in its place; afterwards it glides when the layout changes.
      if (!it.card.placed) el.style.transition = "none";
      el.style.transform = `translateY(${top}px)`;
      el.style.visibility = "";
      if (!it.card.placed) {
        void el.offsetHeight;
        el.style.transition = "";
        it.card.placed = true;
      }
      it.card.top = top;
      it.anchorTop = top;
      height = Math.max(height, top + it.h);
    });
    col.style.minHeight = `${height + 48}px`;
    if (empty) {
      const first = R.el.body.querySelector("[data-n]");
      empty.style.top = `${first ? Math.max(0, first.getBoundingClientRect().top - base) : 0}px`;
    }
    drawLeaders(items, activeId);
    if (relaid) schedule();
  }

  /** A thin line from a passage to its note, for the open note and the one under the pointer. */
  function drawLeaders(items, activeId) {
    clear(leader);
    const lead = [activeId, R.state.hover && R.state.hover !== activeId ? R.state.hover : null].filter(Boolean);
    if (!lead.length) return;
    const box = leader.getBoundingClientRect();
    const colBox = col.getBoundingClientRect();
    for (const id of lead) {
      const it = items.find((x) => x.id === id);
      if (!it) continue;
      const y0 = it.anchorY + (colBox.top - box.top);
      const y1 = it.anchorTop + 20 + (colBox.top - box.top);
      const x0 = it.anchorX != null ? clamp(it.anchorX - box.left + 6, 0, box.width - 24) : 2;
      const x1 = box.width - 1;
      const mid = (x1 - x0) * 0.55;
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", `M ${x0} ${y0} C ${x0 + mid} ${y0}, ${x1 - mid} ${y1}, ${x1} ${y1}`);
      path.setAttribute("class", `leader-line${id === activeId ? " is-active" : ""}`);
      path.setAttribute("pathLength", "1");
      const dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", x0);
      dot.setAttribute("cy", y0);
      dot.setAttribute("r", "2.6");
      dot.setAttribute("class", `leader-dot${id === activeId ? " is-active" : ""}`);
      leader.append(path, dot);
    }
  }

  function focusFollowUp(id) {
    const card = cards.get(id);
    card?.input?.focus({ preventScroll: true });
  }

  /** The open note is brought into view when it would otherwise be off screen. */
  function reveal(id) {
    const card = cards.get(id);
    if (!card) return;
    const r = card.el.getBoundingClientRect();
    if (r.top < 70 || r.top > innerHeight - 140) card.el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  }

  /**
   * When an answer has finished and the foot of its note is below the window, the page moves up
   * just enough to show all of it, as long as the top of the note stays in view.
   */
  function settle(id) {
    const card = cards.get(id);
    if (!card || !card.open || !R.wide()) return;
    const r = card.el.getBoundingClientRect();
    const over = r.bottom - (innerHeight - 24);
    if (over <= 0 || r.top - over < 76) return;
    window.scrollBy({ top: over, behavior: reducedMotion() ? "auto" : "smooth" });
  }

  function destroy() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    for (const card of cards.values()) card.el.remove();
    cards.clear();
  }

  return { sync, updateOne, layout, schedule, focusFollowUp, reveal, settle, destroy, has: (id) => cards.has(id) };
}
