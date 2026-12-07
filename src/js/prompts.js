// What the model is told. No DOM here, so the wording can be checked in Node.
//
// One rule shapes everything: the text being read comes first and nothing in that first message
// changes from one question to the next. Services cache a prompt by its opening, so every later
// question about the same text reads it at a small fraction of the price (measured: 97% or more
// of the input served from cache on all three). Length, language, today's date and the search
// note all come after the text for that reason.

/* ── the seven things a reader can ask of a passage ── */

L({
  "act.ask": ["提问", "Ask"],
  "act.explain": ["解释", "Explain"],
  "act.define": ["释义", "Define"],
  "act.simplify": ["说简单点", "Simplify"],
  "act.check": ["核查", "Fact-check"],
  "act.connect": ["文内关联", "Related"],
  "act.counter": ["反方", "Counterpoint"],
  "act.ask.hint": ["就这段话问任何问题", "Ask anything about this passage"],
  "act.explain.hint": ["它在这里是什么意思，为什么出现在这里", "Its meaning, and its part in the argument"],
  "act.define.hint": ["这个词在作者笔下的意思", "What the author means by this word"],
  "act.simplify.hint": ["同样的意思，换成大白话", "The same idea in plain words"],
  "act.check.hint": ["这个说法今天还成立吗", "Does this still hold up today?"],
  "act.connect.hint": ["文中还有哪些地方谈到它", "Other passages on the same point"],
  "act.counter.hint": ["最有力的反对意见", "The strongest objection to it"],
  // The same seven put as questions. A note made with one tap is headed by its question in the
  // notebook and in exported notes, so that every entry there reads as something that was asked.
  "act.ask.q": ["你的问题", "Your question"],
  "act.explain.q": ["这段话是什么意思？", "What does this mean here?"],
  "act.define.q": ["这个词在这里是什么意思？", "What does this word mean here?"],
  "act.simplify.q": ["能说得简单些吗？", "Can you put it more simply?"],
  "act.check.q": ["这个说法今天还成立吗？", "Does this still hold up?"],
  "act.connect.q": ["文中还有哪里谈到它？", "Which other passages bear on this?"],
  "act.counter.q": ["最有力的反对意见是什么？", "What is the strongest objection?"],
  "ask.whole.1": ["这篇文章的核心论点是什么？", "What is the core argument?"],
  "ask.whole.2": ["作者最倚重的证据是什么？", "Which evidence carries the most weight here?"],
  "ask.whole.3": ["一位严格的批评者会怎么反驳？", "What would a sharp critic say?"],
});

// "ask" is the reader's own question; the other six are asked with one tap.
const ACTIONS = ["ask", "explain", "simplify", "define", "connect", "check", "counter"];
const isAction = (v) => ACTIONS.includes(v);

/** A word or a short phrase gets Define; anything longer gets Simplify in the same place. */
function isShortSelection(quote) {
  const q = String(quote || "").trim();
  if (!q || /[.!?。！？；;\n]/.test(q)) return false;
  const c = countText(q);
  return c.cjk > 0 ? c.cjk + c.words * 2 <= 8 : c.words <= 4;
}

/** The question a gloss answers, as shown to the reader. */
function glossQuestion(g) {
  return g.action === "ask" ? g.question || t("act.ask.q") : t(`act.${g.action}.q`);
}

/* ── the opening message: the text, and how to write in its margin ── */

const NOTE_RULES = `Every note keeps to these rules:
1. Begin with the answer itself. No greeting, no repeating the question, no closing remark.
2. Mark the one phrase or sentence a skimming reader most needs by wrapping it in ==double equals signs==. Do this exactly once in each note. Never wrap a citation, and never a whole paragraph.
3. Point back to the text. When what you say rests on a passage, cite its paragraph inline as [¶n], one number to a bracket, like [¶4][¶7]. Only cite paragraphs that appear above.
4. Keep the author's meaning apart from what you know yourself. Whatever the text does not say, introduce as coming from outside it.
5. Where something is uncertain or disputed, or you cannot tell, say so in plain words.
6. Write plain, concrete prose in short paragraphs. Use a list only when the note really is a set of separate pointers. Put at most one key term in **bold**. No headings, no tables.
7. Keep to the length the reader chose, given below. A margin is narrow.`;

