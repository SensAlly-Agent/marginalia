// Small tools everything else stands on. No framework: the page is built with h(), state changes
// travel over one event bus, and each part of the interface updates only what it owns.

const APP = { name: "Marginalia", nameZh: "眉批", version: "1.0.3", ns: "marginalia" };

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const uid = (prefix = "") => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((wake) => setTimeout(wake, ms));
const nextFrame = () => new Promise((drawn) => requestAnimationFrame(() => drawn()));
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Hyperscript. h("button.btn.primary", { onclick, title }, icon("plus"), "Add").
 * Text children become text nodes, never markup, so nothing a model or a pasted page says can
 * turn into HTML.
 */
function h(spec, props, ...children) {
  let tag = "div";
  let id = "";
  const classes = [];
  spec.replace(/([.#]?)([^.#]+)/g, (_, kind, name) => {
    if (kind === ".") classes.push(name);
    else if (kind === "#") id = name;
    else tag = name;
    return "";
  });
  const el = document.createElement(tag);
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(" ");
  if (props != null && (typeof props !== "object" || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  if (props) setProps(el, props);
  append(el, children);
  return el;
}

function setProps(el, props) {
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = el.className ? `${el.className} ${v}` : v;
    else if (k === "style" && typeof v === "object") for (const [p, val] of Object.entries(v)) p.startsWith("--") ? el.style.setProperty(p, val) : (el.style[p] = val);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "i18n") el.dataset.i18n = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "html") throw new Error("h(): raw HTML is not allowed");
    else if (k in el && !k.includes("-") && k !== "list" && k !== "form") {
      try {
        el[k] = v;
      } catch {
        el.setAttribute(k, v);
      }
    } else el.setAttribute(k, v === true ? "" : v);
  }
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false || c === true) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const clear = (el) => {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
};
const replace = (el, ...children) => append(clear(el), children);

/** One bus for the whole page. Listeners return an unsubscribe function. */
const bus = (() => {
  const map = new Map();
  return {
    on(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
      return () => map.get(type)?.delete(fn);
    },
    emit(type, data) {
      for (const fn of [...(map.get(type) ?? [])]) {
        try {
          fn(data);
        } catch (e) {
          console.error(`[bus:${type}]`, e);
        }
      }
    },
  };
})();

/** A scope collects listeners and timers so a view can drop them all when it leaves. */
function scope() {
  const offs = [];
  const s = {
    on(target, type, fn, opts) {
      if (typeof target === "string") {
        offs.push(bus.on(target, type));
        return s;
      }
      target.addEventListener(type, fn, opts);
      offs.push(() => target.removeEventListener(type, fn, opts));
      return s;
    },
    add(off) {
      offs.push(off);
      return s;
    },
    dispose() {
      while (offs.length) {
        try {
          offs.pop()();
        } catch (e) {
          console.error(e);
        }
      }
    },
  };
  return s;
}

function debounce(fn, ms = 160) {
  let t = 0;
  const d = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a) => {
    clearTimeout(t);
    fn(...a);
  };
  return d;
}

/** At most once per animation frame, with the latest arguments. */
function rafThrottle(fn) {
  let pending = false;
  let last;
  return (...a) => {
    last = a;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      fn(...last);
    });
  };
}

/** el.animate that respects reduced motion and resolves when done (or at once when skipped). */
function animate(el, keyframes, options = {}) {
  if (!el || !el.animate) return Promise.resolve();
  const opts = { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both", ...options };
  if (reducedMotion()) opts.duration = 1;
  const a = el.animate(keyframes, opts);
  return a.finished.then(
    () => {
      // Keep the end state only when asked; otherwise hand the element back to CSS.
      if (!options.keep) a.cancel();
    },
    () => {}
  );
}

/**
 * FLIP: measure, change the DOM, then play each element from where it was to where it is.
 * Used wherever things reorder (margin notes, shelf rows), so nothing ever jumps.
 */
function flip(elements, mutate, { duration = 420, easing = "cubic-bezier(0.16, 1, 0.3, 1)" } = {}) {
  const els = elements.filter(Boolean);
  const first = new Map(els.map((el) => [el, el.getBoundingClientRect()]));
  mutate();
  if (reducedMotion()) return;
  for (const el of els) {
    if (!el.isConnected) continue;
    const a = first.get(el);
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration, easing });
  }
}

/** Runs a DOM change inside a view transition when the browser has them. `kind` picks the CSS in base.css. */
function transition(kind, change, vars) {
  const root = document.documentElement;
  if (!document.startViewTransition || reducedMotion()) {
    change();
    return Promise.resolve();
  }
  root.dataset.vt = kind;
  if (vars) for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const vt = document.startViewTransition(() => change());
  const done = () => {
    if (root.dataset.vt === kind) delete root.dataset.vt;
  };
  vt.finished.then(done, done);
  // A transition overtaken by the next one is skipped, which rejects these; that is not an error.
  vt.ready.catch(() => {});
  vt.updateCallbackDone.catch(() => {});
  return vt.finished.catch(() => {});
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A stable, short hash for ids derived from content (FNV-1a, base36). */
function hash(str) {
  let x = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    x ^= str.charCodeAt(i);
    x = Math.imul(x, 0x01000193);
  }
  return (x >>> 0).toString(36);
}

/** Only http(s) links are ever made clickable. */
function safeUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}
const siteOf = (url) => {
  // The name a site goes by: its host, without the "www." that says nothing.
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // Not an address at all: there is no site to name.
  }
  return host.startsWith("www.") ? host.slice(4) : host;
};

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h("textarea", { value: text, style: { position: "fixed", opacity: "0" } });
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
    return ok;
  }
}

function downloadFile(name, text, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Safe for a file name on any system. */
const fileSafe = (s) => (s || "untitled").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "untitled";
