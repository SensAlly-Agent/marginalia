// Loads source files into one shared scope in Node, the same way the built page shares one
// scope, so the logic that needs no DOM can be checked without a browser.
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

export function load(names, globals = {}, prelude = "") {
  const ctx = vm.createContext({
    console,
    URL,
    URLSearchParams,
    TextDecoder,
    TextEncoder,
    fetch,
    Headers,
    Request,
    Response,
    AbortController,
    AbortSignal,
    ReadableStream,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    structuredClone,
    crypto,
    Date,
    Math,
    JSON,
    ...globals,
  });
  // The prelude runs after the first file (util.js), standing in for the parts that need a browser.
  names.forEach((n, i) => {
    vm.runInContext(readFileSync(join(ROOT, "src/js", n), "utf8"), ctx, { filename: n });
    if (i === 0 && prelude) vm.runInContext(prelude, ctx, { filename: "prelude" });
  });
  return { ctx, run: (code) => vm.runInContext(code, ctx) };
}

let failed = 0;
let passed = 0;
export function check(name, cond, detail) {
  if (cond) passed++;
  else {
    failed++;
    console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  }
}
export function eq(name, got, want) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  check(name, a === b, `got  ${a}\n      want ${b}`);
}
export function done(label) {
  console.log(`${failed ? "FAILED" : "ok"} ${label}: ${passed} passed${failed ? `, ${failed} failed` : ""}`);
  if (failed) process.exitCode = 1;
}