function systemFor(doc) {
  const credit = [doc.author, doc.published].filter(Boolean).map((part) => `, ${part}`).join("");
  const labelled = doc.paras.map((para) => `[¶${para.n}] ${para.text}`);
  const intro = [
    "Marginalia (眉批) is a tool for reading closely, and you are the voice in its margins. Someone is working through the text below and will ask about lines in it. Each reply of yours is set beside the line it concerns as a short note, the kind a well-read friend might pencil there.",
    `The text is "${doc.title || "Untitled"}"${credit}. Its paragraphs are labelled [¶1], [¶2] and so on, and the reader's page shows the same labels.`,
  ];
  if (doc.partial) intro.push("You have been given one stretch of a longer text, not the whole of it. If a question cannot be answered without the rest, say that.");
  return `${intro[0]}\n\n${intro.slice(1).join("\n")}\n\n<text>\n${labelled.join("\n\n")}\n</text>\n\n${NOTE_RULES}`;
}

/* ── what is asked ── */

const TASKS = {
  explain: "Explain this passage: what it says, and what part it plays in the argument where it stands. If a person, a place, a work or an event is named, identify it in a few words. If the wording is figurative or dated, say what it comes to in plain terms; otherwise leave the wording alone.",
  define: "Give the meaning of this word or phrase as the author uses it here, in a sentence or two. Add a plainer modern equivalent only when the usage is archaic, technical or unusual; otherwise do not comment on the word at all.",
  simplify: "Say this again in plain words a newcomer could follow, losing none of its meaning. Then add one line on the point it is making.",
  check: "Test this against what is known today. What still holds, what has since been revised or overturned, and how sure can one be? This is a question about the world rather than about the text, so present what you say as outside knowledge.",
  connect: "Look through the rest of the text for other passages that bear on this idea, whether they back it, carry it further, qualify it or pull against it. Give two to four pointers as a list. Each begins with its citation, like [¶12], followed by one line.",
  counter: "State the most serious objection a careful critic would bring against this, or the strongest rival reading of it. Close with a single line giving the reply the author would most likely make.",
};

/** Where a passage lies, in paragraph labels: "[¶3]", or "[¶3] to [¶5]" when it runs across several. */
const spanLabel = (thread) => (thread.from && thread.to && thread.to !== thread.from ? `[¶${thread.from}] to [¶${thread.to}]` : thread.from ? `[¶${thread.from}]` : "");

/** The reader's opening message. Whatever is asked afterwards follows it as ordinary turns of the conversation. */
function firstTurn(thread) {
  const asked = (thread.question || "").trim();
  if (!thread.quote) {
    // No passage was marked: the question is put to the text as a whole, from wherever the reader has got to.
    const sofar = thread.at ? `The reader has got as far as about [¶${thread.at}].\n\n` : "";
    return `${sofar}A question about the whole text: ${asked || "In brief, what does this text set out to say?"}`;
  }
  const from = spanLabel(thread);
  const passage = `Passage marked by the reader${from ? `, from ${from}` : ""}:\n«${thread.quote.trim()}»`;
  const wanted = thread.action === "ask" ? `The reader asks: ${asked || "What should I take from this passage?"}` : `What to do with it: ${TASKS[thread.action] || TASKS.explain}`;
  return `${passage}\n\n${wanted}`;
}

/* ── the notes that follow the text ── */

const LENGTH_NOTES = {
  en: {
    short: "Length: very brief. One to three sentences, 50 words at most, unless a list of pointers was asked for.",
    normal: "Length: concise. About 90 words at most, unless the task needs a little more.",
    long: "Length: fuller. Up to about 180 words, still with nothing that could be cut.",
  },
  zh: {
    short: "Length: very brief. One to three sentences, 80 Chinese characters at most, unless a list of pointers was asked for.",
    normal: "Length: concise. About 160 Chinese characters at most, unless the task needs a little more.",
    long: "Length: fuller. Up to about 320 Chinese characters, still with nothing that could be cut.",
  },
};
const isLength = (v) => v === "short" || v === "normal" || v === "long";

const LANGUAGE_NOTES = {
  zh: 'Write the note in Simplified Chinese (简体中文), in natural written Chinese. Punctuate it as Chinese is punctuated, with the full-width marks （，。；：？！“”）, never with the half-width comma, colon or semicolon of English. Keep the citation marks exactly as [¶n]. Quote the text in its own language. For "outside the text", write 文本之外.',
  en: "Write the note in English. Keep the citation marks exactly as [¶n]. Quote the text in its own language.",
};

