// Interface primitives shared by every view: buttons, tooltips, toasts, sheets, drawers, menus.
// Each returns plain DOM and cleans up after itself.

L({
  "ui.close": ["关闭", "Close"],
  "ui.cancel": ["取消", "Cancel"],
  "ui.ok": ["好", "OK"],
  "ui.copied": ["已复制", "Copied"],
  "ui.undo": ["撤销", "Undo"],
});

const layers = () => document.getElementById("layers");

/* ── buttons ── */

/** An icon-only button. `tip` is a translation key shown as its tooltip and accessible name. */
function iconButton(name, tip, props = {}) {
  const { size = 18, kbd, ...rest } = props;
  const el = h("button.icon-btn", { type: "button", ...rest }, icon(name, size));
  if (tip) {
    txAttr(el, { "data-tip": tip, "aria-label": tip });
    if (kbd) el.dataset.tipKbd = kbd;
  }
  return el;
}

/** A text button; `key` is a translation key. Variants: "primary", "accent", "ghost", "quiet". */
function button(key, { variant = "ghost", icon: ic, size, ...props } = {}) {
  return h(`button.btn.btn-${variant}${size ? `.btn-${size}` : ""}`, { type: "button", ...props }, ic ? icon(ic, 16) : null, tx("span", key));
}

/** A row of mutually exclusive choices. options: [{ value, key | label, icon }] */
function segmented(options, value, onChange, { label } = {}) {
  const el = h("div.seg", { role: "radiogroup" });
  if (label) txAttr(el, { "aria-label": label });
  const thumb = h("span.seg-thumb", { "aria-hidden": "true" });
  el.appendChild(thumb);
  const buttons = options.map((o) => {
    const b = h("button.seg-item", { type: "button", role: "radio", dataset: { value: String(o.value) } }, o.icon ? icon(o.icon, 15) : null, o.key ? tx("span", o.key) : o.label != null ? h("span", o.label) : null);
    if (o.tip) txAttr(b, { "data-tip": o.tip });
    b.addEventListener("click", () => {
      if (el.dataset.value === String(o.value)) return;
      set(o.value);
      onChange(o.value, b);
    });
    el.appendChild(b);
    return b;
  });
  const place = () => {
    const on = buttons.find((b) => b.dataset.value === el.dataset.value);
    if (!on || !on.offsetWidth) return;
    thumb.style.width = `${on.offsetWidth}px`;
    thumb.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  function set(v) {
    el.dataset.value = String(v);
    for (const b of buttons) b.setAttribute("aria-checked", String(b.dataset.value === String(v)));
    place();
  }
  set(value);
  // The thumb is measured, so it settles once the control is in the page and again if labels change length.
  new ResizeObserver(place).observe(el);
  el.set = set;
  return el;
}

function toggle(checked, onChange, labelKey) {
  const el = h("button.switch", { type: "button", role: "switch", "aria-checked": String(!!checked) }, h("span.switch-knob"));
  if (labelKey) txAttr(el, { "aria-label": labelKey });
  el.addEventListener("click", () => {
    const next = el.getAttribute("aria-checked") !== "true";
    el.setAttribute("aria-checked", String(next));
    onChange(next);
  });
  el.set = (v) => el.setAttribute("aria-checked", String(!!v));
  return el;
}

/* ── tooltips: one for the whole page, shown for anything with data-tip ── */

(() => {
  let tip = null;
  let target = null;
  let timer = 0;
  let lastHidden = 0;
  const hide = () => {
    clearTimeout(timer);
    if (tip) {
      tip.remove();
      tip = null;
      lastHidden = performance.now();
    }
    target = null;
  };
  const show = (el) => {
    const text = el.dataset.tip;
    if (!text || !el.isConnected) return;
    tip?.remove();
    // `data-tip-more` is a second, longer thing to say, set under the first: the passage of a
    // page under the page's name, where a short label alone would not do.
    const more = el.dataset.tipMore;
    tip = h("div.tip", { role: "tooltip" }, h("span", text), el.dataset.tipKbd ? h("kbd", el.dataset.tipKbd) : null, more ? h("span.tip-more", more) : null);
    if (more) tip.classList.add("has-more");
    layers().appendChild(tip);
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const ht = tip.offsetHeight;
    // Above the element when there is room for it there, below when there is not.
    const side = el.dataset.tipSide || (r.top > ht + 16 ? "top" : "bottom");
    let x = (r.left + r.right - w) / 2;
    let y = side === "top" ? r.top - ht - 8 : r.bottom + 8;
    if (side === "left") {
      x = r.left - w - 8;
      y = r.top + r.height / 2 - ht / 2;
    } else if (side === "right") {
      x = r.right + 8;
      y = r.top + r.height / 2 - ht / 2;
    }
    tip.style.left = `${clamp(x, 8, innerWidth - w - 8)}px`;
    tip.style.top = `${clamp(y, 8, innerHeight - ht - 8)}px`;
    tip.dataset.side = side;
  };
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const el = e.target.closest?.("[data-tip]");
    if (el === target) return;
    hide();
    if (!el) return;
    target = el;
    // The first tooltip waits; moving along a toolbar, the next ones appear at once.
    timer = setTimeout(() => show(el), performance.now() - lastHidden < 300 ? 60 : 520);
  });
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", hide, true);
  addEventListener("scroll", hide, { passive: true, capture: true });
  addEventListener("blur", hide);
})();

