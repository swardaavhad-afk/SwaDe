#!/usr/bin/env node
/**
 * End-to-end quotation journey (Phase 8), three sessions: customer, a provider
 * with a SwaDe account (inbox), and a SwaDe staff member (assisted channel).
 *
 *   npm run build && npm start
 *   npm run test:e2e-quotes            (BASE_URL defaults to http://localhost:3000)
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
const phone = () => `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function makeUser(name, role) {
  const email = `e2e-quotes-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const { error: upErr } = await admin
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString(), ...(role ? { role } : {}) })
    .eq("id", data.user.id);
  if (upErr) throw new Error(upErr.message);
  return { id: data.user.id, email, password, name };
}

async function signIn(page, u, next = "/app") {
  await page.goto(`${BASE}/signin?next=${encodeURIComponent(next)}`);
  await page.waitFor(`document.querySelector('form [name=email]')`);
  await page.fill("email", u.email);
  await page.fill("password", u.password);
  await page.eval(`document.querySelector('button[type=submit]').click()`);
  await page.waitFor(`location.pathname === ${JSON.stringify(next)}`, { label: "signed in", timeout: 30000 });
}

async function step(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : e}`);
    if (SHOTS) for (const [i, p] of pages.entries()) await p.screenshot(`${SHOTS}/FAIL-q${i}-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};

/** Set text inputs inside the first form matching a selector. */
async function fillIn(page, formSelector, values) {
  await page.eval(`(() => {
    const form = document.querySelector(${JSON.stringify(formSelector)});
    if (!form) throw new Error('no form');
    for (const [name, value] of Object.entries(${JSON.stringify(values)})) {
      const el = form.querySelector('[name="' + name + '"]');
      if (!el) throw new Error('no field ' + name);
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
}

/** Submit the form that contains a button with this label (inside an optional container). */
async function submitIn(page, containerSelector, label) {
  await page.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(containerSelector)}) ?? document;
    const btn = [...root.querySelectorAll('button')].find(b => b.innerText.trim().includes(${JSON.stringify(label)}));
    if (!btn) throw new Error('no button ${label.replace(/'/g, "")}');
    btn.click();
  })()`);
}

// ------------------------------------------------------------- fixtures
const { data: area } = await admin.from("service_areas").select("id").eq("slug", "nashik-amrutdham").single();
const providerUser = await makeUser("Inbox Provider Test");
const customer = await makeUser("Quote Customer Test");
const staff = await makeUser("Dispatch Staff Test", "operator");

async function fixture(name, ownerId) {
  const { data, error } = await admin
    .from("providers")
    .insert({
      business_name: name,
      phone: phone(),
      contact_name: "Test Contact",
      source: ownerId ? "self_registration" : "operator_onboarding",
      source_note: "Automated test fixture, not a real provider",
      consent_at: new Date().toISOString(),
      owner_user_id: ownerId,
    })
    .select("id, phone")
    .single();
  if (error) throw new Error(`fixture: ${error.message}`);
  providerIds.push(data.id);
  await admin.from("provider_services").insert({ provider_id: data.id, category_id: "plumbing" });
  await admin.from("provider_areas").insert({ provider_id: data.id, area_id: area.id });
  await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", data.id);
  return data;
}
const inboxName = `E2E Inbox Plumbing ${tag} (test data)`;
const assistedName = `E2E Assisted Plumbing ${tag} (test data)`;
const inboxFx = await fixture(inboxName, providerUser.id);
const assistedFx = await fixture(assistedName, null);
// Only picked in the second round ("ask more providers").
const roundTwoName = `E2E Round Two Plumbing ${tag} (test data)`;
const roundTwoFx = await fixture(roundTwoName, null);

const cPage = await launch({ width: WIDTH, height: 844 });
pages.push(cPage);
let taskId;