const todayNote = (now = new Date()) => `Today is ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.`;

const SEARCH_NOTE = "A web search tool is available to you. Reach for it when the answer depends on facts the text cannot supply: the identity of a person, organisation, place, work or event it mentions, or the present state of something that has moved on since it was written. What the text says, and what an ordinary word means, need no search. Search before you begin writing, never midway. Cite what you find in the form the search tool gives you, and present it as coming from outside the text. Report what a page says in the language of the note, whatever language the page is in. What you write after a search is still a note and keeps to every rule above.";

/** Models skip a search when they believe they already know. For a fact-check, belief is the thing being tested. */
const SEARCH_MUST = "For this task you must run a web search before you answer, even if you think you already know. Report what the sources say today. The result is still a note: open with the verdict, and wrap the one sentence that carries it in ==double equals signs== (those marks, not bold).";
const SEARCH_NONE = "You cannot look anything up here. Answer from what you know, say how sure you are, and name anything you could not verify.";

/**
 * Everything sent for one answer.
 *   doc: from docPayload()   thread: { action, quote, from, to, at, question }
 *   history: turns after the first, oldest first   opts: { length, lang, search, now }
 */
function buildRequest(doc, thread, history = [], opts = {}) {
  const lang = opts.lang === "en" ? "en" : "zh";
  const length = isLength(opts.length) ? opts.length : "normal";
  const notes = [LENGTH_NOTES[lang][length], LANGUAGE_NOTES[lang], todayNote(opts.now)];
  if (opts.search) notes.push(SEARCH_NOTE);
  let opening = firstTurn(thread);
  if (thread.action === "check") opening += `\n\n${opts.search ? SEARCH_MUST : SEARCH_NONE}`;
  const later = history.map(({ role, content }) => ({ role, content }));
  // `lang` is not sent anywhere: it tells the service layer which language the note is in.
  return { system: [systemFor(doc), notes.join("\n")], messages: [{ role: "user", content: opening }, ...later], search: !!opts.search, lang };
}

/* ── the brief ── */

// Readers will trust the brief as a fair account of the text. So it is asked to go by the
// evidence the text actually gives (its figures, its tables) and not by the text's summary of
// itself, which may put things more favourably than its own data does.
const BRIEF_TASK = `Go through the whole text and answer with a single JSON object, with nothing before or after it:
{
  "gist": "First sentence: the main claim. Second sentence: why it matters.",
  "claims": [{ "text": "A single sentence.", "cite": 3 }],
  "caveats": [{ "text": "A single sentence.", "cite": 0 }],
  "sections": [{ "title": "A few words", "start": 1 }]
}
What each part holds:
- claims: three to five, in the text's own order, which between them trace its line of thought: the position it takes, the steps by which it gets there, and what its evidence amounts to. "cite" is the number of the single paragraph that supports the claim best.
- Figures are taken from the evidence itself, that is from the tables and the data, and not from any sentence in which the text summarises them. Where the two differ, go by the data and say so in a caveat. State a comparison with its numbers; words such as "better", "matches" or "comparable" are not enough. Where the text's case is weaker than it sounds, say that too.
- gist: two sentences, which must not go further than the claims listed under them.
- caveats: one to three points that someone about to rely on this text ought to know. Consider how far its coverage reaches, what sort of text it is (an opinion piece, a lecture, one study, a preprint, an old text whose facts may no longer hold), what it admits against itself, and anywhere its headline promises more than its evidence delivers. Every caveat has to be true of this particular text. "cite" is the number of the paragraph where the point shows, or 0 if the point concerns something missing from the text. Give an empty list only when there is really nothing to say.
- sections: four to eight, which together cover the text from beginning to end. "start" is the number of a section's opening paragraph; the opening section begins where the text begins, and the numbers only go up. Give each a title that could belong to no other text; two to five words.
- Inside the strings, write no ==marks== and no [¶n].`;

const BRIEF_LANGUAGE = {
  zh: "Write every string in Simplified Chinese (简体中文), punctuated with the full-width marks （，。；：）, never the half-width ones of English. Section titles: four to ten Chinese characters.",
  en: "Write every string in English. Section titles in sentence case.",
};

