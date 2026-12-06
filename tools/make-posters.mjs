// Takes the stills that stand in for the cover where WebGPU is not available: the cover as it
// really renders, photographed once on paper and once on ink, without the words over it.
//
//   node tools/make-posters.mjs      then      node tools/make-hero-assets.mjs
//
// A still shows the right-hand 55% of the cover at full height, on the page's own colour and
// fading into it at the left, the right and the top, so it can be hung at any size and its
// border cannot be seen. (The page fades the foot itself.)
import { openApp } from "./checks/page.mjs";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "blender/out");
const FROM = 0.45;

for (const theme of ["light", "dark"]) {
  const p = await openApp({ lang: "zh", theme, dpr: 1.5, width: 1440, height: 900 });
  // Only the picture: no words, no bar, no grain (the page lays its own grain over the still).
  await p.eval(`(() => { const s = document.createElement("style"); s.textContent = ".hero-copy,.hbar,.hero-scroll{visibility:hidden!important} body::before,body::after{display:none!important} .hero-stage{-webkit-mask-image:linear-gradient(to right,transparent ${FROM * 100}%,#000 ${FROM * 100 + 9}%,#000 92%,transparent 100%),linear-gradient(to bottom,transparent 0,#000 9%,#000 100%)!important;mask-image:linear-gradient(to right,transparent ${FROM * 100}%,#000 ${FROM * 100 + 9}%,#000 92%,transparent 100%),linear-gradient(to bottom,transparent 0,#000 9%,#000 100%)!important;-webkit-mask-composite:source-in!important;mask-composite:intersect!important}"; document.head.appendChild(s); })()`);
  await p.sleep(6500);
  const r = JSON.parse(await p.eval(`JSON.stringify((({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(".hero-stage").getBoundingClientRect()))`));
  const clip = { x: Math.round(r.x + r.width * FROM), y: r.y, width: Math.round(r.width * (1 - FROM)), height: r.height };
  const file = join(OUT, `poster-${theme}.webp`);
  await p.screenshot(file, { clip, format: "webp", quality: 80 });
  console.log(`${theme}: ${clip.width}×${clip.height} css px, ${(statSync(file).size / 1024).toFixed(0)} KB`);
  await p.close();
}
