// The cover's behaviour, in real Chrome: it draws, follows the pointer and the theme, rests when
// it cannot be seen, is let go of when the reader leaves, keeps still for those who asked, and
// falls back to a still where WebGPU is missing.   node tools/checks/hero.e2e.mjs
import { openApp } from "./page.mjs";
import { check, done } from "./harness.mjs";

const state = (p) => p.eval(`(() => { const s = document.querySelector(".hero-stage"); return s ? { live: s.dataset.live || null, still: s.classList.contains("is-still"), box: [s.clientWidth, s.clientHeight], position: getComputedStyle(s).position, ...(s.__hero?.state || {}) } : null; })()`);
const clean = (p) => p.errors.filter((e) => !/401|Failed to load resource/.test(e));

/* ── drawn live, beside the words ── */
{
  const p = await openApp({ lang: "zh", theme: "light", dpr: 2 });
  await p.sleep(4200);
  const a = await state(p);
  check("drawn with WebGPU", a?.mode === "webgpu" && a.live === "1" && !a.still, a);
  // The cover draws fewer pixels rather than fewer frames when a machine cannot keep up (see the
  // end of draw() in hero.js), so on a busy or warm machine the scale may already be below 1 here.
  check("two samples per CSS pixel each way, fewer only where frames ran slow, within the budget", a && a.scale <= 1 && a.scale >= 0.45 && Math.abs(a.width - a.box[0] * 2 * a.scale) <= 2 && a.width * a.height <= 3.71e6, a);
  if (a && a.scale < 1) console.log(`  note: this machine was slow enough just now for the cover to draw at ${Math.round(a.scale * 100)}% of its full resolution`);
  check("beside the words in a wide window", a && a.position === "absolute" && a.strip === false, a);
  await p.sleep(600);
  const b = await state(p);
  check("it keeps turning", b.frames > a.frames + 20, [a.frames, b.frames]);
  check("the lens rests over the sheets on the left", Math.abs(b.lens[0] - 0.17) < 0.05 && Math.abs(b.lens[1] + 0.02) < 0.05, b.lens);

  // the pointer takes the lens with it
  for (let i = 0; i <= 10; i++) {
    await p.move(1440 * (0.5 + 0.24 * (i / 10)), 900 * (0.6 - 0.18 * (i / 10)));
    await p.sleep(30);
  }
  await p.sleep(1500);
  const c = await state(p);
  const stage = JSON.parse(await p.eval(`JSON.stringify((({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(".hero-stage").getBoundingClientRect()))`));
  const wantX = ((1440 * 0.74 - stage.x) / stage.width) * 2 - 1;
  const wantY = -(((900 * 0.42 - stage.y) / stage.height) * 2 - 1);
  check("the lens follows the pointer", Math.abs(c.lens[0] - wantX) < 0.04 && Math.abs(c.lens[1] - wantY) < 0.04, { lens: c.lens, want: [wantX, wantY] });
  await p.move(200, 880);
  await p.sleep(1600);
  const d = await state(p);
  check("and goes back when the pointer leaves the wheel", Math.abs(d.lens[0] - 0.17) < 0.05, d.lens);

  // the ground changes under it
  await p.app(`setTheme("dark")`);
  await p.sleep(1800);
  const e = await state(p);
  check("it follows the theme", e.ground > 2 && d.ground < 0.3, [d.ground, e.ground]);

  // out of sight, it rests
  // (three short rows do not make a page long enough to scroll the cover away, so lengthen it)
  await p.eval(`(() => { const d = document.createElement("div"); d.id = "spacer"; d.style.height = "2400px"; document.body.appendChild(d); scrollTo(0, document.body.scrollHeight); })()`);
  await p.sleep(500);
  check("the cover is out of the window", await p.eval(`document.querySelector(".hero-stage").getBoundingClientRect().bottom < 0`));
  const f1 = (await state(p)).frames;
  await p.sleep(700);
  const f2 = (await state(p)).frames;
  check("it stops drawing when scrolled out of sight", f2 - f1 <= 1, [f1, f2]);
  await p.eval(`(() => { scrollTo(0, 0); document.getElementById("spacer").remove(); })()`);
  await p.sleep(700);
  check("and starts again when back in view", (await state(p)).frames > f2 + 10);

  // leaving the page lets go of it; coming back makes a new one
  await p.eval(`location.hash = "#/read/on-thinking-for-oneself"`);
  await p.waitFor(`!!document.querySelector(".reader, .rd, [data-view='reader']") || !document.querySelector(".hero-stage")`, 8000);
  await p.sleep(500);
  check("gone with the home page", await p.eval(`!document.querySelector(".hero-stage")`));
  await p.eval(`location.hash = "#/"`);
  await p.waitFor(`!!document.querySelector(".hero-stage")`, 8000);
  await p.sleep(2500);
  const g = await state(p);
  check("drawn afresh on return", g?.mode === "webgpu" && g.live === "1" && g.frames > 30, g);
  check("no script or shader errors", clean(p).length === 0, clean(p).slice(0, 6));
  await p.close();
}

/* ── a narrow window: a strip of its own under the words ── */
{
  const p = await openApp({ lang: "zh", theme: "light", dpr: 2, width: 820, height: 900, rebuild: false });
  await p.sleep(3200);
  const a = await state(p);
  const below = await p.eval(`document.querySelector(".hero-stage").getBoundingClientRect().top >= document.querySelector(".hero-copy").getBoundingClientRect().bottom - 1`);
  check("narrow: the cover is a strip under the words", a && a.position === "relative" && a.strip === true && below && a.box[0] === 820 && a.box[1] >= 270, { ...a, below });
  check("narrow: drawn live", a?.mode === "webgpu" && a.live === "1", a);
  check("narrow: no errors", clean(p).length === 0, clean(p).slice(0, 6));
  await p.close();
}

/* ── for a reader who asked for less motion: one frame, redrawn only when the ground changes ── */
{
  const p = await openApp({ lang: "zh", theme: "light", dpr: 2, rebuild: false });
  await p.media({ "prefers-reduced-motion": "reduce" });
  await p.reload();
  await p.waitFor("document.documentElement.dataset.ready==='1'", 10000);
  await p.sleep(1600);
  const a = await state(p);
  await p.sleep(900);
  const b = await state(p);
  check("reduced motion: drawn, then still", a?.mode === "webgpu" && a.frames >= 1 && b.frames === a.frames, [a?.frames, b?.frames]);
  await p.app(`setTheme("dark")`);
  await p.sleep(900);
  const c = await state(p);
  check("reduced motion: redrawn once for the new ground", c.frames === b.frames + 1 && c.ground > 2, c);
  check("reduced motion: no errors", clean(p).length === 0, clean(p).slice(0, 6));
  await p.close();
}

/* ── no WebGPU: a still takes its place, and follows the theme ── */
{
  const p = await openApp({ lang: "zh", theme: "light", dpr: 2, gpu: false, rebuild: false });
  await p.sleep(1200);
  const a = await state(p);
  const bg1 = await p.eval(`document.querySelector(".hero-stage").style.backgroundImage`);
  check("no WebGPU: the still is shown", a?.mode === "still" && a.still && /^url\("data:image\/webp/.test(bg1), a);
  await p.app(`setTheme("dark")`);
  await p.sleep(800);
  const bg2 = await p.eval(`document.querySelector(".hero-stage").style.backgroundImage`);
  check("no WebGPU: the still changes with the theme", /^url\("data:image\/webp/.test(bg2) && bg2 !== bg1);
  check("no WebGPU: no errors", clean(p).length === 0, clean(p).slice(0, 6));
  await p.close();
}

done("cover");
