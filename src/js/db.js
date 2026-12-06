// Storage. Everything a reader makes lives in one IndexedDB database in this browser: texts,
// the shelf, highlights, notes, briefs and reading positions, each in its own store.
// Chrome gives every page opened from disk the same storage, so the database has its own name
// and the file can be moved or renamed without losing anything.
//
// Three layers: DB (raw stores), Lib (the shelf), Marks (what is written on the open text).

const DB = (() => {
  const NAME = "marginalia";
  const VERSION = 1;
  const STORES = {
    texts: { keyPath: "id" },
    shelf: { keyPath: "id" },
    highlights: { keyPath: "id", index: "articleId" },
    glosses: { keyPath: "id", index: "articleId" },
    briefs: { keyPath: "articleId" },
    progress: { keyPath: "articleId" },
    meta: { keyPath: "key" },
  };
  let db = null;
  /** When IndexedDB is unavailable the app still works for the session, from memory. */
  let memory = null;

  const wrap = (req) =>
    new Promise((res, rej) => {
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  const done = (tx) =>
    new Promise((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error("transaction aborted"));
    });

  /**
   * Commits at once instead of waiting for the write to report back. A note written a moment
   * before the page is closed or reloaded is then already on its way to disk.
   */
  const settle = (tx) => {
    const finished = done(tx);
    try {
      tx.commit?.();
    } catch {}
    return finished;
  };

  async function open() {
    if (db || memory) return;
    try {
      db = await new Promise((res, rej) => {
        const req = indexedDB.open(NAME, VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          for (const [name, def] of Object.entries(STORES)) {
            if (d.objectStoreNames.contains(name)) continue;
            const store = d.createObjectStore(name, { keyPath: def.keyPath });
            if (def.index) store.createIndex(def.index, def.index, { unique: false });
          }
        };
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
        req.onblocked = () => rej(new Error("database blocked"));
      });
      db.onversionchange = () => db.close();
    } catch (e) {
      console.warn("IndexedDB unavailable, keeping everything in memory for this session", e);
      memory = Object.fromEntries(Object.keys(STORES).map((n) => [n, new Map()]));
    }
  }

  const keyOf = (store, value) => value[STORES[store].keyPath];

  async function get(store, key) {
    if (memory) return structuredClone(memory[store].get(key));
    return wrap(db.transaction(store).objectStore(store).get(key));
  }
  async function all(store) {
    if (memory) return structuredClone([...memory[store].values()]);
    return wrap(db.transaction(store).objectStore(store).getAll());
  }
  async function put(store, value) {
    if (memory) return void memory[store].set(keyOf(store, value), structuredClone(value));
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    return settle(tx);
  }
  async function putMany(store, values) {
    if (!values.length) return;
    if (memory) return void values.forEach((v) => memory[store].set(keyOf(store, v), structuredClone(v)));
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
    return settle(tx);
  }
  async function del(store, key) {
    if (memory) return void memory[store].delete(key);
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    return settle(tx);
  }
  async function where(store, articleId) {
    if (memory) return structuredClone([...memory[store].values()].filter((v) => v.articleId === articleId));
    return wrap(db.transaction(store).objectStore(store).index("articleId").getAll(articleId));
  }
  async function delWhere(store, articleId) {
    if (memory) {
      for (const [k, v] of memory[store]) if (v.articleId === articleId) memory[store].delete(k);
      return;
    }
    const tx = db.transaction(store, "readwrite");
    const req = tx.objectStore(store).index("articleId").openKeyCursor(IDBKeyRange.only(articleId));
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return;
      tx.objectStore(store).delete(cur.primaryKey);
      cur.continue();
    };
    return done(tx);
  }
  async function clear(store) {
    if (memory) return void memory[store].clear();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).clear();
    return settle(tx);
  }
  async function meta(key, value) {
    if (value === undefined) return (await get("meta", key))?.value;
    return put("meta", { key, value });
  }

  return { open, get, all, put, putMany, del, where, delWhere, clear, meta, names: Object.keys(STORES), get volatile() { return !!memory; } };
})();

/* ── bundled texts ── */

const SAMPLES = (() => {
  try {
    return JSON.parse(document.getElementById("mg-samples")?.textContent || "[]");
  } catch (e) {
    console.error("bundled texts unreadable", e);
    return [];
  }
})();
const sampleById = (id) => SAMPLES.find((s) => s.id === id) || null;

/* ── the shelf ── */

