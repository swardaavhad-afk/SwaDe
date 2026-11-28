#!/usr/bin/env node
/**
 * Dependency-free responsive screenshots via the Chrome DevTools Protocol.
 * Uses Node's built-in WebSocket (Node ≥ 22) and a locally installed Chrome.
 *
 * Usage:
 *   node scripts/screenshot.mjs <url> <out.png> [width=390] [height=844] [fullPage=1] [js-to-run-after-load]
 * The optional JS runs in the page (e.g. click a button), then we wait 2.5s before capturing.
 * Env: CHROME_PATH to override the browser location.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, out, w = "390", h = "844", full = "1", script] = process.argv.slice(2);
if (!url || !out) {
  console.error("usage: node scripts/screenshot.mjs <url> <out.png> [width] [height] [fullPage]");
  process.exit(1);
}

const CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), "swade-shot-"));
const chrome = spawn(
  CANDIDATES[0],
  ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  throw new Error("Chrome did not start");
}

try {
  const ws = new WebSocket(await getTarget());
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method) events.push(msg.method);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  const width = Number(w);
  const height = Number(h);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await send("Page.navigate", { url });
  for (let i = 0; i < 100 && !events.includes("Page.loadEventFired"); i++) await sleep(100);
  await sleep(1200); // fonts + hydration
  if (script) {
    const r = await send("Runtime.evaluate", { expression: script, awaitPromise: true });
    if (r.exceptionDetails) console.warn("script error:", r.exceptionDetails.text);
    await sleep(2500);
  }

  let clip;
  if (full === "1") {
    const { cssContentSize } = await send("Page.getLayoutMetrics");
    clip = { x: 0, y: 0, width, height: Math.ceil(cssContentSize.height), scale: 1 };
    // Report horizontal overflow — a common mobile layout bug.
    if (cssContentSize.width > width + 1) console.warn(`WARN horizontal overflow: content ${cssContentSize.width}px > ${width}px`);
  }
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full === "1", clip });
  writeFileSync(out, Buffer.from(data, "base64"));
  console.log(`saved ${out}`);
  ws.close();
} finally {
  chrome.kill();
}
