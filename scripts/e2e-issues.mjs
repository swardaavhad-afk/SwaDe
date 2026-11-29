#!/usr/bin/env node
/**
 * End-to-end issues journey (Phase 10): customer, provider, an operator, an
 * admin and an unrelated customer. The completed booking it starts from is
 * seeded directly in the database (earlier phases have their own journeys);
 * everything from the report onwards goes through the real UI.
 *
 *   npm run build && npm start
 *   npm run test:e2e-issues            (BASE_URL defaults to http://localhost:3000)
 *
 * Fixtures are labelled "(test data)" and deleted afterwards.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const { error: tableErr } = await admin.from("issues").select("id").limit(1);
if (tableErr?.code === "PGRST205") {
  console.log("SKIPPED: 20261129210000_issues.sql not applied yet");
  process.exit(2);
}

const users = [];
const providerIds = [];
const pages = [];
let failures = 0;
const tag = randomUUID().slice(0, 6);

// A real (tiny) PNG for the evidence upload.
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360f8cf00000301010018dd8db00000000049454e44ae426082",
  "hex",
);
const PNG_PATH = join(tmpdir(), `swade-e2e-${tag}.png`);
writeFileSync(PNG_PATH, PNG);

async function makeUser(name, role) {
  const email = `e2e-issues-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const { error: upErr } = await admin.from("profiles").update({ onboarded_at: new Date().toISOString(), ...(role ? { role } : {}) }).eq("id", data.user.id);
  if (upErr) throw new Error(upErr.message);
  return { id: data.user.id, email, password, name };
}

async function signIn(page, u, next = "/app") {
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
    if (SHOTS) for (const [i, p] of pages.entries()) await p.screenshot(`${SHOTS}/FAIL-i${i}-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};

async function fillIn(page, selector, values) {
  await page.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(selector)});
    if (!root) throw new Error('no container ${selector.replace(/'/g, "")}');
    for (const [name, value] of Object.entries(${JSON.stringify(values)})) {
      const el = root.querySelector('[name="' + name + '"]');
      if (!el) throw new Error('no field ' + name);
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
}
async function clickIn(page, selector, label) {
  await page.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(selector)}) ?? document;
    const btn = [...root.querySelectorAll('button')].find(b => b.innerText.trim().includes(${JSON.stringify(label)}));
    if (!btn) throw new Error('no button ${label.replace(/'/g, "")}');
    btn.click();
  })()`);
}
/** Attach a local file to a file input (CDP). */
async function attach(page, selector, path) {
  const { root } = await page.send("DOM.getDocument", { depth: -1 });
  const { nodeId } = await page.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  if (!nodeId) throw new Error(`no file input ${selector}`);
  await page.send("DOM.setFileInputFiles", { files: [path], nodeId });
}

let issueId;
let providerIssueId;
const issueRow = async (id = issueId) =>
  (await admin.from("issues").select("status, severity, outcome, assigned_to, first_response_at, description, sla_due_at, created_at").eq("id", id).single()).data;
const notesFor = async (userId) => (await admin.from("notifications").select("kind, title, body, link").eq("user_id", userId)).data ?? [];

// ------------------------------------------------------------- fixtures
let customer, providerUser, operator, adminUser, stranger;
const providerName = `E2E Issue Plumbing ${tag} (test data)`;
let taskId, bookingId;

