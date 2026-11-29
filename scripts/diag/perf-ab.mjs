#!/usr/bin/env node
/**
 * A/B task-creation timing: alternates between two running builds, creating the
 * same task on each, and reports wall time (submit → task page) and the number
 * of Supabase requests the server logged in that window (needs SWADE_TIMING=1).
 *
 *   node --env-file=.env.local scripts/diag/perf-ab.mjs <A url> <A log> <B url> <B log> <rounds>
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { launch, sleep } from "../lib/cdp.mjs";
const [aUrl, aLog, bUrl, bLog, roundsArg] = process.argv.slice(2);
const rounds = Number(roundsArg ?? 4);
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const lines = (f) => readFileSync(f, "utf8").split(/\r?\n/).filter((l) => l.includes("[timing]"));
const users = [];
async function measure(base, log) {
  const email = `e2e-perf-${randomUUID().slice(0, 8)}@example.com`, password = `E2e-${randomUUID()}`;
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Perf Test" } });
  users.push(data.user.id);
  await admin.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
  const page = await launch({ width: 1280, height: 900 });
  try {
    await page.goto(`${base}/signin?next=%2Fapp`);
    await page.waitFor(`document.querySelector('form [name=email]')`);
    await page.fill("email", email); await page.fill("password", password);
    await page.eval(`document.querySelector('button[type=submit]').click()`);
    await page.waitFor(`location.pathname === '/app'`, { timeout: 90000 });
    await page.waitFor(`document.querySelector('#new-task-request')`, { timeout: 60000 });
    await sleep(1500);
    const before = lines(log);
    const t0 = Date.now();
    await page.eval(`(() => { const el = document.querySelector('#new-task-request');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'Find a plumber to fix a leaking tap in Amrutdham tomorrow');
      el.closest('form').requestSubmit(); })()`);
    await page.waitFor(`location.pathname.startsWith('/app/tasks/')`, { timeout: 180000 });
    const secs = (Date.now() - t0) / 1000;
    await page.waitFor(`document.readyState === 'complete'`, { timeout: 60000 });
    await sleep(1500);
    const window = lines(log).slice(before.length);
    const reqMs = window.map((l) => Number(l.match(/(\d+)ms$/)?.[1] ?? 0));
    return { secs, requests: window.length, failed: window.filter((l) => l.includes("FAILED")).length, sumReqMs: reqMs.reduce((a, b) => a + b, 0), catalog: window.filter((l) => /service_(categories|subcategories|areas)/.test(l)).length };
  } finally { await page.close().catch(() => {}); }
}
const results = { A: [], B: [] };
try {
  // Warm-up (not counted): first request after start compiles routes and fills caches.
  await measure(aUrl, aLog); await measure(bUrl, bLog);
  for (let r = 0; r < rounds; r++) {
    const order = r % 2 === 0 ? ["A", "B"] : ["B", "A"];
    for (const k of order) {
      const m = await measure(k === "A" ? aUrl : bUrl, k === "A" ? aLog : bLog);
      results[k].push(m);
      console.log(`round ${r + 1} ${k}: ${m.secs.toFixed(1)} s, ${m.requests} requests (${m.catalog} catalog), ${m.failed} failed, request time sum ${(m.sumReqMs / 1000).toFixed(1)} s`);
    }
  }
} finally { for (const id of users) await admin.auth.admin.deleteUser(id); }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
for (const k of ["A", "B"]) {
  const r = results[k];
  console.log(`${k}: median ${med(r.map((x) => x.secs)).toFixed(1)} s, median requests ${med(r.map((x) => x.requests))}, median catalog reads ${med(r.map((x) => x.catalog))}, median request-time sum ${(med(r.map((x) => x.sumReqMs)) / 1000).toFixed(1)} s`);
}
