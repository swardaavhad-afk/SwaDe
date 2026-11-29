#!/usr/bin/env node
/**
 * End-to-end booking journey (Phase 9), three sessions: a customer and two
 * providers with SwaDe accounts (one business each; both get the request).
 *
 *   npm run build && npm start
 *   npm run test:e2e-bookings          (BASE_URL defaults to http://localhost:3000)
 *
 * Covers: choose a quote → high-risk approval (exact contact details, pay
 * directly) → provider declines → choose again → customer cancels a pending
 * request → choose the other provider → provider confirms a time (contact
 * details only now) → provider proposes a new time → customer accepts →
 * provider starts and marks done with a final price → customer confirms →
 * task completed, contact details erased.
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
const { error: bkTableErr } = await admin.from("bookings").select("id").limit(1);
if (bkTableErr?.code === "PGRST205") {
  console.log("SKIPPED: 20261129170000_bookings.sql not applied yet");
  process.exit(2);
}

const users = [];
const providerIds = [];
const pages = [];
let failures = 0;
const tag = randomUUID().slice(0, 6);
const phone = () => `+9196${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const CUSTOMER_PHONE = "9812345678";
const ADDRESS = `Flat 4, Test Residency ${tag}, Amrutdham (test data)`;
const LONG = 60000;

async function makeUser(name) {
  const email = `e2e-bookings-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const { error: upErr } = await admin.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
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
    if (SHOTS) for (const [i, p] of pages.entries()) await p.screenshot(`${SHOTS}/FAIL-b${i}-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};

/** Set inputs inside the first element matching a selector. */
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

/** Click the button with this label inside a container. */
async function clickIn(page, selector, label) {
  await page.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(selector)}) ?? document;
    const btn = [...root.querySelectorAll('button')].find(b => b.innerText.trim().includes(${JSON.stringify(label)}));
    if (!btn) throw new Error('no button ${label.replace(/'/g, "")}');
    btn.click();
  })()`);
}

/** Tick a checkbox inside a container. */
async function tickIn(page, selector, name = "confirm") {
  await page.eval(`(() => {
    const root = document.querySelector(${JSON.stringify(selector)}) ?? document;
    const cb = root.querySelector('input[name=${name}]');
    if (!cb) throw new Error('no checkbox');
    if (!cb.checked) cb.click();
  })()`);
}

/** Give the first element matching `selector` whose text includes `text` an id, so later selectors stay inside it. */
async function tag$(page, selector, text, id) {
  await page.waitFor(`[...document.querySelectorAll(${JSON.stringify(selector)})].some(e => e.innerText.includes(${JSON.stringify(text)}))`, {
    label: `${selector} with ${text}`,
    timeout: LONG,
  });
  await page.eval(`(() => {
    document.getElementById(${JSON.stringify(id)})?.removeAttribute('id');
    [...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.innerText.includes(${JSON.stringify(text)})).id = ${JSON.stringify(id)};
  })()`);
}

/** A datetime-local value in India time, `days` from now. */
function istLocal(days, hhmm) {
  const d = new Date(Date.now() + 5.5 * 3600_000 + days * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T${hhmm}`;
}

const { error: nTableErr } = await admin.from("notifications").select("id").limit(1);
const HAS_NOTIFICATIONS = nTableErr?.code !== "PGRST205";
const notificationsOf = async (userId) =>
  (await admin.from("notifications").select("kind, title, body, link").eq("user_id", userId).order("created_at")).data ?? [];

const taskState = async () => (await admin.from("tasks").select("state").eq("id", taskId).single()).data?.state;
const bookingsOf = async () =>
  (await admin.from("bookings").select("id, provider_id, status, cancelled_by, scheduled_for, contact_phone, service_address, final_amount_minor").eq("task_id", taskId).order("created_at")).data ?? [];

// ------------------------------------------------------------- fixtures
const { data: area } = await admin.from("service_areas").select("id").eq("slug", "nashik-amrutdham").single();
let providerUserA, providerUserB, customer;

