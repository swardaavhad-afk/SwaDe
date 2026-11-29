#!/usr/bin/env node
/**
 * End-to-end provider portal journey (Phase 11): a provider with a listed
 * business, a SwaDe operator and an unrelated user. A quote request is seeded
 * so the dashboard has real work to count; everything else uses the real UI.
 *
 *   npm run build && npm start
 *   npm run test:e2e-portal            (BASE_URL defaults to http://localhost:3000)
 *
 * Fixtures are labelled "(test data)" and deleted afterwards.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { launch } from "./lib/cdp.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS_DIR;
const WIDTH = Number(process.env.WIDTH ?? 390);
const LONG = 60000;
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("SKIPPED: needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const users = [];
const providerIds = [];
const pages = [];
let failures = 0;
const tag = randomUUID().slice(0, 6);
const PHONE = `+9194${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const businessName = `E2E Portal Plumbing ${tag} (test data)`;

async function makeUser(name, role) {
  const email = `e2e-portal-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const { error: upErr } = await admin.from("profiles").update({ onboarded_at: new Date().toISOString(), ...(role ? { role } : {}) }).eq("id", data.user.id);
  if (upErr) throw new Error(upErr.message);
  return { id: data.user.id, email, password, name };
}
async function signIn(page, u, next) {
  await page.goto(`${BASE}/signin?next=${encodeURIComponent(next)}`);
  await page.waitFor(`document.querySelector('form [name=email]')`);
  await page.fill("email", u.email);
  await page.fill("password", u.password);
  await page.eval(`document.querySelector('button[type=submit]').click()`);
  await page.waitFor(`location.pathname === ${JSON.stringify(next)}`, { label: "signed in", timeout: LONG });
}
async function step(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : e}`);
    if (SHOTS) for (const [i, p] of pages.entries()) await p.screenshot(`${SHOTS}/FAIL-p${i}-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};
async function clickIn(page, selector, label) {
  await page.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(selector)}) ?? document;
    const btn = [...root.querySelectorAll('button')].find(b => b.innerText.trim().includes(${JSON.stringify(label)}));
    if (!btn) throw new Error('no button ${label.replace(/'/g, "")}');
    btn.click();
  })()`);
}
async function setField(page, selector, name, value) {
  await page.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)}).querySelector('[name="${name}"]');
    if (!el) throw new Error('no field ${name}');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}
async function setBox(page, selector, name, value, checked) {
  await page.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)}).querySelector('input[name="${name}"][value="${value}"]');
    if (!el) throw new Error('no checkbox ${name}=${value}');
    if (el.checked !== ${checked}) el.click();
  })()`);
}

let providerUser, operator, stranger, providerId;
const provider = async () => (await admin.from("providers").select("description, service_radius_km, listing_status, available_until, business_name, phone").eq("id", providerId).single()).data;
const events = async () => (await admin.from("provider_events").select("type, actor_role, data").eq("provider_id", providerId).order("created_at")).data ?? [];

const pPage = await launch({ width: WIDTH, height: 844 });
pages.push(pPage);
const sPage = await launch({ width: WIDTH, height: 844 });
pages.push(sPage);

try {
  providerUser = await makeUser("Portal Provider Test");
  operator = await makeUser("Portal Operator Test", "operator");
  stranger = await makeUser("Portal Stranger Test");
  const customer = await makeUser("Portal Customer Test");
  const { data: area } = await admin.from("service_areas").select("id").eq("slug", "nashik-amrutdham").single();
  const { data: prov, error: pErr } = await admin
    .from("providers")
    .insert({
      business_name: businessName,
      phone: PHONE,
      description: "Leak repairs (test data)",
      source: "self_registration",
      source_note: "Automated test fixture, not a real provider",
      consent_at: new Date().toISOString(),
      owner_user_id: providerUser.id,
      base_lat: 20.034,
      base_lng: 73.821,
      service_radius_km: 5,
    })
    .select("id")
    .single();
  if (pErr) throw new Error(`provider: ${pErr.message}`);
  providerId = prov.id;
  providerIds.push(prov.id);
  await admin.from("provider_services").insert({ provider_id: prov.id, category_id: "plumbing" });
  await admin.from("provider_areas").insert({ provider_id: prov.id, area_id: area.id });
  await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", prov.id);
  await admin.from("provider_events").insert({ provider_id: prov.id, actor_user_id: operator.id, actor_role: "operator", type: "listing_listed" });
  // One open quote request, so the dashboard has something real to count.
  const cClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  await cClient.auth.signInWithPassword({ email: customer.email, password: customer.password });
  const { data: task } = await cClient.from("tasks").insert({ user_id: customer.id, title: `Portal task ${tag} (test data)`, request_text: "Fix a tap (test data)" }).select("id").single();
  const { data: ap } = await admin
    .from("task_approvals")
    .insert({ task_id: task.id, user_id: customer.id, action: "send_quotation_request", risk: "medium", summary: "Send (test data)", expires_at: new Date(Date.now() + 3600_000).toISOString(), details: { providers: [{ id: prov.id, name: businessName }], brief: "Quotation request: Plumbing (test data)" } })
    .select("id")
    .single();
  await admin.from("task_approvals").update({ status: "approved" }).eq("id", ap.id);
  const { error: qrErr } = await admin.from("quote_requests").insert({ task_id: task.id, user_id: customer.id, provider_id: prov.id, approval_id: ap.id, provider_name: businessName, brief: "Quotation request: Plumbing (test data)", channel: "provider_inbox", status: "sent", expires_at: new Date(Date.now() + 48 * 3600_000).toISOString() });
  if (qrErr) throw new Error(`request: ${qrErr.message}`);

  await signIn(pPage, providerUser, "/providers");
  await signIn(sPage, operator, "/ops/issues");

  await step("the dashboard shows the listing honestly and real counts", async () => {
    await pPage.waitFor(`document.querySelector('[data-testid=provider-stats]')`, { label: "dashboard", timeout: LONG });
    const t = await pPage.text();
    expect(t.includes(businessName) && t.includes("Listed") && t.includes("Not verified yet"), "status and honest verification");
    const firstStat = await pPage.eval(`document.querySelector('[data-testid=provider-stats] a').innerText`);
    expect(firstStat.startsWith("1") && firstStat.includes("Quote requests to answer"), `quote request count: ${firstStat}`);
    expect(!/rating|★/i.test(t.replace(/doesn't show ratings/gi, "")), "no ratings shown");
    if (SHOTS) await pPage.screenshot(`${SHOTS}/p1-dashboard-${WIDTH}.png`);
  });

  await step("a registered provider is taken from the join page to the dashboard", async () => {
    await pPage.goto(`${BASE}/providers/join`);
    await pPage.waitFor(`location.pathname === '/providers'`, { label: "redirected", timeout: LONG });
  });

  await step("business name and phone are read-only; invalid edits are refused", async () => {
    await pPage.goto(`${BASE}/providers/profile`);
    await pPage.waitFor(`document.querySelector('form[aria-label="Your profile"]')`, { label: "profile form", timeout: LONG });
    const t = await pPage.text();
    expect(t.includes(businessName) && t.includes(PHONE), "name and phone shown");
    expect(!(await pPage.eval(`Boolean(document.querySelector('form[aria-label="Your profile"] [name=businessName], form[aria-label="Your profile"] [name=phone]'))`)), "name/phone must not be editable fields");
    await setBox(pPage, 'form[aria-label="Your profile"]', "categories", "plumbing", false);
    await clickIn(pPage, 'form[aria-label="Your profile"]', "Save changes");
    await pPage.waitFor(`document.body.innerText.includes('Choose at least one service')`, { label: "service required", timeout: LONG });
    const p = await provider();
    expect(p.description === "Leak repairs (test data)", "nothing saved on an invalid edit");
  });

  await step("the provider edits their profile; a new service is flagged for review and the team is told", async () => {
    await pPage.goto(`${BASE}/providers/profile`);
    await pPage.waitFor(`document.querySelector('form[aria-label="Your profile"]')`, { timeout: LONG });
    await setField(pPage, 'form[aria-label="Your profile"]', "description", "Leaks, taps and new fittings (test data)");
    await setField(pPage, 'form[aria-label="Your profile"]', "serviceRadiusKm", "8");
    await setBox(pPage, 'form[aria-label="Your profile"]', "categories", "electrical", true);
    await clickIn(pPage, 'form[aria-label="Your profile"]', "Save changes");
    await pPage.waitFor(`document.body.innerText.includes('The SwaDe team will review the new services')`, { label: "saved with review", timeout: LONG });
    const p = await provider();
    expect(p.description === "Leaks, taps and new fittings (test data)" && Number(p.service_radius_km) === 8, JSON.stringify(p));
    expect(p.listing_status === "listed", "listing stays live");
    const { data: svc } = await admin.from("provider_services").select("category_id").eq("provider_id", providerId);
    expect(svc.map((s) => s.category_id).sort().join(",") === "electrical,plumbing", JSON.stringify(svc));
    const ev = await events();
    const upd = ev.find((e) => e.type === "profile_updated");
    expect(upd?.actor_role === "provider" && upd.data.fields.includes("services") && upd.data.added_categories.includes("electrical"), JSON.stringify(upd));
    expect(ev.some((e) => e.type === "profile_review_needed"), "review flagged");
    const { data: n } = await admin.from("notifications").select("kind, link").eq("user_id", operator.id).eq("kind", "provider_review");
    expect(n?.length === 1 && n[0].link === `/ops/providers/${providerId}`, `staff notified: ${JSON.stringify(n)}`);
    const p2 = await provider();
    expect(p2.business_name === businessName && p2.phone === PHONE, "name and phone unchanged");
  });

  await step("staff see what changed and record the review", async () => {
    await sPage.goto(`${BASE}/ops/providers/${providerId}`);
    await sPage.waitFor(`document.querySelector('[data-testid=review-needed]')`, { label: "review banner", timeout: LONG });
    const t = await sPage.text();
    expect(t.includes("Changed:") && t.includes("travel distance") && t.includes("added services: electrical"), "history shows the changed fields");
    await setField(sPage, 'form[aria-label="Mark reviewed"]', "note", "Called the owner; they also do electrical work (test data).");
    await clickIn(sPage, 'form[aria-label="Mark reviewed"]', "Mark as reviewed");
    // Once recorded, the review is no longer outstanding and the banner goes away (that's the feedback).
    await sPage.waitFor(`!document.querySelector('[data-testid=review-needed]') && document.body.innerText.includes('profile reviewed')`, { label: "reviewed", timeout: LONG });
    const ev = await events();
    expect(ev.some((e) => e.type === "profile_reviewed" && e.actor_role === "operator"), "review recorded");
    await pPage.goto(`${BASE}/providers`);
    await pPage.waitFor(`document.querySelector('[data-testid=listing-status]')`, { timeout: LONG });
    expect(!(await pPage.text()).includes("with the SwaDe team for review"), "review notice cleared on the dashboard");
  });

  await step("the provider pauses their listing (availability cleared) and resumes it", async () => {
    await pPage.goto(`${BASE}/providers`);
    await pPage.waitFor(`document.querySelector('form[aria-label="Pause listing"]')`, { timeout: LONG });
    expect(await pPage.eval(`[...document.querySelectorAll('form[aria-label="Pause listing"] button')].find(b => b.innerText.includes('Pause')).disabled`), "pause needs the tick");
    await pPage.eval(`document.querySelector('form[aria-label="Pause listing"] input[name=confirm]').click()`);
    await clickIn(pPage, 'form[aria-label="Pause listing"]', "Pause my listing");
    await pPage.waitFor(`document.querySelector('[data-testid=listing-status]')?.innerText.includes('Paused by you')`, { label: "paused", timeout: LONG });
    let p = await provider();
    expect(p.listing_status === "unlisted" && p.available_until === null, JSON.stringify(p));
    await clickIn(pPage, 'form[aria-label="Resume listing"]', "Resume my listing");
    await pPage.waitFor(`document.querySelector('[data-testid=listing-status]')?.innerText.includes('Listed')`, { label: "resumed", timeout: LONG });
    p = await provider();
    expect(p.listing_status === "listed", JSON.stringify(p));
    const types = (await events()).map((e) => e.type);
    expect(types.includes("listing_paused_by_provider") && types.includes("listing_resumed_by_provider"), `events: ${types}`);
  });

  await step("a SwaDe team unlisting can't be undone by the provider", async () => {
    await sPage.goto(`${BASE}/ops/providers/${providerId}`);
    await sPage.waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.trim() === 'Unlist')`, { timeout: LONG });
    await sPage.eval(`[...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Unlist').click()`);
    await sPage.waitFor(`document.body.innerText.includes('listing unlisted')`, { label: "unlisted by staff", timeout: LONG });
    await pPage.goto(`${BASE}/providers`);
    await pPage.waitFor(`document.querySelector('[data-testid=listing-status]')`, { timeout: LONG });
    const t = await pPage.text();
    expect(t.includes("Not listed") && !t.includes("Resume my listing"), "no resume after a team decision");
  });

  await step("someone without a business sees no provider data", async () => {
    const xPage = await launch({ width: WIDTH, height: 844 });
    pages.push(xPage);
    await signIn(xPage, stranger, "/providers");
    await xPage.waitFor(`document.body.innerText.includes("doesn't have a business on SwaDe")`, { label: "no business", timeout: LONG });
    const html = await xPage.eval("document.documentElement.outerHTML");
    expect(!html.includes(businessName) && !html.includes(PHONE), "another provider's data leaked");
    await xPage.close();
    pages.pop();
  });
} finally {
  for (const p of pages) await p.close().catch(() => {});
  if (providerIds.length) {
    const { error } = await admin.from("providers").delete().in("id", providerIds);
    if (error) {
      failures++;
      console.log(`FAIL  cleanup: delete test providers\n      ${error.message}`);
    }
  }
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) {
      failures++;
      console.log(`FAIL  cleanup: delete test user\n      ${error.message}`);
    }
  }
}

console.log(failures ? `\n${failures} step(s) failed` : "\nAll portal steps passed");
process.exit(failures ? 1 : 0);