try {
  await signIn(cPage, customer);

  await step("the customer picks providers from the results", async () => {
    await cPage.goto(`${BASE}/app`);
    await cPage.waitFor(`document.querySelector('#new-task-request')`);
    await cPage.eval(`(() => {
      const el = document.querySelector('#new-task-request');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'Find a plumber to fix a leaking tap in Amrutdham tomorrow');
      el.closest('form').requestSubmit();
    })()`);
    await cPage.waitFor(`/\\/app\\/tasks\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "task page", timeout: 90000 /* creation + planning measured at ~37 s (backlog X.12) */ });
    taskId = /\/app\/tasks\/([0-9a-f-]{36})/.exec(await cPage.path())[1];
    await cPage.waitFor(`document.body.innerText.includes('Which providers should SwaDe ask')`, { label: "shortlist", timeout: 30000 });
    // Pick exactly our two fixtures.
    await cPage.eval(`(() => {
      const want = new Set(${JSON.stringify([inboxFx.id, assistedFx.id])});
      for (const cb of document.querySelectorAll('input[name=providerIds]')) if (cb.checked !== want.has(cb.value)) cb.click();
    })()`);
    await cPage.waitFor(`document.body.innerText.includes('Review request to 2 providers')`, { label: "2 picked" });
    await submitIn(cPage, 'form[aria-label="Pick providers to ask"]', "Review request to 2 providers");
    await cPage.waitFor(`document.body.innerText.includes("Exactly what they'll receive")`, { label: "approval with scope", timeout: 30000 });
    const t = await cPage.text();
    expect(t.includes("SwaDe is asking for your approval"), "approval card");
    expect(t.includes("Quotation request: Plumbing"), "brief shown before sending");
    expect(t.includes("Not shared: your name, phone number"), "what isn't shared");
    const { count } = await admin.from("quote_requests").select("id", { count: "exact", head: true }).eq("task_id", taskId);
    expect(count === 0, "nothing may be sent before approval");
    if (SHOTS) await cPage.screenshot(`${SHOTS}/q1-approval-${WIDTH}.png`);
  });

  await step("approving sends to the inbox provider and queues the other for the SwaDe team", async () => {
    await submitIn(cPage, '[aria-label="Approval request"]', "Approve");
    await cPage.waitFor(`document.querySelectorAll('[data-testid=quote-request]').length === 2`, { label: "request statuses", timeout: 30000 });
    const t = await cPage.text();
    expect(t.includes("Sent to their SwaDe inbox, waiting for a reply"), "inbox status");
    expect(t.includes("Waiting for a SwaDe team member to contact them"), "assisted status");
    expect(t.includes("Your name, phone number and map location were not shared"), "system message");
    const { data: reqs } = await admin.from("quote_requests").select("provider_id, channel, status").eq("task_id", taskId);
    const byP = Object.fromEntries(reqs.map((r) => [r.provider_id, r]));
    expect(byP[inboxFx.id]?.channel === "provider_inbox" && byP[inboxFx.id]?.status === "sent", JSON.stringify(reqs));
    expect(byP[assistedFx.id]?.channel === "assisted" && byP[assistedFx.id]?.status === "queued", JSON.stringify(reqs));
    const { data: task } = await admin.from("tasks").select("state").eq("id", taskId).single();
    expect(task.state === "WAITING_FOR_PROVIDER", task.state);
    const { data: runs } = await admin.from("tool_runs").select("tool_id, outcome, approval_id").eq("task_id", taskId).eq("tool_id", "send_quotation_requests");
    expect(runs?.length === 1 && runs[0].outcome === "success" && runs[0].approval_id, `audit: ${JSON.stringify(runs)}`);
    if (SHOTS) await cPage.screenshot(`${SHOTS}/q2-sent-${WIDTH}.png`);
  });

  const pPage = await launch({ width: WIDTH, height: 844 });
  pages.push(pPage);
  await signIn(pPage, providerUser, "/providers/inbox");

  await step("the provider sees the job in their inbox, without the customer's identity", async () => {
    await pPage.waitFor(`document.querySelector('[data-testid=inbox-request]')`, { label: "inbox request", timeout: 30000 });
    const t = await pPage.text();
    expect(t.includes("Quotation request: Plumbing") && t.includes("Waiting for your reply"), "brief and status");
    const html = await pPage.eval("document.documentElement.outerHTML");
    expect(!html.includes(customer.name) && !html.includes(customer.email) && !html.includes(customer.id), "customer identity leaked to provider");
  });

  await step("the provider's quote is validated, then sent", async () => {
    await fillIn(pPage, '[data-testid=inbox-request] form', { priceType: "fixed", amount: "", scope: "Replace washer and fix the leak (test data)" });
    await submitIn(pPage, "[data-testid=inbox-request]", "Send quote");
    await pPage.waitFor(`document.body.innerText.includes('Enter the price')`, { label: "amount required" });
    await fillIn(pPage, '[data-testid=inbox-request] form', {
      priceType: "fixed",
      amount: "1,500",
      scope: "Replace washer and fix the leak (test data)",
      timing: "Tomorrow 10am",
      warranty: "30 days on labour",
      validDays: "7",
    });
    await submitIn(pPage, "[data-testid=inbox-request]", "Send quote");
    await pPage.waitFor(`document.body.innerText.includes('Quote sent')`, { label: "quote sent", timeout: 30000 });
    const { data: q } = await admin.from("quotations").select("amount_minor, source, valid_until").eq("provider_id", inboxFx.id).single();
    expect(Number(q.amount_minor) === 150000 && q.source === "provider" && q.valid_until, JSON.stringify(q));
  });

  await step("the customer sees the quote and that one reply is still pending", async () => {
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.querySelector('[data-testid=quote]')`, { label: "quote card", timeout: 30000 });
    const t = await cPage.text();
    expect(t.includes("₹1,500") && t.includes("Quoted by the provider in SwaDe"), "quote card");
    expect(t.includes("30 days on labour") && t.includes("Not stated"), "fields and honest unknowns");
    expect(t.includes("1 quote so far. Waiting on 1 provider."), "summary");
    expect(t.includes("Options ready for you"), "task state label");
  });

  const sPage = await launch({ width: WIDTH, height: 844 });
  pages.push(sPage);
  await signIn(sPage, staff);

  await step("staff contact the assisted provider and record their quote, saying how", async () => {
    await sPage.goto(`${BASE}/ops/dispatch`);
    const item = `[data-testid=dispatch-item]`;
    await sPage.waitFor(`[...document.querySelectorAll('${item}')].some(e => e.innerText.includes(${JSON.stringify(assistedName)}))`, {
      label: "queued item",
      timeout: 30000,
    });
    // Tag our item so selectors stay inside it.
    await sPage.eval(
      `[...document.querySelectorAll('${item}')].find(e => e.innerText.includes(${JSON.stringify(assistedName)})).setAttribute('id', 'mine')`,
    );
    expect((await sPage.eval(`document.querySelector('#mine').innerText`)).includes(assistedFx.phone), "staff see the provider's phone");
    await fillIn(sPage, "#mine form", { note: "Called the owner (test data)" });
    await submitIn(sPage, "#mine", "Mark contacted");
    await sPage.waitFor(
      `[...document.querySelectorAll('${item}')].some(e => e.innerText.includes(${JSON.stringify(assistedName)}) && e.innerText.includes('Contacted, waiting'))`,
      { label: "contacted", timeout: 30000 },
    );
    await sPage.eval(
      `[...document.querySelectorAll('${item}')].find(e => e.innerText.includes(${JSON.stringify(assistedName)})).setAttribute('id', 'mine2')`,
    );
    await sPage.eval(`document.querySelector('#mine2 details').open = true`);
    await fillIn(sPage, "#mine2 details form", { priceType: "estimate", amount: "1200", scope: "Fix the leak (test data)", sourceNote: "" });
    await submitIn(sPage, "#mine2 details", "Record quote");
    await sPage.waitFor(`document.body.innerText.includes('Say how you got this quote')`, { label: "source note required" });
    await fillIn(sPage, "#mine2 details form", {
      priceType: "estimate",
      amount: "1200",
      scope: "Fix the leak (test data)",
      sourceNote: "Phone call with the owner (test data)",
    });
    await submitIn(sPage, "#mine2 details", "Record quote");
    // Answered requests leave the queue.
    await sPage.waitFor(`![...document.querySelectorAll('${item}')].some(e => e.innerText.includes(${JSON.stringify(assistedName)}))`, {
      label: "item left the queue",
      timeout: 60000,
    });
    const { data: q } = await admin.from("quotations").select("source, source_note, recorded_by").eq("provider_id", assistedFx.id).single();
    expect(q.source === "staff" && q.recorded_by === staff.id && q.source_note.includes("Phone call"), JSON.stringify(q));
  });

  await step("the customer compares both quotes, cheapest first, with sources labelled", async () => {
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.querySelectorAll('[data-testid=quote]').length === 2`, { label: "two quotes", timeout: 30000 });
    const cards = await cPage.eval(`[...document.querySelectorAll('[data-testid=quote]')].map(e => e.innerText)`);
    expect(cards[0].includes("₹1,200") && cards[0].includes("Recorded by the SwaDe team"), "staff quote first (cheaper), labelled");
    expect(cards[1].includes("₹1,500"), "provider quote second");
    const t = await cPage.text();
    expect(t.includes("All replies are in: 2 quotes."), "summary");
    const html = await cPage.eval("document.documentElement.outerHTML");
    expect(!html.includes(assistedFx.phone) && !html.includes(inboxFx.phone) && !html.includes("Phone call with the owner"), "provider phone or staff note leaked");
    const { data: step } = await admin.from("task_steps").select("status").eq("task_id", taskId).eq("kind", "collect_quotes").single();
    expect(step.status === "done", step.status);
    if (SHOTS) await cPage.screenshot(`${SHOTS}/q3-quotes-${WIDTH}.png`);
  });

  await step("a request can't be answered twice", async () => {
    await pPage.goto(`${BASE}/providers/inbox`);
    await pPage.waitFor(`document.querySelector('[data-testid=inbox-request]')`);
    const t = await pPage.text();
    expect(t.includes("Quote sent") && !t.includes("Send quote"), "no second quote form");
  });

  await step("customers can't open the provider inbox or the dispatch queue", async () => {
    await cPage.goto(`${BASE}/providers/inbox`);
    await cPage.waitFor(`document.body.innerText.includes("doesn't have a business on SwaDe")`, { label: "no business" });
    await cPage.goto(`${BASE}/ops/dispatch`);
    await cPage.waitFor(`document.readyState === 'complete'`);
    const t = await cPage.text();
    expect(!t.includes(assistedName), "dispatch queue visible to a customer");
  });

  const { data: roundEdge } = await admin
    .from("task_state_transitions")
    .select("from_state")
    .eq("from_state", "OPTIONS_READY")
    .eq("to_state", "PLANNED");
  if (!roundEdge?.length) {
    console.log("SKIP  ask-more-providers steps: 20261129150000_quote_rounds.sql not applied yet");
  } else {
    await step("after every reply is in, the customer can ask more providers (new round, earlier quotes kept)", async () => {
      await cPage.goto(`${BASE}/app/tasks/${taskId}`);
      await cPage.waitFor(`document.querySelector('form[aria-label="Ask more providers"]')`, { label: "ask more control", timeout: 30000 });
      expect((await cPage.text()).includes("All replies are in: 2 quotes. You can ask more providers."), "summary offers more");
      const { data: before } = await admin.from("task_plans").select("version").eq("task_id", taskId).eq("status", "active").single();
      await submitIn(cPage, 'form[aria-label="Ask more providers"]', "Ask more providers");
      await cPage.waitFor(`document.body.innerText.includes('Which providers should SwaDe ask')`, { label: "new shortlist", timeout: 45000 });
      const t = await cPage.text();
      expect(t.includes("Replies to your earlier requests"), "earlier replies block");
      expect((await cPage.eval(`document.querySelectorAll('[data-testid=earlier-replies] [data-testid=quote]').length`)) === 2, "earlier quotes still shown");
      expect(t.includes("2 providers you've already asked aren't listed again"), "already-asked note");
      const offered = await cPage.eval(`[...document.querySelectorAll('input[name=providerIds]')].map(c => c.value)`);
      expect(!offered.includes(inboxFx.id) && !offered.includes(assistedFx.id), "already-asked providers offered again");
      expect(offered.includes(roundTwoFx.id), "new provider not offered");
      const { data: task } = await admin.from("tasks").select("state").eq("id", taskId).single();
      expect(task.state === "PLANNED", task.state);
      const { data: after } = await admin.from("task_plans").select("version").eq("task_id", taskId).eq("status", "active").single();
      expect(after.version === before.version + 1, `plan version ${before.version} → ${after.version}`);
      const { data: ev } = await admin.from("task_events").select("actor").eq("task_id", taskId).eq("type", "quote_round_started");
      expect(ev?.length === 1 && ev[0].actor === "user", JSON.stringify(ev));
      if (SHOTS) await cPage.screenshot(`${SHOTS}/q4-round-two-${WIDTH}.png`);
    });

    await step("the second round needs its own approval and sends only to the new provider", async () => {
      await cPage.eval(`(() => {
        const want = new Set(${JSON.stringify([roundTwoFx.id])});
        for (const cb of document.querySelectorAll('input[name=providerIds]')) if (cb.checked !== want.has(cb.value)) cb.click();
      })()`);
      await cPage.waitFor(`document.body.innerText.includes('Review request to 1 provider')`, { label: "1 picked" });
      await submitIn(cPage, 'form[aria-label="Pick providers to ask"]', "Review request to 1 provider");
      await cPage.waitFor(`document.body.innerText.includes("Exactly what they'll receive")`, { label: "second approval", timeout: 30000 });
      const { count: beforeApproval } = await admin.from("quote_requests").select("id", { count: "exact", head: true }).eq("task_id", taskId);
      expect(beforeApproval === 2, `nothing new may be sent before approval (${beforeApproval})`);
      await submitIn(cPage, '[aria-label="Approval request"]', "Approve");
      await cPage.waitFor(`document.querySelectorAll('[data-testid=quote-request]').length === 3`, { label: "three request statuses", timeout: 30000 });
      const { data: reqs } = await admin.from("quote_requests").select("provider_id, approval_id, status").eq("task_id", taskId);
      const r2 = reqs.find((r) => r.provider_id === roundTwoFx.id);
      const r1 = reqs.find((r) => r.provider_id === inboxFx.id);
      expect(reqs.length === 3 && r2?.status === "queued" && r2.approval_id !== r1.approval_id, JSON.stringify(reqs));
      const { data: task } = await admin.from("tasks").select("state").eq("id", taskId).single();
      expect(task.state === "WAITING_FOR_PROVIDER", task.state);
      const t = await cPage.text();
      expect((await cPage.eval(`document.querySelectorAll('[data-testid=quote]').length`)) === 2, "earlier quotes still compared");
      expect(!t.includes("Replies to your earlier requests"), "earlier block replaced by the full list once sent");
      expect(!(await cPage.eval(`Boolean(document.querySelector('form[aria-label="Ask more providers"]'))`)), "can't ask more while a reply is pending");
    });
  }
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

console.log(failures ? `\n${failures} step(s) failed` : "\nAll quotation steps passed");
process.exit(failures ? 1 : 0);
