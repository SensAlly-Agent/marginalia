// A tiny Chrome DevTools Protocol driver, no dependencies (Node 22+ for the global WebSocket).
// Used by the checks in tools/checks/*.mjs to open the built single file exactly the way a
// reader will (file://), run code in the page, drive the mouse and keyboard, and take screenshots.

import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

// Where Chrome is usually found. Set CHROME to point at another build.
const USUAL = {
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  linux: "/usr/bin/google-chrome",
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
};
const CHROME = process.env.CHROME || USUAL[process.platform] || USUAL.darwin;

export async function launch({ headless = true, width = 1440, height = 900, dpr = 2, profile, gpu = true, port = 9333 + Math.floor(Math.random() * 500) } = {}) {
  const ownProfile = !profile;
  const dir = profile || mkdtempSync(join(tmpdir(), "mg-chrome-"));
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--hide-scrollbars",
    "--allow-file-access-from-files=false",
    `--window-size=${width},${height}`,
    // gpu: false stands for a machine or browser where WebGPU is simply not there.
    ...(gpu ? ["--enable-unsafe-webgpu", "--enable-features=WebGPU", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--enable-gpu", "--ignore-gpu-blocklist"] : ["--disable-gpu", "--disable-features=WebGPU"]),
    ...(headless ? ["--headless=new"] : ["--window-position=40,40"]),
    "about:blank",
  ];
  const proc = spawn(CHROME, args, { stdio: "ignore" });
  // A browser must not outlive the script that started it. A check that throws half-way would
  // otherwise leave one running, still drawing, and slow down every check after it.
  const reap = () => {
    try {
      proc.kill();
      if (ownProfile) rmSync(dir, { recursive: true, force: true });
    } catch {}
  };
  process.once("exit", reap);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(130));
  let version;
  for (let i = 0; i < 80; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      break;
    } catch {
      await sleep(125);
    }
  }
  if (!version) {
    proc.kill();
    throw new Error("Chrome did not start");
  }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((t) => t.type === "page");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });

  let seq = 0;
  const waiting = new Map();
  const listeners = new Set();
  const logs = [];
  const errors = [];
  ws.addEventListener("message", ({ data }) => {
    const msg = JSON.parse(data);
    // A reply to something this side asked: settle the promise that is waiting on it.
    const asked = msg.id ? waiting.get(msg.id) : null;
    if (asked) {
      waiting.delete(msg.id);
      if (msg.error) asked.rej(new Error(`${msg.error.message} ${msg.error.data ?? ""}`));
      else asked.res(msg.result);
      return;
    }
    // Otherwise it is news from the page: what it logged, and what went wrong in it.
    if (msg.method === "Runtime.consoleAPICalled") {
      const text = msg.params.args.map((a) => a.value ?? a.description ?? a.unserializableValue ?? "").join(" ");
      logs.push(`[${msg.params.type}] ${text}`);
      if (msg.params.type === "error") errors.push(text);
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      errors.push(`${d.text} ${d.exception?.description ?? ""} @${d.lineNumber}:${d.columnNumber}`);
    }
    if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") errors.push(`[log] ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`);
    for (const hear of listeners) hear(msg);
  });
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      waiting.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const once = (method, ms = 15000) =>
    new Promise((res, rej) => {
      const t = setTimeout(() => {
        listeners.delete(l);
        rej(new Error(`timeout waiting for ${method}`));
      }, ms);
      const l = (m) => {
        if (m.method === method) {
          clearTimeout(t);
          listeners.delete(l);
          res(m.params);
        }
      };
      listeners.add(l);
    });

  for (const domain of ["Page", "Runtime", "Log"]) await send(`${domain}.enable`);
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: false });

  const page = {
    send,
    logs,
    errors,
    async goto(url) {
      const loaded = once("Page.loadEventFired", 30000);
      await send("Page.navigate", { url });
      await loaded;
    },
    async reload() {
      const loaded = once("Page.loadEventFired", 30000);
      await send("Page.reload", { ignoreCache: true });
      await loaded;
    },
    /** Evaluates an expression (or an async IIFE body) in the page and returns its JSON value. */
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    },
    async waitFor(expression, ms = 10000, every = 100) {
      const end = Date.now() + ms;
      for (;;) {
        const v = await page.eval(expression).catch(() => false);
        if (v) return v;
        if (Date.now() > end) throw new Error(`waitFor timed out: ${expression}`);
        await sleep(every);
      }
    },
    async screenshot(path, { clip, scale, format = "png", quality } = {}) {
      const r = await send("Page.captureScreenshot", { format, ...(quality ? { quality } : {}), captureBeyondViewport: false, ...(clip ? { clip: { ...clip, scale: scale ?? 1 } } : {}) });
      writeFileSync(path, Buffer.from(r.data, "base64"));
      return path;
    },
    async resize(w, h, scale = dpr) {
      await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
    },
    async media(features) {
      await send("Emulation.setEmulatedMedia", { features: Object.entries(features).map(([name, value]) => ({ name, value })) });
    },
    async move(x, y) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
    },
    async click(x, y, { count = 1 } = {}) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: count });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: count });
    },
    async drag(x0, y0, x1, y1, steps = 12) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0, y: y0, button: "none" });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", buttons: 1, clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, button: "left", buttons: 1 });
      }
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", buttons: 0, clickCount: 1 });
    },
    async wheel(x, y, deltaY) {
      await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
    },
    async type(text) {
      await send("Input.insertText", { text });
    },
    async key(key, { code = key, modifiers = 0, text } = {}) {
      // A real Enter carries a carriage return; without it a form is not submitted.
      if (key === "Enter" && text === undefined && !modifiers) text = "\r";
      const base = { key, code, modifiers, windowsVirtualKeyCode: KEYCODES[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0) };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(text ? { text } : {}) });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    },
    /** Center of the first element matching a selector, in CSS pixels. */
    async center(selector) {
      const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,left:r.left,top:r.top}})()`);
      if (!r) throw new Error(`no element for ${selector}`);
      return r;
    },
    async clickOn(selector) {
      // Like a reader, bring it on screen before pressing it.
      await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return; const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 8) e.scrollIntoView({ block: "center", behavior: "instant" }); })()`);
      await sleep(60);
      const c = await page.center(selector);
      await page.click(c.x, c.y);
    },
    sleep,
    async close() {
      try {
        ws.close();
      } catch {}
      proc.kill();
      await sleep(150);
      if (ownProfile) rmSync(dir, { recursive: true, force: true });
      process.off("exit", reap);
    },
  };
  return page;
}

const KEYCODES = { Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, " ": 32 };
export const MOD = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
