// Builds the single file. Sources are written as separate files so each part can be read and
// checked on its own; this script concatenates them, in the order below, into dist/Marginalia.html.
// No dependencies: the output must open from disk in Chrome with nothing installed.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => join(ROOT, "src", p);

/** Order matters: everything shares one scope, later files use what earlier ones define. */
export const CSS = ["tokens.css", "base.css", "components.css", "home.css", "reader.css", "hero.css"];
export const JS = [
  "util.js",
  "i18n.js",
  "icons.js",
  "settings.js",
  "article.js",
  "html-import.js",
  "library.js",
  "db.js",
  "providers.js",
  "prompts.js",
  "ask.js",
  "translate.js",
  "ui.js",
  "export.js",
  "reader-anchor.js",
  "reader-answer.js",
  "reader-lens.js",
  "reader-margin.js",
  "reader-brief.js",
  "reader-notebook.js",
  "reader-translate.js",
  "reader.js",
  "settings-ui.js",
  "import-ui.js",
  "hero-assets.js",
  "hero.js",
  "home.js",
  "app.js",
  "dev.js",
];

const read = (p) => readFileSync(p, "utf8");
/** Anything inlined into a <script> must not be able to close it. */
const safeScript = (s) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

export function build({ strict = false, quiet = false } = {}) {
  const missing = [];
  const take = (dir, names) =>
    names
      .filter((n) => {
        const ok = existsSync(src(join(dir, n)));
        if (!ok) missing.push(`${dir}/${n}`);
        return ok;
      })
      .map((n) => `/* ── ${dir}/${n} ── */\n${read(src(join(dir, n)))}`)
      .join("\n\n");

  const css = take("css", CSS);
  const js = take("js", JS);
  if (strict && missing.length) throw new Error(`missing sources: ${missing.join(", ")}`);
  // Everything shares one scope, so one slip of syntax anywhere stops the whole page. A strict
  // build reads the joined script as code (without running it) and refuses to write a page
  // that would not start. The error names the line; the banner above it names the file.
  if (strict) new vm.Script(`(() => {\n"use strict";\n${js}\n})();`, { filename: "Marginalia.js" });

  const contentDir = src("content");
  const samples = existsSync(contentDir)
    ? readdirSync(contentDir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => JSON.parse(read(join(contentDir, f))))
    : [];

  const boot = read(src("boot.js"));
  let html = read(src("index.html"));
  const put = (mark, value) => {
    if (!html.includes(mark)) throw new Error(`index.html has no ${mark}`);
    html = html.split(mark).join(value);
  };
  put("/*__BOOT__*/", safeScript(boot));
  put("/*__CSS__*/", css.replace(/<\/style/gi, "<\\/style"));
  put("__SAMPLES__", safeScript(JSON.stringify(samples)));
  put("/*__JS__*/", safeScript(`(() => {\n"use strict";\n${js}\n})();`));

  mkdirSync(join(ROOT, "dist"), { recursive: true });
  const out = join(ROOT, "dist", "Marginalia.html");
  writeFileSync(out, html);
  if (!quiet) {
    const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
    console.log(`built ${out}`);
    console.log(`  total ${kb(Buffer.byteLength(html))} · css ${kb(Buffer.byteLength(css))} · js ${kb(Buffer.byteLength(js))} · samples ${samples.length}`);
    if (missing.length) console.log(`  not written yet: ${missing.join(", ")}`);
  }
  return { out, missing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) build({ strict: process.argv.includes("--strict") });
