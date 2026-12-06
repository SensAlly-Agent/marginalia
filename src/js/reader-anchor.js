// Places in a text, and the marks drawn on them.
//
// A place is written { b, o }: which block, and how many characters of that block's plain text
// come before it. An anchor is two places and the words between them: { start, end, quote }.
// Counting characters of the text, instead of pointing into the page, means an anchor outlives
// whatever changes the look of the page: the theme, the type size, the width of the window.
//
// Nothing is ever wrapped around the words. Highlights and underlines are separate shapes on a
// layer behind the text, so the rendered text stays exactly as it was made, the counts stay
// true, and a mark is free to move the way ink does when it is laid down.

/* ── counting characters in the page ── */

/** The text nodes inside an element, in reading order, each with the count of characters ahead of it. */
function textPieces(el) {
  const pieces = [];
  let ahead = 0;
  const visit = (parent) => {
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        pieces.push({ node: child, ahead });
        ahead += child.data.length;
      } else if (child.nodeType === 1) visit(child);
    }
  };
  visit(el);
  return pieces;
}

/** How many characters of an element's text lie before a position the browser reports inside it. */
function charsBefore(el, node, offset) {
  const pieces = textPieces(el);
  if (node.nodeType === 3) {
    const piece = pieces.find((x) => x.node === node);
    return piece ? piece.ahead + Math.min(offset, node.data.length) : 0;
  }
  // The position is a gap between an element's children: everything that ends before the gap counts.
  const next = node.childNodes[offset] || null;
  let count = 0;
  for (const piece of pieces) {
    const earlier = next ? next.compareDocumentPosition(piece.node) & Node.DOCUMENT_POSITION_PRECEDING : node.contains(piece.node) || node.compareDocumentPosition(piece.node) & Node.DOCUMENT_POSITION_PRECEDING;
    if (!earlier) break;
    count = piece.ahead + piece.node.data.length;
  }
  return count;
}

/** The reverse: where in the page the character count `chars` of an element's text falls. */
function positionAt(el, chars) {
  const pieces = textPieces(el);
  if (!pieces.length) return { node: el, offset: 0 };
  // The first piece that reaches the count, found by halving.
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pieces[mid].ahead + pieces[mid].node.data.length >= chars) hi = mid;
    else lo = mid + 1;
  }
  const piece = pieces[lo];
  return { node: piece.node, offset: clamp(chars - piece.ahead, 0, piece.node.data.length) };
}

/** A DOM range from one position to another, or null if the page refuses it. */
function rangeBetween(from, to) {
  const range = document.createRange();
  try {
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
  } catch {
    return null;
  }
  return range;
}

/* ── anchors ── */

/** Below zero when place p is earlier in the text than place q, above zero when later. */
function comparePlaces(p, q, order) {
  const blocksApart = (order.get(p.b) ?? 0) - (order.get(q.b) ?? 0);
  return blocksApart || p.o - q.o;
}

/**
 * An anchor cut into the part of each block it runs through, first block to last:
 * [{ id, from, to }]. Empty when either end names a block the text does not have.
 */
function stretches(anchor, ix) {
  const first = ix.order.get(anchor.start.b);
  const last = ix.order.get(anchor.end.b);
  if (first === undefined || last === undefined) return [];
  const out = [];
  for (let n = first; n <= last; n++) {
    const id = ix.article.blocks[n].id;
    out.push({ id, from: n === first ? anchor.start.o : 0, to: n === last ? anchor.end.o : (ix.texts.get(id) || "").length });
  }
  return out;
}

