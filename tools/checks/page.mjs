// Shared setup for checks that need the real page: builds, opens dist/Marginalia.html from disk
// with the dev hook on, and gives back helpers to run code inside the app's scope.
import { launch } from "../cdp.mjs";
import { build } from "../build.mjs";
import { ROOT } from "./harness.mjs";
import { join } from "node:path";

export const FILE = "file://" + join(ROOT, "dist/Marginalia.html");

export async function openApp({ hash = "", width = 1440, height = 900, dpr = 1, lang = "zh", theme = "light", rebuild = true, profile, gpu = true, storage = {} } = {}) {
  if (rebuild) build({ quiet: true });
  const p = await launch({ width, height, dpr, profile, gpu });
  // Settings are written before the app loads, the way a returning reader would have them.
  await p.goto(FILE + "?mgdev#/__blank");
  await p.eval(`(() => { const s = JSON.parse(localStorage.getItem("marginalia:settings") || "{}"); Object.assign(s, ${JSON.stringify({ lang, theme, seenCover: true, ...storage })}); localStorage.setItem("marginalia:settings", JSON.stringify(s)); })()`);
  // Only the hash differs, which is not a new page load, so set it and reload.
  await p.eval(`history.replaceState(null, "", ${JSON.stringify("?mgdev" + (hash || "#/"))})`);
  await p.reload();
  await p.waitFor("document.documentElement.dataset.ready==='1'", 10000);
  /** Runs code in the app's own scope. The code may be an expression or an async IIFE. */
  p.app = (code) => p.eval(`window.__mg(${JSON.stringify(code)})`);
  p.shot = (name, opts) => p.screenshot(join(ROOT, "shots", name), opts);
  return p;
}
