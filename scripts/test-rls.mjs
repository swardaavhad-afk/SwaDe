#!/usr/bin/env node
/**
 * Row-Level Security integration test against the configured Supabase project.
 *
 *   npm run test:rls        (reads .env.local)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
 * SUPABASE_SERVICE_ROLE_KEY. The service-role key is used ONLY to create and
 * delete two throwaway test users; every assertion runs as a normal signed-in
 * user through the anon key, so RLS applies.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anon || !service) {
  console.error("SKIPPED: set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(2);
}

const admin = createClient(url, service, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

async function makeUser(label) {
  const email = `rls-test-${label}-${randomUUID().slice(0, 8)}@example.com`;
  const password = `T3st-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `RLS ${label}` },
  });
  if (error) throw new Error(`createUser ${label}: ${error.message}`);
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`signIn ${label}: ${signInError.message}`);
  return { id: data.user.id, client };
}

let a, b;
const leftoverUsers = []; // accounts a failed check couldn't delete; retried at the end
try {
  a = await makeUser("a");
  b = await makeUser("b");

  // Trigger created rows
  const { data: ownProfile } = await a.client.from("profiles").select("*").eq("id", a.id).maybeSingle();
  check("sign-up trigger creates profile with full_name from metadata", ownProfile?.full_name === "RLS a");
  const { data: ownPrefs } = await a.client.from("user_preferences").select("*").eq("user_id", a.id).maybeSingle();
  check("sign-up trigger creates preferences row", Boolean(ownPrefs));
  check("new users default to customer role", ownProfile?.role === "customer");

  // Cross-user reads
  const { data: otherProfile } = await a.client.from("profiles").select("*").eq("id", b.id);
  check("user A cannot read user B's profile", Array.isArray(otherProfile) && otherProfile.length === 0);
  const { data: allProfiles } = await a.client.from("profiles").select("id");
  check("user A sees only their own profile in a full scan", allProfiles?.length === 1 && allProfiles[0].id === a.id);
  const { data: otherPrefs } = await a.client.from("user_preferences").select("*").eq("user_id", b.id);
  check("user A cannot read user B's preferences", Array.isArray(otherPrefs) && otherPrefs.length === 0);

  // Cross-user writes
  await a.client.from("profiles").update({ full_name: "hacked" }).eq("id", b.id);
  const { data: bAfter } = await admin.from("profiles").select("full_name").eq("id", b.id).single();
  check("user A cannot update user B's profile", bAfter.full_name === "RLS b");

  // Own writes
  const { error: ownUpdateErr } = await a.client.from("profiles").update({ full_name: "Asha" }).eq("id", a.id);
  check("user can update own allowed fields", !ownUpdateErr, ownUpdateErr?.message);

  // Privilege escalation
  const { error: roleErr } = await a.client.from("profiles").update({ role: "admin" }).eq("id", a.id);
  const { data: aRole } = await admin.from("profiles").select("role").eq("id", a.id).single();
  check("user cannot change own role", Boolean(roleErr) && aRole.role === "customer", roleErr?.code);

  // Inserts / deletes
  const { error: insErr } = await a.client.from("profiles").insert({ id: randomUUID(), full_name: "x" });
  check("user cannot insert profiles", Boolean(insErr));
  await a.client.from("profiles").delete().eq("id", a.id);
  const { data: aStill } = await admin.from("profiles").select("id").eq("id", a.id).maybeSingle();
  check("user cannot delete their profile row directly", Boolean(aStill));

  // Coordinates require consent (DB constraint)
  const { error: coordErr } = await a.client
    .from("user_preferences")
    .update({ latitude: 18.52, longitude: 73.86, location_consented_at: null })
    .eq("user_id", a.id);
  check("coordinates without consent are rejected by the database", Boolean(coordErr), coordErr?.code);

  // Anonymous access
  const anonClient = createClient(url, anon, { auth: { persistSession: false } });
  const { data: anonRows } = await anonClient.from("profiles").select("id");
  check("anonymous users read no profiles", !anonRows || anonRows.length === 0);

  // ------------------------------------------------------------ tasks (Phase 3)
  const { data: tasksTable, error: tasksTableErr } = await admin.from("tasks").select("id").limit(1);
  if (tasksTableErr?.code === "PGRST205") {
    console.log("SKIP  task checks: tasks migration not applied yet");
  } else {
    const { data: taskA, error: createErr } = await a.client
      .from("tasks")
      .insert({ user_id: a.id, title: "Fix tap", request_text: "Fix my tap" })
      .select("id, state")
      .single();
    check("user can create own task, which starts CREATED", !createErr && taskA?.state === "CREATED", createErr?.message);

    const { error: forgedStateErr } = await a.client
      .from("tasks")
      .insert({ user_id: a.id, title: "x", request_text: "x", state: "COMPLETED" });
    check("user cannot create a task with a chosen state", Boolean(forgedStateErr), forgedStateErr?.code);

    const { error: otherOwnerErr } = await a.client.from("tasks").insert({ user_id: b.id, title: "x", request_text: "x" });
    check("user cannot create a task for someone else", Boolean(otherOwnerErr), otherOwnerErr?.code);

    const { error: msgErr } = await a.client
      .from("task_messages")
      .insert({ task_id: taskA.id, user_id: a.id, role: "user", content: "It's the kitchen tap" });
    check("user can post own message on own task", !msgErr, msgErr?.message);

    const { error: forgedAssistantErr } = await a.client
      .from("task_messages")
      .insert({ task_id: taskA.id, user_id: a.id, role: "assistant", content: "Booking confirmed!" });
    check("user cannot post messages as the assistant", Boolean(forgedAssistantErr), forgedAssistantErr?.code);

    const { error: crossMsgErr } = await b.client
      .from("task_messages")
      .insert({ task_id: taskA.id, user_id: b.id, role: "user", content: "hi" });
    check("user cannot post into another user's task", Boolean(crossMsgErr), crossMsgErr?.code);

    const { data: bSeesTask } = await b.client.from("tasks").select("id").eq("id", taskA.id);
    const { data: bSeesMsgs } = await b.client.from("task_messages").select("id").eq("task_id", taskA.id);
    check("user cannot read another user's task or messages", bSeesTask?.length === 0 && bSeesMsgs?.length === 0);

    await a.client.from("tasks").update({ state: "COMPLETED" }).eq("id", taskA.id);
    const { data: stillCreated } = await admin.from("tasks").select("state").eq("id", taskA.id).single();
    check("user cannot change task state directly", stillCreated.state === "CREATED");

    const { error: evInsErr } = await a.client
      .from("task_events")
      .insert({ task_id: taskA.id, user_id: a.id, type: "x", actor: "user" });
    check("user cannot write task events", Boolean(evInsErr), evInsErr?.code);

    await a.client.from("tasks").delete().eq("id", taskA.id);
    const { data: notDeleted } = await admin.from("tasks").select("id").eq("id", taskA.id).maybeSingle();
    check("user cannot delete tasks", Boolean(notDeleted));

    const { error: jumpErr } = await admin.from("tasks").update({ state: "COMPLETED" }).eq("id", taskA.id);
    check("database rejects invalid transitions even for the system writer", jumpErr?.code === "23514", jumpErr?.code);

    const { data: cancelled, error: cancelErr } = await admin
      .from("tasks")
      .update({ state: "CANCELLED" })
      .eq("id", taskA.id)
      .select("state, closed_at")
      .single();
    check("valid transition succeeds and sets closed_at", !cancelErr && cancelled?.closed_at !== null, cancelErr?.code);

    const { error: closedMsgErr } = await a.client
      .from("task_messages")
      .insert({ task_id: taskA.id, user_id: a.id, role: "user", content: "still there?" });
    check("users cannot post on closed tasks", Boolean(closedMsgErr), closedMsgErr?.code);

    const { error: reopenErr } = await admin.from("tasks").update({ state: "UNDERSTANDING" }).eq("id", taskA.id);
    check("closed tasks cannot be reopened", Boolean(reopenErr), reopenErr?.code);

    const { data: ev } = await admin
      .from("task_events")
      .insert({ task_id: taskA.id, user_id: a.id, type: "test", actor: "system" })
      .select("id")
      .single();
    const { error: evUpdErr } = await admin.from("task_events").update({ type: "tampered" }).eq("id", ev.id);
    check("task events are append-only (even for the system writer)", Boolean(evUpdErr), evUpdErr?.code);

    const { error: evDelErr } = await a.client.from("task_events").delete().eq("id", ev.id);
    const { data: evStill } = await admin.from("task_events").select("id").eq("id", ev.id).maybeSingle();
    check("users cannot delete task events", Boolean(evStill), evDelErr?.code);

    // ------------------------------------------------------------ plans (Phase 5)
    const { error: plansTableErr } = await admin.from("task_plans").select("id").limit(1);
    if (plansTableErr?.code === "PGRST205") {
      console.log("SKIP  plan checks: task_plans migration not applied yet");
    } else {
      const { data: openTask } = await a.client
        .from("tasks")
        .insert({ user_id: a.id, title: "Paint flat", request_text: "Paint my flat" })
        .select("id")
        .single();
      const { data: plan, error: planErr } = await admin
        .from("task_plans")
        .insert({ task_id: openTask.id, user_id: a.id, version: 1, template: "test", requirements: {} })
        .select("id")
        .single();
      check("system writer can create a plan", !planErr, planErr?.message);

      const { error: userPlanErr } = await a.client
        .from("task_plans")
        .insert({ task_id: openTask.id, user_id: a.id, version: 2, template: "forged", requirements: {} });
      check("users cannot create plans", Boolean(userPlanErr), userPlanErr?.code);

      const { error: dupActiveErr } = await admin
        .from("task_plans")
        .insert({ task_id: openTask.id, user_id: a.id, version: 2, template: "test", requirements: {} });
      check("only one active plan per task", dupActiveErr?.code === "23505", dupActiveErr?.code);

      const { error: wrongOwnerErr } = await admin
        .from("task_plans")
        .insert({ task_id: openTask.id, user_id: b.id, version: 3, template: "test", requirements: {}, status: "superseded" });
      check("plan owner must match task owner", Boolean(wrongOwnerErr), wrongOwnerErr?.code);

      const step = {
        plan_id: plan.id,
        task_id: openTask.id,
        user_id: a.id,
        title: "Find providers",
        description: "Look for providers",
        kind: "find_providers",
        execution_mode: "direct",
      };
      const { error: fakeDoneErr } = await admin
        .from("task_steps")
        .insert({ ...step, position: 1, availability: "not_available", status: "done" });
      check("a step can't be done unless its capability is available", fakeDoneErr?.code === "23514", fakeDoneErr?.code);

      const { error: unapprovedErr } = await admin
        .from("task_steps")
        .insert({ ...step, position: 2, kind: "book", availability: "coming_soon", risk: "high", requires_approval: false });
      check("high-risk steps must require approval", unapprovedErr?.code === "23514", unapprovedErr?.code);

      const { data: okStep, error: okStepErr } = await admin
        .from("task_steps")
        .insert({ ...step, position: 3, availability: "not_available" })
        .select("id")
        .single();
      check("valid step inserts", !okStepErr, okStepErr?.message);

      await a.client.from("task_steps").update({ status: "done" }).eq("id", okStep.id);
      const { data: stepAfter } = await admin.from("task_steps").select("status").eq("id", okStep.id).single();
      check("users cannot change step status", stepAfter.status === "pending");

      const { data: ownPlan } = await a.client.from("task_plans").select("id").eq("id", plan.id);
      const { data: otherPlan } = await b.client.from("task_plans").select("id").eq("id", plan.id);
      const { data: otherSteps } = await b.client.from("task_steps").select("id").eq("plan_id", plan.id);
      check("owner reads own plan; others cannot read plan or steps", ownPlan?.length === 1 && otherPlan?.length === 0 && otherSteps?.length === 0);

      // -------------------------------------------- approvals + tool runs (Phase 6)
      const { error: apTableErr } = await admin.from("task_approvals").select("id").limit(1);
      if (apTableErr?.code === "PGRST205") {
        console.log("SKIP  approval checks: execution migration not applied yet");
      } else {
        const future = new Date(Date.now() + 3600_000).toISOString();
        const base = { task_id: openTask.id, user_id: a.id, action: "send_quotation_request", risk: "medium", summary: "Send the brief to 3 painters", expires_at: future };

        const { error: userApErr } = await a.client.from("task_approvals").insert(base);
        check("users cannot create approval requests", Boolean(userApErr), userApErr?.code);

        const { error: preApprovedErr } = await admin.from("task_approvals").insert({ ...base, status: "approved" });
        check("approvals must start pending", Boolean(preApprovedErr), preApprovedErr?.code);

        // Linked to a real step, so the account-deletion cascade below also covers step links.
        const { data: ap, error: apErr } = await admin.from("task_approvals").insert({ ...base, step_id: okStep.id }).select("id").single();
        check("system writer can request an approval", !apErr, apErr?.message);

        await a.client.from("task_approvals").update({ status: "approved" }).eq("id", ap.id);
        const { data: stillPending } = await admin.from("task_approvals").select("status").eq("id", ap.id).single();
        check("users cannot decide approvals directly", stillPending.status === "pending");

        const { error: scopeErr } = await admin.from("task_approvals").update({ amount_minor: 999 }).eq("id", ap.id);
        check("an approval's scope can't change after creation", scopeErr?.code === "42501", scopeErr?.code);

        const { error: skipErr } = await admin.from("task_approvals").update({ status: "consumed" }).eq("id", ap.id);
        check("a pending approval can't be consumed", skipErr?.code === "23514", skipErr?.code);

        const { data: approved, error: approveErr } = await admin
          .from("task_approvals")
          .update({ status: "approved" })
          .eq("id", ap.id)
          .select("status, decided_at")
          .single();
        check("approving records the decision time", !approveErr && approved?.decided_at !== null, approveErr?.code);

        await admin.from("task_approvals").update({ status: "consumed" }).eq("id", ap.id);
        const { error: reuseErr } = await admin.from("task_approvals").update({ status: "approved" }).eq("id", ap.id);
        check("a consumed approval can't be used again", reuseErr?.code === "23514", reuseErr?.code);

        // Expired: create with a short expiry, wait past it, then try to approve.
        const { data: shortAp } = await admin
          .from("task_approvals")
          .insert({ ...base, expires_at: new Date(Date.now() + 1500).toISOString() })
          .select("id")
          .single();
        await new Promise((r) => setTimeout(r, 2500));
        const { error: expiredErr } = await admin.from("task_approvals").update({ status: "approved" }).eq("id", shortAp.id);
        check("an expired approval can't be approved (database check)", expiredErr?.code === "23514", expiredErr?.code);

        const { data: otherAp } = await b.client.from("task_approvals").select("id").eq("id", ap.id);
        check("other users cannot read approvals", otherAp?.length === 0);

        const { error: userRunErr } = await a.client
          .from("tool_runs")
          .insert({ user_id: a.id, task_id: openTask.id, tool_id: "forged", outcome: "success" });
        check("users cannot write tool runs", Boolean(userRunErr), userRunErr?.code);

        const { data: run } = await admin
          .from("tool_runs")
          .insert({ user_id: a.id, task_id: openTask.id, step_id: okStep.id, approval_id: ap.id, tool_id: "prepare_brief", outcome: "success" })
          .select("id")
          .single();
        const { error: runEditErr } = await admin.from("tool_runs").update({ outcome: "failed" }).eq("id", run.id);
        check("tool runs are append-only (even for the system writer)", runEditErr?.code === "42501", runEditErr?.code);

        const { data: otherRuns } = await b.client.from("tool_runs").select("id").eq("task_id", openTask.id);
        check("other users cannot read tool runs", otherRuns?.length === 0);
      }
    }

    // ------------------------------------------------- provider directory (Phase 7)
    const { error: dirErr } = await admin.from("providers").select("id").limit(1);
    if (dirErr?.code === "PGRST205") {
      console.log("SKIP  directory checks: provider directory migration not applied yet");
    } else {
      const { data: area } = await admin.from("service_areas").select("id, slug").eq("slug", "nashik-amrutdham").single();
      check("pilot area Amrutdham, Nashik is seeded", Boolean(area));
      const phoneFor = () => `+9199${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
      const baseProvider = {
        business_name: "RLS Test Plumbing (test data)",
        source: "operator_onboarding",
        source_note: "RLS test fixture, not a real provider",
        consent_at: new Date().toISOString(),
      };
      const { data: listed } = await admin
        .from("providers")
        .insert({ ...baseProvider, phone: phoneFor() })
        .select("id")
        .single();
      await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", listed.id);
      const { data: pending } = await admin
        .from("providers")
        .insert({ ...baseProvider, business_name: "RLS Pending (test data)", phone: phoneFor() })
        .select("id")
        .single();
      await admin.from("provider_services").insert([{ provider_id: listed.id, category_id: "plumbing" }, { provider_id: pending.id, category_id: "plumbing" }]);
      await admin.from("provider_areas").insert([{ provider_id: listed.id, area_id: area.id }, { provider_id: pending.id, area_id: area.id }]);

      const { data: seen } = await a.client.from("providers").select("id, business_name").in("id", [listed.id, pending.id]);
      check("customers see listed providers only (not pending)", seen?.length === 1 && seen[0].id === listed.id);

      const { error: phoneErr } = await a.client.from("providers").select("phone").eq("id", listed.id);
      check("customers cannot read provider phone numbers", Boolean(phoneErr), phoneErr?.code);
      const { error: noteErr } = await a.client.from("providers").select("source_note, consent_at, email").eq("id", listed.id);
      check("customers cannot read source notes, consent or email", Boolean(noteErr), noteErr?.code);

      const { data: pendingSvc } = await a.client.from("provider_services").select("provider_id").eq("provider_id", pending.id);
      check("services of unlisted providers are hidden", pendingSvc?.length === 0);

      const { error: userInsErr } = await a.client.from("providers").insert({ ...baseProvider, phone: phoneFor() });
      check("users cannot insert providers directly", Boolean(userInsErr), userInsErr?.code);

      const { error: noConsentErr } = await admin.from("providers").insert({ ...baseProvider, consent_at: null, phone: phoneFor() });
      check("provider records require recorded consent", Boolean(noConsentErr), noConsentErr?.code);

      const { error: verifiedErr } = await admin.from("providers").update({ verification_status: "verified" }).eq("id", listed.id);
      check("'verified' is refused until a verification process exists", verifiedErr?.code === "23514", verifiedErr?.code);

      const { error: dupPhoneErr } = await admin.from("providers").insert({ ...baseProvider, phone: (await admin.from("providers").select("phone").eq("id", listed.id).single()).data.phone });
      check("a phone number can only be registered once", dupPhoneErr?.code === "23505", dupPhoneErr?.code);

      const { data: ev } = await admin.from("provider_events").insert({ provider_id: listed.id, actor_role: "system", type: "test" }).select("id").single();
      const { data: evSeen } = await a.client.from("provider_events").select("id").eq("id", ev.id);
      const { error: evEdit } = await admin.from("provider_events").update({ type: "x" }).eq("id", ev.id);
      check("provider events are server-only and append-only", (evSeen ?? []).length === 0 && evEdit?.code === "42501", evEdit?.code);
      // Deleting an account that authored events keeps the events, unlinks the person.
      const actor = await makeUser("actor");
      const { data: actorEv } = await admin
        .from("provider_events")
        .insert({ provider_id: listed.id, actor_user_id: actor.id, actor_role: "operator", type: "test_actor" })
        .select("id")
        .single();
      const { error: actorDelErr } = await admin.auth.admin.deleteUser(actor.id);
      if (actorDelErr) leftoverUsers.push(actor.id);
      const { data: kept } = await admin.from("provider_events").select("actor_user_id, type").eq("id", actorEv.id).single();
      check(
        "deleting a staff account keeps their provider events, without the link (needs 20261129100000)",
        !actorDelErr && kept?.actor_user_id === null && kept?.type === "test_actor",
        actorDelErr?.message,
      );
      const { error: evEdit2 } = await admin.from("provider_events").update({ actor_user_id: a.id }).eq("id", actorEv.id);
      check("provider events can't be re-attributed", evEdit2?.code === "42501", evEdit2?.code);

      const { data: anonProviders } = await anonClient.from("providers").select("id");
      check("anonymous users read no providers", !anonProviders || anonProviders.length === 0);

      // Catalog (multi-category, database-driven)
      const { data: cats } = await a.client.from("service_categories").select("id, active").eq("active", true);
      check("12 pilot categories are active and readable", (cats ?? []).length === 12, String((cats ?? []).length));
      const { error: catWriteErr } = await a.client.from("service_categories").update({ active: false }).eq("id", "plumbing");
      const { data: stillActive } = await admin.from("service_categories").select("active").eq("id", "plumbing").single();
      check("users cannot change the catalog", stillActive.active === true, catWriteErr?.code);
      const { error: badCatErr } = await admin.from("provider_services").insert({ provider_id: listed.id, category_id: "not_a_category" });
      check("provider services must reference a real category", badCatErr?.code === "23503", badCatErr?.code);

      const { data: sub } = await admin.from("service_subcategories").select("id").eq("category_id", "plumbing").limit(1).single();
      await admin.from("provider_subcategories").insert([{ provider_id: listed.id, subcategory_id: sub.id }, { provider_id: pending.id, subcategory_id: sub.id }]);
      const { data: subsSeen } = await a.client.from("provider_subcategories").select("provider_id").in("provider_id", [listed.id, pending.id]);
      check("specialities are visible only for listed providers", subsSeen?.length === 1 && subsSeen[0].provider_id === listed.id);

      // Unmet demand (provider acquisition)
      const { error: userDemandErr } = await a.client.from("service_demand").insert({ user_id: a.id, area_text: "Amrutdham" });
      check("users cannot write demand directly (server only)", Boolean(userDemandErr), userDemandErr?.code);
      const { data: demandTask } = await a.client
        .from("tasks")
        .insert({ user_id: a.id, title: "Electrician", request_text: "Need an electrician" })
        .select("id")
        .single();
      const { data: dem, error: demErr } = await admin
        .from("service_demand")
        .insert({ user_id: a.id, task_id: demandTask.id, category_id: "electrical", area_text: "Amrutdham" })
        .select("id")
        .single();
      check("system writer records demand for a task", !demErr, demErr?.message);
      const { error: dupDemErr } = await admin.from("service_demand").insert({ user_id: a.id, task_id: demandTask.id, area_text: "Amrutdham" });
      check("one demand request per task", dupDemErr?.code === "23505", dupDemErr?.code);
      const { error: wrongOwnerDem } = await admin.from("service_demand").insert({ user_id: b.id, task_id: demandTask.id, area_text: "x" });
      check("demand owner must match the task owner", Boolean(wrongOwnerDem) && wrongOwnerDem.code !== "23505", wrongOwnerDem?.code);
      const { data: ownDem } = await a.client.from("service_demand").select("id").eq("id", dem.id);
      const { data: otherDem } = await b.client.from("service_demand").select("id").eq("id", dem.id);
      check("users read only their own demand requests", ownDem?.length === 1 && otherDem?.length === 0);

      // ----------------------------------------------- proximity (live nearby discovery)
      // Listed provider ~1.1 km north of the Amrutdham center, travels 5 km.
      await admin.from("providers").update({ base_lat: 20.03401, base_lng: 73.82069, service_radius_km: 5 }).eq("id", listed.id);
      await admin.from("providers").update({ base_lat: 20.02401, base_lng: 73.82069 }).eq("id", pending.id);
      const { error: baseErr } = await a.client.from("providers").select("base_lat, base_lng").eq("id", listed.id);
      check("customers cannot read provider base coordinates", Boolean(baseErr), baseErr?.code);
      const { error: halfErr } = await admin.from("providers").update({ base_lat: 20.1, base_lng: null }).eq("id", listed.id);
      check("a base location needs both coordinates", halfErr?.code === "23514", halfErr?.code);

      const near = { p_category: "plumbing", p_lat: 20.024, p_lng: 73.821, p_radius_km: 25 };
      const { data: nearby, error: nearErr } = await a.client.rpc("search_nearby_providers", near);
      const mine = (nearby ?? []).filter((r) => r.provider_id === listed.id || r.provider_id === pending.id);
      check("nearby search returns listed providers only", !nearErr && mine.length === 1 && mine[0].provider_id === listed.id, nearErr?.message);
      const row = mine[0] ?? {};
      check(
        "nearby search rounds distance (0.1 km) and position (~1 km)",
        Math.abs(Number(row.distance_km) - 1.1) < 0.15 && Number(row.approx_lat) === 20.03 && Number(row.approx_lng) === 73.82,
        JSON.stringify({ d: row.distance_km, lat: row.approx_lat, lng: row.approx_lng }),
      );
      check("nearby rows carry no contact details", !("phone" in row) && !("email" in row) && !("base_lat" in row));
      check("without a live confirmation the provider isn't 'available now'", row.availability !== "available_now", row.availability);
      const { data: far } = await a.client.rpc("search_nearby_providers", { ...near, p_lat: 20.2, p_lng: 73.82 });
      check("providers aren't matched beyond their own service radius", !(far ?? []).some((r) => r.provider_id === listed.id));
      const { error: anonRpcErr } = await anonClient.rpc("search_nearby_providers", near);
      check("anonymous users cannot run the nearby search", Boolean(anonRpcErr), anonRpcErr?.code);

      // Availability: explicit, short-lived, attributed.
      const in2h = new Date(Date.now() + 2 * 3600_000).toISOString();
      const { error: noWhoErr } = await admin.from("providers").update({ available_until: in2h }).eq("id", listed.id);
      check("'available now' must record who confirmed it", noWhoErr?.code === "23514", noWhoErr?.code);
      const { error: tooLongErr } = await admin
        .from("providers")
        .update({ available_until: new Date(Date.now() + 24 * 3600_000).toISOString(), availability_confirmed_by: "staff" })
        .eq("id", listed.id);
      check("'available now' lasts at most 8 hours", tooLongErr?.code === "23514", tooLongErr?.code);
      await admin.from("providers").update({ available_until: in2h, availability_confirmed_by: "provider" }).eq("id", listed.id);
      const { data: liveRows } = await a.client.rpc("search_nearby_providers", near);
      const live = (liveRows ?? []).find((r) => r.provider_id === listed.id);
      check("a live confirmation shows as available now", live?.availability === "available_now" && live?.availability_confirmed_by === "provider");
      const { error: userAvailErr } = await a.client.from("providers").update({ available_until: null }).eq("id", listed.id);
      const { data: stillLive } = await admin.from("providers").select("available_until").eq("id", listed.id).single();
      check("customers cannot change provider availability", stillLive.available_until !== null, userAvailErr?.code);
      await admin.from("providers").update({ available_until: new Date(Date.now() - 60_000).toISOString(), availability_confirmed_by: "provider" }).eq("id", listed.id);
      const { data: expiredRows } = await a.client.rpc("search_nearby_providers", near);
      const expired = (expiredRows ?? []).find((r) => r.provider_id === listed.id);
      check("an expired confirmation is never shown as available now", expired && expired.availability !== "available_now", expired?.availability);
      await admin.from("providers").update({ available_until: in2h, availability_confirmed_by: "staff" }).eq("id", listed.id);
      await admin.from("providers").update({ listing_status: "unlisted", listed_at: null }).eq("id", listed.id);
      const { data: unlistedAvail } = await admin.from("providers").select("available_until").eq("id", listed.id).single();
      check("unlisting clears 'available now'", unlistedAvail.available_until === null);

      // Task location: owner-only, cleared when the task closes.
      const { data: locTask } = await a.client
        .from("tasks")
        .insert({ user_id: a.id, title: "Plumber nearby", request_text: "Need a plumber (test data)" })
        .select("id")
        .single();
      const { error: locErr } = await admin.from("tasks").update({ service_lat: 20.024, service_lng: 73.821, location_source: "device" }).eq("id", locTask.id);
      check("system writer stores a rounded task location", !locErr, locErr?.message);
      const { data: otherLoc } = await b.client.from("tasks").select("service_lat").eq("id", locTask.id);
      check("other users cannot read a task's location", otherLoc?.length === 0);
      const { error: halfLocErr } = await admin.from("tasks").update({ service_lat: 20.1, service_lng: null }).eq("id", locTask.id);
      check("a task location needs both coordinates", halfLocErr?.code === "23514", halfLocErr?.code);
      await admin.from("tasks").update({ state: "CANCELLED" }).eq("id", locTask.id);
      const { data: closedLoc } = await admin.from("tasks").select("service_lat, service_lng, location_source").eq("id", locTask.id).single();
      check("task location is deleted when the task closes", closedLoc.service_lat === null && closedLoc.service_lng === null && closedLoc.location_source === null);

      // ----------------------------------------------- quotations (Phase 8)
      const { error: qrTableErr } = await admin.from("quote_requests").select("id").limit(1);
      if (qrTableErr?.code === "PGRST205") {
        console.log("SKIP  quotation checks: 20261129120000_quotations.sql not applied yet");
      } else {
        await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", listed.id);
        const prov = await makeUser("provider");
        leftoverUsers.push(prov.id); // deleted at the end (after the providers)
        await admin.from("providers").update({ owner_user_id: prov.id }).eq("id", listed.id);
        const { data: qTask } = await a.client
          .from("tasks")
          .insert({ user_id: a.id, title: "Quotes test", request_text: "Need a plumber (test data)" })
          .select("id")
          .single();
        const future = new Date(Date.now() + 3600_000).toISOString();
        const { data: qAp } = await admin
          .from("task_approvals")
          .insert({
            task_id: qTask.id,
            user_id: a.id,
            action: "send_quotation_request",
            risk: "medium",
            summary: "Send your request to 1 provider",
            expires_at: future,
            details: { providers: [{ id: listed.id, name: "RLS Test Plumbing (test data)" }], brief: "Quotation request: Plumbing" },
          })
          .select("id")
          .single();
        const reqBase = {
          task_id: qTask.id,
          user_id: a.id,
          approval_id: qAp.id,
          brief: "Quotation request: Plumbing",
          category_id: "plumbing",
          expires_at: new Date(Date.now() + 48 * 3600_000).toISOString(),
        };
        const { error: pendingApErr } = await admin
          .from("quote_requests")
          .insert({ ...reqBase, provider_id: listed.id, provider_name: "X", channel: "provider_inbox", status: "sent" });
        check("no request without an approved approval", pendingApErr?.code === "42501", pendingApErr?.code);
        await admin.from("task_approvals").update({ status: "approved" }).eq("id", qAp.id);
        const { error: notCoveredErr } = await admin
          .from("quote_requests")
          .insert({ ...reqBase, provider_id: pending.id, provider_name: "X", channel: "assisted" });
        check("no request to a provider the approval doesn't name", notCoveredErr?.code === "42501", notCoveredErr?.code);
        const { error: inboxQueuedErr } = await admin
          .from("quote_requests")
          .insert({ ...reqBase, provider_id: listed.id, provider_name: "X", channel: "provider_inbox", status: "queued" });
        check("inbox requests are delivered (never queued)", inboxQueuedErr?.code === "23514", inboxQueuedErr?.code);
        const { data: qr, error: qrErr } = await admin
          .from("quote_requests")
          .insert({ ...reqBase, provider_id: listed.id, provider_name: "RLS Test Plumbing (test data)", channel: "provider_inbox", status: "sent" })
          .select("id, sent_at")
          .single();
        check("an approved request is created and stamped as sent", !qrErr && qr?.sent_at !== null, qrErr?.message);
        const { error: userQrErr } = await a.client.from("quote_requests").insert({ ...reqBase, provider_id: listed.id, provider_name: "X", channel: "assisted" });
        check("users cannot create quote requests", Boolean(userQrErr), userQrErr?.code);

        const { data: ownQr } = await a.client.from("quote_requests").select("id, status").eq("id", qr.id);
        const { data: otherQr } = await b.client.from("quote_requests").select("id").eq("id", qr.id);
        const { data: provQr } = await prov.client.from("quote_requests").select("id, brief").eq("id", qr.id);
        check("customer and addressed provider read the request; others don't", ownQr?.length === 1 && otherQr?.length === 0 && provQr?.length === 1);
        const { error: provUserIdErr } = await prov.client.from("quote_requests").select("user_id").eq("id", qr.id);
        check("providers can't see who the customer is", Boolean(provUserIdErr), provUserIdErr?.code);
        const { error: noteReadErr } = await a.client.from("quote_requests").select("contact_note").eq("id", qr.id);
        check("staff contact notes aren't readable by users", Boolean(noteReadErr), noteReadErr?.code);
        const { error: scopeErr } = await admin.from("quote_requests").update({ brief: "changed" }).eq("id", qr.id);
        check("a request's brief can't change after sending", scopeErr?.code === "42501", scopeErr?.code);

        const quote = {
          request_id: qr.id,
          task_id: qTask.id,
          user_id: a.id,
          provider_id: listed.id,
          provider_name: "RLS Test Plumbing (test data)",
          price_type: "fixed",
          amount_minor: 150000,
          scope: "Fix the leak (test data)",
          source: "provider",
          recorded_by: prov.id,
        };
        const { error: userQErr } = await prov.client.from("quotations").insert(quote);
        check("providers can't write quotes directly (server only)", Boolean(userQErr), userQErr?.code);
        const { error: noAmountErr } = await admin.from("quotations").insert({ ...quote, amount_minor: null });
        check("a fixed-price quote needs an amount", noAmountErr?.code === "23514", noAmountErr?.code);
        const { error: staffNoNoteErr } = await admin.from("quotations").insert({ ...quote, source: "staff" });
        check("staff-recorded quotes must say how they were obtained", staffNoNoteErr?.code === "23514", staffNoNoteErr?.code);
        const { data: q, error: qErr } = await admin.from("quotations").insert(quote).select("id").single();
        check("a quote is accepted for an open request", !qErr, qErr?.message);
        await admin.from("quote_requests").update({ status: "quoted" }).eq("id", qr.id);
        const { error: qEditErr } = await admin.from("quotations").update({ amount_minor: 1 }).eq("id", q.id);
        check("quotes can't be changed after submission", qEditErr?.code === "42501", qEditErr?.code);
        const { error: backErr } = await admin.from("quote_requests").update({ status: "sent" }).eq("id", qr.id);
        check("request status only moves forward", backErr?.code === "23514", backErr?.code);
        const { data: custQ } = await a.client.from("quotations").select("id, amount_minor").eq("id", q.id);
        const { data: provQ } = await prov.client.from("quotations").select("id").eq("id", q.id);
        const { data: otherQ } = await b.client.from("quotations").select("id").eq("id", q.id);
        check("customer and provider read the quote; others don't", custQ?.length === 1 && provQ?.length === 1 && otherQ?.length === 0);
        const { error: srcNoteErr } = await a.client.from("quotations").select("source_note, recorded_by").eq("id", q.id);
        check("internal quote fields aren't readable by users", Boolean(srcNoteErr), srcNoteErr?.code);

        // Expired requests can't be answered; closing a task cancels open requests.
        const { data: t2 } = await a.client.from("tasks").insert({ user_id: a.id, title: "Quotes test 2", request_text: "Need a plumber (test data)" }).select("id").single();
        const { data: ap2 } = await admin
          .from("task_approvals")
          .insert({
            task_id: t2.id,
            user_id: a.id,
            action: "send_quotation_request",
            risk: "medium",
            summary: "Send",
            expires_at: future,
            details: { providers: [{ id: listed.id, name: "R" }, { id: pending.id, name: "P" }], brief: "B" },
          })
          .select("id")
          .single();
        await admin.from("task_approvals").update({ status: "approved" }).eq("id", ap2.id);
        const base2 = { task_id: t2.id, user_id: a.id, approval_id: ap2.id, brief: "B" };
        const { data: expiredReq } = await admin
          .from("quote_requests")
          .insert({ ...base2, provider_id: listed.id, provider_name: "R", channel: "provider_inbox", status: "sent", expires_at: new Date(Date.now() - 60_000).toISOString() })
          .select("id")
          .single();
        const { error: lateErr } = await admin
          .from("quotations")
          .insert({ ...quote, request_id: expiredReq.id, task_id: t2.id });
        check("an expired request can't be answered", lateErr?.code === "23514", lateErr?.code);
        const { data: openReq } = await admin
          .from("quote_requests")
          .insert({ ...base2, provider_id: pending.id, provider_name: "P", channel: "assisted", expires_at: future })
          .select("id")
          .single();
        await admin.from("tasks").update({ state: "CANCELLED" }).eq("id", t2.id);
        const { data: afterClose } = await admin.from("quote_requests").select("status").eq("id", openReq.id).single();
        check("closing a task cancels its open requests", afterClose?.status === "cancelled", afterClose?.status);
        const { data: anonQr } = await anonClient.from("quote_requests").select("id");
        check("anonymous users read no quote requests", !anonQr || anonQr.length === 0);

        // Ask more providers (8.8): back to the plan after a round, nobody asked twice, per-task cap.
        const { data: roundEdge } = await admin
          .from("task_state_transitions")
          .select("from_state")
          .eq("from_state", "WAITING_FOR_PROVIDER")
          .eq("to_state", "PLANNED");
        if (!roundEdge?.length) {
          console.log("SKIP  quote round checks: 20261129150000_quote_rounds.sql not applied yet");
        } else {
          const { error: dupErr } = await admin
            .from("quote_requests")
            .insert({ ...reqBase, provider_id: listed.id, provider_name: "RLS Test Plumbing (test data)", channel: "provider_inbox", status: "sent" });
          check("a provider can't be asked twice for the same task", dupErr?.code === "23505", dupErr?.code);

          const { data: t3 } = await a.client.from("tasks").insert({ user_id: a.id, title: "Rounds test", request_text: "Need a plumber (test data)" }).select("id").single();
          let walked = true;
          for (const s of ["UNDERSTANDING", "PLANNED", "AWAITING_APPROVAL", "APPROVED", "EXECUTING", "WAITING_FOR_PROVIDER", "PLANNED"]) {
            const { error } = await admin.from("tasks").update({ state: s }).eq("id", t3.id);
            if (error) walked = false;
          }
          check("a task can return to its plan after requests went out (another round)", walked);

          const many = Array.from({ length: 16 }, (_, i) => ({ ...baseProvider, business_name: `RLS Cap ${i} (test data)`, phone: phoneFor() }));
          const { data: capProviders, error: capProvErr } = await admin.from("providers").insert(many).select("id");
          if (capProvErr || capProviders?.length !== 16) {
            check("cap test providers created", false, capProvErr?.message);
          } else {
            const { data: capAp } = await admin
              .from("task_approvals")
              .insert({
                task_id: t3.id,
                user_id: a.id,
                action: "send_quotation_request",
                risk: "medium",
                summary: "Send",
                expires_at: future,
                details: { providers: capProviders.map((p) => ({ id: p.id, name: "C" })), brief: "B" },
              })
              .select("id")
              .single();
            await admin.from("task_approvals").update({ status: "approved" }).eq("id", capAp.id);
            const capBase = { task_id: t3.id, user_id: a.id, approval_id: capAp.id, brief: "B", provider_name: "C", channel: "assisted", expires_at: future };
            const { error: fifteenErr } = await admin.from("quote_requests").insert(capProviders.slice(0, 15).map((p) => ({ ...capBase, provider_id: p.id })));
            check("up to 15 providers can be asked for one task", !fifteenErr, fifteenErr?.message);
            const { error: sixteenthErr } = await admin.from("quote_requests").insert({ ...capBase, provider_id: capProviders[15].id });
            check("a 16th provider is refused for the same task (dispatch cap)", sixteenthErr?.code === "23514", sixteenthErr?.code);
            await admin.from("tasks").update({ state: "CANCELLED" }).eq("id", t3.id);
            await admin.from("providers").delete().in("id", capProviders.map((p) => p.id));
          }
        }

        // ----------------------------------------------- bookings (Phase 9)
        const { error: bkTableErr } = await admin.from("bookings").select("id").limit(1);
        if (bkTableErr?.code === "PGRST205") {
          console.log("SKIP  booking checks: 20261129170000_bookings.sql not applied yet");
        } else {
          const share = { name: "RLS a", phone: "+919811111111", address: "12 Test Lane, Amrutdham (test data)" };
          const bkDetails = {
            quotation_id: q.id,
            provider: { id: listed.id, name: "RLS Test Plumbing (test data)" },
            price: { type: "fixed", amount_minor: 150000, visit_charge_minor: null },
            payment: "direct_to_provider",
            share,
          };
          const mkApproval = async (details, amount = 150000) => {
            const { data } = await admin
              .from("task_approvals")
              .insert({ task_id: qTask.id, user_id: a.id, action: "confirm_paid_booking", risk: "high", summary: "Book", expires_at: future, details, amount_minor: amount })
              .select("id")
              .single();
            return data.id;
          };
          const bkBase = {
            task_id: qTask.id,
            user_id: a.id,
            quotation_id: q.id,
            provider_id: listed.id,
            provider_name: "RLS Test Plumbing (test data)",
            channel: "provider_inbox",
            price_type: "fixed",
            approved_amount_minor: 150000,
            visit_charge_minor: null,
            contact_name: share.name,
            contact_phone: share.phone,
            service_address: share.address,
            expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
          };
          const pendingBk = await mkApproval(bkDetails);
          const { error: bkNoApErr } = await admin.from("bookings").insert({ ...bkBase, approval_id: pendingBk });
          check("no booking without an approved booking approval", bkNoApErr?.code === "42501", bkNoApErr?.code);
          const otherPhoneAp = await mkApproval({ ...bkDetails, share: { ...share, phone: "+919822222222" } });
          await admin.from("task_approvals").update({ status: "approved" }).eq("id", otherPhoneAp);
          const { error: bkPhoneErr } = await admin.from("bookings").insert({ ...bkBase, approval_id: otherPhoneAp });
          check("a booking can only share the contact details the customer approved", bkPhoneErr?.code === "42501", bkPhoneErr?.code);
          const otherAmountAp = await mkApproval(bkDetails, 100000);
          await admin.from("task_approvals").update({ status: "approved" }).eq("id", otherAmountAp);
          const { error: bkAmtErr } = await admin.from("bookings").insert({ ...bkBase, approval_id: otherAmountAp });
          check("a booking must match the approved amount", bkAmtErr?.code === "42501", bkAmtErr?.code);
          const goodAp = await mkApproval(bkDetails);
          await admin.from("task_approvals").update({ status: "approved" }).eq("id", goodAp);
          const { data: bk, error: bkErr } = await admin.from("bookings").insert({ ...bkBase, approval_id: goodAp }).select("id").single();
          check("an approved booking is created as requested", !bkErr && Boolean(bk), bkErr?.message);
          const { error: dupBkErr } = await admin.from("bookings").insert({ ...bkBase, approval_id: goodAp });
          check("only one active booking per task", dupBkErr?.code === "23505", dupBkErr?.code);
          const { error: userBkErr } = await a.client.from("bookings").insert({ ...bkBase, approval_id: goodAp });
          check("users cannot create bookings", Boolean(userBkErr), userBkErr?.code);

          const { data: ownBk } = await a.client.from("bookings").select("id, status").eq("id", bk.id);
          const { data: otherBk } = await b.client.from("bookings").select("id").eq("id", bk.id);
          const { data: provBk } = await prov.client.from("bookings").select("id, status").eq("id", bk.id);
          check("customer and booked provider read the booking; others don't", ownBk?.length === 1 && otherBk?.length === 0 && provBk?.length === 1);
          const { error: custContactErr } = await a.client.from("bookings").select("contact_phone").eq("id", bk.id);
          const { error: provContactErr } = await prov.client.from("bookings").select("service_address, user_id").eq("id", bk.id);
          check("contact columns and the customer id aren't readable directly", Boolean(custContactErr) && Boolean(provContactErr));
          const { data: preContact } = await prov.client.rpc("booking_contact", { p_booking: bk.id });
          check("the provider can't see contact details before confirming", Array.isArray(preContact) && preContact.length === 0);

          const { error: skipErr } = await admin.from("bookings").update({ status: "completed" }).eq("id", bk.id);
          check("booking status only moves forward (no requested to completed)", skipErr?.code === "23514", skipErr?.code);
          const { error: noTimeErr } = await admin.from("bookings").update({ status: "confirmed" }).eq("id", bk.id);
          check("a confirmed booking needs a visit time", noTimeErr?.code === "23514", noTimeErr?.code);
          const { error: earlyProposeErr } = await admin.from("bookings").update({ proposed_for: future }).eq("id", bk.id);
          check("only an active booking can be rescheduled", earlyProposeErr?.code === "23514", earlyProposeErr?.code);
          const { error: confirmErr } = await admin.from("bookings").update({ status: "confirmed", scheduled_for: future }).eq("id", bk.id);
          check("the provider's confirmation with a time is accepted", !confirmErr, confirmErr?.message);
          const { data: postContact } = await prov.client.rpc("booking_contact", { p_booking: bk.id });
          const { data: otherContact } = await b.client.rpc("booking_contact", { p_booking: bk.id });
          check(
            "after confirming, only the booked provider reads the contact details",
            postContact?.[0]?.contact_phone === share.phone && Array.isArray(otherContact) && otherContact.length === 0,
          );
          const { error: scopeBkErr } = await admin.from("bookings").update({ contact_phone: "+919833333333" }).eq("id", bk.id);
          check("a booking's contact details can't be changed", scopeBkErr?.code === "42501", scopeBkErr?.code);
          const { error: pastProposeErr } = await admin
            .from("bookings")
            .update({ proposed_for: new Date(Date.now() - 60_000).toISOString() })
            .eq("id", bk.id);
          check("a proposed new time must be in the future", pastProposeErr?.code === "23514", pastProposeErr?.code);

          // Closing the task cancels the booking and erases the contact details.
          for (const st of ["UNDERSTANDING", "CANCELLED"]) await admin.from("tasks").update({ state: st }).eq("id", qTask.id);
          const { data: closedBk } = await admin
            .from("bookings")
            .select("status, cancelled_by, contact_phone, service_address, contact_name")
            .eq("id", bk.id)
            .single();
          check(
            "closing a task cancels its booking and erases the contact details",
            closedBk?.status === "cancelled" && closedBk.contact_phone === null && closedBk.service_address === null && closedBk.contact_name === null,
            JSON.stringify(closedBk),
          );
          const { data: anonBk } = await anonClient.from("bookings").select("id");
          check("anonymous users read no bookings", !anonBk || anonBk.length === 0);
        }

        // Erasure: deleting the account that recorded a quote, or the provider record, keeps the quote.
        const { error: provDelErr } = await admin.auth.admin.deleteUser(prov.id);
        const { data: qAfterUser } = await admin.from("quotations").select("recorded_by, amount_minor").eq("id", q.id).single();
        check(
          "deleting the account that recorded a quote keeps the quote, unlinked (needs 20261129130000)",
          !provDelErr && qAfterUser?.recorded_by === null && Number(qAfterUser?.amount_minor) === 150000,
          provDelErr?.message,
        );
        const { error: listedDelErr } = await admin.from("providers").delete().eq("id", listed.id);
        const { data: qAfterProv } = await admin.from("quotations").select("provider_id, provider_name").eq("id", q.id).single();
        check(
          "deleting a provider keeps its quotes with the name snapshot (needs 20261129130000)",
          !listedDelErr && qAfterProv?.provider_id === null && qAfterProv?.provider_name.includes("RLS Test Plumbing"),
          listedDelErr?.message,
        );
        const { error: apDelErr } = await admin.from("task_approvals").delete().eq("id", qAp.id);
        check("an approval that requests depend on can't be deleted on its own", Boolean(apDelErr), apDelErr?.code);
      }

      await admin.from("providers").delete().in("id", [listed.id, pending.id]);
    }

    // ----------------------------------------------- notifications (Phase 13 lite)
    const { error: nTableErr } = await admin.from("notifications").select("id").limit(1);
    if (nTableErr?.code === "PGRST205") {
      console.log("SKIP  notification checks: 20261129190000_notifications.sql not applied yet");
    } else {
      const { error: userNErr } = await a.client.from("notifications").insert({ user_id: a.id, kind: "test", title: "Forged" });
      check("users cannot create notifications", Boolean(userNErr), userNErr?.code);
      const { error: extLinkErr } = await admin.from("notifications").insert({ user_id: a.id, kind: "test", title: "T", link: "https://example.com/phish" });
      check("notification links must be in-app paths", extLinkErr?.code === "23514", extLinkErr?.code);
      const { data: n, error: nErr } = await admin
        .from("notifications")
        .insert({ user_id: a.id, kind: "test", title: "Your quote arrived (test data)", link: "/app/tasks" })
        .select("id")
        .single();
      check("the server can notify a user", !nErr && Boolean(n), nErr?.message);
      const { data: ownN } = await a.client.from("notifications").select("id, title, read_at").eq("id", n.id);
      const { data: otherN } = await b.client.from("notifications").select("id").eq("id", n.id);
      check("only the recipient reads a notification", ownN?.length === 1 && otherN?.length === 0);
      const { data: otherMark } = await b.client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id).select("id");
      check("others can't mark it read", !otherMark || otherMark.length === 0);
      const { error: titleErr } = await a.client.from("notifications").update({ title: "Changed" }).eq("id", n.id);
      check("recipients can't change a notification's content", Boolean(titleErr), titleErr?.code);
      const { data: marked, error: markErr } = await a.client
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", n.id)
        .select("id, read_at");
      check("the recipient can mark it read", !markErr && marked?.length === 1 && marked[0].read_at !== null, markErr?.message);
      const { error: unreadErr } = await a.client.from("notifications").update({ read_at: null }).eq("id", n.id);
      check("a read notification can't be marked unread", Boolean(unreadErr), unreadErr?.code);
      const { data: anonN } = await anonClient.from("notifications").select("id");
      check("anonymous users read no notifications", !anonN || anonN.length === 0);
    }

    // ----------------------------------------------- issues (Phase 10)
    const { error: iTableErr } = await admin.from("issues").select("id").limit(1);
    if (iTableErr?.code === "PGRST205") {
      console.log("SKIP  issue checks: 20261129210000_issues.sql not applied yet");
    } else {
      const { data: iTask } = await a.client
        .from("tasks")
        .insert({ user_id: a.id, title: "Issue test", request_text: "Need a plumber (test data)" })
        .select("id")
        .single();
      const { data: ownedProv } = await admin
        .from("providers")
        .insert({
          business_name: "RLS Issue Provider (test data)",
          phone: `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
          source: "operator_onboarding",
          source_note: "RLS test fixture, not a real provider",
          consent_at: new Date().toISOString(),
          owner_user_id: b.id,
        })
        .select("id")
        .single();
      const due = new Date(Date.now() + 8 * 3600_000).toISOString();
      const base = {
        task_id: iTask.id,
        customer_user_id: a.id,
        reporter_user_id: a.id,
        reporter_role: "customer",
        category: "conduct",
        severity: "high",
        summary: "Rude on the phone (test data)",
        description: "The provider was rude when I called (test data).",
        sla_due_at: due,
      };
      const { error: userIErr } = await a.client.from("issues").insert(base);
      check("users cannot create issues directly", Boolean(userIErr), userIErr?.code);
      const { error: wrongOwnerErr } = await admin.from("issues").insert({ ...base, customer_user_id: b.id, reporter_user_id: b.id });
      check("an issue's customer must own the task", wrongOwnerErr?.code === "42501", wrongOwnerErr?.code);
      const { error: notCustomerErr } = await admin.from("issues").insert({ ...base, reporter_user_id: b.id });
      check("only the task owner reports as the customer", notCustomerErr?.code === "42501", notCustomerErr?.code);
      const { error: provNoBookingErr } = await admin.from("issues").insert({ ...base, reporter_role: "provider", reporter_user_id: b.id, provider_id: ownedProv.id });
      check("a provider's report must be about a booking", provNoBookingErr?.code === "23514", provNoBookingErr?.code);
      const { error: startResolvedErr } = await admin.from("issues").insert({ ...base, status: "resolved" });
      check("issues start open", startResolvedErr?.code === "23514", startResolvedErr?.code);
      const { data: iss, error: issErr } = await admin.from("issues").insert({ ...base, provider_id: ownedProv.id, provider_name: "RLS Issue Provider (test data)" }).select("id").single();
      check("the server can record an issue", !issErr && Boolean(iss), issErr?.message);

      const { data: custI } = await a.client.from("issues").select("id, status").eq("id", iss.id);
      const { data: provI } = await b.client.from("issues").select("id, status").eq("id", iss.id);
      const { data: anonI } = await anonClient.from("issues").select("id");
      check("customer and the issue's provider read it; anonymous users don't", custI?.length === 1 && provI?.length === 1 && (!anonI || anonI.length === 0));
      const { error: idsErr } = await b.client.from("issues").select("customer_user_id").eq("id", iss.id);
      const { error: staffIdErr } = await a.client.from("issues").select("assigned_to, reporter_user_id").eq("id", iss.id);
      check("customer ids are hidden from providers and staff ids from customers", Boolean(idsErr) && Boolean(staffIdErr));

      await admin.from("issue_messages").insert([
        { issue_id: iss.id, author_user_id: a.id, author_role: "customer", visibility: "parties", body: "Party message (test data)" },
        { issue_id: iss.id, author_user_id: null, author_role: "staff", visibility: "internal", body: "Internal note (test data)" },
      ]);
      const { error: custInternalErr } = await admin.from("issue_messages").insert({ issue_id: iss.id, author_user_id: a.id, author_role: "customer", visibility: "internal", body: "x" });
      check("only staff write internal notes", custInternalErr?.code === "23514", custInternalErr?.code);
      const { data: custMsgs } = await a.client.from("issue_messages").select("body, visibility").eq("issue_id", iss.id);
      const { data: provMsgs } = await b.client.from("issue_messages").select("body, visibility").eq("issue_id", iss.id);
      check(
        "parties see party messages, never internal notes",
        custMsgs?.length === 1 && custMsgs[0].visibility === "parties" && provMsgs?.length === 1 && provMsgs[0].visibility === "parties",
        JSON.stringify(custMsgs),
      );
      await admin.from("issue_events").insert([
        { issue_id: iss.id, actor_user_id: a.id, actor_role: "customer", type: "reported", public: true },
        { issue_id: iss.id, actor_user_id: null, actor_role: "staff", type: "assigned", public: false },
      ]);
      const { data: custEvents } = await a.client.from("issue_events").select("type").eq("issue_id", iss.id);
      check("parties see public events only (not staff assignments)", custEvents?.length === 1 && custEvents[0].type === "reported", JSON.stringify(custEvents));
      const { error: editMsgErr } = await admin.from("issue_messages").update({ body: "changed" }).eq("issue_id", iss.id).eq("visibility", "parties");
      const { error: delEventErr } = await admin.from("issue_events").delete().eq("issue_id", iss.id);
      check("issue messages and events are append-only", editMsgErr?.code === "42501" && delEventErr?.code === "42501", `${editMsgErr?.code} ${delEventErr?.code}`);

      const { error: noOutcomeErr } = await admin.from("issues").update({ status: "resolved" }).eq("id", iss.id);
      check("resolving needs an outcome and a note", noOutcomeErr?.code === "23514", noOutcomeErr?.code);
      const { error: scopeErr } = await admin.from("issues").update({ description: "rewritten" }).eq("id", iss.id);
      check("an issue's report can't be rewritten", scopeErr?.code === "42501", scopeErr?.code);
      const { error: resolveErr } = await admin
        .from("issues")
        .update({ status: "resolved", outcome: "no_fault_found", resolution_note: "Reviewed both sides (test data)." })
        .eq("id", iss.id);
      check("an issue resolves with an outcome", !resolveErr, resolveErr?.message);
      const { error: backToOpenErr } = await admin.from("issues").update({ status: "open" }).eq("id", iss.id);
      check("a resolved issue can't go back to open", backToOpenErr?.code === "23514", backToOpenErr?.code);
      await admin.from("issues").update({ status: "closed" }).eq("id", iss.id);
      const { error: closedEditErr } = await admin.from("issues").update({ severity: "low" }).eq("id", iss.id);
      check("a closed issue can't change", closedEditErr?.code === "23514", closedEditErr?.code);

      // Evidence: private bucket, shared vs team-only rows.
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
      const pathShared = `issues/${iss.id}/${randomUUID()}.png`;
      const pathStaff = `issues/${iss.id}/${randomUUID()}.png`;
      const { error: upErr } = await admin.storage.from("issue-evidence").upload(pathShared, png, { contentType: "image/png" });
      await admin.storage.from("issue-evidence").upload(pathStaff, png, { contentType: "image/png" });
      check("the server can store evidence", !upErr, upErr?.message);
      await admin.from("issue_evidence").insert([
        { issue_id: iss.id, uploaded_by: a.id, uploader_role: "customer", visibility: "parties", storage_path: pathShared, content_type: "image/png", size_bytes: png.length },
        { issue_id: iss.id, uploaded_by: null, uploader_role: "staff", visibility: "staff", storage_path: pathStaff, content_type: "image/png", size_bytes: png.length },
      ]);
      const { data: provEv } = await b.client.from("issue_evidence").select("visibility").eq("issue_id", iss.id);
      check("parties see shared evidence only", provEv?.length === 1 && provEv[0].visibility === "parties", JSON.stringify(provEv));
      const { error: pathColErr } = await a.client.from("issue_evidence").select("storage_path").eq("issue_id", iss.id);
      check("storage paths aren't readable by users", Boolean(pathColErr), pathColErr?.code);
      const { data: dl } = await a.client.storage.from("issue-evidence").download(pathShared);
      const { data: anonDl } = await anonClient.storage.from("issue-evidence").download(pathShared);
      const { data: signedByUser } = await a.client.storage.from("issue-evidence").createSignedUrl(pathShared, 60);
      check("evidence files can't be fetched or signed directly by users or anonymous visitors", !dl && !anonDl && !signedByUser);
      const { error: badPathErr } = await admin.from("issue_evidence").insert({ issue_id: iss.id, uploaded_by: null, uploader_role: "staff", visibility: "staff", storage_path: "../etc/passwd", content_type: "image/png", size_bytes: 10 });
      check("evidence paths must be server-generated", badPathErr?.code === "23514", badPathErr?.code);

      await admin.storage.from("issue-evidence").remove([pathShared, pathStaff]);
      await admin.from("tasks").delete().eq("id", iTask.id); // cascade removes the issue history
      const { data: gone } = await admin.from("issue_messages").select("id").eq("issue_id", iss.id);
      check("deleting the task removes its issue history (cascade allowed)", (gone ?? []).length === 0);
      // Provider portal (Phase 11): owners edit only through the server, never the table directly.
      const { data: selfEdit, error: selfEditErr } = await b.client
        .from("providers")
        .update({ description: "Self-edited (test data)", listing_status: "listed", verification_status: "verified" })
        .eq("id", ownedProv.id)
        .select("id");
      const { data: afterSelf } = await admin.from("providers").select("description, listing_status, verification_status").eq("id", ownedProv.id).single();
      check(
        "providers can't update their own row directly (listing, verification or profile)",
        (Boolean(selfEditErr) || !selfEdit || selfEdit.length === 0) && afterSelf.description !== "Self-edited (test data)" && afterSelf.verification_status !== "verified",
        selfEditErr?.code,
      );
      const { error: selfEventErr } = await b.client.from("provider_events").insert({ provider_id: ownedProv.id, actor_role: "provider", type: "listing_paused_by_provider" });
      check("providers can't forge their own history events", Boolean(selfEventErr), selfEventErr?.code);
      await admin.from("providers").delete().eq("id", ownedProv.id);
    }

    const { data: anonTasks } = await anonClient.from("tasks").select("id");
    check("anonymous users read no tasks", !anonTasks || anonTasks.length === 0);
    void tasksTable;
  }
} catch (e) {
  check("test setup", false, e instanceof Error ? e.message : String(e));
} finally {
  for (const id of leftoverUsers) await admin.auth.admin.deleteUser(id);
  for (const u of [a, b]) {
    if (!u) continue;
    const { error } = await admin.auth.admin.deleteUser(u.id);
    check(`account deletion cascades cleanly (user ${u === a ? "A" : "B"})`, !error, error?.message);
  }
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
