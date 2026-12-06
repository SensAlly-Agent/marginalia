// The cover, as rendered by WebGPU in real Chrome. Looked at by eye; also reports shader errors,
// frame rate and the renderer's state.
//
//   node tools/checks/hero.visual.mjs [light|dark|both] [--tall] [--wait=3600] [--name=x]
//        [--width=1440] [--height=900] [--dpr=2] [--hover=0.7,0.45] [--reduced] [--stage]
//
//   --hover=x,y   move the pointer to that point of the window (fractions) and let the lens follow
//   --reduced     as a reader who asked for less motion sees it
//   --stage       save only the cover, not the whole window
import { openApp } from "./page.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes("--" + name);
const value = (name, fallback = "") => (args.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3) || fallback;
const which = args[0] && !args[0].startsWith("--") ? args[0] : "both";
const tall = flag("tall");
const wait = Number(value("wait", "3600"));
const width = Number(value("width", "1440"));
const height = Number(value("height", "900"));
const dpr = Number(value("dpr", "2"));
const hover = value("hover") ? value("hover").split(",").map(Number) : null;
const suffix = value("name");
let failed = false;

for (const theme of which === "both" ? ["light", "dark"] : [which]) {
  const p = await openApp({ lang: "zh", theme, dpr, width, height, storage: { seenCover: !tall } });
  if (flag("reduced")) {
    await p.media({ "prefers-reduced-motion": "reduce" });
    await p.reload();
    await p.waitFor("document.documentElement.dataset.ready==='1'", 10000);
  }
  await p.sleep(wait);
  if (hover) {
    // Arrive as a hand does: from the side, in a few steps.
    for (let i = 0; i <= 12; i++) {
      await p.move(width * (0.2 + (hover[0] - 0.2) * (i / 12)), height * (0.8 + (hover[1] - 0.8) * (i / 12)));
      await p.sleep(30);
    }
    await p.sleep(Number(value("settle", "1400")));
  }
  const state = await p.eval(`(() => { const s = document.querySelector(".hero-stage"); return s ? JSON.stringify({ live: s.dataset.live || null, still: s.classList.contains("is-still"), ...(s.__hero?.state || {}) }) : "no stage"; })()`);
  const fps = await p.eval(`new Promise(r => { let n = 0; const t0 = performance.now(); const tick = () => { n++; performance.now() - t0 < 1000 ? requestAnimationFrame(tick) : r(n); }; requestAnimationFrame(tick); })`);
  console.log(`${theme}: ${state} · ${fps} fps`);
  const name = `hero-${theme}${tall ? "-tall" : ""}${suffix ? "-" + suffix : ""}.png`;
  if (flag("stage")) {
    const r = JSON.parse(await p.eval(`JSON.stringify((({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(".hero-stage").getBoundingClientRect()))`));
    await p.shot(name, { clip: r });
  } else await p.shot(name);
  const errs = p.errors.filter((e) => !/401|Failed to load resource/.test(e));
  if (errs.length) failed = true;
  console.log(errs.length ? "ERRORS:\n" + errs.slice(0, 12).join("\n") : "no script or shader errors");
  await p.close();
}
process.exit(failed ? 1 : 0);