const Lib = {
  items: [],
  progress: new Map(),
  ready: false,

  async load() {
    const [items, progress, removed] = await Promise.all([DB.all("shelf"), DB.all("progress"), DB.meta("removedSamples")]);
    Lib.items = items;
    Lib.progress = new Map(progress.map((p) => [p.articleId, p]));
    // Bundled texts are put on the shelf once; one a reader removed stays removed.
    const gone = new Set(removed || []);
    const fresh = [];
    SAMPLES.forEach((s, i) => {
      if (gone.has(s.id) || items.some((x) => x.id === s.id)) return;
      fresh.push(shelfItemOf({ ...s, addedAt: Date.now() - (i + 1) * 1000 }, { topic: s.topic, origin: "sample" }));
    });
    if (fresh.length) {
      await DB.putMany("shelf", fresh);
      Lib.items.push(...fresh);
    }
    Lib.sort();
    Lib.ready = true;
  },

  sort() {
    Lib.items.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  },

  get(id) {
    return Lib.items.find((x) => x.id === id) || null;
  },
  pct(id) {
    return Lib.progress.get(id)?.pct || 0;
  },
  findByFingerprint(fp) {
    return fp ? Lib.items.find((x) => x.fp === fp) || null : null;
  },

  /** The full text: a bundled one comes from the page itself, anything else from the database. */
  async text(id) {
    const sample = sampleById(id);
    if (sample) return sample;
    return (await DB.get("texts", id)) || null;
  },

  /** Keeps a new text and puts it on the shelf. Returns its shelf entry. */
  async add(article, extra) {
    const item = shelfItemOf(article, extra);
    await DB.put("texts", article);
    await DB.put("shelf", item);
    Lib.items = [item, ...Lib.items.filter((x) => x.id !== item.id)];
    Lib.sort();
    bus.emit("library", { added: item.id });
    // Ask the browser not to clear this storage under pressure, once a reader has something of their own in it.
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    return item;
  },

  async patch(id, patch, { quiet = false } = {}) {
    const cur = Lib.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    Lib.items = Lib.items.map((x) => (x.id === id ? next : x));
    await DB.put("shelf", next);
    if (!quiet) bus.emit("library", { changed: id });
    return next;
  },

  /** Removes a text and everything written on it. */
  async remove(id) {
    const item = Lib.get(id);
    if (!item) return;
    Lib.items = Lib.items.filter((x) => x.id !== id);
    Lib.progress.delete(id);
    await Promise.all([DB.del("shelf", id), DB.del("texts", id), DB.del("briefs", id), DB.del("progress", id), DB.delWhere("highlights", id), DB.delWhere("glosses", id), Translations.removeArticle(id)]);
    if (sampleById(id)) {
      const gone = new Set((await DB.meta("removedSamples")) || []);
      gone.add(id);
      await DB.meta("removedSamples", [...gone]);
    }
    bus.emit("library", { removed: id });
  },

  /** Puts back any bundled text a reader removed. */
  async restoreSamples() {
    await DB.meta("removedSamples", []);
    await Lib.load();
    bus.emit("library", {});
  },

  /** How far the reader has got. Written once the scrolling stops; reaching the last lines for the first time also dates the text as finished. */
  setProgress(articleId, block, pct) {
    const p = { articleId, block, pct: clamp(pct, 0, 1), at: Date.now() };
    const before = Lib.progress.get(articleId);
    // Progress only moves forward on the shelf; where you are in the text is always the latest.
    p.max = Math.max(before?.max || 0, p.pct);
    Lib.progress.set(articleId, p);
    Lib._saveProgress(articleId);
    const item = Lib.get(articleId);
    if (item && !item.finishedAt && p.pct >= 0.985) Lib.patch(articleId, { finishedAt: p.at });
  },
  _pending: new Set(),
  _saveProgress(articleId) {
    Lib._pending.add(articleId);
    Lib._flushSoon();
  },
  _flushSoon: debounce(() => Lib.flushProgress(), 900),
  flushProgress() {
    for (const id of Lib._pending) {
      const p = Lib.progress.get(id);
      if (p) DB.put("progress", p).catch((e) => console.warn("progress not saved", e));
    }
    Lib._pending.clear();
  },
};

/* ── what is written on the open text ── */

L({
  "gloss.interrupted": ["回答被中断了，可以重新提问。", "This answer was interrupted. Ask again to retry."],
});