async function seedCompletedBooking() {
  const { data: prov, error: pErr } = await admin
    .from("providers")
    .insert({
      business_name: providerName,
      phone: `+9195${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      source: "self_registration",
      source_note: "Automated test fixture, not a real provider",
      consent_at: new Date().toISOString(),
      owner_user_id: providerUser.id,
    })
    .select("id")
    .single();
  if (pErr) throw new Error(`provider: ${pErr.message}`);
  providerIds.push(prov.id);
  await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", prov.id);
  const cClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  await cClient.auth.signInWithPassword({ email: customer.email, password: customer.password });
  const { data: task, error: tErr } = await cClient
    .from("tasks")
    .insert({ user_id: customer.id, title: `Fix leaking tap ${tag} (test data)`, request_text: "Fix a leaking tap in Amrutdham (test data)" })
    .select("id")
    .single();
  if (tErr) throw new Error(`task: ${tErr.message}`);
  taskId = task.id;
  const step = async (s) => {
    const { error } = await admin.from("tasks").update({ state: s }).eq("id", taskId);
    if (error) throw new Error(`state ${s}: ${error.message}`);
  };
  for (const s of ["UNDERSTANDING", "PLANNED", "AWAITING_APPROVAL", "APPROVED", "EXECUTING", "WAITING_FOR_PROVIDER"]) await step(s);
  const future = new Date(Date.now() + 3600_000).toISOString();
  const { data: ap1 } = await admin
    .from("task_approvals")
    .insert({ task_id: taskId, user_id: customer.id, action: "send_quotation_request", risk: "medium", summary: "Send (test data)", expires_at: future, details: { providers: [{ id: prov.id, name: providerName }], brief: "Quotation request: Plumbing (test data)" } })
    .select("id")
    .single();
  await admin.from("task_approvals").update({ status: "approved" }).eq("id", ap1.id);
  const { data: qr, error: qrErr } = await admin
    .from("quote_requests")
    .insert({ task_id: taskId, user_id: customer.id, provider_id: prov.id, approval_id: ap1.id, provider_name: providerName, brief: "Quotation request: Plumbing (test data)", channel: "provider_inbox", status: "sent", expires_at: new Date(Date.now() + 48 * 3600_000).toISOString() })
    .select("id")
    .single();
  if (qrErr) throw new Error(`request: ${qrErr.message}`);
  const { data: q, error: qErr } = await admin
    .from("quotations")
    .insert({ request_id: qr.id, task_id: taskId, user_id: customer.id, provider_id: prov.id, provider_name: providerName, price_type: "fixed", amount_minor: 150000, scope: "Fix the tap (test data)", source: "provider", recorded_by: providerUser.id })
    .select("id")
    .single();
  if (qErr) throw new Error(`quote: ${qErr.message}`);
  await admin.from("quote_requests").update({ status: "quoted" }).eq("id", qr.id);
  const share = { name: customer.name, phone: "+919812345678", address: `Flat 7, Issue Residency ${tag} (test data)` };
  const { data: ap2 } = await admin
    .from("task_approvals")
    .insert({ task_id: taskId, user_id: customer.id, action: "confirm_paid_booking", risk: "high", summary: "Book (test data)", expires_at: future, amount_minor: 150000, details: { quotation_id: q.id, provider: { id: prov.id, name: providerName }, price: { type: "fixed", amount_minor: 150000, visit_charge_minor: null }, payment: "direct_to_provider", share } })
    .select("id")
    .single();
  await admin.from("task_approvals").update({ status: "approved" }).eq("id", ap2.id);
  const { data: bk, error: bkErr } = await admin
    .from("bookings")
    .insert({ task_id: taskId, user_id: customer.id, quotation_id: q.id, provider_id: prov.id, approval_id: ap2.id, provider_name: providerName, channel: "provider_inbox", price_type: "fixed", approved_amount_minor: 150000, visit_charge_minor: null, contact_name: share.name, contact_phone: share.phone, service_address: share.address, expires_at: new Date(Date.now() + 24 * 3600_000).toISOString() })
    .select("id")
    .single();
  if (bkErr) throw new Error(`booking: ${bkErr.message}`);
  bookingId = bk.id;
  await admin.from("bookings").update({ status: "confirmed", scheduled_for: future }).eq("id", bookingId);
  await step("CONFIRMED");
  await admin.from("bookings").update({ status: "in_progress" }).eq("id", bookingId);
  await step("IN_PROGRESS");
  await admin.from("bookings").update({ status: "completed" }).eq("id", bookingId);
  const { error: doneErr } = await admin.from("tasks").update({ state: "COMPLETED" }).eq("id", taskId);
  if (doneErr) throw new Error(`complete: ${doneErr.message}`);
}

const cPage = await launch({ width: WIDTH, height: 844 });
pages.push(cPage);
const pPage = await launch({ width: WIDTH, height: 844 });
pages.push(pPage);
const sPage = await launch({ width: WIDTH, height: 844 });
pages.push(sPage);

try {
  // Inside try: a failed setup still cleans up whatever was created.
  customer = await makeUser(`Issue Customer ${tag}`);
  providerUser = await makeUser("Issue Provider Test");
  operator = await makeUser("Issue Operator Test", "operator");
  adminUser = await makeUser("Issue Admin Test", "admin");
  stranger = await makeUser("Unrelated Customer Test");
  await seedCompletedBooking();
  await signIn(cPage, customer);
  await signIn(pPage, providerUser);
  await signIn(sPage, operator, "/ops/issues");

  await step("the customer reports 'work wasn't done' with a photo; contact details are removed", async () => {
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.querySelector('[data-testid=task-issues]')`, { label: "problems section", timeout: LONG });
    await cPage.eval(`[...document.querySelectorAll('[data-testid=task-issues] a')].find(a => a.innerText.includes('Report a problem')).click()`);
    await cPage.waitFor(`document.querySelector('form[aria-label="Report a problem"]')`, { label: "report form", timeout: LONG });
    const options = await cPage.eval(`[...document.querySelectorAll('select[name=category] option')].map(o => o.value)`);
    expect(options.includes("work_not_done") && !options.includes("customer_no_show"), `customer categories: ${options}`);
    await fillIn(cPage, 'form[aria-label="Report a problem"]', {
      category: "work_not_done",
      summary: "Tap still leaking after the visit",
      description: "The provider marked it done but the tap leaks again. Call me on 9876543210 (test data).",
    });
    await attach(cPage, 'form[aria-label="Report a problem"] input[name=evidence]', PNG_PATH);
    await clickIn(cPage, 'form[aria-label="Report a problem"]', "Send report");
    await cPage.waitFor(`/\\/app\\/issues\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "issue page", timeout: LONG });
    issueId = /\/app\/issues\/([0-9a-f-]{36})/.exec(await cPage.path())[1];
    await cPage.waitFor(`document.querySelector('[data-testid=issue-status]')`, { timeout: LONG });
    const t = await cPage.text();
    expect(t.includes("Reported, waiting for the SwaDe team"), "status");
    expect(t.includes("[phone removed]") && !t.includes("9876543210"), "phone number must be removed");
    expect((await cPage.eval(`document.querySelectorAll('[data-testid=evidence] img').length`)) === 1, "photo shown");
    const row = await issueRow();
    expect(row.status === "open" && row.severity === "high", JSON.stringify(row));
    // Due time is set by the server just before the database stamps created_at: allow a few seconds.
    expect(Math.abs(new Date(row.sla_due_at).getTime() - new Date(row.created_at).getTime() - 8 * 3600_000) < 10_000, "high severity: 8 h first-response SLA");
    const { data: ev } = await admin.from("issue_evidence").select("visibility, content_type, size_bytes").eq("issue_id", issueId);
    expect(ev?.length === 1 && ev[0].visibility === "parties" && ev[0].content_type === "image/png", JSON.stringify(ev));
    if (SHOTS) await cPage.screenshot(`${SHOTS}/i1-reported-${WIDTH}.png`);
  });

  await step("the team and the provider are notified (no customer identity to the provider)", async () => {
    const staffN = await notesFor(operator.id);
    expect(staffN.some((n) => n.kind === "issue_reported" && n.link === `/ops/issues/${issueId}`), `staff: ${JSON.stringify(staffN)}`);
    const provN = await notesFor(providerUser.id);
    const n = provN.find((x) => x.kind === "issue_reported");
    expect(n && n.link === `/app/issues/${issueId}`, `provider: ${JSON.stringify(provN)}`);
    expect(!JSON.stringify(provN).includes(customer.name), "customer name in a provider notification");
  });

  await step("a duplicate report on the same booking is redirected to the open one", async () => {
    await cPage.goto(`${BASE}/app/issues/new?task=${taskId}&booking=${bookingId}`);
    await cPage.waitFor(`document.body.innerText.includes('You already have an open report')`, { label: "duplicate guard", timeout: LONG });
  });

  await step("the provider sees the report and photo without the customer's identity, and responds", async () => {
    await pPage.goto(`${BASE}/providers/inbox`);
    await pPage.waitFor(`document.querySelector('[data-testid=booking-issue]')`, { label: "issue link on booking", timeout: LONG });
    await pPage.goto(`${BASE}/app/issues/${issueId}`);
    await pPage.waitFor(`document.querySelector('[data-testid=issue-status]')`, { timeout: LONG });
    const html = await pPage.eval("document.documentElement.outerHTML");
    expect(!html.includes(customer.name) && !html.includes(customer.email), "customer identity leaked to the provider");
    expect((await pPage.eval(`document.querySelectorAll('[data-testid=evidence] img').length`)) === 1, "provider sees the shared photo");
    await fillIn(pPage, 'form[aria-label="Reply"]', { body: "Sorry about that. I can come back on Monday morning (test data)." });
    await clickIn(pPage, 'form[aria-label="Reply"]', "Send");
    await pPage.waitFor(`[...document.querySelectorAll('[data-testid=issue-message]')].some(e => e.innerText.includes('come back on Monday'))`, { label: "reply shown", timeout: LONG });
  });

  await step("an unrelated customer can't open the issue", async () => {
    const xPage = await launch({ width: WIDTH, height: 844 });
    pages.push(xPage);
    await signIn(xPage, stranger);
    await xPage.goto(`${BASE}/app/issues/${issueId}`);
    await xPage.waitFor(`document.readyState === 'complete'`);
    const t = await xPage.text();
    expect(!t.includes("Tap still leaking"), "issue visible to an unrelated user");
    await xPage.goto(`${BASE}/ops/issues`);
    await xPage.waitFor(`document.readyState === 'complete'`);
    expect(!(await xPage.text()).includes("Tap still leaking"), "ops queue visible to a customer");
    await xPage.close();
    pages.pop();
  });

  await step("the operator triages: queue, assign, internal note (hidden from parties), message both parties", async () => {
    await sPage.goto(`${BASE}/ops/issues`);
    await sPage.waitFor(`[...document.querySelectorAll('[data-testid=ops-issue]')].some(e => e.innerText.includes('Tap still leaking'))`, { label: "queue item", timeout: LONG });
    await sPage.goto(`${BASE}/ops/issues/${issueId}`);
    await sPage.waitFor(`document.querySelector('form[aria-label="Assign to me"]')`, { timeout: LONG });
    const t0 = await sPage.text();
    expect(t0.includes(customer.name), "staff see the customer's name");
    await clickIn(sPage, 'form[aria-label="Assign to me"]', "Assign to me");
    await sPage.waitFor(`document.body.innerText.includes('Owner: Issue Operator Test')`, { label: "assigned", timeout: LONG });
    await clickIn(sPage, '[role=tablist]', "Internal note");
    await fillIn(sPage, 'form[aria-label="Internal note"]', { body: "Provider says the washer was faulty (internal, test data)." });
    await clickIn(sPage, 'form[aria-label="Internal note"]', "Save note");
    await sPage.waitFor(`document.querySelector('[data-testid=internal-note]')`, { label: "note saved", timeout: LONG });
    await clickIn(sPage, '[role=tablist]', "Message both parties");
    await fillIn(sPage, 'form[aria-label="Message both parties"]', { body: "We've spoken to both of you. The provider will return on Monday (test data)." });
    await clickIn(sPage, 'form[aria-label="Message both parties"]', "Send to both parties");
    await sPage.waitFor(`[...document.querySelectorAll('[data-testid=issue-message]')].some(e => e.innerText.includes('spoken to both of you'))`, { label: "message saved", timeout: LONG });
    const row = await issueRow();
    expect(row.assigned_to === operator.id && row.first_response_at, `assigned and SLA met: ${JSON.stringify(row)}`);
    await cPage.goto(`${BASE}/app/issues/${issueId}`);
    await cPage.waitFor(`document.body.innerText.includes('spoken to both of you')`, { label: "customer sees the team message", timeout: LONG });
    const ct = await cPage.text();
    expect(!ct.includes("washer was faulty") && !ct.includes("Issue Operator Test"), "internal note or staff name leaked to the customer");
    expect(ct.includes("come back on Monday"), "customer sees the provider's reply");
    if (SHOTS) await sPage.screenshot(`${SHOTS}/i2-ops-${WIDTH}.png`);
  });

  await step("waiting for the provider: their reply moves it back to review", async () => {
    await sPage.goto(`${BASE}/ops/issues/${issueId}`);
    await sPage.waitFor(`document.querySelector('form[aria-label="Status"]')`, { timeout: LONG });
    await fillIn(sPage, 'form[aria-label="Status"]', { status: "awaiting_provider" });
    await clickIn(sPage, 'form[aria-label="Status"]', "Set status");
    await sPage.waitFor(`document.querySelector('[data-testid=ops-issue-status]')?.innerText.includes("Waiting for the provider")`, { label: "awaiting provider", timeout: LONG });
    expect((await notesFor(providerUser.id)).some((n) => n.kind === "issue_status"), "provider notified that a reply is needed");
    await pPage.goto(`${BASE}/app/issues/${issueId}`);
    await pPage.waitFor(`document.querySelector('form[aria-label="Reply"]')`, { timeout: LONG });
    await fillIn(pPage, 'form[aria-label="Reply"]', { body: "Confirmed, Monday 10 am (test data)." });
    await clickIn(pPage, 'form[aria-label="Reply"]', "Send");
    await pPage.waitFor(`[...document.querySelectorAll('[data-testid=issue-message]')].some(e => e.innerText.includes('Monday 10 am'))`, { label: "reply", timeout: LONG });
    expect((await issueRow()).status === "under_review", "back to review after the provider replied");
  });

  await step("escalation: an operator can't resolve an escalated issue; an admin can, with a stated outcome", async () => {
    await sPage.goto(`${BASE}/ops/issues/${issueId}`);
    await sPage.waitFor(`document.querySelector('form[aria-label="Escalate"]')`, { timeout: LONG });
    await fillIn(sPage, 'form[aria-label="Escalate"]', { note: "Customer unhappy with the timeline; needs a senior decision." });
    await clickIn(sPage, 'form[aria-label="Escalate"]', "Escalate");
    await sPage.waitFor(`document.querySelector('[data-testid=ops-issue-status]')?.innerText.includes("Escalated")`, { label: "escalated", timeout: LONG });
    expect((await notesFor(adminUser.id)).some((n) => n.kind === "issue_escalated"), "admins alerted");
    await fillIn(sPage, 'form[aria-label="Resolve"]', { outcome: "provider_to_return", note: "The provider will return on Monday to fix it." });
    await clickIn(sPage, 'form[aria-label="Resolve"]', "Resolve");
    await sPage.waitFor(`document.body.innerText.includes('Escalated issues are resolved by an admin.')`, { label: "operator refused", timeout: LONG });
    expect((await issueRow()).status === "escalated", "still escalated");

    const aPage = await launch({ width: WIDTH, height: 844 });
    pages.push(aPage);
    await signIn(aPage, adminUser, `/ops/issues`);
    await aPage.goto(`${BASE}/ops/issues/${issueId}`);
    await aPage.waitFor(`document.querySelector('form[aria-label="Resolve"]')`, { timeout: LONG });
    await fillIn(aPage, 'form[aria-label="Resolve"]', { outcome: "provider_to_return", note: "short" });
    await clickIn(aPage, 'form[aria-label="Resolve"]', "Resolve");
    await aPage.waitFor(`document.body.innerText.includes('at least 10 characters')`, { label: "explanation required" });
    await fillIn(aPage, 'form[aria-label="Resolve"]', { outcome: "provider_to_return", note: "The provider will return on Monday at 10 am to replace the washer." });
    await clickIn(aPage, 'form[aria-label="Resolve"]', "Resolve");
    await aPage.waitFor(`document.querySelector('[data-testid=ops-issue-status]')?.innerText.includes("Resolved")`, { label: "resolved", timeout: LONG });
    await clickIn(aPage, 'form[aria-label="Close"]', "Close the issue");
    await aPage.waitFor(`document.querySelector('[data-testid=ops-issue-status]')?.innerText.includes("Closed")`, { label: "closed", timeout: LONG });
    await aPage.close();
    pages.pop();
    const row = await issueRow();
    expect(row.status === "closed" && row.outcome === "provider_to_return", JSON.stringify(row));
  });

  await step("the customer sees the outcome and timeline; no refund promised; the audit trail names every staff action", async () => {
    await cPage.goto(`${BASE}/app/issues/${issueId}`);
    await cPage.waitFor(`document.querySelector('[data-testid=issue-outcome]')`, { label: "outcome", timeout: LONG });
    const t = await cPage.text();
    expect(t.includes("The provider agreed to return") && t.includes("replace the washer"), "outcome and note");
    expect(t.includes("Closed") && !(await cPage.eval(`Boolean(document.querySelector('form[aria-label="Reply"]'))`)), "closed, no more replies");
    expect(!/refund/i.test(t.replace(/can't issue refunds|never include refunds/gi, "")), "no refund promised");
    expect(t.includes("escalated the issue") && t.includes("resolved it"), "public timeline events");
    expect((await notesFor(customer.id)).some((n) => n.kind === "issue_resolved"), "customer notified of the resolution");
    const { data: events } = await admin.from("issue_events").select("type, actor_role, actor_user_id, public").eq("issue_id", issueId);
    const staffEvents = (events ?? []).filter((e) => e.actor_role === "staff");
    const types = staffEvents.map((e) => e.type);
    for (const t of ["assigned", "internal_note", "messaged_parties", "status_changed", "escalated", "resolved", "closed"]) expect(types.includes(t), `audit missing ${t}: ${types}`);
    expect(staffEvents.every((e) => e.actor_user_id), "every staff action names its actor");
    expect(staffEvents.find((e) => e.type === "assigned")?.public === false, "assignment is internal");
    if (SHOTS) await cPage.screenshot(`${SHOTS}/i3-outcome-${WIDTH}.png`);
  });

  await step("the provider can report their own problem (customer categories differ) and withdraw it", async () => {
    await pPage.goto(`${BASE}/app/issues/new?as=provider&booking=${bookingId}`);
    await pPage.waitFor(`document.querySelector('form[aria-label="Report a problem"]')`, { timeout: LONG });
    const options = await pPage.eval(`[...document.querySelectorAll('select[name=category] option')].map(o => o.value)`);
    expect(options.includes("customer_no_show") && !options.includes("work_not_done"), `provider categories: ${options}`);
    await fillIn(pPage, 'form[aria-label="Report a problem"]', { category: "pricing", summary: "Extra parts not agreed", description: "The customer disputes the cost of a new washer (test data)." });
    await clickIn(pPage, 'form[aria-label="Report a problem"]', "Send report");
    await pPage.waitFor(`/\\/app\\/issues\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "provider issue page", timeout: LONG });
    providerIssueId = /\/app\/issues\/([0-9a-f-]{36})/.exec(await pPage.path())[1];
    expect((await notesFor(customer.id)).some((n) => n.link === `/app/issues/${providerIssueId}`), "customer notified of the provider's report");
    await pPage.waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Withdraw this report'))`, { timeout: LONG });
    await clickIn(pPage, "main", "Withdraw this report");
    await pPage.waitFor(`document.querySelector('form[aria-label="Withdraw the report"]')`);
    await pPage.eval(`document.querySelector('form[aria-label="Withdraw the report"] input[name=confirm]').click()`);
    await clickIn(pPage, 'form[aria-label="Withdraw the report"]', "Withdraw");
    await pPage.waitFor(`document.querySelector('[data-testid=issue-outcome]')?.innerText.includes('Withdrawn')`, { label: "withdrawn", timeout: LONG });
    const row = await issueRow(providerIssueId);
    expect(row.status === "closed" && row.outcome === "customer_withdrew", JSON.stringify(row));
  });
} finally {
  for (const p of pages) await p.close().catch(() => {});
  // Evidence files live in Storage: remove them before the rows go.
  const ids = [issueId, providerIssueId].filter(Boolean);
  if (ids.length) {
    const { data: ev } = await admin.from("issue_evidence").select("storage_path").in("issue_id", ids);
    if (ev?.length) await admin.storage.from("issue-evidence").remove(ev.map((e) => e.storage_path));
  }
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

console.log(failures ? `\n${failures} step(s) failed` : "\nAll issue steps passed");
process.exit(failures ? 1 : 0);
