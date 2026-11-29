#!/usr/bin/env node
/**
 * End-to-end workspace journey (Phase 3) in headless Chrome.
 *
 *   npm run build && npm start
 *   npm run test:e2e-workspace        (BASE_URL defaults to http://localhost:3000)
 *
 * Sends no email. Test users are created with the admin API and deleted after.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { launch } from "./lib/cdp.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS_DIR;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !service) {
  console.error("SKIPPED: needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const admin = createClient(url, service, { auth: { persistSession: false } });
// When an AI provider is configured the first reply comes from the assistant, unless the provider
// fails (quota, auth, outage): then an honest notice and the rule-based card must appear instead.
const AI_CONFIGURED =
  (process.env.AI_PROVIDER === "gemini" && Boolean(process.env.GEMINI_API_KEY)) ||
  (process.env.AI_PROVIDER === "anthropic" && Boolean(process.env.ANTHROPIC_API_KEY));
let AI_ON = false; // set after observing the first reply
const created = [];
let failures = 0;
let page;

async function makeOnboardedUser(name) {
  const email = `e2e-ws-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(`createUser: ${error.message}`);
  created.push(data.user.id);
  const { error: upErr } = await admin.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
  if (upErr) throw new Error(`onboard: ${upErr.message}`);
  return { id: data.user.id, email, password };
}

async function step(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : e}`);
    if (SHOTS && page) await page.screenshot(`${SHOTS}/FAIL-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const shot = async (n) => SHOTS && page.screenshot(`${SHOTS}/${n}.png`);
const taskIdFromPath = (p) => /\/app\/tasks\/([0-9a-f-]{36})/.exec(p)?.[1];

async function submitTextarea(selector) {
  await page.eval(`document.querySelector(${JSON.stringify(selector)}).closest('form').requestSubmit()`);
}
async function setTextarea(selector, value) {
  await page.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}

const user = await makeOnboardedUser("Ravi Kumar");
const other = await makeOnboardedUser("Other Person");
// A task belonging to someone else, to probe access.
const { data: otherTask } = await admin
  .from("tasks")
  .insert({ user_id: other.id, title: "Other's task", request_text: "Private request" })
  .select("id")
  .single();

page = await launch({ width: Number(process.env.WIDTH ?? 390), height: 844 });
let taskId;

try {
  await step("sign-in works before JavaScript loads (server-rendered form, slow phones)", async () => {
    const noJs = await launch({ width: 390, height: 844 });
    try {
      await noJs.send("Emulation.setScriptExecutionDisabled", { value: true });
      await noJs.send("Page.navigate", { url: `${BASE}/signin?next=/app` });
      await noJs.waitFor(`document.querySelector('form [name=email]')`, { label: "server-rendered sign-in form" });
      await noJs.fill("email", user.email);
      await noJs.fill("password", user.password);
      await noJs.eval(`document.querySelector('button[type=submit]').click()`);
      await noJs.waitFor(`location.pathname === '/app'`, { label: "signed in without JavaScript", timeout: 60000 });
    } finally {
      await noJs.close();
    }
  });

  await step("sign in lands on the new-task screen with the pre-sign-in draft kept", async () => {
    await page.goto(`${BASE}/`);
    await page.eval(
      `sessionStorage.setItem('swade:request-draft', JSON.stringify({text:'Get me three quotations for painting my 2BHK in Pune under ₹40,000', source:'hero', savedAt: Date.now()}))`,
    );
    await page.goto(`${BASE}/signin?next=/app`);
    await page.fill("email", user.email);
    await page.fill("password", user.password);
    await page.click("Sign in");
    await page.waitFor(`location.pathname === '/app' && document.querySelector('#new-task-request')`, { label: "new task composer" });
    await page.waitFor(`document.querySelector('#new-task-request').value.includes('three quotations')`, { label: "draft prefilled" });
    expect((await page.text()).includes("What do you need done, Ravi?"), "greeting missing");
    // The sidebar is visible on desktop; on phones it is inside the menu.
    const hasMenu = await page.eval(`Boolean(document.querySelector('[aria-label="Open menu"]')?.offsetParent)`);
    if (hasMenu) {
      await page.eval(`document.querySelector('[aria-label="Open menu"]').click()`);
      await page.waitFor(`document.querySelector('#workspace-drawer')?.innerText.includes('No active tasks yet')`, { label: "empty state in menu" });
      await page.eval(`document.querySelector('[aria-label="Close menu"]').click()`);
    } else {
      await page.waitFor(`document.querySelector('aside')?.innerText.includes('No active tasks yet')`, { label: "empty sidebar state" });
    }
    await shot("01-new-task");
  });

  await step("creating a task saves it and shows SwaDe's rule-based first reply", async () => {
    await submitTextarea("#new-task-request");
    await page.waitFor(`/\\/app\\/tasks\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "task page", timeout: 90000 /* creation + planning measured at ~37 s (backlog X.12) */ }); // may include an AI attempt (20 s timeout)
    taskId = taskIdFromPath(await page.path());
    await page.waitFor(
      `document.body.innerText.includes("SwaDe assistant (AI)") || document.body.innerText.includes("I've saved your request")`,
      { label: "first reply (AI or rule-based)", timeout: 60000 },
    );
    AI_ON = (await page.text()).includes("SwaDe assistant (AI)");
    console.log(`      mode: ${AI_ON ? "AI reply" : AI_CONFIGURED ? "AI configured but unavailable → rule-based fallback" : "rule-based (AI off)"}`);
    if (!AI_ON) {
      // Whatever the reason (AI off, failing, or paused after a failure), the page must not promise an AI assistant.
      expect(!(await page.text()).includes("SwaDe's assistant (AI) replies here"), "page promises an AI assistant that didn't reply");
    }
    if (AI_ON) {
      const t = await page.text();
      expect(!/I(['’]ve| have) (booked|contacted|confirmed)/i.test(t), "AI reply overclaims");
    } else {
      const t = await page.text();
      expect(t.includes("Get quotations"), "intent not shown");
      expect(t.includes("Painting"), "category not shown");
      expect(t.includes("Up to ₹40,000"), "budget chip missing");
      expect(t.includes("Quick read by rules, not AI"), "honesty note missing");
      // The rules found some details and the task now asks for the rest.
      expect(t.includes("Needs a few details"), "status badge missing");
    }
    const { data } = await admin.from("tasks").select("state, intent, category").eq("id", taskId).single();
    expect(data.intent === "get_quotations" && data.category === "painting", JSON.stringify(data));
    // Without AI the rules seed the details they found (Pune, ₹40,000, 3 quotes) and ask for the rest (scope).
    expect(["UNDERSTANDING", "NEEDS_INFORMATION"].includes(data.state), `state ${data.state}`);
    const { data: ev } = await admin.from("task_events").select("type").eq("task_id", taskId);
    expect(ev.some((e) => e.type === "task_created"), "task_created event missing");
    await shot("02-task");
  });

  await step("the new task appears in the sidebar straight away", async () => {
    const hasMenu = await page.eval(`Boolean(document.querySelector('[aria-label="Open menu"]')?.offsetParent)`);
    if (hasMenu) {
      await page.eval(`document.querySelector('[aria-label="Open menu"]').click()`);
      await page.waitFor(`document.querySelector('#workspace-drawer')?.innerText.includes('Quotes: Painting')`, { label: "task in menu" });
      await page.eval(`document.querySelector('[aria-label="Close menu"]').click()`);
    } else {
      await page.waitFor(`document.querySelector('aside')?.innerText.includes('Quotes: Painting')`, { label: "task in sidebar" });
      expect(!(await page.eval(`document.querySelector('aside').innerText`)).includes("No active tasks yet"), "sidebar is stale");
    }
  });

  await step("draft is cleared once the task exists", async () => {
    const draft = await page.eval(`sessionStorage.getItem('swade:request-draft')`);
    expect(draft === null, "draft still present");
  });

  await step("adding details saves a message on the task", async () => {
    await setTextarea("#task-message", "It's a 2BHK, about 1,100 sq ft. Walls only, no ceiling.");
    await submitTextarea("#task-message");
    await page.waitFor(`document.body.innerText.includes('about 1,100 sq ft')`, { label: "message in thread", timeout: 45000 });
    await page.waitFor(`document.querySelector('#task-message').value === ''`, { label: "composer cleared" });
    const { data } = await admin.from("task_messages").select("role").eq("task_id", taskId);
    expect(data.filter((m) => m.role === "user").length === 2, "expected 2 user messages");
    if (AI_ON) expect(data.filter((m) => m.role === "assistant").length >= 2, "expected an AI reply to the details");
  });

  await step("blank details are rejected with a message", async () => {
    await setTextarea("#task-message", "    ");
    await submitTextarea("#task-message");
    await page.waitFor(`document.body.innerText.includes('Write a message first.')`, { label: "validation error" });
  });

  await step("details form shows what's missing, prefilled with what's known", async () => {
    await page.goto(`${BASE}/app/tasks/${taskId}`);
    await page.waitFor(`document.body.innerText.includes('Add the missing details')`, { label: "details form" });
    const t = await page.text();
    expect(t.includes("Needs a few details"), "status should be 'Needs a few details'");
    expect(t.includes("what exactly needs doing"), "should say scope is missing");
    expect((await page.eval(`document.querySelector('form [name=location]').value`)) === "Pune", "location not prefilled");
    expect((await page.eval(`document.querySelector('form [name=budget_inr]').value`)) === "40000", "budget not prefilled");
    await shot("03a-details-form");
  });

  await step("invalid details are rejected with field messages", async () => {
    await page.fill("budget_inr", "lots");
    await page.click("Save and plan");
    await page.waitFor(`document.body.innerText.includes('Enter a budget in rupees')`, { label: "budget error" });
  });

  await step("completing the details builds an honest plan", async () => {
    await page.fill("budget_inr", "40000");
    await page.fill("scope", "2BHK, walls only, about 1,100 sq ft, two coats");
    await page.click("Save and plan");
    await page.waitFor(`document.body.innerText.includes('Prepare a quotation brief')`, { label: "plan", timeout: 60000 });
    const t = await page.text();
    expect(t.includes("Plan ready"), "status should be 'Plan ready'");
    expect(t.includes("Needs your approval"), "approval steps not marked");
    // Since Phase 7 every quotation step is either available or "Coming soon" (no "Not available yet").
    expect(t.includes("Coming soon"), "coming-soon steps not labelled");
    expect(t.includes("Your plan is ready"), "plan message missing");
    const { data: task } = await admin.from("tasks").select("state, requirements_complete").eq("id", taskId).single();
    expect(task.state === "PLANNED" && task.requirements_complete, JSON.stringify(task));
    const { data: plans } = await admin.from("task_plans").select("id, version, status").eq("task_id", taskId);
    expect(plans.length === 1 && plans[0].status === "active" && plans[0].version === 1, JSON.stringify(plans));
    const { data: steps } = await admin.from("task_steps").select("kind, status, availability").eq("plan_id", plans[0].id);
    expect(steps.every((st) => st.status !== "done" || st.availability === "available"), "a step is done without capability");
    expect(steps.filter((st) => st.status === "done").map((st) => st.kind).sort().join() === "confirm_requirements,find_providers,prepare_brief", "unexpected done steps");
    // Phase 6: SwaDe's own steps ran through the execution engine and were audited.
    const { data: runs } = await admin.from("tool_runs").select("tool_id, outcome").eq("task_id", taskId);
    const ok = (runs ?? []).filter((r) => r.outcome === "success").map((r) => r.tool_id).sort().join();
    expect(ok === "prepare_brief,record_requirements,search_providers", `audit rows: ${JSON.stringify(runs)}`);
    await shot("03b-plan");
  });

  await step("the quotation brief contains only the user's details", async () => {
    await page.eval(`[...document.querySelectorAll('details')].find(d => d.innerText.includes('View the brief')).open = true`);
    const t = await page.text();
    expect(t.includes("Quotation request: Painting"), "brief header");
    expect(t.includes("Work needed: 2BHK, walls only"), "brief scope");
    expect(t.includes("Not sent to anyone"), "brief must say it was not sent");
  });

  await step("editing details creates a new plan version", async () => {
    await page.eval(`[...document.querySelectorAll('details')].find(d => d.innerText.includes('Edit details')).open = true`);
    await page.eval(`(() => {
      const form = [...document.querySelectorAll('details')].find(d => d.innerText.includes('Edit details')).querySelector('form');
      const el = form.querySelector('[name=budget_inr]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '35000');
      form.requestSubmit();
    })()`);
    await page.waitFor(`document.body.innerText.includes('version 2')`, { label: "plan version 2", timeout: 60000 });
    const { data: plans } = await admin.from("task_plans").select("version, status").eq("task_id", taskId).order("version");
    expect(plans.map((x) => `${x.version}:${x.status}`).join() === "1:superseded,2:active", JSON.stringify(plans));
  });

  await step("required details can't be removed once planned", async () => {
    await page.eval(`(() => {
      const form = [...document.querySelectorAll('details')].find(d => d.innerText.includes('Edit details')).querySelector('form');
      const el = form.querySelector('[name=scope]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '');
      form.requestSubmit();
    })()`);
    await page.waitFor(`document.body.innerText.includes('can be changed but not removed')`, { label: "removal refused" });
  });

  // Approvals: the product only requests approval when the gated action can actually run,
  // which no external tool can yet. So the test creates the request directly (as the system would)
  // and exercises the real approval UI and server checks.
  async function seedApproval({ risk = "medium", action = "send_quotation_request", expiresInMs = 3600_000, summary }) {
    const { data: plan } = await admin.from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").single();
    const { data: approveStep } = await admin
      .from("task_steps")
      .select("id")
      .eq("plan_id", plan.id)
      .eq("kind", "approve")
      .eq("status", "pending")
      .order("position")
      .limit(1)
      .single();
    const { data: ap, error } = await admin
      .from("task_approvals")
      .insert({ task_id: taskId, step_id: approveStep.id, user_id: user.id, action, risk, summary, expires_at: new Date(Date.now() + expiresInMs).toISOString() })
      .select("id")
      .single();
    if (error) throw new Error(`seed approval: ${error.message}`);
    const { error: stErr } = await admin.from("tasks").update({ state: "AWAITING_APPROVAL" }).eq("id", taskId);
    if (stErr) throw new Error(`seed state: ${stErr.message}`);
    return ap.id;
  }

  await step("approval steps without a request explain when SwaDe will ask", async () => {
    await page.goto(`${BASE}/app/tasks/${taskId}`);
    await page.waitFor(`document.body.innerText.includes('Plan ready')`);
    expect((await page.text()).includes("once there's something concrete to approve"), "missing explanation");
    expect(!(await page.text()).includes("SwaDe is asking for your approval"), "no approval request should exist");
  });

  await step("declining an approval does nothing and returns to the plan", async () => {
    const apId = await seedApproval({ summary: "Send your painting brief to 3 painters in Pune" });
    await page.goto(`${BASE}/app/tasks/${taskId}`);
    await page.waitFor(`document.body.innerText.includes('SwaDe is asking for your approval')`, { label: "approval card" });
    const t = await page.text();
    expect(t.includes("Send your painting brief to 3 painters in Pune"), "summary shown");
    expect(t.includes("Waiting for your approval"), "task status");
    expect(t.includes("No cost"), "cost shown");
    expect(!t.includes("Edit details"), "details must not be editable while approval is pending");
    await shot("05a-approval");
    await page.click("Decline");
    await page.waitFor(`document.body.innerText.includes('Nothing was done')`, { label: "declined message" });
    const { data: ap } = await admin.from("task_approvals").select("status").eq("id", apId).single();
    const { data: task } = await admin.from("tasks").select("state").eq("id", taskId).single();
    expect(ap.status === "declined" && task.state === "PLANNED", `${ap.status} / ${task.state}`);
  });

  await step("high-risk approvals need explicit confirmation, then record the approval", async () => {
    const apId = await seedApproval({ risk: "high", action: "send_quotation_request", summary: "Send your brief to Test provider (test request)" });
    await page.goto(`${BASE}/app/tasks/${taskId}`);
    await page.waitFor(`document.body.innerText.includes('I understand what')`, { label: "confirmation box" });
    expect(await page.eval(`[...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Approve').disabled`), "approve must be disabled before confirming");
    await page.eval(`document.querySelector('input[name=confirm]').click()`);
    await page.click("Approve");
    await page.waitFor(`document.body.innerText.includes('You approved')`, { label: "approved message" });
    const { data: ap } = await admin.from("task_approvals").select("status, decided_at").eq("id", apId).single();
    const { data: task } = await admin.from("tasks").select("state").eq("id", taskId).single();
    expect(ap.status === "approved" && ap.decided_at, JSON.stringify(ap));
    expect(task.state === "APPROVED", `state ${task.state}`);
    expect((await page.text()).includes("Approved by you"), "approve step label");
  });

  await step("an approved action without a concrete scope is refused by the execution engine (and audited)", async () => {
    // The seeded approval doesn't name any providers or a brief, so nothing may be sent.
    const { data: activePlan } = await admin.from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").single();
    const { data: sendStep } = await admin.from("task_steps").select("id, status").eq("plan_id", activePlan.id).eq("kind", "send_requests").single();
    expect(sendStep.status === "pending", "send step must still be pending");
    const { data: runs } = await admin.from("tool_runs").select("outcome, reason").eq("step_id", sendStep.id);
    expect((runs ?? []).length > 0, "the engine should have attempted the approved action");
    expect(runs.every((r) => r.outcome === "refused"), `nothing may have run: ${JSON.stringify(runs)}`);
    expect(runs.some((r) => r.reason === "APPROVAL_INVALID"), `expected APPROVAL_INVALID: ${JSON.stringify(runs)}`);
    const { count: sent } = await admin.from("quote_requests").select("id", { count: "exact", head: true }).eq("task_id", taskId);
    expect(!sent, "no requests may exist");
    const { data: task } = await admin.from("tasks").select("state").eq("id", taskId).single();
    expect(task.state === "APPROVED", "task must not advance past APPROVED");
  });

  await step("emergency requests require confirmation before saving", async () => {
    await page.goto(`${BASE}/app`);
    await page.waitFor(`document.querySelector('#new-task-request')`);
    await setTextarea("#new-task-request", "There is a gas leak smell in my kitchen, find someone to check it");
    await submitTextarea("#new-task-request");
    await page.waitFor(`document.body.innerText.includes('call 112 now')`, { label: "emergency alert" });
    expect(/\/app$/.test(await page.path()), "task should not be created yet");
    await shot("03-emergency");
    await page.click("It's not an emergency, save the task");
    await page.waitFor(`/\\/app\\/tasks\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "task created after confirmation", timeout: 90000 /* creation + planning (backlog X.12) */ });
  });

  await step("cancelling needs confirmation, then closes the task", async () => {
    await page.goto(`${BASE}/app/tasks/${taskId}`);
    // Details: a fold-out on small screens (open it), a side panel on wide ones.
    await page.waitFor(`document.querySelector('main h1')`, { label: "task page loaded" });
    await page.eval(`document.querySelectorAll('details').forEach(d => d.open = true)`);
    await page.waitFor(`document.body.innerText.includes('Cancel this task')`, { label: "task details loaded" });
    // Mobile: details are inside a <details>; open it.
    await page.click("Cancel this task");
    await page.waitFor(`document.body.innerText.includes('Yes, cancel task')`, { label: "confirmation" });
    await page.click("Yes, cancel task");
    await page.waitFor(`document.body.innerText.includes('This task is closed')`, { label: "closed notice" });
    expect(!(await page.eval(`Boolean(document.querySelector('#task-message'))`)), "composer should be gone");
    expect((await page.text()).includes("You cancelled this task"), "system message missing");
    if (!(await page.eval(`Boolean(document.querySelector('[aria-label="Open menu"]')?.offsetParent)`))) {
      await page.waitFor(
        `(() => { const a = document.querySelector('aside'); const closed = a && [...a.querySelectorAll('section')].find(s => s.getAttribute('aria-label') === 'Closed'); return closed && closed.innerText.includes('Quotes: Painting'); })()`,
        { label: "cancelled task moved to Closed in the sidebar" },
      );
    }
    const { data } = await admin.from("tasks").select("state, closed_at").eq("id", taskId).single();
    expect(data.state === "CANCELLED" && data.closed_at, JSON.stringify(data));
    await shot("04-cancelled");
  });

  await step("task list filters by status", async () => {
    await page.goto(`${BASE}/app/tasks?view=closed`);
    await page.waitFor(`document.body.innerText.includes('Quotes: Painting')`, { label: "cancelled task listed" });
    await page.goto(`${BASE}/app/tasks?view=completed`);
    await page.waitFor(`document.body.innerText.includes('No completed tasks yet')`, { label: "honest empty state" });
    await page.goto(`${BASE}/app/tasks?view=active`);
    // The emergency-confirmed request ("gas leak ... check it") is titled "Plumbing" by the rule-based read.
    await page.waitFor(`document.querySelector('main').innerText.includes('Plumbing')`, {
      label: "emergency-confirmed task is active",
    });
    await shot("05-list");
  });

  await step("someone else's task and unknown ids show not-found", async () => {
    await page.goto(`${BASE}/app/tasks/${otherTask.id}`);
    await page.waitFor(`document.body.innerText.includes("We couldn't find that task")`, { label: "not found (other user)" });
    expect(!(await page.text()).includes("Private request"), "leaked another user's task");
    await page.goto(`${BASE}/app/tasks/${randomUUID()}`);
    await page.waitFor(`document.body.innerText.includes("We couldn't find that task")`, { label: "not found (random)" });
    await page.goto(`${BASE}/app/tasks/not-a-uuid`);
    await page.waitFor(`document.body.innerText.includes("We couldn't find that task")`, { label: "not found (malformed)" });
  });

  if (Number(process.env.WIDTH ?? 390) < 1024) {
    await step("mobile menu lists tasks and closes after navigating", async () => {
      await page.goto(`${BASE}/app`);
      await page.waitFor(`document.querySelector('[aria-label="Open menu"]')`);
      await page.eval(`document.querySelector('[aria-label="Open menu"]').click()`);
      await page.waitFor(`document.querySelector('#workspace-drawer') && document.querySelector('#workspace-drawer').innerText.includes('Quotes: Painting')`, {
        label: "drawer with tasks",
      });
      await shot("06-drawer");
      await page.eval(`[...document.querySelectorAll('#workspace-drawer a')].find(a => a.innerText.includes('Quotes: Painting')).click()`);
      await page.waitFor(`/\\/app\\/tasks\\//.test(location.pathname) && !document.querySelector('#workspace-drawer')`, {
        label: "navigated and drawer closed",
      });
    });
  }
} finally {
  await page.close();
  for (const id of created) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) {
      failures++;
      console.log(`FAIL  cleanup: deleting test user (account-deletion cascade)
      ${error.message}`);
    }
  }
}

console.log(failures ? `\n${failures} step(s) failed` : "\nAll workspace journey steps passed");
process.exit(failures ? 1 : 0);
