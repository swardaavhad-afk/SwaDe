/**
 * Minimal Chrome DevTools Protocol driver (no dependencies).
 * Uses Node's built-in WebSocket (Node ≥ 22) and a locally installed Chrome.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ width = 390, height = 844 } = {}) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), "swade-cdp-"));
  const chrome = spawn(
    CANDIDATES[0],
    ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"],
    { stdio: "ignore" },
  );

  let wsUrl;
  for (let i = 0; i < 50 && !wsUrl; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      wsUrl = list.find((t) => t.type === "page")?.webSocketDebuggerUrl;
    } catch {
      /* starting */
    }
    if (!wsUrl) await sleep(200);
  }
  if (!wsUrl) throw new Error("Chrome did not start");

  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method) events.push(msg);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 768 });

  const page = {
    send,
    events,
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    },
    async goto(url) {
      await send("Page.navigate", { url });
      // Streamed pages finish when their last Supabase query does; allow for latency spikes.
      await page.waitFor("document.readyState === 'complete'", { timeout: 45000, label: "page load" });
      await sleep(600); // hydration
    },
    /** Poll a JS expression until truthy. */
    async waitFor(expression, { timeout = 15000, label } = {}) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        try {
          if (await page.eval(`Boolean(${expression})`)) return;
        } catch {
          /* navigating */
        }
        await sleep(150);
      }
      throw new Error(`Timed out waiting for: ${label ?? expression}`);
    },
    path: () => page.eval("location.pathname + location.search"),
    text: () => page.eval("document.body.innerText"),
    /** Set an input's value by name (works for uncontrolled inputs/selects). */
    fill: (name, value) =>
      page.eval(`(() => {
        const el = document.querySelector('[name=${JSON.stringify(name)}]');
        if (!el) throw new Error('no field ${name}');
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()`),
    /** Click the first button/link whose visible text includes `label`. */
    click: (label) =>
      page.eval(`(() => {
        const els = [...document.querySelectorAll('button, a')].filter(e => e.offsetParent !== null);
        const el = els.find(e => e.innerText.trim().includes(${JSON.stringify(label)}));
        if (!el) throw new Error('no clickable: ${label.replace(/'/g, "")}');
        el.click();
      })()`),
    async screenshot(out) {
      const { cssContentSize } = await send("Page.getLayoutMetrics");
      const { data } = await send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height: Math.ceil(cssContentSize.height), scale: 1 },
      });
      writeFileSync(out, Buffer.from(data, "base64"));
    },
    async close() {
      try {
        ws.close();
      } finally {
        chrome.kill();
      }
    },
  };
  return page;
}