/* ── toasts ── */

function toast(message, { action, onAction, duration = 3200, tone } = {}) {
  let stack = $(".toasts", layers());
  if (!stack) stack = layers().appendChild(h("div.toasts", { role: "status", "aria-live": "polite" }));
  const el = h(`div.toast${tone ? `.is-${tone}` : ""}`, h("span.toast-text", message));
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    animate(el, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(8px) scale(0.97)" }], { duration: 180, easing: "ease-in", keep: true }).then(() => el.remove());
  };
  if (action) {
    el.appendChild(
      h("button.toast-action", { type: "button", onclick: () => (onAction?.(), close()) }, action)
    );
  }
  stack.appendChild(el);
  if (duration) setTimeout(close, duration);
  return close;
}

/* ── overlays: sheets (centred dialogs) and drawers (from the side) ── */

const overlayStack = [];

function openOverlay(kind, { content, label, onClose, className = "", dismissable = true } = {}) {
  const lastFocus = document.activeElement;
  const panel = h(`div.${kind}-panel${className ? `.${className.split(" ").join(".")}` : ""}`, { role: "dialog", "aria-modal": "true", tabIndex: -1 });
  if (label) panel.setAttribute("aria-label", label);
  append(panel, [content]);
  const scrim = h(`div.scrim.scrim-${kind}`, { dataset: { open: "0" } }, panel);
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    overlayStack.splice(overlayStack.indexOf(entry), 1);
    scrim.dataset.open = "0";
    document.removeEventListener("keydown", onKey, true);
    const finish = () => {
      scrim.remove();
      if (!overlayStack.length) document.documentElement.classList.remove("has-overlay");
      lastFocus?.focus?.({ preventScroll: true });
    };
    if (reducedMotion()) finish();
    else setTimeout(finish, kind === "drawer" ? 320 : 220);
    onClose?.(result);
  };
  const onKey = (e) => {
    if (overlayStack[overlayStack.length - 1] !== entry) return;
    if (e.key === "Escape" && dismissable) {
      consume(e);
      close();
    } else if (e.key === "Tab") {
      // Keep focus inside the open panel.
      const focusable = $$('a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])', panel).filter((x) => x.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  const entry = { close, panel };
  overlayStack.push(entry);
  scrim.addEventListener("pointerdown", (e) => {
    if (e.target === scrim && dismissable) close();
  });
  document.addEventListener("keydown", onKey, true);
  layers().appendChild(scrim);
  document.documentElement.classList.add("has-overlay");
  // Two frames, so the closed state is painted before the open one and the entrance animates.
  requestAnimationFrame(() => requestAnimationFrame(() => (scrim.dataset.open = "1")));
  const auto = panel.querySelector("[autofocus]") || panel;
  setTimeout(() => auto.focus({ preventScroll: true }), 30);
  return { close, panel, scrim };
}

const openSheet = (opts) => openOverlay("sheet", opts);
const openDrawer = (opts) => openOverlay("drawer", opts);

/** A standard sheet header: title, optional lead, and a close button. */
function sheetHead(titleKey, close, leadKey) {
  return h("header.sheet-head", h("div", tx("h2.sheet-title.serif", titleKey), leadKey ? tx("p.sheet-lead", leadKey) : null), iconButton("close", "ui.close", { onclick: () => close(), class: "sheet-close" }));
}

/** Asks before something that cannot be undone. Resolves true when confirmed. */
function confirmDialog({ title, body, confirm, danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const ok = h(`button.btn.btn-${danger ? "danger" : "primary"}`, { type: "button", autofocus: true, onclick: () => ((result = true), sheet.close()) }, confirm);
    const sheet = openSheet({
      className: "sheet-confirm",
      label: title,
      content: h("div.confirm", h("h2.confirm-title.serif", title), body ? h("p.confirm-body", body) : null, h("div.confirm-actions", h("button.btn.btn-ghost", { type: "button", onclick: () => sheet.close() }, t("ui.cancel")), ok)),
      onClose: () => resolve(result),
    });
  });
}

/* ── menus ── */

/**
 * A menu anchored to an element. items: [{ label, icon, onSelect, checked, danger } | "-" | { heading }]
 * Closes on choice, outside press, Escape or scroll.
 */
function openMenu(anchor, items, { align = "start", className = "" } = {}) {
  closeMenu();
  const menu = h(`div.menu${className ? `.${className}` : ""}`, { role: "menu" });
  for (const it of items) {
    if (it === "-") menu.appendChild(h("div.menu-rule"));
    else if (it.heading) menu.appendChild(h("div.menu-heading.caps", it.heading));
    else {
      const row = h(
        `button.menu-item${it.danger ? ".is-danger" : ""}${it.checked ? ".is-checked" : ""}`,
        {
          type: "button",
          role: "menuitem",
          onclick: () => {
            closeMenu();
            it.onSelect?.();
          },
        },
        it.icon ? icon(it.icon, 16) : null,
        h("span.menu-label", it.label),
        it.checked ? icon("check", 15, { class: "menu-check" }) : null,
        it.hint ? h("span.menu-hint", it.hint) : null
      );
      menu.appendChild(row);
    }
  }
  layers().appendChild(menu);
  const r = anchor.getBoundingClientRect();
  const w = menu.offsetWidth;
  const ht = menu.offsetHeight;
  const x = align === "end" ? r.right - w : align === "center" ? r.left + r.width / 2 - w / 2 : r.left;
  const below = r.bottom + 6 + ht < innerHeight - 8 || r.top < ht + 14;
  menu.style.left = `${clamp(x, 8, innerWidth - w - 8)}px`;
  menu.style.top = `${below ? r.bottom + 6 : r.top - ht - 6}px`;
  menu.style.transformOrigin = `${align === "end" ? "right" : "left"} ${below ? "top" : "bottom"}`;
  const off = scope();
  off.on(document, "pointerdown", (e) => !menu.contains(e.target) && closeMenu(), true);
  off.on(document, "keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      closeMenu();
      anchor.focus?.();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const rows = $$(".menu-item", menu);
      const i = rows.indexOf(document.activeElement);
      rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
    }
  }, true);
  off.on(window, "scroll", () => closeMenu(), { passive: true, capture: true });
  off.on(window, "resize", () => closeMenu());
  openMenu.current = { menu, off, anchor };
  anchor.setAttribute("aria-expanded", "true");
  return menu;
}
function closeMenu() {
  const cur = openMenu.current;
  if (!cur) return;
  openMenu.current = null;
  cur.off.dispose();
  cur.anchor.removeAttribute("aria-expanded");
  cur.menu.remove();
}

/** Grows a textarea with what is typed, up to a limit. */
function autoGrow(textarea, max = 160) {
  const fit = () => {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, max)}px`;
  };
  textarea.addEventListener("input", fit);
  requestAnimationFrame(fit);
  return fit;
}

/** True while a reader is composing with an input method (Chinese, Japanese): Enter must not send yet. */
const isComposing = (e) => e.isComposing || e.keyCode === 229;
/** A key pressed together with Command, Control or Option: a shortcut that is the browser's or the system's. */
const withModifier = (e) => e.metaKey || e.ctrlKey || e.altKey;
/** Whether a key was pressed somewhere the reader is typing: a box, a field, anything editable. */
const typingIn = (target) => !!target?.closest?.("input, textarea, select, [contenteditable]");
/** Takes a key press for the page's own use: the browser does nothing with it, and nothing else hears of it. */
function consume(e) {
  e.preventDefault();
  e.stopPropagation();
}
/** Plays an animation that hangs on a class from its start, even when it is already part of the way through. */
function replayClass(el, name, ms) {
  el.classList.remove(name);
  // Measuring the element makes the browser notice the class has gone before it is put back.
  el.getBoundingClientRect();
  el.classList.add(name);
  setTimeout(() => el.classList.remove(name), ms);
}