function buildBriefRequest(doc, opts = {}) {
  const lang = opts.lang === "en" ? "en" : "zh";
  return { system: [systemFor(doc), `${BRIEF_LANGUAGE[lang]}\n${todayNote(opts.now)}`], messages: [{ role: "user", content: BRIEF_TASK }], think: true };
}

/**
 * Makes a brief safe to show, whatever came back. Marks the model was told not to use are
 * taken out; a claim or caveat with no words is dropped; a paragraph number the text does not
 * have becomes 0, which the page shows without a link; a section that opens at such a number
 * is dropped, and so is a second section opening where another already does.
 */
function cleanBrief(data, doc) {
  const known = new Set();
  for (const para of doc.paras) known.add(para.n);
  const numberOf = (value) => (known.has(Number(value)) ? Number(value) : 0);
  const plain = (value) =>
    String(value ?? "")
      .replace(/==/g, "")
      .replace(/\s*\[¶\s*\d+\]/g, "")
      .replace(/\s+/g, " ")
      // Taking a mark out from between Chinese characters must not leave a space behind.
      .replace(/([　-〿一-鿿＀-￯]) (?=[　-〿一-鿿＀-￯])/g, "$1")
      .trim();

  function points(raw, limit) {
    const kept = [];
    for (const item of Array.isArray(raw) ? raw : []) {
      if (kept.length === limit) break;
      if (typeof item?.text !== "string" || !item.text.trim()) continue;
      kept.push({ text: plain(item.text), cite: numberOf(item.cite) });
    }
    return kept;
  }

  // Opening paragraph → title. The first section to claim a paragraph keeps it.
  const opened = new Map();
  for (const item of Array.isArray(data?.sections) ? data.sections : []) {
    const start = numberOf(item?.start);
    if (!start || opened.has(start) || typeof item.title !== "string" || !item.title.trim()) continue;
    opened.set(start, plain(item.title));
  }
  const sections = [...opened]
    .sort(([one], [other]) => one - other)
    .slice(0, 10)
    .map(([start, title]) => ({ title, start }));

  return { gist: plain(data?.gist), claims: points(data?.claims, 6), caveats: points(data?.caveats, 4), sections };
}

/* ── filing a text on the shelf ── */

function buildShelveRequest(input, opts = {}) {
  const lang = opts.lang === "en" ? "en" : "zh";
  const shelves = TOPICS.filter((topic) => topic.key !== "unsorted").map((topic) => `- ${topic.key}: ${topic.hint}`);
  const examples = lang === "zh" ? '"斯多葛学派", "面试招聘", "注意力机制"' : '"stoicism", "job interviews", "attention mechanisms"';
  const system = [
    "A reader keeps a shelf of texts sorted by topic. You are given the details of one text and decide where it goes.",
    `Pick a single topic, the closest fit, and answer with its key:\n${shelves.join("\n")}`,
    `Add at most three tags. A tag is a short phrase, narrower than the topic, naming something this text deals with (such as ${examples}). Write the tags in ${lang === "zh" ? "Simplified Chinese" : "English, lowercase"}.`,
    input.needTitle ? 'This text came without a title. Supply one as "title": brief and plain, in the language the text itself is written in, as an editor would head it.' : "",
    `Answer with a single JSON object and no other words: {"topic": "<key>", "tags": ["..."]${input.needTitle ? ', "title": "..."' : ""}}`,
  ];
  const details = [];
  const tell = (label, value, gap = " ") => value && details.push(`${label}:${gap}${value}`);
  tell("Title", input.title);
  tell("Author", input.author);
  tell("Source", input.source);
  tell("Summary", input.dek);
  tell("Opening", input.excerpt, "\n");
  return { system: [system.filter(Boolean).join("\n\n")], messages: [{ role: "user", content: details.join("\n") }], maxTokens: 400 };
}

function cleanShelving(data, input) {
  const topic = topicOf(data?.topic);
  const filed = { topic, tags: cleanTags(data?.tags, topic) };
  if (input.needTitle && typeof data?.title === "string") {
    // A title sometimes comes back wrapped in quotation marks of one kind or another.
    const title = data.title.trim().replace(/^["“「《]+|["”」》]+$/g, "").split(/\s+/).filter(Boolean).join(" ");
    if (title && title.length <= 80) filed.title = title;
  }
  return filed;
}
