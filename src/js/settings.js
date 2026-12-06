// What a reader can tune, and where it is kept. Settings live in localStorage so the boot script
// can apply them before the first paint. API keys are stored apart from everything else: they are
// never part of an export, and a reader can choose not to keep them past the session.

const SETTINGS_KEY = "marginalia:settings";
const KEYS_KEY = "marginalia:keys";

/** Highlighters, named for mineral pigments. `rgb` matches --pig-* in tokens.css. */
const MARKERS = [
  { key: "yellow", zh: "藤黄", en: "Gamboge", css: "var(--pig-yellow)" },
  { key: "green", zh: "石绿", en: "Malachite", css: "var(--pig-green)" },
  { key: "blue", zh: "石青", en: "Azurite", css: "var(--pig-blue)" },
  { key: "pink", zh: "胭脂", en: "Rouge", css: "var(--pig-pink)" },
];
const isMarker = (v) => MARKERS.some((m) => m.key === v);

const DEFAULT_SETTINGS = {
  lang: (navigator.language || "en").toLowerCase().startsWith("zh") ? "zh" : "en",
  /** "ui" follows the interface language; otherwise the language answers are written in. */
  answerLang: "ui",
  theme: "auto",
  size: 1,
  length: "normal",
  /** Let answers look things up. Only the three built-in services can; the model decides when. */
  search: true,
  marker: "yellow",
  provider: "deepseek",
  /** Per service: the model picked, and for "custom" the endpoint. Keys are kept elsewhere. */
  models: { deepseek: "", openai: "", anthropic: "", custom: "" },
  customUrl: "",
  rememberKeys: true,
  /** File each new text under a topic by sending its title and opening to the model. */
  autoFile: true,
  /** The cover has been seen once; after that the shelf opens with a shorter one. */
  seenCover: false,
  /** Translate passages that are not in the reader's language, as they are reached. */
  translate: false,
};

let SETTINGS = loadSettings();

function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch {}
  const s = { ...DEFAULT_SETTINGS, ...saved, models: { ...DEFAULT_SETTINGS.models, ...(saved.models || {}) } };
  if (!["zh", "en"].includes(s.lang)) s.lang = DEFAULT_SETTINGS.lang;
  if (!["ui", "zh", "en"].includes(s.answerLang)) s.answerLang = "ui";
  if (!["auto", "light", "dark"].includes(s.theme)) s.theme = "auto";
  if (!["short", "normal", "long"].includes(s.length)) s.length = "normal";
  if (!isMarker(s.marker)) s.marker = "yellow";
  s.size = clamp(Number.isFinite(+s.size) ? Math.round(+s.size) : 1, 0, 3);
  return s;
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS));
  } catch (e) {
    console.warn("settings not saved", e);
  }
}

const resolveTheme = (theme = SETTINGS.theme) => (theme === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme);

function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme();
  root.dataset.size = String(SETTINGS.size);
}

/** Changes settings, saves, applies, and tells whoever cares which keys changed. */
function setSettings(patch) {
  const before = SETTINGS;
  SETTINGS = { ...SETTINGS, ...patch, models: { ...SETTINGS.models, ...(patch.models || {}) } };
  saveSettings();
  applySettings();
  if (patch.lang && patch.lang !== before.lang) setLang(patch.lang);
  bus.emit("settings", { patch, before });
}

/** Theme change with the ink-spread transition, growing from the control that asked for it. */
function setTheme(theme, origin) {
  const next = resolveTheme(theme);
  const now = document.documentElement.dataset.theme;
  if (next === now) {
    setSettings({ theme });
    return;
  }
  const r = origin?.getBoundingClientRect?.();
  const x = r ? r.left + r.width / 2 : innerWidth / 2;
  const y = r ? r.top + r.height / 2 : 0;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 8;
  transition("theme", () => setSettings({ theme }), { "--vt-x": `${x}px`, "--vt-y": `${y}px`, "--vt-r": `${radius}px` });
}

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (SETTINGS.theme === "auto") {
    applySettings();
    bus.emit("settings", { patch: { theme: "auto" }, before: SETTINGS });
  }
});

/** The language answers are written in. */
const answerLanguage = () => (SETTINGS.answerLang === "ui" ? LANG : SETTINGS.answerLang);

/* ── API keys ── */

function keyStore() {
  return SETTINGS.rememberKeys ? localStorage : sessionStorage;
}
function readKeys() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const k = JSON.parse(store.getItem(KEYS_KEY) || "null");
      if (k && typeof k === "object") return k;
    } catch {}
  }
  return {};
}
function getKey(provider = SETTINGS.provider) {
  return (readKeys()[provider] || "").trim();
}
function setKey(provider, key) {
  const all = readKeys();
  if (key && key.trim()) all[provider] = key.trim();
  else delete all[provider];
  writeKeys(all);
  bus.emit("keys", provider);
}
function writeKeys(all) {
  try {
    localStorage.removeItem(KEYS_KEY);
    sessionStorage.removeItem(KEYS_KEY);
    if (Object.keys(all).length) keyStore().setItem(KEYS_KEY, JSON.stringify(all));
  } catch (e) {
    console.warn("keys not saved", e);
  }
}
/** Moves stored keys between "remembered" and "this session only". */
function setRememberKeys(remember) {
  const all = readKeys();
  SETTINGS = { ...SETTINGS, rememberKeys: !!remember };
  saveSettings();
  writeKeys(all);
  bus.emit("settings", { patch: { rememberKeys: !!remember }, before: SETTINGS });
}

applySettings();
