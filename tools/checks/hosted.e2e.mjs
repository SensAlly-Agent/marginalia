// The page as a visitor to a web address gets it, not as a file opened from disk: served over
// http from a folder below the root of a site, which is how GitHub Pages serves a project.
//
//   node tools/checks/hosted.e2e.mjs                  a local server, started here for the check
//   node tools/checks/hosted.e2e.mjs https://…/       an address that is already serving the page
//   … --services    also put a question to each model service with a key that cannot be right.
//                   The reply must be "wrong key": that shows a request from this address gets
//                   there and back. Nothing is spent, and no real key is used.
import http from "node:http";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "../cdp.mjs";
import { build } from "../build.mjs";
import { check, eq, done, ROOT } from "./harness.mjs";

const args = process.argv.slice(2);
const given = args.find((a) => /^https?:\/\//.test(a));
const services = args.includes("--services");
const built = join(ROOT, "dist/Marginalia.html");

let server = null;
let base = given;
if (!base) {
  build({ strict: true, quiet: true });
  const page = readFileSync(built);
  server = http.createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/marginalia") return res.writeHead(301, { location: "/marginalia/" }).end();
    if (path !== "/marginalia/" && path !== "/marginalia/index.html") return res.writeHead(404).end("not here");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(page);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  base = `http://localhost:${server.address().port}/marginalia/`;
}
if (!base.endsWith("/")) base += "/";
console.log(`  checking ${base}`);

// 1. What is served is, byte for byte, the file that was built and checked here.
const served = Buffer.from(await (await fetch(base, { cache: "no-store" })).arrayBuffer());
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
eq("the page served is the file that was built", sha(served).slice(0, 16), sha(readFileSync(built)).slice(0, 16));

const p = await launch({ width: 1440, height: 900, dpr: 1 });
p.app = (code) => p.eval(`window.__mg(${JSON.stringify(code)})`);
const ready = () => p.waitFor("document.documentElement.dataset.ready==='1'", 20000);

// 2. A first visit, with nothing stored: no debugging entry, and the interface in the visitor's language.
await p.goto(base);
await ready();
const first = JSON.parse(await p.eval(`JSON.stringify({ hook: typeof window.__mg, lang: document.documentElement.dataset.lang, browser: navigator.language, protocol: location.protocol, path: location.pathname, description: document.querySelector('meta[name=description]')?.content || "" })`));
eq("opened normally, the page has no debugging entry", first.hook, "undefined");
eq("the interface starts in the browser's language", first.lang, first.browser.toLowerCase().startsWith("zh") ? "zh" : "en");
check("it is running from a web address, in a folder of its own", /^https?:$/.test(first.protocol) && first.path.endsWith("/"), first);
check("the page describes itself, in English, to whoever links to it", /reading companion/i.test(first.description) && first.description.length > 80, first.description);

// 3. The same page with the checks' own entry: the shelf, the cover, a text.
await p.goto(`${base}?mgdev`);
await ready();
await p.app(`setSettings({ lang: "en", seenCover: true })`);
await p.sleep(1600);
const home = await p.app(`({ texts: Lib.items.length, rows: document.querySelectorAll(".shelf .row, .shelf-list > *").length, cover: (() => { const s = document.querySelector(".hero-stage"); return s ? { live: s.dataset.live || null, still: s.classList.contains("is-still") } : null; })(), secure: isSecureContext })`);
eq("the three sample texts are on the shelf", home.texts, 3);
check("the cover is drawn (live where the browser has WebGPU, a still picture where it has not)", !!home.cover && (home.cover.live === "1" || home.cover.still), home);

await p.app(`navigate({ name: "read", id: "on-thinking-for-oneself" })`);
await p.waitFor(`document.querySelectorAll("[data-block]").length > 50`, 10000);
const reading = JSON.parse(await p.eval(`JSON.stringify({ hash: location.hash, path: location.pathname, blocks: document.querySelectorAll("[data-block]").length, readers: document.querySelectorAll(".reader").length })`));
check("a text opens at an address below the same folder", reading.hash === "#/read/on-thinking-for-oneself" && reading.path === first.path && reading.blocks > 50 && reading.readers === 1, reading);
await p.eval(`history.back()`);
await p.waitFor(`!document.querySelector(".reader") && !!document.querySelector(".hero")`, 8000);
await p.eval(`history.forward()`);
await p.waitFor(`document.querySelectorAll("[data-block]").length > 50`, 8000);
eq("Back and Forward move between the shelf and the text, one page at a time", await p.eval(`document.querySelectorAll(".reader").length`), 1);

// 4. What the reader makes is kept by this address's own storage, and is there after a reload.
const id = await p.app(`(async () => { const a = textToArticle("Kept at this address\\n\\nA paragraph that should still be here after the page is loaded again. It is only here for the check.", { origin: "paste" }); await Lib.add(a); return a.id; })()`);
await p.reload();
await ready();
await p.sleep(500);
const kept = await p.app(`(async () => ({ onShelf: !!Lib.get(${JSON.stringify(id)}), text: !!(await Lib.text(${JSON.stringify(id)})), lang: SETTINGS.lang }))()`);
check("a text added here is still on the shelf after a reload, and so is the chosen language", kept.onShelf && kept.text && kept.lang === "en", kept);
await p.app(`Lib.remove(${JSON.stringify(id)})`);

// 5. Settings say where keys are kept in words that are true of a hosted page.
await p.app(`navigate({ name: "home" })`);
await p.sleep(400);
await p.app(`openSettings("service")`);
await p.waitFor(`document.querySelector(".set-note")`, 6000);
const note = await p.app(`({ shown: document.querySelector(".set-note").textContent, hosted: t("set.hosted"), local: t("set.local") })`);
check("the note about keys is the one for a web address, not the one for a file on disk", note.shown === note.hosted && note.shown !== note.local, note);
await p.key("Escape");

// 6. Optional: each service answers a request made from this address.
if (services) {
  for (const provider of ["deepseek", "openai", "anthropic"]) {
    const events = await p.app(`(async () => { const out = []; for await (const ev of streamChat({ provider: ${JSON.stringify(provider)}, key: "sk-invalid-key-for-testing", system: ["Reply with one word."], messages: [{ role: "user", content: "hi" }], maxTokens: 16 })) out.push({ type: ev.type, code: ev.code, status: ev.status }); return out; })()`);
    const error = events.find((ev) => ev.type === "error");
    check(`${provider}: a request from this address reaches the service, which turns the made-up key away`, !!error && error.code === "auth", events);
  }
}

// A wrong key at OpenAI is refused in a way the browser reports as a blocked request; the page
// then asks again somewhere it can read the answer (see openaiStream). That one line is expected.
const errors = p.errors.filter((e) => !/401|403|Failed to load resource/.test(e) && !(services && /api\.openai\.com\/v1\/responses.*CORS policy/.test(e)));
check("no script errors", errors.length === 0, errors.slice(0, 5));
await p.close();
server?.close();
done(`the page at a web address${services ? ", and the services from it" : ""}`);
