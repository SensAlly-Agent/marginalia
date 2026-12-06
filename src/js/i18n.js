// Two languages, switched live. Strings are registered next to the code that uses them, as
// pairs: L({ "key": ["中文", "English"] }). Elements built with { i18n: "key" } retranslate
// themselves when the language changes; anything composed from several strings listens for "lang".

const STRINGS = { zh: Object.create(null), en: Object.create(null) };
let LANG = document.documentElement.dataset.lang === "en" ? "en" : "zh";

function L(pairs) {
  for (const [k, v] of Object.entries(pairs)) {
    STRINGS.zh[k] = v[0];
    STRINGS.en[k] = v[1];
  }
}

function t(key, vars) {
  let s = STRINGS[LANG][key];
  if (s == null) s = STRINGS.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : String(vars[k])));
  return s;
}

/** Applies translations to every marked element under root: text, and attributes listed as "title:key;placeholder:key". */
function translate(root = document) {
  for (const el of root.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll("[data-i18n-attr]")) {
    for (const part of el.dataset.i18nAttr.split(";")) {
      const [attr, key] = part.split(":");
      if (attr && key) el.setAttribute(attr.trim(), t(key.trim()));
    }
  }
}

function setLang(lang) {
  LANG = lang === "en" ? "en" : "zh";
  const root = document.documentElement;
  root.dataset.lang = LANG;
  root.lang = LANG === "zh" ? "zh-CN" : "en";
  translate();
  bus.emit("lang", LANG);
}

/** Shorthand for a translated text element: tx("span.label", "key"). */
const tx = (spec, key, props) => h(spec, { ...(props || {}), i18n: key }, t(key));
/** Marks attributes for retranslation and sets them now. */
function txAttr(el, map) {
  el.dataset.i18nAttr = Object.entries(map)
    .map(([a, k]) => `${a}:${k}`)
    .join(";");
  for (const [a, k] of Object.entries(map)) el.setAttribute(a, t(k));
  return el;
}

const isZh = () => LANG === "zh";

/* ── numbers, time, counts ── */

function formatCount(n) {
  if (n < 1000) return String(n);
  if (LANG === "zh") return n < 10000 ? String(n) : `${(n / 10000).toFixed(n < 100000 ? 1 : 0).replace(/\.0$/, "")} 万`;
  return n < 10000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : `${Math.round(n / 1000)}k`;
}

L({
  "time.now": ["刚刚", "just now"],
  "time.min": ["{n} 分钟前", "{n} min ago"],
  "time.hour": ["{n} 小时前", "{n} h ago"],
  "time.day": ["{n} 天前", "{n} d ago"],
  "read.min": ["{n} 分钟", "{n} min"],
  "read.hour": ["{h} 小时 {m} 分", "{h} h {m} min"],
  "count.words.zh": ["{n} 字", "{n} characters"],
  "count.words.en": ["{n} 词", "{n} words"],
});

function relativeTime(ts) {
  const d = Date.now() - ts;
  if (d < 60e3) return t("time.now");
  if (d < 3600e3) return t("time.min", { n: Math.floor(d / 60e3) });
  if (d < 86400e3) return t("time.hour", { n: Math.floor(d / 3600e3) });
  if (d < 30 * 86400e3) return t("time.day", { n: Math.floor(d / 86400e3) });
  return new Date(ts).toLocaleDateString(LANG === "zh" ? "zh-CN" : "en", { year: "numeric", month: "short", day: "numeric" });
}

function readingTime(minutes) {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return t("read.min", { n: m });
  return t("read.hour", { h: Math.floor(m / 60), m: m % 60 });
}