/** The words under an anchor. Where it crosses from one block to the next, a blank line stands between. */
function wordsUnder(anchor, ix) {
  return stretches(anchor, ix)
    .map(({ id, from, to }) => (ix.texts.get(id) || "").slice(from, to))
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Anchors for one text as it stands on the page. `textEls` gives, for each block that has
 * words to anchor to, the element that holds them; tables and bare pictures are not in it.
 */
function createAnchoring(root, ix, textEls) {
  const ids = ix.article.blocks.map((b) => b.id);
  const textOf = (id) => ix.texts.get(id) || "";
  const endOf = (id) => ({ b: id, o: textOf(id).length });
  const startOf = (id) => ({ b: id, o: 0 });

  /** Walking from block number `n` in one direction, the first block that has words. */
  function wordsFrom(n, step) {
    while (n >= 0 && n < ids.length) {
      if (textEls.has(ids[n])) return ids[n];
      n += step;
    }
    return null;
  }

  /** The place in the text that one end of a selection stands for. `side` is which end it is. */
  function placeOf(node, offset, side) {
    const host = node.nodeType === 1 ? node : node.parentElement;
    // What is printed under a passage as its translation is not the text, and anchors nothing.
    if (!host || host.closest(".blk-tr")) return null;
    const block = host.closest("[data-block]");
    if (!block || !root.contains(block)) return null;
    const id = block.dataset.block;
    const words = textEls.get(id);
    if (words?.contains(node)) return { b: id, o: charsBefore(words, node, offset) };
    // Beside the words rather than on them (the number in the margin, the space around a line):
    // the selection takes the block from its beginning, or up to its close.
    if (words) return side === "start" ? startOf(id) : endOf(id);
    // A table or a picture without a caption: the nearest words in the direction the selection runs.
    const near = wordsFrom(ix.order.get(id) ?? 0, side === "start" ? 1 : -1);
    return near && (side === "start" ? startOf(near) : endOf(near));
  }

  /** What the reader has selected, as an anchor. Null when the selection is empty or lies outside the text. */
  function fromSelection(sel = getSelection()) {
    const range = sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!range || !root.contains(range.commonAncestorContainer)) return null;
    let start = placeOf(range.startContainer, range.startOffset, "start");
    let end = placeOf(range.endContainer, range.endOffset, "end");
    if (!start || !end) {
      // An end that landed in the gap between two blocks: go by the blocks the selection passes over.
      const crossed = ids.filter((id) => textEls.has(id) && range.intersectsNode(textEls.get(id)));
      if (!crossed.length) return null;
      start ||= startOf(crossed[0]);
      end ||= endOf(crossed[crossed.length - 1]);
    }
    if (comparePlaces(start, end, ix.order) > 0) [start, end] = [end, start];
    // Dragged down as far as the first character of a later block, a selection holds none of
    // that block: it closes with the words above.
    if (end.o === 0 && end.b !== start.b) {
      const above = wordsFrom((ix.order.get(end.b) ?? 1) - 1, -1);
      if (above) end = endOf(above);
    }
    return trim({ start, end });
  }

  /** Pulls both ends in past any white space. An anchor left holding no words is no anchor: null. */
  function trim(anchor) {
    const within = anchor.start.b === anchor.end.b;
    const opening = textOf(anchor.start.b).slice(anchor.start.o, within ? anchor.end.o : undefined);
    const closing = textOf(anchor.end.b).slice(within ? anchor.start.o : 0, anchor.end.o);
    const tight = {
      start: { b: anchor.start.b, o: anchor.start.o + opening.length - opening.trimStart().length },
      end: { b: anchor.end.b, o: anchor.end.o - (closing.length - closing.trimEnd().length) },
    };
    tight.quote = wordsUnder(tight, ix).trim();
    return tight.quote ? tight : null;
  }

  /** An anchor over all the words of one block. */
  function ofBlock(id) {
    return textEls.has(id) ? trim({ start: startOf(id), end: endOf(id) }) : null;
  }

  /** The stretch of the page an anchor covers, worked out afresh from its counts each time it is wanted. */
  function toRange(anchor) {
    const first = textEls.get(anchor.start.b);
    const last = textEls.get(anchor.end.b);
    return first && last ? rangeBetween(positionAt(first, anchor.start.o), positionAt(last, anchor.end.o)) : null;
  }

  /**
   * One rectangle per line of text an anchor covers, in viewport coordinates. Measured block
   * by block, from text only, so a paragraph's own box is never mistaken for a line.
   */
  function lineRects(anchor) {
    const rows = [];
    for (const { id, from, to } of stretches(anchor, ix)) {
      const el = textEls.get(id);
      if (!el || to <= from) continue;
      const range = rangeBetween(positionAt(el, from), positionAt(el, to));
      if (!range) continue;
      const blockRows = [];
      // Chrome reports a raised initial's box above the paragraph it sits in; anything outside
      // the text's own box is not a line of it.
      const box = el.getBoundingClientRect();
      const rects = [...range.getClientRects()].filter((x) => x.width >= 0.5 && x.height >= 2 && x.bottom > box.top + 2 && x.top < box.bottom - 2);
      const lineH = Math.min(...rects.map((x) => x.height));
      for (const rect of rects) {
        // A raised initial is as tall as three lines; it stands alone instead of swallowing them.
        if (rect.height > lineH * 1.9) {
          blockRows.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, tall: true });
          continue;
        }
        const mid = rect.top + rect.height / 2;
        const row = blockRows.find((x) => !x.tall && mid > x.top && mid < x.bottom);
        if (row) {
          row.left = Math.min(row.left, rect.left);
          row.right = Math.max(row.right, rect.right);
          row.top = Math.min(row.top, rect.top);
          row.bottom = Math.max(row.bottom, rect.bottom);
        } else blockRows.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
      }
      blockRows.sort((x, y) => x.top - y.top || x.left - y.left);
      rows.push(...blockRows);
    }
    return rows;
  }

  /** The first line of an anchor, or the block itself for a note about the whole text. */
  function firstRect(anchor) {
    return lineRects(anchor)[0] || null;
  }

  /** Makes an anchor the browser's own selection. */
  function select(anchor) {
    const range = toRange(anchor);
    if (!range) return;
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /** Whether an anchor still names words this text has. */
  const valid = (anchor) => !!anchor && [anchor.start, anchor.end].every((place) => textEls.has(place.b) && place.o <= textOf(place.b).length);

  return { fromSelection, ofBlock, toRange, lineRects, firstRect, select, valid, trim };
}

