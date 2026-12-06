// The shelf's vocabulary: topics a text can be filed under, the states a text can be in, and
// the small rules that keep what a model returns tidy. No DOM, no storage.

/** `hint` is what the sorter reads to decide; it is never shown. */
const TOPICS = [
  { key: "ai", zh: "人工智能", en: "AI", hint: "artificial intelligence: models and how they are trained, research findings, products built on them, regulation" },
  { key: "programming", zh: "编程", en: "Programming", hint: "software engineering, programming languages, tools, systems, infrastructure, security" },
  { key: "tech", zh: "科技", en: "Technology", hint: "the technology industry, the internet, platforms, devices" },
  { key: "science", zh: "科学", en: "Science", hint: "physics, biology, chemistry, mathematics, space, the natural sciences" },
  { key: "nature", zh: "自然与环境", en: "Nature", hint: "climate, energy, ecology, the environment, agriculture" },
  { key: "design", zh: "设计", en: "Design", hint: "visual, product and interaction design, typography, architecture" },
  { key: "business", zh: "商业", en: "Business", hint: "companies, strategy, management, marketing, startups, building products" },
  { key: "economics", zh: "经济与金融", en: "Economics", hint: "economics, markets, investing, money, trade, economic policy" },
  { key: "work", zh: "职场", en: "Work", hint: "careers, productivity, leadership, hiring, how work gets done" },
  { key: "health", zh: "健康", en: "Health", hint: "medicine, the body, fitness, nutrition, public health" },
  { key: "mind", zh: "心理", en: "Mind", hint: "psychology, neuroscience, behaviour, emotion, mental health" },
  { key: "philosophy", zh: "哲学", en: "Philosophy", hint: "philosophy, ethics, religion, ideas about how to think and how to live" },
  { key: "history", zh: "历史", en: "History", hint: "history, biography, archaeology, how things came to be" },
  { key: "society", zh: "社会与政治", en: "Society", hint: "politics, law, society, current affairs, international relations" },
  { key: "culture", zh: "文化与艺术", en: "Culture", hint: "art, film, music, games, media, criticism" },
  { key: "literature", zh: "文学", en: "Literature", hint: "fiction, poetry, literary essays, literary criticism" },
  { key: "writing", zh: "写作", en: "Writing", hint: "writing, language, rhetoric, editing, the craft of telling stories" },
  { key: "learning", zh: "学习与教育", en: "Learning", hint: "education, learning, reading, teaching, knowledge" },
  { key: "living", zh: "生活", en: "Living", hint: "everyday life, relationships, travel, food, home, parenting" },
  { key: "unsorted", zh: "未分类", en: "Unsorted", hint: "" },
];
const TOPIC = Object.fromEntries(TOPICS.map((tp) => [tp.key, tp]));
const isTopic = (v) => typeof v === "string" && v in TOPIC;
const topicOf = (v) => (isTopic(v) ? v : "unsorted");
const topicName = (key) => TOPIC[topicOf(key)][LANG === "zh" ? "zh" : "en"];

/** Tags from the sorter: a few short phrases, in either language, never the topic's own name. */
function cleanTags(raw, topic) {
  if (!Array.isArray(raw)) return [];
  const { zh, en } = TOPIC[topicOf(topic)];
  // A set, so that the same tag offered twice is kept once; three is as many as a text carries.
  const tags = new Set();
  for (const value of raw) {
    if (tags.size === 3) break;
    if (typeof value !== "string") continue;
    const tag = value.toLowerCase().replace(/[#"'“”‘’`<>\[\]{}()（）【】]/g, "").split(/\s+/).filter(Boolean).join(" ");
    if (tag && tag.length <= 28 && tag !== zh && tag !== en.toLowerCase()) tags.add(tag);
  }
  return [...tags];
}

/**
 * The year a text came out, read from whatever is known of its date ("1851", "2024-03-09",
 * "March 2019"). A year that has not happened yet is not believed.
 */
function yearOf(published) {
  const found = /\b(?:1\d{3}|20\d{2})\b/.exec(String(published || ""));
  if (!found) return undefined;
  const year = Number(found[0]);
  return year <= new Date().getFullYear() + 1 ? year : undefined;
}

/** Where a text stands for its reader. */
function statusOf(item, pct) {
  if (item.finishedAt || pct >= 0.985) return "finished";
  if (pct > 0.004) return "reading";
  return "unread";
}

/** A bilingual field (a bundled sample's summary, say) or a plain string, in the current language. */
function pickLang(v) {
  if (v && typeof v === "object") return v[LANG] || v.en || v.zh || "";
  return v || "";
}

/** The shelf entry for a text: everything the list needs without opening the text itself. */
function shelfItemOf(article, extra) {
  const stats = articleStats(article.blocks);
  const item = {
    id: article.id,
    title: article.title || "",
    titleZh: article.titleZh,
    author: article.author,
    authorZh: article.authorZh,
    source: article.source,
    sourceUrl: article.sourceUrl,
    origin: article.origin || "paste",
    script: stats.script,
    cjk: stats.cjk,
    words: stats.words,
    minutes: stats.minutes,
    paragraphs: article.blocks.filter(isNumbered).length,
    year: yearOf(article.published),
    dek: article.dek,
    fp: article.fp || fingerprint(article.blocks),
    addedAt: article.addedAt || Date.now(),
    ...(extra || {}),
  };
  // Only what is known is stored: a field with nothing in it is left off the entry.
  return Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined));
}

/** "3,200 字" or "1,450 words", by the script the text is written in. */
function lengthLabel(item) {
  const cjk = item.script === "cjk";
  const n = cjk ? (item.cjk || 0) + (item.words || 0) : (item.words || 0) + (item.cjk || 0);
  return t(cjk ? "count.words.zh" : "count.words.en", { n: n.toLocaleString(LANG === "zh" ? "zh-CN" : "en") });
}

/** Title and author as shown: a bundled sample has a Chinese title to sit beside the original. */
function displayTitle(item) {
  return item.title || t("text.untitled");
}
function displayAuthor(item) {
  if (LANG === "zh" && item.authorZh) return item.authorZh;
  return item.author || "";
}

L({
  "text.untitled": ["无题", "Untitled"],
});

/** Case-insensitive search over what a reader would remember about a text. */
function matchesQuery(item, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [item.title, item.titleZh, item.author, item.authorZh, item.source, pickLang(item.dek), TOPIC[topicOf(item.topic)].zh, TOPIC[topicOf(item.topic)].en, ...(item.tags || [])].filter(Boolean).join("\n").toLowerCase();
  return q.split(/\s+/).every((part) => hay.includes(part));
}