async function fixture(name, owner) {
  const { data, error } = await admin
    .from("providers")
    .insert({
      business_name: name,
      phone: phone(),
      contact_name: "Test Contact",
      source: "self_registration",
      source_note: "Automated test fixture, not a real provider",
      consent_at: new Date().toISOString(),
      owner_user_id: owner.id,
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
const nameA = `E2E Book Alpha ${tag} (test data)`;
const nameB = `E2E Book Beta ${tag} (test data)`;
let fxA, fxB;

const cPage = await launch({ width: WIDTH, height: 844 });
pages.push(cPage);
const pPageA = await launch({ width: WIDTH, height: 844 });
pages.push(pPageA);
const pPageB = await launch({ width: WIDTH, height: 844 });
pages.push(pPageB);
let taskId;

async function chooseQuote(name) {
  await cPage.goto(`${BASE}/app/tasks/${taskId}`);
  await tag$(cPage, "[data-testid=quote]", name, "q-card");
  await clickIn(cPage, "#q-card", "Choose this quote");
  await cPage.waitFor(`document.querySelector('#q-card form[aria-label^="Book"]')`, { label: "booking form" });
  await fillIn(cPage, "#q-card form", { phone: CUSTOMER_PHONE, address: ADDRESS, preferredTime: "Tomorrow morning" });
  await clickIn(cPage, "#q-card form", "Review booking");
  await cPage.waitFor(`document.querySelector('[data-testid=booking-share]')`, { label: "booking approval", timeout: LONG });
}

async function approveBooking() {
  await cPage.waitFor(`document.querySelector('[aria-label="Approval request"] input[name=confirm]')`, { label: "high-risk tick" });
  expect(
    await cPage.eval(`[...document.querySelectorAll('[aria-label="Approval request"] button')].find(b => b.innerText.trim() === 'Approve').disabled`),
    "Approve must be disabled before 'I understand'",
  );
  await tickIn(cPage, '[aria-label="Approval request"]');
  await clickIn(cPage, '[aria-label="Approval request"]', "Approve");
  // The panel may still show an earlier (declined / cancelled) booking: wait for the new request.
  await cPage.waitFor(
    `!document.querySelector('[aria-label="Approval request"]') && document.querySelector('[data-testid=booking]')?.innerText.includes('Waiting for the provider to confirm')`,
    { label: "new booking request shown", timeout: LONG },
  );
}

try {
  // Inside try: a failed setup still cleans up whatever was created.
  providerUserA = await makeUser("Booking Provider A Test");
  providerUserB = await makeUser("Booking Provider B Test");
  customer = await makeUser("Booking Customer Test");
  fxA = await fixture(nameA, providerUserA);
  fxB = await fixture(nameB, providerUserB);
  await signIn(cPage, customer);
  await signIn(pPageA, providerUserA, "/providers/inbox");
  await signIn(pPageB, providerUserB, "/providers/inbox");

  await step("setup: the customer asks both businesses and both quote", async () => {
    await cPage.goto(`${BASE}/app`);
    await cPage.waitFor(`document.querySelector('#new-task-request')`);
    await cPage.eval(`(() => {
      const el = document.querySelector('#new-task-request');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'Find a plumber to fix a leaking tap in Amrutdham tomorrow');
      el.closest('form').requestSubmit();
    })()`);
    await cPage.waitFor(`/\\/app\\/tasks\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "task page", timeout: 90000 });
    taskId = /\/app\/tasks\/([0-9a-f-]{36})/.exec(await cPage.path())[1];
    await cPage.waitFor(`document.body.innerText.includes('Which providers should SwaDe ask')`, { label: "shortlist", timeout: LONG });
    await cPage.eval(`(() => {
      const want = new Set(${JSON.stringify([fxA.id, fxB.id])});
      for (const cb of document.querySelectorAll('input[name=providerIds]')) if (cb.checked !== want.has(cb.value)) cb.click();
    })()`);
    await cPage.waitFor(`document.body.innerText.includes('Review request to 2 providers')`, { label: "2 picked" });
    await clickIn(cPage, 'form[aria-label="Pick providers to ask"]', "Review request to 2 providers");
    await cPage.waitFor(`document.querySelector('[aria-label="Approval request"]')`, { label: "send approval", timeout: LONG });
    await clickIn(cPage, '[aria-label="Approval request"]', "Approve");
    await cPage.waitFor(`document.querySelectorAll('[data-testid=quote-request]').length === 2`, { label: "sent", timeout: LONG });

    for (const [pPage, name, amount, priceType] of [
      [pPageA, nameA, "1500", "fixed"],
      [pPageB, nameB, "1200", "estimate"],
    ]) {
      await pPage.goto(`${BASE}/providers/inbox`);
      await tag$(pPage, "[data-testid=inbox-request]", "Quotation request", "req"); // one business per account: its own inbox
      await fillIn(pPage, "#req form", { priceType, amount, scope: "Fix the leaking tap (test data)", validDays: "7" });
      await clickIn(pPage, "#req", "Send quote");
      await pPage.waitFor(`document.body.innerText.includes('Quote sent')`, { label: `quote from ${name}`, timeout: LONG });
    }
    const { count } = await admin.from("quotations").select("id", { count: "exact", head: true }).eq("task_id", taskId);
    expect(count === 2, `quotes: ${count}`);
  });

  await step("choosing a quote asks for a high-risk approval showing exactly what is shared, and books nothing yet", async () => {
    await chooseQuote(nameA);
    const share = await cPage.eval(`document.querySelector('[data-testid=booking-share]').innerText`);
    expect(share.includes("+919812345678") && share.includes(ADDRESS) && share.includes("only after they confirm"), share);
    const t = await cPage.text();
    expect(t.includes("You pay the provider directly"), "payment model stated");
    expect((await bookingsOf()).length === 0, "nothing may be booked before approval");
    expect((await taskState()) === "AWAITING_APPROVAL", await taskState());
    if (SHOTS) await cPage.screenshot(`${SHOTS}/b1-approval-${WIDTH}.png`);
  });

  await step("approving sends a booking request; the provider sees the job but not the customer's details", async () => {
    await approveBooking();
    expect((await cPage.text()).includes("Waiting for the provider to confirm"), "honest pending status");
    const [bk] = await bookingsOf();
    expect(bk?.status === "requested" && bk.provider_id === fxA.id, JSON.stringify(bk));
    expect((await taskState()) === "WAITING_FOR_PROVIDER", await taskState());
    const { data: runs } = await admin.from("tool_runs").select("outcome, approval_id").eq("task_id", taskId).eq("tool_id", "book_provider");
    expect(runs?.length === 1 && runs[0].outcome === "success" && runs[0].approval_id, `audit: ${JSON.stringify(runs)}`);
    await pPageA.goto(`${BASE}/providers/inbox`);
    await tag$(pPageA, "[data-testid=booking-job]", nameA, "job");
    const html = await pPageA.eval("document.documentElement.outerHTML");
    expect(!html.includes("9812345678") && !html.includes(ADDRESS) && !html.includes(customer.name), "customer details leaked before confirmation");
    if (HAS_NOTIFICATIONS) {
      const ns = await notificationsOf(providerUserA.id);
      const req = ns.find((x) => x.kind === "booking_request");
      expect(req && req.link === "/providers/inbox", `provider notified of the booking request: ${JSON.stringify(ns)}`);
      const text = JSON.stringify(ns);
      expect(!text.includes("9812345678") && !text.includes(ADDRESS) && !text.includes(customer.name), "customer details in a provider notification");
    }
  });

  await step("the provider declines: nothing is shared and the customer can choose again", async () => {
    await clickIn(pPageA, "#job", "Decline");
    await fillIn(pPageA, '#job form[aria-label="Decline"]', { reason: "Fully booked tomorrow (test data)" });
    await clickIn(pPageA, '#job form[aria-label="Decline"]', "Decline");
    await pPageA.waitFor(`[...document.querySelectorAll('[data-testid=booking-job]')].some(e => e.innerText.includes(${JSON.stringify(nameA)}) && e.innerText.includes('Declined'))`, { label: "card shows declined", timeout: LONG });
    expect((await taskState()) === "OPTIONS_READY", await taskState());
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.body.innerText.includes('The provider declined')`, { label: "decline shown", timeout: LONG });
    expect((await cPage.text()).includes("Fully booked tomorrow"), "reason shown");
    expect(await cPage.eval(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Choose this quote'))`), "can choose again");
  });

  await step("the customer can cancel a pending booking request (free; nothing shared)", async () => {
    await chooseQuote(nameA);
    await approveBooking();
    await clickIn(cPage, "[data-testid=booking]", "Cancel booking");
    await cPage.waitFor(`document.querySelector('form[aria-label="Cancel the booking"]')`, { label: "cancel form" });
    expect(
      await cPage.eval(`[...document.querySelectorAll('form[aria-label="Cancel the booking"] button')].find(b => b.innerText.includes('Cancel booking')).disabled`),
      "cancel must need the tick",
    );
    await tickIn(cPage, 'form[aria-label="Cancel the booking"]');
    await clickIn(cPage, 'form[aria-label="Cancel the booking"]', "Cancel booking");
    await cPage.waitFor(`document.body.innerText.includes('Cancelled by you')`, { label: "cancelled", timeout: LONG });
    const all = await bookingsOf();
    expect(all.at(-1)?.status === "cancelled" && all.at(-1)?.cancelled_by === "customer", JSON.stringify(all.at(-1)));
    const { data: ap } = await admin.from("task_approvals").select("status").eq("task_id", taskId).eq("action", "cancel_booking");
    expect(ap?.length === 1 && ap[0].status === "consumed", `cancel approval recorded: ${JSON.stringify(ap)}`);
    expect((await taskState()) === "OPTIONS_READY", await taskState());
  });

  await step("the other provider confirms a visit time, and only then sees the customer's details", async () => {
    await chooseQuote(nameB);
    await approveBooking();
    await pPageB.goto(`${BASE}/providers/inbox`);
    await tag$(pPageB, "[data-testid=booking-job]", nameB, "job");
    await clickIn(pPageB, "#job", "Confirm booking");
    await fillIn(pPageB, '#job form[aria-label="Confirm booking"]', { scheduledFor: istLocal(-1, "09:00") });
    await clickIn(pPageB, '#job form[aria-label="Confirm booking"]', "Confirm booking");
    await pPageB.waitFor(`document.body.innerText.includes('Choose a time in the future')`, { label: "past time refused" });
    await fillIn(pPageB, '#job form[aria-label="Confirm booking"]', { scheduledFor: istLocal(1, "11:00"), note: "Bring the old tap (test data)" });
    await clickIn(pPageB, '#job form[aria-label="Confirm booking"]', "Confirm booking");
    await pPageB.waitFor(`[...document.querySelectorAll('[data-testid=booking-job]')].some(e => e.innerText.includes(${JSON.stringify(nameB)}) && e.innerText.includes('Confirmed'))`, { label: "card shows confirmed", timeout: LONG });
    await pPageB.goto(`${BASE}/providers/inbox`);
    await pPageB.waitFor(`document.querySelector('[data-testid=booking-contact]')`, { label: "contact visible", timeout: LONG });
    const contact = await pPageB.eval(`document.querySelector('[data-testid=booking-contact]').innerText`);
    expect(contact.includes("+919812345678") && contact.includes(ADDRESS), contact);
    expect((await taskState()) === "CONFIRMED", await taskState());
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.body.innerText.includes('Confirmed by the provider')`, { label: "customer sees confirmation", timeout: LONG });
    const t = await cPage.text();
    expect(t.includes("Bring the old tap") && t.includes("11:00"), "time and note shown");
    expect(!(await cPage.eval("document.documentElement.outerHTML")).includes(fxB.phone), "provider phone leaked to customer");
    if (HAS_NOTIFICATIONS) {
      const ns = await notificationsOf(customer.id);
      const c = ns.find((x) => x.kind === "booking_confirmed");
      expect(c && c.link === `/app/tasks/${taskId}`, `customer notified of the confirmation: ${JSON.stringify(ns.map((x) => x.kind))}`);
      expect(ns.some((x) => x.kind === "quote_received") && ns.some((x) => x.kind === "booking_declined"), "quote and decline notifications");
    }
    if (SHOTS) await cPage.screenshot(`${SHOTS}/b2-confirmed-${WIDTH}.png`);
  });

  await step("the provider proposes a new time; the customer accepts it explicitly", async () => {
    await pPageB.goto(`${BASE}/providers/inbox`);
    await tag$(pPageB, "[data-testid=booking-job]", nameB, "job");
    await clickIn(pPageB, "#job", "Propose a new time");
    await fillIn(pPageB, '#job form[aria-label="Propose a new time"]', { proposedFor: istLocal(2, "15:30"), note: "Running late (test data)" });
    await clickIn(pPageB, '#job form[aria-label="Propose a new time"]', "Propose a new time");
    await pPageB.waitFor(`[...document.querySelectorAll('[data-testid=booking-job]')].some(e => e.innerText.includes(${JSON.stringify(nameB)}) && e.innerText.includes('New time proposed:'))`, { label: "card shows the proposal", timeout: LONG });
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.querySelector('[data-testid=booking-proposal]')`, { label: "proposal shown", timeout: LONG });
    await tickIn(cPage, "[data-testid=booking-proposal]");
    await clickIn(cPage, "[data-testid=booking-proposal]", "Accept new time");
    await cPage.waitFor(`!document.querySelector('[data-testid=booking-proposal]') && document.body.innerText.includes('You accepted the new time')`, {
      label: "accepted",
      timeout: LONG,
    });
    expect((await cPage.eval(`document.querySelector('[data-testid=booking-time]').innerText`)).includes("3:30"), "new time shown");
    const { data: ap } = await admin.from("task_approvals").select("status").eq("task_id", taskId).eq("action", "modify_booking");
    expect(ap?.length === 1 && ap[0].status === "consumed", `modify approval recorded: ${JSON.stringify(ap)}`);
  });

  await step("the provider starts and marks the job done with a final price", async () => {
    await pPageB.goto(`${BASE}/providers/inbox`);
    await tag$(pPageB, "[data-testid=booking-job]", nameB, "job");
    await clickIn(pPageB, "#job", "Mark as started");
    await clickIn(pPageB, '#job form[aria-label="Mark as started"]', "Mark as started");
    await pPageB.waitFor(`[...document.querySelectorAll('[data-testid=booking-job]')].some(e => e.innerText.includes(${JSON.stringify(nameB)}) && e.innerText.includes('In progress'))`, { label: "card shows in progress", timeout: LONG });
    expect((await taskState()) === "IN_PROGRESS", await taskState());
    await pPageB.goto(`${BASE}/providers/inbox`);
    await tag$(pPageB, "[data-testid=booking-job]", nameB, "job");
    await clickIn(pPageB, "#job", "Mark job done");
    await fillIn(pPageB, '#job form[aria-label="Mark job done"]', { finalAmount: "1,350" });
    await clickIn(pPageB, '#job form[aria-label="Mark job done"]', "Mark job done");
    await pPageB.waitFor(`[...document.querySelectorAll('[data-testid=booking-job]')].some(e => e.innerText.includes(${JSON.stringify(nameB)}) && e.innerText.includes('Marked done'))`, { label: "card shows marked done", timeout: LONG });
    expect((await taskState()) === "IN_PROGRESS", "the provider can't complete the task alone");
  });

  await step("the customer confirms completion: task completed, contact details erased", async () => {
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.body.innerText.includes('final price ₹1,350 (stated by the provider)')`, { label: "final price", timeout: LONG });
    await clickIn(cPage, "[data-testid=booking]", "The work is done");
    await tickIn(cPage, 'form[aria-label="Confirm the work is done"]');
    await clickIn(cPage, 'form[aria-label="Confirm the work is done"]', "Confirm it's done");
    await cPage.waitFor(`document.body.innerText.includes('This task is complete')`, { label: "completed", timeout: LONG });
    expect((await taskState()) === "COMPLETED", await taskState());
    const done = (await bookingsOf()).at(-1);
    expect(
      done?.status === "completed" && done.contact_phone === null && done.service_address === null && Number(done.final_amount_minor) === 135000,
      JSON.stringify(done),
    );
    await pPageB.goto(`${BASE}/providers/inbox`);
    await pPageB.waitFor(`document.body.innerText.includes('Completed (customer confirmed)')`, { label: "provider sees completed", timeout: LONG });
    expect(!(await pPageB.eval("document.documentElement.outerHTML")).includes(ADDRESS), "address still visible after completion");
    if (SHOTS) await cPage.screenshot(`${SHOTS}/b3-completed-${WIDTH}.png`);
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

console.log(failures ? `\n${failures} step(s) failed` : "\nAll booking steps passed");
process.exit(failures ? 1 : 0);