const Marks = {
  articleId: null,
  highlights: [],
  glosses: [],
  brief: null,

  async open(articleId) {
    Marks.flush();
    const [highlights, glosses, brief] = await Promise.all([DB.where("highlights", articleId), DB.where("glosses", articleId), DB.get("briefs", articleId)]);
    // A reload in the middle of an answer leaves a turn that will never finish: say so, never spin forever.
    for (const g of glosses) {
      for (const turn of g.turns) {
        if (!turn.streaming && !turn.searching) continue;
        turn.streaming = false;
        turn.searching = false;
        if (!turn.content) turn.error = t("gloss.interrupted");
      }
    }
    Marks.articleId = articleId;
    Marks.highlights = highlights.sort((a, b) => a.createdAt - b.createdAt);
    Marks.glosses = glosses.sort((a, b) => a.createdAt - b.createdAt);
    Marks.brief = brief && brief.status === "ready" ? brief : null;
  },

  close() {
    Marks.flush();
    Marks.articleId = null;
    Marks.highlights = [];
    Marks.glosses = [];
    Marks.brief = null;
  },

  _count() {
    if (Marks.articleId) Lib.patch(Marks.articleId, { notes: Marks.glosses.length, marks: Marks.highlights.length }, { quiet: true });
  },

  /* highlights */
  addHighlight(h) {
    Marks.highlights = [...Marks.highlights, h];
    DB.put("highlights", h);
    Marks._count();
    bus.emit("highlights", { added: h.id });
  },
  patchHighlight(id, patch) {
    let next = null;
    Marks.highlights = Marks.highlights.map((h) => (h.id === id ? (next = { ...h, ...patch }) : h));
    if (next) DB.put("highlights", next);
    bus.emit("highlights", { changed: id });
  },
  removeHighlight(id) {
    Marks.highlights = Marks.highlights.filter((h) => h.id !== id);
    DB.del("highlights", id);
    Marks._count();
    bus.emit("highlights", { removed: id });
  },

  /* notes in the margin */
  gloss(id) {
    return Marks.glosses.find((g) => g.id === id) || null;
  },
  addGloss(g) {
    Marks.glosses = [...Marks.glosses, g];
    DB.put("glosses", g);
    Marks._count();
    bus.emit("glosses", { added: g.id });
  },
  /**
   * Changes one note. An answer that is arriving changes its note on every frame, far too often
   * to save each time, so saving waits for a lull; pass { now: true } once the answer is whole.
   */
  updateGloss(id, fn, { now = false } = {}) {
    let next = null;
    Marks.glosses = Marks.glosses.map((g) => (g.id === id ? (next = fn(g)) : g));
    if (!next) return null;
    if (now) {
      Marks._dirty.delete(id);
      DB.put("glosses", next);
    } else {
      Marks._dirty.add(id);
      Marks._flushSoon();
    }
    bus.emit("gloss", next);
    return next;
  },
  removeGloss(id) {
    Marks.glosses = Marks.glosses.filter((g) => g.id !== id);
    Marks._dirty.delete(id);
    DB.del("glosses", id);
    Marks._count();
    bus.emit("glosses", { removed: id });
  },
  _dirty: new Set(),
  _flushSoon: debounce(() => Marks.flush(), 700),
  flush() {
    for (const id of Marks._dirty) {
      const g = Marks.gloss(id);
      if (g) DB.put("glosses", g).catch((e) => console.warn("note not saved", e));
    }
    Marks._dirty.clear();
  },

  /* the brief */
  setBrief(brief) {
    Marks.brief = brief;
    if (!Marks.articleId) return;
    if (brief && brief.status === "ready") DB.put("briefs", { ...brief, articleId: Marks.articleId });
    else if (!brief) DB.del("briefs", Marks.articleId);
    bus.emit("brief", brief);
  },
};

// Nothing waits in memory when the page is hidden or closed.
addEventListener("pagehide", () => {
  Marks.flush();
  Lib.flushProgress();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    Marks.flush();
    Lib.flushProgress();
  }
});

/* ── translations ── */

