// Opens the built file from disk, exactly as a reader would, and reports script errors.
//   node tools/checks/smoke.mjs [screenshot.png] [#/hash]
import { launch } from "../cdp.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const shot = process.argv[2];
const hash = process.argv[3] || "";
const p = await launch({ width: 1440, height: 900, dpr: 1 });
await p.goto("file://" + join(ROOT, "dist/Marginalia.html") + hash);
await p.waitFor("document.documentElement.dataset.ready==='1'", 8000).catch((e) => console.log("not ready:", e.message));
console.log("theme/lang:", await p.eval("document.documentElement.dataset.theme+' / '+document.documentElement.dataset.lang"));
console.log("text:", (await p.eval("document.body.innerText")).slice(0, 240).replace(/\n+/g, " | "));
if (shot) await p.screenshot(shot);
console.log(p.errors.length ? "ERRORS:\n" + p.errors.join("\n") : "no script errors");
await p.close();
