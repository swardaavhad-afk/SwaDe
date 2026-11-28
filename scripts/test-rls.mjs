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

    const { data: anonTasks } = await anonClient.from("tasks").select("id");
    check("anonymous users read no tasks", !anonTasks || anonTasks.length === 0);
    void tasksTable;
  }
} catch (e) {
  check("test setup", false, e instanceof Error ? e.message : String(e));
} finally {
  for (const u of [a, b]) {
    if (!u) continue;
    const { error } = await admin.auth.admin.deleteUser(u.id);
    check(`account deletion cascades cleanly (user ${u === a ? "A" : "B"})`, !error, error?.message);
  }
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