// A translation is kept per text and per language, passage by passage, so a passage is paid for
// once. The records sit in the "meta" store under their own keys: no new store, so an older copy
// of this file can still open the same database.
const Translations = (() => {
  const LANGS = ["zh", "en"];
  const keyOf = (articleId, lang) => `tr:${articleId}:${lang}`;
  let cur = null;
  let dirty = false;
  let timer = 0;

  function flush() {
    clearTimeout(timer);
    if (!cur || !dirty) return Promise.resolve();
    dirty = false;
    return DB.meta(cur.key, { articleId: cur.articleId, lang: cur.lang, items: { ...cur.items }, at: Date.now() }).catch((e) => console.warn("translation not saved", e));
  }
  const touch = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(flush, 800);
  };

  return {
    /** Opens the record for one text in one language and returns its passages: { blockId: text }. */
    async open(articleId, lang) {
      await flush();
      const saved = await DB.meta(keyOf(articleId, lang)).catch(() => null);
      const items = saved && saved.items && typeof saved.items === "object" ? { ...saved.items } : {};
      cur = { key: keyOf(articleId, lang), articleId, lang, items };
      return items;
    },
    isOpen: (articleId, lang) => !!cur && cur.key === keyOf(articleId, lang),
    get: (blockId) => cur?.items[blockId] || "",
    set(blockId, text) {
      if (!cur || !text) return;
      cur.items[blockId] = text;
      touch();
    },
    drop(blockId) {
      if (!cur || !(blockId in cur.items)) return;
      delete cur.items[blockId];
      touch();
    },
    flush,
    async close() {
      await flush();
      cur = null;
    },
    async removeArticle(articleId) {
      if (cur?.articleId === articleId) {
        clearTimeout(timer);
        cur = null;
        dirty = false;
      }
      await Promise.all(LANGS.map((l) => DB.del("meta", keyOf(articleId, l))));
    },
    /** Every stored translation, for a backup. */
    async all() {
      await flush();
      return (await DB.all("meta")).filter((r) => typeof r.key === "string" && r.key.startsWith("tr:") && r.value?.items).map((r) => ({ articleId: r.value.articleId, lang: r.value.lang, items: r.value.items, at: r.value.at || 0 }));
    },
    async restore(list) {
      const good = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.articleId === "string" && LANGS.includes(x.lang) && x.items && typeof x.items === "object");
      for (const x of good) {
        const items = Object.fromEntries(Object.entries(x.items).filter(([k, v]) => typeof k === "string" && typeof v === "string" && v));
        await DB.meta(keyOf(x.articleId, x.lang), { articleId: x.articleId, lang: x.lang, items, at: Number(x.at) || Date.now() });
      }
      return good.length;
    },
  };
})();

/* ── backup ── */

const BACKUP_KIND = "marginalia-backup";

/** Everything a reader has made, as one object. API keys are never part of it. */
async function exportAll() {
  Marks.flush();
  Lib.flushProgress();
  const [shelf, texts, highlights, glosses, briefs, progress, removedSamples, translations] = await Promise.all([DB.all("shelf"), DB.all("texts"), DB.all("highlights"), DB.all("glosses"), DB.all("briefs"), DB.all("progress"), DB.meta("removedSamples"), Translations.all()]);
  const { provider, models, customUrl, ...prefs } = SETTINGS;
  return {
    kind: BACKUP_KIND,
    version: 1,
    app: APP.version,
    exportedAt: new Date().toISOString(),
    settings: { ...prefs, provider, models, customUrl },
    removedSamples: removedSamples || [],
    shelf,
    texts,
    highlights,
    glosses,
    briefs,
    progress,
    translations,
  };
}

/**
 * Brings a backup in. Entries with the same id are replaced by the backup's copy; everything
 * else already here is kept. Returns counts for the confirmation.
 */
async function importAll(data) {
  if (!data || data.kind !== BACKUP_KIND || !Array.isArray(data.shelf)) throw new Error("not-a-backup");
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const shelf = list(data.shelf).filter((x) => typeof x.id === "string");
  const texts = list(data.texts).filter((x) => typeof x.id === "string" && Array.isArray(x.blocks));
  const highlights = list(data.highlights).filter((x) => typeof x.id === "string" && typeof x.articleId === "string" && x.anchor);
  const glosses = list(data.glosses).filter((x) => typeof x.id === "string" && typeof x.articleId === "string" && Array.isArray(x.turns));
  const briefs = list(data.briefs).filter((x) => typeof x.articleId === "string");
  const progress = list(data.progress).filter((x) => typeof x.articleId === "string");
  await DB.putMany("texts", texts);
  await DB.putMany("shelf", shelf);
  await DB.putMany("highlights", highlights);
  await DB.putMany("glosses", glosses);
  await DB.putMany("briefs", briefs);
  await DB.putMany("progress", progress);
  if (Array.isArray(data.removedSamples)) await DB.meta("removedSamples", data.removedSamples.filter((x) => typeof x === "string"));
  await Translations.restore(data.translations);
  await Lib.load();
  bus.emit("library", {});
  return { texts: shelf.length, highlights: highlights.length, notes: glosses.length };
}

/** Removes everything a reader has made. Settings and keys are left alone. */
async function eraseAll() {
  for (const name of DB.names) await DB.clear(name);
  Marks.close();
  await Lib.load();
  bus.emit("library", {});
}
