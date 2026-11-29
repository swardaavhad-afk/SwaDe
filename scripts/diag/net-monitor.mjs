#!/usr/bin/env node
/**
 * Connectivity monitor for diagnosing flaky test runs: every 2 s it resolves
 * the Supabase host (DNS) and makes one small HTTPS request, and logs only
 * failures and slow results (> 3 s) with a timestamp. Prints no URLs or keys.
 *
 *   node --env-file=.env.local scripts/diag/net-monitor.mjs <minutes> > net.log
 */
import dns from "node:dns/promises";
const minutes = Number(process.argv[2] ?? 30);
const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
const host = new URL(base).hostname;
const end = Date.now() + minutes * 60_000;
let checks = 0, dnsFails = 0, httpFails = 0, slow = 0;
const stamp = () => new Date().toISOString().slice(11, 19);
while (Date.now() < end) {
  checks++;
  let s = performance.now();
  try { await dns.lookup(host); const ms = performance.now() - s; if (ms > 3000) { slow++; console.log(`${stamp()} DNS slow ${Math.round(ms)}ms`); } }
  catch (e) { dnsFails++; console.log(`${stamp()} DNS FAIL ${e.code}`); }
  s = performance.now();
  try {
    const r = await fetch(`${base}/rest/v1/`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }, signal: AbortSignal.timeout(20000) });
    await r.arrayBuffer();
    const ms = performance.now() - s; if (ms > 3000) { slow++; console.log(`${stamp()} HTTP slow ${Math.round(ms)}ms`); }
  } catch (e) { httpFails++; console.log(`${stamp()} HTTP FAIL ${e.cause?.code ?? e.name}`); }
  await new Promise((r) => setTimeout(r, 2000));
}
console.log(`summary checks=${checks} dnsFails=${dnsFails} httpFails=${httpFails} slow=${slow}`);
