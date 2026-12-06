#!/usr/bin/env node
/**
 * Native API (Phase 12, Hey SwaDe) integration test against a running server
 * and the configured Supabase project. Signs in real test users with the
 * public anon key (exactly like the Android app) and calls /api/v1 with
 * their access tokens.
 *
 *   npm run build && npm start
 *   npm run test:api            (BASE_URL defaults to http://localhost:3000)
 *
 * Covers: authentication, authorisation (other users' data), voice turns
 * through the shared task engine, clarification answers, idempotent retries,
 * confirmation safeguards (token binding, no voice approval of high-risk
 * actions, stale/replayed confirmations), rate limits and structured errors.
 * Test accounts and their tasks are deleted afterwards.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anon || !service) {
  console.error("SKIPPED: needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}
const admin = createClient(url, service, { auth: { persistSession: false } });
const { error: tableErr } = await admin.from("api_idempotency").select("key").limit(1);
if (tableErr?.code === "PGRST205") {
  console.log("SKIPPED: 20261129230000_api_idempotency.sql not applied yet");
  process.exit(2);
}

let failures = 0;
const users = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const rid = () => randomUUID();

const providerIds = [];
async function makeUser(name, { onboarded = true } = {}) {
  const email = `e2e-api-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  if (onboarded) await admin.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
  // Sign in exactly like the app: anon key + password grant.
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw new Error(sErr.message);
  return { id: data.user.id, token: s.session.access_token, client };
}

async function api(path, { token, method = "GET", body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, rid: res.headers.get("x-request-id") };
}
/** Walks a seeded task to AWAITING_APPROVAL along legal transitions (the DB trigger enforces them). */
async function toAwaitingApproval(id) {
  const paths = {
    CREATED: ["UNDERSTANDING", "PLANNED"],
    UNDERSTANDING: ["PLANNED"],
    NEEDS_INFORMATION: ["UNDERSTANDING", "PLANNED"],
    UNSUPPORTED: null,
    PLANNED: [],
    AWAITING_APPROVAL: null,
  };
  const { data } = await admin.from("tasks").select("state").eq("id", id).single();
  if (data.state === "AWAITING_APPROVAL") return;
  const steps = [...(paths[data.state] ?? []), "AWAITING_APPROVAL"];
  for (const st of steps) {
    const { error } = await admin.from("tasks").update({ state: st }).eq("id", id);
    if (error) throw new Error(`seed transition ${data.state} → ${st}: ${error.message}`);
  }
}
const turn = (u, text, extra = {}) => api("/api/v1/voice/turn", { token: u.token, method: "POST", body: { text, requestId: rid(), locale: "en-IN", ...extra } });

