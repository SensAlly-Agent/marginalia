// The service layer with no network: what a reader is told when a request fails in a way the
// page cannot look into.   node tools/checks/providers.test.mjs
import { load, check, eq, done } from "./harness.mjs";

// A stand-in for the browser's fetch. `plan` says what each address does:
// "blocked" (the page may not read the reply, as with a cross-origin refusal) or a reply.
const calls = [];
let plan = {};
async function fakeFetch(url, init = {}) {
  const method = init.method || "GET";
  calls.push(`${method} ${url}`);
  if (init.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
  const step = plan[`${method} ${url}`] || "blocked";
  if (step === "blocked") throw new TypeError("Failed to fetch");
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

done("the service layer, offline");
