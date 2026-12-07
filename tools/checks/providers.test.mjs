// The service layer with no network: what a reader is told when a request fails in a way the
// page cannot look into.   node tools/checks/providers.test.mjs
import { load, check, eq, done } from "./harness.mjs";

// A stand-in for the browser's fetch. `plan` says what each address does:
// "blocked" (the page may not read the reply, as with a cross-origin refusal) or a reply.
const calls = [];
const bodies = [];
let plan = {};
async function fakeFetch(url, init = {}) {
  const method = init.method || "GET";
  calls.push(`${method} ${url}`);
  if (init.body) bodies.push(JSON.parse(init.body));
  if (init.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
  const step = plan[`${method} ${url}`] || "blocked";
  if (step === "blocked") throw new TypeError("Failed to fetch");
  // A streamed reply: the events a service sends, one frame each.
  if (step.sse) return new Response(step.sse.map((ev) => `data: ${JSON.stringify(ev)}\n\n`).join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
  return new Response(JSON.stringify(step.body), { status: step.status, headers: { "content-type": "application/json" } });
}

const { run } = load(
  ["util.js", "providers.js"],
  { fetch: fakeFetch, AbortSignal, DOMException },
  `const SETTINGS = { provider: "openai", models: { deepseek: "deepseek-x", openai: "gpt-x", anthropic: "claude-x", custom: "" }, customUrl: "" };
   const getKey = () => "a-key";
   const L = () => {};`
);
const ask = async (provider, extra = "") => {
  calls.length = 0;
  return run(`(async () => { const out = []; for await (const ev of streamChat({ provider: ${JSON.stringify(provider)}, system: ["Be brief."], messages: [{ role: "user", content: "hi" }]${extra} })) out.push(ev); return out; })()`);
};
const WRONG = { status: 401, body: { error: { message: "Incorrect API key provided.", code: "invalid_api_key" } } };
const RESPONSES = "POST https://api.openai.com/v1/responses";
const MODELS = "GET https://api.openai.com/v1/models";

// 1. OpenAI refuses a wrong key in a reply the page may not read. The page finds out by asking for the list of models.
plan = { [RESPONSES]: "blocked", [MODELS]: WRONG };
let events = await ask("openai");
eq("an unreadable refusal from OpenAI, and a readable one from its list of models: the key is wrong", [events.length, events[0]?.type, events[0]?.code, events[0]?.status], [1, "error", "auth", 401]);
eq("it took one more request to find out, and no more", calls, [RESPONSES, MODELS]);
check("what OpenAI said about the key is kept", /Incorrect API key/.test(events[0]?.detail || ""), events[0]);

// 2. Nothing answers at all: that is the network.
plan = { [RESPONSES]: "blocked", [MODELS]: "blocked" };
events = await ask("openai");
eq("no reply from either: the connection", [events[0]?.type, events[0]?.code], ["error", "network"]);

// 3. The list of models answers and accepts the key: the first failure was the connection after all.
plan = { [RESPONSES]: "blocked", [MODELS]: { status: 200, body: { data: [{ id: "gpt-x", created: 1 }] } } };
events = await ask("openai");
eq("the key is fine and the request still failed: the connection", [events[0]?.type, events[0]?.code], ["error", "network"]);

// 4. A refusal the page can read needs no second request.
plan = { [RESPONSES]: WRONG };
events = await ask("openai");
eq("a readable refusal is reported as it is", [events[0]?.code, calls.length], ["auth", 1]);

// 5. The other services say so readably themselves; no second request is made for them.
plan = {};
events = await ask("deepseek");
eq("DeepSeek out of reach: the connection, after one request", [events[0]?.code, calls.length], ["network", 1]);
events = await ask("anthropic");
eq("Claude out of reach: the connection, after one request", [events[0]?.code, calls.length], ["network", 1]);

// 6. A reader who stops a request is not told anything went wrong.
plan = { [RESPONSES]: "blocked", [MODELS]: WRONG };
events = await ask("openai", `, signal: AbortSignal.abort()`);
eq("stopped by the reader: no error, and no second request", [events.map((e) => e.type).join(), calls.length], ["aborted", 1]);

// 7. A link in what OpenAI writes is a source only if a search was made. A translated passage
//    keeps the links of its original, and they must come through untouched.
const complete = (extra) => run(`completeChat({ provider: "openai", system: ["Translate."], messages: [{ role: "user", content: "..." }]${extra} })`);
const linked = "Reading too long is sloth. See [Bacon's Essays](https://example.org/essays).";
const written = [
  { type: "response.output_text.delta", delta: linked.slice(0, 30) },
  { type: "response.output_text.delta", delta: linked.slice(30) },
  { type: "response.completed", response: { usage: { input_tokens: 40, output_tokens: 12 } } },
];
plan = { [RESPONSES]: { sse: written } };
let reply = await complete("");
eq("with no search asked for, a link is left as it was written", [reply.ok, reply.text, reply.sources.length], [true, linked, 0]);
reply = await complete(", search: true");
eq("with a search offered but none made, the same", [reply.text, reply.sources.length], [linked, 0]);
plan = { [RESPONSES]: { sse: [{ type: "response.web_search_call.searching", item_id: "ws_1" }, { type: "response.output_item.done", item: { type: "web_search_call", action: { query: "bacon essays" } } }, ...written] } };
reply = await complete(", search: true");
eq("after a search, the link becomes a numbered source", [reply.text, reply.sources.map((s) => `${s.n} ${s.url} ${s.title}`), reply.usage?.searches], ["Reading too long is sloth. See[1].", ["1 https://example.org/essays Bacon's Essays"], 1]);

// 8. How hard each Claude model is asked to think. The smallest is asked for more than the
//    others, and given room for it: thinking is spent from the same allowance as the answer.
const MESSAGES = "POST https://api.anthropic.com/v1/messages";
plan = {
  [MESSAGES]: {
    sse: [
      { type: "message_start", message: { usage: { input_tokens: 30 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Done." } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } },
      { type: "message_stop" },
    ],
  },
};
const sentFor = async (model, extra = "") => {
  bodies.length = 0;
  const r = await run(`completeChat({ provider: "anthropic", model: ${JSON.stringify(model)}, system: ["The text."], messages: [{ role: "user", content: "hi" }], maxTokens: 400${extra} })`);
  return { ok: r.ok, text: r.text, effort: bodies[0]?.output_config?.effort, room: bodies[0]?.max_tokens, fallbacks: bodies[0]?.fallbacks };
};
eq("the smallest Claude model answers at medium effort, with room for the thinking", await sentFor("claude-haiku-5-5"), { ok: true, text: "Done.", effort: "medium", room: 4000 });
bodies.length = 0;
await run(`completeChat({ provider: "anthropic", model: "claude-haiku-5-5", system: ["The text."], messages: [{ role: "user", content: "hi" }], maxTokens: 8000 })`);
eq("twice the room when more was asked for to begin with", bodies[0]?.max_tokens, 16000);
eq("the same level for the brief, which asks for thought anyway", (await sentFor("claude-haiku-5-5", ", think: true")).effort, "medium");
eq("the default model answers at low effort, in the room it was given", await sentFor("claude-opus-5-5"), { ok: true, text: "Done.", effort: "low", room: 400, fallbacks: "default" });
eq("and takes medium for the brief", (await sentFor("claude-opus-5-5", ", think: true")).effort, "medium");
eq("the middle model likewise", [(await sentFor("claude-sonnet-5-5")).effort, (await sentFor("claude-sonnet-5-5", ", think: true")).effort], ["low", "medium"]);
eq("an old small model that takes no effort setting is sent none, and keeps its own allowance", await sentFor("claude-haiku-4-5"), { ok: true, text: "Done.", room: 400 });

// 9. A model that thinks its whole allowance away has written nothing. The reader is told that,
//    and what it cost is still counted.
plan = {
  [MESSAGES]: {
    sse: [
      { type: "message_start", message: { usage: { input_tokens: 30 } } },
      { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "max_tokens" }, usage: { output_tokens: 128000 } },
      { type: "message_stop" },
    ],
  },
};
const spent = await run(`completeChat({ provider: "anthropic", model: "claude-haiku-5-5", system: ["The text."], messages: [{ role: "user", content: "hi" }] })`);
eq("all thought and no answer is reported as that, with the tokens it used", [spent.ok, spent.error?.code, spent.usage?.output], [false, "only-thinking", 128000]);

// 10. Claude ties a source to a stretch of its answer and sends the page's passage along. The
//     passage is kept behind the source's number. Where the stretch is nothing but that passage
//     again, in the page's language and not the note's, it is not written into the note.
const PASSAGE = "People who read at least once a week showed a slower decline in memory over the fourteen years of the study.";
const pieces = (words) => words.match(/[\s\S]{1,23}/g) || [];
const plainBlock = (index, words) => [{ type: "content_block_start", index, content_block: { type: "text", text: "" } }, ...pieces(words).map((text) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text } })), { type: "content_block_stop", index }];
const citedBlock = (index, words, passage = PASSAGE, url = "https://example.org/study") => [
  { type: "content_block_start", index, content_block: { type: "text", text: "", citations: [] } },
  { type: "content_block_delta", index, delta: { type: "citations_delta", citation: { type: "web_search_result_location", url, title: "A study of readers", encrypted_index: "x", cited_text: passage } } },
  ...pieces(words).map((text) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text } })),
  { type: "content_block_stop", index },
];
const claude = async (blocks, extra = `, lang: "zh"`) => {
  plan = { [MESSAGES]: { sse: [{ type: "message_start", message: { usage: { input_tokens: 30 } } }, ...blocks.flat(), { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 40 } }, { type: "message_stop" }] } };
  const r = await run(`completeChat({ provider: "anthropic", model: "claude-haiku-5-5", system: ["The text."], messages: [{ role: "user", content: "check this" }], search: true${extra} })`);
  return { text: r.text, quotes: (r.sources || []).map((s) => s.quotes || []), n: (r.sources || []).length };
};
let got = await claude([plainBlock(0, "一项追踪研究发现，每周读书的人认知衰退更慢"), citedBlock(1, PASSAGE), plainBlock(2, "。但这只是相关。")]);
eq("the page's passage, set down again after the answer's own statement, is left out of the note", got.text, "一项追踪研究发现，每周读书的人认知衰退更慢[1]。但这只是相关。");
eq("and is kept behind the source's number", got.quotes, [[PASSAGE]]);
got = await claude([plainBlock(0, "研究显示，"), citedBlock(1, "经常阅读的人认知衰退更慢"), plainBlock(2, "。")]);
eq("the answer's own words on a source are written out as before", got.text, "研究显示，经常阅读的人认知衰退更慢[1]。");
eq("with the passage they rest on kept behind the number all the same", got.quotes, [[PASSAGE]]);
got = await claude([plainBlock(0, "A long study found a link. "), citedBlock(1, PASSAGE + " "), plainBlock(2, "It shows no cause.")], `, lang: "en"`);
eq("in an English note an English passage may be the sentence itself: it stays, mark before the space", got.text, `A long study found a link. ${PASSAGE}[1] It shows no cause.`);
got = await claude([plainBlock(0, "结论如此"), citedBlock(1, ""), plainBlock(2, "。")]);
eq("a source tied to no words of its own is just a mark", [got.text, got.quotes], ["结论如此[1]。", [[PASSAGE]]]);
const FULLER = PASSAGE + " The effect held at every level of schooling.";
got = await claude([plainBlock(0, "每周读书的人认知衰退更慢"), citedBlock(1, FULLER, PASSAGE.slice(0, 90))]);
eq("where the model wrote out more of the page than the service quotes, what it wrote is what is kept", [got.text, got.quotes], ["每周读书的人认知衰退更慢[1]", [[FULLER]]]);
// As often as not the sentence set down is another sentence of the same page than the one the service quotes.
const ELSEWHERE = "Higher scores at the outset went with more reading three years later, not the other way about.";
got = await claude([plainBlock(0, "也有分析提示二者互相影响"), citedBlock(1, ELSEWHERE), plainBlock(2, "。")]);
eq("a whole sentence in the page's language is the page speaking, whichever of its sentences it is", [got.text, got.quotes], ["也有分析提示二者互相影响[1]。", [[ELSEWHERE, PASSAGE]]]);
got = await claude([plainBlock(0, "研究者称之为"), citedBlock(1, "cognitive flexibility"), plainBlock(2, "。")]);
eq("a term left in the page's language inside the note's own sentence stays where it is", got.text, "研究者称之为cognitive flexibility[1]。");
got = await claude([plainBlock(0, "原文写道 "), citedBlock(1, "slower decline in memory over"), plainBlock(2, "。")]);
eq("a short phrase is left out only when it repeats the quoted passage", [got.text, got.quotes], ["原文写道[1]。", [[PASSAGE]]]);
got = await claude([plainBlock(0, "A study found: "), citedBlock(1, "每周至少读一次书的老年人在十四年的随访中记忆衰退更慢。", "每周至少读一次书的老年人在十四年的随访中记忆衰退更慢。"), plainBlock(2, " That is a link, not a cause.")], `, lang: "en"`);
eq("the same the other way round: a Chinese sentence from a page is kept out of an English note", [got.text, got.quotes], ["A study found:[1] That is a link, not a cause.", [["每周至少读一次书的老年人在十四年的随访中记忆衰退更慢。"]]]);
got = await claude([plainBlock(0, "每周读书的人认知衰退更慢"), citedBlock(1, PASSAGE), plainBlock(2, "。")], "");
eq("with no language given, the note's own words so far say which language it is in", got.text, "每周读书的人认知衰退更慢[1]。");
got = await claude([plainBlock(0, "甲"), citedBlock(1, "", "First passage of the page, long enough to keep."), plainBlock(2, "乙"), citedBlock(3, "", "Second passage of the same page, also long enough."), plainBlock(4, "丙"), citedBlock(5, "", "First passage of the page, long enough to keep."), plainBlock(6, "丁"), citedBlock(7, "", "A passage from another page altogether, kept apart.", "https://example.com/other")]);
eq("one source cited for two passages keeps both, once each; another source keeps its own", [got.text, got.quotes], ["甲[1]乙[1]丙[1]丁[2]", [["First passage of the page, long enough to keep.", "Second passage of the same page, also long enough."], ["A passage from another page altogether, kept apart."]]]);
eq("a statement that only shares a few words with the page is not taken for the page", [run(`repeatsPassage("Reading slows cognitive decline, one study of older adults suggests.", ${JSON.stringify(PASSAGE)})`), run(`repeatsPassage(${JSON.stringify(PASSAGE.slice(8, 100))}, ${JSON.stringify(PASSAGE)})`), run(`repeatsPassage("“" + ${JSON.stringify(PASSAGE.toUpperCase())} + "”", ${JSON.stringify(PASSAGE)})`)], [false, true, true]);

done("the service layer, offline");
