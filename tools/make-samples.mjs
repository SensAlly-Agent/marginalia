// Prepares the three bundled texts. The essays themselves are in the public domain (Project
// Gutenberg); their words are taken from the copies in ../gloss/content. Everything around the
// words (summaries, questions, Chinese titles) is written here, for this app.
//
//   node tools/make-samples.mjs [path-to-gloss-content]

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FROM = process.argv[2] || join(ROOT, "../gloss/content");

const SAMPLES = [
  {
    file: "on-thinking-for-oneself.json",
    id: "on-thinking-for-oneself",
    order: 1,
    title: "On Thinking for Oneself",
    titleZh: "论独立思考",
    author: "Arthur Schopenhauer",
    authorZh: "叔本华",
    published: "1851",
    source: "Project Gutenberg",
    sourceUrl: "https://www.gutenberg.org/ebooks/10714",
    topic: "philosophy",
    dek: {
      zh: "书读得多，为什么反而可能挤掉思考？叔本华谈什么才算真正懂得一件自己想通的事。",
      en: "Why reading a great deal can crowd out thought, and what it means to know something you have worked out for yourself.",
    },
    questions: {
      zh: ["他真的反对读书吗？", "在他看来，思想者和学者的区别是什么？", "这套论证放到搜索引擎和 AI 的时代还成立吗？"],
      en: ["Is he really against reading?", "What separates a thinker from a scholar, in his view?", "Does the argument survive search engines and AI?"],
    },
  },
  {
    file: "on-a-piece-of-chalk.json",
    id: "on-a-piece-of-chalk",
    order: 2,
    title: "On a Piece of Chalk",
    titleZh: "论一支粉笔",
    author: "Thomas Henry Huxley",
    authorZh: "赫胥黎",
    published: "1868",
    source: "Project Gutenberg",
    sourceUrl: "https://www.gutenberg.org/ebooks/10060",
    topic: "science",
    dek: {
      zh: "一场讲给诺里奇工人的演讲：从木匠口袋里的一截粉笔讲起，读出海洋、陆地与生命的历史。",
      en: "A lecture to the working men of Norwich: from the chalk in a carpenter’s pocket, Huxley reads out the history of the sea, the land and life.",
    },
    questions: {
      zh: ["他是怎样从一截粉笔推到地球年龄的？", "1868 年之后，科学修正了他的哪些说法？", "为什么要从这么平常的东西讲起？"],
      en: ["How does he get from chalk to the age of the earth?", "Which of his claims has science revised since 1868?", "Why begin with something so ordinary?"],
    },
  },
  {
    file: "walden-reading.json",
    id: "walden-reading",
    order: 3,
    title: "Reading",
    titleZh: "阅读（《瓦尔登湖》第三章）",
    author: "Henry David Thoreau",
    authorZh: "梭罗",
    published: "1854",
    source: "Project Gutenberg",
    sourceUrl: "https://www.gutenberg.org/ebooks/205",
    topic: "learning",
    dek: {
      zh: "《瓦尔登湖》第三章。梭罗主张，读书要像作者写书那样郑重、那样用力。",
      en: "The third chapter of Walden. Thoreau argues that a book deserves the same deliberate effort its author gave it.",
    },
    questions: {
      zh: ["他说的“郑重地读”是什么意思？", "他对通俗读物的看法算不算精英主义？", "他会怎么看我们今天的阅读方式？"],
      en: ["What does he mean by reading deliberately?", "Is his view of popular reading elitist?", "What would he make of how we read now?"],
    },
  },
];

/** The copies write dashes as " - "; set them back as dashes. */
const dash = (s) => s.replace(/(\S) - (?=\S)/g, "$1 — ");

mkdirSync(join(ROOT, "src/content"), { recursive: true });
for (const s of SAMPLES) {
  const src = JSON.parse(readFileSync(join(FROM, s.file), "utf8"));
  const blocks = src.blocks
    .map((b) => ({
      type: b.type === "h2" || b.type === "h3" ? b.type : b.type === "note" ? "note" : b.type === "quote" ? "quote" : "p",
      runs: b.runs.map((r) => ({ text: dash(r.text), ...(r.em ? { em: true } : {}), ...(r.strong ? { strong: true } : {}) })).filter((r) => r.text),
    }))
    .filter((b) => b.runs.length)
    .map((b, i) => ({ id: `b${i + 1}`, ...b }));
  const { file, order, ...meta } = s;
  const out = { ...meta, origin: "sample", script: "latin", blocks };
  writeFileSync(join(ROOT, "src/content", `${String(order).padStart(2, "0")}-${s.id}.json`), JSON.stringify(out));
  const chars = blocks.reduce((a, b) => a + b.runs.reduce((x, r) => x + r.text.length, 0), 0);
  console.log(`${s.id}: ${blocks.length} blocks, ${chars} characters, notes ${blocks.filter((b) => b.type === "note").length}`);
}
