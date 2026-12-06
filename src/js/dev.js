// For the checks in tools/checks: opening the file with ?mgdev exposes one function that
// evaluates code inside the app's scope, so a test can call the same functions the page does,
// and adds a stand-in model service that answers from a script (no key, no network, no cost).
// None of this exists unless that parameter is present, and it gives nothing DevTools would not.
if (new URLSearchParams(location.search).has("mgdev")) {
  window.__mg = (code) => eval(code);

  PROVIDERS.mock = { key: "mock", name: "Mock", search: true, defaultModel: "mock-1", keysUrl: "", keyHint: "" };
  DEV_MOCK = async function* (req) {
    const cfg = window.__mgMock || {};
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__mgLastRequest = { system: req.system, messages: req.messages, search: req.search, think: req.think, json: req.json };
    if (cfg.error) return yield { type: "error", code: cfg.error, detail: cfg.detail, provider: "mock" };
    if (req.json) {
      await wait(cfg.jsonDelay ?? 300);
      const data = typeof cfg.json === "function" ? cfg.json(req) : cfg.json || {};
      yield { type: "text", text: JSON.stringify(data) };
      yield { type: "usage", usage: { input: 8400, cached: 0, output: 900, searches: 0 } };
      return yield { type: "done" };
    }
    if (req.search && cfg.search) {
      yield { type: "search", queries: cfg.queries || ["mock query"] };
      await wait(cfg.searchDelay ?? 500);
    }
    // A request to translate is answered passage by passage, in the form the real services use.
    const last = String(req.messages[req.messages.length - 1]?.content || "");
    const asked = last.includes("Translate these:") ? [...last.split("Translate these:")[1].split("Context only")[0].matchAll(/\[\[([\w-]+)\]\]\n([^\n]*)/g)] : null;
    const translated = asked && asked.map((m) => `[[${m[1]}]]\n${typeof cfg.translate === "function" ? cfg.translate(m[1], m[2]) : `（译）${m[2].replace(/^(#+|-|>)\s*/, "").slice(0, 48)}`}`).join("\n\n");
    const text = asked ? translated : typeof cfg.text === "function" ? cfg.text(req) : cfg.text || "A mock answer.";
    const step = cfg.chunk || 4;
    for (let i = 0; i < text.length; i += step) {
      if (req.signal?.aborted) return yield { type: "aborted" };
      yield { type: "text", text: text.slice(i, i + step) };
      await wait(cfg.delay ?? 14);
    }
    if (req.search && cfg.search && cfg.sources?.length) {
      yield { type: "sources", sources: cfg.sources };
      if (cfg.final) yield { type: "final", text: cfg.final };
    }
    yield { type: "usage", usage: { input: 8123, cached: 7900, output: Math.round(text.length / 3), searches: req.search && cfg.search ? 1 : 0 } };
    yield { type: "done", truncated: !!cfg.truncated };
  };
}