/* ── the layer of marks behind the text ── */

/**
 * Draws what is marked: highlights, the underline of each note, and the words a question in
 * the making is about. `layer` fills the text column and sits behind it.
 */
function createMarksLayer(layer, anchoring) {
  /** id → { kind, anchor, color, rows (in layer coordinates), els } */
  const items = new Map();
  const drawn = new Set();
  let state = { active: null, hover: null, activeHighlight: null };

  function draw(item, fresh) {
    for (const el of item.els) el.remove();
    item.els = [];
    const base = layer.getBoundingClientRect();
    item.rows = anchoring.lineRects(item.anchor).map((r) => ({ left: r.left - base.left, top: r.top - base.top, width: r.right - r.left, height: r.bottom - r.top }));
    item.rows.forEach((r, i) => {
      const el = h(`div.mk.mk-${item.kind}`, { dataset: { id: item.id } });
      if (item.color) el.dataset.c = item.color;
      if (item.kind === "hl") {
        // A highlighter is a little shorter than the line and a little wider than the words.
        const inset = r.height * 0.07;
        Object.assign(el.style, { left: `${r.left - 2}px`, top: `${r.top + inset}px`, width: `${r.width + 4}px`, height: `${r.height - inset * 2}px` });
      } else Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      if (fresh) {
        el.classList.add("is-new");
        el.style.setProperty("--i", i);
        // Each line takes time in proportion to its length, so the stroke moves at one speed.
        el.style.setProperty("--d", `${clamp(Math.round(r.width * 0.55), 90, 340)}ms`);
        el.style.setProperty("--delay", `${item.rows.slice(0, i).reduce((acc, x) => acc + clamp(Math.round(x.width * 0.55), 90, 340) * 0.72, 0)}ms`);
      }
      layer.appendChild(el);
      item.els.push(el);
    });
    applyState(item);
  }

  function applyState(item) {
    const on = (item.kind === "gloss" && item.id === state.active) || (item.kind === "hl" && item.id === state.activeHighlight);
    const hover = item.kind === "gloss" && item.id === state.hover && !on;
    for (const el of item.els) {
      el.classList.toggle("is-active", on);
      el.classList.toggle("is-hover", hover);
    }
  }

  /** Brings the layer in line with what should be marked. `fresh` ids are drawn on, once. */
  function sync(list, fresh = new Set()) {
    const next = new Set(list.map((m) => m.id));
    for (const [id, item] of items) {
      if (next.has(id)) continue;
      for (const el of item.els) el.remove();
      items.delete(id);
      drawn.delete(id);
    }
    for (const m of list) {
      if (!anchoring.valid(m.anchor)) continue;
      const cur = items.get(m.id);
      const same = cur && cur.kind === m.kind && cur.color === m.color && cur.anchor.start.b === m.anchor.start.b && cur.anchor.start.o === m.anchor.start.o && cur.anchor.end.b === m.anchor.end.b && cur.anchor.end.o === m.anchor.end.o;
      if (same) continue;
      const item = { id: m.id, kind: m.kind, anchor: m.anchor, color: m.color, rows: [], els: cur?.els || [] };
      items.set(m.id, item);
      draw(item, fresh.has(m.id) && !drawn.has(m.id));
      drawn.add(m.id);
    }
  }

  /** Measures everything again: after a resize, a change of type size, or a picture loading. */
  function measure() {
    for (const item of items.values()) draw(item, false);
  }

  function setState(next) {
    const before = state;
    state = { ...state, ...next };
    for (const item of items.values()) {
      const touched = [before.active, before.hover, before.activeHighlight, state.active, state.hover, state.activeHighlight].includes(item.id);
      if (touched) applyState(item);
    }
  }

  /** What is marked under a point of the viewport: notes first, then highlights. */
  function hit(clientX, clientY) {
    const base = layer.getBoundingClientRect();
    const x = clientX - base.left;
    const y = clientY - base.top;
    const out = [];
    for (const item of items.values()) {
      if (item.kind === "pending") continue;
      if (item.rows.some((r) => x >= r.left - 1 && x <= r.left + r.width + 1 && y >= r.top - 1 && y <= r.top + r.height + 2)) out.push({ kind: item.kind, id: item.id });
    }
    return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "gloss" ? -1 : 1));
  }

  /** Where an item's first line is, in viewport coordinates. */
  function topOf(id) {
    const item = items.get(id);
    if (!item?.rows.length) return null;
    const base = layer.getBoundingClientRect();
    const r = item.rows[0];
    return { left: base.left + r.left, right: base.left + r.left + r.width, top: base.top + r.top, bottom: base.top + r.top + r.height };
  }

  return { sync, measure, setState, hit, topOf };
}
