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

      await admin.from("providers").delete().in("id", [listed.id, pending.id]);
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