try {
  const a = await makeUser("API Customer A");
  const b = await makeUser("API Customer B");

  // ---------------------------------------------------------------- authentication
  const noAuth = await api("/api/v1/me");
  check("no token → 401 with a structured error", noAuth.status === 401 && noAuth.json?.error?.code === "UNAUTHENTICATED" && Boolean(noAuth.rid), JSON.stringify(noAuth.json));
  const badAuth = await api("/api/v1/me", { token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalidsignature" });
  check("forged token → 401", badAuth.status === 401, String(badAuth.status));
  const me = await api("/api/v1/me", { token: a.token });
  check("valid token → the signed-in user", me.status === 200 && me.json?.id === a.id && !("email" in (me.json ?? {})), JSON.stringify(me.json));
  const serviceAsBearer = await api("/api/v1/me", { token: service });
  check("the service-role key isn't accepted as a user token", serviceAsBearer.status === 401, String(serviceAsBearer.status));

  // ---------------------------------------------------------------- voice → shared task engine
  const key = rid();
  const first = await api("/api/v1/voice/turn", {
    token: a.token,
    method: "POST",
    body: { text: "Hey SwaDe, find a plumber to fix a leaking tap in Amrutdham tomorrow", requestId: key, locale: "en-IN" },
  });
  check("a spoken service request creates a task through the shared engine", first.status === 200 && first.json?.command === "new_request" && Boolean(first.json?.task?.id), JSON.stringify(first.json)?.slice(0, 300));
  const taskId = first.json?.task?.id;
  const { data: t1 } = await admin.from("tasks").select("user_id, request_text, state").eq("id", taskId).single();
  check("the task belongs to the user and holds the request without the wake phrase", t1?.user_id === a.id && !/hey swade/i.test(t1?.request_text ?? ""), JSON.stringify(t1));
  const replay = await api("/api/v1/voice/turn", {
    token: a.token,
    method: "POST",
    body: { text: "Hey SwaDe, find a plumber to fix a leaking tap in Amrutdham tomorrow", requestId: key, locale: "en-IN" },
  });
  const { count: taskCount } = await admin.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", a.id);
  check("a retried request is replayed, not repeated (no duplicate task)", replay.status === 200 && replay.json?.replayed === true && replay.json?.task?.id === taskId && taskCount === 1, `status=${replay.status} replayed=${replay.json?.replayed} tasks=${taskCount}`);
  check("the reply is speakable (no URLs or markdown)", typeof first.json?.reply === "string" && !/https?:|\*\*|#/.test(first.json.reply), first.json?.reply);

  // Clarification: missing details are asked one at a time and answered by voice.
  const ac = await turn(a, "my AC isn't cooling");
  check("a vague request asks for the first missing detail", ac.status === 200 && Boolean(ac.json?.expectingField) && Boolean(ac.json?.task?.id), JSON.stringify(ac.json)?.slice(0, 300));
  let field = ac.json?.expectingField;
  const acId = ac.json?.task?.id;
  const answers = { location: "Amrutdham, Nashik", timing: "tomorrow morning", scope: "split AC blowing warm air", budget: "no budget" };
  let rounds = 0;
  let last = ac;
  while (field && rounds < 4) {
    last = await turn(a, answers[field] ?? "Amrutdham, Nashik", { taskId: acId, expectingField: field });
    rounds++;
    if (last.status !== 200) break;
    field = last.json?.expectingField;
  }
  const { data: acTask } = await admin.from("tasks").select("state, requirements").eq("id", acId).single();
  check("answering the questions completes the details and plans the task", acTask?.state === "PLANNED" && acTask.requirements?.location, `${acTask?.state} after ${rounds} answers: ${last.json?.reply}`);
  const { data: acMsgs } = await admin.from("task_messages").select("role").eq("task_id", acId).eq("role", "user");
  check("each spoken answer is recorded in the task thread (same as typing)", (acMsgs?.length ?? 0) >= 2, String(acMsgs?.length));

  // ---------------------------------------------------------------- authorisation
  const otherTask = await api(`/api/v1/tasks/${taskId}`, { token: b.token });
  check("another user can't read the task (404)", otherTask.status === 404, String(otherTask.status));
  const ownTask = await api(`/api/v1/tasks/${taskId}`, { token: a.token });
  check("the owner reads a task summary", ownTask.status === 200 && ownTask.json?.task?.id === taskId && typeof ownTask.json?.summary === "string", JSON.stringify(ownTask.json)?.slice(0, 200));
  const hijack = await turn(b, "Amrutdham, Nashik", { taskId: acId, expectingField: "location" });
  const { count: bTasks } = await admin.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", b.id);
  const { data: acMsgsAfter } = await admin.from("task_messages").select("id").eq("task_id", acId).eq("role", "user");
  check("another user can't answer on someone else's task (and no task is created for them)", hijack.status === 200 && acMsgsAfter?.length === acMsgs?.length && bTasks === 0, `b tasks=${bTasks}: ${hijack.json?.reply}`);
  const listB = await api("/api/v1/tasks", { token: b.token });
  check("task lists contain only the user's own tasks", listB.status === 200 && !listB.json.tasks.some((t) => t.id === taskId || t.id === acId), JSON.stringify(listB.json)?.slice(0, 200));

  // SwaDe Partner: register a business, availability, listing, and authorisation (same services as the website portal).
  const pro = await makeUser("Partner Test");
  const proMe0 = await api("/api/v1/partner/me", { token: pro.token });
  check("partner: an account without a business says so", proMe0.status === 200 && proMe0.json?.registered === false, JSON.stringify(proMe0.json));
  const regBase = { businessName: `API Partner ${Date.now()} (test data)`, phone: `9${String(Date.now()).slice(-9)}`, categories: ["plumbing"], baseLat: "18.5605", baseLng: "73.7875", serviceRadiusKm: "8" };
  const noConsent = await api("/api/v1/partner/register", { token: pro.token, method: "POST", body: regBase });
  check("partner: registration needs the professional's consent", noConsent.status === 400, String(noConsent.status));
  const reg = await api("/api/v1/partner/register", { token: pro.token, method: "POST", body: { ...regBase, consent: true } });
  if (reg.json?.id) providerIds.push(reg.json.id);
  check("partner: registration creates a pending (reviewed) business", reg.status === 201 && reg.json?.listingStatus === "pending", JSON.stringify(reg.json));
  const reg2 = await api("/api/v1/partner/register", { token: pro.token, method: "POST", body: { ...regBase, consent: true } });
  check("partner: one business per account", reg2.status === 409, String(reg2.status));
  const availPending = await api("/api/v1/partner/availability", { token: pro.token, method: "POST", body: { hours: 2 } });
  check("partner: a pending business can't go 'available now'", availPending.status === 409, String(availPending.status));
  if (reg.json?.id) await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", reg.json.id);
  const avail = await api("/api/v1/partner/availability", { token: pro.token, method: "POST", body: { hours: 2 } });
  const proMe = await api("/api/v1/partner/me", { token: pro.token });
  check("partner: once listed, 'available for 2 hours' is saved and shown", avail.status === 200 && Boolean(proMe.json?.business?.availableUntil), JSON.stringify(proMe.json?.business));
  const badHours = await api("/api/v1/partner/availability", { token: pro.token, method: "POST", body: { hours: 3 } });
  check("partner: only the allowed availability windows are accepted", badHours.status === 409 || badHours.status === 400, String(badHours.status));
  const pause = await api("/api/v1/partner/listing", { token: pro.token, method: "POST", body: { op: "pause" } });
  const resume = await api("/api/v1/partner/listing", { token: pro.token, method: "POST", body: { op: "resume" } });
  check("partner: pause and resume the listing", pause.status === 200 && resume.status === 200, `${pause.status} ${resume.status} ${resume.json?.error?.message ?? ""}`);
  const jobs = await api("/api/v1/partner/jobs", { token: pro.token });
  check("partner: jobs lists requests and bookings for the business", jobs.status === 200 && Array.isArray(jobs.json?.requests) && Array.isArray(jobs.json?.bookings), JSON.stringify(jobs.json)?.slice(0, 120));
  const fakeId = "00000000-0000-4000-8000-000000000000";
  const otherBooking = await api(`/api/v1/partner/bookings/${fakeId}`, { token: pro.token, method: "POST", body: { op: "start" } });
  const otherRequest = await api(`/api/v1/partner/requests/${fakeId}`, { token: pro.token, method: "POST", body: { op: "decline" } });
  check("partner: can't act on bookings or requests of other businesses", otherBooking.status === 404 && otherRequest.status === 404, `${otherBooking.status} ${otherRequest.status}`);
  const customerAsPartner = await api("/api/v1/partner/availability", { token: a.token, method: "POST", body: { hours: 1 } });
  check("partner: a customer without a business can't use partner actions", customerAsPartner.status === 404, String(customerAsPartner.status));

  // Account setup in the app: a new account can read /me and finish setup, but nothing else until then.
  const fresh = await makeUser("Fresh Test", { onboarded: false });
  const freshMe = await api("/api/v1/me", { token: fresh.token });
  check("/me works before setup and says so", freshMe.status === 200 && freshMe.json?.onboarded === false, JSON.stringify(freshMe.json));
  const freshTasks = await api("/api/v1/tasks", { token: fresh.token });
  check("other calls are refused until setup is finished", freshTasks.status === 403 && freshTasks.json?.error?.code === "NOT_ONBOARDED", String(freshTasks.status));
  const noTerms = await api("/api/v1/onboarding", { token: fresh.token, method: "POST", body: { fullName: "Fresh Test", city: "Pune" } });
  check("setup needs the terms accepted", noTerms.status === 400 && noTerms.json?.error?.code === "VALIDATION", String(noTerms.status));
  const badPhone = await api("/api/v1/onboarding", { token: fresh.token, method: "POST", body: { fullName: "Fresh Test", city: "Pune", phone: "123", acceptTerms: true } });
  check("setup validates the phone like the website", badPhone.status === 400, String(badPhone.status));
  const setup = await api("/api/v1/onboarding", { token: fresh.token, method: "POST", body: { fullName: "Fresh Test", city: "Pune", phone: "98765 43210", acceptTerms: true } });
  const { data: freshProfile } = await admin.from("profiles").select("full_name, phone, onboarded_at").eq("id", fresh.id).single();
  const { data: freshPrefs } = await admin.from("user_preferences").select("city").eq("user_id", fresh.id).single();
  check(
    "setup from the app saves the profile and city",
    setup.status === 200 && Boolean(freshProfile?.onboarded_at) && freshProfile?.phone === "+919876543210" && freshPrefs?.city === "Pune",
    JSON.stringify({ status: setup.status, freshProfile, freshPrefs }),
  );
  const freshMe2 = await api("/api/v1/me", { token: fresh.token });
  check("/me reports no verified phone for an email account (a typed number isn't 'verified')", freshMe2.status === 200 && freshMe2.json?.phone === null, JSON.stringify(freshMe2.json));
  const noVerified = await api("/api/v1/account/phone", { token: fresh.token, method: "POST", body: {} });
  check("the profile number can only be set from a number Supabase verified", noVerified.status === 409, String(noVerified.status));
  const badContact = await api("/api/v1/account/phone", { token: fresh.token, method: "POST", body: { phone: "123" } });
  check("a contact number is validated like the website", badContact.status === 400, String(badContact.status));
  const contact = await api("/api/v1/account/phone", { token: fresh.token, method: "POST", body: { phone: "91234 56789" } });
  const meContact = await api("/api/v1/me", { token: fresh.token });
  check(
    "a typed contact number is saved but never reported as verified",
    contact.status === 200 && contact.json?.verified === false && meContact.json?.contactPhone === "+919123456789" && meContact.json?.phone === null,
    JSON.stringify({ contact: contact.json, me: meContact.json }),
  );
  const afterTasks = await api("/api/v1/tasks", { token: fresh.token });
  check("after setup the app works normally", afterTasks.status === 200, String(afterTasks.status));
  const catalog = await api("/api/v1/catalog", { token: a.token });
  check("the service catalog lists active services only", catalog.status === 200 && catalog.json?.services?.some((x) => x.id === "plumbing") && !catalog.json.services.some((x) => x.id === "tutoring"), JSON.stringify(catalog.json)?.slice(0, 200));

  // Anywhere in India: a spoken place outside the seeded areas is found on OpenStreetMap and
  // providers are searched by distance (a listed test provider based in Baner, Pune).
  const { data: pune, error: puneErr } = await admin
    .from("providers")
    .insert({
      business_name: `API Pune Plumbing ${Date.now()} (test data)`,
      phone: `+9197${String(Date.now()).slice(-8)}`,
      source: "operator_onboarding",
      source_note: "Automated test fixture, not a real provider",
      consent_at: new Date().toISOString(),
      base_lat: 18.5605,
      base_lng: 73.7875,
      service_radius_km: 10,
    })
    .select("id")
    .single();
  if (puneErr) throw new Error(`pune fixture: ${puneErr.message}`);
  providerIds.push(pune.id);
  await admin.from("provider_services").insert({ provider_id: pune.id, category_id: "plumbing" });
  await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", pune.id);
  let pr = await turn(b, "I need a plumber in Baner, Pune tomorrow morning to fix a leaking kitchen tap");
  const puneId = pr.json?.task?.id;
  const puneAnswers = { location: "Baner, Pune", timing: "tomorrow morning", scope: "leaking kitchen tap", budget: "no budget" };
  for (let k = 0; k < 4 && pr.status === 200 && pr.json?.expectingField; k++) {
    pr = await turn(b, puneAnswers[pr.json.expectingField] ?? "Baner, Pune", { taskId: puneId, expectingField: pr.json.expectingField });
  }
  const { data: puneTask } = await admin.from("tasks").select("state, service_lat, service_lng, location_source").eq("id", puneId).single();
  check(
    "a place outside the old pilot area is put on the map (OpenStreetMap, approximate)",
    puneTask?.location_source === "area" && Math.abs(Number(puneTask.service_lat) - 18.56) < 0.05 && Math.abs(Number(puneTask.service_lng) - 73.785) < 0.05,
    JSON.stringify(puneTask),
  );
  const { data: puneSteps } = await admin.from("task_steps").select("result").eq("task_id", puneId).eq("kind", "find_providers");
  const found = puneSteps?.[0]?.result;
  check(
    "providers near that place are found by distance",
    found?.mode === "nearby" && (found.matches ?? []).some((m) => m.id === pune.id) && !/couldn't find|doesn't cover|pilot/i.test(found.note ?? ""),
    found?.note ?? JSON.stringify(puneSteps),
  );

  // ---------------------------------------------------------------- status by voice
  const status = await turn(a, "what's happening with my request?");
  check("status questions answer from the real task state", status.status === 200 && status.json?.command === "status" && Boolean(status.json?.task), status.json?.reply);
  const none = await turn(b, "what's happening with my booking?");
  check("no booking: says so honestly", none.status === 200 && /don't have|no /i.test(none.json?.reply ?? ""), none.json?.reply);
  const cancelNone = await turn(b, "cancel my booking");
  check("cancel without a booking: nothing pending, nothing executed", cancelNone.status === 200 && cancelNone.json?.pendingAction === null, cancelNone.json?.reply);

  // ---------------------------------------------------------------- confirmation safeguards
  await toAwaitingApproval(taskId);
  const exp = new Date(Date.now() + 3600_000).toISOString();
  const { data: high } = await admin
    .from("task_approvals")
    .insert({ task_id: taskId, user_id: a.id, action: "confirm_paid_booking", risk: "high", summary: "Book Test Plumbing for ₹1,500 (test data)", expires_at: exp })
    .select("id")
    .single();
  const pending = await api(`/api/v1/tasks/${taskId}`, { token: a.token });
  const pa = pending.json?.pendingAction;
  check("a pending approval is returned with a bound token; high risk can't be confirmed by voice", pa?.kind === "approval" && pa.id === high.id && pa.spokenConfirmAllowed === false && pa.confirmToken?.length >= 16, JSON.stringify(pa));
  const decide = (u, id, body) => api(`/api/v1/approvals/${id}/decide`, { token: u.token, method: "POST", body: { requestId: rid(), ...body } });
  const wrongToken = await decide(a, high.id, { decision: "approve", confirmToken: "x".repeat(32), via: "tap", acknowledgeHighRisk: true });
  check("a wrong/stale confirmation token is refused", wrongToken.status === 409, String(wrongToken.status));
  const byVoice = await decide(a, high.id, { decision: "approve", confirmToken: pa.confirmToken, via: "voice", acknowledgeHighRisk: true });
  check("a spoken yes can't approve a high-risk action", byVoice.status === 428 && byVoice.json?.error?.code === "CONFIRMATION_REQUIRED", String(byVoice.status));
  const noAck = await decide(a, high.id, { decision: "approve", confirmToken: pa.confirmToken, via: "tap" });
  check("high risk needs the on-screen acknowledgement", noAck.status === 428, String(noAck.status));
  const otherUser = await decide(b, high.id, { decision: "approve", confirmToken: pa.confirmToken, via: "tap", acknowledgeHighRisk: true });
  check("another user can't decide the approval", otherUser.status === 404, String(otherUser.status));
  const { data: stillPending } = await admin.from("task_approvals").select("status").eq("id", high.id).single();
  check("none of the refused attempts changed the approval", stillPending.status === "pending", stillPending.status);
  const decline = await decide(a, high.id, { decision: "decline", confirmToken: pa.confirmToken, via: "voice" });
  check("declining works by voice (it never commits to anything)", decline.status === 200 && decline.json?.decision === "decline", JSON.stringify(decline.json));
  const replayDecide = await decide(a, high.id, { decision: "approve", confirmToken: pa.confirmToken, via: "tap", acknowledgeHighRisk: true });
  const { data: afterReplay } = await admin.from("task_approvals").select("status").eq("id", high.id).single();
  check("replaying the old token after a decision is refused", replayDecide.status === 409 && afterReplay.status === "declined", `${replayDecide.status} ${afterReplay.status}`);

  // Medium risk: an explicit spoken yes is allowed, still token-bound.
  await toAwaitingApproval(taskId);
  const { data: med } = await admin
    .from("task_approvals")
    .insert({ task_id: taskId, user_id: a.id, action: "send_quotation_request", risk: "medium", summary: "Send your request to 1 provider (test data)", expires_at: exp })
    .select("id, summary, expires_at, status")
    .single();
  const medTask = await api(`/api/v1/tasks/${taskId}`, { token: a.token });
  check("medium-risk approvals allow an explicit spoken yes", medTask.json?.pendingAction?.id === med.id && medTask.json.pendingAction.spokenConfirmAllowed === true, JSON.stringify(medTask.json?.pendingAction));
  const medOk = await decide(a, med.id, { decision: "approve", confirmToken: medTask.json.pendingAction.confirmToken, via: "voice" });
  const { data: medAfter } = await admin.from("task_approvals").select("status").eq("id", med.id).single();
  check("a bound spoken yes approves exactly that approval once", medOk.status === 200 && ["approved", "consumed"].includes(medAfter.status), `${medOk.status} ${medAfter.status}`);

  // Bookings: confirmation required, ownership enforced.
  const fakeBooking = await api(`/api/v1/bookings/${randomUUID()}/cancel`, { token: a.token, method: "POST", body: { requestId: rid(), confirmToken: "x".repeat(32), acknowledge: true } });
  check("cancelling a booking that isn't yours → 404", fakeBooking.status === 404, String(fakeBooking.status));

  // ---------------------------------------------------------------- validation, idempotency, limits
  const empty = await api("/api/v1/voice/turn", { token: a.token, method: "POST", body: { text: "   ", requestId: rid() } });
  check("empty transcripts are rejected with a validation error", empty.status === 400 && empty.json?.error?.code === "VALIDATION", String(empty.status));
  const noKey = await api("/api/v1/voice/turn", { token: a.token, method: "POST", body: { text: "help" } });
  check("mutating calls need a client request id", noKey.status === 400, String(noKey.status));
  const reuse = await api(`/api/v1/approvals/${med.id}/decide`, { token: a.token, method: "POST", body: { requestId: key, decision: "decline", confirmToken: "x".repeat(32), via: "tap" } });
  check("a request id can't be reused for a different action", reuse.status === 409, String(reuse.status));
  const tooBig = await api("/api/v1/voice/turn", { token: a.token, method: "POST", body: { text: "a".repeat(20_000), requestId: rid() } });
  check("oversized requests are refused", tooBig.status === 400, String(tooBig.status));
  let limited = false;
  for (let i = 0; i < 24 && !limited; i++) {
    const r = await turn(b, "help");
    if (r.status === 429) limited = Boolean(r.json?.error?.code === "RATE_LIMITED");
  }
  check("voice turns are rate limited per user", limited);
} catch (e) {
  check("test setup", false, e instanceof Error ? e.message : String(e));
} finally {
  for (const id of providerIds) await admin.from("providers").delete().eq("id", id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) check("cleanup: delete test user", false, error.message);
  }
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll API checks passed");
process.exit(failures ? 1 : 0);
